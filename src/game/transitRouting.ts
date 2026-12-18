import type { PersonRole } from "./types";
import { escalatorDirection, type EscalatorDirection, type LiftDesk } from "./transitLifts";

export interface TransitRoutingHints {
  walkBias: number;
  escalator: EscalatorDirection;
  residentialFloors: ReadonlySet<number>;
  residentialShaftIds: readonly string[];
  vipShaftIds: readonly string[];
  freightShaftIds: readonly string[];
  role: PersonRole | "any";
}

export function routingHintsFor(
  desk: LiftDesk,
  role: PersonRole | "any",
  rooms: { type: string; floor: number }[],
  minute: number,
): TransitRoutingHints | undefined {
  const escalator = escalatorDirection(desk, minute);
  const active = desk.walkBias > 0 || escalator !== "both" || desk.residentialShaftIds.length > 0 || desk.vipShaftIds.length > 0 || desk.freightShaftIds.length > 0;
  if (!active) return undefined;
  const residentialFloors = new Set<number>();
  if (desk.residentialShaftIds.length) {
    for (const room of rooms) if (room.type === "residential") residentialFloors.add(room.floor);
  }
  return {
    walkBias: desk.walkBias,
    escalator,
    residentialFloors,
    residentialShaftIds: desk.residentialShaftIds,
    vipShaftIds: desk.vipShaftIds,
    freightShaftIds: desk.freightShaftIds,
    role,
  };
}

export function escalatorEdgeAllowed(step: { isEscalator?: boolean; fromFloor: number; toFloor: number }, hints: TransitRoutingHints | undefined) {
  if (!hints || !step.isEscalator || hints.escalator === "both") return true;
  if (hints.escalator === "off") return false;
  if (hints.escalator === "up") return step.toFloor > step.fromFloor;
  return step.toFloor < step.fromFloor;
}

export function liftEdgeMultiplier(shaftId: string, fromFloor: number, toFloor: number, hints: TransitRoutingHints | undefined) {
  if (!hints) return 1;
  let multiplier = 1;
  const hop = Math.abs(toFloor - fromFloor);
  if (hop > 0 && hop <= 3 && hints.walkBias > 0) multiplier *= 1 + hints.walkBias * 4;
  if (hints.residentialShaftIds.length && (hints.residentialFloors.has(fromFloor) || hints.residentialFloors.has(toFloor))) {
    multiplier *= hints.residentialShaftIds.includes(shaftId) ? 0.35 : 8;
  }
  if (hints.vipShaftIds.length) {
    const vip = hints.role === "vip";
    if (hints.vipShaftIds.includes(shaftId)) multiplier *= vip ? 0.3 : 8;
    else if (vip) multiplier *= 3;
  }
  if (hints.freightShaftIds.includes(shaftId)) {
    const crew = hints.role === "housekeeper" || hints.role === "cleaner" || hints.role === "security_guard";
    multiplier *= crew ? 0.35 : 8;
  }
  return multiplier;
}
