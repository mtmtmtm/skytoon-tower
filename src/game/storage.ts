import {
  createInitialContracts,
  getLiftUpgradedStats,
  INITIAL_PLOT_BOUNDS,
  LIFT_DEFS,
  MAX_FLOOR_CAP,
  MIN_FLOOR,
  PLOT_LIMITS,
  ROOM_DEFS,
  SAVE_STORAGE_KEY,
} from "./constants";
import { cellKey } from "./pathfinding";
import { managementSnapshot, readManagement } from "./management";
import { INSPECTION_INTERVALS, TOWER_AWARDS } from "./rctMechanics";
import { getRoomUpgradeCost, getRoomUpgradeMultiplier, RELIC_CATALOG, TECH_TREE } from "./engagement";
import type {
  LiftPolicy,
  LiftShaft,
  LiftZoneMode,
  ManagementContract,
  PlotBounds,
  RoomInstance,
  SaveSlotMeta,
  SerializedTowerState,
} from "./types";

export const SAVE_SLOTS = ["slot-1", "slot-2", "slot-3", "autosave"] as const;
export type SaveSlotId = (typeof SAVE_SLOTS)[number];

const VALID_DIRS = new Set(["n", "s", "e", "w"]);
const VALID_POLICIES = new Set<LiftPolicy>([
  "balanced",
  "up_peak",
  "down_peak",
  "express_mall",
]);
const VALID_ZONES = new Set<LiftZoneMode>(["all", "low", "high", "odd", "even"]);

function getSlotStorageKey(slotId: string): string {
  const normalized = slotId.trim() || "slot-1";
  if (normalized === "slot-1") return SAVE_STORAGE_KEY;
  return `${SAVE_STORAGE_KEY}__${normalized}`;
}

function getDefaultSlotName(slotId: string): string {
  switch (slotId) {
    case "slot-1":
      return "Slot 1";
    case "slot-2":
      return "Slot 2";
    case "slot-3":
      return "Slot 3";
    case "autosave":
      return "Auto-Save";
    default:
      return slotId;
  }
}

function getStorage(): Storage | null {
  try {
    if (typeof globalThis === "undefined") return null;
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    if (
      !storage ||
      typeof storage.getItem !== "function" ||
      typeof storage.setItem !== "function"
    ) {
      return null;
    }
    return storage;
  } catch {
    return null;
  }
}

function isValidContract(value: unknown): value is ManagementContract {
  if (!value || typeof value !== "object") return false;
  const c = value as ManagementContract;
  return (
    typeof c.id === "string" &&
    c.id.length > 0 &&
    typeof c.titleEn === "string" &&
    typeof c.titleZh === "string" &&
    typeof c.descEn === "string" &&
    typeof c.descZh === "string" &&
    Number.isFinite(c.reward) &&
    Number.isFinite(c.progress) &&
    Number.isFinite(c.target) &&
    typeof c.completed === "boolean"
  );
}

/**
 * Serializes a tower state payload to a v4 JSON string.
 */
export function serializeTowerToJson(payload: SerializedTowerState): string {
  const normalized: SerializedTowerState = {
    version: 4,
    ...managementSnapshot(payload),
    name: payload.name,
    savedAt: Number.isFinite(payload.savedAt) ? payload.savedAt : Date.now(),
    funds: payload.funds,
    day: payload.day,
    timeMinutes: payload.timeMinutes,
    stars: payload.stars,
    sandboxMode: payload.sandboxMode,
    treasureFound: payload.treasureFound,
    researchPoints: payload.researchPoints,
    unlockedTechs: payload.unlockedTechs,
    relicInventory: payload.relicInventory,
    earnedAwards: payload.earnedAwards,
    ...(payload.plotBounds ? { plotBounds: payload.plotBounds } : {}),
    rooms: payload.rooms,
    lifts: payload.lifts,
    ...(payload.contracts ? { contracts: payload.contracts } : {}),
  };
  return JSON.stringify(normalized);
}

/**
 * Parses, strictly validates, and migrates a v2 / v3 / v4 tower save JSON string.
 * Enforces room bounds, rotated dimensions, single-car lifts, non-overlapping cells,
 * and restores lift capacity and speed from the saved drive tier and research.
 */
