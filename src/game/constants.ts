import type {
  CardinalDir,
  EfficiencyGrade,
  LiftPolicy,
  LiftType,
  LiftZoneMode,
  ManagementContract,
  RoomDef,
  RoomType,
  RushPhase,
  VipInspectionState,
} from "./types";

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
export const BASE_GRID_POWER_KW = 45;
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
    powerDrawKw: 0,
    minFloor: MIN_FLOOR,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#14b8a6",
    accentColor: "#0f766e",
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
    powerDrawKw: 1,
    minFloor: 0,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#fde68a",
    accentColor: "#f59e0b",
    labelEn: "Lobby / Sky Lobby",
    labelZh: "大廳 / 空中大廳",
    descEn: "High-capacity entrance & Sky Lobby hub—Express lifts auto-stop on any Sky Lobby floor!",
    descZh: "高容量入口與空中轉乘大廳！高速電梯會自動停靠任何建有空中大廳的樓層。",
  },
  carpark: {
    type: "carpark",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 2800,
    dailyUpkeep: 140,
    baseRentOrFee: 180,
    capacity: 4,
    powerDrawKw: 2,
    minFloor: MIN_FLOOR,
    maxFloor: -1,
    minStars: 1,
    color: "#94a3b8",
    accentColor: "#38bdf8",
    labelEn: "Car Park (2×2)",
    labelZh: "地下停車場 (2×2)",
    descEn: "Basement bay for 4 cars (-2 kW). Connect a corridor to lift wells!",
    descZh: "地下室專屬，停放4輛車（耗電2 kW），請連接走廊通往電梯井。",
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
    powerDrawKw: 3,
    minFloor: 0,
    maxFloor: 8,
    minStars: 1,
    color: "#f9a8d4",
    accentColor: "#ec4899",
    labelEn: "Mall Shop (2×2)",
    labelZh: "商場精品店 (2×2)",
    descEn: "2D boutique shop (-3 kW). Boosts nearby offices; keep away from condos & hotels.",
    descZh: "商場精品店（耗電3 kW），可加成附近辦公室，避免緊鄰住宅與飯店。",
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
    powerDrawKw: 4,
    minFloor: 0,
    maxFloor: 12,
    minStars: 1,
    color: "#fdba74",
    accentColor: "#f97316",
    labelEn: "Cafe & Food (2×2)",
    labelZh: "美食咖啡廳 (2×2)",
    descEn: "Lunch magnet (-4 kW)! Gives +10% amenity boost to offices within 2 floors.",
    descZh: "午間人潮焦點（耗電4 kW）！給予2層內辦公室 +10% 設施加成。",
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
    powerDrawKw: 5,
    minFloor: 1,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#7dd3fc",
    accentColor: "#0284c7",
    labelEn: "Office Suite (3×2)",
    labelZh: "商業辦公室 (3×2)",
    descEn: "High rent (-5 kW)! +12% outer-wall View Bonus & +10% Food/Mall Synergy. Press R to rotate.",
    descZh: "高租金（耗電5 kW）！靠外牆享 +12% 景觀加成、近餐飲享 +10% 加成（按 R 旋轉）。",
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
    powerDrawKw: 3,
    minFloor: 2,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#86efac",
    accentColor: "#16a34a",
    labelEn: "Condo Apt (3×2)",
    labelZh: "景觀住宅 (3×2)",
    descEn: "Steady rent (-3 kW)! +12% View Bonus on outer walls; -12% if touching noisy Mall/Power.",
    descZh: "穩定租金（耗電3 kW）！靠外牆享 +12% 景觀加成；緊鄰商場或機電房將扣分（按 R 旋轉）。",
  },
  stairs: {
    type: "stairs",
    width: 1,
    depth: 1,
    walkable: false,
    cost: 1600,
    dailyUpkeep: 60,
    baseRentOrFee: 0,
    capacity: 14,
    powerDrawKw: 1,
    minFloor: MIN_FLOOR,
    maxFloor: MAX_FLOOR_CAP - 1,
    minStars: 1,
    color: "#cbd5e1",
    accentColor: "#6366f1",
    labelEn: "Escalator / Stairs",
    labelZh: "手扶梯 / 樓梯",
    descEn: "Zero-wait 1×1 link to floor above (-1 kW). Keeps the tile above open & connects to a walkable corridor/lobby on both floors!",
    descZh: "連接上下樓層免等電梯（耗電1 kW），上方樓層同格保留為樓梯口，且上下皆須連通走廊或大廳！",
  },
  toilet: {
    type: "toilet",
    width: 2,
    depth: 1,
    walkable: false,
    cost: 1800,
    dailyUpkeep: 75,
    baseRentOrFee: 0,
    capacity: 6,
    powerDrawKw: 1,
    minFloor: MIN_FLOOR,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#a5f3fc",
    accentColor: "#0891b2",
    labelEn: "Toilet / Restroom (2×1)",
    labelZh: "洗手間 / 廁所 (2×1)",
    descEn: "Compact 2×1 restroom (-1 kW). Gives +8% comfort synergy to rooms within 1 floor & calms waiting commuters (-20% stress)!",
    descZh: "精巧 2×1 公共洗手間（耗電1 kW）。給予鄰近 1 層房間 +8% 舒適加成，並減緩同層候梯焦躁（-20% 壓力）！",
  },
  utility: {
    type: "utility",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 3800,
    dailyUpkeep: 210,
    baseRentOrFee: 0,
    capacity: 2,
    powerDrawKw: 0,
    powerSupplyKw: 60,
    minFloor: MIN_FLOOR,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#6ee7b7",
    accentColor: "#059669",
    labelEn: "Power & HVAC (2×2)",
    labelZh: "電力機電房 (2×2)",
    descEn: "Supplies +60 kW to prevent brownouts & keep lifts at 100% speed! Noisy near condos.",
    descZh: "提供 +60 kW 電力維持電梯滿速運作！請遠離住宅區避免噪音扣分。",
  },
  security: {
    type: "security",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 5200,
    dailyUpkeep: 260,
    baseRentOrFee: 0,
    capacity: 4,
    powerDrawKw: 3,
    minFloor: MIN_FLOOR,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 2,
    color: "#93c5fd",
    accentColor: "#2563eb",
    labelEn: "Security Hub (2×2)",
    labelZh: "保全管理室 (2×2)",
    descEn: "2★ Unlock (-3 kW). Calms lift queues within 1 floor (-45% stress!) & gives +6% room synergy.",
    descZh: "2★ 解鎖（耗電3 kW）。安撫鄰近樓層候梯焦躁（-45% 壓力），並提供房間 +6% 安心加成。",
  },
  hotel: {
    type: "hotel",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 6200,
    dailyUpkeep: 290,
    baseRentOrFee: 1850,
    capacity: 6,
    powerDrawKw: 4,
    minFloor: 2,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 2,
    color: "#d8b4fe",
    accentColor: "#9333ea",
    labelEn: "Hotel Suite (2×2)",
    labelZh: "精品飯店套房 (2×2)",
    descEn: "2★ Unlock (-4 kW). Lucrative evening check-ins & morning check-outs; loves quiet outer views!",
    descZh: "2★ 解鎖（耗電4 kW）。晚間入住、早晨退房帶來豐厚住宿營收，喜愛安靜外牆景觀。",
  },
  cinema: {
    type: "cinema",
    width: 3,
    depth: 2,
    walkable: false,
    cost: 9500,
    dailyUpkeep: 460,
    baseRentOrFee: 320,
    capacity: 18,
    powerDrawKw: 7,
    minFloor: 0,
    maxFloor: 10,
    minStars: 3,
    color: "#fda4af",
    accentColor: "#e11d48",
    labelEn: "Sky Cinema (3×2)",
    labelZh: "空中電影院 (3×2)",
    descEn: "3★ Unlock (-7 kW). Scheduled 13:00 / 17:30 / 20:30 showtimes create thrilling rush bursts & $320 tickets!",
    descZh: "3★ 解鎖（耗電7 kW）。定時 13:00／17:30／20:30 放映場次帶來大批購票人潮與高門票收益！",
  },
  helipad: {
    type: "helipad",
    width: 3,
    depth: 3,
    walkable: false,
    cost: 18000,
    dailyUpkeep: 620,
    baseRentOrFee: 650,
    capacity: 4,
    powerDrawKw: 6,
    minFloor: 4,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 4,
    color: "#fde047",
    accentColor: "#ca8a04",
    labelEn: "Rooftop Helipad (3×3)",
    labelZh: "頂樓停機坪 (3×3)",
    descEn: "4★ Unlock (-6 kW). Lands cartoon helicopters carrying wealthy VIPs straight to upper floors ($650/landing)!",
    descZh: "4★ 解鎖（耗電6 kW）。卡通直升機直降高樓層接送貴賓 VIP，每次降落賺取 $650！",
  },
};

