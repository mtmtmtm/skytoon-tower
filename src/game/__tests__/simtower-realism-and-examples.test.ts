import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  B1_CAR_GATE_ROW,
  B1_CAR_IN_ROW,
  B1_CAR_OUT_ROW,
  INITIAL_PLOT_BOUNDS,
  isStaffRole,
  LAND_EXPANSION_COST,
  ROOM_DEFS,
} from "../constants";
import { createTaipei101TowerState } from "../examples/taipei101RebuildPreset";
import {
  cellKey,
  computeCarExitPath,
  computeCarRoadPath,
  diagnoseCarParkConnection,
  getCarRampEndpoints,
  getConnectedRoadCells,
  updateRoomConnectivity,
} from "../pathfinding";
import {
  createDemoTowerState,
  createFreshTowerState,
  makeLiftShaft,
  makeRoom,
} from "../presets";
import { makePerson } from "../simulation";
import type { ExampleTowerId, LiftShaft, PlotBounds, RoomInstance } from "../types";
import { useGameStore } from "../../store/useGameStore";

const EXAMPLE_IDS: ExampleTowerId[] = ["hk_ifc1", "burj_khalifa", "marina_bay_sands", "taipei_101"];

function layoutKey(rooms: RoomInstance[], lifts: LiftShaft[]): string {
  const roomKey = rooms
    .map((r) => `${r.type}:${r.floor}:${r.col}:${r.row}:${r.width}x${r.depth}`)
    .sort()
    .join("|");
  const liftKey = lifts
    .map((l) => `${l.type}:${l.col}:${l.row}:${l.minFloor}-${l.maxFloor}`)
    .sort()
    .join("|");
  return `${roomKey}#${liftKey}`;
}

function sameFloorOverlaps(rooms: RoomInstance[], lifts: LiftShaft[]): string[] {
  const hits: string[] = [];
  const cells = new Map<string, string>();
  const take = (floor: number, col: number, row: number, id: string) => {
    const key = cellKey(floor, col, row);
    const prev = cells.get(key);
    if (prev) hits.push(`${key} ${prev} & ${id}`);
    else cells.set(key, id);
  };
  for (const room of rooms) {
    for (let col = room.col; col < room.col + room.width; col++) {
      for (let row = room.row; row < room.row + room.depth; row++) {
        take(room.floor, col, row, room.id);
      }
    }
  }
  for (const lift of lifts) {
    for (let floor = lift.minFloor; floor <= lift.maxFloor; floor++) {
      take(floor, lift.col, lift.row, lift.id);
    }
  }
  return hits;
}

function verticalClearanceViolations(rooms: RoomInstance[], lifts: LiftShaft[]): string[] {
  const hits: string[] = [];
  const blocked = new Map<string, string>();
  const take = (floor: number, col: number, row: number, id: string) => {
    const key = cellKey(floor, col, row);
    const prev = blocked.get(key);
    if (prev && prev !== id) {
      // Vertically stacked stairs in the same (col, row) column are valid continuous stairwells
      if (prev.startsWith("stairs:") && id.startsWith("stairs:")) return;
      hits.push(`${key} ${prev} & ${id}`);
    } else blocked.set(key, id);
  };
  for (const room of rooms) {
    const rises =
      room.type === "stairs" ||
      room.type === "car_ramp" ||
      (room.heightFloors ?? ROOM_DEFS[room.type].heightFloors ?? 1) >= 2;
    const span = rises ? 2 : 1;
    for (let df = 0; df < span; df++) {
      for (let col = room.col; col < room.col + room.width; col++) {
        for (let row = room.row; row < room.row + room.depth; row++) {
          take(room.floor + df, col, row, `${room.type}:${room.id}`);
        }
      }
    }
  }
  for (const lift of lifts) {
    for (let floor = lift.minFloor; floor <= lift.maxFloor; floor++) {
      take(floor, lift.col, lift.row, `lift:${lift.id}`);
    }
  }
  return hits;
}

function insidePlot(room: RoomInstance, bounds: PlotBounds): boolean {
  return (
    room.col >= bounds.minCol &&
    room.row >= bounds.minRow &&
    room.col + room.width - 1 <= bounds.maxCol &&
    room.row + room.depth - 1 <= bounds.maxRow
  );
}

