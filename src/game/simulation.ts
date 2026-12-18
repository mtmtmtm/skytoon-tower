import { contractProgress } from "./contracts";
import { cityDemand, isTeaTime, parkingDemand } from "./city";
import { parkingBayChoices } from "./transitParking";
import { hkRates, hkSiteFromRooms, mtrHeadwayMultiplier } from "./transitHk";
import { scheduledLiftPolicy, shouldHoldIdleCar, compareWaitingPassengers } from "./transitLifts";
import { routingHintsFor } from "./transitRouting";
import type { TransitState } from "./transit";
import {
  DAYS_PER_QUARTER,
  getYearAndQuarter,
  getSeasonForQuarter,
  INITIAL_PLOT_BOUNDS,
  B1_CAR_IN_ROW,
  B1_CAR_OUT_ROW,
  isFootfallLeasedRoom,
  isStaffRole,
  RENT_TIER_META,
  supportsRentTier,
  colToWorldX,
  createInitialVipInspection,
  dirToDelta,
  floorToWorldY,
  formatFloorLabel,
  getDayOfWeek,
  getEfficiencyGrade,
  getRushPhase,
  GRID_COLS,
  isHotelFacilityType,
  isHotelRoomType,
  isWeekendDay,
  LIFT_DOOR_CYCLE_SEC,
  LIFT_DOOR_SLIDE_SEC,
  getLiftUpgradedStats,
  POWER_UTILITY_COST_PER_KW,
  MAX_ACTIVE_PEOPLE,
  ROOM_DEFS,
  rowToWorldZ,
  STAR_REQUIREMENTS,
  TILE_WIDTH,
  TOWER_DEPTH,
} from "./constants";
import {
  EXPEDITION_SITES,
  getRoomUpgradeMultiplier,
  MARKETING_CAMPAIGNS,
  pickTowerPaBroadcast,
  RELIC_CATALOG,
} from "./engagement";
import { computeTowerRating, evaluateTowerAwards, INSPECTION_INTERVALS, isMaintainableRoomType, TOWER_AWARDS } from "./rctMechanics";
import {
  cellKey,
  computeCarRoadPath,
  computeCarExitPath,
  computeRoute,
  doesLiftServeFloor,
  findFloorWalk,
  getLiftDoorCell,
  getLiftServedFloors,
  getMetroConcourseDoor,
  getNextQueueStep,
  getQueuePositions,
  getSkyLobbyFloors,
} from "./pathfinding";
import type {
  CarAgent,
  CarryPropType,
  RouteStep,
  SocialBubbleKind,
  GameMetrics,
  GameNotification,
  GameStoreState,
  LiftPolicy,
  LiftShaft,
  ManagementContract,
  PersonAgent,
  PersonRole,
  PlotBounds,
  RoomInstance,
  RoomType,
  SectorStars,
  SoundEvent,
  TelemetrySample,
  VipInspectionState,
  VisualEffectEvent,
  QuarterlyReport,
  Season,
  TechId,
  WeatherType,
} from "./types";

export function getWeatherForDay(day: number, season: Season): WeatherType {
  if (season === "winter") return "sunny";
  if (season === "summer") return day % 4 === 0 ? "heatwave" : "sunny";
  return day % 4 === 0 ? "rainy" : "sunny";
}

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
  | "telemetryHistory"
  | "contracts"
  | "vipInspection"
  | "visualEffects"
  | "notifications"
  | "lastSoundEvent"
> & Partial<Pick<GameStoreState,
  "city" | "transit" |
  "researchPoints" | "unlockedTechs" | "relicInventory" | "activeExpedition" |
  "activeCampaign" | "paBroadcast" | "paElapsedSec" | "towerRatingScore" | "earnedAwards"
>> & { quarterlyReport?: QuarterlyReport | null; plotBounds?: PlotBounds };

function roomRevenueMultiplier(room: RoomInstance, techs: TechId[]): number {
  let multiplier = getRoomUpgradeMultiplier(room.upgradeLevel);
  if (techs.includes("luxury_hospitality") && (isHotelRoomType(room.type) || room.type === "hotel_restaurant")) multiplier *= 1.2;
  if (techs.includes("architectural_prestige") && (room.synergyBonus ?? 0) > 0) multiplier *= 1.15;
  return multiplier;
}

export type SimulationStepResult = Omit<
  SimulationInputState,
  "speed" | "sandboxMode"
>;

function liftDailyExpense(lift: LiftShaft): number {
  return getLiftUpgradedStats(lift.type, lift.upgradeLevel ?? 1).dailyUpkeep
    + (INSPECTION_INTERVALS.find(({ id }) => id === lift.inspectionInterval)?.costPerDay ?? 0);
}

function computePowerDemandKw(rooms: RoomInstance[], lifts: LiftShaft[]): number {
  let kw = 0;
  for (let i = 0; i < rooms.length; i++) {
    kw += ROOM_DEFS[rooms[i].type].powerDrawKw ?? 0;
  }
  for (let i = 0; i < lifts.length; i++) {
    kw += getLiftUpgradedStats(lifts[i].type, lifts[i].upgradeLevel ?? 1).powerDrawKw;
  }
  return kw;
}

/**
 * Challenging performance-scaled revenue yield:
 * - Happy, well-synergized rooms earn full income.
 * - Unhappy (<75%), noisy, dirty, or un-balanced rooms suffer steep rent withholding while still paying 100% upkeep!
 */
function tenantYieldMultiplier(room: RoomInstance): number {
  const sat = Math.max(0, Math.min(100, room.satisfaction)) / 100;
  let mult = sat >= 0.75 ? sat : Math.pow(sat, 1.85);
  if (isHotelRoomType(room.type) && room.cleanliness === "dirty") {
    mult *= 0.35;
  }
  const synergy = Math.max(0.25, 1 + (room.synergyBonus ?? 0) / 100);
  return mult * synergy;
}

function scoreToStar(score: number): number {
  if (score >= 87) return 5;
  if (score >= 72) return 4;
  if (score >= 52) return 3;
  if (score >= 32) return 2;
  return 1;
}

const MALL_SECTOR_TYPES: ReadonlySet<RoomType> = new Set([
  "mall",
  "foodcourt",
  "stage",
  "cinema",
  "arcade",
  "kid_center",
  "sport_center",
  "ski",
  "museum",
]);

/**
 * Evaluates Hotel, Office, and Mall star ratings independently (0..5★ each)
 * and combines them into a balanced Overall Tower Star (1..5★).
 */
export function computeSectorStars(
  rooms: RoomInstance[],
  avgLiftWaitSec: number,
  floorFootfall: Record<number, number>,
  floorLitter?: Record<number, number>,
): SectorStars {
  // 1. Office Sector ★
  const offices = rooms.filter((r) => r.type === "commercial" && r.connected && !r.vacant);
  let officeScore = 0;
  let office = 0;
  if (offices.length > 0) {
    const scalePts = Math.min(45, offices.length * 9);
    const avgSat = offices.reduce((s, r) => s + r.satisfaction, 0) / offices.length;
    const avgSyn = offices.reduce((s, r) => s + (r.synergyBonus ?? 0), 0) / offices.length;
    const satPts = Math.max(0, Math.min(35, (avgSat / 100) * 35));
    const synPts = Math.max(0, Math.min(10, ((avgSyn + 10) / 30) * 10));
    const waitPts = Math.max(0, Math.min(10, 10 * (1 - Math.max(0, avgLiftWaitSec - 6) / 22)));
    officeScore = Math.round(Math.max(0, Math.min(100, scalePts + satPts + synPts + waitPts)));
    office = scoreToStar(officeScore);
  }

  // 2. Mall Sector ★
  const mallRooms = rooms.filter((r) => MALL_SECTOR_TYPES.has(r.type) && r.connected && !r.vacant);
  let mallScore = 0;
  let mall = 0;
  if (mallRooms.length > 0) {
    const distinctTypes = new Set(mallRooms.map((r) => r.type)).size;
    const scalePts = Math.min(25, mallRooms.length * 5) + Math.min(15, distinctTypes * 5);
    const avgFoot =
      mallRooms.reduce((s, r) => s + (floorFootfall[r.floor] ?? 0), 0) / mallRooms.length;
    const footPts = Math.min(18, (avgFoot / 80) * 18);
    const hasEscalator = rooms.some((r) => r.type === "escalator" && r.connected);
    const hasAtrium = rooms.some((r) => r.type === "atrium");
    const flowPts = (hasEscalator ? 6 : 0) + (hasAtrium ? 6 : 0);
    const avgSat = mallRooms.reduce((s, r) => s + r.satisfaction, 0) / mallRooms.length;
    const satPts = Math.max(0, Math.min(22, (avgSat / 100) * 22));
    const avgLitter = floorLitter
      ? mallRooms.reduce((s, r) => s + (floorLitter[r.floor] ?? 0), 0) / mallRooms.length
      : 0;
    const cleanPts = Math.max(0, Math.min(8, 8 * (1 - avgLitter / 80)));
    mallScore = Math.round(Math.max(0, Math.min(100, scalePts + footPts + flowPts + satPts + cleanPts)));
    mall = scoreToStar(mallScore);
  }

  // 3. Hotel Sector ★
  const hotels = rooms.filter((r) => isHotelRoomType(r.type) && r.connected);
  let hotelScore = 0;
  let hotel = 0;
  if (hotels.length > 0) {
    const hasCounter = rooms.some((r) => r.type === "hotel_counter" && r.connected);
    const hasHousekeeping = rooms.some((r) => r.type === "housekeeping" && r.connected);
    const facilityTypes = new Set(
      rooms.filter((r) => isHotelFacilityType(r.type) && r.connected).map((r) => r.type),
    ).size;
    const scalePts = Math.min(30, hotels.length * 6);
    const infraPts =
      (hasCounter ? 14 : 0) + (hasHousekeeping ? 8 : 0) + Math.min(8, facilityTypes * 4);
    const avgSat = hotels.reduce((s, r) => s + r.satisfaction, 0) / hotels.length;
    const satPts = Math.max(0, Math.min(22, (avgSat / 100) * 22));
    const cleanRatio =
      hotels.filter((r) => (r.cleanliness ?? "clean") === "clean").length / hotels.length;
    const quietRatio =
      hotels.filter((r) => !(r.synergyTags ?? []).includes("noise_penalty")).length / hotels.length;
    const cleanPts = cleanRatio * 12;
    const quietPts = quietRatio * 6;
    hotelScore = Math.round(
      Math.max(0, Math.min(100, scalePts + infraPts + satPts + cleanPts + quietPts)),
    );
    hotel = hasCounter ? scoreToStar(hotelScore) : 1;
  }

  // 4. Overall Tower ★ synthesized from the 3 independent sectors (prevents single-sector cheesing!)
  // At 1★ (before Hotels unlock at 2★), balanced Office + Mall can earn up to 2★; 3★–5★ require all 3 sectors!
  const threeSectorAvg = Math.round((hotel + office + mall) / 3);
  const earlyTwoSectorCap =
    hotel === 0 && office > 0 && mall > 0
      ? Math.min(2, Math.round((office + mall) / 2))
      : 1;
  const overall = Math.max(1, Math.min(5, Math.max(threeSectorAvg, earlyTwoSectorCap)));

  return {
    hotel,
    office,
    mall,
    overall,
    hotelScore,
    officeScore,
    mallScore,
    hotelCount: hotels.length,
    officeCount: offices.length,
    mallCount: mallRooms.length,
  };
}

export const STREET_IN_Z = TOWER_DEPTH / 2 + 4.2,
  STREET_OUT_Z = TOWER_DEPTH / 2 + 5.4,
  RAMP_X = (-GRID_COLS / 2) * TILE_WIDTH - 2.5,
  STREET_START_X = (GRID_COLS / 2) * TILE_WIDTH + 6,
  STREET_END_X = STREET_START_X + 1.5;

const CAR_COLORS = ["#f59e0b", "#3b82f6", "#ef4444", "#10b981", "#8b5cf6", "#ec4899", "#facc15"];
const CAR_STYLES: CarAgent["style"][] = ["sedan", "hatch", "van", "taxi"];

let sequence = 1000;

/**
 * Returns all connected Ground Floor building entrance tiles:
 * every player-built `door` tile on 0F PLUS the primary Ground South `lobby` entrance.
 */
export function getBuildingEntrances(rooms: RoomInstance[]): RoomInstance[] {
  const doors = rooms.filter(
    (r) => r.type === "door" && r.floor === 0 && r.connected,
  );
  const groundLobbies = rooms
    .filter((r) => r.type === "lobby" && r.floor === 0 && r.connected)
    .sort((a, b) => b.row - a.row || Math.abs(a.col - 4) - Math.abs(b.col - 4));
  const primaryLobby = groundLobbies[0];
  if (!primaryLobby) return doors;
  return [...doors, primaryLobby];
}

/**
 * Finds the Ground Floor South Main Entrance Door lobby tile (highest row, closest to col 4)
 * so commuters ALWAYS arrive and leave the tower through a Building Entrance Door!
 */
export function getMainEntranceLobby(rooms: RoomInstance[]): RoomInstance | undefined {
  const groundLobbies = rooms.filter(
    (r) => (r.type === "lobby" || r.type === "door") && r.floor === 0 && r.connected,
  );
  if (!groundLobbies.length) return undefined;
  return groundLobbies.sort(
    (a, b) => b.row - a.row || Math.abs(a.col - 4) - Math.abs(b.col - 4),
  )[0];
}

/** Picks an entrance for arriving (random across doors) or departing (nearest door). */
export function pickBuildingEntrance(
  rooms: RoomInstance[],
  nearCol?: number,
  nearRow?: number,
): RoomInstance | undefined {
  const entrances = getBuildingEntrances(rooms);
  if (entrances.length === 0) return undefined;
  if (entrances.length === 1) return entrances[0];
  if (nearCol !== undefined && nearRow !== undefined) {
    let best = entrances[0];
    let bestDist = Math.hypot(best.col - nearCol, best.row - nearRow);
    for (let i = 1; i < entrances.length; i++) {
      const e = entrances[i];
      const d = Math.hypot(e.col - nearCol, e.row - nearRow);
      if (d < bestDist) {
        best = e;
        bestDist = d;
      }
    }
    return best;
  }
  return entrances[Math.floor(Math.random() * entrances.length)];
}
const entitySession =
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export function nextEntityId(prefix: string): string {
  return `${prefix}-${entitySession}-${++sequence}`;
}

export function createSoundEvent(type: SoundEvent["type"]): SoundEvent {
  return { id: ++sequence, type };
}

export function createVisualEffect(
  kind: VisualEffectEvent["kind"],
  floor: number,
  col: number,
  row: number,
  label?: string,
): VisualEffectEvent {
  return {
    id: ++sequence,
    kind,
    floor,
    col,
    row,
    ...(label !== undefined ? { label } : {}),
  };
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

const WARDROBE: Record<PersonRole, [string[], string[]]> = {
  worker: [
    ["#38bdf8", "#779abd", "#506a9a", "#407e86", "#a5b4cf", "#d2e3ef", "#546383"],
    ["#334155", "#25364e", "#49576a", "#526273", "#273448", "#646c78"],
  ],
  shopper: [
    ["#f472b6", "#fb923c", "#2dd4bf", "#a78bfa", "#facc15", "#60a5fa", "#fb7185"],
    ["#334155", "#395984", "#565087", "#386c67", "#aa7855", "#715365"],
  ],
  resident: [
    ["#83b873", "#dc9867", "#c97869", "#f1c98c", "#aa7776", "#8db3a1", "#d9a782"],
    ["#6d514b", "#98755a", "#665e52", "#585c40", "#9b8069", "#585567"],
  ],
  vip: [["#facc15"], ["#334155"]],
  housekeeper: [["#0d9488"], ["#f472b6"]],
  cleaner: [["#14b8a6"], ["#1e293b"]],
  security_guard: [["#1e3a8a"], ["#0f172a"]],
  firefighter: [["#dc2626"], ["#1e293b"]],
};
const SKIN_COLORS = ["#fde6c4", "#e0ac69", "#c68642"];

export function makePersonAppearance(role: PersonRole, id?: string) {
  const unit = (salt: number) => id ? personHashUnit(id, salt) : Math.random();
  const [shirts, pants] = WARDROBE[role];
  const pick = (colors: string[], salt: number) =>
    colors[Math.min(colors.length - 1, Math.floor(unit(salt) * colors.length))];
  const age = unit(37);
  const bodyScale = role === "shopper" || role === "resident"
    ? age < 0.14 ? 0.72 : age < 0.28 ? 0.88 : age < 0.42 ? 0.94 : 1
    : 0.96 + age * 0.07;
  return {
    shirtColor: pick(shirts, 41),
    pantsColor: pick(pants, 43),
    skinColor: pick(SKIN_COLORS, 47),
    bodyScale,
  };
}

function showSocialBubble(person: PersonAgent, kind: SocialBubbleKind, seconds = 5) {
  person.socialBubble = kind;
  person.socialBubbleTimer = seconds;
}

export function pairWalkers(first: PersonAgent, second: PersonAgent) {
  first.pairId = second.id;
  second.pairId = first.id;
  first.pairOffset = -0.16;
  second.pairOffset = 0.16;
  const pace = Math.min(
    first.walkSpeed ?? getPersonalWalkSpeed(first.role, first.id),
    second.walkSpeed ?? getPersonalWalkSpeed(second.role, second.id),
  );
  first.walkSpeed = second.walkSpeed = pace;
  const bubble = Math.random() < 0.25 ? "laugh" : "chat";
  showSocialBubble(first, bubble);
  showSocialBubble(second, bubble);
}

/** Hermite interpolation with reduced speed through turns and a full stop at the bay. */
export function sampleGarageLane(points: NonNullable<CarAgent["roadPath"]>, fraction: number, parking: boolean, fallbackYaw: number) {
  const last = points.length - 1;
  if (last === 0) {
    const p = points[0];
    return { x: colToWorldX(p.col), y: floorToWorldY(p.floor), z: rowToWorldZ(p.row), rotY: fallbackYaw };
  }
  const scaled = Math.max(0, Math.min(1, fraction)) * last;
  const i = Math.min(last - 1, Math.floor(scaled));
  const a = points[i], b = points[i + 1];
  const isBend = (k: number) => k > 0 && k < last &&
    points[k - 1].floor === points[k].floor && points[k + 1].floor === points[k].floor &&
    points[k - 1].col !== points[k + 1].col && points[k - 1].row !== points[k + 1].row;
  const speed = (k: number) => k === (parking ? last : 0) ? 0 : isBend(k) ? 0.52 : 1;
  const t = scaled - i;
  const s = t + t * (1 - t) * ((speed(i) - 1) * (1 - t) + (1 - speed(i + 1)) * t);
  let dx = b.col - a.col;
  let dz = b.row - a.row;
  let col = a.col + dx * s;
  let row = a.row + dz * s;
  // Round the final quarter tile on either side of a corner inside the road footprint.
  const k = s < 0.5 ? i : i + 1;
  const offset = i + s - k;
  const radius = 0.25;
  if (Math.abs(offset) < radius && isBend(k)) {
    const prev = points[k - 1], c = points[k], next = points[k + 1];
    const v = (offset + radius) / (2 * radius), u = 1 - v;
    col = c.col + radius * (u * u * (prev.col - c.col) + v * v * (next.col - c.col));
    row = c.row + radius * (u * u * (prev.row - c.row) + v * v * (next.row - c.row));
    dx = u * (c.col - prev.col) + v * (next.col - c.col);
    dz = u * (c.row - prev.row) + v * (next.row - c.row);
  }
  return {
    x: colToWorldX(col),
    y: floorToWorldY(a.floor + (b.floor - a.floor) * s),
    z: rowToWorldZ(row),
    rotY: dx || dz ? Math.atan2(-dz, dx) : fallbackYaw,
  };
}

export function getCarParkingSlotPos(room: RoomInstance, _slotIndex: number) {
  const col = room.col;
  const row = room.row;
  const rotationY =
    room.facing === "n"
      ? Math.PI / 2
      : room.facing === "s"
        ? -Math.PI / 2
        : room.facing === "e"
          ? Math.PI
          : 0;
  return {
    x: colToWorldX(col),
    y: floorToWorldY(room.floor),
    z: rowToWorldZ(row),
    rotationY,
    col,
    row,
  };
}

/** Compute per-floor foot traffic score (0..100+) used by prospective tenants deciding whether to open shop. */
export function computeFloorFootfall(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  people: PersonAgent[],
): Record<number, number> {
  const footfall: Record<number, number> = {};
  const floors = new Set<number>([0]);
  const peopleByFloor = new Map<number, number>();
  const activeRoomsByFloor = new Map<number, number>();
  const hasLobbyFloor = new Set<number>();
  const hasMetroPlatformFloor = new Set<number>();
  const hasMetroConcourseFloor = new Set<number>();
  const hasStageFloor = new Set<number>();
  const hasAtriumFloor = new Set<number>();
  let connectedMetroCount = 0;
  const stairsTouchingByFloor = new Map<number, number>();

  for (let i = 0; i < people.length; i++) {
    const f = Math.round(people[i].floor);
    peopleByFloor.set(f, (peopleByFloor.get(f) ?? 0) + 1);
  }
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    floors.add(r.floor);
    if (!r.connected) continue;
    if (r.type === "lobby") hasLobbyFloor.add(r.floor);
    if (r.type === "stage" && !r.brokenDown) {
      hasStageFloor.add(r.floor);
      floors.add(r.floor + 1);
    }
    if (r.type === "atrium") hasAtriumFloor.add(r.floor);
    if (r.type === "metro" && !r.brokenDown) {
      connectedMetroCount++;
      hasMetroPlatformFloor.add(r.floor);
      hasMetroConcourseFloor.add(r.floor + 1);
      floors.add(r.floor + 1);
    }
    if (r.type === "stairs") {
      stairsTouchingByFloor.set(r.floor, (stairsTouchingByFloor.get(r.floor) ?? 0) + 1);
      stairsTouchingByFloor.set(r.floor + 1, (stairsTouchingByFloor.get(r.floor + 1) ?? 0) + 1);
    } else if (r.type === "escalator") {
      stairsTouchingByFloor.set(r.floor, (stairsTouchingByFloor.get(r.floor) ?? 0) + 2.5);
      stairsTouchingByFloor.set(r.floor + 1, (stairsTouchingByFloor.get(r.floor + 1) ?? 0) + 2.5);
      floors.add(r.floor + 1);
    } else if (!r.vacant && !ROOM_DEFS[r.type].walkable && r.type !== "atrium") {
      activeRoomsByFloor.set(r.floor, (activeRoomsByFloor.get(r.floor) ?? 0) + 1);
    }
  }

  for (const f of floors) {
    const peopleOnFloor = peopleByFloor.get(f) ?? 0;
    const activeRooms = activeRoomsByFloor.get(f) ?? 0;
    let servingLifts = 0;
    for (let i = 0; i < lifts.length; i++) {
      if (f >= lifts[i].minFloor && f <= lifts[i].maxFloor) servingLifts++;
    }
    const stairsTouching = stairsTouchingByFloor.get(f) ?? 0;

    let score = peopleOnFloor * 14 + activeRooms * 7 + servingLifts * 7 + stairsTouching * 6;
    if (f === 0) score += 36; // Natural ground-floor street foot traffic
    if (hasLobbyFloor.has(f) && f > 0) score += 20; // Sky lobby transfer footfall
    if (hasStageFloor.has(f)) score += 45; // Live Performing Area draws huge crowd footfall!
    if (hasStageFloor.has(f - 1)) score += 24; // Atrium balcony onlookers on floor above stage!
    if (hasAtriumFloor.has(f)) score += 8; // Open mall atrium prestige boost
    // 2-level Subway Station brings massive footfall across B2 platform, B1 concourse, and lower retail floors!
    if (hasMetroPlatformFloor.has(f)) score += 60;
    if (hasMetroConcourseFloor.has(f)) score += 72;
    if (connectedMetroCount > 0) {
      if (f === 0) score += 48;
      else if (f === 1) score += 28;
      else if (f === 2) score += 16;
    }
    footfall[f] = Math.round(Math.min(100, score));
  }
  return footfall;
}

