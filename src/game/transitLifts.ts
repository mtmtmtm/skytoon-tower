import type { LiftPolicy, LiftShaft, LiftZoneMode, PersonRole } from "./types";

export type EscalatorDirection = "up" | "down" | "both" | "off";

export interface LiftScheduleWindow {
  id: string;
  startMinute: number;
  endMinute: number;
  policy: LiftPolicy;
  /** Null applies the desk to every shaft. */
  shaftId: string | null;
}

export interface EscalatorWindow {
  id: string;
  startMinute: number;
  endMinute: number;
  direction: EscalatorDirection;
}

export interface TrafficPulse {
  minute: number;
  arrivals: number;
  avgTravelFloors: number;
  waiting: number;
}

export interface LiftSetupSnapshot {
  id: string;
  name: string;
  carCount: number;
  capacity: number;
  speed: number;
  policy: LiftPolicy;
  destinationDispatch: boolean;
  walkBias: number;
  standby: boolean;
}

export interface ReplayScore {
  avgWaitSec: number;
  served: number;
}

export interface ReplayComparison {
  leftId: string;
  rightId: string;
  left: ReplayScore;
  right: ReplayScore;
}

export interface LiftDesk {
  schedules: LiftScheduleWindow[];
  destinationDispatch: boolean;
  savedZones: Record<string, LiftZoneMode>;
  priorityVip: boolean;
  priorityResidential: boolean;
  priorityFreight: boolean;
  walkBias: number;
  residentialShaftIds: string[];
  vipShaftIds: string[];
  freightShaftIds: string[];
  powerSaveStandby: boolean;
  breakdownRescue: boolean;
  escalators: EscalatorWindow[];
  recording: boolean;
  lastMinute: number;
  pulses: TrafficPulse[];
  setups: LiftSetupSnapshot[];
  comparison: ReplayComparison | null;
}

const POLICIES: readonly LiftPolicy[] = ["balanced", "up_peak", "down_peak", "express_mall"];
const ZONES: readonly LiftZoneMode[] = ["all", "low", "high", "odd", "even"];
const DIRECTIONS: readonly EscalatorDirection[] = ["up", "down", "both", "off"];
const ZONE_CYCLE: readonly LiftZoneMode[] = ["low", "high", "odd", "even"];

export function emptyLiftDesk(): LiftDesk {
  return {
    schedules: [],
    destinationDispatch: false,
    savedZones: {},
    priorityVip: false,
    priorityResidential: false,
    priorityFreight: false,
    walkBias: 0,
    residentialShaftIds: [],
    vipShaftIds: [],
    freightShaftIds: [],
    powerSaveStandby: false,
    breakdownRescue: false,
    escalators: [],
    recording: false,
    lastMinute: -1,
    pulses: [],
    setups: [],
    comparison: null,
  };
}

function clockMinute(minute: number) {
  return ((minute % 1440) + 1440) % 1440;
}

export function minuteInWindow(minute: number, start: number, end: number) {
  const t = clockMinute(minute);
  if (start === end) return false;
  if (start < end) return t >= start && t < end;
  return t >= start || t < end;
}

export function scheduledLiftPolicy(desk: LiftDesk, shaftId: string, minute: number): LiftPolicy | null {
  for (const window of desk.schedules) {
    if (window.shaftId && window.shaftId !== shaftId) continue;
    if (minuteInWindow(minute, window.startMinute, window.endMinute)) return window.policy;
  }
  return null;
}

export function escalatorDirection(desk: LiftDesk, minute: number): EscalatorDirection {
  for (const window of desk.escalators) {
    if (minuteInWindow(minute, window.startMinute, window.endMinute)) return window.direction;
  }
  return "both";
}