export interface LiftDef {
  type: LiftType;
  baseCost: number;
  extendCost: number;
  carCapacity: number; // STRICTLY ONE car per lift well! 10 pax capacity!
  speedFloorsPerSec: number;
  dailyUpkeep: number;
  powerDrawKw: number;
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
    carCapacity: 10,
    speedFloorsPerSec: 3.2,
    dailyUpkeep: 210,
    powerDrawKw: 5,
    minStars: 1,
    defaultSpan: 6,
    color: "#fbbf24",
    labelEn: "Standard Lift Well",
    labelZh: "一般電梯井",
    descEn: "1 car per 1×1 well (10 pax, -5 kW). Place wells side-by-side to auto-form a Lift Bank!",
    descZh: "單井單梯（載重10人、耗電5 kW），並排建造會自動組成聯動電梯群組！",
  },
  express: {
    type: "express",
    baseCost: 8800,
    extendCost: 1300,
    carCapacity: 10,
    speedFloorsPerSec: 5.8,
    dailyUpkeep: 380,
    powerDrawKw: 8,
    minStars: 1,
    defaultSpan: 9,
    color: "#38bdf8",
    labelEn: "Express Lift Well",
    labelZh: "特快電梯井",
    descEn: "1 high-speed car per well (10 pax, -8 kW). Express trunk serving Basement, Lobby, Sky Lobbies & top.",
    descZh: "單井高速車廂（載重10人、耗電8 kW），直達地下室、大廳、空中大廳與頂層。",
  },
};

