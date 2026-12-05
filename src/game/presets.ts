import { INITIAL_FUNDS, LIFT_DEFS, ROOM_DEFS } from "./constants";
import { updateRoomConnectivity } from "./pathfinding";
import {
  computeMetrics,
  createNotification,
  getCarParkingSlotPos,
  getRoomCenterCol,
  getRoomCenterRow,
  makePerson,
  nextEntityId,
  STREET_IN_Z,
  STREET_START_X,
} from "./simulation";
import type {
  CarAgent,
  GameMetrics,
  GameNotification,
  LiftShaft,
  LiftType,
  PersonAgent,
  RoomInstance,
  RoomType,
} from "./types";
export interface PresetTowerState {
  funds: number;
  day: number;
  timeMinutes: number;
  stars: number;
  sandboxMode: boolean;
  rooms: RoomInstance[];
  lifts: LiftShaft[];
  people: PersonAgent[];
  cars: CarAgent[];
  metrics: GameMetrics;
  notifications: GameNotification[];
}
export function makeRoom(
  type: RoomType,
  floor: number,
  col: number,
  row: number,
): RoomInstance {
  const def = ROOM_DEFS[type];
  return {
    id: nextEntityId("room"),
    type,
    floor,
    col,
    row,
    width: def.width,
    depth: def.depth,
    facing: "s",
    connected: false,
    occupants: 0,
    capacity: def.capacity,
    satisfaction: 88,
    dailyRevenue: 0,
    variant: Math.floor(Math.random() * 4),
  };
}
export function makeLiftShaft(
  type: LiftType,
  col: number,
  row: number,
  minFloor: number,
  maxFloor: number,
): LiftShaft {
  const id = nextEntityId("lift"),
    def = LIFT_DEFS[type];
  return {
    id,
    type,
    col,
    row,
    doorFacing: "s",
    minFloor,
    maxFloor,
    car: {
      id: `${id}-car`,
      shaftId: id,
      currentFloor: Math.max(minFloor, 0),
      targetFloor: null,
      direction: 0,
      doorTimer: 0,
      passengerIds: [],
      capacity: def.carCapacity,
      state: "idle",
      isFull: false,
    },
    policy: "balanced",
    speedFloorsPerSec: def.speedFloorsPerSec,
    tripsToday: 0,
    fullRejectionsToday: 0,
    totalWaitSamples: 0,
    totalWaitTimeSec: 0,
    avgWaitSec: 0,
  };
}
function createTower(demo: boolean): PresetTowerState {
  let rooms: RoomInstance[] = [];
  const lifts = [makeLiftShaft("standard", 4, 3, -2, demo ? 7 : 3)];
  if (demo) lifts.push(makeLiftShaft("express", 5, 3, -2, 7));
  // A central east-west hall and front entrance spine expose both building dimensions.
  for (let f = -2; f <= (demo ? 7 : 3); f++) {
    for (let c = 0; c < 10; c++)
      rooms.push(makeRoom(f === 0 ? "lobby" : "corridor", f, c, 4));
    for (let r = 5; r < 10; r++)
      rooms.push(makeRoom(f === 0 ? "lobby" : "corridor", f, 4, r));
    if (f <= (demo ? 1 : 0)) rooms.push(makeRoom("stairs", f, 8, 4));
  }
  // Replace hall tiles with stairs, reserving one cell without overlaps.
  rooms = rooms.filter(
    (r) =>
      r.type === "stairs" ||
      !rooms.some(
        (s) =>
          s.type === "stairs" &&
          s.floor === r.floor &&
          s.col === r.col &&
          s.row === r.row,
      ),
  );
  if (demo) {
    for (const f of [-2, -1]) {
      rooms.push(makeRoom("carpark", f, 1, 2), makeRoom("carpark", f, 6, 2));
    }
    rooms.push(
      makeRoom("mall", 0, 1, 2),
      makeRoom("mall", 1, 1, 2),
      makeRoom("foodcourt", 1, 6, 2),
    );
    for (const f of [2, 3, 4])
      rooms.push(
        makeRoom("commercial", f, 0, 2),
        makeRoom("commercial", f, 6, 2),
      );
    for (const f of [5, 6, 7])
      rooms.push(
        makeRoom("residential", f, 0, 2),
        makeRoom("residential", f, 6, 2),
      );
  }
  rooms = updateRoomConnectivity(rooms, lifts);
  const people: PersonAgent[] = [],
    cars: CarAgent[] = [];
  if (demo) {
    const lobby = rooms.find(
      (r) => r.floor === 0 && r.type === "lobby" && r.col === 4,
    )!;
    const destinations = rooms.filter(
      (r) =>
        r.connected &&
        (r.type === "commercial" ||
          r.type === "mall" ||
          r.type === "residential"),
    );
    for (let i = 0; i < 22; i++) {
      const dest = destinations[i % destinations.length],
        p = makePerson(
          dest.type === "commercial"
            ? "worker"
            : dest.type === "residential"
              ? "resident"
              : "shopper",
          lobby,
          dest,
          rooms,
          lifts,
        );
      if (p) people.push(p);
    }
    const parking = rooms.find((r) => r.type === "carpark")!;
    for (let i = 0; i < 2; i++) {
      const pos = getCarParkingSlotPos(parking, i);
      cars.push({
        id: nextEntityId("car"),
        color: i ? "#3b82f6" : "#f59e0b",
        style: "hatch",
        state: i ? "parking" : "arriving",
        x: STREET_START_X - i * 5,
        y: 0,
        z: STREET_IN_Z,
        rotationY: -Math.PI / 2,
        parkedRoomId: parking.id,
        parkedFloor: parking.floor,
        parkedCol: pos.col,
        parkedRow: pos.row,
        slotIndex: i,
        ownerPersonId: null,
        progress: 0.2,
      });
    }
  }
  return {
    funds: demo ? 85000 : INITIAL_FUNDS,
    day: 1,
    timeMinutes: 8 * 60,
    stars: demo ? 2 : 1,
    sandboxMode: false,
    rooms,
    lifts,
    people,
    cars,
    metrics: computeMetrics(rooms, lifts, people, cars),
    notifications: [
      createNotification(
        "info",
        demo
          ? "Welcome to Sunshine Plaza. Build corridors to connect your rooms."
          : "Your new tower is ready. Build rooms beside the corridors.",
        demo
          ? "歡迎來到陽光廣場。建造走廊連接房間。"
          : "新大樓已準備好。在走廊旁建造房間吧。",
      ),
    ],
  };
}
export function createDemoTowerState(): PresetTowerState {
  return createTower(true);
}
export function createFreshTowerState(): PresetTowerState {
  return createTower(false);
}