export function zonesForDispatch(lifts: LiftShaft[]): LiftShaft[] {
  // Only split matching, working shafts in a bank. A lone lift must
  // still reach the top floor when its partner breaks down or is removed.
  const banks = new Map<string, LiftShaft[]>();
  const key = (lift: LiftShaft) => [lift.bankId ?? lift.id, lift.type, lift.minFloor, lift.maxFloor].join("/");
  for (const lift of lifts) {
    if (lift.type === "service" || lift.brokenDown) continue;
    const id = key(lift);
    if (!banks.has(id)) banks.set(id, []);
    banks.get(id)!.push(lift);
  }
  return lifts.map((lift) => {
    if (lift.type === "service") return lift;
    const group = banks.get(key(lift));
    const zoneMode = group && group.length > 1 && !lift.brokenDown
      ? ZONE_CYCLE[group.indexOf(lift) % ZONE_CYCLE.length] : "all";
    return lift.zoneMode === zoneMode ? lift : { ...lift, zoneMode };
  });
}

export interface PriorityPassenger {
  id: string;
  role: PersonRole | string;
  isVipInspector?: boolean;
  carryProp?: string;
  queueTimestamp: number;
  waitSeconds: number;
}

export function passengerRank(person: PriorityPassenger, desk: LiftDesk) {
  if (desk.priorityVip && (person.role === "vip" || person.isVipInspector)) return 0;
  if (desk.priorityResidential && person.role === "resident") return 1;
  if (desk.priorityFreight && (person.role === "housekeeper" || person.role === "cleaner" || person.role === "security_guard" || person.carryProp === "suitcase")) return 2;
  return 3;
}

export function compareWaitingPassengers(a: PriorityPassenger, b: PriorityPassenger, desk: LiftDesk) {
  if (desk.priorityVip || desk.priorityResidential || desk.priorityFreight) {
    const rank = passengerRank(a, desk) - passengerRank(b, desk);
    if (rank) return rank;
  }
  return a.queueTimestamp - b.queueTimestamp || b.waitSeconds - a.waitSeconds || a.id.localeCompare(b.id);
}

export function shouldHoldIdleCar(desk: LiftDesk | undefined) {
  return !!desk?.powerSaveStandby;
}

/** Replay one recorded arrival trace against a desk. Same pulses, different cars. */
export function replayLiftSetup(pulses: TrafficPulse[], setup: LiftSetupSnapshot): ReplayScore {
  let queue = 0;
  let waitWeighted = 0;
  let served = 0;
  let arrivals = 0;
  for (const pulse of pulses) {
    const batch = Math.max(0, pulse.arrivals);
    arrivals += batch;
    queue += batch;
    const travel = Math.max(1, pulse.avgTravelFloors);
    let service = (Math.max(1, setup.carCount) * Math.max(1, setup.capacity) * Math.max(0.2, setup.speed)) / travel;
    if (setup.policy === "up_peak" || setup.policy === "down_peak") service *= 1.2;
    if (setup.policy === "express_mall") service *= 1.1;
    if (setup.destinationDispatch) service *= 1.18;
    if (setup.standby) service *= 0.7;
    service *= 1 + Math.max(0, Math.min(1, setup.walkBias)) * 0.2;
    const moved = Math.min(queue, service);
    const wait = service > 0.001 ? (queue / service) * 10 : 600;
    waitWeighted += wait * Math.max(batch, 1);
    served += moved;
    queue -= moved;
  }
  return { avgWaitSec: waitWeighted / Math.max(1, arrivals), served };
}

function finite(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function cleanId(value: unknown) {
  // Generated shaft IDs include a 36-character UUID plus prefix and sequence.
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value) &&
    !Object.hasOwn(Object.prototype, value) ? value : null;
}

