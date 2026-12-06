import { afterEach, describe, expect, it, vi } from "vitest";
import { useGameStore } from "../../store/useGameStore";
import { MAINTENANCE_REPAIR_COST } from "../constants";
import { createFreshTowerState, makeLiftShaft, makeRoom } from "../presets";
import { computeGuestThoughts, computePersonNeedsAndThought, computeTowerRating, evaluateTowerAwards } from "../rctMechanics";
import { computeMetrics, makePersonAppearance, stepSimulation } from "../simulation";
import { parseAndMigrateTowerJson, serializeTowerToJson } from "../storage";
import type { PersonAgent } from "../types";

const guest: PersonAgent = {
  id: "guest",
  role: "shopper",
  floor: 0, col: 4, row: 4,
  targetFloor: 0, targetCol: 4, targetRow: 4,
  homeRoomId: null, destinationRoomId: null, carId: null,
  state: "waiting_lift",
  stress: 42, waitSeconds: 24, staySeconds: 0,
  ...makePersonAppearance("shopper"),
  ridingCarId: null, waitingShaftId: null,
  queueIndex: 0, queueTimestamp: 0, rejectedByFullTimer: 0,
  route: [],
};

afterEach(() => {
  vi.restoreAllMocks();
  useGameStore.getState().startFreshTower();
});

