import { describe, expect, it } from "vitest";
import { getLiftUpgradedStats, MAINTENANCE_REPAIR_COST } from "../constants";
import { createManagement } from "../management";
import { createFreshTowerState, makeRoom } from "../presets";
import {
  addEscalatorWindow,
  addLiftSchedule,
  addPedestrianBridge,
  buildSkybridge,
  buyParkingPass,
  compareLiftSetups,
  compareWaitingPassengers,
  connectedTowerCount,
  createTransit,
  escalatorDirection,
  focusManagedTower,
  offerOnPlot,
  openPodiumMall,
  parseTransit,
  reopenPlot,
  saveLiftSetup,
  setBreakdownRescue,
  setDestinationDispatch,
  setEvCharging,
  setHkMode,
  setHourlyParkingPrice,
  setMtrHeadway,
  setPassengerPriority,
  setPowerSave,
  setWalkBias,
  stepTransit,
  takeStreetRiders,
  togglePedestrianBridge,
  toggleSharedFacility,
} from "../transit";
import { districtIncome } from "../transitDistrict";
import { emptyLiftDesk } from "../transitLifts";
import { parkingBayChoices } from "../transitParking";
import { escalatorEdgeAllowed, liftEdgeMultiplier, routingHintsFor } from "../transitRouting";
import type { GameStoreState } from "../types";

function tower() {
  return {
    ...createFreshTowerState(),
    ...createManagement(),
    speed: 1,
    visitSession: null,
  } as GameStoreState;
}

function apply(state: GameStoreState, patch: Partial<GameStoreState> | null) {
  expect(patch).toBeTruthy();
  return Object.assign(state, patch);
}

