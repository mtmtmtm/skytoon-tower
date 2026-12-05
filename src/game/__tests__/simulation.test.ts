import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GRID_COLS,
  LIFT_DEFS,
  MIN_FLOOR,
  ROOM_DEFS,
  SAVE_STORAGE_KEY,
  getMaxUnlockedFloor,
} from "../constants";
import type { BuildTool } from "../types";
import { useGameStore } from "../../store/useGameStore";

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function findPlaceableSlot(
  tool: BuildTool,
  candidateFloors: number[]
): { floor: number; col: number } | null {
  const { canPlaceAt } = useGameStore.getState();
  for (const floor of candidateFloors) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (canPlaceAt(tool, floor, col).ok) {
        return { floor, col };
      }
    }
  }
  return null;
}

describe("SkyToon Tower simulation store", () => {
  beforeEach(() => {
    useGameStore.getState().loadDemoTower();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads the demo tower with all key room types and both standard and express lifts", () => {
    useGameStore.getState().loadDemoTower();
    const state = useGameStore.getState();

    const roomTypes = new Set(state.rooms.map((r) => r.type));
    expect(roomTypes.has("lobby")).toBe(true);
    expect(roomTypes.has("carpark")).toBe(true);
    expect(roomTypes.has("mall")).toBe(true);
    expect(roomTypes.has("foodcourt")).toBe(true);
    expect(roomTypes.has("commercial")).toBe(true);
    expect(roomTypes.has("residential")).toBe(true);
    expect(roomTypes.has("stairs")).toBe(true);

    const liftTypes = new Set(state.lifts.map((l) => l.type));
    expect(liftTypes.has("standard")).toBe(true);
    expect(liftTypes.has("express")).toBe(true);

    for (const shaft of state.lifts) {
      expect(shaft.cars.length).toBeGreaterThanOrEqual(1);
    }

    expect(state.funds).toBeGreaterThan(0);
    expect(state.stars).toBeGreaterThanOrEqual(1);
  });

  it("validates room placement rules, deducts funds, and allows free placement in Sandbox mode", () => {
    useGameStore.getState().startFreshTower();
    let state = useGameStore.getState();

    // Ensure sandbox mode is off for standard budget validation
    if (state.sandboxMode) {
      state.toggleSandbox();
      state = useGameStore.getState();
    }

    // 1. Rejects carpark above ground (floor 1)
    for (let col = 0; col <= GRID_COLS - ROOM_DEFS.carpark.width; col++) {
      expect(state.canPlaceAt("carpark", 1, col).ok).toBe(false);
    }

    // 2. Rejects commercial in basement (floor -1)
    for (let col = 0; col <= GRID_COLS - ROOM_DEFS.commercial.width; col++) {
      expect(state.canPlaceAt("commercial", -1, col).ok).toBe(false);
    }

    // 3. Allows carpark in basement and deducts exact cost
    const carparkSlot = findPlaceableSlot("carpark", [-1, -2, -3]);
    expect(carparkSlot).not.toBeNull();

    const fundsBeforeCarpark = useGameStore.getState().funds;
    useGameStore.getState().setTool("carpark");
    const placedCarpark = useGameStore
      .getState()
      .placeAt(carparkSlot!.floor, carparkSlot!.col);

    expect(placedCarpark).toBe(true);
    state = useGameStore.getState();
    expect(state.funds).toBe(fundsBeforeCarpark - ROOM_DEFS.carpark.cost);
    expect(
      state.rooms.some(
        (r) =>
          r.type === "carpark" &&
          r.floor === carparkSlot!.floor &&
          r.col === carparkSlot!.col
      )
    ).toBe(true);

    // 4. Allows commercial on upper floor and deducts exact cost
    const officeSlot = findPlaceableSlot("commercial", [1, 2, 3, 4]);
    expect(officeSlot).not.toBeNull();

    const fundsBeforeOffice = useGameStore.getState().funds;
    useGameStore.getState().setTool("commercial");
    const placedOffice = useGameStore
      .getState()
      .placeAt(officeSlot!.floor, officeSlot!.col);

    expect(placedOffice).toBe(true);
    state = useGameStore.getState();
    expect(state.funds).toBe(fundsBeforeOffice - ROOM_DEFS.commercial.cost);
    expect(
      state.rooms.some(
        (r) =>
          r.type === "commercial" &&
          r.floor === officeSlot!.floor &&
          r.col === officeSlot!.col
      )
    ).toBe(true);

    // 5. Allows free placement in Sandbox mode
    useGameStore.getState().toggleSandbox();
    expect(useGameStore.getState().sandboxMode).toBe(true);

    const sandboxSlot = findPlaceableSlot("mall", [0, 1, 2, 3]);
    expect(sandboxSlot).not.toBeNull();

    const fundsBeforeSandbox = useGameStore.getState().funds;
    useGameStore.getState().setTool("mall");
    const placedSandbox = useGameStore
      .getState()
      .placeAt(sandboxSlot!.floor, sandboxSlot!.col);

    expect(placedSandbox).toBe(true);
    expect(useGameStore.getState().funds).toBe(fundsBeforeSandbox);
  });

  it("demolishes a placed room and refunds partial construction cost", () => {
    useGameStore.getState().startFreshTower();
    if (useGameStore.getState().sandboxMode) {
      useGameStore.getState().toggleSandbox();
    }

    const slot = findPlaceableSlot("mall", [0, 1, 2]);
    expect(slot).not.toBeNull();

    useGameStore.getState().setTool("mall");
    expect(useGameStore.getState().placeAt(slot!.floor, slot!.col)).toBe(true);

    const stateAfterBuild = useGameStore.getState();
    const builtRoom = stateAfterBuild.rooms.find(
      (r) => r.type === "mall" && r.floor === slot!.floor && r.col === slot!.col
    );
    expect(builtRoom).toBeDefined();

    const fundsAfterBuild = stateAfterBuild.funds;
    const roomCountAfterBuild = stateAfterBuild.rooms.length;

    const demolished = useGameStore
      .getState()
      .demolishAt(slot!.floor, slot!.col);
    expect(demolished).toBe(true);

    const stateAfterDemolish = useGameStore.getState();
    expect(stateAfterDemolish.rooms.length).toBe(roomCountAfterBuild - 1);
    expect(
      stateAfterDemolish.rooms.some((r) => r.id === builtRoom!.id)
    ).toBe(false);
    expect(stateAfterDemolish.funds).toBeGreaterThan(fundsAfterBuild);
    expect(stateAfterDemolish.funds).toBeLessThanOrEqual(
      fundsAfterBuild + ROOM_DEFS.mall.cost
    );
  });

  it("manages lift dispatch policies, adds cars up to maxCars with cost, and extends shafts up and down", () => {
    useGameStore.getState().startFreshTower();
    if (useGameStore.getState().sandboxMode) {
      useGameStore.getState().toggleSandbox();
    }
    // Provide ample funds for placing and upgrading a standard lift shaft
    useGameStore.setState({ funds: 100000 });

    const liftSlot = findPlaceableSlot("lift_standard", [0]);
    expect(liftSlot).not.toBeNull();

    useGameStore.getState().setTool("lift_standard");
    expect(useGameStore.getState().placeAt(liftSlot!.floor, liftSlot!.col)).toBe(
      true
    );

    let shaft = useGameStore
      .getState()
      .lifts.find((l) => l.col === liftSlot!.col && l.type === "standard");
    expect(shaft).toBeDefined();

    // Policy updates
    useGameStore.getState().setLiftPolicy(shaft!.id, "up_peak");
    shaft = useGameStore.getState().lifts.find((l) => l.id === shaft!.id)!;
    expect(shaft.policy).toBe("up_peak");

    useGameStore.getState().setLiftPolicy(shaft.id, "express_mall");
    shaft = useGameStore.getState().lifts.find((l) => l.id === shaft!.id)!;
    expect(shaft.policy).toBe("express_mall");

    // Add lift cars up to maxCars and deduct cost each time
    const def = LIFT_DEFS[shaft.type];
    while (shaft.cars.length < def.maxCars) {
      const carsBefore = shaft.cars.length;
      const fundsBefore = useGameStore.getState().funds;
      const added = useGameStore.getState().addLiftCar(shaft.id);
      expect(added).toBe(true);

      shaft = useGameStore.getState().lifts.find((l) => l.id === shaft!.id)!;
      expect(shaft.cars.length).toBe(carsBefore + 1);
      expect(useGameStore.getState().funds).toBe(fundsBefore - def.addCarCost);
    }

    // Cannot exceed maxCars
    const fundsAtCap = useGameStore.getState().funds;
    expect(useGameStore.getState().addLiftCar(shaft.id)).toBe(false);
    shaft = useGameStore.getState().lifts.find((l) => l.id === shaft!.id)!;
    expect(shaft.cars.length).toBe(def.maxCars);
    expect(useGameStore.getState().funds).toBe(fundsAtCap);

    // Extend shaft up and down
    const stateBeforeExtend = useGameStore.getState();
    const maxUnlocked = getMaxUnlockedFloor(
      stateBeforeExtend.stars,
      stateBeforeExtend.sandboxMode
    );

    if (shaft.maxFloor < maxUnlocked) {
      const prevMax = shaft.maxFloor;
      const fundsBeforeUp = useGameStore.getState().funds;
      expect(useGameStore.getState().extendLiftShaft(shaft.id, "up")).toBe(
        true
      );
      shaft = useGameStore.getState().lifts.find((l) => l.id === shaft!.id)!;
      expect(shaft.maxFloor).toBe(prevMax + 1);
      expect(useGameStore.getState().funds).toBe(
        fundsBeforeUp - def.extendCost
      );
    }

    if (shaft.minFloor > MIN_FLOOR) {
      const prevMin = shaft.minFloor;
      const fundsBeforeDown = useGameStore.getState().funds;
      expect(useGameStore.getState().extendLiftShaft(shaft.id, "down")).toBe(
        true
      );
      shaft = useGameStore.getState().lifts.find((l) => l.id === shaft!.id)!;
      expect(shaft.minFloor).toBe(prevMin - 1);
      expect(useGameStore.getState().funds).toBe(
        fundsBeforeDown - def.extendCost
      );
    }
  });

  it("advances live simulation: moves lifts, spawns/moves people and cars, earns revenue, and computes valid metrics", () => {
    useGameStore.getState().loadDemoTower();
    useGameStore.getState().setSpeed(4);

    const initialState = useGameStore.getState();
    const startTotalMinutes =
      initialState.day * 1440 + initialState.timeMinutes;
    const initialFunds = initialState.funds;
    const initialCarFloors = new Map<string, number>();
    for (const shaft of initialState.lifts) {
      for (const car of shaft.cars) {
        initialCarFloors.set(car.id, car.currentFloor);
      }
    }

    let sawLiftMove = false;
    let sawPeople = false;
    let sawPersonMovement = false;
    let sawCars = false;
    let sawRevenue = false;

    const seenPersonCoords = new Map<string, { floor: number; col: number }>();

    for (let step = 0; step < 500; step++) {
      useGameStore.getState().tick(0.1);
      const s = useGameStore.getState();

      if (s.people.length > 0) {
        sawPeople = true;
        for (const p of s.people) {
          const prev = seenPersonCoords.get(p.id);
          if (
            prev &&
            (Math.abs(prev.floor - p.floor) > 0.01 ||
              Math.abs(prev.col - p.col) > 0.01)
          ) {
            sawPersonMovement = true;
          }
          seenPersonCoords.set(p.id, { floor: p.floor, col: p.col });
        }
      }

      if (s.cars.length > 0) {
        sawCars = true;
      }

      for (const shaft of s.lifts) {
        if (shaft.tripsToday > 0) sawLiftMove = true;
        for (const car of shaft.cars) {
          const startFloor = initialCarFloors.get(car.id);
          if (
            startFloor !== undefined &&
            Math.abs(car.currentFloor - startFloor) > 0.05
          ) {
            sawLiftMove = true;
          }
        }
      }

      if (
        s.funds > initialFunds ||
        s.metrics.dailyIncome > 0 ||
        s.rooms.some((r) => r.dailyRevenue > 0)
      ) {
        sawRevenue = true;
      }
    }

    const finalState = useGameStore.getState();
    const endTotalMinutes = finalState.day * 1440 + finalState.timeMinutes;

    expect(endTotalMinutes).toBeGreaterThan(startTotalMinutes);
    expect(sawLiftMove).toBe(true);
    expect(sawPeople).toBe(true);
    expect(sawPersonMovement).toBe(true);
    expect(sawCars).toBe(true);
    expect(sawRevenue).toBe(true);

    const { metrics } = finalState;
    expect(Number.isFinite(metrics.avgSatisfaction)).toBe(true);
    expect(metrics.avgSatisfaction).toBeGreaterThanOrEqual(0);
    expect(metrics.avgSatisfaction).toBeLessThanOrEqual(100);
    expect(Number.isFinite(metrics.avgLiftWaitSec)).toBe(true);
    expect(metrics.avgLiftWaitSec).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(metrics.population)).toBe(true);
    expect(metrics.population).toBeGreaterThanOrEqual(0);

    const floorEntries = Object.values(metrics.floorStats);
    expect(floorEntries.length).toBeGreaterThan(0);
    for (const stat of floorEntries) {
      expect(Number.isFinite(stat.avgWaitSec)).toBe(true);
      expect(Number.isFinite(stat.congestion)).toBe(true);
      expect(stat.waitingCount).toBeGreaterThanOrEqual(0);
      expect(stat.peopleCount).toBeGreaterThanOrEqual(0);
    }
  });

  it("roundtrips tower state via saveToLocalStorage and loadFromLocalStorage", () => {
    const mockStorage = createMockStorage();
    vi.stubGlobal("localStorage", mockStorage);

    useGameStore.getState().loadDemoTower();
    useGameStore.setState({ funds: 43210, day: 4, stars: 3 });

    const targetLift = useGameStore.getState().lifts[0];
    expect(targetLift).toBeDefined();
    useGameStore.getState().setLiftPolicy(targetLift.id, "down_peak");

    const snapshot = useGameStore.getState();
    const expectedFunds = snapshot.funds;
    const expectedDay = snapshot.day;
    const expectedStars = snapshot.stars;
    const expectedRoomIds = snapshot.rooms.map((r) => r.id);
    const expectedLiftIds = snapshot.lifts.map((l) => l.id);

    expect(useGameStore.getState().saveToLocalStorage()).toBe(true);
    const rawSaved = mockStorage.getItem(SAVE_STORAGE_KEY);
    expect(rawSaved).not.toBeNull();

    // Reset to a fresh tower with different state
    useGameStore.getState().startFreshTower();
    expect(useGameStore.getState().day).not.toBe(expectedDay);

    // Load back from mocked localStorage
    expect(useGameStore.getState().loadFromLocalStorage()).toBe(true);

    const restored = useGameStore.getState();
    expect(restored.funds).toBe(expectedFunds);
    expect(restored.day).toBe(expectedDay);
    expect(restored.stars).toBe(expectedStars);
    expect(restored.rooms.map((r) => r.id)).toEqual(expectedRoomIds);
    expect(restored.lifts.map((l) => l.id)).toEqual(expectedLiftIds);
    expect(
      restored.lifts.find((l) => l.id === targetLift.id)?.policy
    ).toBe("down_peak");
  });
});
