import type { LiftPolicy, LiftType, RoomDef, RoomType, RushPhase } from "./types";

export const GRID_COLS = 16;
export const MIN_FLOOR = -3; // B3
export const MAX_FLOOR_CAP = 20; // 20F

// 3D world dimensions (in meters/units)
export const TILE_WIDTH = 2.0;
export const FLOOR_HEIGHT = 2.4;
export const TOWER_DEPTH = 4.6;

export const INITIAL_FUNDS = 55000;
export const SAVE_STORAGE_KEY = "skytoon_tower_save_v1";

// Star progression thresholds
export interface StarRequirement {
  star: number;
  maxFloor: number;
  minPopulation: number;
  minSatisfaction: number;
  maxAvgWait: number;
  bonusCash: number;
  requireCarPark?: boolean;
  requireMall?: boolean;
  requireCommercial?: boolean;
  requireResidential?: boolean;
}

export const STAR_REQUIREMENTS: StarRequirement[] = [
  {
    star: 1,
    maxFloor: 8,
    minPopulation: 0,
    minSatisfaction: 0,
    maxAvgWait: 999,
    bonusCash: 0,
  },
  {
    star: 2,
    maxFloor: 12,
    minPopulation: 24,
    minSatisfaction: 62,
    maxAvgWait: 24,
    bonusCash: 15000,
    requireCarPark: true,
    requireMall: true,
  },
  {
    star: 3,
    maxFloor: 15,
    minPopulation: 55,
    minSatisfaction: 68,
    maxAvgWait: 20,
    bonusCash: 30000,
    requireCarPark: true,
    requireMall: true,
    requireCommercial: true,
    requireResidential: true,
  },
  {
    star: 4,
    maxFloor: 18,
    minPopulation: 95,
    minSatisfaction: 74,
    maxAvgWait: 16,
    bonusCash: 55000,
    requireCarPark: true,
    requireMall: true,
    requireCommercial: true,
    requireResidential: true,
  },
  {
    star: 5,
    maxFloor: 20,
    minPopulation: 140,
    minSatisfaction: 80,
    maxAvgWait: 13,
    bonusCash: 100000,
    requireCarPark: true,
    requireMall: true,
    requireCommercial: true,
    requireResidential: true,
  },
];

export const ROOM_DEFS: Record<RoomType, RoomDef> = {
  lobby: {
    type: "lobby",
    width: 2,
    cost: 1200,
    dailyUpkeep: 80,
    baseRentOrFee: 0,
    capacity: 20,
    minFloor: 0,
    maxFloor: 20,
    minStars: 1,
    color: "#fde68a",
    accentColor: "#f59e0b",
    labelEn: "Lobby / Sky Lobby",
    labelZh: "大廳 / 空中大廳",
    descEn: "Grand entrance & transfer hub for lifts.",
    descZh: "大樓入口與電梯轉乘大廳，支援空中轉乘。",
  },
  carpark: {
    type: "carpark",
    width: 2,
    cost: 2800,
    dailyUpkeep: 140,
    baseRentOrFee: 180,
    capacity: 4, // 4 parked cars
    minFloor: -3,
    maxFloor: -1,
    minStars: 1,
    color: "#94a3b8",
    accentColor: "#38bdf8",
    labelEn: "Car Park",
    labelZh: "地下停車場",
    descEn: "Basement parking for 4 cars. Boosts shopper & commuter arrivals!",
    descZh: "地下室專屬，可停4輛車並帶來通勤與購物人潮。",
  },
  mall: {
    type: "mall",
    width: 2,
    cost: 4200,
    dailyUpkeep: 260,
    baseRentOrFee: 210,
    capacity: 10,
    minFloor: 0,
    maxFloor: 8,
    minStars: 1,
    color: "#f9a8d4",
    accentColor: "#ec4899",
    labelEn: "Mall Boutique",
    labelZh: "商場精品店",
    descEn: "Bustling retail shop earning per visiting shopper.",
    descZh: "熱鬧商場店鋪，依照消費人潮賺取營業收益。",
  },
  foodcourt: {
    type: "foodcourt",
    width: 2,
    cost: 4800,
    dailyUpkeep: 300,
    baseRentOrFee: 240,
    capacity: 12,
    minFloor: 0,
    maxFloor: 14,
    minStars: 1,
    color: "#fdba74",
    accentColor: "#f97316",
    labelEn: "Cafe & Food Court",
    labelZh: "美食廣場與咖啡廳",
    descEn: "Lunchtime magnet! Boosts office & shopper happiness.",
    descZh: "午間人潮焦點，大幅提升上班族與顧客滿意度。",
  },
  commercial: {
    type: "commercial",
    width: 3,
    cost: 6500,
    dailyUpkeep: 380,
    baseRentOrFee: 1950,
    capacity: 12,
    minFloor: 1,
    maxFloor: 20,
    minStars: 1,
    color: "#7dd3fc",
    accentColor: "#0284c7",
    labelEn: "Commercial Office",
    labelZh: "商業辦公室",
    descEn: "High daily rent! Heavy 8–10 AM & 5–7 PM lift rush.",
    descZh: "高租金收益！上下班尖峰時段會考驗電梯運能。",
  },
  residential: {
    type: "residential",
    width: 3,
    cost: 7200,
    dailyUpkeep: 320,
    baseRentOrFee: 2150,
    capacity: 8,
    minFloor: 2,
    maxFloor: 20,
    minStars: 1,
    color: "#86efac",
    accentColor: "#16a34a",
    labelEn: "Residential Condo",
    labelZh: "景觀住宅公寓",
    descEn: "Cozy homes with evening return rush and steady rent.",
    descZh: "溫馨住宅空間，提供穩定租金與晚間消費客源。",
  },
  stairs: {
    type: "stairs",
    width: 1,
    cost: 1600,
    dailyUpkeep: 60,
    baseRentOrFee: 0,
    capacity: 16,
    minFloor: -3,
    maxFloor: 19,
    minStars: 1,
    color: "#cbd5e1",
    accentColor: "#6366f1",
    labelEn: "Escalator / Stairs",
    labelZh: "手扶梯 / 樓梯",
    descEn: "Zero-wait link between adjacent floors. Ideal for Mall & Car Park!",
    descZh: "連接相鄰樓層免等電梯，商場與停車場最佳幫手！",
  },
};