export function parseAndMigrateTowerJson(
  raw: string,
): SerializedTowerState | null {
  if (typeof raw !== "string" || raw.trim().length === 0) return null;

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!data || typeof data !== "object") return null;
  const d = data as SerializedTowerState;
  const earnedAwards = Array.isArray(d.earnedAwards)
    ? [...new Set(d.earnedAwards.filter((id) => TOWER_AWARDS.some((award) => award.id === id)))]
    : undefined;
  const researchPoints = d.researchPoints;
  const unlockedTechs = d.unlockedTechs;
  const relicInventory = d.relicInventory;
  if (researchPoints !== undefined && (!Number.isFinite(researchPoints) || researchPoints < 0)) return null;
  if (unlockedTechs !== undefined && (!Array.isArray(unlockedTechs) ||
    unlockedTechs.some((id) => !TECH_TREE.some((tech) => tech.id === id)) ||
    new Set(unlockedTechs).size !== unlockedTechs.length)) return null;
  if (relicInventory !== undefined && (!Array.isArray(relicInventory) ||
    relicInventory.some((relic) => !relic || typeof relic.id !== "string" || !relic.id ||
      !Object.hasOwn(RELIC_CATALOG, relic.relicId) || !Number.isInteger(relic.foundDay) ||
      relic.foundDay < 1 || relic.foundDay > d.day) ||
    new Set(relicInventory.map(({ id }) => id)).size !== relicInventory.length)) return null;

  if (
    (d.version !== 2 && d.version !== 3 && d.version !== 4) ||
    !Number.isFinite(d.funds) ||
    !Number.isInteger(d.day) ||
    d.day < 1 ||
    !Number.isFinite(d.timeMinutes) ||
    d.timeMinutes < 0 ||
    d.timeMinutes >= 1440 ||
    !Number.isInteger(d.stars) ||
    d.stars < 1 ||
    d.stars > 5 ||
    typeof d.sandboxMode !== "boolean" ||
    !Array.isArray(d.rooms) ||
    !Array.isArray(d.lifts) ||
    d.rooms.length > 2000 ||
    d.lifts.length > 100
  ) {
    return null;
  }

  const ids = new Set<string>();
  const cells = new Set<string>();
  const takeCell = (floor: number, col: number, row: number): boolean => {
    const key = cellKey(floor, col, row);
    if (cells.has(key)) return false;
    cells.add(key);
    return true;
  };

  const rawBounds = d.plotBounds;
  const plotBounds: PlotBounds =
    rawBounds &&
    typeof rawBounds === "object" &&
    [rawBounds.minCol, rawBounds.maxCol, rawBounds.minRow, rawBounds.maxRow].every(
      Number.isInteger,
    ) &&
    rawBounds.minCol >= PLOT_LIMITS.minCol &&
    rawBounds.maxCol <= PLOT_LIMITS.maxCol &&
    rawBounds.minRow >= PLOT_LIMITS.minRow &&
    rawBounds.maxRow <= PLOT_LIMITS.maxRow &&
    rawBounds.minCol <= rawBounds.maxCol &&
    rawBounds.minRow <= rawBounds.maxRow
      ? {
          minCol: rawBounds.minCol,
          maxCol: rawBounds.maxCol,
          minRow: rawBounds.minRow,
          maxRow: rawBounds.maxRow,
        }
      : { ...INITIAL_PLOT_BOUNDS };

  const migratedRooms: RoomInstance[] = [];
  const availableRelics = new Map<string, number>();
  for (const relic of relicInventory ?? []) {
    availableRelics.set(relic.relicId, (availableRelics.get(relic.relicId) ?? 0) + 1);
  }
  for (const r of d.rooms) {
    if (r && (r.type as string) === "utility") continue;
    if (
      !r ||
      typeof r !== "object" ||
      typeof r.id !== "string" ||
      r.id.length === 0 ||
      ids.has(r.id) ||
      !Object.hasOwn(ROOM_DEFS, r.type)
    ) {
      return null;
    }
    ids.add(r.id);

    const def = ROOM_DEFS[r.type];
    const level = r.upgradeLevel;
    if (level !== undefined && level !== 1 && level !== 2 && level !== 3) return null;
    const upgraded = level === 2 || level === 3;
    if (upgraded && !getRoomUpgradeCost({ ...r, upgradeLevel: 1 })) return null;
    if (r.exhibitId !== undefined) {
      if (r.type !== "museum") return null;
      if (r.exhibitId !== null) {
        const remaining = availableRelics.get(r.exhibitId) ?? 0;
        if (remaining < 1) return null;
        availableRelics.set(r.exhibitId, remaining - 1);
      }
    }
    const isLegacy2x2Carpark =
      r.type === "carpark" && r.width === 2 && r.depth === 2 && r.capacity === 4;
    const resolvedWidth = isLegacy2x2Carpark ? 1 : r.width;
    const resolvedDepth = isLegacy2x2Carpark ? 1 : r.depth;
    const dimsMatch =
      isLegacy2x2Carpark ||
      (resolvedWidth === def.width && resolvedDepth === def.depth) ||
      (resolvedWidth === def.depth && resolvedDepth === def.width);

    const allowedCapacities = r.type === "residential"
      ? [def.capacity, 4, 5, 6, 8]
      : r.type === "hotel" ? [def.capacity, 6] : [def.capacity];
    const capacityValid = isLegacy2x2Carpark || allowedCapacities.some(
      (base) => r.capacity === Math.round(base * getRoomUpgradeMultiplier(level)),
    );
    if (
      ![r.floor, r.col, r.row].every(Number.isInteger) ||
      r.floor < def.minFloor ||
      r.floor > def.maxFloor ||
      r.col < plotBounds.minCol ||
      r.row < plotBounds.minRow ||
      !dimsMatch ||
      r.col + resolvedWidth > plotBounds.maxCol + 1 ||
      r.row + resolvedDepth > plotBounds.maxRow + 1 ||
      !VALID_DIRS.has(r.facing) ||
      !capacityValid ||
      ![r.satisfaction, r.dailyRevenue, r.variant].every(Number.isFinite) ||
      r.satisfaction < 0 ||
      r.satisfaction > 100
    ) {
      return null;
    }

    for (let col = r.col; col < r.col + resolvedWidth; col++) {
      for (let row = r.row; row < r.row + resolvedDepth; row++) {
        if (!takeCell(r.floor, col, row)) return null;
      }
    }

    migratedRooms.push({
      ...(r.reliability !== undefined && Number.isFinite(r.reliability) && r.reliability >= 0 && r.reliability <= 100 ? { reliability: r.reliability } : {}),
      ...(typeof r.brokenDown === "boolean" ? { brokenDown: r.brokenDown } : {}),
      id: r.id,
      type: r.type,
      floor: r.floor,
      col: r.col,
      row: r.row,
      width: resolvedWidth,
      depth: resolvedDepth,
      ...(def.heightFloors ? { heightFloors: def.heightFloors } : {}),
      facing: r.facing,
      connected: Boolean(r.connected),
      occupants: 0,
      capacity: upgraded
        ? r.capacity
        : r.type === "residential"
          ? Math.max(4, Math.min(6, Math.round(r.capacity)))
          : def.capacity,
      ...(level !== undefined ? { upgradeLevel: level } : {}),
      ...(r.exhibitId !== undefined ? { exhibitId: r.exhibitId } : {}),
      satisfaction: r.satisfaction,
      dailyRevenue: r.dailyRevenue,
      variant: r.variant,
      ...(r.cleanliness === "clean" || r.cleanliness === "dirty" || r.cleanliness === "infested" ? { cleanliness: r.cleanliness } : {}),
      ...(Number.isFinite(r.dirtySeconds) && r.dirtySeconds! >= 0 ? { dirtySeconds: r.dirtySeconds } : {}),
      ...(typeof r.onFire === "boolean" ? { onFire: r.onFire } : {}),
      ...(Number.isFinite(r.fireProgress) && r.fireProgress! >= 0 ? { fireProgress: r.fireProgress } : {}),
      ...(Number.isFinite(r.metroTrainTimer) && r.metroTrainTimer! >= 0 ? { metroTrainTimer: r.metroTrainTimer } : {}),
      ...(Number.isFinite(r.salePrice) && r.salePrice! > 0 ? { salePrice: r.salePrice } : {}),
      ...(r.rentTier === "low" || r.rentTier === "normal" || r.rentTier === "high" ? { rentTier: r.rentTier } : {}),
      ...(typeof r.vacant === "boolean" ? { vacant: r.vacant } : {}),
      ...(Number.isFinite(r.lowSatSeconds) && r.lowSatSeconds! >= 0 ? { lowSatSeconds: r.lowSatSeconds } : {}),
      ...(Number.isFinite(r.leaseProgress) && r.leaseProgress! >= 0 ? { leaseProgress: r.leaseProgress } : {}),
      ...(Number.isFinite(r.leaseAppeal) && r.leaseAppeal! >= 0 ? { leaseAppeal: r.leaseAppeal } : {}),
      synergyBonus: Number.isFinite(r.synergyBonus) ? r.synergyBonus : 0,
      synergyTags: Array.isArray(r.synergyTags) ? [...r.synergyTags] : [],
    });
  }

  const migratedLifts: LiftShaft[] = [];
  for (const l of d.lifts) {
    if (
      !l ||
      typeof l !== "object" ||
      typeof l.id !== "string" ||
      l.id.length === 0 ||
      ids.has(l.id) ||
      !Object.hasOwn(LIFT_DEFS, l.type) ||
      "cars" in l
    ) {
      return null;
    }
    ids.add(l.id);

    if (
      ![l.col, l.row, l.minFloor, l.maxFloor].every(Number.isInteger) ||
      l.col < plotBounds.minCol ||
      l.row < plotBounds.minRow ||
      l.col > plotBounds.maxCol ||
      l.row > plotBounds.maxRow ||
      l.minFloor < MIN_FLOOR ||
      l.maxFloor > MAX_FLOOR_CAP ||
      l.minFloor >= l.maxFloor ||
      !VALID_DIRS.has(l.doorFacing) ||
      !VALID_POLICIES.has(l.policy) ||
      !l.car ||
      typeof l.car !== "object"
    ) {
      return null;
    }

    const c = l.car;
    if (
      typeof c.id !== "string" ||
      c.id.length === 0 ||
      c.shaftId !== l.id ||
      !Number.isFinite(c.currentFloor) ||
      c.currentFloor < l.minFloor ||
      c.currentFloor > l.maxFloor ||
      !Number.isInteger(c.capacity) ||
      c.capacity < 1 ||
      c.capacity > 20 ||
      !Array.isArray(c.passengerIds) ||
      !c.passengerIds.every((p) => typeof p === "string") ||
      ![
        l.tripsToday,
        l.fullRejectionsToday,
        l.totalWaitSamples,
        l.totalWaitTimeSec,
        l.avgWaitSec,
      ].every((v) => Number.isFinite(v) && v >= 0)
    ) {
      return null;
    }

    for (let floor = l.minFloor; floor <= l.maxFloor; floor++) {
      if (!takeCell(floor, l.col, l.row)) return null;
    }

    const zoneMode: LiftZoneMode =
      l.zoneMode && VALID_ZONES.has(l.zoneMode) ? l.zoneMode : "all";
    const clampedFloor = Math.max(
      l.minFloor,
      Math.min(l.maxFloor, Math.round(c.currentFloor)),
    );

    const liftLevel = l.upgradeLevel === 2 || l.upgradeLevel === 3 ? l.upgradeLevel : 1;
    const stats = getLiftUpgradedStats(l.type, liftLevel, unlockedTechs);
    migratedLifts.push({
      ...(l.reliability !== undefined && Number.isFinite(l.reliability) && l.reliability >= 0 && l.reliability <= 100 ? { reliability: l.reliability } : {}),
      ...(typeof l.brokenDown === "boolean" ? { brokenDown: l.brokenDown } : {}),
      ...(INSPECTION_INTERVALS.some(({ id }) => id === l.inspectionInterval) ? { inspectionInterval: l.inspectionInterval } : {}),
      ...(liftLevel > 1 ? { upgradeLevel: liftLevel } : {}),
      id: l.id,
      type: l.type,
      col: l.col,
      row: l.row,
      doorFacing: l.doorFacing,
      minFloor: l.minFloor,
      maxFloor: l.maxFloor,
      policy: l.policy,
      zoneMode,
      autoSchedule: Boolean(l.autoSchedule),
      bankId: typeof l.bankId === "string" ? l.bankId : undefined,
      utilizationPct: 0,
      speedFloorsPerSec: stats.speedFloorsPerSec,
      tripsToday: l.tripsToday,
      fullRejectionsToday: l.fullRejectionsToday,
      totalWaitSamples: l.totalWaitSamples,
      totalWaitTimeSec: l.totalWaitTimeSec,
      avgWaitSec: l.avgWaitSec,
      car: {
        id: c.id,
        shaftId: l.id,
        currentFloor: clampedFloor,
        targetFloor: null,
        direction: 0,
        doorTimer: 0,
        passengerIds: [],
        capacity: stats.capacity,
        state: "idle",
        isFull: false,
      },
    });
  }

  let contracts: ManagementContract[] | undefined;
  if (Array.isArray(d.contracts) && d.contracts.every(isValidContract)) {
    const definitions = createInitialContracts();
    contracts = d.contracts.map((c) => {
      const current = definitions.find(item => item.id === c.id);
      // Old goals measured people or percentages. Preserve earned rewards,
      // but never treat those old counts as minutes toward a new streak.
      if (!current || c.completed) return { ...c };
      return { ...current, progress: current.target === c.target ? Math.max(0, c.progress) : 0 };
    });
  }

  return {
    version: 4,
    ...readManagement(d),
    ...(typeof d.name === "string" && d.name.trim().length > 0
      ? { name: d.name.trim() }
      : {}),
    ...(typeof d.savedAt === "number" && Number.isFinite(d.savedAt)
      ? { savedAt: d.savedAt }
      : {}),
    funds: d.funds,
    day: d.day,
    timeMinutes: d.timeMinutes,
    stars: d.stars,
    sandboxMode: d.sandboxMode,
    treasureFound: d.treasureFound === true,
    plotBounds,
    rooms: migratedRooms,
    lifts: migratedLifts,
    ...(earnedAwards ? { earnedAwards } : {}),
    ...(researchPoints !== undefined ? { researchPoints } : {}),
    ...(unlockedTechs !== undefined ? { unlockedTechs: [...unlockedTechs] } : {}),
    ...(relicInventory !== undefined ? { relicInventory: relicInventory.map(({ id, relicId, foundDay }) => ({ id, relicId, foundDay })) } : {}),
    ...(contracts ? { contracts } : {}),
  };
}

