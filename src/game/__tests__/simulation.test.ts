import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GRID_COLS,
  GRID_ROWS,
  LIFT_DEFS,
  MIN_FLOOR,
  ROOM_DEFS,
  SAVE_STORAGE_KEY,
  getMaxUnlockedFloor,
} from "../constants";
import type {
  BuildTool,
  CardinalDir,
  LiftShaft,
  PersonAgent,
  RoomInstance,
} from "../types";
import { useGameStore } from "../../store/useGameStore";

const VALID_DIRS: ReadonlySet<CardinalDir> = new Set(["n", "s", "e", "w"]);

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
): { floor: number; col: number; row: number } | null {
  const { canPlaceAt } = useGameStore.getState();
  for (const floor of candidateFloors) {
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        if (canPlaceAt(tool, floor, col, row).ok) {
          return { floor, col, row };
        }
      }
    }
  }
  return null;
}

function getAdjacentCells(
  col: number,
  row: number,
  width: number,
  depth: number
): Array<{ col: number; row: number }> {
  const result: Array<{ col: number; row: number }> = [];
  for (let c = col; c < col + width; c++) {
    if (row - 1 >= 0) result.push({ col: c, row: row - 1 });
    if (row + depth < GRID_ROWS) result.push({ col: c, row: row + depth });
  }
  for (let r = row; r < row + depth; r++) {
    if (col - 1 >= 0) result.push({ col: col - 1, row: r });
    if (col + width < GRID_COLS) result.push({ col: col + width, row: r });
  }
  return result;
}

function cellHasWalkableOrLift(
  floor: number,
  col: number,
  row: number,
  rooms: RoomInstance[],
  lifts: LiftShaft[]
): boolean {
  const hasWalkable = rooms.some(
    (r) =>
      r.floor === floor &&
      ROOM_DEFS[r.type].walkable &&
      col >= r.col &&
      col < r.col + r.width &&
      row >= r.row &&
      row < r.row + r.depth
  );
  if (hasWalkable) return true;
  return lifts.some(
    (s) =>
      s.col === col &&
      s.row === row &&
      floor >= s.minFloor &&
      floor <= s.maxFloor
  );
}