/** Evaluates how attractive an unleased shop/office/restaurant is to prospective tenants (0..100). */
export function computeLeaseAppeal(
  room: RoomInstance,
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  floorFootfall: Record<number, number>,
): { appeal: number; footfall: number } {
  const footfall = floorFootfall[room.floor] ?? 0;
  if (!room.connected || room.onFire) return { appeal: 0, footfall };

  const tier = room.rentTier ?? "normal";
  const rentBonus = tier === "low" ? 18 : tier === "high" ? -14 : 4;
  const synergyPart = (room.synergyBonus ?? 0) * 0.45;
  const hasLobby = rooms.some(
    (r) => r.floor === room.floor && r.type === "lobby" && r.connected,
  );
  const servingLifts = lifts.filter(
    (l) => room.floor >= l.minFloor && room.floor <= l.maxFloor,
  ).length;

  let appeal: number;
  if (room.type === "commercial") {
    // Offices value lift access, floor activity, window synergy & competitive rent
    const floorBonus = room.floor >= 1 ? 14 : 6;
    appeal = Math.min(44, footfall * 0.72) + floorBonus + servingLifts * 7 + rentBonus + synergyPart;
  } else {
    // Retail shops, food courts, restaurants & cinemas strongly depend on floor foot traffic & floor level
    const floorPref =
      room.floor === 0
        ? 18
        : room.floor <= 2 || hasLobby
          ? 12
          : room.floor >= 5
            ? -14
            : 2;
    appeal = Math.min(58, footfall * 0.92) + floorPref + rentBonus + synergyPart;
  }

  return {
    appeal: Math.round(Math.max(0, Math.min(100, appeal))),
    footfall,
  };
}

function personHashUnit(id: string, salt = 0): number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Murmur3 32-bit avalanche finalizer so sequential IDs spread uniformly across [0, 1)
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

export function getPersonalWalkSpeed(role: PersonRole, id: string): number {
  const u = personHashUnit(id, 17);
  if (role === "firefighter") return 1.2 + u * 0.16; // 1.20..1.36 brisk emergency stride
  if (role === "worker") return 0.92 + u * 0.34; // 0.92..1.26 varied commuter pace
  if (role === "security_guard" || role === "cleaner" || role === "housekeeper") {
    return 0.9 + u * 0.24; // 0.90..1.14 steady staff pace
  }
  if (role === "vip") return 0.84 + u * 0.2; // 0.84..1.04 unhurried confident stroll
  // Shoppers & residents: broad natural spread from relaxed stroll to brisk walk
  return 0.76 + u * 0.42; // 0.76..1.18
}

export function getPersonalLaneOffset(id: string): number {
  const u = personHashUnit(id, 73);
  // 78% naturally keep to the right-hand pedestrian lane (+0.07..+0.29 tiles),
  // 22% wander more freely on the left/inner side (-0.25..+0.06 tiles), avoiding robotic tile-center marching!
  if (u < 0.78) {
    return 0.07 + (u / 0.78) * 0.22;
  }
  return -0.25 + ((u - 0.78) / 0.22) * 0.31;
}

export function makePerson(
  role: PersonRole,
  start: { floor: number; col: number; row: number },
  room: RoomInstance,
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  carId: string | null = null,
  queuePressure?: Map<string, number>,
  timeMinutes = 480,
  pendingHotelRoomId?: string,
  desk?: TransitState["lifts"],
): PersonAgent | null {
  const targetCol = getRoomCenterCol(room),
    targetRow = getRoomCenterRow(room);
  const isStaff = isStaffRole(role);
  const route = computeRoute(
    start.floor,
    start.col,
    start.row,
    room.floor,
    targetCol,
    targetRow,
    rooms,
    lifts,
    queuePressure,
    isStaff,
    desk && routingHintsFor(desk, role, rooms, timeMinutes),
  );
  if (!route) return null;
  const id = nextEntityId("person");
  const appearance = makePersonAppearance(role, id);
  const carryProp: CarryPropType = isStaff ? "none"
    : pendingHotelRoomId ? "suitcase"
    : role === "shopper" ? "bag"
    : role === "worker"
      ? timeMinutes < 600 && timeMinutes >= 330 && personHashUnit(id, 79) < 0.4 ? "coffee" : "briefcase"
      : "none";
  const pace = appearance.bodyScale === 0.72 ? 0.89
    : appearance.bodyScale === 0.94 && (role === "shopper" || role === "resident") ? 0.92
    : appearance.bodyScale === 0.88 ? 0.97 : 1;
  return {
    id,
    role,
    floor: start.floor,
    col: start.col,
    row: start.row,
    targetFloor: room.floor,
    targetCol,
    targetRow,
    homeRoomId: role === "worker" || role === "resident" ? room.id : null,
    profileId: null,
    destinationRoomId: room.id,
    carId,
    state: "walking",
    stress: 0,
    waitSeconds: 0,
    staySeconds: 0,
    ...appearance,
    carryProp,
    pendingHotelRoomId,
    ridingCarId: null,
    waitingShaftId: null,
    queueIndex: -1,
    queueTimestamp: 0,
    rejectedByFullTimer: 0,
    walkSpeed: getPersonalWalkSpeed(role, id) * pace * (carryProp === "coffee" ? 1.07 : 1),
    laneOffset: getPersonalLaneOffset(id),
    route,
  };
}

export function computeMetrics(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  people: PersonAgent[],
  cars: CarAgent[],
  prev?: Pick<GameMetrics, "angryLeaversToday" | "servedToday" | "floorLitter">,
  timeMinutes = 480,
  day = 1,
  stars = 1,
  unlockedTechs: TechId[] = [],
): GameMetrics {
  const floorStats: GameMetrics["floorStats"] = {};
  let bottleneckLiftId: string | null = null;
  let bottleneckFloor: number | null = null;
  let worstQueue = 0;

  // Single O(N) pass over people to aggregate per-floor stats, lift queues, roles & movers
  const floorPeopleCount = new Map<number, number>();
  const floorWaitingCount = new Map<number, number>();
  const floorWaitSum = new Map<number, number>();
  const floorShaftQueues = new Map<number, Map<string, number>>();
  const floors = new Set<number>([0]);

  let workers = 0;
  let residents = 0;
  let activeMovers = 0;

  for (let i = 0; i < rooms.length; i++) {
    floors.add(rooms[i].floor);
  }
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    const f = Math.round(p.floor);
    floors.add(f);
    floorPeopleCount.set(f, (floorPeopleCount.get(f) ?? 0) + 1);
    if (p.role === "worker") workers++;
    else if (p.role === "resident") residents++;
    if (p.state === "riding_lift" || p.state === "walking") activeMovers++;
    if (p.state === "waiting_lift") {
      floorWaitingCount.set(f, (floorWaitingCount.get(f) ?? 0) + 1);
      floorWaitSum.set(f, (floorWaitSum.get(f) ?? 0) + p.waitSeconds);
      let qMap = floorShaftQueues.get(f);
      if (!qMap) {
        qMap = new Map<string, number>();
        floorShaftQueues.set(f, qMap);
      }
      const sid = p.waitingShaftId ?? "";
      const nextCount = (qMap.get(sid) ?? 0) + 1;
      qMap.set(sid, nextCount);
      if (sid && nextCount > worstQueue) {
        worstQueue = nextCount;
        bottleneckLiftId = sid;
        bottleneckFloor = f;
      }
    }
  }

  let maxQueueLength = 0;
  for (const f of floors) {
    const waitingCount = floorWaitingCount.get(f) ?? 0;
    const peopleCount = floorPeopleCount.get(f) ?? 0;
    const qMap = floorShaftQueues.get(f);
    let floorMaxQ = 0;
    if (qMap) {
      for (const c of qMap.values()) {
        if (c > floorMaxQ) floorMaxQ = c;
      }
    }
    if (floorMaxQ > maxQueueLength) maxQueueLength = floorMaxQ;
    const avgWaitSec = waitingCount > 0 ? (floorWaitSum.get(f) ?? 0) / waitingCount : 0;
    floorStats[f] = {
      floor: f,
      waitingCount,
      maxQueueLength: floorMaxQ,
      peopleCount,
      avgWaitSec,
      congestion: Math.min(1, waitingCount / 12 + avgWaitSec / 80),
    };
  }

  // Fallback bottleneck: highest avgWaitSec lift if no active queue
  if (!bottleneckLiftId && lifts.length > 0) {
    let slowest = lifts[0];
    for (let i = 1; i < lifts.length; i++) {
      if (lifts[i].avgWaitSec > slowest.avgWaitSec) slowest = lifts[i];
    }
    if (slowest && slowest.avgWaitSec > 6) {
      bottleneckLiftId = slowest.id;
      bottleneckFloor = Math.max(slowest.minFloor, 0);
    }
  }

  const shoppers = people.length - workers - residents;

  const powerDemandKw = computePowerDemandKw(rooms, lifts);
  const powerSupplyKw = powerDemandKw;
  const powerSatisfaction = 100;
  const powerUtilityCost = Math.round(powerDemandKw * POWER_UTILITY_COST_PER_KW);
  const powerMultiplier = 1;

  const tenants = rooms.filter(
    (r) => !ROOM_DEFS[r.type].walkable,
  );
  const synergyTenants = tenants.filter(
    (r) =>
      r.type !== "carpark" &&
      r.type !== "security" &&
      r.type !== "toilet" &&
      r.type !== "helipad" &&
      r.type !== "housekeeping" &&
      r.type !== "hotel_counter" &&
      r.type !== "medical" &&
      r.type !== "metro" &&
      r.type !== "cathedral" &&
      r.type !== "stairs" &&
      r.type !== "escalator" &&
      r.type !== "atrium",
  );
  const avgSynergyBonus = synergyTenants.length
    ? Math.round(
        synergyTenants.reduce((s, r) => s + (r.synergyBonus ?? 0), 0) /
          synergyTenants.length,
      )
    : 0;
  const disconnectedRooms = tenants.filter((r) => !r.connected).length;

  const samples = lifts.reduce((s, l) => s + l.totalWaitSamples, 0);
  const avgLiftWaitSec = samples
    ? lifts.reduce((s, l) => s + l.totalWaitTimeSec, 0) / samples
    : 0;
  const avgSatisfaction = tenants.length
    ? tenants.reduce((s, r) => s + r.satisfaction, 0) / tenants.length
    : 80;

  const hasConnectedHotelCounter = rooms.some(
    (r) => r.type === "hotel_counter" && r.connected,
  );
  const dailyIncome = rooms.reduce((s, r) => {
    if (r.vacant) return s;
    if (
      r.connected &&
      (r.type === "commercial" ||
        r.type === "residential" ||
        (isHotelRoomType(r.type) &&
          hasConnectedHotelCounter &&
          r.cleanliness !== "infested"))
    ) {
      return (
        s +
        Math.round(
          ROOM_DEFS[r.type].baseRentOrFee *
            tenantYieldMultiplier(r) *
            roomRevenueMultiplier(r, unlockedTechs) *
            powerMultiplier *
            RENT_TIER_META[r.rentTier ?? "normal"].rentMult,
        )
      );
    }
    return (
      s +
      (isHotelRoomType(r.type) &&
      (!hasConnectedHotelCounter || r.cleanliness === "infested")
        ? 0
        : r.dailyRevenue)
    );
  }, 0);

  const dailyExpenses =
    rooms.reduce((s, r) => s + ROOM_DEFS[r.type].dailyUpkeep, 0) +
    lifts.reduce((s, l) => s + liftDailyExpense(l), 0) +
    powerUtilityCost;

  const servedToday = prev?.servedToday ?? 0;
  const elapsedHours = Math.max(1, (timeMinutes % 1440) / 60);
  const throughputPaxPerMin = Math.round(
    servedToday / elapsedHours + activeMovers * 0.65,
  );

  // Factorio-style composite Tower Efficiency Score (0..100)

  const waitPart = 40 * Math.max(0, 1 - avgLiftWaitSec / 30);
  const synergyPart =
    35 *
    Math.min(
      1,
      Math.max(
        0,
        (avgSatisfaction + avgSynergyBonus - disconnectedRooms * 8) / 100,
      ),
    );
  const flowPart = 25 * Math.max(0, 1 - maxQueueLength / 18);
  const efficiencyScore = Math.round(
    Math.max(0, Math.min(100, waitPart + synergyPart + flowPart)),
  );
  const efficiencyGrade = getEfficiencyGrade(efficiencyScore);

  // Classic SimTower progression, calendar, hotel cleanliness & fire emergency telemetry
  const dayOfWeek = getDayOfWeek(day);
  const isWeekend = isWeekendDay(day);
  const towerRating =
    stars >= 5 && rooms.some((r) => r.type === "cathedral" && r.connected);
  const activeFireRoom = rooms.find((r) => r.onFire) ?? null;
  const activeFireRoomId = activeFireRoom?.id ?? null;
  const activeFireFloor = activeFireRoom ? activeFireRoom.floor : null;
  const dirtyHotelCount = rooms.filter(
    (r) => isHotelRoomType(r.type) && r.cleanliness === "dirty",
  ).length;
  const infestedHotelCount = rooms.filter(
    (r) => isHotelRoomType(r.type) && r.cleanliness === "infested",
  ).length;

  const floorFootfall = computeFloorFootfall(rooms, lifts, people);
  const sectorStars = computeSectorStars(rooms, avgLiftWaitSec, floorFootfall, prev?.floorLitter);
  const { year, quarter } = getYearAndQuarter(day);
  const season = getSeasonForQuarter(quarter);
  return {
    year, quarter, season, weather: getWeatherForDay(day, season),
    sectorStars,
    powerUtilityCost,
    vacantRoomCount: rooms.filter((r) => Boolean(r.vacant)).length,
    santaActive: season === "winter" && timeMinutes >= 21 * 60 && timeMinutes < 24 * 60,
    population: people.length,
    workers,
    residents,
    shoppers,
    parkedCars: cars.filter((c) => c.state === "parked").length,
    parkingCapacity: rooms
      .filter((r) => r.type === "carpark")
      .reduce((s, r) => s + r.capacity, 0),
    avgSatisfaction,
    avgLiftWaitSec,
    maxQueueLength,
    fullRejectionsToday: lifts.reduce((s, l) => s + l.fullRejectionsToday, 0),
    angryLeaversToday: prev?.angryLeaversToday ?? 0,
    servedToday,
    dailyIncome,
    dailyExpenses,
    netCashflow: dailyIncome - dailyExpenses,
    powerSupplyKw,
    powerDemandKw,
    powerSatisfaction,
    throughputPaxPerMin,
    avgSynergyBonus,
    efficiencyScore,
    efficiencyGrade,
    disconnectedRooms,
    bottleneckLiftId,
    bottleneckFloor,
    towerRating,
    isWeekend,
    dayOfWeek,
    activeFireRoomId,
    activeFireFloor,
    dirtyHotelCount,
    infestedHotelCount,
    floorFootfall,
    floorLitter: prev?.floorLitter,
    floorStats,
  };
}

const moveToward = (value: number, target: number, distance: number) =>
  value +
  Math.sign(target - value) * Math.min(distance, Math.abs(target - value));

type SimulationPerson = PersonAgent & {
  walkAnchor?: Pick<RouteStep, "col" | "row">;
  corner?: { step: RouteStep; phase: number; lane: number };
  rainShelterDay?: number;
  festivalVisit?: number;
  conferenceReturnId?: string;
  happyHourRoomId?: string;
};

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

function defaultQueueOrder(a: PersonAgent, b: PersonAgent) {
  return (
    a.queueTimestamp - b.queueTimestamp ||
    b.waitSeconds - a.waitSeconds ||
    a.id.localeCompare(b.id)
  );
}

function autoPolicyForPhase(phase: ReturnType<typeof getRushPhase>): LiftPolicy {
  if (phase === "morning_rush") return "up_peak";
  if (phase === "lunch_rush" || phase === "afternoon") return "express_mall";
  if (phase === "evening_rush") return "down_peak";
  return "balanced";
}

