import {
  INITIAL_FUNDS,
  LIFT_DEFS,
  ROOM_DEFS,
} from "./constants";
import { computeRoute } from "./pathfinding";
import {
  computeMetrics,
  createNotification,
  getCarParkingSlotPos,
  getRoomCenterCol,
  makePersonAppearance,
  RAMP_X,
  STREET_IN_Z,
  STREET_START_X,
} from "./simulation";
import type {
  CarAgent,
  GameMetrics,
  GameNotification,
  LiftCar,
  LiftPolicy,
  LiftShaft,
  LiftType,
  PersonAgent,
  PersonRole,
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

function makeRoom(
  id: string,
  type: RoomType,
  floor: number,
  col: number,
  variant: number,
  satisfaction = 82
): RoomInstance {
  const def = ROOM_DEFS[type];
  return {
    id,
    type,
    floor,
    col,
    width: def.width,
    occupants: 0,
    capacity: def.capacity,
    satisfaction,
    dailyRevenue: 0,
    variant: variant % 4,
  };
}

function makeLiftShaft(
  id: string,
  type: LiftType,
  col: number,
  minFloor: number,
  maxFloor: number,
  policy: LiftPolicy,
  carStartFloors: number[]
): LiftShaft {
  const def = LIFT_DEFS[type];
  const cars: LiftCar[] = carStartFloors.map((startFloor, idx) => ({
    id: `${id}-car-${idx + 1}`,
    shaftId: id,
    currentFloor: startFloor,
    targetFloor: null,
    direction: 0,
    doorTimer: 0,
    passengerIds: [],
    capacity: def.carCapacity,
    state: "idle",
  }));

  return {
    id,
    type,
    col,
    minFloor,
    maxFloor,
    cars,
    policy,
    speedFloorsPerSec: def.speedFloorsPerSec,
    tripsToday: 0,
    totalWaitSamples: 0,
    totalWaitTimeSec: 0,
    avgWaitSec: 0,
  };
}

function createPreSpawnedWalker(
  id: string,
  role: PersonRole,
  fromFloor: number,
  fromCol: number,
  destRoom: RoomInstance | null,
  exitCol: number,
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  carId: string | null = null
): PersonAgent {
  const targetFloor = destRoom ? destRoom.floor : 0;
  const targetCol = destRoom ? getRoomCenterCol(destRoom) : exitCol;
  const route =
    computeRoute(fromFloor, fromCol, targetFloor, targetCol, rooms, lifts) ?? [
      { kind: "walk", fromFloor, toFloor: fromFloor, col: targetCol },
    ];
  const appearance = makePersonAppearance(role);
  const homeRoomId =
    role === "worker" && destRoom?.type === "commercial"
      ? destRoom.id
      : role === "resident" && destRoom?.type === "residential"
        ? destRoom.id
        : null;

  return {
    id,
    role,
    floor: fromFloor,
    col: fromCol,
    targetFloor,
    targetCol,
    homeRoomId,
    destinationRoomId: destRoom ? destRoom.id : null,
    carId,
    state: "walking",
    stress: 0,
    waitSeconds: 0,
    staySeconds: 0,
    shirtColor: appearance.shirtColor,
    pantsColor: appearance.pantsColor,
    skinColor: appearance.skinColor,
    ridingCarId: null,
    waitingShaftId: null,
    route,
  };
}

function createPreSpawnedOccupant(
  id: string,
  role: PersonRole,
  room: RoomInstance,
  staySeconds: number,
  carId: string | null = null
): PersonAgent {
  const appearance = makePersonAppearance(role);
  return {
    id,
    role,
    floor: room.floor,
    col: getRoomCenterCol(room),
    targetFloor: room.floor,
    targetCol: getRoomCenterCol(room),
    homeRoomId:
      room.type === "commercial" || room.type === "residential" ? room.id : null,
    destinationRoomId: room.id,
    carId,
    state: "inside_room",
    stress: 0,
    waitSeconds: 0,
    staySeconds,
    shirtColor: appearance.shirtColor,
    pantsColor: appearance.pantsColor,
    skinColor: appearance.skinColor,
    ridingCarId: null,
    waitingShaftId: null,
    route: [],
  };
}

/**
 * "Sunshine Plaza" — vibrant 7-floor + 2-basement pre-built showcase tower.
 * Starts at 07:45 AM (Morning Rush) with active commuters, shoppers, residents, and cars!
 */
export function createDemoTowerState(): PresetTowerState {
  // 3 Lift Shafts at cols 6, 8, 9 (coexisting cleanly with Ground & 5F Sky Lobbies)
  const lifts: LiftShaft[] = [
    makeLiftShaft("demo-lift-std-1", "standard", 6, -2, 7, "up_peak", [0, 4]),
    makeLiftShaft("demo-lift-exp-1", "express", 8, -2, 7, "balanced", [0]),
    makeLiftShaft("demo-lift-std-2", "standard", 9, -2, 7, "express_mall", [2]),
  ];

  // Zero overlaps with lifts (6, 8, 9) for all non-lobby rooms
  const rooms: RoomInstance[] = [
    // B2 (-2): Basement Car Parks + Stairs B2->B1
    makeRoom("demo-b2-cp1", "carpark", -2, 2, 0, 84),
    makeRoom("demo-b2-cp2", "carpark", -2, 4, 1, 84),
    makeRoom("demo-b2-st1", "stairs", -2, 7, 0, 85),
    makeRoom("demo-b2-cp3", "carpark", -2, 10, 2, 84),
    makeRoom("demo-b2-cp4", "carpark", -2, 12, 3, 84),

    // B1 (-1): Basement Car Parks + Stairs B1->G
    makeRoom("demo-b1-cp1", "carpark", -1, 2, 1, 85),
    makeRoom("demo-b1-cp2", "carpark", -1, 4, 2, 85),
    makeRoom("demo-b1-st1", "stairs", -1, 7, 1, 85),
    makeRoom("demo-b1-cp3", "carpark", -1, 10, 3, 85),
    makeRoom("demo-b1-cp4", "carpark", -1, 12, 0, 85),

    // G (0): Wide Grand Lobby across center (cols 3..12) + Mall & Cafe on flanks + Escalators G->1F
    makeRoom("demo-g-mall1", "mall", 0, 0, 0, 84),
    makeRoom("demo-g-st1", "stairs", 0, 2, 0, 85),
    makeRoom("demo-g-lob1", "lobby", 0, 3, 0, 88),
    makeRoom("demo-g-lob2", "lobby", 0, 5, 1, 88),
    makeRoom("demo-g-lob3", "lobby", 0, 7, 2, 88),
    makeRoom("demo-g-lob4", "lobby", 0, 9, 3, 88),
    makeRoom("demo-g-lob5", "lobby", 0, 11, 0, 88),
    makeRoom("demo-g-st2", "stairs", 0, 13, 1, 85),
    makeRoom("demo-g-food1", "foodcourt", 0, 14, 1, 86),

    // 1F (1): Bustling Mall Boutiques + Cafe & Food Court + Escalator 1F->2F
    makeRoom("demo-1f-mall1", "mall", 1, 0, 1, 83),
    makeRoom("demo-1f-food1", "foodcourt", 1, 2, 2, 85),
    makeRoom("demo-1f-mall2", "mall", 1, 4, 2, 84),
    makeRoom("demo-1f-st1", "stairs", 1, 7, 2, 85),
    makeRoom("demo-1f-food2", "foodcourt", 1, 10, 0, 85),
    makeRoom("demo-1f-mall3", "mall", 1, 12, 3, 83),
    makeRoom("demo-1f-mall4", "mall", 1, 14, 0, 82),

    // 2F (2): Upper Mall & Food Court
    makeRoom("demo-2f-mall1", "mall", 2, 2, 3, 82),
    makeRoom("demo-2f-food1", "foodcourt", 2, 4, 3, 84),
    makeRoom("demo-2f-food2", "foodcourt", 2, 10, 1, 84),
    makeRoom("demo-2f-mall2", "mall", 2, 12, 1, 82),

    // 3F (3): Commercial Offices
    makeRoom("demo-3f-off1", "commercial", 3, 0, 0, 81),
    makeRoom("demo-3f-off2", "commercial", 3, 3, 1, 82),
    makeRoom("demo-3f-off3", "commercial", 3, 10, 2, 82),
    makeRoom("demo-3f-off4", "commercial", 3, 13, 3, 81),

    // 4F (4): Commercial Offices
    makeRoom("demo-4f-off1", "commercial", 4, 3, 2, 82),
    makeRoom("demo-4f-off2", "commercial", 4, 10, 0, 83),

    // 5F (5): Sky Lobby (Express Stop!) + Cafe + Commercial Office
    makeRoom("demo-5f-off1", "commercial", 5, 2, 3, 84),
    makeRoom("demo-5f-lob1", "lobby", 5, 5, 1, 87),
    makeRoom("demo-5f-lob2", "lobby", 5, 7, 2, 87),
    makeRoom("demo-5f-lob3", "lobby", 5, 9, 3, 87),
    makeRoom("demo-5f-food1", "foodcourt", 5, 11, 2, 86),

    // 6F (6): Residential Condos + Stairs 6F->7F
    makeRoom("demo-6f-res1", "residential", 6, 3, 0, 83),
    makeRoom("demo-6f-st1", "stairs", 6, 7, 3, 85),
    makeRoom("demo-6f-res2", "residential", 6, 10, 1, 84),

    // 7F (7): Penthouse Residential Condos (Express Top Stop!)
    makeRoom("demo-7f-res1", "residential", 7, 3, 2, 86),
    makeRoom("demo-7f-res2", "residential", 7, 10, 3, 86),
  ];

  const byId = (id: string): RoomInstance => {
    const found = rooms.find((r) => r.id === id);
    if (!found) throw new Error(`Missing demo room ${id}`);
    return found;
  };

  // Pre-spawn 4 vibrant cars (2 parked in B1/B2, 1 descending ramp, 1 arriving along street)
  const cpB1 = byId("demo-b1-cp2");
  const cpB2 = byId("demo-b2-cp3");
  const cpB1Right = byId("demo-b1-cp3");
  const cpB2Left = byId("demo-b2-cp1");

  const slot1 = getCarParkingSlotPos(cpB1, 0);
  const slot2 = getCarParkingSlotPos(cpB2, 1);
  const slot3 = getCarParkingSlotPos(cpB1Right, 0);
  const slot4 = getCarParkingSlotPos(cpB2Left, 0);

  const cars: CarAgent[] = [
    {
      id: "demo-car-1",
      color: "#ef4444",
      style: "sedan",
      state: "parked",
      x: slot1.x,
      y: slot1.y,
      z: slot1.z,
      rotationY: slot1.rotationY,
      parkedRoomId: cpB1.id,
      parkedFloor: cpB1.floor,
      parkedCol: slot1.col,
      slotIndex: 0,
      ownerPersonId: "demo-p-1",
      progress: 0.05,
    },
    {
      id: "demo-car-2",
      color: "#3b82f6",
      style: "hatch",
      state: "parked",
      x: slot2.x,
      y: slot2.y,
      z: slot2.z,
      rotationY: slot2.rotationY,
      parkedRoomId: cpB2.id,
      parkedFloor: cpB2.floor,
      parkedCol: slot2.col,
      slotIndex: 1,
      ownerPersonId: "demo-p-2",
      progress: 0.08,
    },
    {
      id: "demo-car-3",
      color: "#facc15",
      style: "taxi",
      state: "parking",
      x: RAMP_X,
      y: -1.1,
      z: 0,
      rotationY: Math.PI / 2,
      parkedRoomId: cpB1Right.id,
      parkedFloor: cpB1Right.floor,
      parkedCol: slot3.col,
      slotIndex: 0,
      ownerPersonId: null,
      progress: 0.5,
    },
    {
      id: "demo-car-4",
      color: "#10b981",
      style: "van",
      state: "arriving",
      x: STREET_START_X - 14,
      y: 0,
      z: STREET_IN_Z,
      rotationY: -Math.PI / 2,
      parkedRoomId: cpB2Left.id,
      parkedFloor: cpB2Left.floor,
      parkedCol: slot4.col,
      slotIndex: 0,
      ownerPersonId: null,
      progress: 0.35,
    },
  ];

  // Pre-spawn 18 lively cartoon people across Basement, Lobby, Mall, Offices, and Condos
  const people: PersonAgent[] = [
    // 2 commuters walking up from their parked basement cars
    createPreSpawnedWalker("demo-p-1", "worker", -1, slot1.col, byId("demo-3f-off2"), 0, rooms, lifts, "demo-car-1"),
    createPreSpawnedWalker("demo-p-2", "worker", -2, slot2.col, byId("demo-5f-off1"), 0, rooms, lifts, "demo-car-2"),

    // 5 morning rush commuters in Ground Lobby heading to offices
    createPreSpawnedWalker("demo-p-3", "worker", 0, 3.6, byId("demo-3f-off1"), 0, rooms, lifts),
    createPreSpawnedWalker("demo-p-4", "worker", 0, 5.2, byId("demo-4f-off1"), 0, rooms, lifts),
    createPreSpawnedWalker("demo-p-5", "worker", 0, 7.4, byId("demo-5f-off1"), 0, rooms, lifts),
    createPreSpawnedWalker("demo-p-6", "worker", 0, 10.6, byId("demo-4f-off2"), 0, rooms, lifts),
    createPreSpawnedWalker("demo-p-7", "worker", 0, 11.8, byId("demo-3f-off3"), 0, rooms, lifts),

    // 3 shoppers / VIP exploring Ground & 1F-2F Mall & Food Court
    createPreSpawnedWalker("demo-p-8", "shopper", 0, 1.4, byId("demo-1f-food1"), 0, rooms, lifts),
    createPreSpawnedWalker("demo-p-9", "vip", 1, 5.1, byId("demo-2f-mall1"), 0, rooms, lifts),
    createPreSpawnedWalker("demo-p-10", "shopper", 1, 11.4, byId("demo-2f-food2"), 0, rooms, lifts),

    // 3 residents leaving 6F & 7F Condos for morning commute
    createPreSpawnedWalker("demo-p-11", "resident", 6, 4.2, null, -0.5, rooms, lifts),
    createPreSpawnedWalker("demo-p-12", "resident", 7, 4.4, null, 15.5, rooms, lifts),
    createPreSpawnedWalker("demo-p-13", "resident", 7, 11.0, null, 15.5, rooms, lifts),

    // 5 people already inside offices/shops so rooms feel occupied on Frame 1
    createPreSpawnedOccupant("demo-p-14", "worker", byId("demo-3f-off2"), 42),
    createPreSpawnedOccupant("demo-p-15", "worker", byId("demo-3f-off3"), 48),
    createPreSpawnedOccupant("demo-p-16", "worker", byId("demo-4f-off1"), 55),
    createPreSpawnedOccupant("demo-p-17", "shopper", byId("demo-1f-mall2"), 18),
    createPreSpawnedOccupant("demo-p-18", "shopper", byId("demo-g-food1"), 22),
  ];

  // Sync initial room occupancy counts
  for (const r of rooms) {
    if (r.type === "carpark") {
      r.occupants = cars.filter((c) => c.state === "parked" && c.parkedRoomId === r.id).length;
    } else {
      r.occupants = people.filter((p) => p.state === "inside_room" && p.destinationRoomId === r.id).length;
    }
  }

  const metrics = computeMetrics(rooms, lifts, people, cars);
  const notifications: GameNotification[] = [
    createNotification(
      "info",
      "Welcome to Sunshine Plaza! Morning Rush has begun — expand offices, tune lift policies, and reach 5★!",
      "歡迎來到陽光廣場！早尖峰已開始——擴建辦公室、優化電梯調度，邁向五星摩天大樓！"
    ),
  ];

  return {
    funds: 45000,
    day: 1,
    timeMinutes: 465, // 07:45 AM
    stars: 2,
    sandboxMode: false,
    rooms,
    lifts,
    people,
    cars,
    metrics,
    notifications,
  };
}

/**
 * Fresh starter tower for building from scratch.
 * Ground Lobby (cols 6..9), 1 Car Park in B1 (cols 6..7),
 * 1 Standard Lift shaft (col 5, B1 to 4F), 1 Mall Boutique on G (cols 10..11).
 */
export function createFreshTowerState(): PresetTowerState {
  const lifts: LiftShaft[] = [
    makeLiftShaft("fresh-lift-std-1", "standard", 5, -1, 4, "balanced", [0]),
  ];

  const rooms: RoomInstance[] = [
    makeRoom("fresh-b1-cp1", "carpark", -1, 6, 0, 82),
    makeRoom("fresh-g-lob1", "lobby", 0, 6, 0, 86),
    makeRoom("fresh-g-lob2", "lobby", 0, 8, 1, 86),
    makeRoom("fresh-g-mall1", "mall", 0, 10, 0, 82),
  ];

  const mall = rooms[3];
  const carpark = rooms[0];
  const slot0 = getCarParkingSlotPos(carpark, 0);

  const cars: CarAgent[] = [
    {
      id: "fresh-car-1",
      color: "#38bdf8",
      style: "hatch",
      state: "arriving",
      x: STREET_START_X - 10,
      y: 0,
      z: STREET_IN_Z,
      rotationY: -Math.PI / 2,
      parkedRoomId: carpark.id,
      parkedFloor: carpark.floor,
      parkedCol: slot0.col,
      slotIndex: 0,
      ownerPersonId: null,
      progress: 0.25,
    },
  ];

  const people: PersonAgent[] = [
    createPreSpawnedWalker("fresh-p-1", "shopper", 0, 6.5, mall, 0, rooms, lifts),
    createPreSpawnedWalker("fresh-p-2", "shopper", 0, 8.2, mall, 0, rooms, lifts),
  ];

  const metrics = computeMetrics(rooms, lifts, people, cars);
  const notifications: GameNotification[] = [
    createNotification(
      "info",
      "New tower plot ready! Build Offices, Cafes, and Condos above Ground Lobby to grow your population.",
      "全新建地準備完成！在大廳上方建造辦公室、美食廣場與公寓來壯大你的摩天大樓。"
    ),
  ];

  return {
    funds: INITIAL_FUNDS,
    day: 1,
    timeMinutes: 450, // 07:30 AM
    stars: 1,
    sandboxMode: false,
    rooms,
    lifts,
    people,
    cars,
    metrics,
    notifications,
  };
}
