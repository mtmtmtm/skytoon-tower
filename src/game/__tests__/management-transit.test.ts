import { beforeEach, describe, expect, it, vi } from "vitest";
import { useGameStore } from "../../store/useGameStore";
import { startScenarioRun } from "../../components/ui/ChallengeActions";
import { SCENARIOS } from "../challengeScenarios";
import { stepSimulation } from "../simulation";
import { parseAndMigrateTowerJson } from "../storage";
import { addLiftSchedule, addPedestrianBridge, buildSkybridge, connectedTowerCount, offerOnPlot, setDestinationDispatch, toggleShaftRole } from "../transit";

const game = useGameStore.getState;

describe("live management integration", () => {
  beforeEach(() => game().loadDemoTower());

  it.each(SCENARIOS.map(s => s.id))("keeps %s playable after one tick and a save round trip", id => {
    expect(startScenarioRun(id)).toBe(true);
    game().tick(.25);
    const saved = parseAndMigrateTowerJson(game().exportTowerJson());
    expect(saved?.challenges?.activeRun?.scenarioId).toBe(id);
    expect(saved?.transit).toBeDefined();
  });

  it("routes an arrival through an upper-floor bridge and consumes its credit once", () => {
    const s = game();
    const patch = addPedestrianBridge(s, 1, "East entrance", "東面入口")!;
    const transit = patch.transit!;
    transit.hk.spawnCredit = 1;
    const rng = vi.spyOn(Math, "random").mockReturnValue(.99);
    try {
      const next = stepSimulation({ ...s, people: [], transit }, .001);
      expect(next.transit?.hk.spawnCredit).toBe(0);
      expect(next.people.some(p => p.floor === 1 && p.destinationRoomId)).toBe(true);
    } finally {
      rng.mockRestore();
    }
  });

  it("uses custom dispatch before the default morning policy", () => {
    const s = game();
    const patch = addLiftSchedule(s, { startMinute: 400, endMinute: 600, policy: "down_peak", shaftId: s.lifts[0].id })!;
    const lifts = s.lifts.map(l => ({ ...l, autoSchedule: true }));
    const next = stepSimulation({ ...s, ...patch, lifts }, .1);
    expect(next.lifts[0].policy).toBe("down_peak");
    expect(stepSimulation({ ...s, lifts }, .1).lifts[0].policy).toBe("up_peak");
  });

  it("keeps shaft-specific schedules and roles after saving UUID-based lift IDs", () => {
    const id = "lift-11111111-2222-3333-4444-555555555555-123";
    useGameStore.setState({ lifts: game().lifts.map((lift, i) => i === 0
      ? { ...lift, id, car: { ...lift.car, shaftId: id } } : lift) });
    game().applyManagementChange(addLiftSchedule(game(), { startMinute: 0, endMinute: 300, policy: "balanced", shaftId: id })!);
    game().applyManagementChange(toggleShaftRole(game(), id, "vip")!);
    game().applyManagementChange(setDestinationDispatch(game(), true)!);
    const saved = parseAndMigrateTowerJson(game().exportTowerJson())!;
    expect(saved.transit?.lifts.schedules[0].shaftId).toBe(id);
    expect(saved.transit?.lifts.vipShaftIds).toContain(id);
    expect(saved.transit?.lifts.savedZones[id]).toBe("all");
  });

  it("counts real purchased and linked sites for Property Emperor after reload", () => {
    expect(startScenarioRun("property_emperor")).toBe(true);
    for (const plot of game().transit.district.plots.slice(0, 2)) {
      game().applyManagementChange(offerOnPlot(game(), plot.id, plot.askPrice)!);
      game().applyManagementChange(buildSkybridge(game(), plot.id, 2)!);
    }
    expect(connectedTowerCount(game().transit)).toBe(3);
    game().tick(1);
    expect(game().transit.hk.boarded.bridge).toBeGreaterThan(0);
    const raw = game().exportTowerJson();
    expect(game().importTowerJson(raw)).toBe(true);
    expect(connectedTowerCount(game().transit)).toBe(3);
    expect(game().challenges.activeRun?.scenarioId).toBe("property_emperor");
  });
});