function findCorridorPath(
  floor: number,
  start: { col: number; row: number },
  goalPred: (col: number, row: number) => boolean
): Array<{ col: number; row: number }> | null {
  const { canPlaceAt } = useGameStore.getState();
  const key = (c: number, r: number) => `${c},${r}`;
  const queue: Array<{ col: number; row: number }> = [start];
  const parent = new Map<string, { col: number; row: number } | null>();
  parent.set(key(start.col, start.row), null);

  const dirs = [
    { dc: 0, dr: -1 },
    { dc: 0, dr: 1 },
    { dc: -1, dr: 0 },
    { dc: 1, dr: 0 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (goalPred(cur.col, cur.row)) {
      const path: Array<{ col: number; row: number }> = [];
      let node: { col: number; row: number } | null = cur;
      while (node) {
        path.push(node);
        node = parent.get(key(node.col, node.row)) ?? null;
      }
      return path; // ordered from goal-adjacent back to start
    }

    for (const d of dirs) {
      const nc = cur.col + d.dc;
      const nr = cur.row + d.dr;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
      const nk = key(nc, nr);
      if (parent.has(nk)) continue;
      if (!canPlaceAt("corridor", floor, nc, nr).ok) continue;
      parent.set(nk, cur);
      queue.push({ col: nc, row: nr });
    }
  }

  return null;
}

describe("SkyToon Tower 2D floorplate simulation store", () => {
  beforeEach(() => {
    useGameStore.getState().loadDemoTower();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("1. loads the 2D floorplate demo tower with corridors, all key room types, single-car lifts, and floor-slice controls", () => {
    useGameStore.getState().loadDemoTower();
    const state = useGameStore.getState();

    const roomTypes = new Set(state.rooms.map((r) => r.type));
    expect(roomTypes.has("corridor")).toBe(true);
    expect(roomTypes.has("lobby")).toBe(true);
    expect(roomTypes.has("carpark")).toBe(true);
    expect(roomTypes.has("mall")).toBe(true);
    expect(roomTypes.has("foodcourt")).toBe(true);
    expect(roomTypes.has("commercial")).toBe(true);
    expect(roomTypes.has("residential")).toBe(true);
    expect(roomTypes.has("stairs")).toBe(true);

    // Every room fits inside the 2D floorplate (GRID_COLS x GRID_ROWS)
    for (const r of state.rooms) {
      const def = ROOM_DEFS[r.type];
      expect(r.width).toBe(def.width);
      expect(r.depth).toBe(def.depth);
      expect(r.col).toBeGreaterThanOrEqual(0);
      expect(r.col + r.width).toBeLessThanOrEqual(GRID_COLS);
      expect(r.row).toBeGreaterThanOrEqual(0);
      expect(r.row + r.depth).toBeLessThanOrEqual(GRID_ROWS);
      expect(VALID_DIRS.has(r.facing)).toBe(true);
      expect(typeof r.connected).toBe("boolean");
    }

    // Both standard and express single-car lift wells exist
    const liftTypes = new Set(state.lifts.map((l) => l.type));
    expect(liftTypes.has("standard")).toBe(true);
    expect(liftTypes.has("express")).toBe(true);

    for (const shaft of state.lifts) {
      expect(shaft.col).toBeGreaterThanOrEqual(0);
      expect(shaft.col).toBeLessThan(GRID_COLS);
      expect(shaft.row).toBeGreaterThanOrEqual(0);
      expect(shaft.row).toBeLessThan(GRID_ROWS);
      expect(VALID_DIRS.has(shaft.doorFacing)).toBe(true);
      expect(shaft.car).toBeDefined();
      expect(shaft.car.shaftId).toBe(shaft.id);
      expect(shaft.car.capacity).toBe(LIFT_DEFS[shaft.type].carCapacity);
      expect(typeof shaft.car.isFull).toBe("boolean");
      expect("cars" in shaft).toBe(false);
    }

    // Floor-slice cutaway controls
    const startFloor = state.activeFloor;
    const startCutaway = state.cutawayEnabled;
    useGameStore.getState().toggleCutaway();
    expect(useGameStore.getState().cutawayEnabled).toBe(!startCutaway);
    useGameStore.getState().setCutawayEnabled(true);
    expect(useGameStore.getState().cutawayEnabled).toBe(true);

    useGameStore.getState().setActiveFloor(1);
    expect(useGameStore.getState().activeFloor).toBe(1);
    useGameStore.getState().stepActiveFloor(1);
    expect(useGameStore.getState().activeFloor).toBe(2);
    useGameStore.getState().stepActiveFloor(-1);
    expect(useGameStore.getState().activeFloor).toBe(1);
    expect(Number.isFinite(startFloor)).toBe(true);

    expect(state.funds).toBeGreaterThan(0);
    expect(state.stars).toBeGreaterThanOrEqual(1);
  });

  it("2. validates 2D placement bounds, rectangle overlap, corridor connectivity, floor zones, and sandbox free placement", () => {
    useGameStore.getState().startFreshTower();
    let state = useGameStore.getState();

    if (state.sandboxMode) {
      state.toggleSandbox();
      state = useGameStore.getState();
    }
    useGameStore.setState({ funds: 120000 });
    state = useGameStore.getState();

    // 1. Rejects out-of-bounds (floor, col, row) and multi-tile footprint overflows
    expect(state.canPlaceAt("corridor", 0, -1, 0).ok).toBe(false);
    expect(state.canPlaceAt("corridor", 0, GRID_COLS, 0).ok).toBe(false);
    expect(state.canPlaceAt("corridor", 0, 0, -1).ok).toBe(false);
    expect(state.canPlaceAt("corridor", 0, 0, GRID_ROWS).ok).toBe(false);
    expect(
      state.canPlaceAt(
        "commercial",
        1,
        GRID_COLS - ROOM_DEFS.commercial.width + 1,
        0
      ).ok
    ).toBe(false);
    expect(
      state.canPlaceAt("mall", 1, 0, GRID_ROWS - ROOM_DEFS.mall.depth + 1).ok
    ).toBe(false);

    // 2. Rejects carpark above ground (floor 1) and commercial in basement (floor -1)
    for (let row = 0; row <= GRID_ROWS - ROOM_DEFS.carpark.depth; row++) {
      for (let col = 0; col <= GRID_COLS - ROOM_DEFS.carpark.width; col++) {
        expect(state.canPlaceAt("carpark", 1, col, row).ok).toBe(false);
      }
    }
    for (let row = 0; row <= GRID_ROWS - ROOM_DEFS.commercial.depth; row++) {
      for (let col = 0; col <= GRID_COLS - ROOM_DEFS.commercial.width; col++) {
        expect(state.canPlaceAt("commercial", -1, col, row).ok).toBe(false);
      }
    }

    // 3. Allows carpark in basement and deducts exact cost
    const carparkSlot = findPlaceableSlot("carpark", [-1, -2]);
    expect(carparkSlot).not.toBeNull();

    const fundsBeforeCarpark = useGameStore.getState().funds;
    useGameStore.getState().setTool("carpark");
    expect(
      useGameStore
        .getState()
        .placeAt(carparkSlot!.floor, carparkSlot!.col, carparkSlot!.row)
    ).toBe(true);
    state = useGameStore.getState();
    expect(state.funds).toBe(fundsBeforeCarpark - ROOM_DEFS.carpark.cost);

    // 4. Places 2x2 mall and rejects 2D rectangle overlap on every occupied tile
    const mallSlot = findPlaceableSlot("mall", [1, 2, 0]);
    expect(mallSlot).not.toBeNull();

    const fundsBeforeMall = useGameStore.getState().funds;
    useGameStore.getState().setTool("mall");
    expect(
      useGameStore
        .getState()
        .placeAt(mallSlot!.floor, mallSlot!.col, mallSlot!.row)
    ).toBe(true);
    state = useGameStore.getState();
    expect(state.funds).toBe(fundsBeforeMall - ROOM_DEFS.mall.cost);

    const placedMall = state.rooms.find(
      (r) =>
        r.type === "mall" &&
        r.floor === mallSlot!.floor &&
        r.col === mallSlot!.col &&
        r.row === mallSlot!.row
    );
    expect(placedMall).toBeDefined();

    for (let dr = 0; dr < ROOM_DEFS.mall.depth; dr++) {
      for (let dc = 0; dc < ROOM_DEFS.mall.width; dc++) {
        expect(
          state.canPlaceAt(
            "corridor",
            mallSlot!.floor,
            mallSlot!.col + dc,
            mallSlot!.row + dr
          ).ok
        ).toBe(false);
      }
    }

    // 5. Corridor connectivity: placing a corridor adjacent to an isolated room marks connected = true
    const maxUnlocked = getMaxUnlockedFloor(state.stars, state.sandboxMode);
    const candidateFloors: number[] = [];
    for (let f = 1; f <= Math.min(4, maxUnlocked); f++) {
      candidateFloors.push(f);
    }

    let isolatedTarget: {
      floor: number;
      col: number;
      row: number;
      adj: { col: number; row: number };
      corridorChain: Array<{ col: number; row: number }>;
    } | null = null;

    outer: for (const floor of candidateFloors) {
      const s = useGameStore.getState();
      const hasVerticalLink =
        s.lifts.some((l) => floor >= l.minFloor && floor <= l.maxFloor) ||
        s.rooms.some((r) => r.floor === floor && ROOM_DEFS[r.type].walkable);

      for (let row = 0; row <= GRID_ROWS - ROOM_DEFS.commercial.depth; row++) {
        for (let col = 0; col <= GRID_COLS - ROOM_DEFS.commercial.width; col++) {
          if (!s.canPlaceAt("commercial", floor, col, row).ok) continue;

          const adjCells = getAdjacentCells(
            col,
            row,
            ROOM_DEFS.commercial.width,
            ROOM_DEFS.commercial.depth
          );
          const alreadyTouchingWalkable = adjCells.some((cell) =>
            cellHasWalkableOrLift(floor, cell.col, cell.row, s.rooms, s.lifts)
          );
          if (alreadyTouchingWalkable) continue;

          for (const adj of adjCells) {
            if (!s.canPlaceAt("corridor", floor, adj.col, adj.row).ok) continue;

            if (hasVerticalLink) {
              const chain = findCorridorPath(floor, adj, (c, r) =>
                getAdjacentCells(c, r, 1, 1).some((nb) =>
                  cellHasWalkableOrLift(floor, nb.col, nb.row, s.rooms, s.lifts)
                )
              );
              if (chain && chain.length > 0) {
                isolatedTarget = {
                  floor,
                  col,
                  row,
                  adj,
                  corridorChain: chain,
                };
                break outer;
              }
            } else {
              isolatedTarget = {
                floor,
                col,
                row,
                adj,
                corridorChain: [adj],
              };
              break outer;
            }
          }
        }
      }
    }

    expect(isolatedTarget).not.toBeNull();
    useGameStore.getState().setTool("commercial");
    expect(
      useGameStore
        .getState()
        .placeAt(isolatedTarget!.floor, isolatedTarget!.col, isolatedTarget!.row)
    ).toBe(true);

    const officeBeforeCorridor = useGameStore
      .getState()
      .rooms.find(
        (r) =>
          r.type === "commercial" &&
          r.floor === isolatedTarget!.floor &&
          r.col === isolatedTarget!.col &&
          r.row === isolatedTarget!.row
      );
    expect(officeBeforeCorridor).toBeDefined();
    expect(officeBeforeCorridor!.connected).toBe(false);

    // Build corridors connecting the tower's circulation network up to the office's adjacent tile
    useGameStore.getState().setTool("corridor");
    for (const tile of isolatedTarget!.corridorChain) {
      expect(
        useGameStore
          .getState()
          .placeAt(isolatedTarget!.floor, tile.col, tile.row)
      ).toBe(true);
    }

    const officeAfterCorridor = useGameStore
      .getState()
      .rooms.find((r) => r.id === officeBeforeCorridor!.id);
    expect(officeAfterCorridor).toBeDefined();
    expect(officeAfterCorridor!.connected).toBe(true);

    // 6. Allows free placement in Sandbox mode
    useGameStore.getState().toggleSandbox();
    expect(useGameStore.getState().sandboxMode).toBe(true);

    const sandboxSlot = findPlaceableSlot("foodcourt", [0, 1, 2, 3]);
    expect(sandboxSlot).not.toBeNull();

    const fundsBeforeSandbox = useGameStore.getState().funds;
    useGameStore.getState().setTool("foodcourt");
    expect(
      useGameStore
        .getState()
        .placeAt(sandboxSlot!.floor, sandboxSlot!.col, sandboxSlot!.row)
    ).toBe(true);
    expect(useGameStore.getState().funds).toBe(fundsBeforeSandbox);
  });

  it("3. enforces strictly one lift car per lift well, supports policy & shaft extension, and refunds on 2D demolishAt", () => {
    useGameStore.getState().startFreshTower();
    if (useGameStore.getState().sandboxMode) {
      useGameStore.getState().toggleSandbox();
    }
    useGameStore.setState({ funds: 150000 });

    const state0 = useGameStore.getState();
    const maxUnlocked = getMaxUnlockedFloor(state0.stars, state0.sandboxMode);

    // Prefer a completely clear vertical column so both up and down extensions can be tested
    let liftSlot: { floor: number; col: number; row: number } | null = null;
    for (let row = 0; row < GRID_ROWS && !liftSlot; row++) {
      for (let col = 0; col < GRID_COLS && !liftSlot; col++) {
        if (!state0.canPlaceAt("lift_standard", 0, col, row).ok) continue;
        const blockedVertically =
          state0.rooms.some(
            (r) =>
              col >= r.col &&
              col < r.col + r.width &&
              row >= r.row &&
              row < r.row + r.depth &&
              r.floor >= MIN_FLOOR &&
              r.floor <= maxUnlocked
          ) || state0.lifts.some((l) => l.col === col && l.row === row);
        if (!blockedVertically) {
          liftSlot = { floor: 0, col, row };
        }
      }
    }
    if (!liftSlot) {
      liftSlot = findPlaceableSlot("lift_standard", [0]);
    }
    expect(liftSlot).not.toBeNull();

    const fundsBeforeLift = useGameStore.getState().funds;
    useGameStore.getState().setTool("lift_standard");
    expect(
      useGameStore
        .getState()
        .placeAt(liftSlot!.floor, liftSlot!.col, liftSlot!.row)
    ).toBe(true);

    expect(useGameStore.getState().funds).toBe(
      fundsBeforeLift - LIFT_DEFS.standard.baseCost
    );

    let shaft = useGameStore
      .getState()
      .lifts.find(
        (l) =>
          l.col === liftSlot!.col &&
          l.row === liftSlot!.row &&
          l.type === "standard"
      );
    expect(shaft).toBeDefined();

    // Strictly ONE lift car per lift well
    expect(shaft!.car).toBeDefined();
    expect(shaft!.car.shaftId).toBe(shaft!.id);
    expect(shaft!.car.capacity).toBe(LIFT_DEFS.standard.carCapacity);
    expect(shaft!.car.isFull).toBe(false);
    expect("cars" in shaft!).toBe(false);

    // Cannot overlap another lift well or room at the same (col, row)
    const afterPlace = useGameStore.getState();
    expect(
      afterPlace.canPlaceAt("lift_standard", 0, shaft!.col, shaft!.row).ok
    ).toBe(false);
    expect(
      afterPlace.canPlaceAt("lift_express", 0, shaft!.col, shaft!.row).ok
    ).toBe(false);
    expect(
      afterPlace.canPlaceAt("corridor", 0, shaft!.col, shaft!.row).ok
    ).toBe(false);

    // Policy updates
    useGameStore.getState().setLiftPolicy(shaft!.id, "up_peak");
    shaft = useGameStore.getState().lifts.find((l) => l.id === shaft!.id)!;
    expect(shaft.policy).toBe("up_peak");

    useGameStore.getState().setLiftPolicy(shaft.id, "express_mall");
    shaft = useGameStore.getState().lifts.find((l) => l.id === shaft!.id)!;
    expect(shaft.policy).toBe("express_mall");

    // Extend shaft up and down
    const def = LIFT_DEFS[shaft.type];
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

    // Demolish a placed room cleanly with partial refund
    const mallSlot = findPlaceableSlot("mall", [1, 2, 0]);
    expect(mallSlot).not.toBeNull();
    useGameStore.getState().setTool("mall");
    expect(
      useGameStore
        .getState()
        .placeAt(mallSlot!.floor, mallSlot!.col, mallSlot!.row)
    ).toBe(true);

    const stateAfterRoomBuild = useGameStore.getState();
    const builtMall = stateAfterRoomBuild.rooms.find(
      (r) =>
        r.type === "mall" &&
        r.floor === mallSlot!.floor &&
        r.col === mallSlot!.col &&
        r.row === mallSlot!.row
    );
    expect(builtMall).toBeDefined();

    const fundsAfterRoomBuild = stateAfterRoomBuild.funds;
    const roomCountAfterBuild = stateAfterRoomBuild.rooms.length;

    expect(
      useGameStore
        .getState()
        .demolishAt(mallSlot!.floor, mallSlot!.col, mallSlot!.row)
    ).toBe(true);

    const stateAfterRoomDemolish = useGameStore.getState();
    expect(stateAfterRoomDemolish.rooms.length).toBe(roomCountAfterBuild - 1);
    expect(
      stateAfterRoomDemolish.rooms.some((r) => r.id === builtMall!.id)
    ).toBe(false);
    expect(stateAfterRoomDemolish.funds).toBeGreaterThan(fundsAfterRoomBuild);
    expect(stateAfterRoomDemolish.funds).toBeLessThanOrEqual(
      fundsAfterRoomBuild + ROOM_DEFS.mall.cost
    );

    // Demolish the lift well cleanly with partial refund
    const fundsBeforeLiftDemolish = useGameStore.getState().funds;
    const liftCountBefore = useGameStore.getState().lifts.length;

    expect(
      useGameStore.getState().demolishAt(0, shaft.col, shaft.row)
    ).toBe(true);

    const stateAfterLiftDemolish = useGameStore.getState();
    expect(stateAfterLiftDemolish.lifts.length).toBe(liftCountBefore - 1);
    expect(
      stateAfterLiftDemolish.lifts.some((l) => l.id === shaft!.id)
    ).toBe(false);
    expect(stateAfterLiftDemolish.funds).toBeGreaterThan(
      fundsBeforeLiftDemolish
    );
  });

  it("4. enforces full lift capacity & physical FIFO queue lineup, leaves overflow waiting, and returns for them", () => {
    useGameStore.getState().startFreshTower();

    const shaftId = "test-fifo-shaft";
    const carId = `${shaftId}-car`;
    const officeId = "test-fifo-office";
    const carCapacity = LIFT_DEFS.standard.carCapacity; // 6
    const overflowCount = 3;
    const totalWaiters = carCapacity + overflowCount; // 9

    // Build a clean 2D floorplate with generous lobby/corridor queue room south of lift (4,3)
    const rooms: RoomInstance[] = [];
    let roomIdx = 0;

    // Ground floor (0): lobby row directly in front of south-facing lift door + corridor queue apron
    for (let c = 2; c <= 7; c++) {
      rooms.push({
        id: `test-lobby-${roomIdx++}`,
        type: "lobby",
        floor: 0,
        col: c,
        row: 4,
        width: 1,
        depth: 1,
        facing: "s",
        connected: true,
        occupants: 0,
        capacity: ROOM_DEFS.lobby.capacity,
        satisfaction: 90,
        dailyRevenue: 0,
        variant: 0,
      });
    }
    for (let r = 5; r <= 8; r++) {
      for (let c = 3; c <= 6; c++) {
        rooms.push({
          id: `test-corr-g-${roomIdx++}`,
          type: "corridor",
          floor: 0,
          col: c,
          row: r,
          width: 1,
          depth: 1,
          facing: "s",
          connected: true,
          occupants: 0,
          capacity: ROOM_DEFS.corridor.capacity,
          satisfaction: 90,
          dailyRevenue: 0,
          variant: 0,
        });
      }
    }

    // 3F: corridor at lift door (4,4) -> (5,4) leading into connected commercial office (5,5)
    for (let c = 4; c <= 6; c++) {
      rooms.push({
        id: `test-corr-3f-${roomIdx++}`,
        type: "corridor",
        floor: 3,
        col: c,
        row: 4,
        width: 1,
        depth: 1,
        facing: "s",
        connected: true,
        occupants: 0,
        capacity: ROOM_DEFS.corridor.capacity,
        satisfaction: 90,
        dailyRevenue: 0,
        variant: 0,
      });
    }
    rooms.push({
      id: officeId,
      type: "commercial",
      floor: 3,
      col: 5,
      row: 5,
      width: ROOM_DEFS.commercial.width,
      depth: ROOM_DEFS.commercial.depth,
      facing: "n",
      connected: true,
      occupants: 0,
      capacity: ROOM_DEFS.commercial.capacity,
      satisfaction: 90,
      dailyRevenue: 0,
      variant: 0,
    });

    // Strictly ONE standard lift well starting high enough so the 9 waiters settle in line first
    const shaft: LiftShaft = {
      id: shaftId,
      type: "standard",
      col: 4,
      row: 3,
      doorFacing: "s",
      minFloor: 0,
      maxFloor: 10,
      car: {
        id: carId,
        shaftId,
        currentFloor: 9.5,
        targetFloor: 0,
        direction: -1,
        doorTimer: 0,
        passengerIds: [],
        capacity: carCapacity,
        state: "moving",
        isFull: false,
      },
      policy: "balanced",
      speedFloorsPerSec: LIFT_DEFS.standard.speedFloorsPerSec,
      tripsToday: 0,
      fullRejectionsToday: 0,
      totalWaitSamples: 0,
      totalWaitTimeSec: 0,
      avgWaitSec: 0,
    };

    const people: PersonAgent[] = Array.from(
      { length: totalWaiters },
      (_, i) => ({
        id: `fifo-person-${i}`,
        role: "worker" as const,
        floor: 0,
        col: 4,
        row: 4,
        targetFloor: 3,
        targetCol: 6,
        targetRow: 5.5,
        homeRoomId: officeId,
        destinationRoomId: officeId,
        carId: null,
        state: "waiting_lift" as const,
        stress: 0,
        waitSeconds: (totalWaiters - i) * 0.4,
        staySeconds: 0,
        shirtColor: "#38bdf8",
        pantsColor: "#1e293b",
        skinColor: "#fde6c4",
        ridingCarId: null,
        waitingShaftId: shaftId,
        queueIndex: -1,
        queueTimestamp: 100 + i * 10,
        rejectedByFullTimer: 0,
        route: [
          { kind: "lift" as const, fromFloor: 0, toFloor: 3, col: 4, row: 3, shaftId },
          { kind: "walk" as const, fromFloor: 3, toFloor: 3, col: 4, row: 4 },
          { kind: "walk" as const, fromFloor: 3, toFloor: 3, col: 6, row: 5.5 },
        ],
      })
    );

    // Use late_night (02:00) with no residential rooms so no random commuters interfere
    useGameStore.setState({
      day: 1,
      timeMinutes: 120,
      speed: 1,
      stars: 3,
      funds: 50000,
      sandboxMode: false,
      rooms,
      lifts: [shaft],
      // Render/storage order must never determine boarding priority.
      people: [...people].reverse(),
      cars: [],
    });

    // Phase A: Advance ticks while lift descends from 9.5F toward 0F (~2.0s; lift arrives at ~3.06s)
    for (let step = 0; step < 20; step++) {
      useGameStore.getState().tick(0.1);
    }

    const beforeArrival = useGameStore.getState();
    const liftApproaching = beforeArrival.lifts.find((l) => l.id === shaftId)!;
    expect(liftApproaching.car.currentFloor).toBeGreaterThan(0.5);
    expect(liftApproaching.car.passengerIds.length).toBe(0);

    const queuedWaiters = beforeArrival.people.filter(
      (p) =>
        p.id.startsWith("fifo-person-") &&
        p.state === "waiting_lift" &&
        p.waitingShaftId === shaftId
    );
    expect(queuedWaiters.length).toBe(totalWaiters);

    // Verify sequential FIFO queueIndex (0..8)
    for (let i = 0; i < totalWaiters; i++) {
      const waiter = queuedWaiters.find((p) => p.id === `fifo-person-${i}`);
      expect(waiter).toBeDefined();
      expect(waiter!.queueIndex).toBe(i);
    }

    // Verify every waiting person has distinct, spaced 2D (col, row) queue coordinates
    for (let i = 0; i < queuedWaiters.length; i++) {
      for (let j = i + 1; j < queuedWaiters.length; j++) {
        const dist = Math.hypot(
          queuedWaiters[i].col - queuedWaiters[j].col,
          queuedWaiters[i].row - queuedWaiters[j].row
        );
        expect(dist).toBeGreaterThan(0.05);
      }
    }

    // Phase B: Advance ticks until lift reaches floor 0, boards strictly capacity (6), and rejects overflow (3)
    const rejectedTimerObserved = new Set<string>();
    let boardedFullObserved = false;

    for (let step = 0; step < 90; step++) {
      useGameStore.getState().tick(0.05);
      const s = useGameStore.getState();
      const currentShaft = s.lifts.find((l) => l.id === shaftId)!;

      for (const p of s.people) {
        if (p.id.startsWith("fifo-person-") && p.rejectedByFullTimer > 0) {
          rejectedTimerObserved.add(p.id);
        }
      }

      if (
        currentShaft.car.passengerIds.length === carCapacity &&
        currentShaft.fullRejectionsToday > 0 &&
        rejectedTimerObserved.size >= overflowCount
      ) {
        boardedFullObserved = true;
        break;
      }
    }

    expect(boardedFullObserved).toBe(true);

    const afterBoarding = useGameStore.getState();
    const fullShaft = afterBoarding.lifts.find((l) => l.id === shaftId)!;

    // Strictly car.capacity (6) passengers boarded in FIFO order
    expect(fullShaft.car.passengerIds.length).toBe(carCapacity);
    expect(fullShaft.car.isFull).toBe(true);
    expect(fullShaft.fullRejectionsToday).toBeGreaterThan(0);
    expect(afterBoarding.metrics.fullRejectionsToday).toBeGreaterThan(0);

    const expectedBoarded = Array.from(
      { length: carCapacity },
      (_, i) => `fifo-person-${i}`
    );
    expect([...fullShaft.car.passengerIds].sort()).toEqual(
      [...expectedBoarded].sort()
    );

    // Remaining 3 people stayed waiting in line with rejectedByFullTimer > 0
    const overflowIds = Array.from(
      { length: overflowCount },
      (_, i) => `fifo-person-${carCapacity + i}`
    );
    for (const id of overflowIds) {
      expect(rejectedTimerObserved.has(id)).toBe(true);
    }

    // Tick once more to guarantee queue re-indexing has updated for the 3 remaining waiters
    useGameStore.getState().tick(0.05);
    const afterShuffle = useGameStore.getState();
    const remainingWaiters = overflowIds.map((id) =>
      afterShuffle.people.find((p) => p.id === id)
    );
    for (let i = 0; i < overflowCount; i++) {
      const p = remainingWaiters[i];
      expect(p).toBeDefined();
      expect(p!.state).toBe("waiting_lift");
      expect(p!.waitingShaftId).toBe(shaftId);
      expect(p!.queueIndex).toBe(i);
    }

    // Later arrivals must queue behind the original overflow, even when stored first.
    const lateCount = carCapacity - overflowCount + 1;
    const lastLateId = `late-person-${lateCount - 1}`;
    const laterArrivals = Array.from({ length: lateCount }, (_, i) => ({
      ...remainingWaiters[0]!,
      id: `late-person-${i}`,
      col: 4,
      row: 4,
      waitSeconds: 0,
      queueTimestamp: 100000 + i,
      queueIndex: -1,
      rejectedByFullTimer: 0,
      route: remainingWaiters[0]!.route.map((step) => ({ ...step })),
    }));
    useGameStore.setState({ people: [...laterArrivals, ...afterShuffle.people] });

    // Phase C: Continue simulation so the lift delivers the first batch to 3F and returns to pick up overflow first
    const overflowPickedUp = new Set<string>();
    for (let step = 0; step < 260; step++) {
      useGameStore.getState().tick(0.1);
      const s = useGameStore.getState();

      const returningCar = s.lifts.find((lift) => lift.id === shaftId)!.car;
      if (returningCar.passengerIds.some((id) => overflowIds.includes(id))) {
        expect(returningCar.passengerIds).toEqual(expect.arrayContaining(overflowIds));
        expect(returningCar.passengerIds).not.toContain(lastLateId);
      }

      for (const id of overflowIds) {
        const p = s.people.find((agent) => agent.id === id);
        if (
          p &&
          (p.state === "riding_lift" ||
            p.state === "inside_room" ||
            Math.round(p.floor) === 3)
        ) {
          overflowPickedUp.add(id);
        }
      }

      if (overflowPickedUp.size === overflowCount) {
        break;
      }
    }

    expect(overflowPickedUp.size).toBe(overflowCount);
    const finalAfterReturn = useGameStore.getState();
    for (const id of overflowIds) {
      const p = finalAfterReturn.people.find((agent) => agent.id === id);
      if (p) {
        expect(p.state).not.toBe("waiting_lift");
      }
    }
  });

  it("5. advances live 2D simulation: moves cars into basement carparks, moves people in 2D corridors & lifts, earns revenue, and computes finite metrics", () => {
    useGameStore.getState().loadDemoTower();
    useGameStore.getState().setSpeed(4);

    const initialState = useGameStore.getState();
    const startTotalMinutes =
      initialState.day * 1440 + initialState.timeMinutes;
    const initialFunds = initialState.funds;
    const initialCarFloors = new Map<string, number>();
    for (const shaft of initialState.lifts) {
      initialCarFloors.set(shaft.car.id, shaft.car.currentFloor);
    }

    let sawLiftMove = false;
    let sawPeople = false;
    let sawPersonMovement2D = false;
    let sawCars = false;
    let sawCarMovement = false;
    let sawRevenue = false;

    const seenPersonCoords = new Map<
      string,
      { floor: number; col: number; row: number }
    >();
    const seenCarCoords = new Map<
      string,
      { x: number; y: number; z: number; state: string }
    >();

    for (let step = 0; step < 500; step++) {
      useGameStore.getState().tick(0.1);
      const s = useGameStore.getState();

      if (s.people.length > 0) {
        sawPeople = true;
        for (const p of s.people) {
          expect(Number.isFinite(p.col)).toBe(true);
          expect(Number.isFinite(p.row)).toBe(true);
          expect(Number.isFinite(p.floor)).toBe(true);

          const prev = seenPersonCoords.get(p.id);
          if (
            prev &&
            (Math.abs(prev.floor - p.floor) > 0.01 ||
              Math.abs(prev.col - p.col) > 0.01 ||
              Math.abs(prev.row - p.row) > 0.01)
          ) {
            sawPersonMovement2D = true;
          }
          seenPersonCoords.set(p.id, { floor: p.floor, col: p.col, row: p.row });
        }
      }

      if (s.cars.length > 0) {
        sawCars = true;
        for (const c of s.cars) {
          const prev = seenCarCoords.get(c.id);
          if (
            prev &&
            (Math.abs(prev.x - c.x) > 0.01 ||
              Math.abs(prev.y - c.y) > 0.01 ||
              Math.abs(prev.z - c.z) > 0.01 ||
              prev.state !== c.state)
          ) {
            sawCarMovement = true;
          }
          seenCarCoords.set(c.id, { x: c.x, y: c.y, z: c.z, state: c.state });
        }
      }

      for (const shaft of s.lifts) {
        if (shaft.tripsToday > 0) sawLiftMove = true;
        const startFloor = initialCarFloors.get(shaft.car.id);
        if (
          startFloor !== undefined &&
          Math.abs(shaft.car.currentFloor - startFloor) > 0.05
        ) {
          sawLiftMove = true;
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
    expect(sawPersonMovement2D).toBe(true);
    expect(sawCars).toBe(true);
    expect(sawCarMovement).toBe(true);
    expect(sawRevenue).toBe(true);

    const { metrics } = finalState;
    expect(Number.isFinite(metrics.avgSatisfaction)).toBe(true);
    expect(metrics.avgSatisfaction).toBeGreaterThanOrEqual(0);
    expect(metrics.avgSatisfaction).toBeLessThanOrEqual(100);
    expect(Number.isFinite(metrics.avgLiftWaitSec)).toBe(true);
    expect(metrics.avgLiftWaitSec).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(metrics.maxQueueLength)).toBe(true);
    expect(metrics.maxQueueLength).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(metrics.fullRejectionsToday)).toBe(true);
    expect(metrics.fullRejectionsToday).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(metrics.population)).toBe(true);
    expect(metrics.population).toBeGreaterThanOrEqual(0);

    const floorEntries = Object.values(metrics.floorStats);
    expect(floorEntries.length).toBeGreaterThan(0);
    for (const stat of floorEntries) {
      expect(Number.isFinite(stat.avgWaitSec)).toBe(true);
      expect(Number.isFinite(stat.congestion)).toBe(true);
      expect(Number.isFinite(stat.maxQueueLength)).toBe(true);
      expect(stat.maxQueueLength).toBeGreaterThanOrEqual(0);
      expect(stat.waitingCount).toBeGreaterThanOrEqual(0);
      expect(stat.peopleCount).toBeGreaterThanOrEqual(0);
    }
  }, 15_000);

  it("6. roundtrips 2D rooms (col, row, facing), single-car lifts, funds, day, and stars via localStorage", () => {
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
    const expectedRooms = snapshot.rooms.map((r) => ({
      id: r.id,
      type: r.type,
      floor: r.floor,
      col: r.col,
      row: r.row,
      width: r.width,
      depth: r.depth,
      facing: r.facing,
    }));
    const expectedLifts = snapshot.lifts.map((l) => ({
      id: l.id,
      type: l.type,
      col: l.col,
      row: l.row,
      doorFacing: l.doorFacing,
      minFloor: l.minFloor,
      maxFloor: l.maxFloor,
      policy: l.policy,
      carCapacity: l.car.capacity,
    }));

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

    expect(
      restored.rooms.map((r) => ({
        id: r.id,
        type: r.type,
        floor: r.floor,
        col: r.col,
        row: r.row,
        width: r.width,
        depth: r.depth,
        facing: r.facing,
      }))
    ).toEqual(expectedRooms);

    expect(
      restored.lifts.map((l) => ({
        id: l.id,
        type: l.type,
        col: l.col,
        row: l.row,
        doorFacing: l.doorFacing,
        minFloor: l.minFloor,
        maxFloor: l.maxFloor,
        policy: l.policy,
        carCapacity: l.car.capacity,
      }))
    ).toEqual(expectedLifts);

    expect(
      restored.lifts.find((l) => l.id === targetLift.id)?.policy
    ).toBe("down_peak");
  });
});
