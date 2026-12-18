import { INITIAL_PLOT_BOUNDS, MAX_FLOOR_CAP, MIN_FLOOR, PLOT_LIMITS } from "./constants";
import type { GameStoreState, LiftShaft, LiftType, PlotBounds, RoomInstance, RoomType } from "./types";

/**
 * Compact architectural category codes for cross-section time-lapse rendering.
 * Single-character codes keep serialized snapshots tiny (~150-350 bytes/frame).
 */
export type ElevationZoneCode =
  | "." // empty sky/air
  | "L" // lobby / door
  | "C" // corridor / stairs / escalator
  | "P" // parking / road / ramp
  | "M" // mall / retail / arcade
  | "F" // foodcourt / hotel_restaurant
  | "O" // commercial office
  | "R" // residential condo
  | "H" // hotel / hotel_single / hotel_counter / gym / pool / conference
  | "S" // service (toilet / housekeeping / security / medical)
  | "E" // entertainment / landmark (cinema / museum / ski / sport / kid / stage / cathedral / helipad / metro)
  | "G" // garden / atrium
  ;

export interface TimelapseLiftTrack {
  col: number;
  minFloor: number;
  maxFloor: number;
  type: LiftType;
}

export interface TimelapseFrame {
  id: number;
  day: number;
  timeMinutes: number;
  stars: number;
  funds: number;
  population: number;
  efficiency: number;
  netCashflow: number;
  minFloor: number;
  maxFloor: number;
  minCol: number;
  maxCol: number;
  roomCount: number;
  liftCount: number;
  /** Run-length encoded elevation grid: rows from minFloor..maxFloor, cols from minCol..maxCol. */
  elevationRle: string;
  lifts: TimelapseLiftTrack[];
}

export const MAX_TIMELAPSE_FRAMES = 60;

export const ZONE_COLORS: Record<ElevationZoneCode, { fill: string; window: string; labelEn: string; labelZh: string }> = {
  ".": { fill: "transparent", window: "transparent", labelEn: "Empty", labelZh: "空白" },
  L: { fill: "#fbbf24", window: "#fef3c7", labelEn: "Lobby", labelZh: "大廳" },
  C: { fill: "#64748b", window: "#cbd5e1", labelEn: "Corridor", labelZh: "走廊" },
  P: { fill: "#334155", window: "#38bdf8", labelEn: "Parking", labelZh: "停車場" },
  M: { fill: "#ec4899", window: "#fce7f3", labelEn: "Retail", labelZh: "商場" },
  F: { fill: "#f97316", window: "#ffedd5", labelEn: "Dining", labelZh: "餐飲" },
  O: { fill: "#0284c7", window: "#e0f2fe", labelEn: "Office", labelZh: "商辦" },
  R: { fill: "#16a34a", window: "#dcfce7", labelEn: "Condo", labelZh: "住宅" },
  H: { fill: "#9333ea", window: "#f3e8ff", labelEn: "Hotel", labelZh: "飯店" },
  S: { fill: "#0891b2", window: "#cffafe", labelEn: "Service", labelZh: "設施" },
  E: { fill: "#e11d48", window: "#ffe4e6", labelEn: "Landmark", labelZh: "地標" },
  G: { fill: "#22c55e", window: "#bbf7d0", labelEn: "Garden", labelZh: "花園" },
};

const VALID_ZONE_CODES = new Set<string>(Object.keys(ZONE_COLORS));

const ZONE_PRIORITY: Record<ElevationZoneCode, number> = {
  ".": 0,
  C: 1,
  L: 2,
  P: 3,
  G: 4,
  S: 5,
  M: 6,
  F: 7,
  O: 8,
  R: 9,
  H: 10,
  E: 11,
};

export function roomTypeToZoneCode(type: RoomType): ElevationZoneCode {
  switch (type) {
    case "lobby":
    case "door":
      return "L";
    case "corridor":
    case "stairs":
    case "escalator":
      return "C";
    case "road":
    case "car_ramp":
    case "carpark":
      return "P";
    case "mall":
    case "arcade":
      return "M";
    case "foodcourt":
    case "hotel_restaurant":
      return "F";
    case "commercial":
      return "O";
    case "residential":
      return "R";
    case "hotel":
    case "hotel_single":
    case "hotel_counter":
    case "gym":
    case "pool":
    case "conference":
      return "H";
    case "toilet":
    case "housekeeping":
    case "security":
    case "medical":
      return "S";
    case "garden":
    case "atrium":
      return "G";
    case "cinema":
    case "museum":
    case "ski":
    case "sport_center":
    case "kid_center":
    case "helipad":
    case "metro":
    case "cathedral":
    case "stage":
      return "E";
  }
}