/**
 * Lists metadata for all valid populated save slots.
 */
export function listSaveSlots(): SaveSlotMeta[] {
  const storage = getStorage();
  if (!storage) return [];

  const metas: SaveSlotMeta[] = [];
  for (const slotId of SAVE_SLOTS) {
    try {
      const raw = storage.getItem(getSlotStorageKey(slotId));
      if (!raw) continue;
      const parsed = parseAndMigrateTowerJson(raw);
      if (!parsed) continue;
      metas.push({
        slotId,
        name: parsed.name || getDefaultSlotName(slotId),
        savedAt: parsed.savedAt ?? 0,
        day: parsed.day,
        stars: parsed.stars,
        funds: parsed.funds,
        roomCount: parsed.rooms.length,
        liftCount: parsed.lifts.length,
      });
    } catch {
      // Ignore unreadable storage entries
    }
  }
  return metas;
}

/**
 * Saves a tower snapshot into a named slot.
 * Slot "slot-1" writes directly to SAVE_STORAGE_KEY for backwards compatibility.
 */
export function saveTowerSlot(
  slotId: string,
  payload: SerializedTowerState,
): boolean {
  const storage = getStorage();
  if (!storage) return false;

  const normalizedSlot = slotId.trim() || "slot-1";
  try {
    const json = serializeTowerToJson({
      ...payload,
      version: 4,
      name: payload.name?.trim() || getDefaultSlotName(normalizedSlot),
      savedAt: Number.isFinite(payload.savedAt) ? payload.savedAt : Date.now(),
    });
    storage.setItem(getSlotStorageKey(normalizedSlot), json);
    return true;
  } catch {
    // Gracefully handle QuotaExceededError or restricted storage access
    return false;
  }
}

/**
 * Loads and migrates a tower snapshot from a named slot.
 */
export function loadTowerSlot(slotId: string): SerializedTowerState | null {
  const storage = getStorage();
  if (!storage) return null;

  const normalizedSlot = slotId.trim() || "slot-1";
  try {
    const raw = storage.getItem(getSlotStorageKey(normalizedSlot));
    if (!raw) return null;
    return parseAndMigrateTowerJson(raw);
  } catch {
    return null;
  }
}

/**
 * Deletes a saved tower slot from localStorage.
 */
export function deleteTowerSlot(slotId: string): void {
  const storage = getStorage();
  if (!storage) return;

  const normalizedSlot = slotId.trim() || "slot-1";
  try {
    if (typeof storage.removeItem === "function") {
      storage.removeItem(getSlotStorageKey(normalizedSlot));
    }
  } catch {
    // Ignore storage removal failures
  }
}
