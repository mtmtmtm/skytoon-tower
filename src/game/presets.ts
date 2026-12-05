import {
  CONDO_SALE_PRICE,
  createInitialContracts,
  createInitialVipInspection,
  getRotatedDimensions,
  INITIAL_FUNDS,
  LIFT_DEFS,
  ROOM_DEFS,
  rotationToDir,
} from "./constants";
import { assignLiftBanks, updateRoomConnectivity } from "./pathfinding";
import {
  computeMetrics,
  createNotification,
  getCarParkingSlotPos,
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
  ManagementContract,
  PersonAgent,
  RoomInstance,
  RoomType,
  TelemetrySample,
  VipInspectionState,
  VisualEffectEvent,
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
  telemetryHistory: TelemetrySample[];
  contracts: ManagementContract[];
  vipInspection: VipInspectionState;
  visualEffects: VisualEffectEvent[];
  notifications: GameNotification[];
}

export function makeRoom(
  type: RoomType,
  floor: number,
  col: number,
  row: number,
  rotation: 0 | 1 | 2 | 3 = 0,
): RoomInstance {
  const def = ROOM_DEFS[type];
  const { width, depth } = getRotatedDimensions(def, rotation);
  return {
    id: nextEntityId("room"),
    type,
    floor,
    col,
    row,
    width,
    depth,
    facing: rotationToDir(rotation),
    connected: false,
    occupants: 0,
    capacity: def.capacity,
    satisfaction: 88,
    dailyRevenue: 0,
    variant: Math.floor(Math.random() * 4),
    synergyBonus: 0,
    synergyTags: [],
    ...(type === "residential" ? { salePrice: CONDO_SALE_PRICE } : {}),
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
      velocity: 0,
      doorTimer: 0,
      passengerIds: [],
      capacity: def.carCapacity,
      state: "idle",
      isFull: false,
    },
    policy: "balanced",
    zoneMode: "all",
    autoSchedule: false,
    bankId: "Bank A",
    utilizationPct: 0,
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
  // Fresh start begins as a crisp 2-floor starter building (G + 1F); Demo tower is B2..7F showcase
  const minFloor = demo ? -2 : 0;
  const maxFloor = demo ? 7 : 1;
  let lifts: LiftShaft[] = [
    makeLiftShaft("standard", 4, 3, minFloor, maxFloor),
  ];
  if (demo) {
    const std2 = makeLiftShaft("standard", 5, 3, -2, 7);
    std2.autoSchedule = true;
    const exp = makeLiftShaft("express", 6, 3, -2, 7);
    exp.autoSchedule = true;
    lifts.push(std2, exp);
  }
  lifts = assignLiftBanks(lifts);

  // Central east-west corridor spine (row 4) and front entrance spine (col 4, rows 5..9)
  // Stairs sit BESIDE a walkable tile on f, keep (f+1, col, row) strictly empty as the open stairwell,
  // and are U-shaped switchbacks: they arrive on the SAME side on floor f+1 into a connected walkable tile.
  for (let f = minFloor; f <= maxFloor; f++) {
    for (let c = 0; c < 10; c++)
      rooms.push(makeRoom(f === 0 ? "lobby" : "corridor", f, c, 4));
    for (let r = 5; r < 10; r++)
      rooms.push(makeRoom(f === 0 ? "lobby" : "corridor", f, 4, r));
  }
  if (demo) {
    // Staggered U-shaped stairs across B2..1F, all entered from and exiting onto the col-4 spine:
    // - Even floors (B2, 0F) at (5,5) facing West (enter from (4,5) -> switchback -> exit (4,5) on f+1)
    // - Odd floors (B1, 1F) at (3,5) facing East (enter from (4,5) -> switchback -> exit (4,5) on f+1)
    rooms.push(
      makeRoom("stairs", -2, 5, 5, 3),
      makeRoom("stairs", -1, 3, 5, 1),
      makeRoom("stairs", 0, 5, 5, 3),
      makeRoom("stairs", 1, 3, 5, 1),
    );
  } else {
    // Starter 2-floor tower: 0F U-shaped stair at (5,5) faces West (enter from 0F lobby (4,5))
    // and exits onto the SAME West side on 1F at the (4,5) corridor, keeping 1F (5,5) open!
    rooms.push(makeRoom("stairs", 0, 5, 5, 3));
  }

  if (demo) {
    // Basement Car Parks + 2 Power & HVAC plants to keep the grid green with headroom
    for (const f of [-2, -1]) {
      rooms.push(makeRoom("carpark", f, 1, 2), makeRoom("carpark", f, 7, 2));
    }
    rooms.push(makeRoom("utility", -2, 1, 5), makeRoom("utility", -1, 1, 5));

    // Ground & 1F Mall + Food Court
    rooms.push(
      makeRoom("mall", 1, 0, 2),
      makeRoom("mall", 0, 1, 2),
      makeRoom("foodcourt", 1, 7, 2),
    );
    // 2F..4F Commercial Offices on outer perimeter for Window View + Amenity Synergy!
    for (const f of [2, 3, 4]) {
      rooms.push(
        makeRoom("commercial", f, 0, 2),
        makeRoom("commercial", f, 7, 2),
      );
    }
    // 5F..7F Residential Condos on outer perimeter (isolated from Mall/Utility noise!)
    for (const f of [5, 6, 7]) {
      rooms.push(
        makeRoom("residential", f, 0, 2),
        makeRoom("residential", f, 7, 2),
      );
    }
  } else {
    // Clean 2-floor starter building (G + 1F): Mall on Ground + Commercial Office & Mall on 1F
    rooms.push(
      makeRoom("mall", 0, 1, 2),
      makeRoom("commercial", 1, 0, 2),
      makeRoom("mall", 1, 6, 2),
    );
  }

  rooms = updateRoomConnectivity(rooms, lifts);
  const people: PersonAgent[] = [],
    cars: CarAgent[] = [];

  if (demo) {
    const lobby =
      rooms
        .filter((r) => r.floor === 0 && r.type === "lobby")
        .sort(
          (a, b) =>
            b.row - a.row || Math.abs(a.col - 4) - Math.abs(b.col - 4),
        )[0]!;
    const destinations = rooms.filter(
      (r) =>
        r.connected &&
        (r.type === "commercial" ||
          r.type === "mall" ||
          r.type === "residential"),
    );
    for (let i = 0; i < 24; i++) {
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
    const carPalette = ["#f59e0b", "#3b82f6", "#ef4444"];
    const carStyles: CarAgent["style"][] = ["sedan", "hatch", "taxi"];
    for (let i = 0; i < 3; i++) {
      const pos = getCarParkingSlotPos(parking, i);
      cars.push({
        id: nextEntityId("car"),
        color: carPalette[i % carPalette.length],
        style: carStyles[i % carStyles.length],
        state: i ? "parking" : "arriving",
        x: STREET_START_X - i * 4.5,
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
  } else {
    // Give the 2-floor starter tower immediate starter commuters so corridors & lift come alive
    const lobby = rooms
      .filter((r) => r.floor === 0 && r.type === "lobby" && r.connected)
      .sort((a, b) => b.row - a.row || Math.abs(a.col - 4) - Math.abs(b.col - 4))[0];
    const destinations = rooms.filter(
      (r) => r.connected && (r.type === "commercial" || r.type === "mall"),
    );
    if (lobby && destinations.length) {
      for (let i = 0; i < 6; i++) {
        const dest = destinations[i % destinations.length];
        const p = makePerson(
          dest.type === "commercial" ? "worker" : "shopper",
          lobby,
          dest,
          rooms,
          lifts,
        );
        if (p) people.push(p);
      }
    }
  }

  const metrics = computeMetrics(rooms, lifts, people, cars);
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
    metrics,
    telemetryHistory: [
      {
        timeMinutes: 8 * 60,
        avgWaitSec: metrics.avgLiftWaitSec,
        throughput: metrics.throughputPaxPerMin,
        waitingCount: 0,
        powerPct: metrics.powerSatisfaction,
      },
    ],
    contracts: createInitialContracts(),
    vipInspection: createInitialVipInspection(),
    visualEffects: [],
    notifications: [
      createNotification(
        "info",
        demo
          ? "Welcome to Sunshine Plaza! Tune 10-pax Lift Banks, Power & 2D Floor Synergies for S-Grade efficiency."
          : "Your new 10×10 tower is ready. Connect corridors, power, and 10-pax lift banks!",
        demo
          ? "歡迎來到陽光廣場！調校 10 人電梯群組、電力網與平面協同加成，衝刺 S 級效率。"
          : "全新 10×10 大樓已就緒，鋪設走廊、機電供電與 10 人電梯井吧！",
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