export function encodeElevationRle(grid: ElevationZoneCode[]): string {
  if (grid.length === 0) return "";
  let out = "";
  let prev = grid[0];
  let count = 1;
  for (let i = 1; i < grid.length; i++) {
    if (grid[i] === prev) {
      count++;
    } else {
      out += count > 1 ? `${count}${prev}` : prev;
      prev = grid[i];
      count = 1;
    }
  }
  out += count > 1 ? `${count}${prev}` : prev;
  return out;
}

export function decodeElevationRle(rle: string, expectedLen: number): ElevationZoneCode[] {
  const out: ElevationZoneCode[] = [];
  let num = 0;
  for (let i = 0; i < rle.length; i++) {
    const ch = rle[i];
    if (ch >= "0" && ch <= "9") {
      num = num * 10 + (ch.charCodeAt(0) - 48);
      if (num > expectedLen + 64) break;
    } else if (VALID_ZONE_CODES.has(ch)) {
      const repeat = Math.max(1, num);
      num = 0;
      const code = ch as ElevationZoneCode;
      for (let k = 0; k < repeat && out.length < expectedLen; k++) {
        out.push(code);
      }
    } else {
      num = 0;
    }
  }
  while (out.length < expectedLen) out.push(".");
  return out;
}

export function captureTimelapseFrame(
  state: Pick<
    GameStoreState,
    "day" | "timeMinutes" | "stars" | "funds" | "rooms" | "lifts" | "metrics" | "plotBounds"
  >,
  frameId: number,
): TimelapseFrame {
  const bounds: PlotBounds = state.plotBounds ?? INITIAL_PLOT_BOUNDS;
  let minFloor = 0;
  let maxFloor = 1;

  for (const r of state.rooms) {
    if (r.floor < minFloor) minFloor = r.floor;
    const top = r.floor + (r.heightFloors ?? 1) - 1;
    if (top > maxFloor) maxFloor = top;
  }
  for (const l of state.lifts) {
    if (l.minFloor < minFloor) minFloor = l.minFloor;
    if (l.maxFloor > maxFloor) maxFloor = l.maxFloor;
  }

  minFloor = Math.max(MIN_FLOOR, minFloor);
  maxFloor = Math.min(MAX_FLOOR_CAP, Math.max(1, maxFloor));
  const minCol = bounds.minCol;
  const maxCol = bounds.maxCol;
  const cols = maxCol - minCol + 1;
  const floors = maxFloor - minFloor + 1;

  const grid: ElevationZoneCode[] = new Array(floors * cols).fill(".");
  for (const r of state.rooms) {
    const code = roomTypeToZoneCode(r.type);
    const prio = ZONE_PRIORITY[code];
    const height = r.heightFloors ?? 1;
    for (let f = r.floor; f < r.floor + height; f++) {
      if (f < minFloor || f > maxFloor) continue;
      const fIdx = f - minFloor;
      for (let c = r.col; c < r.col + r.width; c++) {
        if (c < minCol || c > maxCol) continue;
        const idx = fIdx * cols + (c - minCol);
        if (prio > ZONE_PRIORITY[grid[idx]]) {
          grid[idx] = code;
        }
      }
    }
  }

  const liftTracks: TimelapseLiftTrack[] = state.lifts.slice(0, 32).map((l: LiftShaft) => ({
    col: l.col,
    minFloor: l.minFloor,
    maxFloor: l.maxFloor,
    type: l.type,
  }));

  return {
    id: frameId,
    day: Math.max(1, Math.floor(state.day)),
    timeMinutes: Math.max(0, Math.min(1439, Math.floor(state.timeMinutes))),
    stars: Math.max(1, Math.min(5, Math.floor(state.stars))),
    funds: Math.round(state.funds),
    population: Math.max(0, Math.round(state.metrics?.population ?? 0)),
    efficiency: Math.max(0, Math.min(100, Math.round(state.metrics?.efficiencyScore ?? 0))),
    netCashflow: Math.round(state.metrics?.netCashflow ?? 0),
    minFloor,
    maxFloor,
    minCol,
    maxCol,
    roomCount: state.rooms.length,
    liftCount: state.lifts.length,
    elevationRle: encodeElevationRle(grid),
    lifts: liftTracks,
  };
}

/**
 * Appends a frame while respecting MAX_TIMELAPSE_FRAMES via milestone-preserving thinning.
 */
export function appendTimelapseFrame(
  existing: TimelapseFrame[],
  next: TimelapseFrame,
  maxFrames = MAX_TIMELAPSE_FRAMES,
): TimelapseFrame[] {
  const combined = [...existing, next];
  if (combined.length <= maxFrames) return combined;

  // Keep index 0 (opening shot) and the newest tail, evenly thinning the middle.
  const keepTail = Math.min(16, Math.floor(maxFrames / 3));
  const middleBudget = maxFrames - 1 - keepTail;
  const middleSource = combined.slice(1, combined.length - keepTail);
  const sampled: TimelapseFrame[] = [combined[0]];

  if (middleBudget > 0 && middleSource.length > 0) {
    const step = middleSource.length / middleBudget;
    for (let i = 0; i < middleBudget; i++) {
      const idx = Math.min(middleSource.length - 1, Math.floor(i * step));
      sampled.push(middleSource[idx]);
    }
  }

  return [...sampled, ...combined.slice(-keepTail)];
}

