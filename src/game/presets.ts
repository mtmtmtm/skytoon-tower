import {
  CONDO_SALE_PRICE,
  createInitialContracts,
  createInitialVipInspection,
  getRotatedDimensions,
  INITIAL_FUNDS,
  INITIAL_PLOT_BOUNDS,
  LIFT_DEFS,
  ROOM_DEFS,
  rotationToDir,
} from "./constants";
import { assignLiftBanks, computeCarRoadPath, updateRoomConnectivity } from "./pathfinding";
import {
  computeMetrics,
  createNotification,
  getCarParkingSlotPos,
  makePerson,
  nextEntityId,
  RAMP_X,
  STREET_IN_Z,
  STREET_START_X,
} from "./simulation";
import type {
  CarAgent,
  ExampleTowerId,
  GameMetrics,
  GameNotification,
  LiftShaft,
  LiftType,
  ManagementContract,
  PersonAgent,
  PlotBounds,
  RoomInstance,
  RoomType,
  TelemetrySample,
  VipInspectionState,
  VisualEffectEvent,
} from "./types";
import { createBurjKhalifaTowerState } from "./examples/burjKhalifaPreset";
import { createHkIfc1MallTowerState } from "./examples/hkIfc1MallPreset";
import { createMarinaBaySandsTowerState } from "./examples/marinaBaySandsPreset";
import { createTaipei101TowerState } from "./examples/taipei101RebuildPreset";

export interface PresetTowerState {
  funds: number;
  day: number;
  timeMinutes: number;
  stars: number;
  sandboxMode: boolean;
  plotBounds?: PlotBounds;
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

export interface ExampleTowerMeta {
  id: ExampleTowerId;
  nameEn: string;
  nameZh: string;
  subtitleEn: string;
  subtitleZh: string;
  provider: "Codex" | "Gemini" | "Claude Code" | "Grok 4.7";
  floors: number;
}

export const EXAMPLE_TOWERS: ReadonlyArray<ExampleTowerMeta> = [
  {
    id: "hk_ifc1",
    nameEn: "Hong Kong One IFC & ifc mall",
    nameZh: "香港國際金融中心一期及商場",
    subtitleEn: "Central Waterfront Mall Atrium, Oval Stage & One IFC Tower · 23 Levels",
    subtitleZh: "中環海濱商場中庭、演藝廣場與國金一期摩天塔 · 23 層",
    provider: "Grok 4.7",
    floors: 23,
  },
  {
    id: "burj_khalifa",
    nameEn: "Burj Khalifa (Dubai)",
    nameZh: "杜拜哈里發塔 (Burj Khalifa)",
    subtitleEn: "Dubai Mall Atrium, Fountain Stage & Spiraling Stepped Spire · 24 Levels",
    subtitleZh: "杜拜商場中庭、噴泉舞台與螺旋退縮尖塔 · 24 層",
    provider: "Codex",
    floors: 24,
  },
  {
    id: "marina_bay_sands",
    nameEn: "Marina Bay Sands (Singapore)",
    nameZh: "新加坡濱海灣金沙酒店",
    subtitleEn: "3 Freestanding Hotel Towers + Cantilevered SkyPark Boat Deck · 18 Levels",
    subtitleZh: "三座獨立酒店高塔與頂樓空中花園無邊際泳池 · 18 層",
    provider: "Claude Code",
    floors: 18,
  },
  {
    id: "taipei_101",
    nameEn: "Taipei 101 (Taipei)",
    nameZh: "台北 101 金融摩天大樓",
    subtitleEn: "4F Mall Atrium, Live Stage, Bamboo-Pagoda Tiers & Observatory · 22 Levels",
    subtitleZh: "4層挑空商場中庭、演藝舞台、竹節高塔與觀景台 · 22 層",
    provider: "Gemini",
    floors: 22,
  },
];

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
    ...(def.heightFloors ? { heightFloors: def.heightFloors } : {}),
    facing: rotationToDir(rotation),
    connected: false,
    occupants: 0,
    capacity: type === "residential" ? 4 + Math.floor(Math.random() * 3) : def.capacity,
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
  // On B1/B2 in Demo Tower, row 5..6 is our real Car Road + 1x1 Car Parks connected to the B1 West Car Gate (0, 5)!
  for (let f = minFloor; f <= maxFloor; f++) {
    if (f >= 0) {
      for (let c = 0; c < 10; c++)
        rooms.push(makeRoom(f === 0 ? "lobby" : "corridor", f, c, 4));
      for (let r = 5; r < 10; r++)
        rooms.push(makeRoom(f === 0 ? "lobby" : "corridor", f, 4, r));
    } else {
      // B1/B2 corridor spine. Cars enter at (0,5), leave at (0,6), and use the east B2 ramp.
      for (let c = 0; c < 10; c++) rooms.push(makeRoom("corridor", f, c, 4));
      if (f === -1) {
        // (5,5) stays open above the B2 stair. (7,6) and (8,6) stay open above the ramp.
        for (const [rc, rr] of [
          [0, 5], [0, 6],
          [1, 5], [1, 6],
          [2, 5], [2, 6],
          [3, 6],
          [4, 5], [4, 6],
          [5, 6],
          [6, 6],
          [6, 7], [7, 7], [8, 7], [9, 7],
          [9, 6],
        ]) {
          rooms.push(makeRoom("road", -1, rc, rr));
        }
        for (const [pc, pr] of [
          [1, 7], [2, 7], [3, 7], [4, 7], [5, 7],
          [6, 8], [7, 8], [8, 8], [9, 8],
          [9, 5],
        ]) {
          rooms.push(makeRoom("carpark", -1, pc, pr));
        }
      } else {
        // East-facing ramp at (7,6): B2 road (6,6) climbs to B1 road (9,6).
        rooms.push(makeRoom("car_ramp", -2, 7, 6, 0));
        for (const [rc, rr] of [
          [4, 5],
          [0, 6], [1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 6],
          [5, 7], [6, 7], [7, 7], [8, 7], [9, 7], [9, 6],
        ]) {
          rooms.push(makeRoom("road", -2, rc, rr));
        }
        for (const [pc, pr] of [
          [0, 7], [1, 7], [2, 7], [3, 7], [4, 7],
          [5, 8], [6, 8], [7, 8], [8, 8], [9, 8],
          [9, 5],
        ]) {
          rooms.push(makeRoom("carpark", -2, pc, pr));
        }
      }
    }
  }
  if (demo) {
    // Staggered U-shaped stairs across B2..1F, all entered from and exiting onto the col-4 spine:
    rooms.push(
      makeRoom("stairs", -2, 5, 5, 3),
      makeRoom("stairs", -1, 3, 5, 1),
      makeRoom("stairs", 0, 5, 5, 3),
      makeRoom("stairs", 1, 3, 5, 1),
    );
  } else {
    // Starter 2-floor tower: 0F U-shaped stair at (5,5) faces West (enter from 0F lobby (4,5))
    rooms.push(makeRoom("stairs", 0, 5, 5, 3));
  }