describe("tower management mechanics", () => {
  it("reports five rating metrics and penalizes broken equipment and litter", () => {
    const { metrics } = createFreshTowerState();
    const room = { ...makeRoom("arcade", 0, 0, 0), connected: true };
    const lift = makeLiftShaft("standard", 5, 5, 0, 2);
    const healthy = computeTowerRating([room], [lift], [guest], metrics);
    expect(healthy.rating).toBeGreaterThanOrEqual(0);
    expect(healthy.rating).toBeLessThanOrEqual(999);
    expect(Number.isInteger(healthy.rating)).toBe(true);
    expect(Object.keys(healthy.breakdown)).toEqual(["happiness", "cleanliness", "transit", "scenery", "reliability"]);
    expect(computeTowerRating([room], [{ ...lift, brokenDown: true }], [guest], metrics).rating).toBeLessThan(healthy.rating);
    expect(computeTowerRating([{ ...room, brokenDown: true }], [lift], [guest], metrics).rating).toBeLessThan(healthy.rating);
    expect(computeTowerRating([room], [lift], [guest], { ...metrics, floorLitter: { 0: 90 } }).rating).toBeLessThan(healthy.rating);
  });

  it("reports specific bilingual thoughts and responds to nearby amenities", () => {
    const metrics = { ...createFreshTowerState().metrics, floorLitter: { 0: 65 } };
    const rooms = [makeRoom("foodcourt", 0, 0, 0), makeRoom("toilet", 0, 5, 5)].map((room) => ({ ...room, connected: true }));
    const person = computePersonNeedsAndThought(guest, [], [], metrics);
    expect(person.thoughtEn).toMatch(/waiting too long/);
    expect(person.thoughtZh).toMatch(/等升降機/);
    expect(person.sentiment).toBe("negative");
    const comfortable = computePersonNeedsAndThought(guest, rooms, [], metrics);
    expect(comfortable.needs.hunger).toBeGreaterThan(person.needs.hunger);
    expect(comfortable.needs.restroom).toBeGreaterThan(person.needs.restroom);
    const summary = computeGuestThoughts([], [], [guest, { ...guest, id: "guest-2" }], metrics);
    expect(summary.map(({ id }) => id)).toEqual(expect.arrayContaining(["lift_wait", "litter", "hunger", "restroom"]));
    for (const entry of summary) {
      expect(entry.count).toBe(2);
      expect(entry.textEn).not.toContain("?");
      expect(entry.textZh).toMatch(/[\u3400-\u9fff]/);
      expect(entry.textZh).not.toMatch(/[?�]/);
    }
  });

  it("sets lift inspections and repairs worn equipment with the correct cost", () => {
    const room = { ...makeRoom("arcade", 0, 0, 0), reliability: 12, brokenDown: true };
    const lift = { ...makeLiftShaft("standard", 5, 5, 0, 2), reliability: 8, brokenDown: true };
    useGameStore.setState({ rooms: [room], lifts: [lift], funds: 1000, sandboxMode: false });
    const { setLiftInspection, repairLift, repairRoom } = useGameStore.getState();
    const baseline = computeMetrics([room], [lift], [], []).dailyExpenses;
    setLiftInspection(lift.id, "frequent");
    expect(useGameStore.getState().metrics.dailyExpenses).toBe(baseline + 140);
    expect(repairLift(lift.id)).toBe(true);
    expect(repairRoom(room.id)).toBe(true);
    const state = useGameStore.getState();
    expect(state.lifts[0]).toMatchObject({ reliability: 100, brokenDown: false, inspectionInterval: "frequent" });
    expect(state.rooms[0]).toMatchObject({ reliability: 100, brokenDown: false });
    expect(state.funds).toBe(1000 - 2 * MAINTENANCE_REPAIR_COST);
    expect(state.lastSoundEvent?.type).toBe("clean");
    expect(state.visualEffects.at(-1)?.label).toBe("FIXED!");
    useGameStore.setState({ rooms: [room], sandboxMode: true, funds: 0 });
    expect(repairRoom(room.id)).toBe(true);
    expect(useGameStore.getState().funds).toBe(0);
  });

  it("stops a failed lift in place and keeps frequent inspection breakdown-free", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const state = createFreshTowerState();
    const lift = makeLiftShaft("standard", 5, 5, 0, 2);
    lift.car.state = "moving";
    lift.car.targetFloor = 2;
    lift.reliability = 17;
    const input = { ...state, speed: 1 as const, lastSoundEvent: null };
    const failed = stepSimulation({ ...input, lifts: [{ ...lift, inspectionInterval: "manual" }] }, 0.25);
    expect(failed.lifts[0]).toMatchObject({ brokenDown: true, car: { currentFloor: 0 } });
    expect(failed.notifications[0]?.kind).toBe("warning");
    const stopped = stepSimulation({ ...failed, speed: 1, sandboxMode: false }, 0.25);
    expect(stopped.lifts[0].car.currentFloor).toBe(0);
    const inspected = stepSimulation({ ...input, lifts: [{ ...lift, inspectionInterval: "frequent" }] }, 0.25);
    expect(inspected.lifts[0].brokenDown).toBeFalsy();
    expect(inspected.lifts[0].car.currentFloor).toBeGreaterThan(0);
    expect(inspected.lifts[0].reliability).toBeGreaterThan(failed.lifts[0].reliability!);
  });

  it("sweeps litter while a cleaner is patrolling a floor", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const state = createFreshTowerState();
    const cleaner: PersonAgent = {
      ...guest, role: "cleaner", state: "walking", waitSeconds: 0,
      route: [{ kind: "walk", fromFloor: 0, toFloor: 0, col: 8, row: 4 }],
    };
    const next = stepSimulation({
      ...state, speed: 1, lastSoundEvent: null, people: [cleaner], metrics: { ...state.metrics, floorLitter: { 0: 60, 1: 25 } },
    }, 0.25);
    expect(next.metrics.floorLitter?.[0]).toBeLessThan(53);
    expect(next.metrics.floorLitter?.[1]).toBe(25);
  });

  it("issues newly qualified awards once and preserves management data in v4 saves", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const initial = createFreshTowerState();
    const gardens = [makeRoom("garden", 0, 0, 0), makeRoom("garden", 0, 6, 6)]
      .map((room) => ({ ...room, connected: true }));
    const metrics = { ...initial.metrics, servedToday: 12 };
    expect(evaluateTowerAwards(gardens, [], [], metrics, [])).toEqual(["best_scenery"]);
    expect(evaluateTowerAwards(gardens, [], [], metrics, ["best_scenery"])).toEqual([]);
    const awarded = stepSimulation({ ...initial, speed: 1, lastSoundEvent: null, rooms: gardens, metrics }, 0.25);
    expect(awarded.earnedAwards).toEqual(["best_scenery"]);
    expect(awarded.funds).toBe(initial.funds + 2500);
    expect(awarded.notifications[0]?.kind).toBe("star");
    const next = stepSimulation({ ...awarded, speed: 1, sandboxMode: false }, 0.25);
    expect(next.funds).toBe(awarded.funds);

    const room = { ...makeRoom("arcade", 0, 0, 0), reliability: 17.25, brokenDown: true };
    const lift = { ...makeLiftShaft("standard", 5, 5, 0, 1), reliability: 86, brokenDown: false, inspectionInterval: "manual" as const };
    const save = { ...initial, version: 4, rooms: [room], lifts: [lift], earnedAwards: awarded.earnedAwards };
    const restored = parseAndMigrateTowerJson(serializeTowerToJson(save));
    expect(restored?.rooms[0]).toMatchObject({ reliability: 17.25, brokenDown: true });
    expect(restored?.lifts[0]).toMatchObject({ reliability: 86, brokenDown: false, inspectionInterval: "manual" });
    expect(restored?.earnedAwards).toEqual(["best_scenery"]);
    expect(parseAndMigrateTowerJson(serializeTowerToJson({ ...save, earnedAwards: undefined }))?.earnedAwards).toBeUndefined();
  });
});