export function shouldAutoCaptureTimelapse(
  frames: TimelapseFrame[],
  state: Pick<GameStoreState, "day" | "timeMinutes" | "rooms" | "lifts" | "stars">,
): boolean {
  if (frames.length === 0) return true;
  const last = frames[frames.length - 1];
  const currentTotalMin = state.day * 1440 + state.timeMinutes;
  const lastTotalMin = last.day * 1440 + last.timeMinutes;
  const elapsedMin = currentTotalMin - lastTotalMin;

  // Guard against time going backwards (e.g. fresh scenario start)
  if (elapsedMin < 0) return true;

  // Always capture at least once per new day
  if (state.day > last.day) return true;

  // Capture on major milestone (star up, higher floor, or >= 5 rooms added) throttled to 90 game minutes
  const highestFloor = state.rooms.reduce((m, r: RoomInstance) => Math.max(m, r.floor + (r.heightFloors ?? 1) - 1), 0);
  const bigGrowth =
    state.stars > last.stars ||
    highestFloor > last.maxFloor ||
    Math.abs(state.rooms.length - last.roomCount) >= 5 ||
    state.lifts.length !== last.liftCount;

  if (bigGrowth && elapsedMin >= 90) return true;

  // Otherwise capture a periodic daytime beauty frame every 480 game minutes (8h)
  return elapsedMin >= 480;
}

const VALID_LIFT_TYPES = new Set<string>(["standard", "express", "service"]);

export function parseTimelapseFrames(raw: unknown): TimelapseFrame[] {
  if (!Array.isArray(raw)) return [];
  const valid: TimelapseFrame[] = [];
  for (const item of raw.slice(0, MAX_TIMELAPSE_FRAMES)) {
    if (!item || typeof item !== "object") continue;
    const f = item as Partial<TimelapseFrame>;
    if (
      !Number.isInteger(f.id) ||
      !Number.isInteger(f.day) ||
      f.day! < 1 ||
      !Number.isFinite(f.timeMinutes) ||
      !Number.isInteger(f.stars) ||
      !Number.isFinite(f.funds) ||
      !Number.isFinite(f.population) ||
      !Number.isFinite(f.efficiency) ||
      !Number.isFinite(f.netCashflow) ||
      !Number.isInteger(f.minFloor) ||
      !Number.isInteger(f.maxFloor) ||
      !Number.isInteger(f.minCol) ||
      !Number.isInteger(f.maxCol) ||
      !Number.isInteger(f.roomCount) ||
      !Number.isInteger(f.liftCount) ||
      typeof f.elevationRle !== "string" ||
      f.elevationRle.length > 4096
    ) {
      continue;
    }
    const minFloor = Math.max(MIN_FLOOR, Math.min(MAX_FLOOR_CAP, f.minFloor!));
    const maxFloor = Math.max(minFloor, Math.min(MAX_FLOOR_CAP, f.maxFloor!));
    const minCol = Math.max(PLOT_LIMITS.minCol, Math.min(PLOT_LIMITS.maxCol, f.minCol!));
    const maxCol = Math.max(minCol, Math.min(PLOT_LIMITS.maxCol, f.maxCol!));
    const lifts: TimelapseLiftTrack[] = Array.isArray(f.lifts)
      ? f.lifts
          .slice(0, 32)
          .filter(
            (l): l is TimelapseLiftTrack =>
              Boolean(l) &&
              typeof l === "object" &&
              Number.isInteger(l.col) &&
              Number.isInteger(l.minFloor) &&
              Number.isInteger(l.maxFloor) &&
              VALID_LIFT_TYPES.has(l.type),
          )
          .map((l) => ({
            col: l.col,
            minFloor: Math.max(MIN_FLOOR, l.minFloor),
            maxFloor: Math.min(MAX_FLOOR_CAP, l.maxFloor),
            type: l.type,
          }))
      : [];

    valid.push({
      id: f.id!,
      day: f.day!,
      timeMinutes: Math.max(0, Math.min(1439, Math.floor(f.timeMinutes!))),
      stars: Math.max(1, Math.min(5, f.stars!)),
      funds: Math.round(f.funds!),
      population: Math.max(0, Math.round(f.population!)),
      efficiency: Math.max(0, Math.min(100, Math.round(f.efficiency!))),
      netCashflow: Math.round(f.netCashflow!),
      minFloor,
      maxFloor,
      minCol,
      maxCol,
      roomCount: Math.max(0, f.roomCount!),
      liftCount: Math.max(0, f.liftCount!),
      elevationRle: f.elevationRle,
      lifts,
    });
  }
  return valid;
}
