import { describe, expect, it } from "vitest";
import {
  createInitialContracts,
  createInitialVipInspection,
  LIFT_DEFS,
  MAX_ACTIVE_PEOPLE,
  ROOM_DEFS,
} from "../constants";
import { computeRoute, updateRoomConnectivity } from "../pathfinding";
import {
  computeMetrics,
  makePerson,
  stepSimulation,
  type SimulationInputState,
} from "../simulation";
import type { LiftShaft, PersonAgent, RoomInstance, RoomType } from "../types";

function makeRoom(
  id: string,
  type: RoomType,
  floor: number,
  col: number,
  row: number,
  facing: RoomInstance["facing"] = "s",
): RoomInstance {
  const def = ROOM_DEFS[type];
  return {
    id,
    type,
    floor,
    col,
    row,
    width: def.width,
    depth: def.depth,
    facing,
    connected: true,
    occupants: 0,
    capacity: def.capacity,
    satisfaction: 85,
    dailyRevenue: 0,
    variant: 0,
    vacant: false,
    cleanliness: type === "hotel" || type === "hotel_single" ? "clean" : undefined,
  };
}

function makeLift(
  id: string,
  col: number,
  row: number,
  minFloor: number,
  maxFloor: number,
  bankId = "bank-1",
): LiftShaft {
  const def = LIFT_DEFS.standard;
  return {
    id,
    type: "standard",
    col,
    row,
    doorFacing: "s",
    minFloor,
    maxFloor,
    policy: "balanced",
    bankId,
    speedFloorsPerSec: def.speedFloorsPerSec,
    tripsToday: 0,
    fullRejectionsToday: 0,
    totalWaitSamples: 0,
    totalWaitTimeSec: 0,
    avgWaitSec: 0,
    car: {
      id: `car-${id}`,
      shaftId: id,
      currentFloor: 0,
      targetFloor: null,
      direction: 0,
      doorTimer: 0,
      passengerIds: [],
      capacity: def.carCapacity,
      state: "idle",
      isFull: false,
    },
  };
}

function buildTower(floors = 10): {
  rooms: RoomInstance[];
  lifts: LiftShaft[];
} {
  const rooms: RoomInstance[] = [];
  const lifts: LiftShaft[] = [
    makeLift("lift-1", 3, 4, 0, floors - 1, "bank-main"),
    makeLift("lift-2", 4, 4, 0, floors - 1, "bank-main"),
    makeLift("lift-3", 5, 4, 0, floors - 1, "bank-main"),
    makeLift("lift-4", 6, 4, 0, floors - 1, "bank-main"),
  ];

  // Ground floor lobby + entrance + hotel reception + foodcourt + mall
  for (let col = 0; col <= 9; col++) {
    rooms.push(makeRoom(`f0-lob-${col}-5`, "lobby", 0, col, 5));
  }
  rooms.push(makeRoom("f0-lob-4-6", "lobby", 0, 4, 6));
  rooms.push(makeRoom("f0-lob-4-7", "lobby", 0, 4, 7));
  rooms.push(makeRoom("f0-lob-4-8", "lobby", 0, 4, 8));
  rooms.push(makeRoom("f0-lob-4-9", "lobby", 0, 4, 9));
  rooms.push(makeRoom("f0-hotel-counter", "hotel_counter", 0, 0, 6, "n"));
  rooms.push(makeRoom("f0-food", "foodcourt", 0, 6, 6, "n"));
  rooms.push(makeRoom("f0-mall", "mall", 0, 0, 2, "s"));

  // Upper floors: full corridor row 5 + offices, malls, foodcourts, hotel suites
  for (let f = 1; f < floors; f++) {
    for (let col = 0; col <= 9; col++) {
      rooms.push(makeRoom(`f${f}-cor-${col}-5`, "corridor", f, col, 5));
    }
    if (f <= 5) {
      rooms.push(makeRoom(`f${f}-off-a`, "commercial", f, 0, 6, "n"));
      rooms.push(makeRoom(`f${f}-off-b`, "commercial", f, 3, 6, "n"));
      rooms.push(makeRoom(`f${f}-off-c`, "commercial", f, 6, 6, "n"));
    } else if (f <= 7) {
      rooms.push(makeRoom(`f${f}-mall-a`, "mall", f, 0, 6, "n"));
      rooms.push(makeRoom(`f${f}-food-a`, "foodcourt", f, 5, 6, "n"));
    } else {
      rooms.push(makeRoom(`f${f}-hotel-a`, "hotel", f, 0, 6, "n"));
      rooms.push(makeRoom(`f${f}-hotel-b`, "hotel", f, 3, 6, "n"));
      rooms.push(makeRoom(`f${f}-hotel-c`, "hotel", f, 6, 6, "n"));
    }
  }

  return { rooms: updateRoomConnectivity(rooms, lifts), lifts };
}

