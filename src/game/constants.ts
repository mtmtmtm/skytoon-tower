import type { CardinalDir, LiftPolicy, LiftType, RoomDef, RoomType, RushPhase } from "./types";

// 2D floorplate dimensions per floor (10 x 10 square skyscraper grid)
export const GRID_COLS = 10; // X axis: 0..9
export const GRID_ROWS = 10; // Z axis: 0..9 (0 = back/North, 9 = front/South)
export const MIN_FLOOR = -2; // B2
export const MAX_FLOOR_CAP = 16; // 16F

// 3D world dimensions (square 2D floor tiles)
export const TILE_SIZE = 2.2;
export const TILE_WIDTH = TILE_SIZE;
export const FLOOR_HEIGHT = 2.6;
export const TOWER_WIDTH = GRID_COLS * TILE_SIZE; // 22.0
export const TOWER_DEPTH = GRID_ROWS * TILE_SIZE; // 22.0

export const INITIAL_FUNDS = 55000;
export const SAVE_STORAGE_KEY = "skytoon_tower_save_v2";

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
    maxFloor: 6,
    minPopulation: 0,
    minSatisfaction: 0,
    maxAvgWait: 999,
    bonusCash: 0,
  },
  {
    star: 2,
    maxFloor: 9,
    minPopulation: 24,
    minSatisfaction: 62,
    maxAvgWait: 25,
    bonusCash: 15000,
    requireCarPark: true,
    requireMall: true,
  },
  {
    star: 3,
    maxFloor: 12,
    minPopulation: 52,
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
    maxFloor: 14,
    minPopulation: 88,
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
    maxFloor: 16,
    minPopulation: 125,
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
  corridor: {
    type: "corridor",
    width: 1,
    depth: 1,
    walkable: true,
    cost: 220,
    dailyUpkeep: 12,
    baseRentOrFee: 0,
    capacity: 12,
    minFloor: MIN_FLOOR,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#e2e8f0",
    accentColor: "#64748b",
    labelEn: "Corridor",
    labelZh: "走廊通道",
    descEn: "Walkable 2D hallway connecting rooms, lift wells, queues & stairs.",
    descZh: "可通行走廊，連結各房間、電梯井排隊區與樓梯。",
  },
  lobby: {
    type: "lobby",
    width: 1,
    depth: 1,
    walkable: true,
    cost: 550,
    dailyUpkeep: 28,
    baseRentOrFee: 0,
    capacity: 16,
    minFloor: 0,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#fde68a",
    accentColor: "#f59e0b",
    labelEn: "Lobby / Sky Lobby",
    labelZh: "大廳 / 空中大廳",
    descEn: "Grand entrance & spacious lift-queue transfer zone.",
    descZh: "寬敞入口與電梯轉乘排隊大廳，支援空中轉乘。",
  },
  carpark: {
    type: "carpark",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 2800,
    dailyUpkeep: 140,
    baseRentOrFee: 180,
    capacity: 4, // 4 parked cars
    minFloor: MIN_FLOOR,
    maxFloor: -1,
    minStars: 1,
    color: "#94a3b8",
    accentColor: "#38bdf8",
    labelEn: "Car Park (2×2)",
    labelZh: "地下停車場 (2×2)",
    descEn: "Basement bay for 4 cars. Connect a corridor to lift wells!",
    descZh: "地下室專屬，停放4輛車，請連接走廊通往電梯井。",
  },
  mall: {
    type: "mall",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 4200,
    dailyUpkeep: 260,
    baseRentOrFee: 210,
    capacity: 10,
    minFloor: 0,
    maxFloor: 8,
    minStars: 1,
    color: "#f9a8d4",
    accentColor: "#ec4899",
    labelEn: "Mall Shop (2×2)",
    labelZh: "商場精品店 (2×2)",
    descEn: "2D boutique shop facing the corridor. Earns per shopper!",
    descZh: "面向走廊的商場精品店，隨消費人潮賺取收益。",
  },
  foodcourt: {
    type: "foodcourt",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 4800,
    dailyUpkeep: 300,
    baseRentOrFee: 240,
    capacity: 12,
    minFloor: 0,
    maxFloor: 12,
    minStars: 1,
    color: "#fdba74",
    accentColor: "#f97316",
    labelEn: "Cafe & Food (2×2)",
    labelZh: "美食咖啡廳 (2×2)",
    descEn: "Lunchtime magnet! Boosts office & shopper happiness.",
    descZh: "午間人潮焦點，大幅提升上班族與顧客滿意度。",
  },
  commercial: {
    type: "commercial",
    width: 3,
    depth: 2,
    walkable: false,
    cost: 6500,
    dailyUpkeep: 380,
    baseRentOrFee: 1950,
    capacity: 12,
    minFloor: 1,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#7dd3fc",
    accentColor: "#0284c7",
    labelEn: "Office Suite (3×2)",
    labelZh: "商業辦公室 (3×2)",
    descEn: "High daily rent! Heavy morning & evening lift queues.",
    descZh: "高租金收益！上下班尖峰會產生真實電梯排隊人潮。",
  },
  residential: {
    type: "residential",
    width: 3,
    depth: 2,
    walkable: false,
    cost: 7200,
    dailyUpkeep: 320,
    baseRentOrFee: 2150,
    capacity: 8,
    minFloor: 2,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#86efac",
    accentColor: "#16a34a",
    labelEn: "Condo Apt (3×2)",
    labelZh: "景觀住宅 (3×2)",
    descEn: "Cozy 2D apartment with bedroom, living room & steady rent.",
    descZh: "溫馨平面住宅格局，提供穩定租金與晚間消費客源。",
  },
  stairs: {
    type: "stairs",
    width: 1,
    depth: 1,
    walkable: true,
    cost: 1600,
    dailyUpkeep: 60,
    baseRentOrFee: 0,
    capacity: 14,
    minFloor: MIN_FLOOR,
    maxFloor: MAX_FLOOR_CAP - 1,
    minStars: 1,
    color: "#cbd5e1",
    accentColor: "#6366f1",
    labelEn: "Escalator / Stairs",
    labelZh: "手扶梯 / 樓梯",
    descEn: "Zero-wait 1×1 link to the floor above. Great for Mall & B1!",
    descZh: "連接上下樓層免等電梯，商場與地下室必備！",
  },
};

