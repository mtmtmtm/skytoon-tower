import {
  colToWorldX,
  rowToWorldZ,
  floorToWorldY,
  getRushPhase,
  GRID_COLS,
  LIFT_DEFS,
  ROOM_DEFS,
  STAR_REQUIREMENTS,
  TILE_WIDTH,
  TOWER_DEPTH,
} from "./constants";
import {
  computeRoute,
  getLiftDoorCell,
  getQueuePositions,
  doesLiftServeFloor,
  getLiftServedFloors,
} from "./pathfinding";
import type {
  CarAgent,
  GameMetrics,
  GameNotification,
  GameStoreState,
  LiftShaft,
  PersonAgent,
  PersonRole,
  RoomInstance,
  SoundEvent,
} from "./types";

export type SimulationInputState = Pick<
  GameStoreState,
  | "timeMinutes"
  | "day"
  | "speed"
  | "funds"
  | "stars"
  | "sandboxMode"
  | "rooms"
  | "lifts"
  | "people"
  | "cars"
  | "metrics"
  | "notifications"
  | "lastSoundEvent"
>;
export type SimulationStepResult = Omit<
  SimulationInputState,
  "speed" | "sandboxMode"
>;
export const STREET_IN_Z = TOWER_DEPTH / 2 + 4.2,
  STREET_OUT_Z = TOWER_DEPTH / 2 + 5.4,
  RAMP_X = (-GRID_COLS / 2) * TILE_WIDTH - 2.5,
  STREET_START_X = (GRID_COLS / 2) * TILE_WIDTH + 6,
  STREET_END_X = STREET_START_X + 1.5;