  if (demo) {
    // Security hubs on B2/B1 open onto the row-4 corridor (the old plant rooms).
    rooms.push(makeRoom("security", -2, 1, 2), makeRoom("security", -1, 1, 2));
    // Add a lush Sky Garden on Ground Floor plaza!
    rooms.push(makeRoom("garden", 0, 3, 6), makeRoom("garden", 0, 5, 6));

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
    // 5F..7F Residential Condos on the outer perimeter, away from the mall.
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

  for (const ramp of rooms) {
    if (ramp.type === "car_ramp" && ramp.width >= ramp.depth && ramp.facing !== "w") ramp.facing = "e";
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
    // Spawn active Security Guard (only if a connected Security Hub exists) & Cleaning Staff patrolling Demo Tower!
    const patrolDest = destinations[0] ?? lobby;
    const securityStation = rooms.find((r) => r.type === "security" && r.connected);
    if (securityStation) {
      const guard = makePerson("security_guard", securityStation, patrolDest, rooms, lifts);
      if (guard) people.push(guard);
    }
    const cleaner = makePerson("cleaner", lobby, destinations[1] ?? patrolDest, rooms, lifts);
    if (cleaner) people.push(cleaner);

    const carparks = rooms.filter((r) => r.type === "carpark" && r.connected);
    const carPalette = ["#f59e0b", "#3b82f6", "#ef4444"];
    const carStyles: CarAgent["style"][] = ["sedan", "hatch", "taxi"];
    for (let i = 0; i < Math.min(3, carparks.length); i++) {
      const bay = carparks[i];
      const pos = getCarParkingSlotPos(bay, 0);
      const progress = 0.04 + i * 0.2;
      cars.push({
        id: nextEntityId("car"),
        color: carPalette[i % carPalette.length],
        style: carStyles[i % carStyles.length],
        state: "arriving",
        x: STREET_START_X + (RAMP_X - STREET_START_X) * progress,
        y: 0,
        z: STREET_IN_Z,
        rotationY: Math.PI,
        parkedRoomId: bay.id,
        parkedFloor: bay.floor,
        parkedCol: pos.col,
        parkedRow: pos.row,
        slotIndex: 0,
        ownerPersonId: null,
        progress,
        roadPath: computeCarRoadPath(bay, rooms, INITIAL_PLOT_BOUNDS) ?? undefined,
      });
    }
  } else {
    // Give the 2-floor starter tower immediate starter commuters + building staff!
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
      const securityStation = rooms.find((r) => r.type === "security" && r.connected);
      if (securityStation) {
        const guard = makePerson("security_guard", securityStation, destinations[0], rooms, lifts);
        if (guard) people.push(guard);
      }
      const cleaner = makePerson("cleaner", lobby, destinations[destinations.length - 1], rooms, lifts);
      if (cleaner) people.push(cleaner);
    }
  }

  const metrics = computeMetrics(rooms, lifts, people, cars);
  return {
    funds: demo ? 85000 : INITIAL_FUNDS,
    day: 1,
    timeMinutes: 8 * 60,
    stars: demo ? 2 : 1,
    sandboxMode: false,
    plotBounds: { ...INITIAL_PLOT_BOUNDS },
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

export function createExampleTowerState(id: ExampleTowerId): PresetTowerState {
  switch (id) {
    case "hk_ifc1":
      return createHkIfc1MallTowerState();
    case "burj_khalifa":
      return createBurjKhalifaTowerState();
    case "marina_bay_sands":
      return createMarinaBaySandsTowerState();
    case "taipei_101":
      return createTaipei101TowerState();
  }
}