describe("SimTower realism & iconic example towers", () => {
  beforeEach(() => {
    useGameStore.getState().startFreshTower();
    useGameStore.setState({ speed: 1, sandboxMode: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("spawns persistent security and cleaning staff who use service lifts, calm crowds, and clean hotels", () => {
    expect(isStaffRole("security_guard")).toBe(true);
    expect(isStaffRole("cleaner")).toBe(true);
    expect(isStaffRole("worker")).toBe(false);

    const freshTower = createFreshTowerState();
    const demoTower = createDemoTowerState();
    // Fresh starter tower has no Security Hub yet -> zero security guards!
    expect(freshTower.people.some((p) => p.role === "security_guard")).toBe(false);
    expect(freshTower.people.some((p) => p.role === "cleaner")).toBe(true);
    // Demo tower has connected Security Hubs -> spawns security guards & cleaners!
    expect(demoTower.people.some((p) => p.role === "security_guard")).toBe(true);
    expect(demoTower.people.some((p) => p.role === "cleaner")).toBe(true);

    const service = makeLiftShaft("service", 5, 4, 0, 3);
    service.doorFacing = "s";
    const lobby = makeRoom("lobby", 0, 5, 5);
    const landing = makeRoom("corridor", 3, 5, 5);
    const housekeeping = makeRoom("housekeeping", 3, 5, 6);
    housekeeping.facing = "n";
    const rooms = [lobby, landing, housekeeping];
    const lifts = [service];
    const guard = makePerson("security_guard", lobby, housekeeping, rooms, lifts);
    const cleaner = makePerson("cleaner", lobby, housekeeping, rooms, lifts);
    const worker = makePerson("worker", lobby, housekeeping, rooms, lifts);
    expect(guard).not.toBeNull();
    expect(cleaner).not.toBeNull();
    expect(worker).toBeNull();
    for (const staff of [guard!, cleaner!]) {
      const ride = staff.route.find((step) => step.kind === "lift");
      expect(ride?.shaftId).toBe(service.id);
    }

    const fresh = useGameStore.getState();
    const anchor = fresh.rooms.find((r) => r.floor === 0 && r.type === "lobby" && r.col === 4 && r.row === 4);
    const mall = fresh.rooms.find((r) => r.type === "mall" && r.connected);
    expect(anchor).toBeTruthy();
    expect(mall).toBeTruthy();
    const patrolGuard = makePerson("security_guard", anchor!, mall!, fresh.rooms, fresh.lifts);
    const visitor = makePerson("shopper", anchor!, mall!, fresh.rooms, fresh.lifts);
    expect(patrolGuard && visitor).toBeTruthy();
    patrolGuard!.state = "inside_room";
    patrolGuard!.staySeconds = 40;
    patrolGuard!.floor = 0;
    patrolGuard!.col = 4;
    patrolGuard!.row = 4;
    visitor!.state = "inside_room";
    visitor!.staySeconds = 40;
    visitor!.floor = 0;
    visitor!.col = 4.4;
    visitor!.row = 4.2;
    visitor!.stress = 80;
    useGameStore.setState({ people: [patrolGuard!, visitor!], speed: 1 });
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    useGameStore.getState().tick(1);
    const calmed = useGameStore.getState().people.find((p) => p.id === visitor!.id);
    expect(calmed).toBeTruthy();
    expect(calmed!.stress).toBeLessThan(80);

    const hotel = makeRoom("hotel", 0, 5, 6);
    hotel.cleanliness = "dirty";
    hotel.dirtySeconds = 1;
    hotel.connected = true;
    hotel.facing = "w";
    const desk = fresh.rooms.find((r) => r.floor === 0 && r.type === "lobby" && r.col === 4 && r.row === 6)!;
    const houseCleaner = makePerson("cleaner", desk, hotel, [...fresh.rooms, hotel], fresh.lifts);
    expect(houseCleaner).not.toBeNull();
    houseCleaner!.state = "inside_room";
    houseCleaner!.staySeconds = 0;
    houseCleaner!.destinationRoomId = hotel.id;
    houseCleaner!.floor = hotel.floor;
    houseCleaner!.col = hotel.col;
    houseCleaner!.row = hotel.row;
    useGameStore.setState({
      rooms: [...useGameStore.getState().rooms, hotel],
      people: [houseCleaner!],
      speed: 1,
    });
    useGameStore.getState().tick(0.25);
    const cleaned = useGameStore.getState().rooms.find((r) => r.id === hotel.id);
    expect(cleaned?.cleanliness).toBe("clean");
    expect(cleaned?.dirtySeconds ?? 0).toBe(0);
  });

  it("leases mall, food court, and office tenants from footfall instead of opening them immediately", () => {
    useGameStore.setState({ funds: 250000, stars: 3, speed: 1 });
    const store = useGameStore.getState();

    store.setTool("mall");
    expect(store.placeAt(0, 0, 0)).toBe(true);
    store.setTool("mall");
    expect(store.placeAt(0, 7, 2)).toBe(true);
    store.setTool("foodcourt");
    expect(store.placeAt(0, 5, 2)).toBe(true);
    store.setTool("commercial");
    expect(store.placeAt(1, 1, 5)).toBe(true);

    const placed = () => useGameStore.getState().rooms;
    const isolated = placed().find((r) => r.type === "mall" && r.floor === 0 && r.col === 0 && r.row === 0)!;
    const atriumMall = placed().find((r) => r.type === "mall" && r.floor === 0 && r.col === 7)!;
    const diner = placed().find((r) => r.type === "foodcourt" && r.floor === 0 && r.col === 5)!;
    const office = placed().find((r) => r.type === "commercial" && r.floor === 1 && r.col === 1 && r.row === 5)!;
    for (const room of [isolated, atriumMall, diner, office]) {
      expect(room.vacant).toBe(true);
      expect(room.leaseProgress).toBe(0);
    }
    expect(isolated.connected).toBe(false);
    expect(atriumMall.connected).toBe(true);
    expect(diner.connected).toBe(true);

    vi.spyOn(Math, "random").mockReturnValue(0.99);
    for (let n = 0; n < 8; n++) {
      const now = useGameStore.getState().rooms;
      const mallOpen = now.find((r) => r.id === atriumMall.id);
      const foodOpen = now.find((r) => r.id === diner.id);
      if (mallOpen && !mallOpen.vacant && foodOpen && !foodOpen.vacant) break;
      useGameStore.getState().tick(10);
    }

    const after = useGameStore.getState().rooms;
    expect(after.find((r) => r.id === atriumMall.id)?.vacant).toBe(false);
    expect(after.find((r) => r.id === diner.id)?.vacant).toBe(false);
    const stillDark = after.find((r) => r.id === isolated.id)!;
    expect(stillDark.connected).toBe(false);
    expect(stillDark.vacant).toBe(true);
    expect(stillDark.leaseProgress ?? 0).toBe(0);
  });

  it("turns ground and sky-lobby corridors into lobbies and round-trips an expanded plot in v4 saves", () => {
    useGameStore.setState({ funds: 80000, stars: 1, speed: 0 });
    const store = useGameStore.getState();
    expect(store.canPlaceAt("corridor", 0, 10, 2).ok).toBe(false);

    store.setTool("corridor");
    expect(store.placeAt(0, 0, 8)).toBe(true);
    expect(
      useGameStore.getState().rooms.find((r) => r.floor === 0 && r.col === 0 && r.row === 8)?.type,
    ).toBe("lobby");
    expect(store.placeAt(5, 2, 2)).toBe(true);
    expect(
      useGameStore.getState().rooms.find((r) => r.floor === 5 && r.col === 2 && r.row === 2)?.type,
    ).toBe("lobby");

    const beforeFunds = useGameStore.getState().funds;
    const beforeMax = useGameStore.getState().plotBounds.maxCol;
    expect(useGameStore.getState().expandPlot("e")).toBe(true);
    expect(useGameStore.getState().plotBounds.maxCol).toBe(beforeMax + 2);
    expect(useGameStore.getState().funds).toBe(beforeFunds - LAND_EXPANSION_COST);
    expect(LAND_EXPANSION_COST).toBe(8000);
    expect(useGameStore.getState().lastSoundEvent?.type).toBe("land_expand");

    expect(useGameStore.getState().canPlaceAt("corridor", 0, 10, 2).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("garden", 0, 11, 3).ok).toBe(true);
    useGameStore.getState().setTool("corridor");
    expect(useGameStore.getState().placeAt(0, 10, 2)).toBe(true);
    useGameStore.getState().setTool("garden");
    expect(useGameStore.getState().placeAt(0, 11, 3)).toBe(true);
    expect(useGameStore.getState().rooms.some((r) => r.col === 10 || r.col === 11)).toBe(true);

    const savedBounds = { ...useGameStore.getState().plotBounds };
    const json = useGameStore.getState().exportTowerJson();
    const parsed = JSON.parse(json) as { version: number; plotBounds: PlotBounds };
    expect(parsed.version).toBe(4);
    expect(parsed.plotBounds).toEqual(savedBounds);

    useGameStore.getState().startFreshTower();
    expect(useGameStore.getState().plotBounds).toEqual(INITIAL_PLOT_BOUNDS);
    expect(useGameStore.getState().importTowerJson(json)).toBe(true);
    expect(useGameStore.getState().plotBounds).toEqual(savedBounds);
  });

  it("keeps 1×1 car parks disconnected until a road reaches the B1 west gate, including B2 via the ramp", () => {
    expect(ROOM_DEFS.carpark.width).toBe(1);
    expect(ROOM_DEFS.carpark.depth).toBe(1);
    expect(ROOM_DEFS.carpark.capacity).toBe(1);
    expect(ROOM_DEFS.car_ramp.width).toBe(2);
    expect(ROOM_DEFS.car_ramp.depth).toBe(1);

    const bounds = { ...INITIAL_PLOT_BOUNDS };
    const lift = makeLiftShaft("standard", 4, 3, -2, 0);
    lift.doorFacing = "s";
    const spine: RoomInstance[] = [];
    for (const floor of [-2, -1, 0]) {
      for (let col = 0; col <= 9; col++) {
        spine.push(makeRoom(floor === 0 ? "lobby" : "corridor", floor, col, 4));
      }
    }
    const lone = makeRoom("carpark", -1, 1, 6);
    let rooms = updateRoomConnectivity([...spine, lone], [lift], bounds);
    expect(rooms.find((r) => r.id === lone.id)?.connected).toBe(false);
    expect(computeCarRoadPath(lone, rooms, bounds)).toBeNull();

    const islandRoad = makeRoom("road", -1, 8, 8);
    const islandPark = makeRoom("carpark", -1, 8, 9);
    islandPark.facing = "n";
    rooms = updateRoomConnectivity([...spine, lone, islandRoad, islandPark], [lift], bounds);
    expect(rooms.find((r) => r.id === islandPark.id)?.connected).toBe(false);

    // B1 roads connect BOTH Entrance (0, 5) AND Exit (0, 6), plus B1 highExit (9, 5) of the east-climbing B2 ramp at (7, 5)!
    const b1Roads = [
      [0, 5],
      [0, 6],
      [1, 5],
      [2, 5],
      [2, 6],
      [3, 6],
      [4, 6],
      [4, 5],
      [5, 5],
      [6, 5],
      [6, 6],
      [7, 6],
      [8, 6],
      [9, 6],
      [9, 5],
    ].map(([col, row]) => makeRoom("road", -1, col!, row!));
    const b1Park = makeRoom("carpark", -1, 1, 6);
    b1Park.facing = "n";
    // Horizontal ramp at (-2, 7, 5) facing East: lowApproach = B2 (6, 5), highExit = B1 (9, 5)
    const ramp = makeRoom("car_ramp", -2, 7, 5, 0);
    ramp.facing = "e";
    const ep = getCarRampEndpoints(ramp);
    expect(ep.lowApproach).toEqual({ floor: -2, col: 6, row: 5 });
    expect(ep.highExit).toEqual({ floor: -1, col: 9, row: 5 });
    const b2Roads = [
      [4, 5],
      [5, 5],
      [6, 5],
    ].map(([col, row]) => makeRoom("road", -2, col!, row!));
    const b2Park = makeRoom("carpark", -2, 4, 6);
    b2Park.facing = "n";
    rooms = updateRoomConnectivity(
      [...spine, islandRoad, islandPark, ...b1Roads, b1Park, ramp, ...b2Roads, b2Park],
      [lift],
      bounds,
    );

    expect(getConnectedRoadCells(rooms, bounds).has(cellKey(-1, bounds.minCol, B1_CAR_IN_ROW))).toBe(
      true,
    );
    expect(getConnectedRoadCells(rooms, bounds).has(cellKey(-1, bounds.minCol, B1_CAR_OUT_ROW))).toBe(
      true,
    );
    expect(rooms.find((r) => r.id === b1Park.id)?.connected).toBe(true);
    expect(rooms.find((r) => r.id === b2Park.id)?.connected).toBe(true);
    expect(rooms.find((r) => r.id === ramp.id)?.connected).toBe(true);
    expect(rooms.find((r) => r.id === islandPark.id)?.connected).toBe(false);

    const b1Path = computeCarRoadPath(rooms.find((r) => r.id === b1Park.id)!, rooms, bounds);
    const b1ExitPath = computeCarExitPath(rooms.find((r) => r.id === b1Park.id)!, rooms, bounds);
    const b2Path = computeCarRoadPath(rooms.find((r) => r.id === b2Park.id)!, rooms, bounds);
    const b2ExitPath = computeCarExitPath(rooms.find((r) => r.id === b2Park.id)!, rooms, bounds);
    expect(b1Path).not.toBeNull();
    expect(b1ExitPath).not.toBeNull();
    expect(b2Path).not.toBeNull();
    expect(b2ExitPath).not.toBeNull();
    expect(b1Path![0]).toMatchObject({ floor: -1, col: 0, row: B1_CAR_IN_ROW });
    expect(b1ExitPath![b1ExitPath!.length - 1]).toMatchObject({ floor: -1, col: 0, row: B1_CAR_OUT_ROW });
    expect(b1Path![b1Path!.length - 1]).toMatchObject({ floor: -1, col: b1Park.col, row: b1Park.row });
    expect(b2Path!.some((cell) => cell.floor === -2)).toBe(true);
    expect(b2Path!.some((cell) => cell.floor === -1)).toBe(true);
    expect(b2ExitPath![b2ExitPath!.length - 1]).toMatchObject({ floor: -1, col: 0, row: B1_CAR_OUT_ROW });
    expect(computeCarRoadPath(rooms.find((r) => r.id === islandPark.id)!, rooms, bounds)).toBeNull();
  });

  it("grants garden zen and blocks the floor above double-height cinema and ski halls", () => {
    const bounds = { ...INITIAL_PLOT_BOUNDS };
    const base = [
      makeRoom("lobby", 0, 2, 4),
      makeRoom("corridor", 0, 2, 3),
      makeRoom("corridor", 0, 2, 2),
      makeRoom("corridor", 0, 1, 2),
      makeRoom("corridor", 0, 0, 2),
      makeRoom("commercial", 0, 0, 0),
    ];
    const without = updateRoomConnectivity(base, [], bounds).find((r) => r.type === "commercial")!;
    const withGarden = updateRoomConnectivity(
      [...base, makeRoom("garden", 0, 3, 2)],
      [],
      bounds,
    ).find((r) => r.type === "commercial")!;
    expect(without.connected).toBe(true);
    expect(withGarden.connected).toBe(true);
    expect(withGarden.synergyTags).toContain("garden_zen");
    expect(without.synergyTags ?? []).not.toContain("garden_zen");
    expect((withGarden.synergyBonus ?? 0) - (without.synergyBonus ?? 0)).toBe(8);

    expect(ROOM_DEFS.cinema.heightFloors).toBe(2);
    expect(ROOM_DEFS.ski.heightFloors).toBe(2);
    useGameStore.setState({ funds: 500000, stars: 5, speed: 0 });
    useGameStore.getState().setTool("cinema");
    expect(useGameStore.getState().placeAt(1, 0, 6)).toBe(true);
    const cinema = useGameStore.getState().rooms.find((r) => r.type === "cinema")!;
    expect(cinema.heightFloors).toBe(2);
    expect(cinema.width).toBe(3);
    expect(cinema.depth).toBe(2);
    expect(useGameStore.getState().canPlaceAt("corridor", 2, 0, 6).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("corridor", 2, 2, 7).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("corridor", 2, 3, 6).ok).toBe(true);

    useGameStore.getState().setTool("ski");
    expect(useGameStore.getState().placeAt(3, 0, 6)).toBe(true);
    const ski = useGameStore.getState().rooms.find((r) => r.type === "ski")!;
    expect(ski.heightFloors).toBe(2);
    expect(useGameStore.getState().canPlaceAt("mall", 4, 0, 6).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("corridor", 4, 1, 7).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("corridor", 4, 3, 6).ok).toBe(true);
  });

  it("loads all four landmark towers with a clear plate, drivable B1 roads, and finite ticks", () => {
    const demoKey = layoutKey(createDemoTowerState().rooms, createDemoTowerState().lifts);

    for (const id of EXAMPLE_IDS) {
      useGameStore.getState().loadExampleTower(id);
      const state = useGameStore.getState();
      const bounds = state.plotBounds;
      expect(state.rooms.length).toBeGreaterThan(0);
      expect(state.lifts.length).toBeGreaterThan(0);
      // Opens in see-inside view (not sealed Full Tower)
      expect(state.cutawayEnabled).toBe(true);
      // Unrestricted real-life landmark height (15F+!)
      const topFloor = Math.max(...state.rooms.map((r) => r.floor));
      expect(topFloor).toBeGreaterThanOrEqual(15);
      expect(state.rooms.some((r) => r.type === "atrium")).toBe(true);
      expect(state.rooms.some((r) => r.type === "stage")).toBe(true);
      expect(state.rooms.some((r) => r.type === "metro")).toBe(true);

      for (const room of state.rooms) expect(insidePlot(room, bounds)).toBe(true);
      for (const lift of state.lifts) {
        expect(lift.col).toBeGreaterThanOrEqual(bounds.minCol);
        expect(lift.col).toBeLessThanOrEqual(bounds.maxCol);
        expect(lift.row).toBeGreaterThanOrEqual(bounds.minRow);
        expect(lift.row).toBeLessThanOrEqual(bounds.maxRow);
      }

      const strict = layoutKey(state.rooms, state.lifts) !== demoKey;
      expect(sameFloorOverlaps(state.rooms, state.lifts)).toEqual([]);
      if (strict) {
        expect(verticalClearanceViolations(state.rooms, state.lifts)).toEqual([]);
        expect(state.rooms.filter((r) => !r.connected).map((r) => `${r.type}@${r.floor}:${r.col},${r.row}`)).toEqual(
          [],
        );
      }

      const gate = cellKey(-1, bounds.minCol, B1_CAR_GATE_ROW);
      const carparks = state.rooms.filter((r) => r.type === "carpark");
      if (carparks.length > 0) {
        expect(getConnectedRoadCells(state.rooms, bounds).has(gate)).toBe(true);
        const linked = carparks.filter((r) => r.connected);
        expect(linked.length).toBeGreaterThan(0);
        if (strict) expect(linked.length).toBe(carparks.length);
        const path = computeCarRoadPath(linked[0], state.rooms, bounds);
        expect(path).not.toBeNull();
        expect(path!.length).toBeGreaterThan(2);
        expect(path![0]).toMatchObject({ floor: -1, col: bounds.minCol, row: B1_CAR_GATE_ROW });
      }

      vi.spyOn(Math, "random").mockReturnValue(0.99);
      expect(() => useGameStore.getState().tick(0.5)).not.toThrow();
      vi.restoreAllMocks();
      const metrics = useGameStore.getState().metrics;
      for (const value of [
        metrics.population,
        metrics.avgSatisfaction,
        metrics.avgLiftWaitSec,
        metrics.powerSatisfaction,
        metrics.efficiencyScore,
        metrics.dailyIncome,
        metrics.dailyExpenses,
        metrics.netCashflow,
        metrics.throughputPaxPerMin,
        metrics.powerSupplyKw,
        metrics.powerDemandKw,
      ]) {
        expect(Number.isFinite(value)).toBe(true);
      }
    }

    const taipei = createTaipei101TowerState();
    expect(taipei.plotBounds).toEqual({ minCol: 0, maxCol: 13, minRow: 0, maxRow: 9 });
    expect(taipei.stars).toBe(5);
    expect(taipei.funds).toBe(260000);
    expect(taipei.notifications.some((n) => n.messageEn.includes("Taipei 101") && n.messageZh.includes("台北"))).toBe(
      true,
    );
    for (let floor = -2; floor <= 19; floor++) {
      expect(taipei.rooms.some((r) => r.floor === floor)).toBe(true);
    }
    for (const type of [
      "metro",
      "car_ramp",
      "road",
      "carpark",
      "lobby",
      "mall",
      "atrium",
      "stage",
      "foodcourt",
      "garden",
      "stairs",
      "toilet",
      "commercial",
      "medical",
      "security",
      "conference",
      "gym",
      "hotel_restaurant",
      "museum",
      "cathedral",
    ]) {
      expect(taipei.rooms.some((r) => r.type === type)).toBe(true);
    }
    expect(taipei.rooms.filter((r) => r.floor === 0 && r.type === "lobby").length).toBeGreaterThan(0);
    expect(taipei.rooms.filter((r) => r.floor === 5 && r.type === "lobby").length).toBeGreaterThan(0);
    for (const kind of ["standard", "express"] as const) {
      const bank = taipei.lifts.filter((l) => l.type === kind);
      expect(bank.length).toBeGreaterThanOrEqual(2);
      expect(new Set(bank.map((l) => l.bankId)).size).toBe(1);
    }
    expect(taipei.lifts.some((l) => l.type === "service")).toBe(true);
    const commuters = taipei.people.filter((p) => p.role === "worker" || p.role === "resident" || p.role === "shopper");
    expect(commuters).toHaveLength(36);
    expect(taipei.people.filter((p) => p.role === "security_guard")).toHaveLength(2);
    expect(taipei.people.filter((p) => p.role === "cleaner")).toHaveLength(2);
    expect(taipei.cars).toHaveLength(3);
    expect(taipei.cars.every((car) => (car.roadPath?.length ?? 0) > 2)).toBe(true);
    expect(verticalClearanceViolations(taipei.rooms, taipei.lifts)).toEqual([]);
    expect(taipei.rooms.filter((r) => !r.connected).map((r) => `${r.type}@${r.floor}:${r.col},${r.row}`)).toEqual([]);
  }, 30000);

  it("opens in see-inside mode, grants building-boundary window views on setbacks, and supports 1x1 Atrium + 6x2 Stage", () => {
    useGameStore.getState().startFreshTower();
    expect(useGameStore.getState().cutawayEnabled).toBe(true);

    // Building-boundary window_view: an office placed in the interior of the 10x10 plot on floor 2
    // with empty air beside it gets window_view even though it doesn't touch plotBounds!
    const bounds = { ...INITIAL_PLOT_BOUNDS };
    const lift = makeLiftShaft("standard", 4, 3, 0, 2);
    lift.doorFacing = "s";
    const spine = [
      makeRoom("lobby", 0, 4, 4),
      makeRoom("corridor", 2, 4, 4),
      makeRoom("corridor", 2, 5, 4),
    ];
    const setbackOffice = makeRoom("commercial", 2, 4, 5); // cols 4..5, rows 5..6 (nowhere near plot edge 0 or 9!)
    const evaluated = updateRoomConnectivity([...spine, setbackOffice], [lift], bounds);
    const officeAfter = evaluated.find((r) => r.id === setbackOffice.id)!;
    expect(officeAfter.connected).toBe(true);
    expect(officeAfter.synergyTags).toContain("window_view");

    // 1x1 Mall Atrium Void + 6x2 Live Performing Stage
    expect(ROOM_DEFS.atrium.width).toBe(1);
    expect(ROOM_DEFS.atrium.depth).toBe(1);
    expect(ROOM_DEFS.stage.width).toBe(6);
    expect(ROOM_DEFS.stage.depth).toBe(2);

    useGameStore.setState({ funds: 300000, stars: 2, speed: 0 });
    useGameStore.getState().setTool("atrium");
    expect(useGameStore.getState().placeAt(1, 7, 6)).toBe(true);
    const atrium = useGameStore.getState().rooms.find((r) => r.type === "atrium")!;
    expect(atrium).toBeDefined();
    expect(atrium.connected).toBe(true);

    // Place 6x2 Stage on 0F at (0, 0) cols 0..5, rows 0..1 linked to the 0F lobby at (3, 4) via (3, 2..3)
    useGameStore.getState().setTool("corridor");
    useGameStore.getState().placeAt(0, 3, 2);
    useGameStore.getState().placeAt(0, 3, 3);
    useGameStore.getState().setTool("stage");
    expect(useGameStore.getState().placeAt(0, 0, 0)).toBe(true);
    const stage = useGameStore.getState().rooms.find((r) => r.type === "stage")!;
    expect(stage).toBeDefined();
    expect(stage.connected).toBe(true);
    expect(stage.width).toBe(6);
    expect(stage.depth).toBe(2);

    // Stage attracts crowd watchers via makePerson!
    const lobby = useGameStore.getState().rooms.find((r) => r.floor === 0 && r.type === "lobby" && r.connected)!;
    const watcher = makePerson("shopper", lobby, stage, useGameStore.getState().rooms, useGameStore.getState().lifts);
    expect(watcher).not.toBeNull();
    expect(watcher!.destinationRoomId).toBe(stage.id);
  });

  it("supports Arcade Shop (2x2), double-height Indoor Sport Center (3x2x2) & Kid Center (2x2) with +8% family_fun synergy", () => {
    useGameStore.getState().startFreshTower();
    useGameStore.setState({ funds: 300000, stars: 3, speed: 0 });
    const liftId = useGameStore.getState().lifts[0].id;
    expect(useGameStore.getState().extendLiftShaft(liftId, "up")).toBe(true);
    expect(useGameStore.getState().extendLiftShaft(liftId, "up")).toBe(true);
    useGameStore.getState().setTool("corridor");
    for (let c = 0; c < 10; c++) {
      useGameStore.getState().placeAt(2, c, 4);
      useGameStore.getState().placeAt(3, c, 4);
    }

    // Place Residential Condo on 2F
    useGameStore.getState().setTool("residential");
    expect(useGameStore.getState().placeAt(2, 0, 2)).toBe(true);
    const condoBefore = useGameStore.getState().rooms.find((r) => r.type === "residential")!;
    expect(condoBefore.synergyTags ?? []).not.toContain("family_fun");

    // Place Kid Center (2x2) on 1F -> grants +8% family_fun synergy to Condo on 2F
    useGameStore.getState().setTool("kid_center");
    expect(useGameStore.getState().placeAt(1, 0, 5)).toBe(true);
    const condoAfter = useGameStore.getState().rooms.find((r) => r.id === condoBefore.id)!;
    expect(condoAfter.synergyTags ?? []).toContain("family_fun");

    // Place Arcade Shop (2x2) on 0F
    useGameStore.getState().setTool("arcade");
    expect(useGameStore.getState().placeAt(0, 6, 2)).toBe(true);
    expect(useGameStore.getState().rooms.some((r) => r.type === "arcade")).toBe(true);

    // Place Double-Height Indoor Sport Center (3x2x2) on 1F -> blocks floor 2 directly above it!
    expect(ROOM_DEFS.sport_center.heightFloors).toBe(2);
    useGameStore.getState().setTool("sport_center");
    expect(useGameStore.getState().placeAt(1, 6, 5)).toBe(true);
    expect(useGameStore.getState().canPlaceAt("corridor", 2, 6, 5).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("corridor", 2, 8, 6).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("corridor", 2, 9, 5).ok).toBe(true);
  });

  it("supports vertically stacked stairs in the same tile and buildable Ground-Floor perimeter Building Doors", () => {
    useGameStore.getState().startFreshTower();
    useGameStore.setState({ funds: 250000, stars: 2, speed: 0 });

    // Add 2F corridor on col 4 row 5 (West of the stacked stairwell at (5,5), keeping (2,5,5) open!)
    useGameStore.getState().setTool("corridor");
    useGameStore.getState().placeAt(2, 4, 5);
    useGameStore.getState().placeAt(2, 4, 4);

    // Starter stair is at (0, 5, 5); stacking another stair directly above at (1, 5, 5) MUST succeed!
    useGameStore.getState().setTool("stairs");
    expect(useGameStore.getState().canPlaceAt("stairs", 1, 5, 5).ok).toBe(true);
    expect(useGameStore.getState().placeAt(1, 5, 5)).toBe(true);
    const stackedStair = useGameStore
      .getState()
      .rooms.find((r) => r.type === "stairs" && r.floor === 1 && r.col === 5 && r.row === 5);
    expect(stackedStair).toBeDefined();
    expect(stackedStair!.connected).toBe(true);

    // Building Door (1x1): rejected on upper floors and interior Ground tiles, accepted on Ground perimeter!
    expect(useGameStore.getState().canPlaceAt("door", 1, 0, 9).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("door", 0, 3, 5).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("door", 0, 0, 9).ok).toBe(true);

    useGameStore.getState().setTool("door");
    expect(useGameStore.getState().placeAt(0, 0, 9)).toBe(true);
    const newDoor = useGameStore
      .getState()
      .rooms.find((r) => r.type === "door" && r.floor === 0 && r.col === 0 && r.row === 9);
    expect(newDoor).toBeDefined();
    expect(newDoor!.connected).toBe(true);
    expect(["s", "w"]).toContain(newDoor!.facing);
  });

  it("preserves user-chosen room rotation while opening doorSide toward the closest adjacent lobby/hall", () => {
    useGameStore.getState().startFreshTower();
    useGameStore.setState({ funds: 250000, stars: 2, speed: 0, buildRotation: 2 }); // facing "n"

    // Place a 2x2 Mall at (0, 6, 2) where Ground lobby spine is along row 4 (South of the mall!).
    // User chose rotation 2 (facing "n"), so facing MUST stay "n" (no auto-rotation!),
    // while doorSide dynamically opens "s" onto the closest lobby row!
    useGameStore.getState().setTool("mall");
    expect(useGameStore.getState().placeAt(0, 6, 2)).toBe(true);
    const mall = useGameStore
      .getState()
      .rooms.find((r) => r.type === "mall" && r.floor === 0 && r.col === 6 && r.row === 2)!;
    expect(mall).toBeDefined();
    expect(mall.facing).toBe("n");
    expect(mall.doorSide).toBe("s");
    expect(mall.connected).toBe(true);
    expect(useGameStore.getState().metrics.powerSatisfaction).toBe(100);
  });

  it("diagnoses exact Car Park connection issues (no_road, no_entrance, no_exit, no_pedestrian_link, ok)", () => {
    const bounds = { ...INITIAL_PLOT_BOUNDS };
    const park = makeRoom("carpark", -1, 1, 6);
    const lobby = makeRoom("lobby", 0, 4, 4);
    const lift = makeLiftShaft("standard", 4, 3, -1, 0);
    lift.doorFacing = "s";

    // 1) No adjacent car road
    expect(diagnoseCarParkConnection(park, [lobby, park], [lift], bounds)).toBe("no_road");

    // 2) Touches isolated road not linked to Entrance (0, 5)
    const r1 = makeRoom("road", -1, 1, 5);
    expect(diagnoseCarParkConnection(park, [lobby, park, r1], [lift], bounds)).toBe("no_entrance");

    // 3) Linked to Entrance (0, 5) but missing Exit (0, 6)
    const rIn = makeRoom("road", -1, 0, 5);
    expect(diagnoseCarParkConnection(park, [lobby, park, r1, rIn], [lift], bounds)).toBe("no_exit");

    // 4) Linked to Entrance (0, 5) & Exit (0, 6), but no pedestrian path to Ground Lobby/Lift
    const rOut = makeRoom("road", -1, 0, 6);
    expect(diagnoseCarParkConnection(park, [lobby, park, r1, rIn, rOut], [lift], bounds)).toBe(
      "no_pedestrian_link",
    );

    // 5) Connect road to B1 lift door at (4, 4) -> fully "ok"!
    const linkRoads = [
      makeRoom("road", -1, 2, 5),
      makeRoom("road", -1, 3, 5),
      makeRoom("road", -1, 4, 5),
      makeRoom("road", -1, 4, 4),
    ];
    expect(
      diagnoseCarParkConnection(park, [lobby, park, r1, rIn, rOut, ...linkRoads], [lift], bounds),
    ).toBe("ok");
  });

  it("never spawns security guards without a connected Security Hub and drains contested garage junctions without deadlock", () => {
    // 1) Fresh tower has no Security Hub -> even after ticking, zero security guards spawn
    const fresh = createFreshTowerState();
    useGameStore.setState({ ...fresh, speed: 1 });
    for (let i = 0; i < 40; i++) useGameStore.getState().tick(0.25);
    expect(useGameStore.getState().people.filter((p) => p.role === "security_guard")).toHaveLength(0);

    // 2) Narrow 1-lane B1 garage with 2 arriving cars + 2 leaving cars contesting (0,5)/(1,5) junction
    const demo = createDemoTowerState();
    const b1Parks = demo.rooms.filter((r) => r.floor === -1 && r.type === "carpark" && r.connected);
    expect(b1Parks.length).toBeGreaterThanOrEqual(4);
    const leaveA = b1Parks[0];
    const leaveB = b1Parks[1];
    const arriveA = b1Parks[2];
    const arriveB = b1Parks[3];
    const testCars = [
      {
        id: "car-leave-1",
        color: "#ec4899",
        style: "sedan" as const,
        state: "leaving" as const,
        x: 0,
        y: -3.2,
        z: 0,
        rotationY: 0,
        parkedRoomId: leaveA.id,
        parkedFloor: leaveA.floor,
        parkedCol: leaveA.col,
        parkedRow: leaveA.row,
        slotIndex: 0,
        ownerPersonId: null,
        progress: 0.05,
      },
      {
        id: "car-leave-2",
        color: "#a855f7",
        style: "sedan" as const,
        state: "leaving" as const,
        x: 0,
        y: -3.2,
        z: 0,
        rotationY: 0,
        parkedRoomId: leaveB.id,
        parkedFloor: leaveB.floor,
        parkedCol: leaveB.col,
        parkedRow: leaveB.row,
        slotIndex: 0,
        ownerPersonId: null,
        progress: 0.02,
      },
      {
        id: "car-arr-1",
        color: "#facc15",
        style: "taxi" as const,
        state: "arriving" as const,
        x: 16,
        y: 0,
        z: 14,
        rotationY: Math.PI,
        parkedRoomId: arriveA.id,
        parkedFloor: arriveA.floor,
        parkedCol: arriveA.col,
        parkedRow: arriveA.row,
        slotIndex: 0,
        ownerPersonId: null,
        progress: 0.9,
      },
      {
        id: "car-arr-2",
        color: "#ef4444",
        style: "hatch" as const,
        state: "arriving" as const,
        x: 19,
        y: 0,
        z: 14,
        rotationY: Math.PI,
        parkedRoomId: arriveB.id,
        parkedFloor: arriveB.floor,
        parkedCol: arriveB.col,
        parkedRow: arriveB.row,
        slotIndex: 0,
        ownerPersonId: null,
        progress: 0.82,
      },
    ];
    useGameStore.setState({ ...demo, cars: testCars, people: [], speed: 1 });
    for (let i = 0; i < 160; i++) useGameStore.getState().tick(0.2);
    const remaining = useGameStore.getState().cars;
    // Both leaving cars must have cleanly exited the garage without deadlock!
    expect(remaining.some((c) => c.id === "car-leave-1")).toBe(false);
    expect(remaining.some((c) => c.id === "car-leave-2")).toBe(false);
    // Both arriving cars must have smoothly entered & parked (or finished) without getting stuck!
    for (const id of ["car-arr-1", "car-arr-2"]) {
      const c = remaining.find((x) => x.id === id);
      if (c) expect(c.state).toBe("parked");
    }
  });

  it("supports 2x1 Mall Escalator routing/synergy, Lift Upgrades (speed+capacity), trade-off losses, and separate Hotel/Office/Mall sector stars", () => {
    useGameStore.getState().startFreshTower();
    useGameStore.setState({ funds: 300000, stars: 3, speed: 0 });

    // 1) Mall Escalator (2x1): place on 0F at (7, 5) touching 0F lobby & 1F corridor -> connects & grants +8% escalator_flow to mall!
    expect(ROOM_DEFS.escalator.width).toBe(2);
    expect(ROOM_DEFS.escalator.depth).toBe(1);
    useGameStore.getState().setTool("escalator");
    expect(useGameStore.getState().placeAt(0, 7, 5)).toBe(true);
    const esc = useGameStore.getState().rooms.find((r) => r.type === "escalator")!;
    expect(esc).toBeDefined();
    expect(esc.connected).toBe(true);
    // Upper 2x1 clearance above escalator on 1F is blocked for regular rooms
    expect(useGameStore.getState().canPlaceAt("mall", 1, 7, 5).ok).toBe(false);
    // Mall on 0F receives escalator_flow synergy!
    const mall = useGameStore.getState().rooms.find((r) => r.type === "mall" && r.connected)!;
    expect(mall.synergyTags ?? []).toContain("escalator_flow");

    // 2) Lift Upgrade (Lv 1 -> Lv 2 -> Lv 3): boosts speed & capacity at the expense of upkeep & power, and survives save/load!
    const liftBefore = useGameStore.getState().lifts[0];
    const baseSpeed = liftBefore.speedFloorsPerSec;
    const baseCap = liftBefore.car.capacity;
    const baseExpense = useGameStore.getState().metrics.dailyExpenses;
    expect(useGameStore.getState().upgradeLift(liftBefore.id)).toBe(true);
    const liftLv2 = useGameStore.getState().lifts.find((l) => l.id === liftBefore.id)!;
    expect(liftLv2.upgradeLevel).toBe(2);
    expect(liftLv2.speedFloorsPerSec).toBeGreaterThan(baseSpeed);
    expect(liftLv2.car.capacity).toBe(baseCap + 4);
    expect(useGameStore.getState().metrics.dailyExpenses).toBeGreaterThan(baseExpense);

    expect(useGameStore.getState().upgradeLift(liftBefore.id)).toBe(true);
    const liftLv3 = useGameStore.getState().lifts.find((l) => l.id === liftBefore.id)!;
    expect(liftLv3.upgradeLevel).toBe(3);
    expect(liftLv3.car.capacity).toBe(baseCap + 8);
    expect(useGameStore.getState().upgradeLift(liftBefore.id)).toBe(false); // capped at Lv 3!

    // Round-trip save/load preserves Lv 3 lift speed & capacity
    const saved = useGameStore.getState().exportTowerJson();
    useGameStore.getState().startFreshTower();
    expect(useGameStore.getState().importTowerJson(saved)).toBe(true);
    const restoredLift = useGameStore.getState().lifts.find((l) => l.id === liftBefore.id)!;
    expect(restoredLift.upgradeLevel).toBe(3);
    expect(restoredLift.car.capacity).toBe(baseCap + 8);

    // 3) Challenging trade-off economy: unhappy / noisy / unbalanced tower loses money (negative netCashflow!)
    const demo = createDemoTowerState();
    const brokenRooms = demo.rooms.map((r) =>
      r.type === "commercial" || r.type === "residential" || r.type === "hotel" || r.type === "hotel_single"
        ? { ...r, satisfaction: 35, synergyBonus: -20 }
        : r,
    );
    useGameStore.setState({ ...demo, rooms: brokenRooms, speed: 1 });
    useGameStore.getState().tick(0.01);
    const poorMetrics = useGameStore.getState().metrics;
    expect(poorMetrics.powerUtilityCost ?? 0).toBeGreaterThan(0);
    expect(poorMetrics.netCashflow).toBeLessThan(0);

    // 4) Separate Hotel / Office / Mall sector stars -> Overall Tower Star
    const landmarks = createTaipei101TowerState();
    const ss = landmarks.metrics.sectorStars!;
    expect(ss).toBeDefined();
    expect(ss.office).toBeGreaterThanOrEqual(1);
    expect(ss.mall).toBeGreaterThanOrEqual(1);
    expect(ss.hotel).toBeGreaterThanOrEqual(1);
    expect(ss.overall).toBeGreaterThanOrEqual(1);
    expect(ss.overall).toBeLessThanOrEqual(5);

    // Single-sector spam (offices only, no mall, no hotel) cannot earn 4★–5★ overall!
    const officeOnlyRooms = landmarks.rooms.filter(
      (r) =>
        ROOM_DEFS[r.type].walkable ||
        r.type === "commercial" ||
        r.type === "stairs",
    );
    useGameStore.setState({ ...landmarks, rooms: officeOnlyRooms, speed: 1 });
    useGameStore.getState().tick(0.01);
    const lopsided = useGameStore.getState().metrics.sectorStars!;
    expect(lopsided.office).toBeGreaterThanOrEqual(2);
    expect(lopsided.mall).toBe(0);
    expect(lopsided.hotel).toBe(0);
    expect(lopsided.overall).toBeLessThanOrEqual(2);
  });
});