export function parseLiftDesk(raw: unknown): LiftDesk {
  const desk = emptyLiftDesk();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return desk;
  const input = raw as Partial<LiftDesk>;
  if (Array.isArray(input.schedules)) {
    desk.schedules = input.schedules.slice(0, 16).flatMap((window) => {
      if (!window || typeof window !== "object") return [];
      const policy = POLICIES.includes(window.policy) ? window.policy : null;
      const id = cleanId(window.id);
      if (!policy || !id) return [];
      const startMinute = finite(window.startMinute, 0, 1439, NaN);
      const endMinute = finite(window.endMinute, 0, 1440, NaN);
      if (!Number.isFinite(startMinute) || !Number.isFinite(endMinute) || startMinute === endMinute) return [];
      const shaftId = window.shaftId == null ? null : cleanId(window.shaftId);
      if (window.shaftId != null && !shaftId) return [];
      return [{ id, startMinute, endMinute, policy, shaftId }];
    });
  }
  desk.destinationDispatch = input.destinationDispatch === true;
  if (input.savedZones && typeof input.savedZones === "object" && !Array.isArray(input.savedZones)) {
    for (const [key, zone] of Object.entries(input.savedZones).slice(0, 100)) {
      if (cleanId(key) && ZONES.includes(zone as LiftZoneMode)) desk.savedZones[key] = zone as LiftZoneMode;
    }
  }
  desk.priorityVip = input.priorityVip === true;
  desk.priorityResidential = input.priorityResidential === true;
  desk.priorityFreight = input.priorityFreight === true;
  desk.walkBias = finite(input.walkBias, 0, 1, 0);
  const ids = (value: unknown) => Array.isArray(value) ? value.slice(0, 24).map(cleanId).filter((id): id is string => !!id) : [];
  desk.residentialShaftIds = ids(input.residentialShaftIds);
  desk.vipShaftIds = ids(input.vipShaftIds);
  desk.freightShaftIds = ids(input.freightShaftIds);
  desk.powerSaveStandby = input.powerSaveStandby === true;
  desk.breakdownRescue = input.breakdownRescue === true;
  if (Array.isArray(input.escalators)) {
    desk.escalators = input.escalators.slice(0, 12).flatMap((window) => {
      if (!window || typeof window !== "object") return [];
      const id = cleanId(window.id);
      const direction = DIRECTIONS.includes(window.direction) ? window.direction : null;
      const startMinute = finite(window.startMinute, 0, 1439, NaN);
      const endMinute = finite(window.endMinute, 0, 1440, NaN);
      if (!id || !direction || !Number.isFinite(startMinute) || !Number.isFinite(endMinute) || startMinute === endMinute) return [];
      return [{ id, startMinute, endMinute, direction }];
    });
  }
  desk.recording = input.recording === true;
  desk.lastMinute = finite(input.lastMinute, -1, 1439, -1);
  if (Array.isArray(input.pulses)) {
    desk.pulses = input.pulses.slice(-96).flatMap((pulse) => {
      if (!pulse || typeof pulse !== "object") return [];
      return [{
        minute: finite(pulse.minute, 0, 1439, 0),
        arrivals: finite(pulse.arrivals, 0, 5000, 0),
        avgTravelFloors: finite(pulse.avgTravelFloors, 1, 80, 4),
        waiting: finite(pulse.waiting, 0, 5000, 0),
      }];
    });
  }
  if (Array.isArray(input.setups)) {
    desk.setups = input.setups.slice(0, 6).flatMap((setup) => {
      if (!setup || typeof setup !== "object") return [];
      const id = cleanId(setup.id);
      const policy = POLICIES.includes(setup.policy) ? setup.policy : null;
      if (!id || !policy) return [];
      const name = typeof setup.name === "string" ? setup.name.slice(0, 24) : "Desk";
      return [{
        id,
        name,
        carCount: finite(setup.carCount, 1, 40, 1),
        capacity: finite(setup.capacity, 1, 80, 10),
        speed: finite(setup.speed, 0.2, 12, 3),
        policy,
        destinationDispatch: setup.destinationDispatch === true,
        walkBias: finite(setup.walkBias, 0, 1, 0),
        standby: setup.standby === true,
      }];
    });
  }
  const comparison = input.comparison;
  if (comparison && typeof comparison === "object" && cleanId(comparison.leftId) && cleanId(comparison.rightId)) {
    const score = (value: ReplayScore | undefined): ReplayScore => ({
      avgWaitSec: finite(value?.avgWaitSec, 0, 10000, 0),
      served: finite(value?.served, 0, 100000, 0),
    });
    desk.comparison = {
      leftId: comparison.leftId,
      rightId: comparison.rightId,
      left: score(comparison.left),
      right: score(comparison.right),
    };
  }
  return desk;
}