export function stepSimulation(
  state: SimulationInputState,
  dtSeconds: number,
): SimulationStepResult {
  const { speed: _speed, sandboxMode: _sandbox, ...unchanged } = state;
  if (state.speed === 0 || !Number.isFinite(dtSeconds) || dtSeconds <= 0)
    return unchanged;

  const dt = Math.min(dtSeconds, 0.25) * state.speed;
  const techs = state.unlockedTechs ?? [];
  const luxuryHospitality = techs.includes("luxury_hospitality");
  const acousticDampening = techs.includes("acoustic_dampening");
  const architecturalPrestige = techs.includes("architectural_prestige");
  const relicInventory = state.relicInventory ?? [];
  let researchPoints = state.researchPoints ?? 25;
  let activeExpedition = state.activeExpedition ?? null;
  let activeCampaign = state.activeCampaign ?? null;
  if (activeCampaign) {
    const remainingSec = activeCampaign.remainingSec - dt;
    activeCampaign = remainingSec > 1e-9 ? { ...activeCampaign, remainingSec } : null;
  }
  const campaign = MARKETING_CAMPAIGNS.find(({ id }) => id === activeCampaign?.id);
  const campaignFootfall = (type: RoomType) =>
    campaign?.targetTypes.includes(type) ? campaign.footfallMult : 1;
  const campaignRevenue = (type: RoomType) =>
    campaign?.targetTypes.includes(type) ? campaign.revenueMult : 1;
  const rooms = state.rooms.map((r) => ({ ...r })),
    lifts = state.lifts.map((l) => ({
      ...l,
      car: {
        ...l.car,
        capacity: techs.includes("smart_dispatch")
          ? getLiftUpgradedStats(l.type, l.upgradeLevel, techs).capacity
          : l.car.capacity,
        passengerIds: [...l.car.passengerIds],
      },
    })),
    people = state.people.map((p: SimulationPerson): SimulationPerson => ({
      ...p,
      route: [...p.route],
      corner: p.corner ? { ...p.corner } : undefined,
    })),
    cars = state.cars.map((c) => ({ ...c }));
  let contracts: ManagementContract[] = (state.contracts ?? []).map((c) => ({
    ...c,
  }));
  let telemetryHistory: TelemetrySample[] = state.telemetryHistory ?? [];
  let vipInspection: VipInspectionState = {
    ...(state.vipInspection ?? createInitialVipInspection()),
  };
  let visualEffects: VisualEffectEvent[] = [
    ...(state.visualEffects ?? []),
  ].slice(-10);

  const pushVisualEffect = (
    kind: VisualEffectEvent["kind"],
    floor: number,
    col: number,
    row: number,
    label?: string,
  ) => {
    visualEffects = [
      ...visualEffects,
      createVisualEffect(kind, floor, col, row, label),
    ].slice(-10);
  };

  const skyLobbyFloors = getSkyLobbyFloors(rooms);
  const securityFloors = rooms
    .filter((r) => r.type === "security" && r.connected)
    .map((r) => r.floor);
  const medicalFloors = rooms
    .filter((r) => r.type === "medical" && r.connected)
    .map((r) => r.floor);
  const connectedToilets = rooms.filter((r) => r.type === "toilet" && r.connected);
  const toiletFloorSet = new Set(connectedToilets.map((r) => r.floor));
  const gardenCells = new Set<string>();
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (r.type === "garden") {
      gardenCells.add(cellKey(r.floor, r.col, r.row));
    }
  }

  const elapsedMinutes = dt * 4;
  let funds = state.funds,
    day = state.day,
    stars = state.stars,
    timeMinutes = state.timeMinutes + elapsedMinutes,
    lastSoundEvent = state.lastSoundEvent,
    notifications = state.notifications;
  let quarterlyReport = state.quarterlyReport ?? null;
  if (activeExpedition && !activeExpedition.ready) {
    const remainingSec = Math.max(0, activeExpedition.remainingSec - dt * (techs.includes("expedition_radar") ? 1.35 : 1));
    activeExpedition = { ...activeExpedition, remainingSec, ready: remainingSec <= 1e-9 };
    if (activeExpedition.ready) {
      activeExpedition.remainingSec = 0;
      const site = EXPEDITION_SITES.find(({ id }) => id === activeExpedition?.siteId);
      notifications = [
        createNotification("success", `The expedition to ${site?.nameEn ?? "the dig site"} has returned. Claim its relic!`, `${site?.nameZh ?? "發掘地點"}的探險隊已返回，快來領取文物！`),
        ...notifications,
      ].slice(0, 12);
    }
  }
  let servedToday = state.metrics.servedToday,
    angryLeaversToday = state.metrics.angryLeaversToday;

  const powerRatio = 1;
  const liftPowerSpeedFactor = techs.includes("maglev_drives") ? 1.25 : 1;

  if (timeMinutes >= 1440) {
    timeMinutes -= 1440;
    day++;
    for (const room of rooms) {
      if (room.connected && !room.vacant && room.capacity > 0 &&
          (room.occupants >= room.capacity * 0.5 || room.satisfaction >= 78)) {
        room.thrivingDays = (room.thrivingDays ?? 0) + 1;
      }
    }
    const completed = getYearAndQuarter(state.day);
    const nextQuarter = getYearAndQuarter(day);
    if (completed.year !== nextQuarter.year || completed.quarter !== nextQuarter.quarter) {
      const income = state.metrics.dailyIncome * DAYS_PER_QUARTER;
      const upkeep = state.metrics.dailyExpenses * DAYS_PER_QUARTER;
      const netProfit = income - upkeep;
      const vacantCount = state.metrics.vacantRoomCount ?? 0;
      const score = state.metrics.avgSatisfaction - vacantCount * 5 + (netProfit < 0 ? -15 : 0);
      quarterlyReport = { ...completed, season: getSeasonForQuarter(completed.quarter), income, upkeep, netProfit, population: state.metrics.population, avgSatisfaction: state.metrics.avgSatisfaction, vacantCount, grade: getEfficiencyGrade(score) };
      notifications = [createNotification("info", `Year ${completed.year} Q${completed.quarter} evaluation report is ready!`, `第 ${completed.year} 年第 ${completed.quarter} 季營運評估報告已出爐！`), ...notifications].slice(0, 12);
    }
    const rentPowerMult = 0.6 + 0.4 * powerRatio;
    const hasCounterForRent = rooms.some(
      (r) => r.type === "hotel_counter" && r.connected,
    );
    const midnightPowerBill = state.metrics.powerUtilityCost ??
      Math.round(computePowerDemandKw(rooms, lifts) * POWER_UTILITY_COST_PER_KW);
    funds +=
      rooms.reduce((sum, r) => {
        const rent =
          r.connected && !r.vacant &&
          (r.type === "commercial" ||
            r.type === "residential" ||
            (isHotelRoomType(r.type) &&
              hasCounterForRent &&
              r.cleanliness !== "infested"))
            ? Math.round(
                ROOM_DEFS[r.type].baseRentOrFee *
                  tenantYieldMultiplier(r) *
                  rentPowerMult *
                  RENT_TIER_META[r.rentTier ?? "normal"].rentMult *
                  roomRevenueMultiplier(r, techs) *
                  campaignRevenue(r.type),
              )
            : 0;
        return sum + rent - ROOM_DEFS[r.type].dailyUpkeep;
      }, 0) -
      lifts.reduce((sum, l) => sum + liftDailyExpense(l), 0) -
      midnightPowerBill;

    for (const r of rooms) r.dailyRevenue = 0;
    for (const l of lifts) {
      l.tripsToday = 0;
      l.fullRejectionsToday = 0;
      // Decay historical wait metrics each new day so optimizing bottlenecks pays off immediately!
      if (l.totalWaitSamples > 6) {
        const factor = 6 / l.totalWaitSamples;
        l.totalWaitSamples = 6;
        l.totalWaitTimeSec *= factor;
        l.avgWaitSec = l.totalWaitTimeSec / l.totalWaitSamples;
      }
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
    lastSoundEvent = createSoundEvent(quarterlyReport !== state.quarterlyReport ? "quarter_report" : "cash");
  }

  const calendar = getYearAndQuarter(day);
  const santaActive = getSeasonForQuarter(calendar.quarter) === "winter" && timeMinutes >= 21 * 60 && timeMinutes < 1440;
  if (santaActive && !state.metrics.santaActive) {
    lastSoundEvent = createSoundEvent("santa_bells");
    notifications = [createNotification("info", "Ho Ho Ho! Santa's sleigh is flying over your tower!", "聖誕老人雪橇飛越天空卡通大樓，全棟住戶滿意度提升！"), ...notifications].slice(0, 12);
  }

  const storm = state.city?.event === "typhoon" || state.city?.event === "rain";
  const weather = storm ? "rainy" : getWeatherForDay(day, getSeasonForQuarter(calendar.quarter));
  const phase = getRushPhase(timeMinutes),
    remove = new Set<string>();
  const roomMap = new Map(rooms.map((r) => [r.id, r])),
    personMap = new Map(people.map((p) => [p.id, p]));

  // Live queue pressure per (shaftId:floor) so newly routed commuters balance across banks
  const queuePressure = new Map<string, number>();
  // Live tile crowd density for corridor throughput drag
  const tileCrowd = new Map<string, number>();
  const walkerDirections = new Map<string, number>();
  const walkersByCell = new Map<string, PersonAgent[]>();
  const tightCells = new Set<string>();
  for (const room of rooms) {
    if (room.type !== "door" && room.type !== "stairs" && room.type !== "escalator") continue;
    for (let col = room.col; col < room.col + room.width; col++) {
      for (let row = room.row; row < room.row + room.depth; row++) {
        tightCells.add(cellKey(room.floor, col, row));
      }
    }
  }
  // O(N) live room targeting counts (replaces repeated O(R*N) people.filter scans)
  const destCountByRoom = new Map<string, number>();
  const pendingHotelCountByRoom = new Map<string, number>();
  const lobbyCells = new Set<string>();
  for (const r of rooms) {
    if (r.type === "lobby") {
      lobbyCells.add(cellKey(r.floor, r.col, r.row));
    }
  }
  for (let i = 0; i < state.people.length; i++) {
    const p: SimulationPerson = state.people[i];
    if (p.destinationRoomId) {
      destCountByRoom.set(p.destinationRoomId, (destCountByRoom.get(p.destinationRoomId) ?? 0) + 1);
    }
    const reservedHotel = p.pendingHotelRoomId ?? p.conferenceReturnId;
    if (reservedHotel) {
      pendingHotelCountByRoom.set(
        reservedHotel,
        (pendingHotelCountByRoom.get(reservedHotel) ?? 0) + 1,
      );
    }
    if (p.state === "waiting_lift" && p.waitingShaftId) {
      const k = `${p.waitingShaftId}:${Math.round(p.floor)}`;
      queuePressure.set(k, (queuePressure.get(k) ?? 0) + 1);
    }
    if (p.state === "walking" || p.state === "leaving" || p.state === "waiting_lift") {
      const ck = cellKey(Math.round(p.floor), Math.round(p.col), Math.round(p.row));
      tileCrowd.set(ck, (tileCrowd.get(ck) ?? 0) + 1);
      const step = p.route[0];
      if (step?.kind === "walk" && p.state !== "waiting_lift") {
        const nearby = walkersByCell.get(ck);
        if (nearby) nearby.push(p);
        else walkersByCell.set(ck, [p]);
        const dx = step.col - (p.walkAnchor?.col ?? p.col);
        const dz = step.row - (p.walkAnchor?.row ?? p.row);
        if (Math.abs(dx) + Math.abs(dz) > 0.01) {
          const direction = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 1 : 2) : (dz > 0 ? 4 : 8);
          walkerDirections.set(ck, (walkerDirections.get(ck) ?? 0) | direction);
        }
      }
    }
  }
  const trackAddedPerson = (person: PersonAgent) => {
    people.push(person);
    personMap.set(person.id, person);
    if (person.destinationRoomId) {
      destCountByRoom.set(
        person.destinationRoomId,
        (destCountByRoom.get(person.destinationRoomId) ?? 0) + 1,
      );
    }
    if (person.pendingHotelRoomId) {
      pendingHotelCountByRoom.set(
        person.pendingHotelRoomId,
        (pendingHotelCountByRoom.get(person.pendingHotelRoomId) ?? 0) + 1,
      );
    }
  };

  let transit = state.transit;
  const desk = transit?.lifts;
  const queueOrder = desk ? (a: PersonAgent, b: PersonAgent) => compareWaitingPassengers(a, b, desk) : defaultQueueOrder;
  function spawnPerson(...args: Parameters<typeof makePerson>) {
    args[7] ??= timeMinutes;
    args[9] = desk;
    return makePerson(...args);
  }

  // Programmable Auto-Schedule for lifts
  for (const shaft of lifts) {
    const scheduled = desk && scheduledLiftPolicy(desk, shaft.id, timeMinutes);
    if (scheduled) shaft.policy = scheduled;
    else if (shaft.autoSchedule) {
      shaft.policy = autoPolicyForPhase(phase);
    }
  }

  function assignTrip(p: PersonAgent, target: RoomInstance | null): boolean {
    let destination: { floor: number; col: number; row: number };
    if (target?.vacant) return false;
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
      const connectedMetro =
        !parking && Math.random() < 0.35
          ? rooms.find((r) => r.type === "metro" && r.connected && !r.brokenDown)
          : undefined;
      if (connectedMetro) {
        const concourseDoor = getMetroConcourseDoor(connectedMetro, rooms);
        destination = concourseDoor
          ? { floor: concourseDoor.floor, col: concourseDoor.col, row: concourseDoor.row }
          : {
              floor: connectedMetro.floor,
              col: getRoomCenterCol(connectedMetro),
              row: getRoomCenterRow(connectedMetro),
            };
      } else {
        const lobby = pickBuildingEntrance(rooms, p.col, p.row);
        const exit = parking ?? lobby;
        if (!exit) return false;
        const exitDelta =
          !parking && exit.type === "door"
            ? dirToDelta(exit.facing)
            : { dCol: 0, dRow: parking ? 0 : 1 };
        destination = {
          floor: exit.floor,
          col: getRoomCenterCol(exit) + exitDelta.dCol * 0.42,
          row: getRoomCenterRow(exit) + exitDelta.dRow * 0.42,
        };
      }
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
      queuePressure,
      p.role === "housekeeper" || p.role === "firefighter",
      desk && routingHintsFor(desk, p.role, rooms, timeMinutes),
    );
    if (!route) return false;
    const prevDest = p.destinationRoomId;
    p.hasTakeaway = p.state === "inside_room" && !!prevDest &&
      roomMap.get(prevDest)?.type === "foodcourt" && !isStaffRole(p.role);
    p.targetFloor = destination.floor;
    p.targetCol = destination.col;
    p.targetRow = destination.row;
    p.destinationRoomId = target?.id ?? null;
    if (prevDest && prevDest !== p.destinationRoomId) {
      destCountByRoom.set(prevDest, Math.max(0, (destCountByRoom.get(prevDest) ?? 1) - 1));
    }
    if (p.destinationRoomId && prevDest !== p.destinationRoomId) {
      destCountByRoom.set(
        p.destinationRoomId,
        (destCountByRoom.get(p.destinationRoomId) ?? 0) + 1,
      );
    }
    const walker: SimulationPerson = p;
    walker.walkAnchor = undefined;
    walker.corner = undefined;
    p.microPauseTimer = 0;
    if (p.pairId) {
      const buddy = personMap.get(p.pairId);
      if (buddy?.pairId === p.id) {
        buddy.pairId = null;
        buddy.pairOffset = 0;
      }
      p.pairId = null;
      p.pairOffset = 0;
    }
    p.route = route;
    p.state = "walking";
    p.waitingShaftId = null;
    p.queueIndex = -1;
    p.waitSeconds = 0;
    return true;
  }

  // Room lifecycle and dispatch: one staff member per target avoids duplicate jobs.
  for (const room of rooms) {
    if (isHotelRoomType(room.type) && room.cleanliness === "dirty") {
      room.dirtySeconds = (room.dirtySeconds ?? 0) + dt * (luxuryHospitality ? 0.6 : 1);
      if (room.dirtySeconds >= 60) {
        room.cleanliness = "infested";
        room.satisfaction = Math.max(0, room.satisfaction - 15);
      }
    }
  }
  const tenantTypes = [
    "commercial",
    "residential",
    "hotel",
    "hotel_single",
    "mall",
    "foodcourt",
    "cinema",
    "museum",
    "gym",
    "pool",
    "conference",
    "hotel_restaurant",
  ];
  if (stars >= 2 && !rooms.some((r) => r.onFire) && Math.random() < 0.00005 * dt) {
    const candidates = rooms.filter((r) => r.connected && tenantTypes.includes(r.type));
    const target = candidates[Math.floor(Math.random() * candidates.length)];
    if (target) {
      target.onFire = true; target.fireProgress = 100;
      lastSoundEvent = createSoundEvent("fire_alarm");
      pushVisualEffect("fire", target.floor, target.col, target.row, "FIRE!");
      notifications = [createNotification("warning", "Fire reported in the tower!", "大樓發生火警！"), ...notifications].slice(0, 12);
    }
  }
  const plotBounds = state.plotBounds ?? INITIAL_PLOT_BOUNDS;
  const activeSecurityCount = rooms.filter((r) => r.type === "security" && r.connected).length;
  const activeHousekeepingCount = rooms.filter((r) => r.type === "housekeeping" && r.connected).length;
  // Security guards only patrol when at least one connected Security Hub exists!
  const targetGuards = activeSecurityCount > 0 ? Math.min(4, activeSecurityCount) : 0;
  const targetCleaners = Math.min(4, 1 + activeHousekeepingCount);
  const currentGuards = people.filter((p) => p.role === "security_guard").length;
  const currentCleaners = people.filter((p) => p.role === "cleaner").length;

  // Persistent Building Staff (Security Guards from Security Hubs & Cleaning Staff patrolling the tower!)
  if (people.length < MAX_ACTIVE_PEOPLE && Math.random() < 0.85 * dt) {
    const patrolSpots = rooms.filter(
      (r) => r.connected && (r.type === "lobby" || r.type === "corridor" || r.type === "toilet" || r.type === "foodcourt" || r.type === "mall"),
    );
    const mainLobby = getMainEntranceLobby(rooms);
    if (patrolSpots.length > 0 && mainLobby) {
      if (currentGuards < targetGuards) {
        const secStation = rooms.find((r) => r.type === "security" && r.connected);
        if (secStation) {
          const dest = patrolSpots[Math.floor(Math.random() * patrolSpots.length)];
          const guard = spawnPerson(
            "security_guard",
            { floor: secStation.floor, col: getRoomCenterCol(secStation), row: getRoomCenterRow(secStation) },
            dest,
            rooms,
            lifts,
            null,
            queuePressure,
          );
          if (guard) {
            trackAddedPerson(guard);
          }
        }
      } else if (currentCleaners < targetCleaners) {
        const hkStation = rooms.find((r) => r.type === "housekeeping" && r.connected) ?? mainLobby;
        const dirtyHotel = rooms.find((r) => isHotelRoomType(r.type) && r.connected && (r.cleanliness === "dirty" || r.cleanliness === "infested"));
        const dest = dirtyHotel ?? patrolSpots[Math.floor(Math.random() * patrolSpots.length)];
        const cleaner = spawnPerson(
          "cleaner",
          { floor: hkStation.floor, col: getRoomCenterCol(hkStation), row: getRoomCenterRow(hkStation) },
          dest,
          rooms,
          lifts,
          null,
          queuePressure,
        );
        if (cleaner) {
          trackAddedPerson(cleaner);
        }
      }
    }
  }

  for (const target of rooms) {
    const role: PersonRole | null = target.onFire ? "firefighter" : isHotelRoomType(target.type) && (target.cleanliness === "dirty" || target.cleanliness === "infested") ? "housekeeper" : null;
    if (!role || people.some((p) => p.role === role && p.destinationRoomId === target.id)) continue;
    for (const station of rooms.filter((r) => r.connected && r.type === (role === "firefighter" ? "security" : "housekeeping"))) {
      const staff = spawnPerson(role, { floor: station.floor, col: getRoomCenterCol(station), row: getRoomCenterRow(station) }, target, rooms, lifts, null, queuePressure);
      if (staff) { people.push(staff); personMap.set(staff.id, staff); break; }
    }
  }
  // 2-Level Subway Station (4×10×2, B2 Train & Platform + B1 Concourse):
  // Docked trains release their passengers at platform pace throughout the stop.
  const metroArrivalRate =
    (timeMinutes >= 420 && timeMinutes < 570) ||
    (timeMinutes >= 720 && timeMinutes < 810) ||
    (timeMinutes >= 1020 && timeMinutes < 1230)
      ? 0.08 // Peak commuter rush trains (~every 12-13s)
      : timeMinutes >= 570 && timeMinutes < 1320
        ? 0.048 // Regular daytime service
        : 0.012; // Occasional late-night train
  for (const metro of rooms) {
    if (metro.type !== "metro") continue;
    if (!metro.connected || metro.brokenDown || metro.floor !== -2) {
      if (metro.metroTrainTimer) metro.metroTrainTimer = Math.max(0, metro.metroTrainTimer - dt);
      metro.metroPendingReleases = 0;
      metro.metroReleaseAccum = 0;
      continue;
    }
    const activeTime = Math.min(dt, metro.metroTrainTimer ?? 0);
    const isMorningPeak = timeMinutes >= 435 && timeMinutes < 570;
    if (activeTime > 0) {
      metro.metroTrainTimer = Math.max(0, (metro.metroTrainTimer ?? 0) - dt);
      metro.metroReleaseAccum = (metro.metroReleaseAccum ?? 0) + activeTime * 4;
    } else {
      metro.metroPendingReleases = 0;
      metro.metroReleaseAccum = 0;
      if (state.city?.event === "strike" || Math.random() >= metroArrivalRate * mtrHeadwayMultiplier(transit?.hk) * dt) continue;
      metro.metroTrainTimer = 7.5;
      metro.metroPendingReleases = 23 + Math.floor(Math.random() * 8);
      const fare = Math.round(ROOM_DEFS.metro.baseRentOrFee * roomRevenueMultiplier(metro, techs));
      funds += fare;
      metro.dailyRevenue += fare;
      lastSoundEvent = createSoundEvent("metro_arrive");
      pushVisualEffect("metro", metro.floor + 1, getRoomCenterCol(metro), getRoomCenterRow(metro), "SUBWAY!");
    }
    const due = Math.min(metro.metroPendingReleases ?? 0, Math.floor((metro.metroReleaseAccum ?? 0) + 1e-9));
    if (due <= 0) {
      if (metro.metroTrainTimer === 0) metro.metroPendingReleases = 0;
      continue;
    }
    metro.metroReleaseAccum = Math.max(0, (metro.metroReleaseAccum ?? 0) - due);
    const surgeCount = Math.min(due, MAX_ACTIVE_PEOPLE - people.length);
    if (surgeCount <= 0) {
      if (metro.metroTrainTimer === 0) metro.metroPendingReleases = 0;
      continue;
    }
    const destinations = rooms.filter(
      (r) =>
        !(state.city?.event === "typhoon" && r.type === "commercial") &&
        r.connected &&
        !r.vacant &&
        !r.onFire &&
        !r.brokenDown &&
        [
          "mall",
          "foodcourt",
          "cinema",
          "museum",
          "commercial",
          "hotel_restaurant",
          "gym",
          "pool",
          "conference",
          "arcade",
          "ski",
          "sport_center",
          "kid_center",
          "stage",
          "hotel_counter",
        ].includes(r.type) &&
        (destCountByRoom.get(r.id) ?? 0) < r.capacity,
    );
    // Passengers exit from the upper B1 Concourse when connected on B1, or fallback to B2 platform!
    const concourseDoor = getMetroConcourseDoor(metro, rooms);
    const exitPoint = concourseDoor
      ? { floor: concourseDoor.floor, col: concourseDoor.col, row: concourseDoor.row }
      : { floor: metro.floor, col: getRoomCenterCol(metro), row: getRoomCenterRow(metro) };
    const officeDests = destinations.filter((r) => r.type === "commercial");
    for (let i = 0; i < surgeCount && destinations.length > 0; i++) {
      const preferOffice = isMorningPeak && officeDests.length > 0 && Math.random() < 0.6;
      const pool = preferOffice ? officeDests : destinations;
      const start = Math.floor(Math.random() * pool.length);
      const stagger = (Math.random() - 0.5) * 0.64;
      for (let j = 0; j < pool.length; j++) {
        const dest = pool[(start + j) % pool.length];
        if ((destCountByRoom.get(dest.id) ?? 0) >= dest.capacity) continue;
        const role = dest.type === "commercial" ? "worker" : "shopper";
        const guest = spawnPerson(role, { ...exitPoint, col: exitPoint.col + stagger }, dest, rooms, lifts, null, queuePressure, timeMinutes);
        if (!guest) continue;
        trackAddedPerson(guest);
        metro.metroPendingReleases = (metro.metroPendingReleases ?? 1) - 1;
        break;
      }
    }
    if (metro.metroTrainTimer === 0) metro.metroPendingReleases = 0;
  }
  if (stars >= 5 && isWeekendDay(day) && Math.random() < 0.008 * dt) {
    const cathedral = rooms.find((r) => r.type === "cathedral" && r.connected);
    const lobby = getMainEntranceLobby(rooms);
    if (cathedral && lobby) {
      const offerings = Math.round(ROOM_DEFS.cathedral.baseRentOrFee * roomRevenueMultiplier(cathedral, techs));
      funds += offerings;
      cathedral.dailyRevenue += offerings;
      lastSoundEvent = createSoundEvent("wedding_bells"); pushVisualEffect("wedding", cathedral.floor, cathedral.col, cathedral.row, "WEDDING!");
      for (let i = 0; i < 5; i++) { const guest = spawnPerson("shopper", lobby, cathedral, rooms, lifts, null, queuePressure); if (guest) { people.push(guest); personMap.set(guest.id, guest); } }
    }
  }

  // Precomputed room pools for O(1) schedule routing inside the walker loop
  const connectedDiningRooms = rooms.filter(
    (r) =>
      r.connected &&
      !r.vacant &&
      !r.onFire &&
      !r.brokenDown &&
      (r.type === "foodcourt" || r.type === "hotel_restaurant"),
  );
  const connectedLunchFallbackRooms = connectedDiningRooms.length
    ? connectedDiningRooms
    : rooms.filter(
        (r) => r.connected && !r.vacant && !r.onFire && r.type === "mall",
      );
  const connectedHotelFacilityPool = rooms.filter(
    (r) => r.connected && isHotelFacilityType(r.type) && !r.onFire && !r.brokenDown,
  );
  const liftMap = new Map(lifts.map((l) => [l.id, l]));

  // Schedule windows (in-game minutes 0..1439)
  const inOfficeLunchWindow = timeMinutes >= 720 && timeMinutes < 810; // 12:00 - 13:30
  const inOfficeLeaveWindow = timeMinutes >= 1040 && timeMinutes < 1170;
  const inHappyHour = timeMinutes >= 1040 && timeMinutes < 1095;
  const inConferenceWindow = timeMinutes >= 600 && timeMinutes < 690;
  const showcase = timeMinutes >= 750 && timeMinutes < 810;
  const concert = timeMinutes >= 1110 && timeMinutes < 1230;
  const festivalVisit = day * 2 + (concert ? 1 : 0);
  const inRestockWindow = timeMinutes >= 330 && timeMinutes < 405;
  const inHotelBreakfastWindow = timeMinutes >= 480 && timeMinutes < 540; // 08:00 - 09:00
  const inHotelCheckoutWindow = timeMinutes >= 480 && timeMinutes < 630; // 08:00 - 10:30
  const inHotelOvernightRest = timeMinutes >= 1140 || timeMinutes < 480; // 19:00 - 08:00
  const inRushWalkWindow =
    (timeMinutes >= 435 && timeMinutes < 570) ||
    inOfficeLunchWindow ||
    (timeMinutes >= 1050 && timeMinutes < 1110);

  const openVenues = new Map<RoomType, RoomInstance[]>();
  const browseCells = new Set<string>();
  for (const room of rooms) {
    if (state.city?.event === "typhoon" && room.type === "commercial") continue;
    if (!room.connected || room.vacant || room.onFire || room.brokenDown) continue;
    if (room.capacity > 0) {
      const pool = openVenues.get(room.type);
      if (pool) pool.push(room);
      else openVenues.set(room.type, [room]);
    }
    if (!inRushWalkWindow && (room.type === "mall" || room.type === "stage" || room.type === "atrium")) {
      for (let col = room.col; col < room.col + room.width; col++) {
        browseCells.add(cellKey(room.floor, col, room.row - 1));
        browseCells.add(cellKey(room.floor, col, room.row + room.depth));
      }
      for (let row = room.row; row < room.row + room.depth; row++) {
        browseCells.add(cellKey(room.floor, room.col - 1, row));
        browseCells.add(cellKey(room.floor, room.col + room.width, row));
      }
    }
  }
  const visitVenue = (p: SimulationPerson, types: RoomType[]) => {
    for (const type of types) {
      const pool = openVenues.get(type);
      if (!pool?.length) continue;
      const start = Math.floor(Math.random() * pool.length);
      for (let i = 0; i < pool.length; i++) {
        const room = pool[(start + i) % pool.length];
        if (p.destinationRoomId !== room.id &&
            (destCountByRoom.get(room.id) ?? 0) < room.capacity && assignTrip(p, room)) return room;
      }
    }
    return undefined;
  };
  const lunchWorkers = new Map<string, PersonAgent[]>();
  if (inOfficeLunchWindow && connectedLunchFallbackRooms.length) {
    for (const p of people) {
      if (p.state !== "inside_room" || p.role !== "worker" || p.lunchDoneDay === day ||
          !p.destinationRoomId || roomMap.get(p.destinationRoomId)?.type !== "commercial") continue;
      const coworkers = lunchWorkers.get(p.destinationRoomId);
      if (coworkers) coworkers.push(p);
      else lunchWorkers.set(p.destinationRoomId, [p]);
    }
  }
  let shelterTrips = 0;
  let festivalTrips = 0;
  const hasFestival = (showcase || concert) && !!openVenues.get("stage")?.length;

  // Advance walkers along each orthogonal tile segment
  for (const p of people) {
    p.rejectedByFullTimer = Math.max(0, p.rejectedByFullTimer - dt);
    if (p.socialBubbleTimer) {
      p.socialBubbleTimer = Math.max(0, p.socialBubbleTimer - dt);
      if (!p.socialBubbleTimer) p.socialBubble = null;
    }
    if (weather === "rainy" && shelterTrips < 6 && Math.abs(p.floor) < 0.01 &&
        (p.state === "leaving" || (p.state === "walking" && !p.destinationRoomId)) &&
        !isStaffRole(p.role) && !p.isVipInspector && p.rainShelterDay !== day) {
      const shelter = visitVenue(p, ["mall", "foodcourt", "cinema"]);
      if (shelter) {
        shelterTrips++;
        p.rainShelterDay = day;
        showSocialBubble(p, shelter.type === "foodcourt" ? "coffee" : "chat");
      }
    }
    const presentRoom = p.destinationRoomId ? roomMap.get(p.destinationRoomId) : undefined;
    if (hasFestival && festivalTrips < 4 && p.festivalVisit !== festivalVisit &&
        (p.state === "walking" || p.state === "inside_room") && presentRoom &&
        (presentRoom.type === "lobby" || presentRoom.type === "atrium" ||
          (p.role === "shopper" && ["mall", "foodcourt", "arcade"].includes(presentRoom.type))) &&
        !isStaffRole(p.role) && !p.isVipInspector && Math.random() < 0.14 * dt &&
        personHashUnit(p.id, 221 + festivalVisit) < 0.35) {
      if (visitVenue(p, ["stage"])) {
        p.festivalVisit = festivalVisit;
        festivalTrips++;
        showSocialBubble(p, "music", 8);
      }
    }
    if (p.state === "inside_room") {
      const currentRoom = p.destinationRoomId
        ? roomMap.get(p.destinationRoomId)
        : undefined;
      // Realistic daily schedules:
      // Office workers stagger lunch and evening departures around their shift.
      // - Hotel travelers rest overnight (19:00-08:00), head to breakfast at 08:00-09:00, and check out cleanly!
      const officeWorker = currentRoom?.type === "commercial" && p.role === "worker";
      const shiftDone = p.shiftEndsAt !== undefined && day * 1440 + timeMinutes >= p.shiftEndsAt;
      if ((officeWorker && state.city?.event === "typhoon") || shiftDone) {
        const flat = p.returnFlatId && roomMap.get(p.returnFlatId);
        const home = flat && flat.connected && !flat.vacant && !flat.onFire ? flat : null;
        if (assignTrip(p, home) || (home && assignTrip(p, null))) {
          p.shiftEndsAt = undefined;
          continue;
        }
      }
      const leaveMin = officeWorker && inOfficeLeaveWindow ? 1040 + personHashUnit(p.id, 53) * 35 : 0;
      const dinnerMin = leaveMin && openVenues.has("hotel_restaurant") &&
        p.crossSectorDoneDay !== day && personHashUnit(p.id, day + 191) < 0.25
        ? 1080 + personHashUnit(p.id, 193) * 75 : 0;
      let stayDrain = dt;
      if (currentRoom && isHotelRoomType(currentRoom.type)) {
        if (inHotelBreakfastWindow && p.breakfastDoneDay !== day) {
          // Stagger hotel guest wake-up across 08:00 - 08:45
          const wakeMin = 480 + personHashUnit(p.id, 91) * 45;
          if (timeMinutes >= wakeMin) {
            stayDrain = dt * 18;
          }
        } else if (inHotelCheckoutWindow) {
          stayDrain = dt * 6;
        } else if (inHotelOvernightRest && !isStaffRole(p.role)) {
          // Guests rest overnight cleanly until morning breakfast instead of vanishing at midnight
          stayDrain = dt * 0.12;
        }
      } else if (currentRoom?.type === "commercial" && p.role === "worker") {
        if (inOfficeLunchWindow && p.lunchDoneDay !== day) {
          // Stagger lunch break departure across 12:00 - 13:00
          const lunchMin = 720 + personHashUnit(p.id, 31) * 60;
          if (timeMinutes >= lunchMin) {
            stayDrain = dt * 22;
          }
        } else if (inOfficeLeaveWindow) {
          // Evening exodus wave peaking right around 17:30 - 18:00
          if (timeMinutes < (dinnerMin || leaveMin)) stayDrain = 0;
          else stayDrain = dt * 24;
        } else if (timeMinutes >= 435 && timeMinutes < 720) {
          // Morning work shift: stay settled at desks until lunch rush
          stayDrain = dt * 0.25;
        } else if (timeMinutes >= 810 && timeMinutes < 1050) {
          // Afternoon work shift: stay settled at desks until 17:30 rush
          stayDrain = dt * 0.25;
        }
      }
      if (currentRoom && isHotelRoomType(currentRoom.type) && p.role === "resident" &&
          inConferenceWindow && p.crossSectorDoneDay !== day && openVenues.has("conference") &&
          personHashUnit(p.id, day + 173) < 0.25) {
        p.crossSectorDoneDay = day;
        if (visitVenue(p, ["conference"])) {
          p.conferenceReturnId = currentRoom.id;
          pendingHotelCountByRoom.set(currentRoom.id, (pendingHotelCountByRoom.get(currentRoom.id) ?? 0) + 1);
          showSocialBubble(p, "chat");
          continue;
        }
      }
      p.staySeconds -= stayDrain;
      if (p.role === "firefighter") {
        // Returned to Security Hub after extinguishing fires -> clock back into station cleanly
        if (currentRoom?.type === "security") {
          if (p.staySeconds <= 0) remove.add(p.id);
          continue;
        }
        if (currentRoom?.onFire) {
          currentRoom.fireProgress = (currentRoom.fireProgress ?? 100) - dt * 26;
          if (currentRoom.fireProgress <= 0) {
            currentRoom.onFire = false; currentRoom.fireProgress = 0;
            lastSoundEvent = createSoundEvent("extinguish");
            pushVisualEffect("clean", currentRoom.floor, currentRoom.col, currentRoom.row, "SAFE!");
            notifications = [createNotification("success", "Fire extinguished.", "火勢已撲滅！"), ...notifications].slice(0, 12);
          } else {
            continue;
          }
        }
        // Respond to any other active fire first, otherwise walk back to the nearest Security Hub!
        const nextFire = rooms.find(
          (r) => r.onFire && r.connected && !people.some((o) => o.id !== p.id && o.role === "firefighter" && o.destinationRoomId === r.id),
        );
        const homeSecurity = rooms
          .filter((r) => r.type === "security" && r.connected)
          .sort((a, b) => Math.abs(a.floor - p.floor) - Math.abs(b.floor - p.floor))[0];
        const nextTarget = nextFire ?? homeSecurity;
        if (nextTarget && assignTrip(p, nextTarget)) {
          p.state = "walking";
        } else {
          remove.add(p.id);
        }
        continue;
      }
      if (p.role === "security_guard" && p.staySeconds <= 0) {
        // Dismiss security guard if all Security Hubs were demolished/disconnected
        if (activeSecurityCount === 0) {
          remove.add(p.id);
          continue;
        }
        // Security guards patrol continuously, respond to active fires, and calm commuters!
        const fireTarget = rooms.find((r) => r.onFire && r.connected);
        if (currentRoom?.onFire) {
          currentRoom.fireProgress = (currentRoom.fireProgress ?? 100) - dt * 18;
          if (currentRoom.fireProgress <= 0) {
            currentRoom.onFire = false;
            currentRoom.fireProgress = 0;
            lastSoundEvent = createSoundEvent("extinguish");
            pushVisualEffect("clean", currentRoom.floor, currentRoom.col, currentRoom.row, "SAFE!");
            notifications = [createNotification("success", "Security Guard extinguished the fire!", "保全人員已撲滅火勢！"), ...notifications].slice(0, 12);
          } else {
            continue;
          }
        }
        const patrolPool = rooms.filter(
          (r) => r.connected && r.id !== currentRoom?.id && (r.type === "lobby" || r.type === "corridor" || r.type === "mall" || r.type === "foodcourt" || r.type === "security"),
        );
        const nextSpot = fireTarget ?? (patrolPool.length ? patrolPool[Math.floor(Math.random() * patrolPool.length)] : null);
        if (nextSpot && assignTrip(p, nextSpot)) {
          p.state = "walking";
        } else {
          p.staySeconds = 5;
        }
        continue;
      }
      if (p.role === "cleaner" && p.staySeconds <= 0) {
        // Cleaning staff clean dirty hotels, tidy corridors/toilets/food courts, and patrol continuously!
        if (currentRoom && isHotelRoomType(currentRoom.type) && currentRoom.cleanliness && currentRoom.cleanliness !== "clean") {
          currentRoom.cleanliness = "clean";
          currentRoom.dirtySeconds = 0;
          currentRoom.satisfaction = Math.min(100, currentRoom.satisfaction + 10);
          lastSoundEvent = createSoundEvent("clean");
          pushVisualEffect("clean", currentRoom.floor, currentRoom.col, currentRoom.row, "CLEAN!");
        } else if (currentRoom && !ROOM_DEFS[currentRoom.type].walkable) {
          currentRoom.satisfaction = Math.min(100, currentRoom.satisfaction + 2);
        }
        const dirtyHotel = rooms.find((r) => isHotelRoomType(r.type) && r.connected && (r.cleanliness === "dirty" || r.cleanliness === "infested"));
        const cleanPool = rooms.filter(
          (r) => r.connected && r.id !== currentRoom?.id && (r.type === "toilet" || r.type === "foodcourt" || r.type === "lobby" || r.type === "corridor" || r.type === "mall"),
        );
        const nextSpot = dirtyHotel ?? (cleanPool.length ? cleanPool[Math.floor(Math.random() * cleanPool.length)] : null);
        if (nextSpot && assignTrip(p, nextSpot)) {
          p.state = "walking";
        } else {
          p.staySeconds = 5;
        }
        continue;
      }
      if (p.role === "housekeeper" && p.staySeconds <= 0) {
        // Returned back inside Housekeeping office -> clock back in cleanly
        if (currentRoom?.type === "housekeeping") {
          remove.add(p.id);
          continue;
        }
        if (currentRoom && isHotelRoomType(currentRoom.type) && currentRoom.cleanliness !== "clean") {
          currentRoom.cleanliness = "clean";
          currentRoom.dirtySeconds = 0;
          currentRoom.satisfaction = Math.min(100, currentRoom.satisfaction + 10);
          lastSoundEvent = createSoundEvent("clean");
          pushVisualEffect("clean", currentRoom.floor, currentRoom.col, currentRoom.row, "CLEAN!");
        }
        // Head to the next unserviced dirty hotel room, or walk all the way back to the Housekeeping room!
        const nextDirty = rooms.find(
          (r) =>
            isHotelRoomType(r.type) &&
            r.connected &&
            (r.cleanliness === "dirty" || r.cleanliness === "infested") &&
            !people.some((o) => o.id !== p.id && o.role === "housekeeper" && o.destinationRoomId === r.id),
        );
        const homeHousekeeping = rooms
          .filter((r) => r.type === "housekeeping" && r.connected)
          .sort((a, b) => Math.abs(a.floor - p.floor) - Math.abs(b.floor - p.floor))[0];
        const nextTarget = nextDirty ?? homeHousekeeping;
        if (nextTarget && assignTrip(p, nextTarget)) {
          p.state = "walking";
        } else {
          remove.add(p.id);
        }
        continue;
      }
      if (p.shiftEndsAt && currentRoom?.id === p.homeRoomId &&
          !(officeWorker && inOfficeLunchWindow && p.lunchDoneDay !== day)) continue;
      if (p.staySeconds <= 0) {
        if (p.returnFlatId && !p.shiftEndsAt) {
          if (p.returnFlatId === currentRoom?.id) {
            remove.add(p.id);
            continue;
          }
          const flat = roomMap.get(p.returnFlatId);
          if (flat?.connected && !flat.vacant && !flat.onFire && assignTrip(p, flat)) continue;
          p.returnFlatId = undefined;
        }
        if (dinnerMin && timeMinutes < dinnerMin) continue;
        if (p.conferenceReturnId) {
          const hotel = roomMap.get(p.conferenceReturnId);
          pendingHotelCountByRoom.set(p.conferenceReturnId, Math.max(0, (pendingHotelCountByRoom.get(p.conferenceReturnId) ?? 1) - 1));
          p.conferenceReturnId = undefined;
          if (hotel?.connected && !hotel.onFire && assignTrip(p, hotel)) continue;
        }
        if (p.happyHourRoomId === currentRoom?.id && p.happyHourRoomId) {
          p.happyHourRoomId = undefined;
          if (!assignTrip(p, null)) p.staySeconds = 8;
          continue;
        }
        // After checking in at the Hotel Counter, route directly to the guest's assigned Hotel Room!
        if (currentRoom?.type === "hotel_counter" && p.pendingHotelRoomId) {
          const targetHotel = roomMap.get(p.pendingHotelRoomId);
          p.pendingHotelRoomId = null;
          if (
            targetHotel &&
            targetHotel.connected &&
            targetHotel.cleanliness !== "infested" && !targetHotel.vacant &&
            !targetHotel.onFire &&
            assignTrip(p, targetHotel)
          ) {
            const checkInFee = Math.round(
              ROOM_DEFS.hotel_counter.baseRentOrFee * (0.65 + 0.35 * powerRatio) *
              roomRevenueMultiplier(currentRoom, techs),
            );
            currentRoom.dailyRevenue += checkInFee;
            funds += checkInFee;
            pushVisualEffect(
              "cash",
              currentRoom.floor,
              getRoomCenterCol(currentRoom),
              getRoomCenterRow(currentRoom),
              "CHECK-IN!",
            );
            continue;
          }
        }

        // 1. Hotel guest finishing morning breakfast -> check out & leave the tower cleanly!
        if (p.hotelCheckoutPending) {
          if (inConferenceWindow && p.crossSectorDoneDay !== day && openVenues.has("conference") &&
              personHashUnit(p.id, day + 173) < 0.25) {
            p.crossSectorDoneDay = day;
            if (visitVenue(p, ["conference"])) {
              showSocialBubble(p, "chat");
              continue;
            }
          }
          p.hotelCheckoutPending = false;
          if (!assignTrip(p, null)) p.staySeconds = 8;
          continue;
        }

        // 2. Office worker finishing lunch break (12:00-15:30) -> return back to their office desk!
        if (
          p.role === "worker" &&
          p.lunchDoneDay === day &&
          p.homeRoomId &&
          currentRoom &&
          currentRoom.id !== p.homeRoomId &&
          timeMinutes >= 720 &&
          timeMinutes < 960
        ) {
          const homeOffice = roomMap.get(p.homeRoomId);
          if (state.city?.event !== "typhoon" && homeOffice && homeOffice.connected && !homeOffice.vacant && !homeOffice.onFire) {
            if (assignTrip(p, homeOffice)) continue;
          }
        }

        // 3. Hotel guest morning breakfast wave (08:00-09:00): eat at restaurant/foodcourt then leave hotel!
        if (
          currentRoom &&
          isHotelRoomType(currentRoom.type) &&
          inHotelBreakfastWindow &&
          p.breakfastDoneDay !== day
        ) {
          p.breakfastDoneDay = day;
          const breakfastTarget = connectedDiningRooms.length
            ? connectedDiningRooms[Math.floor(Math.random() * connectedDiningRooms.length)]
            : null;
          p.hotelCheckoutPending = Boolean(breakfastTarget);
          if (assignTrip(p, breakfastTarget)) {
            currentRoom.cleanliness = "dirty";
            currentRoom.dirtySeconds = 0;
          } else {
            p.hotelCheckoutPending = false;
            p.staySeconds = 8;
          }
          continue;
        }

        // 4. Office worker lunch exodus (12:00-13:30): rush out to foodcourt/restaurant, then return to desk!
        if (
          currentRoom?.type === "commercial" &&
          p.role === "worker" &&
          inOfficeLunchWindow &&
          p.lunchDoneDay !== day &&
          connectedLunchFallbackRooms.length > 0
        ) {
          p.lunchDoneDay = day;
          const lunchSpot =
            connectedLunchFallbackRooms[
              Math.floor(Math.random() * connectedLunchFallbackRooms.length)
            ];
          if (assignTrip(p, lunchSpot)) {
            const coworkers = lunchWorkers.get(currentRoom.id);
            if (coworkers && Math.random() < 0.18 &&
                (destCountByRoom.get(lunchSpot.id) ?? 0) < lunchSpot.capacity) {
              while (coworkers.length) {
                const buddy = coworkers.pop()!;
                if (buddy.state !== "inside_room" || buddy.lunchDoneDay === day) continue;
                if (assignTrip(buddy, lunchSpot)) {
                  buddy.lunchDoneDay = day;
                  pairWalkers(p, buddy);
                }
                break;
              }
            }
            continue;
          }
        }

        // Office workers may stop for dinner or happy hour before heading out.
        if (
          currentRoom?.type === "commercial" &&
          p.role === "worker" &&
          inOfficeLeaveWindow
        ) {
          if (dinnerMin) {
            p.crossSectorDoneDay = day;
            const dinner = visitVenue(p, ["hotel_restaurant"]);
            if (dinner) {
              p.happyHourRoomId = dinner.id;
              showSocialBubble(p, "chat");
              continue;
            }
          }
          // Workers catching up on an already missed departure head straight out.
          if (inHappyHour && timeMinutes < leaveMin + 10 && p.afterWorkDoneDay !== day) {
            p.afterWorkDoneDay = day;
            if (personHashUnit(p.id, day + 197) < 0.4) {
              const stop = visitVenue(p, personHashUnit(p.id, 199) < 0.5
                ? ["foodcourt", "stage"] : ["stage", "foodcourt"]);
              if (stop) {
                p.happyHourRoomId = stop.id;
                showSocialBubble(p, stop.type === "stage" ? "music" : "coffee", 8);
                continue;
              }
            }
          }
          if (!assignTrip(p, null)) p.staySeconds = 8;
          continue;
        }

        const nearbyToilets = connectedToilets.filter(
          (wc) => Math.abs(wc.floor - Math.round(p.floor)) <= 2,
        );
        const wantsToilet =
          currentRoom &&
          currentRoom.type !== "toilet" &&
          currentRoom.type !== "hotel_counter" &&
          nearbyToilets.length > 0 &&
          Math.random() < (currentRoom.type === "foodcourt" || currentRoom.type === "hotel_restaurant" ? 0.32 : 0.18);
        const hotelFacilities =
          currentRoom && isHotelRoomType(currentRoom.type) && !inHotelCheckoutWindow
            ? connectedHotelFacilityPool.filter(
                (r) => (destCountByRoom.get(r.id) ?? 0) < r.capacity,
              )
            : [];
        const wantsHotelFacility =
          currentRoom &&
          isHotelRoomType(currentRoom.type) &&
          !inHotelCheckoutWindow &&
          hotelFacilities.length > 0 &&
          Math.random() < 0.5;
        const next = wantsToilet
          ? nearbyToilets[Math.floor(Math.random() * nearbyToilets.length)]
          : wantsHotelFacility
            ? hotelFacilities[Math.floor(Math.random() * hotelFacilities.length)]
            : null;
        if (!assignTrip(p, next)) p.staySeconds = 10;
        else if (currentRoom && isHotelRoomType(currentRoom.type)) {
          currentRoom.cleanliness = "dirty";
          currentRoom.dirtySeconds = 0;
        }
      }
      continue;
    }
    if (p.state === "riding_lift") continue;
    if (p.state === "waiting_lift") {
      const prevStress = p.stress;
      p.waitSeconds += dt;
      const pf = Math.round(p.floor);
      // Lobby tiles, Security Hubs (within 1 floor: -45%), and same-floor Toilets (-20%) calm waiting stress;
      // waiting beyond 18s escalates impatience faster so people visibly get angry if left waiting too long!
      const inLobby = lobbyCells.has(
        cellKey(pf, Math.round(p.col), Math.round(p.row)),
      );
      const nearSecurity = securityFloors.some((sf) => Math.abs(sf - pf) <= 1);
      const hasFloorToilet = toiletFloorSet.has(pf);
      let stressRate = inLobby ? 1.55 : 2.15;
      if (p.waitSeconds > 18) stressRate *= 1.4;
      if (nearSecurity) stressRate *= 0.55;
      if (hasFloorToilet) stressRate *= 0.8;
      if (medicalFloors.some((mf) => Math.abs(mf - pf) <= 2)) stressRate *= 0.7;
      p.stress = Math.min(100, p.stress + dt * stressRate);

      // Play grumpy sound the moment a waiting commuter crosses into visible anger!
      if (prevStress < 60 && p.stress >= 60) {
        lastSoundEvent = createSoundEvent("angry");
      }

      if (
        p.isVipInspector &&
        vipInspection.active &&
        vipInspection.inspectorId === p.id
      ) {
        vipInspection.observedWaitSec += dt;
        if (vipInspection.observedWaitSec > vipInspection.maxWaitAllowed) {
          const waited = vipInspection.observedWaitSec.toFixed(1);
          vipInspection = {
            ...vipInspection,
            active: false,
            status: "failed",
          };
          notifications = [
            createNotification(
              "warning",
              `VIP Inspector waited ${waited}s — optimize lift queues & try again!`,
              `VIP 評鑑員候梯 ${waited} 秒 — 請優化電梯排隊後再試！`,
            ),
            ...notifications,
          ].slice(0, 12);
          lastSoundEvent = createSoundEvent("angry");
        }
      }
      if ((p.waitSeconds >= 45 || p.stress >= 98) && assignTrip(p, null)) {
        p.state = "leaving";
        p.stress = 100;
        angryLeaversToday++;
        const destRoom = p.homeRoomId ? roomMap.get(p.homeRoomId) : undefined;
        if (destRoom) {
          destRoom.satisfaction = Math.max(20, destRoom.satisfaction - 6);
        }
        pushVisualEffect("full", pf, p.col, p.row, "ANGRY!");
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
          p.role === "housekeeper"
            ? room.type === "housekeeping"
              ? 1.5
              : 4
            : p.role === "firefighter"
              ? room.type === "security"
                ? 1.5
                : 4
              : room.type === "hotel_counter"
            ? 4
            : room.type === "toilet"
              ? 6
              : room.type === "commercial"
                ? 70
                : room.type === "residential"
                  ? 90
                  : room.type === "hotel_single"
                    ? 75
                    : room.type === "hotel"
                      ? 85
                      : room.type === "stage"
                        ? 42
                        : room.type === "cinema" || room.type === "conference" || room.type === "museum"
                          ? 35
                          : isHotelFacilityType(room.type)
                            ? 24
                            : 18;
        if (p.happyHourRoomId === room.id) p.staySeconds = 20 + personHashUnit(p.id, 211) * 15;
        if (room.type === "stage" && p.festivalVisit === festivalVisit) showSocialBubble(p, "music", 10);
        if (!isStaffRole(p.role)) {
          if (isHotelRoomType(room.type)) p.carryProp = "none";
          else if (room.type === "foodcourt") p.carryProp = "coffee";
          else if (room.type === "mall") p.carryProp = "bag";
        }
        p.stress = Math.max(0, p.stress - (room.type === "toilet" || room.type === "stage" ? 25 : 15));
        servedToday++;
        if (room.brokenDown) {
          p.staySeconds = 1;
          p.stress = Math.min(100, p.stress + 25);
          const warning = `Venue on floor ${room.floor} is out of order. Repair it to resume service.`;
          if (!notifications.some(({ messageEn }) => messageEn === warning)) {
            notifications = [createNotification("warning", warning, `${room.floor} 樓的場所設備故障，維修後才能恢復營業。`), ...notifications].slice(0, 12);
          }
        } else if (
          room.type === "mall" ||
          room.type === "foodcourt" ||
          room.type === "arcade" ||
          room.type === "kid_center" ||
          room.type === "stage" ||
          room.type === "gym" ||
          room.type === "hotel_restaurant"
        ) {
          const fee = Math.round(
            ROOM_DEFS[room.type].baseRentOrFee * (room.vacant ? 0 : RENT_TIER_META[room.rentTier ?? "normal"].rentMult) *
            (0.65 + 0.35 * powerRatio) * roomRevenueMultiplier(room, techs) * campaignRevenue(room.type) *
            (room.type === "foodcourt" && room.id === state.city?.cafeId && isTeaTime(timeMinutes) ? 1.25 : 1),
          );
          room.dailyRevenue += fee;
          funds += fee;
        } else if (
          room.type === "cinema" ||
          room.type === "museum" ||
          room.type === "ski" ||
          room.type === "sport_center" ||
          room.type === "pool" ||
          room.type === "conference"
        ) {
          const exhibit = room.type === "museum" && !room.vacant && room.exhibitId ? RELIC_CATALOG[room.exhibitId] : null;
          const donation = exhibit ? exhibit.buzz * 5 : 0;
          const fee = Math.round(
            (ROOM_DEFS[room.type].baseRentOrFee + donation) * (room.vacant ? 0 : RENT_TIER_META[room.rentTier ?? "normal"].rentMult) *
            (0.65 + 0.35 * powerRatio) * roomRevenueMultiplier(room, techs) * campaignRevenue(room.type),
          );
          if (exhibit) researchPoints += exhibit.knowledge * 0.25;
          room.dailyRevenue += fee;
          funds += fee;
          pushVisualEffect(
            "cash",
            room.floor,
            getRoomCenterCol(room),
            getRoomCenterRow(room),
            `+$${fee}`,
          );
        }

        // Resolve VIP Star-Inspection upon reaching destination room
        if (
          p.isVipInspector &&
          vipInspection.active &&
          vipInspection.inspectorId === p.id
        ) {
          if (vipInspection.observedWaitSec <= vipInspection.maxWaitAllowed) {
            vipInspection = {
              ...vipInspection,
              active: false,
              status: "passed",
            };
            const req = STAR_REQUIREMENTS.find(
              (r) => r.star === vipInspection.targetStar,
            );
            if (vipInspection.targetStar > stars && vipInspection.targetStar <= 5) {
              stars = vipInspection.targetStar;
              const bonus = req?.bonusCash ?? 15000;
              funds += bonus;
              notifications = [
                createNotification(
                  "star",
                  `VIP Inspection PASSED! Tower promoted to ${stars}★ (+$${bonus.toLocaleString()})!`,
                  `VIP 星級評鑑通過！大樓榮升 ${stars}★（獎金 +$${bonus.toLocaleString()}）！`,
                ),
                ...notifications,
              ].slice(0, 12);
              pushVisualEffect(
                "vip",
                room.floor,
                getRoomCenterCol(room),
                getRoomCenterRow(room),
                `${stars}★ PASS!`,
              );
            } else {
              const bonus = 10000;
              funds += bonus;
              notifications = [
                createNotification(
                  "star",
                  `VIP Inspection PASSED (waited ${vipInspection.observedWaitSec.toFixed(1)}s)! +$${bonus.toLocaleString()} bonus!`,
                  `VIP 評鑑通過（候梯 ${vipInspection.observedWaitSec.toFixed(1)} 秒）！獲得 +$${bonus.toLocaleString()} 獎金！`,
                ),
                ...notifications,
              ].slice(0, 12);
              pushVisualEffect(
                "vip",
                room.floor,
                getRoomCenterCol(room),
                getRoomCenterRow(room),
                `VIP PASS!`,
              );
            }
            lastSoundEvent = createSoundEvent("star_up");
          } else {
            const waited = vipInspection.observedWaitSec.toFixed(1);
            vipInspection = {
              ...vipInspection,
              active: false,
              status: "failed",
            };
            notifications = [
              createNotification(
                "warning",
                `VIP Inspector waited ${waited}s — optimize lift queues & try again!`,
                `VIP 評鑑員候梯 ${waited} 秒 — 請優化電梯排隊後再試！`,
              ),
              ...notifications,
            ].slice(0, 12);
            lastSoundEvent = createSoundEvent("angry");
          }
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
      if (p.state !== "leaving") p.state = "walking";
      const ck = cellKey(Math.round(p.floor), Math.round(p.col), Math.round(p.row));
      if (gardenCells.has(ck)) p.stress = Math.max(0, p.stress - 16 * dt);
      const crowd = tileCrowd.get(ck) ?? 1;
      const cap = lobbyCells.has(ck) ? 10 : 5;
      const baseSpeed = crowd > cap ? 1.5 : 2.35;
      const personalPace = p.walkSpeed ?? getPersonalWalkSpeed(p.role, p.id);
      const rushBoost =
        inRushWalkWindow && (p.role === "worker" || p.state === "leaving")
          ? 1.12
          : 1;
      const walkSpeed = baseSpeed * personalPace * rushBoost;

      const next = p.route[1];
      const targetCell = cellKey(step.toFloor, Math.round(step.col), Math.round(step.row));
      const narrow = next?.kind !== "walk" || tightCells.has(targetCell);
      const browse = p.role === "shopper" && p.state !== "leaving" && p.destinationRoomId &&
        !inRushWalkWindow && !p.pairId && !narrow;
      if (browse && (p.microPauseTimer ?? 0) > 0) {
        p.microPauseTimer = Math.max(0, p.microPauseTimer! - dt);
        continue;
      }
      if (browse && browseCells.has(ck) && Math.random() < 0.045 * dt) {
        p.microPauseTimer = 0.35 + Math.random() * 0.55;
        continue;
      }
      p.microPauseTimer = 0;

      const anchor = p.walkAnchor ??= { col: Math.round(p.col), row: Math.round(p.row) };
      const dx = step.col - anchor.col;
      const dz = step.row - anchor.row;
      const incomingLength = Math.hypot(dx, dz);
      const ix = incomingLength > 0.01 ? dx / incomingLength : 0;
      const iz = incomingLength > 0.01 ? dz / incomingLength : 0;
      const opposite = Math.abs(ix) >= Math.abs(iz) ? (ix > 0 ? 2 : 1) : (iz > 0 ? 8 : 4);
      const oncoming = ((walkerDirections.get(ck) ?? 0) | (walkerDirections.get(targetCell) ?? 0)) & opposite;
      const buddy = p.pairId ? personMap.get(p.pairId) : undefined;
      if (p.pairId && !buddy) {
        p.pairId = null;
        p.pairOffset = 0;
      }
      const abreast = buddy?.pairId === p.id && buddy.state === "walking" &&
        buddy.floor === p.floor && Math.abs(buddy.col - p.col) + Math.abs(buddy.row - p.row) < 1.2;
      const personalLane = abreast ? (p.pairOffset ?? 0) : (p.laneOffset ?? getPersonalLaneOffset(p.id));
      const lane = oncoming
        ? abreast ? personalLane + 0.14 : Math.min(0.32, Math.max(0.12, personalLane + 0.19))
        : personalLane;
      let distance = dt * walkSpeed;
      // Use start-of-tick positions so following distance is independent of update order.
      // Side-by-side walkers can pass, while a faster walker queues behind a slower one.
      if (incomingLength > 0.01 && !p.corner) {
        const follow = (others: PersonAgent[] | undefined) => {
          if (!others) return;
          for (const other of others) {
            if (other.id === p.id || other.id === p.pairId) continue;
            const ahead = (other.col - p.col) * ix + (other.row - p.row) * iz;
            if (ahead <= 0.001 || ahead >= distance + 0.23) continue;
            const cross = (other.row - anchor.row) * ix - (other.col - anchor.col) * iz;
            if (Math.abs(cross - lane) > 0.19) continue;
            const next = other.route[0];
            if ((next.col - other.col) * ix + (next.row - other.row) * iz <= 0) continue;
            // Predict the leading walker's movement. Treating them as stationary
            // freezes groups that enter the tower together on a single tile.
            const travel = (other.microPauseTimer ?? 0) > 0 ? 0 : dt * baseSpeed * (other.walkSpeed ?? 1);
            const clearance = ahead - 0.23;
            const limit = clearance >= 0 ? travel + clearance : travel * (1 + clearance);
            distance = Math.min(distance, limit);
          }
        };
        follow(walkersByCell.get(ck));
        if (targetCell !== ck) follow(walkersByCell.get(targetCell));
      }
      const remaining = (step.col - p.col) * ix + (step.row - p.row) * iz;
      if (narrow && abreast && (p.pairOffset ?? 0) > 0 && remaining < 0.8) {
        const headway = (buddy.col - p.col) * ix + (buddy.row - p.row) * iz;
        if (headway >= -0.15 && headway < 0.25) distance *= 0.65;
      }

      // Four short chords sample the quadratic between the incoming and outgoing lane tangents.
      const ox = next?.kind === "walk" ? next.col - step.col : 0;
      const oz = next?.kind === "walk" ? next.row - step.row : 0;
      const turn = !narrow && incomingLength >= 0.68 &&
        ((Math.abs(ix) > 0.99 && ox === 0 && Math.abs(oz) >= 0.68) ||
         (Math.abs(iz) > 0.99 && oz === 0 && Math.abs(ox) >= 0.68));
      if (turn) {
        if (p.corner?.step !== step) p.corner = { step, phase: 0, lane };
        const corner = p.corner;
        const ux = Math.sign(ox);
        const uz = Math.sign(oz);
        const startCol = step.col - ix * 0.34 - iz * corner.lane;
        const startRow = step.row - iz * 0.34 + ix * corner.lane;
        const controlCol = step.col - (iz + uz) * corner.lane;
        const controlRow = step.row + (ix + ux) * corner.lane;
        const endCol = step.col + ux * 0.34 - uz * corner.lane;
        const endRow = step.row + uz * 0.34 + ux * corner.lane;
        while (corner.phase <= 4) {
          const t = corner.phase / 4;
          const u = 1 - t;
          const col = u * u * startCol + 2 * u * t * controlCol + t * t * endCol;
          const row = u * u * startRow + 2 * u * t * controlRow + t * t * endRow;
          const gap = Math.hypot(col - p.col, row - p.row);
          if (!movePerson(p, col, row, distance)) break;
          distance -= gap;
          corner.phase++;
        }
        if (corner.phase <= 4) continue;
        p.corner = undefined;
      } else {
        // Hold the lane up to the last quarter tile, then merge at the threshold.
        if (narrow && remaining > 0.250001) {
          const entryCol = step.col - ix * 0.25 - iz * lane;
          const entryRow = step.row - iz * 0.25 + ix * lane;
          const gap = Math.hypot(entryCol - p.col, entryRow - p.row);
          if (!movePerson(p, entryCol, entryRow, distance)) continue;
          distance -= gap;
        }
        const offset = narrow ? 0 : lane;
        if (!movePerson(p, step.col - iz * offset, step.row + ix * offset, distance)) continue;
      }
      p.floor = step.toFloor;
      p.walkAnchor = step;
      p.route.shift();
    } else if (step.kind === "stairs") {
      p.walkAnchor = undefined;
      p.state = "using_stairs";
      const stairPace = step.isEscalator
        ? 1.88 // Smooth motorized Mall Escalator glide (much faster than stairs!)
        : 0.86 + 0.26 * ((p.walkSpeed ?? getPersonalWalkSpeed(p.role, p.id)) - 0.76);
      p.floor = moveToward(p.floor, step.toFloor, dt * 1.1 * stairPace);
      const span = Math.abs(step.toFloor - step.fromFloor) || 1;
      const t = Math.max(
        0,
        Math.min(1, Math.abs(p.floor - step.fromFloor) / span),
      );
      if (step.stairCol !== undefined && step.stairRow !== undefined) {
        if (t < 0.5) {
          movePerson(p, step.stairCol, step.stairRow, dt * 3.2 * stairPace);
        } else {
          movePerson(p, step.col, step.row, dt * 3.2 * stairPace);
        }
      } else {
        movePerson(p, step.col, step.row, dt * 2.4 * stairPace);
      }
      if (p.floor === step.toFloor) {
        p.col = step.col;
        p.row = step.row;
        p.route.shift();
        p.state = p.destinationRoomId ? "walking" : "leaving";
      }
    } else {
      p.walkAnchor = undefined;
      const shaft = step.shaftId ? liftMap.get(step.shaftId) : undefined;
      if (!shaft) {
        assignTrip(p, null);
        continue;
      }
      const door = getLiftDoorCell(shaft, step.fromFloor);
      const approachPace = p.walkSpeed ?? getPersonalWalkSpeed(p.role, p.id);
      if (movePerson(p, door.col, door.row, dt * 2.35 * approachPace)) {
        p.state = "waiting_lift";
        p.waitingShaftId = shaft.id;
        p.queueTimestamp =
          (day * 1440 + timeMinutes) * 60 +
          Number(p.id.split("-").pop() || 0) / 1e6;
        p.queueIndex = -1;
      }
    }
  }

  // Lift bank lookup & pre-indexed waiting queues (O(N) once instead of O(L*N) per shaft)
  const reserved = new Set<string>();
  for (const s of lifts) {
    if (s.car.state !== "doors_open" || s.brokenDown) {
      s.car.boardingIds = [];
      continue;
    }
    for (const id of s.car.boardingIds ?? []) {
      if (personMap.get(id)?.waitingShaftId === s.id) reserved.add(id);
    }
  }
  const waitersByShaft = new Map<string, PersonAgent[]>();
  const waitersByBank = new Map<string, PersonAgent[]>();
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (remove.has(p.id) || p.state !== "waiting_lift" || !p.waitingShaftId) continue;
    let sw = waitersByShaft.get(p.waitingShaftId);
    if (!sw) {
      sw = [];
      waitersByShaft.set(p.waitingShaftId, sw);
    }
    sw.push(p);
    const bank = liftMap.get(p.waitingShaftId)?.bankId ?? p.waitingShaftId;
    let bw = waitersByBank.get(bank);
    if (!bw) {
      bw = [];
      waitersByBank.set(bank, bw);
    }
    bw.push(p);
  }

  // Strictly ONE car per 1x1 lift well; coordinated Lift Banks + true SCAN intermediate pickups
  for (const shaft of lifts) {
    const car = shaft.car;
    const bankKey = shaft.bankId ?? shaft.id;

    car.passengerIds = car.passengerIds.filter(
      (id) => personMap.has(id) && !remove.has(id),
    );
    if (shaft.brokenDown) continue;
    // A sibling has to serve both stops and reconnect to the original onward route.
    function landingLink(p: PersonAgent): RouteStep[] | null {
      const trip = p.route[0];
      const origin = p.waitingShaftId && liftMap.get(p.waitingShaftId);
      if (!origin || trip?.kind !== "lift" || trip.shaftId !== origin.id ||
          trip.fromFloor !== Math.round(p.floor) ||
          !doesLiftServeFloor(shaft, trip.fromFloor, skyLobbyFloors) ||
          !doesLiftServeFloor(shaft, trip.toFloor, skyLobbyFloors)) return null;
      const entry = getLiftDoorCell(shaft, trip.fromFloor);
      const exit = getLiftDoorCell(shaft, trip.toFloor);
      if (!findFloorWalk(p, entry, rooms)) return null;
      return findFloorWalk(exit, getLiftDoorCell(origin, trip.toFloor), rooms);
    }

    const available = (p: PersonAgent) =>
      !remove.has(p.id) && !reserved.has(p.id) && p.state === "waiting_lift" && !!p.waitingShaftId;
    const ownWaiters = () =>
      (waitersByShaft.get(shaft.id) ?? []).filter(
        (p) => available(p) && p.waitingShaftId === shaft.id,
      );
    const bankWaiters = () =>
      (waitersByBank.get(bankKey) ?? []).filter(
        (p) => available(p) && p.waitingShaftId !== shaft.id,
      );
    const deliveries = () =>
      car.passengerIds
        .map((id) => personMap.get(id)?.route[0]?.toFloor)
        .filter((f): f is number => f !== undefined);

    function nextStop(): number | null {
      const destinations = deliveries();
      const currentOwn = ownWaiters().filter((p) => landingLink(p));
      const requests = destinations.length === 0 && currentOwn.length === 0
        ? bankWaiters().filter((p) => landingLink(p))
        : currentOwn;

      // Full cars ONLY visit onboard passenger destinations; non-full cars do TRUE SCAN pickups!
      let choices: number[];
      if (car.passengerIds.length >= car.capacity) {
        choices = destinations;
      } else if (destinations.length) {
        const travelDir =
          car.direction || Math.sign(destinations[0] - car.currentFloor);
        const sameDirRequests = currentOwn
          .filter((p) => {
            const pf = Math.round(p.floor);
            const to = p.route[0]?.toFloor;
            if (
              to === undefined ||
              !doesLiftServeFloor(shaft, pf, skyLobbyFloors)
            )
              return false;
            return (
              Math.sign(pf - car.currentFloor) === travelDir &&
              Math.sign(to - pf) === travelDir
            );
          })
          .map((p) => Math.round(p.floor));
        choices = [...destinations, ...sameDirRequests];
      } else {
        choices = requests.map((p) => Math.round(p.floor));
      }

      if (!choices.length) {
        if (shaft.policy === "balanced" || (shouldHoldIdleCar(desk) && (timeMinutes < 360 || timeMinutes >= 1320))) return null;
        const desired = shaft.policy === "down_peak" ? shaft.maxFloor : 0;
        const stops = getLiftServedFloors(shaft, skyLobbyFloors);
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
      car.velocity = 0;
      car.state = "doors_open";
      car.doorTimer = LIFT_DOOR_CYCLE_SEC;
      car.boardingIds = [];
      shaft.tripsToday++;
      for (const id of [...car.passengerIds]) {
        const p = personMap.get(id)!;
        if (p.route[0]?.toFloor === floor) {
          p.route.shift();
          p.floor = floor;
          // Start inside the lift cabin and walk smoothly out through the open doors onto the corridor landing!
          p.col = shaft.col;
          p.row = shaft.row;
          p.route.unshift({
            kind: "walk",
            fromFloor: floor,
            toFloor: floor,
            col: door.col,
            row: door.row,
          });
          p.state = "walking";
          p.ridingCarId = null;
          p.waitingShaftId = null;
          p.queueIndex = -1;
          car.passengerIds = car.passengerIds.filter((x) => x !== id);
        }
      }

      // Own queue first (strict FIFO), then assist overflow waiters from same Lift Bank
      const ownQ = ownWaiters()
        .filter((p) => Math.round(p.floor) === floor)
        .sort(queueOrder);
      const bankExtraQ = bankWaiters()
        .filter((p) => Math.round(p.floor) === floor)
        .sort(queueOrder);
      const onboard = deliveries();
      let direction = onboard.length ? Math.sign(onboard[0] - floor) : 0;
      let hadFullRejection = false;
      for (const p of [...ownQ, ...bankExtraQ]) {
        const link = landingLink(p);
        if (!link) continue;
        const to = p.route[0].toFloor;
        if (car.passengerIds.length + car.boardingIds.length >= car.capacity) {
          if (p.waitingShaftId === shaft.id) {
            p.rejectedByFullTimer = 2.5;
            p.stress = Math.min(100, p.stress + 6);
            shaft.fullRejectionsToday++;
            hadFullRejection = true;
          }
          continue;
        }
        if (direction && Math.sign(to - floor) !== direction) continue;
        direction = Math.sign(to - floor);
        if (p.waitingShaftId !== shaft.id) {
          const exit = getLiftDoorCell(shaft, to);
          p.route.splice(0, 1, { ...p.route[0], shaftId: shaft.id, col: exit.col, row: exit.row }, ...link);
          p.waitingShaftId = shaft.id;
        }
        reserved.add(p.id);
        car.boardingIds.push(p.id);
        p.queueIndex = -1;
      }
      car.direction = direction as -1 | 0 | 1;
      if (hadFullRejection) {
        lastSoundEvent = createSoundEvent("lift_full");
        pushVisualEffect("full", floor, door.col, door.row, "FULL!");
      } else if (
        lastSoundEvent?.type !== "star_up" &&
        lastSoundEvent?.type !== "contract" &&
        lastSoundEvent?.type !== "vip"
      ) {
        lastSoundEvent = createSoundEvent("lift_ding");
      }
    }

    if (car.state === "moving" && car.targetFloor !== null) {
      const interval = shaft.inspectionInterval ?? "standard";
      const inspection = INSPECTION_INTERVALS.find(({ id }) => id === interval)!;
      shaft.reliability = Math.max(0, (shaft.reliability ?? 100) - dt * 0.025 * inspection.wearMult);
      if (interval !== "frequent" && shaft.reliability <= 18 && Math.random() < 0.016 * dt) {
        shaft.brokenDown = true;
        car.velocity = 0;
        notifications = [createNotification("warning", "A lift has broken down. Repair it to resume service.", "升降機故障，維修後才能恢復運作。"), ...notifications].slice(0, 12);
        continue;
      }
      const maxSpeed = shaft.speedFloorsPerSec * liftPowerSpeedFactor;
      const diff = car.targetFloor - car.currentFloor;
      const dist = Math.abs(diff);
      const travelSign = Math.sign(diff) as -1 | 0 | 1;

      // Solve for the fastest end velocity still able to stop at the landing:
      // (v0 + v1) * dt / 2 + v1^2 / (2 * brake) <= remaining distance.
      // Small steps keep acceleration consistent across the 1x, 2x and 4x modes.
      const accel = maxSpeed * 2.1;
      const brake = maxSpeed * 1.95;
      let speed = Math.max(0, (car.velocity ?? travelSign * maxSpeed) * travelSign);
      let remaining = dist;
      for (let time = dt; time > 1e-8 && remaining > 1e-5;) {
        const h = Math.min(time, 1 / 30);
        const half = 0.5 * brake * h;
        const limit = Math.sqrt(Math.max(0, half * half + brake * (2 * remaining - speed * h))) - half;
        const nextSpeed = Math.max(0, speed - brake * h, Math.min(maxSpeed, speed + accel * h, limit));
        remaining -= (speed + nextSpeed) * 0.5 * h;
        speed = nextSpeed;
        time -= h;
      }
      if (remaining <= 1e-5) {
        car.currentFloor = car.targetFloor;
        openDoors();
      } else {
        car.currentFloor = car.targetFloor - remaining * travelSign;
        car.velocity = speed * travelSign;
      }
    } else if (car.state === "doors_open") {
      car.velocity = 0;
      car.doorTimer = Math.max(0, car.doorTimer - dt);
      // Reserve seats in FIFO order but count a passenger only after they reach the door.
      // Keep the cabin stopped until the last commuter has walked in from the landing.
      if (car.boardingIds?.length && car.doorTimer <= LIFT_DOOR_CYCLE_SEC - LIFT_DOOR_SLIDE_SEC) {
        const door = getLiftDoorCell(shaft, car.currentFloor);
        const approaching: string[] = [];
        for (const id of car.boardingIds) {
          const p = personMap.get(id);
          if (!p || remove.has(id) || p.state !== "waiting_lift" || p.waitingShaftId !== shaft.id ||
              p.floor !== door.floor || !landingLink(p) || car.passengerIds.length >= car.capacity) {
            reserved.delete(id);
            continue;
          }
          if (Math.hypot(door.col - p.col, door.row - p.row) > 0.41) {
            const next = getNextQueueStep(p.floor, p.col, p.row, door.col, door.row, rooms)!;
            movePerson(p, next.col, next.row, dt * 2.35 * (p.walkSpeed ?? getPersonalWalkSpeed(p.role, id)));
            approaching.push(id);
            continue;
          }
          if (approaching.length) {
            approaching.push(id);
            continue;
          }
          car.passengerIds.push(id);
          p.state = "riding_lift";
          p.ridingCarId = car.id;
          p.waitingShaftId = null;
          shaft.totalWaitSamples++;
          shaft.totalWaitTimeSec += p.waitSeconds;
          shaft.avgWaitSec = shaft.totalWaitTimeSec / shaft.totalWaitSamples;
          p.waitSeconds = 0;
        }
        car.boardingIds = approaching;
        car.doorTimer = Math.max(0.9, car.doorTimer);
      }
      if (car.doorTimer === 0) car.state = "idle";
    }
    if (car.state === "idle") {
      car.velocity = 0;
      const target = nextStop();
      if (target !== null) {
        if (Math.abs(target - car.currentFloor) < 0.01) openDoors();
        else {
          car.targetFloor = target;
          car.direction = Math.sign(target - car.currentFloor) as -1 | 1;
          car.velocity = 0; // Start from rest for smooth elevator launch inertia!
          car.state = "moving";
        }
      } else car.direction = 0;
    }

    car.isFull = car.passengerIds.length >= car.capacity;
    // Rolling utilization % (blend of instantaneous load/activity)
    const activeLoad =
      car.state === "idle"
        ? 0
        : Math.max(25, Math.round((car.passengerIds.length / Math.max(1, car.capacity)) * 100));
    shaft.utilizationPct = Math.round(
      (shaft.utilizationPct ?? 0) * 0.94 + activeLoad * 0.06,
    );

    for (const id of car.passengerIds) {
      const p = personMap.get(id)!;
      p.floor = car.currentFloor;
      if (car.state === "doors_open") {
        // Animate boarding commuters walking smoothly from the corridor doorway into the lift cabin!
        movePerson(p, shaft.col, shaft.row, dt * 2.8);
      } else {
        p.col = shaft.col;
        p.row = shaft.row;
      }
    }

    const remainingOwn = ownWaiters();
    const queueByFloor = new Map<number, PersonAgent[]>();
    for (let i = 0; i < remainingOwn.length; i++) {
      const p = remainingOwn[i];
      const f = Math.round(p.floor);
      let list = queueByFloor.get(f);
      if (!list) {
        list = [];
        queueByFloor.set(f, list);
      }
      list.push(p);
    }
    for (const [floor, queue] of queueByFloor) {
      queue.sort(queueOrder);
      const positions = getQueuePositions(shaft, floor, rooms, queue.length);
      for (let i = 0; i < queue.length; i++) {
        const p = queue[i];
        p.queueIndex = i;
        const pos = positions[i];
        if (!pos) continue;
        p.queueYaw = pos.yaw;
        if (Math.hypot(pos.col - p.col, pos.row - p.row) < 0.01) continue;
        const next = getNextQueueStep(
          floor,
          Math.round(p.col),
          Math.round(p.row),
          pos.col,
          pos.row,
          rooms,
        );
        if (next) {
          const pace = p.walkSpeed ?? getPersonalWalkSpeed(p.role, p.id);
          movePerson(p, next.col, next.row, dt * 2.35 * pace);
        }
      }
    }
  }

  // Security guards gently calm walking/patrolling commuters (floor-indexed O(N) instead of O(G*N))
  const guards = people.filter((p) => p.role === "security_guard");
  if (guards.length > 0) {
    const guardFloors = new Set(guards.map((g) => Math.round(g.floor)));
    for (let i = 0; i < people.length; i++) {
      const other = people[i];
      if (other.stress <= 0 || other.state === "waiting_lift") continue;
      const of = Math.round(other.floor);
      if (!guardFloors.has(of)) continue;
      for (let g = 0; g < guards.length; g++) {
        const guard = guards[g];
        if (
          other.id !== guard.id &&
          Math.round(guard.floor) === of &&
          Math.hypot(other.col - guard.col, other.row - guard.row) <= 2.2
        ) {
          other.stress = Math.max(0, other.stress - 2.5 * dt);
        }
      }
    }
  }

  // Road/ramp car movement (follows real 2D connected basement roads from two-tile B1 West Car Gate!)
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const pitMinX = colToWorldX(plotBounds.minCol) - TILE_WIDTH / 2;
  const rampCenterX = pitMinX - TILE_WIDTH - 0.85;
  const rampInX = rampCenterX + TILE_WIDTH * 0.5;   // East lane of dual outdoor ramp = IN (descending)
  const rampOutX = rampCenterX - TILE_WIDTH * 0.5;  // West lane of dual outdoor ramp = OUT (ascending)
  const gateWorldZ = rowToWorldZ(B1_CAR_IN_ROW);
  const exitWorldZ = rowToWorldZ(B1_CAR_OUT_ROW);
  const curbEntrance = cars.some((car) => car.state === "curb_dropoff")
    ? getMainEntranceLobby(rooms)
    : undefined;
  const streetSpeed = (STREET_START_X - rampInX) / 4.2;
  const curbExitX = -STREET_START_X;
  for (const car of cars) {
    if (car.state === "curb_dropoff") {
      const curbX = curbEntrance ? colToWorldX(getRoomCenterCol(curbEntrance)) : curbExitX;
      const dropping = !car.curbDropped && curbEntrance;
      const curbSpeed = dropping ? Math.min(streetSpeed, Math.sqrt(2 * streetSpeed * Math.abs(car.x - curbX))) : streetSpeed;
      const nextX = moveToward(car.x, dropping ? curbX : curbExitX, dt * curbSpeed);
      const blocked = cars.some((other) =>
        other !== car && (other.state === "arriving" || other.state === "curb_dropoff") &&
        other.x < car.x && other.x - nextX > -2.45,
      );
      if (!blocked) car.x = nextX;
      if (car.x <= curbExitX) car.progress = 1;
      if (!car.curbDropped && curbEntrance && car.x === curbX) {
        if (car.curbTimer === undefined) {
          car.curbTimer = 2;
          const count = 3 + Math.floor(Math.random() * 2);
          const destinations = [
            ...(openVenues.get("commercial") ?? []),
            ...(openVenues.get("mall") ?? []),
            ...(openVenues.get("foodcourt") ?? []),
          ];
          if (destinations.length === 0) destinations.push(curbEntrance);
          for (let i = 0; i < count && people.length < MAX_ACTIVE_PEOPLE; i++) {
            const start = Math.floor(Math.random() * destinations.length);
            for (let j = 0; j < destinations.length; j++) {
              const target = destinations[(start + j) % destinations.length];
              if ((destCountByRoom.get(target.id) ?? 0) >= target.capacity) continue;
              const commuter = spawnPerson(target.type === "commercial" ? "worker" : "shopper",
                { floor: 0, col: getRoomCenterCol(curbEntrance) + (i - 1.5) * 0.14, row: getRoomCenterRow(curbEntrance) },
                target, rooms, lifts, null, queuePressure, timeMinutes);
              if (commuter) {
                trackAddedPerson(commuter);
                break;
              }
            }
          }
        } else {
          car.curbTimer = Math.max(0, car.curbTimer - dt);
          if (car.curbTimer === 0) car.curbDropped = true;
        }
      }
      continue;
    }
    const existingRoom = car.parkedRoomId ? roomMap.get(car.parkedRoomId) : undefined;
    const room = existingRoom ?? ({ id: car.parkedRoomId ?? car.id, type: "carpark", floor: car.parkedFloor, col: car.parkedCol, row: car.parkedRow, width: 1, depth: 1, facing: "s" } as RoomInstance);
    if (!existingRoom && car.state !== "leaving") { car.state = "leaving"; car.progress = 0; }
    const old = { x: car.x, y: car.y, z: car.z, rotationY: car.rotationY, progress: car.progress, state: car.state };
    const slot = getCarParkingSlotPos(room, car.slotIndex);
    const roadWaypoints =
      car.roadPath && car.roadPath.length > 0
        ? car.roadPath
        : computeCarRoadPath(room, rooms, plotBounds) ?? [
            { floor: room.floor, col: room.col, row: room.row },
          ];

    if (car.state === "arriving") {
      // Queue cleanly along the street behind any arriving car directly ahead (no stacking!)
      const streetBlocked = cars.some(
        (other) =>
          other.id !== car.id &&
          (other.state === "arriving" || other.state === "curb_dropoff") &&
          other.x < car.x &&
          car.x - other.x < 2.45,
      );
      // Hold at top of outdoor IN ramp whenever another car is descending the ramp or near the B1 IN junction
      const gateWorldX = colToWorldX(plotBounds.minCol);
      const entranceBusy = cars.some((other) => {
        if (other.id === car.id || other.state === "parked" || other.state === "arriving") return false;
        if (other.state === "parking" && other.progress < 0.52) return true;
        if (Math.abs(other.y - floorToWorldY(-1)) > 1.2) return false;
        const nearGate = Math.hypot(other.x - gateWorldX, other.z - gateWorldZ) < 2.65;
        const leavingAcrossJunction =
          other.state === "leaving" &&
          Math.hypot(other.x - (gateWorldX + TILE_WIDTH), other.z - gateWorldZ) < 2.1;
        return nearGate || leavingAcrossJunction;
      });
      if (!streetBlocked) {
        const limit = entranceBusy ? 0.94 : 1;
        const approach = Math.min(1, Math.sqrt(Math.max(0, limit - car.progress) * 9));
        car.progress = Math.max(car.progress, Math.min(limit, car.progress + approach * dt / 4.2));
      }
      car.x = lerp(STREET_START_X, rampInX, car.progress);
      car.z = STREET_IN_Z;
      car.y = 0;
      car.rotationY = Math.PI;
      if (car.progress === 1 && !entranceBusy) {
        car.state = "parking";
        car.progress = 0;
        car.blockedSeconds = 0;
        car.roadPath = roadWaypoints;
      }
    } else if (car.state === "parking") {
      car.progress = Math.min(1, car.progress + dt / Math.max(5, 3.5 + roadWaypoints.length * 0.45));
      const t = car.progress;
      if (t < 0.35) {
        // Descend outdoor East (IN) lane of dual West ramp to B1 Entrance opening (row 5)
        const r = t / 0.35;
        car.x = rampInX;
        car.y = lerp(0, floorToWorldY(-1), r);
        car.z = lerp(STREET_IN_Z, gateWorldZ, r);
        car.rotationY = Math.PI / 2;
      } else if (t < 0.45) {
        // Drive straight through the real open B1 West Car Entrance Portal (row 5)!
        const r = (t - 0.35) / 0.1;
        car.x = lerp(rampInX, colToWorldX(roadWaypoints[0].col), r);
        car.y = floorToWorldY(-1);
        car.z = lerp(gateWorldZ, rowToWorldZ(roadWaypoints[0].row), r);
        car.rotationY = 0;
      } else {
        // Follow real 2D connected basement road tiles to the 1x1 car park bay!
        const s = sampleGarageLane(roadWaypoints, (t - 0.45) / 0.55, true, slot.rotationY);
        car.x = s.x;
        car.y = s.y;
        car.z = s.z;
        car.rotationY = s.rotY;
      }
      if (t === 1) {
        car.state = "parked";
        car.progress = 0;
        // Balance driver destinations across all connected offices/malls/foodcourts!
        const destCandidates = rooms.filter(
          (r) =>
            !(state.city?.event === "typhoon" && r.type === "commercial") &&
            r.connected && !r.vacant &&
            (r.type === "commercial" || r.type === "mall" || r.type === "foodcourt"),
        );
        const dest = destCandidates.length
          ? destCandidates[Math.floor(Math.random() * destCandidates.length)]
          : undefined;
        const p = dest
          ? spawnPerson(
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
              queuePressure,
              timeMinutes,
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
      const revWaypoints =
        car.exitRoadPath ??
        computeCarExitPath(room, rooms, plotBounds) ??
        (!existingRoom && car.roadPath && car.roadPath.length > 0
          ? [...car.roadPath].reverse()
          : null);
      if (!revWaypoints) {
        // If bay/road was demolished leaving no exit road, wait briefly then smoothly roll out to exit ramp
        car.blockedSeconds = (car.blockedSeconds ?? 0) + dt;
        if (!existingRoom && car.blockedSeconds > 3.5) {
          car.exitRoadPath = [{ floor: -1, col: plotBounds.minCol, row: B1_CAR_OUT_ROW }];
          car.progress = 0.5;
        } else {
          car.progress = 0;
        }
        continue;
      }
      car.exitRoadPath = revWaypoints;
      car.progress = Math.min(1, car.progress + dt / Math.max(6, 4 + revWaypoints.length * 0.45));
      const t = car.progress;
      if (t < 0.5) {
        // Drive out of 1x1 bay along connected basement road back to B1 West Exit (row 6)!
        const s = sampleGarageLane(revWaypoints, t / 0.5, false, slot.rotationY);
        car.x = s.x;
        car.y = s.y;
        car.z = s.z;
        car.rotationY = s.rotY;
      } else if (t < 0.62) {
        // Exit straight through the real open B1 West Car Exit Portal (row 6)!
        const r = (t - 0.5) / 0.12;
        car.x = lerp(colToWorldX(revWaypoints[revWaypoints.length - 1].col), rampOutX, r);
        car.y = floorToWorldY(-1);
        car.z = lerp(rowToWorldZ(revWaypoints[revWaypoints.length - 1].row), exitWorldZ, r);
        car.rotationY = Math.PI;
      } else if (t < 0.85) {
        // Climb outdoor West (OUT) lane of dual West ramp up to street level
        const r = (t - 0.62) / 0.23;
        car.x = rampOutX;
        car.y = lerp(floorToWorldY(-1), 0, r);
        car.z = lerp(exitWorldZ, STREET_OUT_Z, r);
        car.rotationY = -Math.PI / 2;
      } else {
        car.x = lerp(rampOutX, STREET_END_X, (t - 0.85) / 0.15);
        car.y = 0;
        car.z = STREET_OUT_Z;
        car.rotationY = 0;
      }
    }
    // Oriented lane-aware collision avoidance:
    // - Keeps neat spacing behind same-direction cars (NEVER merges/stacks onto the car ahead!)
    // - Uses lane-width lateral clearance so cars in adjacent parallel lanes don't deadlock each other
    // - Gives exiting ("leaving") cars immediate uninterrupted right-of-way over arriving ("parking") cars
    if ((old.state === "parking" || old.state === "leaving") && car.state !== "parked") {
      const dx = car.x - old.x;
      const dz = car.z - old.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.001) {
        const ux = dx / distance;
        const uz = dz / distance;
        let sameDirBlocker: CarAgent | undefined;
        let crossBlocker: CarAgent | undefined;

        for (const other of cars) {
          if (
            other.id === car.id ||
            other.state === "parked" ||
            other.state === "arriving" ||
            Math.abs(other.y - car.y) > 1.15
          ) {
            continue;
          }
          const ox = other.x - old.x;
          const oz = other.z - old.z;
          const aheadDist = ox * ux + oz * uz;
          const sideDist = Math.abs(ox * -uz + oz * ux);
          const ofwdX = Math.cos(other.rotationY);
          const ofwdZ = -Math.sin(other.rotationY);
          const headingDot = ux * ofwdX + uz * ofwdZ;

          if (headingDot > 0.45) {
            // Same-direction queue following: always maintain clean bumper spacing!
            if (aheadDist > 0.02 && aheadDist < 2.15 && sideDist < 0.95) {
              sameDirBlocker = other;
              break;
            }
          } else {
            // Opposing or perpendicular cross-traffic at a junction or 1-lane aisle
            if (aheadDist > -0.15 && aheadDist < 1.95 && sideDist < 1.05) {
              crossBlocker = other;
            }
          }
        }

        if (sameDirBlocker) {
          // Never drive through a car directly ahead in the same lane!
          car.blockedSeconds = (car.blockedSeconds ?? 0) + dt;
          Object.assign(car, old);
        } else if (crossBlocker) {
          const waited = (car.blockedSeconds ?? 0) + dt;
          // Exiting cars always get uninterrupted right-of-way over arriving cars so the garage drains cleanly!
          const leavingOverParking = old.state === "leaving" && crossBlocker.state === "parking";
          // Same-state head-on/cross tie-breaker (keep blockedSeconds >= threshold until clear so car never stutters!)
          const tieBreakWinner =
            waited >= 0.6 &&
            ((crossBlocker.blockedSeconds ?? 0) >= 0.4 || car.id < crossBlocker.id);
          if (leavingOverParking || tieBreakWinner) {
            car.blockedSeconds = waited;
          } else {
            car.blockedSeconds = waited;
            Object.assign(car, old);
          }
        } else {
          car.blockedSeconds = 0;
        }
      }
    }
  }

  // Realistic daily arrival schedule + capacity-scaled crowd spawning up to MAX_ACTIVE_PEOPLE (1,000):
  // - Office workers: strong arrival peak before 09:00-09:30 (07:15-09:30)
  // - Mall shoppers & diners: active daytime wave (09:30-20:30), lunch surge (12:00-13:30)
  // - Hotel travelers: check-in / return peak around 19:00-20:00, breakfast & checkout 08:00-09:00
  // - Overnight (22:00-06:00): occasional late-coming hotel guests & rare late-returning residents
  const isOvernight = timeMinutes >= 1320 || timeMinutes < 360;
  const inOfficeMorningPeak = timeMinutes >= 435 && timeMinutes < 570; // 07:15 - 09:30
  const inMallDaytime = timeMinutes >= 570 && timeMinutes < 1230; // 09:30 - 20:30
  const inHotelEveningPeak = timeMinutes >= 1140 && timeMinutes < 1230; // 19:00 - 20:30

  let totalConnectedCap = 0;
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (r.connected && !r.vacant && !r.onFire && r.capacity > 0) {
      totalConnectedCap += r.capacity;
    }
  }
  // Scale spawn pace gracefully with tower capacity so mega-towers reach 1,000 people naturally
  const capacityScale = Math.min(5, Math.max(1, totalConnectedCap / 120));

  const spawnRate = inOfficeMorningPeak
    ? 3.2
    : inOfficeLunchWindow
      ? 2.2
      : inMallDaytime
        ? phase === "evening_rush"
          ? 1.9
          : 1.45
        : phase === "nightlife"
          ? 0.95
          : isOvernight
            ? 0.12 // Rare late-night resident returning home (commercial/mall stay closed overnight)
            : 0.7;

  // Additional street and pedestrian bridge passengers are budgeted by
  // stepTransit. Consume each arrival once, including when the tower is full.
  if (transit && transit.hk.spawnCredit >= 1) {
    const hk = transit.hk;
    const site = hkSiteFromRooms(rooms, hk.bridges, transit.district.skybridges);
    const rates = hkRates(hk, timeMinutes, site, state.city?.event);
    const total = rates.bus + rates.minibus + rates.taxi + rates.bridge;
    const arrivals = Math.floor(hk.spawnCredit);
    transit = { ...transit, hk: { ...hk, spawnCredit: hk.spawnCredit - arrivals } };
    const destinations = ["commercial", "mall", "foodcourt", "residential"] as const;
    const places = destinations.flatMap(type => openVenues.get(type) ?? []);
    for (let i = 0; total > 0 && places.length && i < arrivals && people.length < MAX_ACTIVE_PEOPLE; i++) {
      const bridge = Math.random() * total < rates.bridge;
      const floor = site.bridgeFloors[Math.floor(Math.random() * site.bridgeFloors.length)];
      const entrance = bridge ? rooms.find(r => r.floor === floor && r.connected &&
        (r.type === "corridor" || r.type === "lobby" || r.type === "mall" || r.type === "commercial"))
        : pickBuildingEntrance(rooms);
      if (!entrance) continue;
      const offset = Math.floor(Math.random() * places.length);
      for (let j = 0; j < Math.min(6, places.length); j++) {
        const dest = places[(offset + j) % places.length];
        if (dest.id === entrance.id || (destCountByRoom.get(dest.id) ?? 0) >= dest.capacity) continue;
        const rider = spawnPerson(dest.type === "commercial" ? "worker" : dest.type === "residential" ? "resident" : "shopper",
          entrance, dest, rooms, lifts, null, queuePressure);
        if (!rider) continue;
        trackAddedPerson(rider);
        break;
      }
    }
  }
  const teaRush = !!state.city?.cafeId && isTeaTime(timeMinutes) &&
    openVenues.get("foodcourt")?.some(r => r.id === state.city?.cafeId) && Math.random() < 0.32;
  const preferred: RoomType = teaRush ? "foodcourt" : state.city?.event === "celebrity" && Math.random() < 0.5 ? "mall" : inOfficeMorningPeak
    ? Math.random() < 0.86
      ? "commercial"
      : "mall"
    : inOfficeLunchWindow
      ? Math.random() < 0.65
        ? "foodcourt"
        : "mall"
      : inMallDaytime
        ? timeMinutes >= 1050
          ? Math.random() < 0.55
            ? "residential"
            : Math.random() < 0.6
              ? "foodcourt"
              : "mall"
          : Math.random() < 0.72
            ? "mall"
            : Math.random() < 0.6
              ? "foodcourt"
              : "commercial"
        : isOvernight
          ? "residential"
          : phase === "nightlife"
            ? Math.random() < 0.72
              ? "residential"
              : "foodcourt"
            : Math.random() < 0.55
              ? "commercial"
              : "mall";

  const indoorDemand = weather === "rainy" && (preferred === "mall" || preferred === "foodcourt") ? 1.25 : 1;
  const extraDoorCount = rooms.filter((r) => r.type === "door" && r.floor === 0 && r.connected).length;
  const doorFootfallBoost = Math.min(1.35, 1 + extraDoorCount * 0.08);
  const expectedSpawns =
    spawnRate *
    capacityScale *
    doorFootfallBoost *
    (isWeekendDay(day) ? 1.35 : 1) *
    (weather === "rainy" ? 0.9 : 1) *
    indoorDemand *
    cityDemand(state.city, preferred, timeMinutes) *
    campaignFootfall(preferred) *
    dt;
  const spawnAttempts =
    Math.floor(expectedSpawns) + (Math.random() < expectedSpawns % 1 ? 1 : 0);
  if (people.length < MAX_ACTIVE_PEOPLE && spawnAttempts > 0) {
    const candidates = rooms.filter(
      (r) =>
        r.connected &&
        !r.vacant &&
        !r.onFire &&
        r.type === preferred &&
        (!teaRush || r.id === state.city?.cafeId) &&
        !(isWeekendDay(day) && r.type === "commercial" && Math.random() < 0.75) &&
        (destCountByRoom.get(r.id) ?? 0) < r.capacity,
    );
    for (
      let attempt = 0;
      attempt < Math.min(4, spawnAttempts) &&
      candidates.length > 0 &&
      people.length < MAX_ACTIVE_PEOPLE;
      attempt++
    ) {
      const lobby = pickBuildingEntrance(rooms);
      if (!lobby) break;
      const dest = candidates[Math.floor(Math.random() * candidates.length)];
      if ((destCountByRoom.get(dest.id) ?? 0) >= dest.capacity) continue;
      const role: PersonRole =
        dest.type === "commercial"
          ? "worker"
          : dest.type === "residential"
            ? "resident"
            : "shopper";
      const p = spawnPerson(role, lobby, dest, rooms, lifts, null, queuePressure, timeMinutes);
      if (!p) continue;
      trackAddedPerson(p);
      if (role === "shopper" && Math.random() < 0.18 && people.length < MAX_ACTIVE_PEOPLE &&
          (destCountByRoom.get(dest.id) ?? 0) < dest.capacity) {
        const buddy = spawnPerson(role, lobby, dest, rooms, lifts, null, queuePressure, timeMinutes);
        if (buddy) {
          pairWalkers(p, buddy);
          trackAddedPerson(buddy);
        }
      }
    }
  }

  if (inRestockWindow && people.length < MAX_ACTIVE_PEOPLE && Math.random() < 0.35 * capacityScale * dt) {
    const entrance = getMainEntranceLobby(rooms);
    const target = [...(openVenues.get("mall") ?? []), ...(openVenues.get("foodcourt") ?? [])]
      .find((room) => (destCountByRoom.get(room.id) ?? 0) < room.capacity);
    if (entrance && target) {
      const courier = spawnPerson("shopper", entrance, target, rooms, lifts, null, queuePressure, timeMinutes);
      if (courier) {
        courier.crossSectorDoneDay = day;
        trackAddedPerson(courier);
      }
    }
  }

  if (people.length < MAX_ACTIVE_PEOPLE && timeMinutes >= 570 && timeMinutes < 1320) {
    const museums = rooms.filter(
      (room) =>
        room.type === "museum" &&
        room.connected &&
        !room.onFire &&
        !room.vacant &&
        (destCountByRoom.get(room.id) ?? 0) < room.capacity,
    );
    if (museums.length) {
      const dest = museums[Math.floor(Math.random() * museums.length)];
      const buzz = dest.exhibitId ? RELIC_CATALOG[dest.exhibitId].buzz : 0;
      const visitorRate =
        (isWeekendDay(day) ? 1.05 : 0.65) *
        capacityScale *
        (1 + buzz / 40) *
        campaignFootfall("museum");
      if (Math.random() < visitorRate * dt) {
        const lobby = pickBuildingEntrance(rooms);
        if (lobby) {
          const visitor = spawnPerson("shopper", lobby, dest, rooms, lifts, null, queuePressure);
          if (visitor) trackAddedPerson(visitor);
        }
      }
    }
  }

  // Hotel Guests: NEVER suddenly spawn inside hotel rooms!
  // Guests ALWAYS arrive at the Ground Lobby, travel to a connected Hotel Counter to check in,
  // and ONLY THEN proceed to their assigned Single (2x1, 1p) or Double (2x2, 4p) Hotel Room!
  // Schedule: Main return / check-in peak around 19:00-20:30, moderate afternoon check-ins,
  // plus occasional overnight late-comers (21:00-06:00)!
  const connectedHotels = rooms.filter(
    (r) => isHotelRoomType(r.type) && r.connected && !r.onFire && !r.vacant,
  );
  const connectedHotelCounters = rooms.filter(
    (r) => r.type === "hotel_counter" && r.connected && !r.onFire,
  );
  if (
    connectedHotels.length > 0 &&
    connectedHotelCounters.length > 0 &&
    people.length < MAX_ACTIVE_PEOPLE
  ) {
    const lobby = pickBuildingEntrance(rooms);
    const checkInRate = inHotelEveningPeak
      ? isWeekendDay(day)
        ? 3.2
        : 2.4 // Strong 19:00-20:30 hotel traveler return & check-in peak!
      : timeMinutes >= 900 && timeMinutes < 1140
        ? isWeekendDay(day)
          ? 1.1
          : 0.75 // Afternoon early check-ins (15:00-19:00)
        : timeMinutes >= 1230 || timeMinutes < 360
          ? 0.28 // Occasional late-night hotel travelers arriving overnight (20:30-06:00)!
          : 0;
    if (
      lobby &&
      checkInRate > 0 &&
      Math.random() < checkInRate * capacityScale * campaignFootfall("hotel") *
        (inHotelEveningPeak && weather !== "sunny" ? 1.6 : 1) * dt
    ) {
      const openHotels = connectedHotels.filter((h) => {
        if (h.cleanliness === "infested" || h.cleanliness === "dirty") return false;
        const booked =
          (destCountByRoom.get(h.id) ?? 0) + (pendingHotelCountByRoom.get(h.id) ?? 0);
        return booked < h.capacity;
      });
      if (openHotels.length > 0) {
        const assignedRoom =
          openHotels[Math.floor(Math.random() * openHotels.length)];
        const counter =
          connectedHotelCounters[
            Math.floor(Math.random() * connectedHotelCounters.length)
          ];
        // Guest arrives at Ground Lobby and walks/rides lift to the Hotel Reception Counter first!
        const guest = spawnPerson(
          "resident",
          lobby,
          counter,
          rooms,
          lifts,
          null,
          queuePressure,
          timeMinutes,
          assignedRoom.id,
        );
        if (guest) trackAddedPerson(guest);
      }
    }
  }

  // Hotel Facilities (Gym, Swimming Pool, Conference Room, Hotel Restaurant) also attract walk-in tower visitors!
  const connectedHotelFacilities = rooms.filter(
    (r) => isHotelFacilityType(r.type) && r.connected && !r.onFire,
  );
  if (
    connectedHotelFacilities.length > 0 &&
    phase !== "late_night" &&
    people.length < MAX_ACTIVE_PEOPLE &&
    Math.random() <
      (isWeekendDay(day) ? 1.15 : 0.72) *
        capacityScale *
        (weather === "heatwave" && connectedHotelFacilities.some((r) => r.type === "pool") ? 1.3 : 1) *
        (connectedHotelFacilities.reduce((sum, room) => sum + campaignFootfall(room.type), 0) /
          connectedHotelFacilities.length) *
        dt
  ) {
    const lobby = pickBuildingEntrance(rooms);
    const openFacilities = connectedHotelFacilities.filter(
      (f) => (destCountByRoom.get(f.id) ?? 0) < f.capacity,
    );
    if (lobby && openFacilities.length > 0) {
      let draw = Math.random() * openFacilities.reduce((sum, room) => sum + campaignFootfall(room.type), 0);
      const dest = openFacilities.find((room) => (draw -= campaignFootfall(room.type)) < 0) ?? openFacilities[openFacilities.length - 1];
      const visitor = spawnPerson(
        dest.type === "conference" ? "worker" : "shopper",
        lobby,
        dest,
        rooms,
        lifts,
        null,
        queuePressure,
        timeMinutes,
      );
      if (visitor) trackAddedPerson(visitor);
    }
  }

  // Sky Cinema scheduled showtimes: 13:00 (780), 17:30 (1050), 20:30 (1230) ±20 in-game minutes
  const CINEMA_SHOWTIMES = [780, 1050, 1230];
  const inCinemaShowtime = CINEMA_SHOWTIMES.some(
    (showtime) => Math.abs(timeMinutes - showtime) <= 20,
  );
  if (inCinemaShowtime && people.length < MAX_ACTIVE_PEOPLE && Math.random() < (isWeekendDay(day) ? 5.2 : 3.6) * capacityScale * (weather === "rainy" ? 1.25 : 1) * dt) {
    const cinemaCandidates = rooms.filter(
      (r) =>
        r.connected &&
        r.type === "cinema" &&
        (destCountByRoom.get(r.id) ?? 0) < r.capacity,
    );
    const lobby = pickBuildingEntrance(rooms);
    if (cinemaCandidates.length && lobby) {
      const dest =
        cinemaCandidates[Math.floor(Math.random() * cinemaCandidates.length)];
      const moviegoer = spawnPerson(
        "shopper",
        lobby,
        dest,
        rooms,
        lifts,
        null,
        queuePressure,
      );
      if (moviegoer) trackAddedPerson(moviegoer);
    }
  }

  // Live 6×2 Performing Area (Stage): attracts lively crowds throughout daytime & evening to gather & watch the show!
  if ((state.city?.event === "concert" || (timeMinutes >= 540 && timeMinutes < 1320)) && people.length < MAX_ACTIVE_PEOPLE) {
    const stages = rooms.filter(
      (r) =>
        r.type === "stage" &&
        r.connected &&
        !r.onFire &&
        !r.brokenDown &&
        (destCountByRoom.get(r.id) ?? 0) < r.capacity,
    );
    if (stages.length > 0 && Math.random() < (isWeekendDay(day) ? 3.4 : 2.2) * capacityScale * cityDemand(state.city, "stage", timeMinutes) * dt) {
      const lobby = pickBuildingEntrance(rooms);
      if (lobby) {
        const dest = stages[Math.floor(Math.random() * stages.length)];
        const fan = spawnPerson("shopper", lobby, dest, rooms, lifts, null, queuePressure);
        if (fan) trackAddedPerson(fan);
      }
    }
  }

  // Ski, Arcade, Indoor Sport Center & Kid Center visitors arrive throughout the day & weekend!
  if (phase !== "late_night" && people.length < MAX_ACTIVE_PEOPLE && Math.random() < (isWeekendDay(day) ? 1.25 : 0.72) * capacityScale * (weather === "rainy" ? 1.25 : weather === "heatwave" ? 1.2 : 1) * dt) {
    const halls = rooms.filter(
      (r) =>
        (r.type === "ski" ||
          r.type === "arcade" ||
          r.type === "sport_center" ||
          r.type === "kid_center") &&
        r.connected &&
        !r.vacant &&
        !r.onFire &&
        (destCountByRoom.get(r.id) ?? 0) < r.capacity,
    );
    const lobby = pickBuildingEntrance(rooms);
    if (lobby && halls.length) {
      const visitor = spawnPerson("shopper", lobby, halls[Math.floor(Math.random() * halls.length)], rooms, lifts, null, queuePressure);
      if (visitor) trackAddedPerson(visitor);
    }
  }

  // Rooftop Helipad: periodically lands wealthy VIPs ($650 fee) who ride lifts downward to visit tower venues
  const connectedHelipads = rooms.filter(
    (r) => r.type === "helipad" && r.connected,
  );
  const activeHelipadVips = people.filter(
    (p) => p.role === "vip" && !p.isVipInspector,
  ).length;
  if (
    connectedHelipads.length > 0 &&
    phase !== "late_night" &&
    people.length < MAX_ACTIVE_PEOPLE &&
    activeHelipadVips < connectedHelipads.length * 3 &&
    Math.random() < 0.28 * dt
  ) {
    const pad =
      connectedHelipads[Math.floor(Math.random() * connectedHelipads.length)];
    const downwardTargets = rooms.filter(
      (r) =>
        r.connected &&
        (r.type === "commercial" ||
          r.type === "hotel" ||
          r.type === "mall" ||
          r.type === "cinema" || r.type === "museum") &&
        r.floor < pad.floor,
    );
    const vipTargets = downwardTargets.length
      ? downwardTargets
      : rooms.filter(
          (r) =>
            r.connected &&
            (r.type === "commercial" ||
              r.type === "hotel" ||
              r.type === "mall" ||
              r.type === "cinema" || r.type === "museum"),
        );
    if (vipTargets.length > 0) {
      const dest = vipTargets[Math.floor(Math.random() * vipTargets.length)];
      const vip = spawnPerson(
        "vip",
        {
          floor: pad.floor,
          col: getRoomCenterCol(pad),
          row: getRoomCenterRow(pad),
        },
        dest,
        rooms,
        lifts,
        null,
        queuePressure,
      );
      if (vip) {
        trackAddedPerson(vip);
        const fee = Math.round(ROOM_DEFS.helipad.baseRentOrFee * roomRevenueMultiplier(pad, techs));
        funds += fee;
        pad.dailyRevenue += fee;
        pushVisualEffect(
          "vip",
          pad.floor,
          getRoomCenterCol(pad),
          getRoomCenterRow(pad),
          `VIP +$${fee}`,
        );
        lastSoundEvent = createSoundEvent("vip");
      }
    }
  }

  if (people.length < MAX_ACTIVE_PEOPLE && cars.length < 24 && phase !== "late_night" &&
      (openVenues.has("commercial") || openVenues.has("mall") || openVenues.has("foodcourt")) &&
      !cars.some((car) => car.state === "curb_dropoff" ||
        (car.state === "arriving" && STREET_START_X - car.x < 2.45)) &&
      Math.random() < (phase === "morning_rush" ? 0.16 : 0.075) * dt &&
      getMainEntranceLobby(rooms)) {
    cars.push({
      id: nextEntityId("car"),
      color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)],
      style: Math.random() < 0.75 ? "taxi" : "van",
      state: "curb_dropoff",
      x: STREET_START_X,
      y: 0,
      z: STREET_IN_Z,
      rotationY: Math.PI,
      parkedRoomId: null,
      parkedFloor: 0,
      parkedCol: 0,
      parkedRow: 0,
      slotIndex: 0,
      ownerPersonId: null,
      progress: 0,
    });
  }

  const carSpawnRate = phase === "late_night" ? 0.02 : phase === "morning_rush" ? 0.34 : 0.22;
  const priceFactor = 1 / (1 + (transit?.parking.hourlyPrice ?? 0) / 40);
  if (people.length < MAX_ACTIVE_PEOPLE && cars.length < 24 &&
      !cars.some((car) => car.state === "curb_dropoff" && STREET_START_X - car.x < 2.45) &&
      Math.random() < carSpawnRate * parkingDemand(state.city) * priceFactor * dt) {
    const parking = rooms.filter((r) => r.type === "carpark" && r.connected);
    const occupied = new Set(cars.flatMap(c => c.state !== "leaving" && c.parkedRoomId ? [c.parkedRoomId] : []));
    const choices = parkingBayChoices(parking.map(r => r.id), occupied, transit?.parking.reservedBays ?? 0,
      transit?.parking.passes.filter(p => p.reserved && p.hoursRemaining > 0).length ?? 0);
    for (const room of parking) {
      if (choices.includes(room.id)) {
        const roadPath = computeCarRoadPath(room, rooms, plotBounds);
        if (!roadPath) continue;
        const pos = getCarParkingSlotPos(room, 0);
        cars.push({
          id: nextEntityId("car"),
          color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)],
          style: CAR_STYLES[Math.floor(Math.random() * CAR_STYLES.length)],
          state: "arriving",
          x: STREET_START_X,
          y: 0,
          z: STREET_IN_Z,
          rotationY: Math.PI,
          parkedRoomId: room.id,
          parkedFloor: room.floor,
          parkedCol: pos.col,
          parkedRow: pos.row,
          slotIndex: 0,
          ownerPersonId: null,
          progress: 0,
          roadPath,
        });
        break;
      }
    }
  }

  const remaining = people.filter((p) => !remove.has(p.id)),
    remainingCars = cars.filter(
      (c) => !((c.state === "leaving" || c.state === "curb_dropoff") && c.progress >= 1),
    );

  // If an active VIP Inspector vanished or left the tower before reaching their destination, mark failed
  if (
    vipInspection.active &&
    vipInspection.inspectorId &&
    !remaining.some((p) => p.id === vipInspection.inspectorId)
  ) {
    const waited = vipInspection.observedWaitSec.toFixed(1);
    vipInspection = {
      ...vipInspection,
      active: false,
      status: "failed",
    };
    notifications = [
      createNotification(
        "warning",
        `VIP Inspector waited ${waited}s — optimize lift queues & try again!`,
        `VIP 評鑑員候梯 ${waited} 秒 — 請優化電梯排隊後再試！`,
      ),
      ...notifications,
    ].slice(0, 12);
    lastSoundEvent = createSoundEvent("angry");
  }

  // Room occupancy, footfall tenant leasing decision & satisfaction (single O(N) aggregation pass!)
  const liveFootfall = computeFloorFootfall(rooms, lifts, remaining);
  const insideCountByRoom = new Map<string, number>();
  const targetCountByRoom = new Map<string, number>();
  const targetStressByRoom = new Map<string, number>();
  const parkedCarCountByRoom = new Map<string, number>();

  for (let i = 0; i < remaining.length; i++) {
    const p = remaining[i];
    if (!p.destinationRoomId) continue;
    const rid = p.destinationRoomId;
    targetCountByRoom.set(rid, (targetCountByRoom.get(rid) ?? 0) + 1);
    targetStressByRoom.set(rid, (targetStressByRoom.get(rid) ?? 0) + p.stress);
    if (p.state === "inside_room") {
      insideCountByRoom.set(rid, (insideCountByRoom.get(rid) ?? 0) + 1);
    }
  }
  for (let i = 0; i < remainingCars.length; i++) {
    const c = remainingCars[i];
    if (c.state === "parked" && c.parkedRoomId) {
      parkedCarCountByRoom.set(
        c.parkedRoomId,
        (parkedCarCountByRoom.get(c.parkedRoomId) ?? 0) + 1,
      );
    }
  }

  for (const room of rooms) {
    room.occupants =
      room.type === "carpark"
        ? (parkedCarCountByRoom.get(room.id) ?? 0)
        : (insideCountByRoom.get(room.id) ?? 0);
    const targetingCount = targetCountByRoom.get(room.id) ?? 0;
    if (isMaintainableRoomType(room.type) && !room.brokenDown && (room.occupants > 0 || (room.metroTrainTimer ?? 0) > 0)) {
      room.reliability = Math.max(0, (room.reliability ?? 100) - dt * 0.012 * Math.max(1, room.occupants));
      if (room.reliability <= 18 && Math.random() < 0.01 * dt) {
        room.brokenDown = true;
        notifications = [createNotification("warning", `Venue on floor ${room.floor} has broken down.`, `${room.floor} 樓的場所設備故障了。`), ...notifications].slice(0, 12);
      }
    }
    const stress = targetStressByRoom.get(room.id) ?? 0;
    const noiseOffset = acousticDampening && room.synergyTags?.includes("noise_penalty") ? 12 : 0;
    const synergyOffset = ((room.synergyBonus ?? 0) + noiseOffset) * 0.4;
    const satisfactionMultiplier = architecturalPrestige && (room.synergyBonus ?? 0) > 0 ? 1.15 : 1;
    if (room.connected && !room.vacant && !room.onFire) {
      if ((room.type === "commercial" || room.type === "conference") && room.occupants > 0) {
        researchPoints += room.occupants * 0.04 * dt;
      } else if (room.type === "museum" && (room.occupants > 0 || room.exhibitId)) {
        const knowledge = room.exhibitId ? RELIC_CATALOG[room.exhibitId].knowledge : 0;
        researchPoints += (room.occupants * 0.06 + knowledge * 0.035) * dt;
      }
    }
    const brownoutPenalty = powerRatio < 1 ? (1 - powerRatio) * 35 : 0;
    const target = room.connected
      ? Math.max(
          25,
          Math.min(
            100,
            (90 +
              synergyOffset + (supportsRentTier(room.type) ? RENT_TIER_META[room.rentTier ?? "normal"].satDelta : 0) -
              brownoutPenalty -
              stress / Math.max(1, targetingCount)) * satisfactionMultiplier,
          ),
        )
      : 15;
    // Footfall-based prospective tenant leasing for newly built shops/offices/restaurants
    if (isFootfallLeasedRoom(room.type) && room.vacant && room.leaseProgress !== undefined) {
      const { appeal } = computeLeaseAppeal(room, rooms, lifts, liveFootfall);
      room.leaseAppeal = appeal;
      if (room.connected && !room.onFire && appeal >= 42 && target >= 45) {
        room.leaseProgress = Math.min(100, room.leaseProgress + dt * Math.max(5, (appeal - 30) * 0.28));
        if (room.leaseProgress >= 100) {
          room.vacant = false;
          room.leasedDay = day;
          room.thrivingDays = 0;
          room.leaseProgress = undefined;
          room.lowSatSeconds = 0;
          room.satisfaction = Math.max(room.satisfaction, 72);
          pushVisualEffect("cash", room.floor, getRoomCenterCol(room), getRoomCenterRow(room), "OPEN!");
          lastSoundEvent = createSoundEvent("shop_open");
          notifications = [
            createNotification(
              "success",
              `A new tenant opened ${ROOM_DEFS[room.type].labelEn} on ${formatFloorLabel(room.floor)}!`,
              `新商戶決定在 ${formatFloorLabel(room.floor)} 開設 ${ROOM_DEFS[room.type].labelZh}！`,
            ),
            ...notifications,
          ].slice(0, 12);
        }
      } else {
        room.leaseProgress = Math.max(0, room.leaseProgress - dt * 1.5);
      }
    } else if (room.connected && ["commercial", "mall", "foodcourt", "hotel", "hotel_single"].includes(room.type)) {
      if (room.vacant) {
        room.lowSatSeconds = target >= 50 ? (room.lowSatSeconds ?? 0) + dt : 0;
        if (room.lowSatSeconds >= 15) {
          room.vacant = false; room.leasedDay = day; room.thrivingDays = 0; room.lowSatSeconds = 0; room.satisfaction = Math.max(room.satisfaction, 58);
          notifications = [createNotification("info", "New tenant moved into a vacant space!", "空置單位已重新迎來新租戶！"), ...notifications].slice(0, 12);
        }
      } else if (!room.onFire && room.satisfaction < 35) {
        room.lowSatSeconds = (room.lowSatSeconds ?? 0) + dt;
        if (room.lowSatSeconds >= 45) {
          room.vacant = true; room.lowSatSeconds = 0;
          notifications = [createNotification("warning", "Tenant moved out due to low satisfaction!", "滿意度過低，租戶已退租空置！"), ...notifications].slice(0, 12);
          lastSoundEvent = createSoundEvent("angry");
        }
      } else if (room.satisfaction >= 38) room.lowSatSeconds = Math.max(0, (room.lowSatSeconds ?? 0) - dt * 2);
    }
    room.satisfaction += Math.max(
      -dt * 0.8,
      Math.min(dt * 0.8, target - room.satisfaction),
    );
    if (santaActive && room.connected) room.satisfaction = Math.min(100, room.satisfaction + 0.35 * dt);
  }

  const floorLitter = { ...state.metrics.floorLitter };
  const activeFloors = new Set(remaining.filter((person) => person.state === "walking" || person.state === "inside_room")
    .map((person) => Math.round(person.floor)));
  for (const floor of activeFloors) {
    const footfall = liveFootfall[floor] ?? 0;
    if (footfall >= 55) floorLitter[floor] = Math.min(100, (floorLitter[floor] ?? 0) + dt * (footfall - 50) * 0.012);
  }
  for (const person of remaining) {
    if (person.role !== "cleaner" || (person.state !== "walking" && person.state !== "inside_room")) continue;
    const floor = Math.round(person.floor);
    floorLitter[floor] = Math.max(0, (floorLitter[floor] ?? 0) - 35 * dt);
  }

  const metrics = computeMetrics(
    rooms,
    lifts,
    remaining,
    remainingCars,
    {
      servedToday,
      angryLeaversToday,
      floorLitter,
    },
    timeMinutes,
    day,
    stars,
    techs,
  );
  metrics.weather = weather;
  const rating = computeTowerRating(rooms, lifts, remaining, metrics);
  const existingAwards = state.earnedAwards ?? [];
  const newAwards = evaluateTowerAwards(rooms, lifts, remaining, metrics, existingAwards, rating);
  for (const id of newAwards) {
    const award = TOWER_AWARDS.find((entry) => entry.id === id)!;
    const reward = `$${award.reward.toLocaleString("en-US")}`;
    funds += award.reward;
    notifications = [createNotification("star", `Award earned: ${award.nameEn} (+${reward})`, `獲得「${award.nameZh}」獎項（+${reward}）`), ...notifications].slice(0, 12);
  }

  // Sample rolling 24h telemetry every 15 in-game minutes
  const lastSample = telemetryHistory[telemetryHistory.length - 1];
  const elapsedSinceSample = lastSample
    ? (timeMinutes - lastSample.timeMinutes + 1440) % 1440
    : 999;
  if (elapsedSinceSample >= 15) {
    const totalWaiting = remaining.filter(
      (p) => p.state === "waiting_lift",
    ).length;
    telemetryHistory = [
      ...telemetryHistory.slice(-47),
      {
        timeMinutes: Math.floor(timeMinutes),
        avgWaitSec: Math.round(metrics.avgLiftWaitSec * 10) / 10,
        throughput: metrics.throughputPaxPerMin,
        waitingCount: totalWaiting,
        powerPct: metrics.powerSatisfaction,
      },
    ];
  }

  // Evaluate Factorio-style Engineering Management Contracts
  const tenantCount = rooms.filter(
    (r) =>
      r.connected &&
      !ROOM_DEFS[r.type].walkable &&
      r.type !== "carpark",
  ).length;
  contracts = contracts.map((c) => {
    if (c.completed) return c;
    const progress = contractProgress(c, metrics, tenantCount, elapsedMinutes);
    if (progress + 1e-9 >= c.target) {
      funds += c.reward;
      notifications = [
        createNotification(
          "success",
          `Contract Complete: ${c.titleEn} (+$${c.reward.toLocaleString()})`,
          `管理合約達成：${c.titleZh}（+$${c.reward.toLocaleString()}）`,
        ),
        ...notifications,
      ].slice(0, 12);
      lastSoundEvent = createSoundEvent("contract");
      return { ...c, progress: c.target, completed: true };
    }
    return { ...c, progress };
  });

  // Star progression check (requires balanced Hotel / Office / Mall sector stars to raise Overall Star!)
  const next = STAR_REQUIREMENTS.find((r) => r.star === stars + 1);
  if (
    next &&
    !(vipInspection.active && vipInspection.targetStar === next.star) &&
    (metrics.sectorStars?.overall ?? 1) >= next.star &&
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

  const paElapsedSec = (state.paElapsedSec ?? 0) + dt;
  const shouldBroadcast = paElapsedSec >= 26;
  return {
    ...(transit && transit !== state.transit ? { transit } : {}),
    timeMinutes,
    researchPoints,
    activeExpedition,
    activeCampaign,
    paElapsedSec: shouldBroadcast ? paElapsedSec - 26 : paElapsedSec,
    paBroadcast: shouldBroadcast
      ? pickTowerPaBroadcast({ rooms, lifts, metrics, activeCampaign, relicInventory }, ++sequence)
      : state.paBroadcast ?? null,
    day,
    quarterlyReport,
    funds,
    stars,
    rooms,
    lifts,
    people: remaining,
    towerRatingScore: rating.rating,
    earnedAwards: newAwards.length ? [...existingAwards, ...newAwards] : existingAwards,
    cars: remainingCars,
    metrics,
    telemetryHistory,
    contracts,
    vipInspection,
    visualEffects,
    notifications,
    lastSoundEvent,
  };
}