export interface LiftDef {
  type: LiftType;
  baseCost: number;
  extendCost: number;
  carCapacity: number; // STRICTLY ONE car per lift well!
  speedFloorsPerSec: number;
  dailyUpkeep: number;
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
    baseCost: 4800,
    extendCost: 850,
    carCapacity: 6,
    speedFloorsPerSec: 3.1,
    dailyUpkeep: 210,
    minStars: 1,
    defaultSpan: 6,
    color: "#fbbf24",
    labelEn: "Standard Lift Well",
    labelZh: "一般電梯井",
    descEn: "1 lift car per 1×1 well (6 pax). Build multiple wells side-by-side for heavy traffic!",
    descZh: "單井單梯（載重6人），人潮多時請在走廊旁並排增建電梯井！",
  },
  express: {
    type: "express",
    baseCost: 8800,
    extendCost: 1300,
    carCapacity: 10,
    speedFloorsPerSec: 5.5,
    dailyUpkeep: 380,
    minStars: 1,
    defaultSpan: 9,
    color: "#38bdf8",
    labelEn: "Express Lift Well",
    labelZh: "特快電梯井",
    descEn: "1 high-speed car per well (10 pax). Serves Basement, Lobby, every 5F Sky Lobby & top.",
    descZh: "單井高速大車廂（載重10人），直達地下室、大廳、每5層空中大廳與頂層。",
  },
};

export const LIFT_POLICY_INFO: Record<
  LiftPolicy,
  { labelEn: string; labelZh: string; hintEn: string; hintZh: string }
> = {
  balanced: {
    labelEn: "Balanced",
    labelZh: "均衡調度",
    hintEn: "Smart SCAN loop serving nearest waiting queues in travel direction.",
    hintZh: "智慧雙向巡迴，依行進方向順路服務排隊樓層。",
  },
  up_peak: {
    labelEn: "Morning Up-Peak",
    labelZh: "早尖峰上行優先",
    hintEn: "Idle car stages at Ground Lobby / Basement to clear incoming lines fast.",
    hintZh: "空車自動返回大廳與地下室，快速消化上班排隊人潮。",
  },
  down_peak: {
    labelEn: "Evening Down-Peak",
    labelZh: "晚尖峰下行優先",
    hintEn: "Idle car stages at upper floors to evacuate office lines quickly.",
    hintZh: "空車停駐高樓層，加速下班時段排隊疏運。",
  },
  express_mall: {
    labelEn: "Mall & Parking Shuttle",
    labelZh: "商場停車接駁",
    hintEn: "Prioritizes Basement Car Park, Ground Lobby, and Mall queues.",
    hintZh: "優先服務地下停車場、一樓大廳與商場樓層排隊人潮。",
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
  return (col - GRID_COLS / 2 + 0.5) * TILE_SIZE;
}

export function rowToWorldZ(row: number): number {
  return (row - GRID_ROWS / 2 + 0.5) * TILE_SIZE;
}

export function floorToWorldY(floor: number): number {
  return floor * FLOOR_HEIGHT;
}

export function worldToGrid(x: number, z: number): { col: number; row: number } {
  const col = Math.floor(x / TILE_SIZE + GRID_COLS / 2);
  const row = Math.floor(z / TILE_SIZE + GRID_ROWS / 2);
  return { col, row };
}

export function dirToDelta(dir: CardinalDir): { dCol: number; dRow: number } {
  switch (dir) {
    case "n":
      return { dCol: 0, dRow: -1 };
    case "s":
      return { dCol: 0, dRow: 1 };
    case "e":
      return { dCol: 1, dRow: 0 };
    case "w":
      return { dCol: -1, dRow: 0 };
  }
}

export function isExpressStopFloor(shaft: { minFloor: number; maxFloor: number }, floor: number): boolean {
  if (floor < shaft.minFloor || floor > shaft.maxFloor) return false;
  if (floor <= 0) return true; // Serves basement car parks & ground lobby
  if (floor === shaft.maxFloor) return true;
  if (floor % 5 === 0) return true; // Sky lobby every 5 floors
  return false;
}