let sequence = 1000;
// Saved towers can outlive this page session; a counter alone can reuse their IDs.
const entitySession = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export function nextEntityId(prefix: string): string {
  return `${prefix}-${entitySession}-${++sequence}`;
}
export function createSoundEvent(type: SoundEvent["type"]): SoundEvent {
  return { id: ++sequence, type };
}
export function createNotification(
  kind: GameNotification["kind"],
  messageEn: string,
  messageZh: string,
): GameNotification {
  return {
    id: nextEntityId("notice"),
    kind,
    messageEn,
    messageZh,
    timestamp: Date.now(),
  };
}
export function getRoomCenterCol(room: RoomInstance): number {
  return room.col + (room.width - 1) / 2;
}
export function getRoomCenterRow(room: RoomInstance): number {
  return room.row + (room.depth - 1) / 2;
}
export function makePersonAppearance(role: PersonRole) {
  return {
    shirtColor:
      role === "worker"
        ? "#38bdf8"
        : role === "resident"
          ? "#4ade80"
          : "#f472b6",
    pantsColor: "#334155",
    skinColor: ["#fde6c4", "#e0ac69", "#c68642"][Math.floor(Math.random() * 3)],
  };
}
export function getCarParkingSlotPos(room: RoomInstance, slotIndex: number) {
  const col = room.col + (slotIndex % 2),
    row = room.row + Math.floor(slotIndex / 2);
  return {
    x: colToWorldX(col),
    y: floorToWorldY(room.floor),
    z: rowToWorldZ(row),
    rotationY: Math.PI / 2,
    col,
    row,
  };
}
export function makePerson(
  role: PersonRole,
  start: { floor: number; col: number; row: number },
  room: RoomInstance,
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  carId: string | null = null,
): PersonAgent | null {
  const targetCol = getRoomCenterCol(room),
    targetRow = getRoomCenterRow(room);
  const route = computeRoute(
    start.floor,
    start.col,
    start.row,
    room.floor,
    targetCol,
    targetRow,
    rooms,
    lifts,
  );
  if (!route) return null;
  return {
    id: nextEntityId("person"),
    role,
    floor: start.floor,
    col: start.col,
    row: start.row,
    targetFloor: room.floor,
    targetCol,
    targetRow,
    homeRoomId: role === "worker" || role === "resident" ? room.id : null,
    destinationRoomId: room.id,
    carId,
    state: "walking",
    stress: 0,
    waitSeconds: 0,
    staySeconds: 0,
    ...makePersonAppearance(role),
    ridingCarId: null,
    waitingShaftId: null,
    queueIndex: -1,
    queueTimestamp: 0,
    rejectedByFullTimer: 0,
    route,
  };
}
export function computeMetrics(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  people: PersonAgent[],
  cars: CarAgent[],
  prev?: Pick<GameMetrics, "angryLeaversToday" | "servedToday">,
): GameMetrics {
  const floorStats: GameMetrics["floorStats"] = {};
  for (const f of new Set([
    0,
    ...rooms.map((r) => r.floor),
    ...people.map((p) => Math.round(p.floor)),
  ])) {
    const here = people.filter((p) => Math.round(p.floor) === f),
      waiters = here.filter((p) => p.state === "waiting_lift");
    const queues = new Map<string, number>();
    for (const p of waiters)
      queues.set(
        p.waitingShaftId ?? "",
        (queues.get(p.waitingShaftId ?? "") ?? 0) + 1,
      );
    const maxQueueLength = Math.max(0, ...queues.values()),
      avgWaitSec =
        waiters.reduce((s, p) => s + p.waitSeconds, 0) /
        Math.max(1, waiters.length);
    floorStats[f] = {
      floor: f,
      waitingCount: waiters.length,
      maxQueueLength,
      peopleCount: here.length,
      avgWaitSec,
      congestion: Math.min(1, waiters.length / 12 + avgWaitSec / 80),
    };
  }
  const workers = people.filter((p) => p.role === "worker").length,
    residents = people.filter((p) => p.role === "resident").length,
    shoppers = people.length - workers - residents;
  const tenants = rooms.filter((r) => !ROOM_DEFS[r.type].walkable),
    samples = lifts.reduce((s, l) => s + l.totalWaitSamples, 0);
  const dailyIncome = rooms.reduce(
    (s, r) =>
      s +
      (r.connected && (r.type === "commercial" || r.type === "residential")
        ? Math.round((ROOM_DEFS[r.type].baseRentOrFee * r.satisfaction) / 100)
        : r.dailyRevenue),
    0,
  );
  const dailyExpenses =
    rooms.reduce((s, r) => s + ROOM_DEFS[r.type].dailyUpkeep, 0) +
    lifts.reduce((s, l) => s + LIFT_DEFS[l.type].dailyUpkeep, 0);
  return {
    population: people.length,
    workers,
    residents,
    shoppers,
    parkedCars: cars.filter((c) => c.state === "parked").length,
    parkingCapacity: rooms
      .filter((r) => r.type === "carpark")
      .reduce((s, r) => s + r.capacity, 0),
    avgSatisfaction: tenants.length
      ? tenants.reduce((s, r) => s + r.satisfaction, 0) / tenants.length
      : 80,
    avgLiftWaitSec: samples
      ? lifts.reduce((s, l) => s + l.totalWaitTimeSec, 0) / samples
      : 0,
    maxQueueLength: Math.max(
      0,
      ...Object.values(floorStats).map((f) => f.maxQueueLength),
    ),
    fullRejectionsToday: lifts.reduce((s, l) => s + l.fullRejectionsToday, 0),
    angryLeaversToday: prev?.angryLeaversToday ?? 0,
    servedToday: prev?.servedToday ?? 0,
    dailyIncome,
    dailyExpenses,
    netCashflow: dailyIncome - dailyExpenses,
    floorStats,
  };
}
const moveToward = (value: number, target: number, distance: number) =>
  value +
  Math.sign(target - value) * Math.min(distance, Math.abs(target - value));
function movePerson(
  p: PersonAgent,
  col: number,
  row: number,
  distance: number,
): boolean {
  const d = Math.hypot(col - p.col, row - p.row);
  if (d <= distance) {
    p.col = col;
    p.row = row;
    return true;
  }
  p.col += ((col - p.col) / d) * distance;
  p.row += ((row - p.row) / d) * distance;
  return false;
}
function queueOrder(a: PersonAgent, b: PersonAgent) {
  return (
    a.queueTimestamp - b.queueTimestamp ||
    b.waitSeconds - a.waitSeconds ||
    a.id.localeCompare(b.id)
  );
}

