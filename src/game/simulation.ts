import {
  colToWorldX,
  floorToWorldY,
  getRushPhase,
  GRID_COLS,
  LIFT_DEFS,
  ROOM_DEFS,
  STAR_REQUIREMENTS,
  TILE_WIDTH,
  TOWER_DEPTH,
} from "./constants";
import { computeRoute, doesLiftServeFloor, getLiftServedFloors } from "./pathfinding";
import type {
  CarAgent,
  FloorTrafficStats,
  GameMetrics,
  GameNotification,
  LiftCar,
  LiftShaft,
  PersonAgent,
  PersonRole,
  RoomInstance,
  RushPhase,
  SoundEvent,
} from "./types";

export interface SimulationInputState {
  timeMinutes: number;
  day: number;
  speed: 0 | 1 | 2 | 4;
  funds: number;
  stars: number;
  sandboxMode: boolean;
  rooms: RoomInstance[];
  lifts: LiftShaft[];
  people: PersonAgent[];
  cars: CarAgent[];
  metrics: GameMetrics;
  notifications: GameNotification[];
  lastSoundEvent: SoundEvent | null;
}

export interface SimulationStepResult {
  timeMinutes: number;
  day: number;
  funds: number;
  stars: number;
  rooms: RoomInstance[];
  lifts: LiftShaft[];
  people: PersonAgent[];
  cars: CarAgent[];
  metrics: GameMetrics;
  notifications: GameNotification[];
  lastSoundEvent: SoundEvent | null;
}

// World geometry constants for road & garage ramp
export const STREET_IN_Z = TOWER_DEPTH / 2 + 4.2;
export const STREET_OUT_Z = TOWER_DEPTH / 2 + 5.4;
export const RAMP_X = -(GRID_COLS / 2) * TILE_WIDTH - 2.5;
export const STREET_START_X = (GRID_COLS / 2) * TILE_WIDTH + 6.0;
export const STREET_END_X = (GRID_COLS / 2) * TILE_WIDTH + 7.5;

const MAX_ACTIVE_PEOPLE = 140;
const WALK_SPEED_COLS_PER_SEC = 2.4;
const STAIRS_SPEED_FLOORS_PER_SEC = 1.1;
const LIFT_DOOR_OPEN_SEC = 1.2;
const MINUTES_PER_REAL_SEC = 4.0;
const MAX_NOTIFICATIONS = 12;

let entitySeq = 1000;
let soundSeq = 1;
let lastLiftDingAtMs = 0;
let lastAngrySoundAtMs = 0;

export function nextEntityId(prefix: string): string {
  entitySeq += 1;
  return `${prefix}-${entitySeq}`;
}

export function createSoundEvent(type: SoundEvent["type"]): SoundEvent {
  soundSeq += 1;
  return { id: soundSeq, type };
}

export function createNotification(
  kind: GameNotification["kind"],
  messageEn: string,
  messageZh: string
): GameNotification {
  return {
    id: nextEntityId("notif"),
    kind,
    messageEn,
    messageZh,
    timestamp: Date.now(),
  };
}

const SKIN_TONES = ["#fde6c4", "#f5cba7", "#e0ac69", "#c68642", "#8d5524"];
const ROLE_SHIRTS: Record<PersonRole, string[]> = {
  worker: ["#38bdf8", "#0284c7", "#6366f1", "#14b8a6", "#e2e8f0", "#0ea5e9"],
  resident: ["#4ade80", "#f472b6", "#fbbf24", "#a78bfa", "#fb923c", "#34d399"],
  shopper: ["#f43f5e", "#ec4899", "#fb923c", "#facc15", "#c084fc", "#2dd4bf"],
  vip: ["#f59e0b", "#7c3aed", "#dc2626", "#0f172a"],
};
const ROLE_PANTS: Record<PersonRole, string[]> = {
  worker: ["#1e293b", "#334155", "#1e3a5f", "#374151"],
  resident: ["#3b82f6", "#475569", "#78716c", "#1d4ed8"],
  shopper: ["#334155", "#2563eb", "#57534e", "#3f3f46"],
  vip: ["#0f172a", "#1e1b4b", "#27272a"],
};
const CAR_COLORS = [
  "#ef4444",
  "#3b82f6",
  "#f59e0b",
  "#10b981",
  "#ec4899",
  "#8b5cf6",
  "#06b6d4",
  "#f97316",
  "#eab308",
];
const CAR_STYLES: CarAgent["style"][] = ["sedan", "hatch", "van", "taxi"];

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function makePersonAppearance(role: PersonRole): {
  shirtColor: string;
  pantsColor: string;
  skinColor: string;
} {
  return {
    shirtColor: pickRandom(ROLE_SHIRTS[role]),
    pantsColor: pickRandom(ROLE_PANTS[role]),
    skinColor: pickRandom(SKIN_TONES),
  };
}

export function getRoomCenterCol(room: RoomInstance): number {
  return room.col + (room.width - 1) / 2;
}