function makeSimState(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  people: PersonAgent[],
  timeMinutes: number,
  day = 1,
): SimulationInputState {
  return {
    timeMinutes,
    day,
    speed: 1,
    funds: 100000,
    stars: 3,
    sandboxMode: false,
    rooms,
    lifts,
    people,
    cars: [],
    metrics: computeMetrics(rooms, lifts, people, [], undefined, timeMinutes, day, 3),
    telemetryHistory: [],
    contracts: createInitialContracts(),
    vipInspection: createInitialVipInspection(),
    visualEffects: [],
    notifications: [],
    lastSoundEvent: null,
  };
}

describe("1,000-person zero-lag performance, natural walking & realistic daily schedules", () => {
  it("runs 1,000 concurrent people smoothly across a 10-floor tower with fast tick latency", () => {
    expect(MAX_ACTIVE_PEOPLE).toBe(1000);
    const { rooms, lifts } = buildTower(10);
    const destinations = rooms.filter(
      (r) =>
        r.connected &&
        (r.type === "commercial" ||
          r.type === "mall" ||
          r.type === "foodcourt" ||
          r.type === "hotel"),
    );
    expect(destinations.length).toBeGreaterThan(10);

    // Populate exactly 1,000 concurrent people (mix of walkers, lift waiters, and room occupants)
    const people: PersonAgent[] = [];
    for (let i = 0; i < 1000; i++) {
      const dest = destinations[i % destinations.length];
      const startCol = i % 10;
      const role =
        dest.type === "commercial"
          ? "worker"
          : dest.type === "hotel"
            ? "resident"
            : "shopper";
      const p = makePerson(
        role,
        { floor: 0, col: startCol, row: 5 },
        dest,
        rooms,
        lifts,
      );
      expect(p).not.toBeNull();
      if (!p) continue;
      // Distribute across walking, lift-queueing, and inside-room states for realistic load
      if (i % 5 === 0) {
        p.state = "inside_room";
        p.floor = dest.floor;
        p.col = dest.col;
        p.row = dest.row;
        p.route = [];
        p.staySeconds = 60;
      } else if (i % 4 === 0 && p.route.some((s) => s.kind === "lift")) {
        const liftIdx = p.route.findIndex((s) => s.kind === "lift");
        const liftStep = p.route[liftIdx];
        p.route = p.route.slice(liftIdx);
        p.state = "waiting_lift";
        p.waitingShaftId = liftStep.shaftId ?? lifts[0].id;
        p.floor = liftStep.fromFloor;
        p.col = lifts.find((l) => l.id === p.waitingShaftId)!.col;
        p.row = 5;
        p.queueTimestamp = i;
      }
      people.push(p);
    }
    expect(people.length).toBe(1000);

    let state = makeSimState(rooms, lifts, people, 510, 1); // 08:30 AM rush!

    // Warm up JIT & topology cache for 3 ticks, then benchmark 30 ticks at 20 Hz (dt = 0.05s)
    for (let i = 0; i < 3; i++) {
      state = { ...stepSimulation(state, 0.05), speed: 1, sandboxMode: false };
    }

    const startMs = performance.now();
    const benchmarkTicks = 30;
    for (let i = 0; i < benchmarkTicks; i++) {
      state = { ...stepSimulation(state, 0.05), speed: 1, sandboxMode: false };
    }
    const elapsedMs = performance.now() - startMs;
    const avgMsPerTick = elapsedMs / benchmarkTicks;

    console.info(
      `[1,000-Person Benchmark] ${state.people.length} active people | ${benchmarkTicks} ticks in ${elapsedMs.toFixed(1)} ms (${avgMsPerTick.toFixed(2)} ms/tick)`,
    );

    expect(state.people.length).toBeGreaterThanOrEqual(900);
    expect(avgMsPerTick).toBeLessThan(35);
    for (const p of state.people) {
      expect(Number.isFinite(p.col)).toBe(true);
      expect(Number.isFinite(p.row)).toBe(true);
      expect(Number.isFinite(p.floor)).toBe(true);
    }
  }, 20_000);

  it("gives walkers individualized speeds and natural off-center corridor lanes instead of robotic tile-center marching", () => {
    const rooms: RoomInstance[] = [];
    for (let col = 0; col <= 9; col++) {
      rooms.push(makeRoom(`lob-${col}`, "lobby", 0, col, 5));
    }
    const office = makeRoom("off-east", "commercial", 0, 8, 6, "n");
    rooms.push(office);

    const people: PersonAgent[] = [];
    for (let i = 0; i < 30; i++) {
      const p = makePerson(
        i % 2 === 0 ? "worker" : "shopper",
        { floor: 0, col: 0, row: 5 },
        office,
        rooms,
        [],
      );
      expect(p).not.toBeNull();
      if (p) people.push(p);
    }

    // Verify personalized walking speeds vary meaningfully across individuals
    const speeds = people.map((p) => p.walkSpeed ?? 1);
    const minSpeed = Math.min(...speeds);
    const maxSpeed = Math.max(...speeds);
    expect(maxSpeed - minSpeed).toBeGreaterThan(0.22);

    // Walk along the straight East corridor for 1.5s
    let state = makeSimState(rooms, [], people, 600, 1);
    for (let t = 0; t < 30; t++) {
      state = { ...stepSimulation(state, 0.05), speed: 1, sandboxMode: false };
    }

    const activeWalkers = state.people.filter((p) => p.state === "walking" && p.col > 1 && p.col < 7.5);
    expect(activeWalkers.length).toBeGreaterThan(15);

    // 1. Speeds produce real horizontal separation (not marching shoulder-to-shoulder at identical col!)
    const cols = activeWalkers.map((p) => p.col);
    expect(Math.max(...cols) - Math.min(...cols)).toBeGreaterThan(0.8);

    // 2. Majority walk naturally off the exact tile centerline (row != 5.0), safely within corridor width
    const offCenterWalkers = activeWalkers.filter((p) => Math.abs(p.row - 5) > 0.05);
    expect(offCenterWalkers.length).toBeGreaterThan(activeWalkers.length * 0.7);
    for (const w of activeWalkers) {
      expect(Math.abs(w.row - 5)).toBeLessThanOrEqual(0.35);
    }
  });

  it("follows realistic daily schedules: office morning/lunch/17:30 leave, hotel 19:30 return/08:30 breakfast & checkout, daytime mall & overnight hotel late-comers", () => {
    const { rooms, lifts } = buildTower(4);
    const office = rooms.find((r) => r.type === "commercial" && r.connected)!;
    const foodcourt = rooms.find((r) => r.type === "foodcourt" && r.connected)!;
    const hotel = makeRoom("f1-hotel-test", "hotel", 1, 0, 3, "s");
    const connectedRooms = updateRoomConnectivity([...rooms, hotel], lifts);
    const liveOffice = connectedRooms.find((r) => r.id === office.id)!;
    const liveFoodcourt = connectedRooms.find((r) => r.id === foodcourt.id)!;
    const liveHotel = connectedRooms.find((r) => r.id === hotel.id)!;

    // 1. Office lunch rush (12:00-13:30): seated workers head to foodcourt/restaurant and then return to desk!
    const lunchWorker = makePerson("worker", { floor: 0, col: 4, row: 5 }, liveOffice, connectedRooms, lifts)!;
    lunchWorker.state = "inside_room";
    lunchWorker.floor = liveOffice.floor;
    lunchWorker.col = liveOffice.col;
    lunchWorker.row = liveOffice.row;
    lunchWorker.route = [];
    lunchWorker.staySeconds = 40;
    lunchWorker.homeRoomId = liveOffice.id;

    let lunchState = makeSimState(connectedRooms, lifts, [lunchWorker], 785, 1); // 13:05 PM
    for (let i = 0; i < 40; i++) {
      lunchState = { ...stepSimulation(lunchState, 0.1), speed: 1, sandboxMode: false };
    }
    const wAfterLunchStart = lunchState.people.find((p) => p.id === lunchWorker.id);
    expect(wAfterLunchStart).toBeTruthy();
    expect(wAfterLunchStart!.lunchDoneDay).toBe(1);
    expect(wAfterLunchStart!.destinationRoomId).toBe(liveFoodcourt.id);

    // After finishing lunch inside foodcourt at 13:20, worker returns back to their office desk!
    wAfterLunchStart!.state = "inside_room";
    wAfterLunchStart!.floor = liveFoodcourt.floor;
    wAfterLunchStart!.col = liveFoodcourt.col;
    wAfterLunchStart!.row = liveFoodcourt.row;
    wAfterLunchStart!.route = [];
    wAfterLunchStart!.staySeconds = 0.05;
    lunchState = { ...stepSimulation(lunchState, 0.1), speed: 1, sandboxMode: false };
    const wReturning = lunchState.people.find((p) => p.id === lunchWorker.id);
    expect(wReturning!.destinationRoomId).toBe(liveOffice.id);

    // 2. Office evening rush (17:30-18:00): seated workers rush to leave the tower!
    const leaveWorker = makePerson("worker", { floor: 0, col: 4, row: 5 }, liveOffice, connectedRooms, lifts)!;
    leaveWorker.state = "inside_room";
    leaveWorker.floor = liveOffice.floor;
    leaveWorker.col = liveOffice.col;
    leaveWorker.row = liveOffice.row;
    leaveWorker.route = [];
    leaveWorker.staySeconds = 30;
    let leaveState = makeSimState(connectedRooms, lifts, [leaveWorker], 1085, 1); // 18:05 PM
    for (let i = 0; i < 25; i++) {
      leaveState = { ...stepSimulation(leaveState, 0.1), speed: 1, sandboxMode: false };
    }
    const wLeaving = leaveState.people.find((p) => p.id === leaveWorker.id);
    // Either heading out (destinationRoomId === null) or already exited the tower!
    expect(!wLeaving || wLeaving.destinationRoomId === null).toBe(true);

    // 3. Hotel morning breakfast (08:00-09:00) -> eat at foodcourt/restaurant -> leave hotel!
    const hotelGuest = makePerson("resident", { floor: 0, col: 4, row: 5 }, liveHotel, connectedRooms, lifts)!;
    hotelGuest.state = "inside_room";
    hotelGuest.floor = liveHotel.floor;
    hotelGuest.col = liveHotel.col;
    hotelGuest.row = liveHotel.row;
    hotelGuest.route = [];
    hotelGuest.staySeconds = 30;
    let bfastState = makeSimState(connectedRooms, lifts, [hotelGuest], 526, 2); // 08:46 AM
    for (let i = 0; i < 30; i++) {
      bfastState = { ...stepSimulation(bfastState, 0.1), speed: 1, sandboxMode: false };
    }
    const gAtBreakfast = bfastState.people.find((p) => p.id === hotelGuest.id);
    expect(gAtBreakfast).toBeTruthy();
    expect(gAtBreakfast!.breakfastDoneDay).toBe(2);
    expect(gAtBreakfast!.destinationRoomId).toBe(liveFoodcourt.id);
    expect(gAtBreakfast!.hotelCheckoutPending).toBe(true);

    // Once breakfast finishes, guest checks out and leaves the tower (destinationRoomId === null)!
    gAtBreakfast!.state = "inside_room";
    gAtBreakfast!.floor = liveFoodcourt.floor;
    gAtBreakfast!.col = liveFoodcourt.col;
    gAtBreakfast!.row = liveFoodcourt.row;
    gAtBreakfast!.route = [];
    gAtBreakfast!.staySeconds = 0.05;
    bfastState = { ...stepSimulation(bfastState, 0.1), speed: 1, sandboxMode: false };
    const gCheckingOut = bfastState.people.find((p) => p.id === hotelGuest.id);
    expect(!gCheckingOut || gCheckingOut.destinationRoomId === null).toBe(true);

    // 4. Overnight (01:30 AM) occasionally spawns late-coming hotel guests when hotel + counter exist!
    let nightState = makeSimState(connectedRooms, lifts, [], 90, 2); // 01:30 AM
    let spawnedHotelGuest = false;
    let spawnedCommercialWorker = false;
    for (let i = 0; i < 160; i++) {
      nightState = { ...stepSimulation(nightState, 0.25), speed: 1, sandboxMode: false };
      if (nightState.people.some((p) => Boolean(p.pendingHotelRoomId))) {
        spawnedHotelGuest = true;
      }
      if (nightState.people.some((p) => p.role === "worker")) {
        spawnedCommercialWorker = true;
      }
      if (spawnedHotelGuest) break;
    }
    expect(spawnedHotelGuest).toBe(true);
    expect(spawnedCommercialWorker).toBe(false);
    // Sanity check route validity
    expect(computeRoute(0, 4, 5, liveHotel.floor, liveHotel.col, liveHotel.row, connectedRooms, lifts)).not.toBeNull();
  });
});