export interface LiftDef {
  type: LiftType;
  baseCost: number;
  extendCost: number;
  addCarCost: number;
  maxCars: number;
  carCapacity: number;
  speedFloorsPerSec: number;
  dailyUpkeepPerCar: number;
  minStars: number;
  defaultSpan: number;
  color: string;
  labelEn: string;
  labelZh: string;
  descEn: string;
  descZh: string;
}

export const LIFT_DEFS: Record<LiftType, LiftDef> = {
  standard: {
    type: "standard",
    baseCost: 5200,
    extendCost: 900,
    addCarCost: 3400,
    maxCars: 2,
    carCapacity: 8,
    speedFloorsPerSec: 3.2,
    dailyUpkeepPerCar: 220,
    minStars: 1,
    defaultSpan: 6,
    color: "#fbbf24",
    labelEn: "Standard Lift",
    labelZh: "一般電梯",
    descEn: "Stops at all served floors. Up to 2 cabins per shaft.",
    descZh: "每層皆停，單一井道最多可擴充 2 台車廂。",
  },
  express: {
    type: "express",
    baseCost: 9800,
    extendCost: 1400,
    addCarCost: 5600,
    maxCars: 3,
    carCapacity: 12,
    speedFloorsPerSec: 5.8,
    dailyUpkeepPerCar: 420,
    minStars: 1,
    defaultSpan: 10,
    color: "#38bdf8",
    labelEn: "Express Lift",
    labelZh: "高速特快電梯",
    descEn: "High-speed shaft serving Basement, Lobby & Sky Lobbies (every 5F) + top.",
    descZh: "高速大載量！直達地下室、大廳、每5層空中大廳與頂層。",
  },
};

export const LIFT_POLICY_INFO: Record<
  LiftPolicy,
  { labelEn: string; labelZh: string; hintEn: string; hintZh: string }
> = {
  balanced: {
    labelEn: "Balanced",
    labelZh: "均衡調度",
    hintEn: "Smart SCAN loop serving nearest calls in travel direction.",
    hintZh: "標準智慧雙向巡迴，依行進方向順路接客。",
  },
  up_peak: {
    labelEn: "Morning Up-Peak",
    labelZh: "早尖峰上行優先",
    hintEn: "Idle cars automatically stage at Lobby & Car Park for incoming commuters.",
    hintZh: "閒置車廂自動返回大廳與地下室，快速疏散上班人潮。",
  },
  down_peak: {
    labelEn: "Evening Down-Peak",
    labelZh: "晚尖峰下行優先",
    hintEn: "Idle cars stage at upper floors to clear office rush fast.",
    hintZh: "閒置車廂停駐高樓層，加速下班與散場疏運。",
  },
  express_mall: {
    labelEn: "Mall & Parking Shuttle",
    labelZh: "商場停車接駁",
    hintEn: "Prioritizes Basement Car Park, Ground Lobby, and Mall floors.",
    hintZh: "優先服務地下停車場、一樓大廳與商場樓層。",
  },
};

export function getMaxUnlockedFloor(stars: number, sandboxMode: boolean): number {
  if (sandboxMode) return MAX_FLOOR_CAP;
  const req = STAR_REQUIREMENTS.find((r) => r.star === stars) ?? STAR_REQUIREMENTS[0];
  return req.maxFloor;
}

export function getRushPhase(timeMinutes: number): RushPhase {
  const hour = (timeMinutes % 1440) / 60;
  if (hour >= 7.5 && hour < 10.0) return "morning_rush";
  if (hour >= 10.0 && hour < 11.5) return "midday";
  if (hour >= 11.5 && hour < 13.5) return "lunch_rush";
  if (hour >= 13.5 && hour < 17.0) return "afternoon";
  if (hour >= 17.0 && hour < 19.5) return "evening_rush";
  if (hour >= 19.5 && hour < 23.0) return "nightlife";
  return "late_night";
}

export function formatFloorLabel(floor: number): string {
  if (floor < 0) return `B${Math.abs(floor)}`;
  if (floor === 0) return "G";
  return `${floor}F`;
}

export function formatClock(timeMinutes: number): string {
  const normalized = ((Math.floor(timeMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function colToWorldX(col: number): number {
  return (col - GRID_COLS / 2 + 0.5) * TILE_WIDTH;
}

export function floorToWorldY(floor: number): number {
  return floor * FLOOR_HEIGHT;
}

export function isExpressStopFloor(shaft: { minFloor: number; maxFloor: number }, floor: number): boolean {
  if (floor < shaft.minFloor || floor > shaft.maxFloor) return false;
  if (floor <= 0) return true; // Serves basement car parks & ground lobby
  if (floor === shaft.maxFloor) return true;
  if (floor % 5 === 0) return true; // Sky lobby every 5 floors
  return false;
}