describe("transport and district desks", () => {
  it("starts as one tower and ignores a broken save", () => {
    expect(connectedTowerCount(createTransit())).toBe(1);
    const blank = parseTransit(null);
    expect(blank.lifts.schedules).toEqual([]);
    expect(blank.hk.mtr).toBe(true);
    const messy = parseTransit({
      clockDay: 4.8,
      unbanked: 5,
      hk: { mtr: false, mtrHeadwayMin: 99, bridges: [{ id: "bad id", floor: 2, open: true }] },
      lifts: { schedules: [{ id: "bad id", policy: "up_peak", startMinute: 1, endMinute: 2 }, { id: "morning", policy: "up_peak", startMinute: 450, endMinute: 600 }] },
      district: { skybridges: [{ id: "sky-1", plotId: "admiralty", floor: 3, built: true, shared: ["lobby"] }] },
    });
    expect(messy.clockDay).toBe(4);
    expect(messy.unbanked).toBeCloseTo(0.999);
    expect(messy.hk.mtr).toBe(false);
    expect(messy.hk.mtrHeadwayMin).toBe(15);
    expect(messy.hk.bridges).toEqual([]);
    expect(messy.lifts.schedules.map((window) => window.id)).toEqual(["morning"]);
    expect(messy.district.skybridges[0].built).toBe(false);
    expect(connectedTowerCount(messy)).toBe(1);
  });

  it("counts a skybridge only after the neighbouring tower is owned", () => {
    const saved = createTransit();
    saved.district.plots[0].status = "owned";
    saved.district.skybridges = [{ id: "sky-1", plotId: "admiralty", floor: 4, built: true, shared: ["lobby", "gym"] }];
    const loaded = parseTransit(JSON.parse(JSON.stringify(saved)));
    expect(loaded.district.skybridges[0].shared).toEqual(["lobby", "gym"]);
    expect(connectedTowerCount(loaded)).toBe(2);
  });

  it("runs a custom lift window, destination zones, and queue priority", () => {
    const state = tower();
    state.lifts = state.lifts.map((lift) => ({ ...lift, policy: "balanced", zoneMode: "all" }));
    apply(state, addLiftSchedule(state, { startMinute: 1320, endMinute: 360, policy: "down_peak" }));
    state.timeMinutes = 100;
    apply(state, stepTransit(state, 0.25));
    expect(state.lifts[0].policy).toBe("down_peak");
    state.timeMinutes = 600;
    apply(state, stepTransit(state, 0.25));
    expect(state.lifts[0].policy).toBe("down_peak");

    apply(state, setDestinationDispatch(state, true));
    expect(state.lifts[0].zoneMode).toBe("all");
    expect(state.transit.lifts.destinationDispatch).toBe(true);
    apply(state, setDestinationDispatch(state, false));
    expect(state.lifts[0].zoneMode).toBe("all");

    apply(state, setPassengerPriority(state, "vip", true));
    const vip = { id: "vip", role: "vip", queueTimestamp: 20, waitSeconds: 1 };
    const worker = { id: "worker", role: "worker", queueTimestamp: 1, waitSeconds: 30 };
    expect(compareWaitingPassengers(vip, worker, state.transit.lifts)).toBeLessThan(0);
    expect(addLiftSchedule({ ...state, visitSession: { towerId: "t", title: "t", authorName: "a" } }, { startMinute: 0, endMinute: 30, policy: "balanced" })).toBeNull();
  });

  it("points escalators, prefers short walks, and keeps residential cars for homes", () => {
    const state = tower();
    expect(addEscalatorWindow(state, { startMinute: 1500, endMinute: 30, direction: "up" })).toBeNull();
    apply(state, addEscalatorWindow(state, { startMinute: 1320, endMinute: 360, direction: "up" }));
    expect(escalatorDirection(state.transit.lifts, 100)).toBe("up");
    expect(escalatorDirection(state.transit.lifts, 500)).toBe("both");
    apply(state, setWalkBias(state, 4));
    expect(state.transit.lifts.walkBias).toBe(1);

    const desk = emptyLiftDesk();
    desk.walkBias = 1;
    desk.residentialShaftIds = ["home"];
    desk.vipShaftIds = ["vip"];
    desk.freightShaftIds = ["goods"];
    const resident = routingHintsFor(desk, "resident", [{ type: "residential", floor: 5 }], 600)!;
    expect(liftEdgeMultiplier("home", 5, 6, resident)).toBeLessThan(liftEdgeMultiplier("other", 5, 6, resident));
    expect(escalatorEdgeAllowed({ isEscalator: true, fromFloor: 2, toFloor: 1 }, { ...resident, escalator: "up" })).toBe(false);
    const vip = routingHintsFor(desk, "vip", [], 600)!;
    expect(liftEdgeMultiplier("vip", 1, 9, vip)).toBeLessThan(1);
    const worker = routingHintsFor(desk, "worker", [], 600)!;
    expect(liftEdgeMultiplier("goods", 0, 4, worker)).toBeGreaterThan(1);
  });

  it("replays two lift setups against one recorded trace", () => {
    const state = tower();
    state.metrics = { ...state.metrics, throughputPaxPerMin: 12, maxQueueLength: 6 };
    apply(state, saveLiftSetup(state, "Slow"));
    state.lifts = state.lifts.map((lift) => ({ ...lift, speedFloorsPerSec: lift.speedFloorsPerSec + 6, policy: "up_peak" }));
    apply(state, setDestinationDispatch(state, true));
    apply(state, saveLiftSetup(state, "Fast"));
    state.timeMinutes = 500;
    apply(state, stepTransit({ ...state, transit: { ...state.transit, lifts: { ...state.transit.lifts, recording: true, lastMinute: -1 } } }, 0.25));
    const [slow, fast] = state.transit.lifts.setups;
    apply(state, compareLiftSetups(state, slow.id, fast.id));
    expect(state.transit.lifts.comparison?.right.avgWaitSec).toBeLessThan(state.transit.lifts.comparison?.left.avgWaitSec ?? Infinity);
  });

  it("charges parking, holds reserved bays, and adds charger load", () => {
    const state = tower();
    apply(state, setHourlyParkingPrice(state, 20));
    apply(state, buyParkingPass(state, 4, true));
    expect(state.transit.parking.passes).toHaveLength(1);
    expect(state.funds).toBe(createFreshTowerState().funds - Math.round(20 * 4 * 1.15));
    state.cars = [{ state: "parked" }, { state: "parked" }, { state: "parked" }] as GameStoreState["cars"];
    state.metrics = { ...state.metrics, parkedCars: 3, powerDemandKw: 100, powerSupplyKw: 100, powerSatisfaction: 100 };
    const funds = state.funds;
    apply(state, setEvCharging(state, 2, 10));
    apply(state, stepTransit(state, 15));
    expect(state.transit.parking.revenueToday).toBeCloseTo(60);
    expect(state.funds).toBe(funds + 60);
    expect(state.transit.parking.passes[0].hoursRemaining).toBeCloseTo(3);
    expect(state.metrics.powerDemandKw).toBeCloseTo(104);

    expect(parkingBayChoices(["a", "b", "c"], new Set(), 1, 1)).toEqual(["a"]);
    expect(parkingBayChoices(["a", "b", "c"], new Set(["a"]), 1, 1)).toEqual(["b", "c"]);
  });

  it("parks idle cars at night and sends a rescue crew", () => {
    const state = tower();
    state.lifts = state.lifts.map((lift) => ({ ...lift, car: { ...lift.car, state: "idle", passengerIds: [] }, brokenDown: true, reliability: 12 }));
    state.metrics = { ...state.metrics, powerDemandKw: 100, powerSupplyKw: 100, powerSatisfaction: 100 };
    state.timeMinutes = 23 * 60;
    apply(state, setPowerSave(state, true));
    apply(state, setBreakdownRescue(state, true));
    const funds = state.funds;
    apply(state, stepTransit(state, 0.25));
    expect(state.lifts[0].brokenDown).toBe(false);
    expect(state.lifts[0].reliability).toBe(100);
    expect(state.funds).toBe(funds - MAINTENANCE_REPAIR_COST);
    const idleLoad = state.lifts.reduce((total, lift) =>
      total + getLiftUpgradedStats(lift.type, lift.upgradeLevel ?? 1).powerDrawKw, 0);
    expect(state.metrics.powerDemandKw).toBeCloseTo(100 - .35 * idleLoad);
    state.timeMinutes = 600;
    state.metrics = { ...state.metrics, powerDemandKw: 100 };
    apply(state, stepTransit(state, .25));
    expect(state.metrics.powerDemandKw).toBe(100);
  });

  it("banks MTR waves and street riders, then releases whole riders", () => {
    const quiet = tower();
    expect(stepTransit(quiet, 1)).toEqual({});
    const metro = tower();
    metro.rooms = [...metro.rooms, { ...makeRoom("metro", -2, 0, 0), connected: true }];
    metro.timeMinutes = 8 * 60;
    const before = metro.funds;
    apply(metro, stepTransit(metro, 15));
    expect(metro.transit.hk.boarded.mtr).toBeGreaterThan(0);
    expect(metro.funds).toBe(before);

    const street = tower();
    const lobby = street.rooms.find((room) => room.floor === 0 && room.type === "lobby");
    expect(lobby).toBeTruthy();
    lobby!.connected = true;
    street.timeMinutes = 8 * 60;
    apply(street, setHkMode(street, "bus", true));
    apply(street, setHkMode(street, "taxi", true));
    expect(addPedestrianBridge(street, 2, "Queensway", "金鐘天橋")).toBeNull();
    apply(street, addPedestrianBridge(street, 1, "Queensway", "金鐘天橋"));
    apply(street, togglePedestrianBridge(street, street.transit.hk.bridges[0].id));
    expect(street.transit.hk.bridges[0].open).toBe(false);
    apply(street, stepTransit(street, 30));
    expect(street.transit.hk.boarded.bus).toBeGreaterThan(1);
    expect(street.transit.hk.spawnCredit).toBeGreaterThan(1);
    const taken = takeStreetRiders(street.transit);
    expect(taken.count).toBeGreaterThan(0);
    expect(taken.transit.hk.spawnCredit).toBeLessThan(1);
    expect(setMtrHeadway(street, 2)?.transit?.hk).toMatchObject({ mtr: true, mtrHeadwayMin: 2 });
    expect(stepTransit({ ...street, visitSession: { towerId: "t", title: "t", authorName: "a" } }, 1)).toEqual({});
  });

  it("negotiates a lot, links a profitable tower, and shares the podium", () => {
    const state = tower();
    state.funds = 200000;
    const home = state.transit.district.plots[0];
    apply(state, offerOnPlot(state, home.id, home.askPrice));
    expect(state.transit.district.plots[0].status).toBe("owned");
    expect(state.funds).toBe(200000 - home.askPrice);
    expect(buildSkybridge(state, home.id, 3)).toBeNull();
    state.rooms.push({ ...makeRoom("corridor", 3, 2, 4), connected: true });
    apply(state, buildSkybridge(state, home.id, 3));
    expect(connectedTowerCount(state.transit, state.rooms)).toBe(2);
    expect(connectedTowerCount(state.transit, state.rooms.filter(r => r.floor !== 3))).toBe(1);
    expect(connectedTowerCount(state.transit)).toBe(2);
    const bridge = state.transit.district.skybridges[0];
    expect(toggleSharedFacility(state, bridge.id, "lobby")).toBeNull();
    apply(state, toggleSharedFacility(state, bridge.id, "gym"));
    expect(state.transit.district.skybridges[0].shared).toContain("gym");
    const idle = districtIncome(state.transit.district, 60);
    apply(state, focusManagedTower(state, home.id));
    expect(districtIncome(state.transit.district, 60)).toBeGreaterThan(idle);
    apply(state, openPodiumMall(state));
    expect(state.transit.district.podiumOpen).toBe(true);
    expect(state.funds).toBe(200000 - home.askPrice - 12000 - 18000);

    const seller = tower();
    seller.funds = 500000;
    for (let attempt = 0; attempt < 3; attempt += 1) apply(seller, offerOnPlot(seller, "wanchai", 1000));
    expect(seller.transit.district.plots.find((plot) => plot.id === "wanchai")?.status).toBe("walked");
    const funds = seller.funds;
    apply(seller, reopenPlot(seller, "wanchai"));
    expect(seller.transit.district.plots.find((plot) => plot.id === "wanchai")?.status).toBe("listed");
    expect(seller.funds).toBe(funds - 2000);
    expect(offerOnPlot(seller, "tst", 1_000_000)).toBeNull();
  });
});