export const LIFT_POLICY_INFO: Record<
  LiftPolicy,
  { labelEn: string; labelZh: string; hintEn: string; hintZh: string }
> = {
  balanced: {
    labelEn: "Balanced",
    labelZh: "均衡調度",
    hintEn: "True SCAN loop picking up same-direction commuters along the way.",
    hintZh: "智慧雙向巡迴，行進途中順路載運同方向排隊乘客。",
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

export const LIFT_ZONE_INFO: Record<
  LiftZoneMode,
  { labelEn: string; labelZh: string; hintEn: string; hintZh: string }
> = {
  all: {
    labelEn: "All Floors",
    labelZh: "全樓層",
    hintEn: "Serves every floor in shaft span.",
    hintZh: "停靠井道範圍內所有樓層。",
  },
  low: {
    labelEn: "Low Zone",
    labelZh: "低樓層區",
    hintEn: "Serves basement, lobby, and lower half of shaft.",
    hintZh: "專責地下室、大廳與下半段樓層，縮短往返週期。",
  },
  high: {
    labelEn: "High Zone",
    labelZh: "高樓層區",
    hintEn: "Skips low floors and expresses from Lobby/Basement to upper half.",
    hintZh: "跳過低樓層，從大廳／地下室直達上半段樓層。",
  },
  odd: {
    labelEn: "Odd Floors",
    labelZh: "單數樓層",
    hintEn: "Serves Basement, Lobby, and odd floors (1F, 3F, 5F...).",
    hintZh: "停靠地下室、大廳與單數樓層（1F、3F、5F…）。",
  },
  even: {
    labelEn: "Even Floors",
    labelZh: "雙數樓層",
    hintEn: "Serves Basement, Lobby, and even floors (2F, 4F, 6F...).",
    hintZh: "停靠地下室、大廳與雙數樓層（2F、4F、6F…）。",
  },
};

export function createInitialVipInspection(): VipInspectionState {
  return {
    active: false,
    targetStar: 2,
    inspectorId: null,
    maxWaitAllowed: 25,
    observedWaitSec: 0,
    status: "idle",
  };
}

export function createInitialContracts(): ManagementContract[] {
  return [
    {
      id: "green_grid",
      titleEn: "Stable Power Grid",
      titleZh: "穩定電力網路",
      descEn: "Keep 100% Power Satisfaction with 20+ active people",
      descZh: "在 20 人以上運作時維持 100% 供電滿足率",
      reward: 6000,
      progress: 0,
      target: 20,
      completed: false,
    },
    {
      id: "smooth_logistics",
      titleEn: "Grade A Logistics",
      titleZh: "A 級垂直物流",
      descEn: "Reach 82%+ Tower Efficiency Score (Grade A / S)",
      descZh: "將大樓綜合效率評分提升至 82% 以上（A / S 級）",
      reward: 10000,
      progress: 0,
      target: 82,
      completed: false,
    },
    {
      id: "throughput_master",
      titleEn: "High-Throughput Hub",
      titleZh: "高吞吐量樞紐",
      descEn: "Deliver 35+ commuters today with Avg Wait ≤ 12s",
      descZh: "單日疏運 35 人以上且平均候梯 ≤ 12 秒",
      reward: 14000,
      progress: 0,
      target: 35,
      completed: false,
    },
    {
      id: "synergy_architect",
      titleEn: "2D Synergy Architect",
      titleZh: "平面動線大師",
      descEn: "Achieve +10% avg room synergy bonus across 8+ tenant rooms",
      descZh: "在 8 間以上租戶房間中達成平均 +10% 空間協同加成",
      reward: 18000,
      progress: 0,
      target: 10,
      completed: false,
    },
  ];
}

export function rotationToDir(rotation: 0 | 1 | 2 | 3): CardinalDir {
  switch (rotation) {
    case 0:
      return "s";
    case 1:
      return "e";
    case 2:
      return "n";
    case 3:
      return "w";
  }
}

export function getRotatedDimensions(
  def: Pick<RoomDef, "width" | "depth">,
  rotation: 0 | 1 | 2 | 3,
): { width: number; depth: number } {
  return rotation % 2 === 1
    ? { width: def.depth, depth: def.width }
    : { width: def.width, depth: def.depth };
}

export function getEfficiencyGrade(score: number): EfficiencyGrade {
  if (score >= 90) return "S";
  if (score >= 80) return "A";
  if (score >= 68) return "B";
  if (score >= 52) return "C";
  return "D";
}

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

export function oppositeCardinal(dir: CardinalDir): CardinalDir {
  switch (dir) {
    case "n":
      return "s";
    case "s":
      return "n";
    case "e":
      return "w";
    case "w":
      return "e";
  }
}

export function isExpressStopFloor(
  shaft: { minFloor: number; maxFloor: number },
  floor: number,
  skyLobbyFloors?: Set<number>,
): boolean {
  if (floor < shaft.minFloor || floor > shaft.maxFloor) return false;
  if (floor <= 0) return true; // Serves basement car parks & ground lobby
  if (floor === shaft.maxFloor) return true;
  if (floor % 5 === 0) return true; // Sky lobby every 5 floors
  if (skyLobbyFloors?.has(floor)) return true; // Any player-built Sky Lobby!
  return false;
}