export function stepSimulation(
  state: SimulationInputState,
  dtSeconds: number,
): SimulationStepResult {
  const { speed: _speed, sandboxMode: _sandbox, ...unchanged } = state;
  if (state.speed === 0 || !Number.isFinite(dtSeconds) || dtSeconds <= 0)
    return unchanged;
  const dt = Math.min(dtSeconds, 0.25) * state.speed;
  const rooms = state.rooms.map((r) => ({ ...r })),
    lifts = state.lifts.map((l) => ({
      ...l,
      car: { ...l.car, passengerIds: [...l.car.passengerIds] },
    })),
    people = state.people.map((p) => ({
      ...p,
      route: p.route.map((r) => ({ ...r })),
    })),
    cars = state.cars.map((c) => ({ ...c }));
  let funds = state.funds,
    day = state.day,
    stars = state.stars,
    timeMinutes = state.timeMinutes + dt * 4,
    lastSoundEvent = state.lastSoundEvent,
    notifications = state.notifications;
  let servedToday = state.metrics.servedToday,
    angryLeaversToday = state.metrics.angryLeaversToday;
  if (timeMinutes >= 1440) {
    timeMinutes -= 1440;
    day++;
    funds +=
      rooms.reduce(
        (sum, r) =>
          sum +
          (r.connected && (r.type === "commercial" || r.type === "residential")
            ? Math.round(
                (ROOM_DEFS[r.type].baseRentOrFee * r.satisfaction) / 100,
              )
            : 0) -
          ROOM_DEFS[r.type].dailyUpkeep,
        0,
      ) - lifts.reduce((sum, l) => sum + LIFT_DEFS[l.type].dailyUpkeep, 0);
    for (const r of rooms) r.dailyRevenue = 0;
    for (const l of lifts) {
      l.tripsToday = 0;
      l.fullRejectionsToday = 0;
    }
    servedToday = 0;
    angryLeaversToday = 0;
    notifications = [
      createNotification(
        "info",
        `Day ${day}: rent collected and upkeep paid.`,
        `第 ${day} 天：已收取租金並支付維護費。`,
      ),
      ...notifications,
    ].slice(0, 12);
    lastSoundEvent = createSoundEvent("cash");
  }
  const phase = getRushPhase(timeMinutes),
    remove = new Set<string>();
  const roomMap = new Map(rooms.map((r) => [r.id, r])),
    personMap = new Map(people.map((p) => [p.id, p]));
  function assignTrip(p: PersonAgent, target: RoomInstance | null): boolean {
    let destination: { floor: number; col: number; row: number };
    if (target)
      destination = {
        floor: target.floor,
        col: getRoomCenterCol(target),
        row: getRoomCenterRow(target),
      };
    else {
      const car = p.carId ? cars.find((c) => c.id === p.carId) : undefined;
      const parking = car?.parkedRoomId
        ? roomMap.get(car.parkedRoomId)
        : undefined;
      const lobby = rooms.find(
        (r) => r.type === "lobby" && r.floor === 0 && r.connected,
      );
      const exit = parking ?? lobby;
      if (!exit) return false;
      destination = {
        floor: exit.floor,
        col: getRoomCenterCol(exit),
        row: getRoomCenterRow(exit),
      };
    }
    const route = computeRoute(
      p.floor,
      p.col,
      p.row,
      destination.floor,
      destination.col,
      destination.row,
      rooms,
      lifts,
    );
    if (!route) return false;
    p.targetFloor = destination.floor;
    p.targetCol = destination.col;
    p.targetRow = destination.row;
    p.destinationRoomId = target?.id ?? null;
    p.route = route;
    p.state = "walking";
    p.waitingShaftId = null;
    p.queueIndex = -1;
    p.waitSeconds = 0;
    return true;
  }
  // Advance walkers along each orthogonal tile segment (never collapse turns).
  for (const p of people) {
    p.rejectedByFullTimer = Math.max(0, p.rejectedByFullTimer - dt);
    if (p.state === "inside_room") {
      p.staySeconds -= dt;
      if (p.staySeconds <= 0) {
        const shopping = rooms.filter(
          (r) => r.connected && (r.type === "mall" || r.type === "foodcourt"),
        );
        const next =
          phase === "lunch_rush" && p.role === "worker" && shopping.length
            ? shopping[Math.floor(Math.random() * shopping.length)]
            : null;
        if (!assignTrip(p, next)) p.staySeconds = 10;
      }
      continue;
    }
    if (p.state === "riding_lift") continue;
    if (p.state === "waiting_lift") {
      p.waitSeconds += dt;
      p.stress = Math.min(100, p.stress + dt * 0.7);
      if (p.waitSeconds > 100 && assignTrip(p, null)) {
        angryLeaversToday++;
        lastSoundEvent = createSoundEvent("angry");
      }
      continue;
    }
    const step = p.route[0];
    if (!step) {
      const room = p.destinationRoomId
        ? roomMap.get(p.destinationRoomId)
        : undefined;
      if (room) {
        p.state = "inside_room";
        p.staySeconds =
          room.type === "commercial"
            ? 70
            : room.type === "residential"
              ? 90
              : 18;
        p.stress = Math.max(0, p.stress - 15);
        servedToday++;
        if (room.type === "mall" || room.type === "foodcourt") {
          const fee = ROOM_DEFS[room.type].baseRentOrFee;
          room.dailyRevenue += fee;
          funds += fee;
        }
      } else {
        remove.add(p.id);
        const car = cars.find((c) => c.id === p.carId);
        if (car) {
          car.state = "leaving";
          car.progress = 0;
        }
      }
      continue;
    }
    if (step.kind === "walk") {
      p.state = "walking";
      if (movePerson(p, step.col, step.row, dt * 2.4)) {
        p.floor = step.toFloor;
        p.route.shift();
      }
    } else if (step.kind === "stairs") {
      p.state = "using_stairs";
      p.floor = moveToward(p.floor, step.toFloor, dt * 1.1);
      if (p.floor === step.toFloor) {
        p.route.shift();
        p.state = "walking";
      }
    } else {
      const shaft = lifts.find((l) => l.id === step.shaftId);
      if (!shaft) {
        assignTrip(p, null);
        continue;
      }
      const door = getLiftDoorCell(shaft, step.fromFloor);
      if (movePerson(p, door.col, door.row, dt * 2.4)) {
        p.state = "waiting_lift";
        p.waitingShaftId = shaft.id;
        p.queueTimestamp =
          (day * 1440 + timeMinutes) * 60 +
          Number(p.id.split("-").pop() || 0) / 1e6;
        p.queueIndex = -1;
      }
    }
  }
  // A well owns exactly one car. Full cars finish their deliveries before revisiting overflow.
  for (const shaft of lifts) {
    const car = shaft.car;
    car.passengerIds = car.passengerIds.filter(
      (id) => personMap.has(id) && !remove.has(id),
    );
    const waiters = () =>
      people.filter(
        (p) =>
          !remove.has(p.id) &&
          p.state === "waiting_lift" &&
          p.waitingShaftId === shaft.id,
      );
    const deliveries = () =>
      car.passengerIds
        .map((id) => personMap.get(id)?.route[0]?.toFloor)
        .filter((f): f is number => f !== undefined);
    function nextStop(): number | null {
      const destinations = deliveries();
      const requests = waiters()
        .filter((p) => doesLiftServeFloor(shaft, Math.round(p.floor)))
        .map((p) => Math.round(p.floor));
      const choices = destinations.length ? destinations : requests;
      if (!choices.length) {
        if (shaft.policy === "balanced") return null;
        const desired = shaft.policy === "down_peak" ? shaft.maxFloor : 0;
        const stops = getLiftServedFloors(shaft);
        const stage = stops.sort(
          (a, b) => Math.abs(a - desired) - Math.abs(b - desired),
        )[0];
        return stage === undefined || Math.abs(stage - car.currentFloor) < 0.01
          ? null
          : stage;
      }
      const ahead = car.direction
        ? choices.filter(
            (f) => Math.sign(f - car.currentFloor) === car.direction,
          )
        : [];
      return [...(ahead.length ? ahead : choices)].sort((a, b) => {
        const bias = (f: number) =>
          shaft.policy === "up_peak" && f <= 0
            ? -0.8
            : shaft.policy === "down_peak"
              ? -f * 0.08
              : shaft.policy === "express_mall" && f <= 2
                ? -0.8
                : 0;
        return (
          Math.abs(a - car.currentFloor) +
          bias(a) -
          Math.abs(b - car.currentFloor) -
          bias(b)
        );
      })[0];
    }
    function openDoors() {
      const floor = Math.round(car.currentFloor),
        door = getLiftDoorCell(shaft, floor);
      car.currentFloor = floor;
      car.targetFloor = null;
      car.state = "doors_open";
      car.doorTimer = 1.2;
      shaft.tripsToday++;
      for (const id of [...car.passengerIds]) {
        const p = personMap.get(id)!;
        if (p.route[0]?.toFloor === floor) {
          p.route.shift();
          p.floor = floor;
          p.col = door.col;
          p.row = door.row;
          p.state = "walking";
          p.ridingCarId = null;
          p.waitingShaftId = null;
          p.queueIndex = -1;
          car.passengerIds = car.passengerIds.filter((x) => x !== id);
        }
      }
      // Boarding order is queue join time, independent of array/render order.
      const queue = waiters()
        .filter((p) => Math.round(p.floor) === floor)
        .sort(queueOrder);
      let direction = deliveries().length
        ? Math.sign(deliveries()[0] - floor)
        : queue.length
          ? Math.sign(queue[0].route[0]?.toFloor - floor)
          : 0;
      for (const p of queue) {
        const to = p.route[0]?.toFloor;
        if (to === undefined || !doesLiftServeFloor(shaft, to)) continue;
        if (car.passengerIds.length >= car.capacity) {
          p.rejectedByFullTimer = 2.5;
          p.stress = Math.min(100, p.stress + 6);
          shaft.fullRejectionsToday++;
          continue;
        }
        if (direction && Math.sign(to - floor) !== direction) continue;
        direction = Math.sign(to - floor);
        car.passengerIds.push(p.id);
        p.state = "riding_lift";
        p.ridingCarId = car.id;
        p.waitingShaftId = null;
        p.queueIndex = -1;
        shaft.totalWaitSamples++;
        shaft.totalWaitTimeSec += p.waitSeconds;
        shaft.avgWaitSec = shaft.totalWaitTimeSec / shaft.totalWaitSamples;
        p.waitSeconds = 0;
      }
      car.direction = direction as -1 | 0 | 1;
      lastSoundEvent = createSoundEvent("lift_ding");
    }
    if (car.state === "moving" && car.targetFloor !== null) {
      car.currentFloor = moveToward(
        car.currentFloor,
        car.targetFloor,
        dt * shaft.speedFloorsPerSec,
      );
      if (car.currentFloor === car.targetFloor) openDoors();
    } else if (car.state === "doors_open") {
      car.doorTimer = Math.max(0, car.doorTimer - dt);
      if (car.doorTimer === 0) car.state = "idle";
    }
    if (car.state === "idle") {
      const target = nextStop();
      if (target !== null) {
        if (Math.abs(target - car.currentFloor) < 0.01) openDoors();
        else {
          car.targetFloor = target;
          car.direction = Math.sign(target - car.currentFloor) as -1 | 1;
          car.state = "moving";
        }
      } else car.direction = 0;
    }
    car.isFull = car.passengerIds.length >= car.capacity;
    for (const id of car.passengerIds) {
      const p = personMap.get(id)!;
      p.floor = car.currentFloor;
      p.col = shaft.col;
      p.row = shaft.row;
    }
    for (const floor of new Set(waiters().map((p) => Math.round(p.floor)))) {
      const queue = waiters()
          .filter((p) => Math.round(p.floor) === floor)
          .sort(queueOrder),
        positions = getQueuePositions(shaft, floor, rooms, queue.length);
      queue.forEach((p, i) => {
        p.queueIndex = i;
        const pos = positions[i];
        if (!pos) return;
        // Follow corridor corners while shuffling forward, just like ordinary walking.
        if (Math.hypot(pos.col - p.col, pos.row - p.row) < 0.01) return;
        const route = computeRoute(
          floor,
          Math.round(p.col),
          Math.round(p.row),
          floor,
          pos.col,
          pos.row,
          rooms,
          [],
        );
        const next = route?.[0];
        if (next) movePerson(p, next.col, next.row, dt * 2.4);
        else if (route) movePerson(p, pos.col, pos.row, dt * 2.4);
      });
    }
  }
  // Road/ramp movement uses actual room row coordinates for the parking bay.
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  for (const car of cars) {
    const room = car.parkedRoomId ? roomMap.get(car.parkedRoomId) : undefined;
    if (!room) {
      car.state = "leaving";
      car.progress += dt / 8;
      continue;
    }
    const slot = getCarParkingSlotPos(room, car.slotIndex);
    if (car.state === "arriving") {
      car.progress = Math.min(1, car.progress + dt / 5);
      car.x = lerp(STREET_START_X, RAMP_X, car.progress);
      car.z = STREET_IN_Z;
      car.y = 0;
      if (car.progress === 1) {
        car.state = "parking";
        car.progress = 0;
      }
    } else if (car.state === "parking") {
      car.progress = Math.min(1, car.progress + dt / 6);
      const t = car.progress;
      if (t < 0.12) {
        car.x = RAMP_X;
        car.y = 0;
        car.z = lerp(STREET_IN_Z, STREET_IN_Z - 1.6, t / 0.12);
      } else if (t < 0.6) {
        const ramp = (t - 0.12) / 0.48;
        car.x = RAMP_X;
        car.y = lerp(0, slot.y, ramp);
        car.z = lerp(STREET_IN_Z - 1.6, 1.6, ramp);
      } else if (t < 0.75) {
        car.x = RAMP_X;
        car.y = slot.y;
        car.z = lerp(1.6, slot.z, (t - 0.6) / 0.15);
      } else {
        car.x = lerp(RAMP_X, slot.x, (t - 0.75) / 0.25);
        car.y = slot.y;
        car.z = slot.z;
      }
      if (t === 1) {
        car.state = "parked";
        car.progress = 0;
        const dest = rooms.find(
          (r) => r.connected && (r.type === "commercial" || r.type === "mall"),
        );
        const p = dest
          ? makePerson(
              dest.type === "commercial" ? "worker" : "shopper",
              {
                floor: room.floor,
                col: getRoomCenterCol(room),
                row: getRoomCenterRow(room),
              },
              dest,
              rooms,
              lifts,
              car.id,
            )
          : null;
        if (p) {
          people.push(p);
          car.ownerPersonId = p.id;
          const fee = ROOM_DEFS.carpark.baseRentOrFee;
          funds += fee;
          room.dailyRevenue += fee;
        } else {
          car.state = "leaving";
        }
      }
    } else if (car.state === "parked") {
      car.x = slot.x;
      car.y = slot.y;
      car.z = slot.z;
      car.rotationY = slot.rotationY;
    } else {
      car.progress = Math.min(1, car.progress + dt / 8);
      const t = car.progress;
      if (t < 0.2) {
        car.x = lerp(slot.x, RAMP_X, t / 0.2);
        car.y = slot.y;
        car.z = slot.z;
      } else if (t < 0.3) {
        car.x = RAMP_X;
        car.y = slot.y;
        car.z = lerp(slot.z, 1.6, (t - 0.2) / 0.1);
      } else if (t < 0.7) {
        const ramp = (t - 0.3) / 0.4;
        car.x = RAMP_X;
        car.y = lerp(slot.y, 0, ramp);
        car.z = lerp(1.6, STREET_IN_Z - 1.6, ramp);
      } else if (t < 0.8) {
        car.x = RAMP_X;
        car.y = 0;
        car.z = lerp(STREET_IN_Z - 1.6, STREET_OUT_Z, (t - 0.7) / 0.1);
      } else {
        car.x = lerp(RAMP_X, STREET_END_X, (t - 0.8) / 0.2);
        car.y = 0;
        car.z = STREET_OUT_Z;
      }
    }
  }
  // Arrival intensity follows the day cycle; empty or disconnected rooms receive no visitors.
  const spawnRate =
    phase === "morning_rush"
      ? 2.6
      : phase === "lunch_rush"
        ? 1.9
        : phase === "evening_rush"
          ? 1.6
          : phase === "late_night"
            ? 0
            : 0.7;
  if (people.length < 140 && Math.random() < spawnRate * dt) {
    const preferred =
      phase === "morning_rush"
        ? "commercial"
        : phase === "evening_rush" || phase === "nightlife"
          ? "residential"
          : phase === "lunch_rush"
            ? "foodcourt"
            : "mall";
    const candidates = rooms.filter(
        (r) =>
          r.connected &&
          r.type === preferred &&
          people.filter((p) => p.destinationRoomId === r.id).length <
            r.capacity,
      ),
      lobby = rooms.find(
        (r) => r.type === "lobby" && r.floor === 0 && r.connected,
      );
    if (candidates.length && lobby) {
      const dest = candidates[Math.floor(Math.random() * candidates.length)],
        role =
          dest.type === "commercial"
            ? "worker"
            : dest.type === "residential"
              ? "resident"
              : "shopper",
        p = makePerson(role, lobby, dest, rooms, lifts);
      if (p) people.push(p);
    }
  }
  if (people.length < 135 && cars.length < 20 && Math.random() < 0.2 * dt) {
    const parking = rooms.filter((r) => r.type === "carpark" && r.connected);
    for (const room of parking) {
      const slot = Array.from({ length: 4 }, (_, i) => i).find(
        (i) =>
          !cars.some(
            (c) =>
              c.parkedRoomId === room.id &&
              c.slotIndex === i &&
              c.state !== "leaving",
          ),
      );
      if (slot !== undefined) {
        const pos = getCarParkingSlotPos(room, slot);
        cars.push({
          id: nextEntityId("car"),
          color: "#f59e0b",
          style: "hatch",
          state: "arriving",
          x: STREET_START_X,
          y: 0,
          z: STREET_IN_Z,
          rotationY: -Math.PI / 2,
          parkedRoomId: room.id,
          parkedFloor: room.floor,
          parkedCol: pos.col,
          parkedRow: pos.row,
          slotIndex: slot,
          ownerPersonId: null,
          progress: 0,
        });
        break;
      }
    }
  }
  const remaining = people.filter((p) => !remove.has(p.id)),
    remainingCars = cars.filter(
      (c) => !(c.state === "leaving" && c.progress >= 1),
    );
  for (const room of rooms) {
    room.occupants =
      room.type === "carpark"
        ? remainingCars.filter(
            (c) => c.parkedRoomId === room.id && c.state === "parked",
          ).length
        : remaining.filter(
            (p) => p.state === "inside_room" && p.destinationRoomId === room.id,
          ).length;
    const stress = remaining
      .filter((p) => p.destinationRoomId === room.id)
      .reduce((s, p) => s + p.stress, 0);
    const target = room.connected
      ? Math.max(
          35,
          94 -
            stress /
              Math.max(
                1,
                remaining.filter((p) => p.destinationRoomId === room.id).length,
              ),
        )
      : 15;
    room.satisfaction += Math.max(
      -dt * 0.8,
      Math.min(dt * 0.8, target - room.satisfaction),
    );
  }
  const metrics = computeMetrics(rooms, lifts, remaining, remainingCars, {
    servedToday,
    angryLeaversToday,
  });
  const next = STAR_REQUIREMENTS.find((r) => r.star === stars + 1);
  if (
    next &&
    metrics.population >= next.minPopulation &&
    metrics.avgSatisfaction >= next.minSatisfaction &&
    metrics.avgLiftWaitSec <= next.maxAvgWait &&
    (!next.requireCarPark ||
      rooms.some((r) => r.type === "carpark" && r.connected)) &&
    (!next.requireMall ||
      rooms.some((r) => r.type === "mall" && r.connected)) &&
    (!next.requireCommercial ||
      rooms.some((r) => r.type === "commercial" && r.connected)) &&
    (!next.requireResidential ||
      rooms.some((r) => r.type === "residential" && r.connected))
  ) {
    stars++;
    funds += next.bonusCash;
    notifications = [
      createNotification(
        "star",
        `Your tower reached ${stars} stars!`,
        `大樓升至 ${stars} 星！`,
      ),
      ...notifications,
    ].slice(0, 12);
    lastSoundEvent = createSoundEvent("star_up");
  }
  return {
    timeMinutes,
    day,
    funds,
    stars,
    rooms,
    lifts,
    people: remaining,
    cars: remainingCars,
    metrics,
    notifications,
    lastSoundEvent,
  };
}