export function getCarParkingSlotPos(
  room: RoomInstance,
  slotIndex: number
): { x: number; y: number; z: number; rotationY: number; col: number } {
  const clamped = Math.max(0, Math.min(3, slotIndex));
  const bayCol = clamped % 2;
  const bayRow = Math.floor(clamped / 2);
  const col = room.col + bayCol;
  return {
    x: colToWorldX(col),
    y: floorToWorldY(room.floor),
    z: bayRow === 0 ? -0.95 : 0.95,
    rotationY: Math.PI / 2,
    col,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function getStreetSpawnCol(rooms: RoomInstance[]): number {
  const groundLobbies = rooms.filter((r) => r.floor === 0 && r.type === "lobby");
  if (groundLobbies.length > 0) {
    const lobby = pickRandom(groundLobbies);
    return lobby.col + Math.random() * Math.max(0.5, lobby.width - 0.5);
  }
  return 6 + Math.random() * 4;
}

function getStreetExitCol(fromCol: number): number {
  return fromCol < GRID_COLS / 2 ? -0.6 : GRID_COLS - 0.4;
}

function snapToValidStop(shaft: LiftShaft, desiredFloor: number): number {
  const stops = getLiftServedFloors(shaft);
  if (stops.length === 0) return shaft.minFloor;
  let best = stops[0];
  let bestDist = Math.abs(best - desiredFloor);
  for (let i = 1; i < stops.length; i += 1) {
    const d = Math.abs(stops[i] - desiredFloor);
    if (d < bestDist) {
      bestDist = d;
      best = stops[i];
    }
  }
  return best;
}

function getPolicyStageFloor(shaft: LiftShaft, carIndex: number): number {
  const span = shaft.maxFloor - shaft.minFloor;
  if (shaft.policy === "up_peak") {
    if (carIndex === 0) return snapToValidStop(shaft, Math.max(shaft.minFloor, 0));
    if (carIndex === 1 && shaft.minFloor < 0) return snapToValidStop(shaft, shaft.minFloor);
    return snapToValidStop(shaft, 0);
  }
  if (shaft.policy === "down_peak") {
    const upperTarget = Math.floor(shaft.minFloor + span * (carIndex === 0 ? 0.78 : 0.52));
    return snapToValidStop(shaft, upperTarget);
  }
  if (shaft.policy === "express_mall") {
    if (carIndex === 0) return snapToValidStop(shaft, 0);
    if (shaft.minFloor < 0) return snapToValidStop(shaft, -1);
    return snapToValidStop(shaft, Math.min(shaft.maxFloor, 1));
  }
  // Balanced: gently spread multi-car shafts if they happen to sit on same floor
  if (shaft.cars.length > 1) {
    const fraction = carIndex / shaft.cars.length;
    const spreadTarget = Math.round(shaft.minFloor + span * (0.2 + fraction * 0.6));
    return snapToValidStop(shaft, spreadTarget);
  }
  return snapToValidStop(shaft, Math.round(shaft.cars[carIndex]?.currentFloor ?? 0));
}

function updateCarPosition(car: CarAgent, roomMap: Map<string, RoomInstance>): void {
  const parkedRoom = car.parkedRoomId ? roomMap.get(car.parkedRoomId) : undefined;
  const slotPos = parkedRoom
    ? getCarParkingSlotPos(parkedRoom, car.slotIndex)
    : {
        x: colToWorldX(car.parkedCol),
        y: floorToWorldY(car.parkedFloor),
        z: 0,
        rotationY: Math.PI / 2,
        col: car.parkedCol,
      };

  const p = Math.max(0, Math.min(1, car.progress));

  if (car.state === "arriving") {
    car.x = lerp(STREET_START_X, RAMP_X, p);
    car.y = 0;
    car.z = STREET_IN_Z;
    car.rotationY = -Math.PI / 2;
    return;
  }

  if (car.state === "parking") {
    if (p < 0.32) {
      const t = p / 0.32;
      car.x = RAMP_X;
      car.y = 0;
      car.z = lerp(STREET_IN_Z, 0, t);
      car.rotationY = Math.PI;
    } else if (p < 0.68) {
      const t = (p - 0.32) / 0.36;
      car.x = RAMP_X;
      car.y = lerp(0, slotPos.y, t);
      car.z = 0;
      car.rotationY = Math.PI / 2;
    } else {
      const t = (p - 0.68) / 0.32;
      car.x = lerp(RAMP_X, slotPos.x, t);
      car.y = slotPos.y;
      car.z = lerp(0, slotPos.z, t);
      car.rotationY = Math.PI / 2;
    }
    return;
  }

  if (car.state === "parked") {
    car.x = slotPos.x;
    car.y = slotPos.y;
    car.z = slotPos.z;
    car.rotationY = slotPos.rotationY;
    return;
  }

  // state === "leaving"
  if (p < 0.28) {
    const t = p / 0.28;
    car.x = lerp(slotPos.x, RAMP_X, t);
    car.y = slotPos.y;
    car.z = lerp(slotPos.z, 0, t);
    car.rotationY = -Math.PI / 2;
  } else if (p < 0.56) {
    const t = (p - 0.28) / 0.28;
    car.x = RAMP_X;
    car.y = lerp(slotPos.y, 0, t);
    car.z = 0;
    car.rotationY = 0;
  } else if (p < 0.72) {
    const t = (p - 0.56) / 0.16;
    car.x = RAMP_X;
    car.y = 0;
    car.z = lerp(0, STREET_OUT_Z, t);
    car.rotationY = 0;
  } else {
    const t = (p - 0.72) / 0.28;
    car.x = lerp(RAMP_X, STREET_END_X, t);
    car.y = 0;
    car.z = STREET_OUT_Z;
    car.rotationY = Math.PI / 2;
  }
}

function chooseRoleForCarArrival(phase: RushPhase, rooms: RoomInstance[]): PersonRole {
  const hasOffice = rooms.some((r) => r.type === "commercial");
  const hasRetail = rooms.some((r) => r.type === "mall" || r.type === "foodcourt");
  if (phase === "morning_rush" && hasOffice) return "worker";
  if (phase === "midday" && hasOffice && Math.random() < 0.45) return "worker";
  if (hasRetail) return Math.random() < 0.14 ? "vip" : "shopper";
  if (hasOffice) return "worker";
  return "shopper";
}

function pickDestinationRoomForRole(
  role: PersonRole,
  phase: RushPhase,
  rooms: RoomInstance[]
): RoomInstance | null {
  const openFilter = (r: RoomInstance) => r.occupants < r.capacity;
  if (role === "worker") {
    const offices = rooms.filter((r) => r.type === "commercial" && openFilter(r));
    if (offices.length > 0) return pickRandom(offices);
  }
  if (role === "resident") {
    const condos = rooms.filter((r) => r.type === "residential" && openFilter(r));
    if (condos.length > 0) return pickRandom(condos);
  }
  if (role === "shopper" || role === "vip") {
    const preferredTypes =
      phase === "lunch_rush" || phase === "nightlife"
        ? (["foodcourt", "mall"] as const)
        : (["mall", "foodcourt"] as const);
    for (const t of preferredTypes) {
      const candidates = rooms.filter((r) => r.type === t && openFilter(r));
      if (candidates.length > 0 && (t === preferredTypes[0] ? Math.random() < 0.72 : true)) {
        return pickRandom(candidates);
      }
    }
    const fallback = rooms.filter(
      (r) => (r.type === "mall" || r.type === "foodcourt") && openFilter(r)
    );
    if (fallback.length > 0) return pickRandom(fallback);
  }
  return null;
}

function spawnPersonToDestination(
  role: PersonRole,
  startFloor: number,
  startCol: number,
  destRoom: RoomInstance,
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  carId: string | null
): PersonAgent | null {
  const targetCol =
    destRoom.col + 0.15 + Math.random() * Math.max(0.2, destRoom.width - 0.3);
  const route = computeRoute(startFloor, startCol, destRoom.floor, targetCol, rooms, lifts);
  if (!route) return null;

  const appearance = makePersonAppearance(role);
  const homeRoomId =
    role === "worker" && destRoom.type === "commercial"
      ? destRoom.id
      : role === "resident" && destRoom.type === "residential"
        ? destRoom.id
        : null;

  return {
    id: nextEntityId("p"),
    role,
    floor: startFloor,
    col: startCol,
    targetFloor: destRoom.floor,
    targetCol,
    homeRoomId,
    destinationRoomId: destRoom.id,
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

function getStayDurationSeconds(role: PersonRole, roomType: RoomInstance["type"], phase: RushPhase): number {
  if (roomType === "commercial") {
    return phase === "evening_rush" ? 4 + Math.random() * 8 : 34 + Math.random() * 38;
  }
  if (roomType === "residential") {
    return phase === "morning_rush" ? 6 + Math.random() * 10 : 38 + Math.random() * 44;
  }
  if (roomType === "foodcourt") {
    return 14 + Math.random() * 16;
  }
  if (roomType === "mall") {
    return role === "vip" ? 18 + Math.random() * 18 : 12 + Math.random() * 16;
  }
  return 10 + Math.random() * 10;
}

function computeFloorReachability(rooms: RoomInstance[], lifts: LiftShaft[]): Set<number> {
  const reachable = new Set<number>([0]);
  const queue: number[] = [0];

  while (queue.length > 0) {
    const f = queue.shift() as number;

    for (let i = 0; i < rooms.length; i += 1) {
      const r = rooms[i];
      if (r.type !== "stairs") continue;
      if (r.floor === f && !reachable.has(f + 1)) {
        reachable.add(f + 1);
        queue.push(f + 1);
      } else if (r.floor + 1 === f && !reachable.has(f - 1)) {
        reachable.add(f - 1);
        queue.push(f - 1);
      }
    }

    for (let i = 0; i < lifts.length; i += 1) {
      const s = lifts[i];
      if (s.cars.length === 0) continue;
      if (!doesLiftServeFloor(s, f)) continue;
      const stops = getLiftServedFloors(s);
      for (let j = 0; j < stops.length; j += 1) {
        if (!reachable.has(stops[j])) {
          reachable.add(stops[j]);
          queue.push(stops[j]);
        }
      }
    }
  }
  return reachable;
}

export function computeMetrics(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  people: PersonAgent[],
  cars: CarAgent[],
  prevMetrics?: Pick<GameMetrics, "angryLeaversToday" | "servedToday">
): GameMetrics {
  let activeWorkers = 0;
  let activeResidents = 0;
  let activeShoppers = 0;

  const floorWaitSum = new Map<number, number>();
  const floorWaitCount = new Map<number, number>();
  const floorPeopleCount = new Map<number, number>();
  const allFloors = new Set<number>([0]);

  for (let i = 0; i < rooms.length; i += 1) {
    allFloors.add(rooms[i].floor);
  }
  for (let i = 0; i < lifts.length; i += 1) {
    for (let f = lifts[i].minFloor; f <= lifts[i].maxFloor; f += 1) {
      allFloors.add(f);
    }
  }

  for (let i = 0; i < people.length; i += 1) {
    const p = people[i];
    if (p.role === "worker") activeWorkers += 1;
    else if (p.role === "resident") activeResidents += 1;
    else activeShoppers += 1;

    const fl = Math.round(p.floor);
    allFloors.add(fl);
    floorPeopleCount.set(fl, (floorPeopleCount.get(fl) ?? 0) + 1);
    if (p.state === "waiting_lift") {
      floorWaitCount.set(fl, (floorWaitCount.get(fl) ?? 0) + 1);
      floorWaitSum.set(fl, (floorWaitSum.get(fl) ?? 0) + p.waitSeconds);
    }
  }

  let leasedWorkers = 0;
  let leasedResidents = 0;
  let parkingCapacity = 0;
  let satSum = 0;
  let satCount = 0;
  let dailyExpenses = 0;
  let dailyIncome = 0;

  for (let i = 0; i < rooms.length; i += 1) {
    const r = rooms[i];
    const def = ROOM_DEFS[r.type];
    dailyExpenses += def.dailyUpkeep;

    if (r.type === "carpark") {
      parkingCapacity += r.capacity;
      dailyIncome += r.dailyRevenue;
    } else if (r.type === "commercial") {
      leasedWorkers += Math.round(r.capacity * (r.satisfaction / 100) * 0.55);
      dailyIncome += Math.round(def.baseRentOrFee * (r.satisfaction / 100));
    } else if (r.type === "residential") {
      leasedResidents += Math.round(r.capacity * (r.satisfaction / 100) * 0.55);
      dailyIncome += Math.round(def.baseRentOrFee * (r.satisfaction / 100));
    } else if (r.type === "mall" || r.type === "foodcourt") {
      dailyIncome += r.dailyRevenue;
    }

    if (r.type !== "stairs") {
      satSum += r.satisfaction;
      satCount += 1;
    }
  }

  let totalWaitSamples = 0;
  let weightedWait = 0;
  for (let i = 0; i < lifts.length; i += 1) {
    const s = lifts[i];
    dailyExpenses += LIFT_DEFS[s.type].dailyUpkeepPerCar * s.cars.length;
    if (s.totalWaitSamples > 0) {
      totalWaitSamples += s.totalWaitSamples;
      weightedWait += s.avgWaitSec * s.totalWaitSamples;
    }
  }

  const parkedCars = cars.filter((c) => c.state === "parked").length;
  const workers = Math.max(activeWorkers, leasedWorkers);
  const residents = Math.max(activeResidents, leasedResidents);
  const shoppers = activeShoppers;
  const population = workers + residents + shoppers;

  const avgSatisfaction = satCount > 0 ? Math.round(satSum / satCount) : 80;
  const avgLiftWaitSec =
    totalWaitSamples > 0 ? Number((weightedWait / totalWaitSamples).toFixed(1)) : 0;

  const floorStats: Record<number, FloorTrafficStats> = {};
  allFloors.forEach((floor) => {
    const waitingCount = floorWaitCount.get(floor) ?? 0;
    const peopleCount = floorPeopleCount.get(floor) ?? 0;
    const avgWaitSec =
      waitingCount > 0
        ? Number(((floorWaitSum.get(floor) ?? 0) / waitingCount).toFixed(1))
        : 0;
    const congestion = Math.min(1, waitingCount / 7 + avgWaitSec / 38);
    floorStats[floor] = {
      floor,
      waitingCount,
      peopleCount,
      avgWaitSec,
      congestion,
    };
  });

  return {
    population,
    workers,
    residents,
    shoppers,
    parkedCars,
    parkingCapacity,
    avgSatisfaction,
    avgLiftWaitSec,
    angryLeaversToday: prevMetrics?.angryLeaversToday ?? 0,
    servedToday: prevMetrics?.servedToday ?? 0,
    dailyIncome,
    dailyExpenses,
    netCashflow: dailyIncome - dailyExpenses,
    floorStats,
  };
}

function appendNotification(
  list: GameNotification[],
  notif: GameNotification
): GameNotification[] {
  const next = [notif, ...list];
  return next.length > MAX_NOTIFICATIONS ? next.slice(0, MAX_NOTIFICATIONS) : next;
}

/**
 * Pure simulation step for SkyToon Tower.
 * Handles time, rush-hour people spawning, basement car traffic, smart SCAN/policy lift dispatch,
 * daily rent/upkeep economy, star rating upgrades, and live traffic metrics.
 */
export function stepSimulation(
  state: SimulationInputState,
  dtSeconds: number
): SimulationStepResult {
  if (state.speed === 0 || dtSeconds <= 0) {
    return {
      timeMinutes: state.timeMinutes,
      day: state.day,
      funds: state.funds,
      stars: state.stars,
      rooms: state.rooms,
      lifts: state.lifts,
      people: state.people,
      cars: state.cars,
      metrics: state.metrics,
      notifications: state.notifications,
      lastSoundEvent: state.lastSoundEvent,
    };
  }

  // Clamp raw frame dt to avoid tunneling on tab switch
  const dt = Math.min(dtSeconds, 0.1) * state.speed;

  // Deep-enough clones for pure state transitions
  const rooms: RoomInstance[] = state.rooms.map((r) => ({ ...r }));
  const lifts: LiftShaft[] = state.lifts.map((s) => ({
    ...s,
    cars: s.cars.map((c) => ({ ...c, passengerIds: [...c.passengerIds] })),
  }));
  let people: PersonAgent[] = state.people.map((p) => ({
    ...p,
    route: p.route.map((step) => ({ ...step })),
  }));
  let cars: CarAgent[] = state.cars.map((c) => ({ ...c }));

  const roomMap = new Map<string, RoomInstance>();
  for (let i = 0; i < rooms.length; i += 1) {
    roomMap.set(rooms[i].id, rooms[i]);
  }
  const shaftMap = new Map<string, LiftShaft>();
  for (let i = 0; i < lifts.length; i += 1) {
    shaftMap.set(lifts[i].id, lifts[i]);
  }

  let funds = state.funds;
  let day = state.day;
  let stars = state.stars;
  let timeMinutes = state.timeMinutes + dt * MINUTES_PER_REAL_SEC;
  let notifications = state.notifications;
  let lastSoundEvent = state.lastSoundEvent;
  let angryLeaversToday = state.metrics.angryLeaversToday;
  let servedToday = state.metrics.servedToday;

  const nowMs = Date.now();
  const emitSound = (type: SoundEvent["type"], priority = false) => {
    if (type === "lift_ding") {
      if (nowMs - lastLiftDingAtMs < 2400) return;
      lastLiftDingAtMs = nowMs;
    } else if (type === "angry") {
      if (nowMs - lastAngrySoundAtMs < 3000) return;
      lastAngrySoundAtMs = nowMs;
    }
    if (
      priority ||
      !lastSoundEvent ||
      lastSoundEvent.id === state.lastSoundEvent?.id
    ) {
      lastSoundEvent = createSoundEvent(type);
    }
  };

  // =========================================================================
  // 1. MIDNIGHT ROLLOVER & DAILY ECONOMY
  // =========================================================================
  if (timeMinutes >= 1440) {
    timeMinutes -= 1440;
    day += 1;

    let dailyRentTotal = 0;
    let dailyVariableTotal = 0;
    let dailyUpkeepTotal = 0;

    for (let i = 0; i < rooms.length; i += 1) {
      const r = rooms[i];
      const def = ROOM_DEFS[r.type];
      dailyUpkeepTotal += def.dailyUpkeep;
      if (r.type === "commercial" || r.type === "residential") {
        const rent = Math.round(def.baseRentOrFee * (r.satisfaction / 100));
        dailyRentTotal += rent;
      } else {
        dailyVariableTotal += r.dailyRevenue;
      }
      r.dailyRevenue = 0;
    }

    for (let i = 0; i < lifts.length; i += 1) {
      const s = lifts[i];
      dailyUpkeepTotal += LIFT_DEFS[s.type].dailyUpkeepPerCar * s.cars.length;
      s.tripsToday = 0;
    }

    const midnightDelta = dailyRentTotal - dailyUpkeepTotal;
    funds += midnightDelta;

    const totalEarned = dailyRentTotal + dailyVariableTotal;
    const netSummary = totalEarned - dailyUpkeepTotal;
    const sign = netSummary >= 0 ? "+" : "-";
    notifications = appendNotification(
      notifications,
      createNotification(
        netSummary >= 0 ? "success" : "warning",
        `Day ${day - 1} Report: Rent $${dailyRentTotal.toLocaleString()}, Retail $${dailyVariableTotal.toLocaleString()}, Upkeep -$${dailyUpkeepTotal.toLocaleString()} (Net ${sign}$${Math.abs(netSummary).toLocaleString()})`,
        `第 ${day - 1} 天結算：租金 $${dailyRentTotal.toLocaleString()}、消費 $${dailyVariableTotal.toLocaleString()}、維護 -$${dailyUpkeepTotal.toLocaleString()}（淨額 ${sign}$${Math.abs(netSummary).toLocaleString()}）`
      )
    );
    emitSound("cash", true);

    angryLeaversToday = 0;
    servedToday = 0;
  }

  const phase = getRushPhase(timeMinutes);

  // =========================================================================
  // 2. CAR TRAFFIC SYSTEM (Basement Car Parks)
  // =========================================================================
  const carparkRooms = rooms.filter((r) => r.type === "carpark");
  const occupiedSlotsByRoom = new Map<string, Set<number>>();
  for (let i = 0; i < cars.length; i += 1) {
    const c = cars[i];
    if (c.parkedRoomId && c.state !== "leaving") {
      let set = occupiedSlotsByRoom.get(c.parkedRoomId);
      if (!set) {
        set = new Set<number>();
        occupiedSlotsByRoom.set(c.parkedRoomId, set);
      }
      set.add(c.slotIndex);
    }
  }

  // Spawn new incoming cars when car parks have open slots
  const carSpawnRate =
    phase === "morning_rush"
      ? 0.42
      : phase === "lunch_rush" || phase === "afternoon"
        ? 0.34
        : phase === "midday" || phase === "evening_rush"
          ? 0.25
          : phase === "nightlife"
            ? 0.16
            : 0.05;

  const arrivingCount = cars.filter((c) => c.state === "arriving").length;
  if (
    carparkRooms.length > 0 &&
    arrivingCount < 3 &&
    people.length < MAX_ACTIVE_PEOPLE - 4 &&
    Math.random() < carSpawnRate * dt
  ) {
    // Find a carpark room with an open slot
    const openCandidates: Array<{ room: RoomInstance; slot: number }> = [];
    for (let i = 0; i < carparkRooms.length; i += 1) {
      const room = carparkRooms[i];
      const used = occupiedSlotsByRoom.get(room.id);
      for (let slot = 0; slot < room.capacity; slot += 1) {
        if (!used || !used.has(slot)) {
          openCandidates.push({ room, slot });
          break;
        }
      }
    }

    if (openCandidates.length > 0) {
      const choice = pickRandom(openCandidates);
      const slotPos = getCarParkingSlotPos(choice.room, choice.slot);
      const style = pickRandom(CAR_STYLES);
      const color = style === "taxi" ? "#facc15" : pickRandom(CAR_COLORS);
      const newCar: CarAgent = {
        id: nextEntityId("car"),
        color,
        style,
        state: "arriving",
        x: STREET_START_X,
        y: 0,
        z: STREET_IN_Z,
        rotationY: -Math.PI / 2,
        parkedRoomId: choice.room.id,
        parkedFloor: choice.room.floor,
        parkedCol: slotPos.col,
        slotIndex: choice.slot,
        ownerPersonId: null,
        progress: 0,
      };
      cars.push(newCar);
    }
  }

  // Advance cars
  const personIdSet = new Set<string>(people.map((p) => p.id));
  const nextCars: CarAgent[] = [];

  for (let i = 0; i < cars.length; i += 1) {
    const car = cars[i];
    const parkedRoom = car.parkedRoomId ? roomMap.get(car.parkedRoomId) : undefined;

    if (car.state === "arriving") {
      if (!parkedRoom) {
        // Carpark demolished while arriving -> leave along street
        car.state = "leaving";
        car.progress = 0.72;
      } else {
        car.progress += dt * 0.24;
        if (car.progress >= 1) {
          car.state = "parking";
          car.progress = 0;
        }
      }
      updateCarPosition(car, roomMap);
      nextCars.push(car);
    } else if (car.state === "parking") {
      if (!parkedRoom) {
        car.state = "leaving";
        car.progress = 0.45;
      } else {
        car.progress += dt * 0.26;
        if (car.progress >= 1) {
          car.state = "parked";
          car.progress = 0;

          // Collect parking fee
          const fee = ROOM_DEFS.carpark.baseRentOrFee;
          funds += fee;
          parkedRoom.dailyRevenue += fee;

          // Spawn driver who heads up into the tower!
          if (people.length < MAX_ACTIVE_PEOPLE) {
            const driverRole = chooseRoleForCarArrival(phase, rooms);
            const destRoom = pickDestinationRoomForRole(driverRole, phase, rooms);
            if (destRoom) {
              const driver = spawnPersonToDestination(
                driverRole,
                car.parkedFloor,
                car.parkedCol,
                destRoom,
                rooms,
                lifts,
                car.id
              );
              if (driver) {
                people.push(driver);
                personIdSet.add(driver.id);
                car.ownerPersonId = driver.id;
              }
            }
          }
        }
      }
      updateCarPosition(car, roomMap);
      nextCars.push(car);
    } else if (car.state === "parked") {
      // Accumulate parked time in progress (seconds / 200) for fallback cleanup
      car.progress += dt / 200;
      const ownerAlive = car.ownerPersonId !== null && personIdSet.has(car.ownerPersonId);

      if (!parkedRoom || (!ownerAlive && car.progress > 0.12) || car.progress > 1.2) {
        car.state = "leaving";
        car.progress = 0;
        car.ownerPersonId = null;
      }
      updateCarPosition(car, roomMap);
      nextCars.push(car);
    } else {
      // state === "leaving"
      car.progress += dt * 0.28;
      if (car.progress < 1) {
        updateCarPosition(car, roomMap);
        nextCars.push(car);
      }
    }
  }
  cars = nextCars;
  const carMap = new Map<string, CarAgent>();
  for (let i = 0; i < cars.length; i += 1) {
    carMap.set(cars[i].id, cars[i]);
  }

  // =========================================================================
  // 3. PEOPLE SPAWNING (Rush Hour Schedule)
  // =========================================================================
  if (people.length < MAX_ACTIVE_PEOPLE) {
    const spawnBudget =
      phase === "morning_rush"
        ? 1.55
        : phase === "lunch_rush"
          ? 1.3
          : phase === "evening_rush"
            ? 1.25
            : phase === "afternoon" || phase === "midday"
              ? 0.9
              : phase === "nightlife"
                ? 0.72
                : 0.14;

    if (Math.random() < spawnBudget * dt) {
      const startCol = getStreetSpawnCol(rooms);

      if (phase === "morning_rush") {
        const roll = Math.random();
        if (roll < 0.65) {
          // Commuter worker arriving to office
          const office = pickDestinationRoomForRole("worker", phase, rooms);
          if (office) {
            const p = spawnPersonToDestination("worker", 0, startCol, office, rooms, lifts, null);
            if (p) people.push(p);
          }
        } else if (roll < 0.85) {
          // Resident departing condo for work!
          const condos = rooms.filter((r) => r.type === "residential");
          if (condos.length > 0) {
            const condo = pickRandom(condos);
            const fromCol = getRoomCenterCol(condo);
            const exitCol = getStreetExitCol(fromCol);
            const route = computeRoute(condo.floor, fromCol, 0, exitCol, rooms, lifts);
            if (route) {
              const app = makePersonAppearance("resident");
              people.push({
                id: nextEntityId("p"),
                role: "resident",
                floor: condo.floor,
                col: fromCol,
                targetFloor: 0,
                targetCol: exitCol,
                homeRoomId: condo.id,
                destinationRoomId: null,
                carId: null,
                state: "walking",
                stress: 0,
                waitSeconds: 0,
                staySeconds: 0,
                shirtColor: app.shirtColor,
                pantsColor: app.pantsColor,
                skinColor: app.skinColor,
                ridingCarId: null,
                waitingShaftId: null,
                route,
              });
            }
          }
        } else {
          // Morning coffee / shopper
          const shop = pickDestinationRoomForRole("shopper", phase, rooms);
          if (shop) {
            const p = spawnPersonToDestination("shopper", 0, startCol, shop, rooms, lifts, null);
            if (p) people.push(p);
          }
        }
      } else if (phase === "lunch_rush") {
        // Extra shoppers & diners arriving from street
        const role: PersonRole = Math.random() < 0.15 ? "vip" : "shopper";
        const dest = pickDestinationRoomForRole(role, phase, rooms);
        if (dest) {
          const p = spawnPersonToDestination(role, 0, startCol, dest, rooms, lifts, null);
          if (p) people.push(p);
        }
      } else if (phase === "evening_rush") {
        const roll = Math.random();
        if (roll < 0.62) {
          // Residents returning home to condos
          const condo = pickDestinationRoomForRole("resident", phase, rooms);
          if (condo) {
            const p = spawnPersonToDestination("resident", 0, startCol, condo, rooms, lifts, null);
            if (p) people.push(p);
          }
        } else {
          // Evening shoppers/diners
          const role: PersonRole = Math.random() < 0.18 ? "vip" : "shopper";
          const dest = pickDestinationRoomForRole(role, phase, rooms);
          if (dest) {
            const p = spawnPersonToDestination(role, 0, startCol, dest, rooms, lifts, null);
            if (p) people.push(p);
          }
        }
      } else if (phase === "nightlife") {
        const roll = Math.random();
        if (roll < 0.35) {
          const condo = pickDestinationRoomForRole("resident", phase, rooms);
          if (condo) {
            const p = spawnPersonToDestination("resident", 0, startCol, condo, rooms, lifts, null);
            if (p) people.push(p);
          }
        } else {
          const role: PersonRole = Math.random() < 0.2 ? "vip" : "shopper";
          const dest = pickDestinationRoomForRole(role, phase, rooms);
          if (dest) {
            const p = spawnPersonToDestination(role, 0, startCol, dest, rooms, lifts, null);
            if (p) people.push(p);
          }
        }
      } else if (phase === "late_night") {
        const condo = pickDestinationRoomForRole("resident", phase, rooms);
        if (condo) {
          const p = spawnPersonToDestination("resident", 0, startCol, condo, rooms, lifts, null);
          if (p) people.push(p);
        }
      } else {
        // midday / afternoon
        const roll = Math.random();
        if (roll < 0.22) {
          const office = pickDestinationRoomForRole("worker", phase, rooms);
          if (office) {
            const p = spawnPersonToDestination("worker", 0, startCol, office, rooms, lifts, null);
            if (p) people.push(p);
          }
        } else {
          const role: PersonRole = Math.random() < 0.16 ? "vip" : "shopper";
          const dest = pickDestinationRoomForRole(role, phase, rooms);
          if (dest) {
            const p = spawnPersonToDestination(role, 0, startCol, dest, rooms, lifts, null);
            if (p) people.push(p);
          }
        }
      }
    }
  }

  // =========================================================================
  // 4. SMART LIFT DISPATCH ENGINE (SCAN/LOOK + Policy Staging)
  // =========================================================================
  const personMap = new Map<string, PersonAgent>();
  for (let i = 0; i < people.length; i += 1) {
    personMap.set(people[i].id, people[i]);
  }

  const pickNextTargetFloor = (
    shaft: LiftShaft,
    car: LiftCar,
    carIdx: number,
    claimedHallFloors: Set<number>
  ): number | null => {
    const currFloor = Math.round(car.currentFloor);

    // 1. Collect destinations of passengers currently aboard
    const riderTargets = new Set<number>();
    for (let i = 0; i < car.passengerIds.length; i += 1) {
      const rider = personMap.get(car.passengerIds[i]);
      const step = rider?.route[0];
      if (rider && step && step.kind === "lift" && step.shaftId === shaft.id) {
        riderTargets.add(step.toFloor);
      }
    }

    // 2. Collect hall call floors on this shaft
    const hallCalls = new Map<number, { count: number; maxWait: number; dirs: Set<number> }>();
    for (let i = 0; i < people.length; i += 1) {
      const p = people[i];
      if (p.state !== "waiting_lift" || p.waitingShaftId !== shaft.id) continue;
      const step = p.route[0];
      if (!step || step.kind !== "lift") continue;
      const f = step.fromFloor;
      let entry = hallCalls.get(f);
      if (!entry) {
        entry = { count: 0, maxWait: 0, dirs: new Set<number>() };
        hallCalls.set(f, entry);
      }
      entry.count += 1;
      if (p.waitSeconds > entry.maxWait) entry.maxWait = p.waitSeconds;
      entry.dirs.add(Math.sign(step.toFloor - step.fromFloor));
    }

    // If passengers aboard -> SCAN/LOOK in current direction first
    if (riderTargets.size > 0) {
      const hasSpace = car.passengerIds.length < car.capacity;
      const candidateSet = new Set<number>(riderTargets);

      // Also pick up same-direction hall calls along the way if car has space
      if (hasSpace && car.direction !== 0) {
        hallCalls.forEach((info, floor) => {
          if (
            !claimedHallFloors.has(floor) &&
            info.dirs.has(car.direction) &&
            Math.sign(floor - currFloor) === car.direction
          ) {
            candidateSet.add(floor);
          }
        });
      }

      const candidates = Array.from(candidateSet).filter((f) => f !== currFloor);
      if (candidates.length === 0) return currFloor;

      if (car.direction !== 0) {
        const ahead = candidates.filter((f) => Math.sign(f - currFloor) === car.direction);
        if (ahead.length > 0) {
          ahead.sort((a, b) => Math.abs(a - currFloor) - Math.abs(b - currFloor));
          return ahead[0];
        }
      }
      candidates.sort((a, b) => Math.abs(a - currFloor) - Math.abs(b - currFloor));
      return candidates[0];
    }

    // No passengers aboard -> pick best hall call weighted by shaft policy
    if (hallCalls.size > 0) {
      let bestFloor: number | null = null;
      let bestScore = -Infinity;

      hallCalls.forEach((info, floor) => {
        // Avoid sending two cars to the exact same light hall call
        if (claimedHallFloors.has(floor) && info.count <= car.capacity) return;

        const dist = Math.abs(floor - currFloor);
        let score = info.count * 4.5 + info.maxWait * 1.4 - dist * 1.3;

        if (shaft.policy === "up_peak" && floor <= 0) {
          score += 18;
        } else if (shaft.policy === "down_peak" && floor >= Math.max(2, shaft.maxFloor - 3)) {
          score += 18;
        } else if (shaft.policy === "express_mall" && floor >= -2 && floor <= 2) {
          score += 20;
        }

        if (score > bestScore) {
          bestScore = score;
          bestFloor = floor;
        }
      });

      // If all hall calls were claimed by other cars, still help out the most crowded one
      if (bestFloor === null) {
        let fallbackFloor: number | null = null;
        let maxCount = 0;
        hallCalls.forEach((info, floor) => {
          if (info.count > maxCount) {
            maxCount = info.count;
            fallbackFloor = floor;
          }
        });
        bestFloor = fallbackFloor;
      }

      if (bestFloor !== null) {
        claimedHallFloors.add(bestFloor);
        return bestFloor;
      }
    }

    // Completely idle -> policy staging
    const stageFloor = getPolicyStageFloor(shaft, carIdx);
    if (Math.abs(stageFloor - car.currentFloor) >= 0.75) {
      return stageFloor;
    }
    return null;
  };

  const handleCarDoorTransfer = (shaft: LiftShaft, car: LiftCar): boolean => {
    const floor = Math.round(car.currentFloor);
    let transferred = false;

    // 1. Disembark passengers arriving at their targetFloor
    const remainingRiders: string[] = [];
    for (let i = 0; i < car.passengerIds.length; i += 1) {
      const pid = car.passengerIds[i];
      const rider = personMap.get(pid);
      if (!rider || rider.state !== "riding_lift" || rider.ridingCarId !== car.id) {
        continue;
      }
      const step = rider.route[0];
      if (!step || step.kind !== "lift" || step.toFloor === floor) {
        rider.ridingCarId = null;
        rider.floor = floor;
        rider.col = shaft.col;
        if (step && step.kind === "lift") {
          rider.route.shift();
        }
        rider.state = "walking";
        transferred = true;
      } else {
        remainingRiders.push(pid);
      }
    }
    car.passengerIds = remainingRiders;

    // 2. Determine car direction for boarding
    if (car.passengerIds.length === 0) {
      car.direction = 0;
    } else {
      const firstRider = personMap.get(car.passengerIds[0]);
      const firstStep = firstRider?.route[0];
      if (firstStep && firstStep.kind === "lift") {
        car.direction = (Math.sign(firstStep.toFloor - floor) as -1 | 0 | 1) || car.direction;
      }
    }

    // 3. Board waiting passengers at this floor
    if (car.passengerIds.length < car.capacity) {
      const waiters: PersonAgent[] = [];
      for (let i = 0; i < people.length; i += 1) {
        const p = people[i];
        if (
          p.state === "waiting_lift" &&
          p.waitingShaftId === shaft.id &&
          Math.round(p.floor) === floor
        ) {
          waiters.push(p);
        }
      }
      // Longest-waiting board first (FIFO fairness)
      waiters.sort((a, b) => b.waitSeconds - a.waitSeconds);

      for (let i = 0; i < waiters.length && car.passengerIds.length < car.capacity; i += 1) {
        const p = waiters[i];
        const step = p.route[0];
        if (!step || step.kind !== "lift") continue;
        const desiredDir = Math.sign(step.toFloor - floor) as -1 | 0 | 1;

        const atExtreme =
          (car.direction === 1 && floor >= shaft.maxFloor) ||
          (car.direction === -1 && floor <= shaft.minFloor);
        const dirMatches =
          car.direction === 0 ||
          car.passengerIds.length === 0 ||
          desiredDir === car.direction ||
          atExtreme;

        if (!dirMatches) continue;

        p.state = "riding_lift";
        p.ridingCarId = car.id;
        p.waitingShaftId = null;
        p.floor = car.currentFloor;
        p.col = shaft.col;
        car.passengerIds.push(p.id);
        transferred = true;

        // Update rolling shaft wait average
        shaft.totalWaitSamples += 1;
        shaft.totalWaitTimeSec += p.waitSeconds;
        shaft.avgWaitSec =
          shaft.totalWaitSamples <= 15
            ? shaft.totalWaitTimeSec / shaft.totalWaitSamples
            : shaft.avgWaitSec * 0.88 + p.waitSeconds * 0.12;
        p.waitSeconds = 0;

        if (car.direction === 0 && desiredDir !== 0) {
          car.direction = desiredDir;
        }
      }
    }

    return transferred;
  };

  for (let sIdx = 0; sIdx < lifts.length; sIdx += 1) {
    const shaft = lifts[sIdx];
    const claimedHallFloors = new Set<number>();

    // Record floors already being approached by moving cars in this shaft
    for (let cIdx = 0; cIdx < shaft.cars.length; cIdx += 1) {
      const c = shaft.cars[cIdx];
      if (c.state === "moving" && c.targetFloor !== null) {
        claimedHallFloors.add(c.targetFloor);
      }
    }

    for (let cIdx = 0; cIdx < shaft.cars.length; cIdx += 1) {
      const car = shaft.cars[cIdx];

      // Clean stale passenger references
      car.passengerIds = car.passengerIds.filter((pid) => {
        const p = personMap.get(pid);
        return p !== undefined && p.state === "riding_lift" && p.ridingCarId === car.id;
      });

      if (car.state === "doors_open") {
        handleCarDoorTransfer(shaft, car);
        car.doorTimer -= dt;
        if (car.doorTimer <= 0) {
          car.doorTimer = 0;
          const nextFloor = pickNextTargetFloor(shaft, car, cIdx, claimedHallFloors);
          if (nextFloor !== null && nextFloor !== Math.round(car.currentFloor)) {
            car.targetFloor = nextFloor;
            car.direction = nextFloor > car.currentFloor ? 1 : -1;
            car.state = "moving";
          } else {
            car.targetFloor = null;
            car.direction = 0;
            car.state = "idle";
          }
        }
      } else if (car.state === "moving") {
        if (car.targetFloor === null) {
          car.targetFloor = pickNextTargetFloor(shaft, car, cIdx, claimedHallFloors);
        }
        if (car.targetFloor === null) {
          car.state = "idle";
          car.direction = 0;
          continue;
        }

        // Dynamic SCAN: check if a closer passenger stop appeared in travel direction
        if (car.passengerIds.length > 0 && car.direction !== 0) {
          for (let i = 0; i < car.passengerIds.length; i += 1) {
            const rider = personMap.get(car.passengerIds[i]);
            const step = rider?.route[0];
            if (!step || step.kind !== "lift") continue;
            const rf = step.toFloor;
            if (
              car.direction === 1 &&
              rf > car.currentFloor &&
              rf < car.targetFloor
            ) {
              car.targetFloor = rf;
            } else if (
              car.direction === -1 &&
              rf < car.currentFloor &&
              rf > car.targetFloor
            ) {
              car.targetFloor = rf;
            }
          }
        }

        const delta = car.targetFloor - car.currentFloor;
        const maxStep = shaft.speedFloorsPerSec * dt;

        if (Math.abs(delta) <= maxStep) {
          car.currentFloor = car.targetFloor;
          shaft.tripsToday += 1;

          // Sync riders
          for (let i = 0; i < car.passengerIds.length; i += 1) {
            const rider = personMap.get(car.passengerIds[i]);
            if (rider) {
              rider.floor = car.currentFloor;
              rider.col = shaft.col;
            }
          }

          const didTransfer = handleCarDoorTransfer(shaft, car);
          const someoneWaitingHere = people.some(
            (p) =>
              p.state === "waiting_lift" &&
              p.waitingShaftId === shaft.id &&
              Math.round(p.floor) === Math.round(car.currentFloor)
          );

          if (didTransfer || someoneWaitingHere) {
            car.state = "doors_open";
            car.doorTimer = LIFT_DOOR_OPEN_SEC;
            emitSound("lift_ding");
          } else {
            car.state = "idle";
            car.targetFloor = null;
            car.direction = 0;
          }
        } else {
          car.direction = delta > 0 ? 1 : -1;
          car.currentFloor += Math.sign(delta) * maxStep;
          for (let i = 0; i < car.passengerIds.length; i += 1) {
            const rider = personMap.get(car.passengerIds[i]);
            if (rider) {
              rider.floor = car.currentFloor;
              rider.col = shaft.col;
            }
          }
        }
      } else {
        // state === "idle"
        const currFloor = Math.round(car.currentFloor);
        const hasLocalWaiter = people.some(
          (p) =>
            p.state === "waiting_lift" &&
            p.waitingShaftId === shaft.id &&
            Math.round(p.floor) === currFloor
        );

        if (hasLocalWaiter || car.passengerIds.length > 0) {
          car.state = "doors_open";
          car.doorTimer = LIFT_DOOR_OPEN_SEC;
          handleCarDoorTransfer(shaft, car);
          emitSound("lift_ding");
        } else {
          const nextFloor = pickNextTargetFloor(shaft, car, cIdx, claimedHallFloors);
          if (nextFloor !== null && Math.abs(nextFloor - car.currentFloor) >= 0.5) {
            car.targetFloor = nextFloor;
            car.direction = nextFloor > car.currentFloor ? 1 : -1;
            car.state = "moving";
          }
        }
      }
    }
  }

  // =========================================================================
  // 5. PEOPLE MOVEMENT, WAITING, STRESS & ROOM VISITS
  // =========================================================================
  const survivingPeople: PersonAgent[] = [];

  for (let i = 0; i < people.length; i += 1) {
    const p = people[i];

    if (p.state === "riding_lift") {
      // Check shaft/car still exists
      const stillInCar = lifts.some((s) =>
        s.cars.some((c) => c.id === p.ridingCarId && c.passengerIds.includes(p.id))
      );
      if (!stillInCar) {
        p.ridingCarId = null;
        p.floor = Math.round(p.floor);
        const exitCol = getStreetExitCol(p.col);
        const escapeRoute = computeRoute(p.floor, p.col, 0, exitCol, rooms, lifts);
        if (escapeRoute) {
          p.destinationRoomId = null;
          p.route = escapeRoute;
          p.state = "walking";
          survivingPeople.push(p);
        }
      } else {
        survivingPeople.push(p);
      }
      continue;
    }

    if (p.state === "waiting_lift") {
      const step = p.route[0];
      const shaft = step?.shaftId ? shaftMap.get(step.shaftId) : undefined;
      if (
        !step ||
        step.kind !== "lift" ||
        !shaft ||
        shaft.cars.length === 0 ||
        !doesLiftServeFloor(shaft, step.fromFloor) ||
        !doesLiftServeFloor(shaft, step.toFloor)
      ) {
        // Shaft modified/demolished -> re-route
        p.waitingShaftId = null;
        const newRoute = computeRoute(
          Math.round(p.floor),
          p.col,
          p.targetFloor,
          p.targetCol,
          rooms,
          lifts
        );
        if (newRoute) {
          p.route = newRoute;
          p.state = "walking";
          survivingPeople.push(p);
        }
        continue;
      }

      p.waitSeconds += dt;
      if (p.waitSeconds > 10) {
        p.stress = Math.min(100, p.stress + 3.5 * dt);
      }

      if (p.stress >= 100) {
        // Angry leaver!
        angryLeaversToday += 1;
        emitSound("angry");

        const dest = p.destinationRoomId ? roomMap.get(p.destinationRoomId) : undefined;
        if (dest) {
          dest.satisfaction = Math.max(10, dest.satisfaction - 8);
        } else {
          const groundLobby = rooms.find((r) => r.floor === 0 && r.type === "lobby");
          if (groundLobby) {
            groundLobby.satisfaction = Math.max(10, groundLobby.satisfaction - 5);
          }
        }

        // Release parked car if any
        if (p.carId) {
          const car = carMap.get(p.carId);
          if (car) {
            car.ownerPersonId = null;
            if (car.state === "parked") {
              car.state = "leaving";
              car.progress = 0;
            }
          }
        }

        // If on Ground floor, stomp out visually; otherwise depart immediately so they don't block lifts
        if (Math.round(p.floor) === 0) {
          const exitCol = getStreetExitCol(p.col);
          p.waitingShaftId = null;
          p.destinationRoomId = null;
          p.targetFloor = 0;
          p.targetCol = exitCol;
          p.route = [{ kind: "walk", fromFloor: 0, toFloor: 0, col: exitCol }];
          p.state = "leaving";
          survivingPeople.push(p);
        }
        continue;
      }

      survivingPeople.push(p);
      continue;
    }

    if (p.state === "using_stairs") {
      const step = p.route[0];
      if (!step || step.kind !== "stairs") {
        p.floor = Math.round(p.floor);
        p.state = "walking";
        survivingPeople.push(p);
        continue;
      }

      const delta = step.toFloor - p.floor;
      const move = STAIRS_SPEED_FLOORS_PER_SEC * dt;
      if (Math.abs(delta) <= move) {
        p.floor = step.toFloor;
        p.col = step.col;
        p.route.shift();
        p.state = "walking";
      } else {
        p.floor += Math.sign(delta) * move;
      }
      survivingPeople.push(p);
      continue;
    }

    if (p.state === "inside_room") {
      const currentRoom = p.destinationRoomId ? roomMap.get(p.destinationRoomId) : undefined;
      if (!currentRoom) {
        // Room was demolished while inside -> head to street exit
        const exitCol = getStreetExitCol(p.col);
        const exitRoute = computeRoute(Math.round(p.floor), p.col, 0, exitCol, rooms, lifts);
        if (exitRoute) {
          p.destinationRoomId = null;
          p.targetFloor = 0;
          p.targetCol = exitCol;
          p.route = exitRoute;
          p.state = "walking";
          survivingPeople.push(p);
        }
        continue;
      }

      // Accelerate worker departure during evening rush
      const stayDecay =
        phase === "evening_rush" && p.role === "worker" && currentRoom.type === "commercial"
          ? dt * 3.8
          : phase === "late_night" && (currentRoom.type === "mall" || currentRoom.type === "foodcourt")
            ? dt * 3.0
            : dt;
      p.staySeconds -= stayDecay;

      // Lunch rush: workers in offices spontaneously head down to foodcourt/mall
      if (
        phase === "lunch_rush" &&
        p.role === "worker" &&
        currentRoom.type === "commercial" &&
        p.staySeconds > 6 &&
        Math.random() < 0.06 * dt
      ) {
        const lunchSpots = rooms.filter(
          (r) => (r.type === "foodcourt" || r.type === "mall") && r.occupants < r.capacity
        );
        if (lunchSpots.length > 0) {
          const spot = pickRandom(lunchSpots);
          const targetCol = getRoomCenterCol(spot);
          const lunchRoute = computeRoute(
            currentRoom.floor,
            p.col,
            spot.floor,
            targetCol,
            rooms,
            lifts
          );
          if (lunchRoute) {
            p.homeRoomId = currentRoom.id;
            p.destinationRoomId = spot.id;
            p.targetFloor = spot.floor;
            p.targetCol = targetCol;
            p.route = lunchRoute;
            p.state = "walking";
            survivingPeople.push(p);
            continue;
          }
        }
      }

      if (p.staySeconds <= 0) {
        // Plan next trip!
        let nextDestRoom: RoomInstance | null = null;

        // 1. Worker returning to office after lunch
        if (
          p.role === "worker" &&
          p.homeRoomId &&
          p.homeRoomId !== currentRoom.id &&
          phase !== "evening_rush" &&
          phase !== "nightlife" &&
          phase !== "late_night"
        ) {
          const office = roomMap.get(p.homeRoomId);
          if (office) nextDestRoom = office;
        }

        // 2. Resident visiting foodcourt/mall in nightlife, or returning home from retail
        if (!nextDestRoom && p.role === "resident") {
          if (p.homeRoomId && p.homeRoomId !== currentRoom.id) {
            const condo = roomMap.get(p.homeRoomId);
            if (condo) nextDestRoom = condo;
          } else if (phase === "nightlife" && Math.random() < 0.55) {
            const hangouts = rooms.filter(
              (r) => (r.type === "foodcourt" || r.type === "mall") && r.occupants < r.capacity
            );
            if (hangouts.length > 0) {
              p.homeRoomId = currentRoom.id;
              nextDestRoom = pickRandom(hangouts);
            }
          }
        }

        // 3. Return to parked car if driver
        if (!nextDestRoom && p.carId) {
          const car = carMap.get(p.carId);
          if (car && car.state === "parked" && car.parkedRoomId) {
            const garage = roomMap.get(car.parkedRoomId);
            if (garage) {
              const routeToCar = computeRoute(
                currentRoom.floor,
                p.col,
                car.parkedFloor,
                car.parkedCol,
                rooms,
                lifts
              );
              if (routeToCar) {
                p.destinationRoomId = garage.id;
                p.targetFloor = car.parkedFloor;
                p.targetCol = car.parkedCol;
                p.route = routeToCar;
                p.state = "walking";
                survivingPeople.push(p);
                continue;
              }
            }
          }
        }

        if (nextDestRoom) {
          const targetCol = getRoomCenterCol(nextDestRoom);
          const nextRoute = computeRoute(
            currentRoom.floor,
            p.col,
            nextDestRoom.floor,
            targetCol,
            rooms,
            lifts
          );
          if (nextRoute) {
            p.destinationRoomId = nextDestRoom.id;
            p.targetFloor = nextDestRoom.floor;
            p.targetCol = targetCol;
            p.route = nextRoute;
            p.state = "walking";
            survivingPeople.push(p);
            continue;
          }
        }

        // 4. Default: head to Ground floor street exit
        const exitCol = getStreetExitCol(p.col);
        const exitRoute = computeRoute(currentRoom.floor, p.col, 0, exitCol, rooms, lifts);
        if (exitRoute) {
          p.destinationRoomId = null;
          p.targetFloor = 0;
          p.targetCol = exitCol;
          p.route = exitRoute;
          p.state =
            exitRoute.length === 1 && exitRoute[0].kind === "walk" && Math.round(p.floor) === 0
              ? "leaving"
              : "walking";
          survivingPeople.push(p);
        }
        // If completely stranded with no exit route, despawn cleanly
        continue;
      }

      survivingPeople.push(p);
      continue;
    }

    // state === "walking" || state === "leaving"
    const step = p.route[0];
    if (!step) {
      // Arrived at destination!
      if (p.destinationRoomId) {
        const dest = roomMap.get(p.destinationRoomId);
        if (!dest) {
          // Demolished mid-walk -> exit
          const exitCol = getStreetExitCol(p.col);
          const exitRoute = computeRoute(Math.round(p.floor), p.col, 0, exitCol, rooms, lifts);
          if (exitRoute) {
            p.destinationRoomId = null;
            p.route = exitRoute;
            p.state = "leaving";
            survivingPeople.push(p);
          }
          continue;
        }

        // Arrived back at carpark to drive home
        if (dest.type === "carpark" && p.carId) {
          const car = carMap.get(p.carId);
          if (car && car.state === "parked") {
            car.state = "leaving";
            car.progress = 0;
            car.ownerPersonId = null;
          }
          servedToday += 1;
          continue;
        }

        // Enter room & apply satisfaction + retail revenue
        p.state = "inside_room";
        p.floor = dest.floor;
        p.staySeconds = getStayDurationSeconds(p.role, dest.type, phase);

        if (p.stress < 25) {
          dest.satisfaction = Math.min(100, dest.satisfaction + 1.4);
        } else if (p.stress > 55) {
          dest.satisfaction = Math.max(15, dest.satisfaction - 2.4);
        }
        p.stress = Math.max(0, p.stress - 30);

        if (dest.type === "mall" || dest.type === "foodcourt") {
          const mult = p.role === "vip" ? 1.25 : 0.65;
          const fee = Math.round(ROOM_DEFS[dest.type].baseRentOrFee * mult);
          funds += fee;
          dest.dailyRevenue += fee;
          servedToday += 1;
        }

        survivingPeople.push(p);
      } else {
        // Exited tower onto the street!
        if (p.stress < 100) {
          servedToday += 1;
        }
      }
      continue;
    }

    if (step.kind === "walk") {
      p.floor = step.fromFloor;
      const delta = step.col - p.col;
      const move = WALK_SPEED_COLS_PER_SEC * dt;
      if (Math.abs(delta) <= move) {
        p.col = step.col;
        p.route.shift();
        const nextStep = p.route[0];
        if (nextStep) {
          if (nextStep.kind === "stairs") {
            p.state = "using_stairs";
          } else if (nextStep.kind === "lift" && nextStep.shaftId) {
            p.state = "waiting_lift";
            p.waitingShaftId = nextStep.shaftId;
            p.waitSeconds = 0;
          }
        }
      } else {
        p.col += Math.sign(delta) * move;
      }

      if (
        p.destinationRoomId === null &&
        p.route.length === 1 &&
        p.route[0].kind === "walk" &&
        p.route[0].fromFloor === 0
      ) {
        p.state = "leaving";
      }
      survivingPeople.push(p);
    } else if (step.kind === "stairs") {
      if (Math.abs(p.col - step.col) > 0.08) {
        const delta = step.col - p.col;
        const move = WALK_SPEED_COLS_PER_SEC * dt;
        p.col = Math.abs(delta) <= move ? step.col : p.col + Math.sign(delta) * move;
      } else {
        p.col = step.col;
        p.state = "using_stairs";
      }
      survivingPeople.push(p);
    } else {
      // step.kind === "lift"
      if (Math.abs(p.col - step.col) > 0.08) {
        const delta = step.col - p.col;
        const move = WALK_SPEED_COLS_PER_SEC * dt;
        p.col = Math.abs(delta) <= move ? step.col : p.col + Math.sign(delta) * move;
      } else if (step.shaftId) {
        p.col = step.col;
        p.state = "waiting_lift";
        p.waitingShaftId = step.shaftId;
        p.waitSeconds = 0;
      } else {
        p.route.shift();
      }
      survivingPeople.push(p);
    }
  }
  people = survivingPeople;

  // =========================================================================
  // 6. UPDATE ROOM OCCUPANTS & AMBIENT SATISFACTION
  // =========================================================================
  const occupantsByRoom = new Map<string, number>();
  for (let i = 0; i < people.length; i += 1) {
    const p = people[i];
    if (p.state === "inside_room" && p.destinationRoomId) {
      occupantsByRoom.set(
        p.destinationRoomId,
        (occupantsByRoom.get(p.destinationRoomId) ?? 0) + 1
      );
    }
  }
  const parkedByRoom = new Map<string, number>();
  for (let i = 0; i < cars.length; i += 1) {
    const c = cars[i];
    if (c.state === "parked" && c.parkedRoomId) {
      parkedByRoom.set(c.parkedRoomId, (parkedByRoom.get(c.parkedRoomId) ?? 0) + 1);
    }
  }

  const reachableFloors = computeFloorReachability(rooms, lifts);
  const hasFoodCourt = rooms.some((r) => r.type === "foodcourt");
  const hasMall = rooms.some((r) => r.type === "mall");
  const hasCarPark = rooms.some((r) => r.type === "carpark");

  for (let i = 0; i < rooms.length; i += 1) {
    const r = rooms[i];
    r.occupants =
      r.type === "carpark"
        ? (parkedByRoom.get(r.id) ?? 0)
        : (occupantsByRoom.get(r.id) ?? 0);

    if (r.type !== "stairs") {
      if (!reachableFloors.has(r.floor)) {
        r.satisfaction = Math.max(15, r.satisfaction - 0.35 * dt);
      } else {
        let drift = 0.03;
        if (r.type === "commercial" && hasFoodCourt) drift += 0.06;
        if (r.type === "residential" && (hasMall || hasFoodCourt)) drift += 0.05;
        if ((r.type === "mall" || r.type === "foodcourt") && hasCarPark) drift += 0.04;
        // Gently mean-revert toward a healthy baseline ~86 when tower is well-equipped
        if (r.satisfaction < 86) {
          r.satisfaction = Math.min(86, r.satisfaction + drift * dt);
        }
      }
    }
  }

  // =========================================================================
  // 7. COMPUTE LIVE METRICS & CHECK STAR PROGRESSION
  // =========================================================================
  const metrics = computeMetrics(rooms, lifts, people, cars, {
    angryLeaversToday,
    servedToday,
  });

  const nextStarReq = STAR_REQUIREMENTS.find((req) => req.star === stars + 1);
  if (nextStarReq) {
    const hasCommercial = rooms.some((r) => r.type === "commercial");
    const hasResidential = rooms.some((r) => r.type === "residential");

    const meetsPopulation = metrics.population >= nextStarReq.minPopulation;
    const meetsSatisfaction = metrics.avgSatisfaction >= nextStarReq.minSatisfaction;
    const meetsWait = metrics.avgLiftWaitSec <= nextStarReq.maxAvgWait;
    const meetsDiversity =
      (!nextStarReq.requireCarPark || hasCarPark) &&
      (!nextStarReq.requireMall || hasMall) &&
      (!nextStarReq.requireCommercial || hasCommercial) &&
      (!nextStarReq.requireResidential || hasResidential);

    if (meetsPopulation && meetsSatisfaction && meetsWait && meetsDiversity) {
      stars = nextStarReq.star;
      funds += nextStarReq.bonusCash;
      emitSound("star_up", true);
      notifications = appendNotification(
        notifications,
        createNotification(
          "star",
          `Tower Upgraded to ${stars}★! Max floor unlocked to ${nextStarReq.maxFloor}F + $${nextStarReq.bonusCash.toLocaleString()} bonus!`,
          `大樓榮升 ${stars}★！解鎖最高樓層至 ${nextStarReq.maxFloor}F，獲得獎金 $${nextStarReq.bonusCash.toLocaleString()}！`
        )
      );
    }
  }

  return {
    timeMinutes,
    day,
    funds,
    stars,
    rooms,
    lifts,
    people,
    cars,
    metrics,
    notifications,
    lastSoundEvent,
  };
}
