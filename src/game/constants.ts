import type {
  CardinalDir,
  EfficiencyGrade,
  LiftPolicy,
  LiftType,
  LiftZoneMode,
  ManagementContract,
  PersonRole,
  PlotBounds,
  RentTier,
  RoomDef,
  RoomType,
  RushPhase,
  Season,
  TechId,
  VipInspectionState,
} from "./types";

// Initial 2D floorplate dimensions (10 x 10 starter ground plot; player can expand E/W/N/S!)
export const GRID_COLS = 10; // initial X axis: 0..9
export const GRID_ROWS = 10; // initial Z axis: 0..9 (0 = back/North, 9 = front/South)
export const INITIAL_PLOT_BOUNDS: PlotBounds = {
  minCol: 0,
  maxCol: GRID_COLS - 1,
  minRow: 0,
  maxRow: GRID_ROWS - 1,
};
export const PLOT_LIMITS: PlotBounds = {
  minCol: -6,
  maxCol: 15,
  minRow: -4,
  maxRow: 13,
};
export const PLOT_EXPAND_STEP = 2;
export const LAND_EXPANSION_COST = 8000;
export const B1_CAR_IN_ROW = 5;
export const B1_CAR_OUT_ROW = 6;
export const B1_CAR_GATE_ROW = B1_CAR_IN_ROW; // West B1 garage portal row aligned with outdoor car ramp!
export const MIN_FLOOR = -2; // B2
export const MAX_FLOOR_CAP = 40; // 40F — unrestricted sky-high landmark height!

// 3D world dimensions (square 2D floor tiles)
export const TILE_SIZE = 2.2;
export const TILE_WIDTH = TILE_SIZE;
export const FLOOR_HEIGHT = 2.6;
export const TOWER_WIDTH = GRID_COLS * TILE_SIZE; // 22.0
export const TOWER_DEPTH = GRID_ROWS * TILE_SIZE; // 22.0

export const INITIAL_FUNDS = 55000;
export const MAX_ACTIVE_PEOPLE = 1000;
export const BASE_GRID_POWER_KW = 45;
export const FIRE_HELICOPTER_COST = 8000;
export const CONDO_SALE_PRICE = 12000;
export const CONDO_BUYBACK_MULTIPLIER = 1.25; // $15,000 buyback (> $12,000 sale price!)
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
    maxFloor: 40,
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
    labelEn: "Lobby / Corridor",
    labelZh: "大廳走廊",
    descEn: "Unified walkway! Auto-builds Grand Lobby on G & Sky Lobby floors (5F, 10F, 15F) and Corridor elsewhere.",
    descZh: "整合大廳與走廊！於一樓與空中大廳樓層（5F/10F/15F）自動建成大廳，其餘樓層為走廊通道。",
  },
  lobby: {
    type: "lobby",
    width: 1,
    depth: 1,
    walkable: true,
    cost: 220,
    dailyUpkeep: 18,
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
  door: {
    type: "door",
    width: 1,
    depth: 1,
    walkable: true,
    cost: 650,
    dailyUpkeep: 12,
    baseRentOrFee: 0,
    capacity: 16,
    powerDrawKw: 1,
    minFloor: 0,
    maxFloor: 0,
    minStars: 1,
    color: "#fbbf24",
    accentColor: "#b45309",
    labelEn: "Building Door (1×1)",
    labelZh: "建築大門 (1×1)",
    descEn: "Extra street-level glass entrance door on Ground (G) perimeter! Splits foot traffic across wings and boosts walk-in visitors.",
    descZh: "可建於一樓 (G) 外圍邊界的額外玻璃大門！分散各側翼人潮並提升路過訪客流量。",
  },
  garden: {
    type: "garden",
    width: 1,
    depth: 1,
    walkable: true,
    cost: 450,
    dailyUpkeep: 16,
    baseRentOrFee: 0,
    capacity: 12,
    powerDrawKw: 0,
    minFloor: 0,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#86efac",
    accentColor: "#16a34a",
    labelEn: "Sky Garden (1×1)",
    labelZh: "空中花園 (1×1)",
    descEn: "Lush walkable garden plaza! Grants +8% Garden Zen synergy to rooms on the same floor and calms commuters.",
    descZh: "可漫步的綠意空中花園！為同樓層房間帶來 +8% 綠意花園加成並舒緩通行者壓力。",
  },
  road: {
    type: "road",
    width: 1,
    depth: 1,
    walkable: true,
    cost: 280,
    dailyUpkeep: 10,
    baseRentOrFee: 0,
    capacity: 10,
    powerDrawKw: 0,
    minFloor: MIN_FLOOR,
    maxFloor: -1,
    minStars: 1,
    color: "#475569",
    accentColor: "#facc15",
    labelEn: "Car Road (1×1)",
    labelZh: "地下車道 (1×1)",
    descEn: "Basement road for BOTH cars & pedestrians! Connect from B1 West Gate (row 5) to 1×1 Car Parks & lifts.",
    descZh: "地下室車行與人行共用道路！從 B1 西側出入口（第5列）鋪設，連接 1×1 停車格與電梯。",
  },
  car_ramp: {
    type: "car_ramp",
    width: 2,
    depth: 1,
    walkable: true,
    cost: 950,
    dailyUpkeep: 20,
    baseRentOrFee: 0,
    capacity: 8,
    powerDrawKw: 0,
    minFloor: MIN_FLOOR,
    maxFloor: -2,
    minStars: 1,
    color: "#64748b",
    accentColor: "#f59e0b",
    labelEn: "Car Ramp (2×1)",
    labelZh: "地下車道坡道 (2×1)",
    descEn: "2×1 uphill/downhill car ramp placed on B2 to connect B2 roads seamlessly up to B1 roads! Press R to rotate.",
    descZh: "2×1 地下上下坡車道（建於 B2），串聯 B2 與 B1 車道，讓車輛順暢上下不同地下樓層！（按 R 旋轉）",
  },
  carpark: {
    type: "carpark",
    width: 1,
    depth: 1,
    walkable: false,
    cost: 1200,
    dailyUpkeep: 18,
    baseRentOrFee: 45,
    capacity: 1,
    powerDrawKw: 1,
    minFloor: MIN_FLOOR,
    maxFloor: -1,
    minStars: 1,
    color: "#94a3b8",
    accentColor: "#38bdf8",
    labelEn: "Car Park (1×1)",
    labelZh: "停車格 (1×1)",
    descEn: "1×1 basement parking bay for 1 car (-1 kW). Must touch a Car Road connected to B1 Entrance/Exit!",
    descZh: "1×1 地下停車格（停 1 輛車，耗電 1 kW），必須鄰接連通至 B1 出入口的地下車道！",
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
    dailyUpkeep: 520,
    baseRentOrFee: 1850,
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
    dailyUpkeep: 280,
    baseRentOrFee: 620,
    capacity: 6,
    powerDrawKw: 3,
    minFloor: 2,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#86efac",
    accentColor: "#16a34a",
    labelEn: "Condo Flat (3×2)",
    labelZh: "出售住宅 (3×2)",
    descEn: "Houses 4–6 residents! Sell flat immediately for +$12,000 & collect $620/day management fee (deleting requires $15,000 buyback).",
    descZh: "可容納 4–6 位住戶！完工立即出售獲利 +$12,000 並每日收取 $620 管理費（拆除需支付 $15,000 買回產權）。",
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
    labelEn: "Stairs (1×1)",
    labelZh: "樓梯 (1×1)",
    descEn: "Compact 1×1 switchback stairwell (-1 kW). Zero wait between adjacent floors, low upkeep, slower climb.",
    descZh: "精巧 1×1 折返樓梯間（耗電1 kW）。免等電梯、低維護費，但步行速度較慢。",
    tradeoffEn: "+Low cost & 1×1 footprint · −Slower climb, no mall flow bonus",
    tradeoffZh: "+低成本 1×1 佔地 · −上下較慢、無商場人流加成",
  },
  escalator: {
    type: "escalator",
    width: 2,
    depth: 1,
    walkable: false,
    cost: 3400,
    dailyUpkeep: 165,
    baseRentOrFee: 0,
    capacity: 28,
    powerDrawKw: 8,
    minFloor: 0,
    maxFloor: 14,
    minStars: 1,
    color: "#7dd3fc",
    accentColor: "#0284c7",
    labelEn: "Mall Escalator (2×1)",
    labelZh: "商場手扶梯 (2×1)",
    descEn: "Twin Up/Down motorized 2×1 mall escalator (-8 kW). Fast smooth glide between floors, boosts Mall/Food footfall & +8% Mall Flow!",
    descZh: "雙向電動 2×1 商場手扶梯（耗電8 kW）。快速平穩穿梭上下樓層，帶動商場與美食街人流 +8% 商場動線加成！",
    tradeoffEn: "+1.9× faster flow & +8% Mall boost · −High power (-8 kW), upkeep & mild hum near quiet rooms",
    tradeoffZh: "+1.9倍高速疏運與 +8% 商場加成 · −高耗電(-8 kW)、高維護費且鄰近安靜房間會產生噪音",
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
  housekeeping: {
    type: "housekeeping",
    width: 2,
    depth: 1,
    walkable: false,
    cost: 3600,
    dailyUpkeep: 180,
    baseRentOrFee: 0,
    capacity: 4,
    powerDrawKw: 2,
    minFloor: MIN_FLOOR,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 2,
    color: "#f5d0fe",
    accentColor: "#c026d3",
    labelEn: "Housekeeping (2×1)",
    labelZh: "房務清潔室 (2×1)",
    descEn: "2★ Unlock (-2 kW). Dispatches Housekeepers via Service Lifts to clean dirty Hotel suites before pests infest!",
    descZh: "2★ 解鎖（耗電2 kW）。派遣房務員搭乘勤務電梯清潔退房後的飯店套房，防止蟲害停業！",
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
  hotel_counter: {
    type: "hotel_counter",
    width: 2,
    depth: 1,
    walkable: false,
    cost: 3200,
    dailyUpkeep: 150,
    baseRentOrFee: 120,
    capacity: 8,
    powerDrawKw: 2,
    minFloor: 0,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 2,
    color: "#fde68a",
    accentColor: "#d97706",
    labelEn: "Hotel Counter (2×1)",
    labelZh: "飯店櫃檯 (2×1)",
    descEn: "2★ Unlock (-2 kW). Required front desk! Arriving hotel guests must check in here before heading to their room.",
    descZh: "2★ 解鎖（耗電2 kW）。飯店接待櫃檯！住客抵達大樓後必須先來此辦理入住，才能前往客房。",
  },
  hotel_single: {
    type: "hotel_single",
    width: 2,
    depth: 1,
    walkable: false,
    cost: 4200,
    dailyUpkeep: 340,
    baseRentOrFee: 980,
    capacity: 1,
    powerDrawKw: 3,
    minFloor: 2,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 2,
    color: "#e9d5ff",
    accentColor: "#a855f7",
    labelEn: "Single Hotel Room (2×1 · 1p)",
    labelZh: "單人飯店套房 (2×1 · 1人)",
    descEn: "2★ Unlock (-3 kW). Cozy single-bed room for 1 guest. Requires a Hotel Counter for check-in & Housekeeping after checkout!",
    descZh: "2★ 解鎖（耗電3 kW）。舒適單人床客房（1人），需設飯店櫃檯辦理入住，退房後須房務清潔。",
  },
  hotel: {
    type: "hotel",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 6200,
    dailyUpkeep: 540,
    baseRentOrFee: 1580,
    capacity: 4,
    powerDrawKw: 4,
    minFloor: 2,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 2,
    color: "#d8b4fe",
    accentColor: "#9333ea",
    labelEn: "Double Hotel Suite (2×2 · 4p)",
    labelZh: "四人雙床飯店套房 (2×2 · 4人)",
    descEn: "2★ Unlock (-4 kW). Spacious twin double-bed suite for 4 guests. Requires a Hotel Counter for check-in & Housekeeping!",
    descZh: "2★ 解鎖（耗電4 kW）。寬敞雙大床套房（4人），需設飯店櫃檯辦理入住並搭配房務清潔與飯店設施。",
  },
  gym: {
    type: "gym",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 5400,
    dailyUpkeep: 240,
    baseRentOrFee: 180,
    capacity: 10,
    powerDrawKw: 4,
    minFloor: 0,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 2,
    color: "#fed7aa",
    accentColor: "#ea580c",
    labelEn: "Gym Room (2×2)",
    labelZh: "健身房 (2×2)",
    descEn: "2★ Unlock (-4 kW). Treadmills & weights for hotel guests & tenants ($180 fee); gives +8% Hotel Facility synergy!",
    descZh: "2★ 解鎖（耗電4 kW）。配備跑步機與重訓設備（收費 $180），給予 3 層內飯店客房 +8% 設施加成！",
  },
  pool: {
    type: "pool",
    width: 3,
    depth: 2,
    walkable: false,
    cost: 8800,
    dailyUpkeep: 380,
    baseRentOrFee: 260,
    capacity: 14,
    powerDrawKw: 6,
    minFloor: 1,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 3,
    color: "#67e8f9",
    accentColor: "#0284c7",
    labelEn: "Swimming Pool (3×2)",
    labelZh: "空中游泳池 (3×2)",
    descEn: "3★ Unlock (-6 kW). Resort pool & sun loungers ($260 fee); boosts nearby hotel suites (+8% synergy) & weekend crowds!",
    descZh: "3★ 解鎖（耗電6 kW）。度假風泳池與躺椅（收費 $260），大幅提升飯店評價與週末觀光人潮！",
  },
  conference: {
    type: "conference",
    width: 3,
    depth: 2,
    walkable: false,
    cost: 8200,
    dailyUpkeep: 350,
    baseRentOrFee: 340,
    capacity: 16,
    powerDrawKw: 5,
    minFloor: 1,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 3,
    color: "#c7d2fe",
    accentColor: "#4f46e5",
    labelEn: "Conference Room (3×2)",
    labelZh: "會議廳 (3×2)",
    descEn: "3★ Unlock (-5 kW). Executive seminar & meeting hall ($340 fee) attracting business hotel guests & office teams!",
    descZh: "3★ 解鎖（耗電5 kW）。商務會議與研討大廳（收費 $340），吸引飯店商務客與上班族前來開會！",
  },
  hotel_restaurant: {
    type: "hotel_restaurant",
    width: 3,
    depth: 2,
    walkable: false,
    cost: 7400,
    dailyUpkeep: 330,
    baseRentOrFee: 290,
    capacity: 16,
    powerDrawKw: 5,
    minFloor: 0,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 2,
    color: "#fecdd3",
    accentColor: "#be123c",
    labelEn: "Hotel Restaurant (3×2)",
    labelZh: "飯店高級餐廳 (3×2)",
    descEn: "2★ Unlock (-5 kW). Fine-dining hall ($290/diner) for hotel guests & tower visitors; grants +8% Hotel Facility synergy!",
    descZh: "2★ 解鎖（耗電5 kW）。高級景觀餐飲廳（每位 $290），接待飯店住客與訪客並提供 +8% 飯店設施加成！",
  },
  medical: {
    type: "medical",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 7600,
    dailyUpkeep: 340,
    baseRentOrFee: 0,
    capacity: 6,
    powerDrawKw: 4,
    minFloor: 0,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 3,
    color: "#fecaca",
    accentColor: "#dc2626",
    labelEn: "Medical Center (2×2)",
    labelZh: "醫療中心 (2×2)",
    descEn: "3★ Unlock (-4 kW). Grants +8% Medical Care synergy within 2 floors & reduces commuter stress buildup by 30%!",
    descZh: "3★ 解鎖（耗電4 kW）。給予鄰近 2 層房間 +8% 醫療保障加成，並降低 30% 候梯壓力累積！",
  },
  museum: {
    type: "museum",
    width: 3,
    depth: 2,
    walkable: false,
    cost: 9500,
    dailyUpkeep: 340,
    baseRentOrFee: 320,
    capacity: 14,
    powerDrawKw: 4,
    minFloor: 1,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#fef3c7",
    accentColor: "#d97706",
    labelEn: "Sky Museum (3×2)",
    labelZh: "空中博物館 (3×2)",
    descEn: "Curate expedition relics to generate Buzz, donation box income, and Research Points!",
    descZh: "展出探險發掘的珍貴文物，創造話題熱度、捐款箱收入與科技研究點數！",
  },
  cinema: {
    type: "cinema",
    width: 3,
    depth: 2,
    heightFloors: 2,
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
    labelEn: "Sky Cinema (3×2×2)",
    labelZh: "挑高空中影城 (3×2×2)",
    descEn: "3★ Double-height 3×2×2 IMAX hall (-7 kW)! Spans 2 floors vertically; scheduled 13:00/17:30/20:30 showtimes earn $320/ticket!",
    descZh: "3★ 雙層挑高 3×2×2 影城（耗電7 kW）！橫跨兩層樓高，定時場次帶來大片人潮與高額門票！",
  },
  ski: {
    type: "ski",
    width: 3,
    depth: 2,
    heightFloors: 2,
    walkable: false,
    cost: 16500,
    dailyUpkeep: 580,
    baseRentOrFee: 420,
    capacity: 22,
    powerDrawKw: 10,
    minFloor: 1,
    maxFloor: MAX_FLOOR_CAP - 1,
    minStars: 3,
    color: "#bae6fd",
    accentColor: "#0284c7",
    labelEn: "Indoor Ski Slope (3×2×2)",
    labelZh: "室內滑雪場 (3×2×2)",
    descEn: "3★ Double-height 3×2×2 alpine ski dome (-10 kW)! Spans 2 floors with snow slope & chalet ($420/skier)!",
    descZh: "3★ 雙層挑高 3×2×2 室內滑雪場（耗電10 kW）！橫跨兩層的夢幻雪坡與木屋，每位遊客 $420！",
  },
  arcade: {
    type: "arcade",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 4600,
    dailyUpkeep: 240,
    baseRentOrFee: 220,
    capacity: 14,
    powerDrawKw: 5,
    minFloor: 0,
    maxFloor: 10,
    minStars: 1,
    color: "#e879f9",
    accentColor: "#a21caf",
    labelEn: "Arcade Shop (2×2)",
    labelZh: "電玩遊樂場 (2×2)",
    descEn: "Neon retro arcade & claw machines (-5 kW)! Draws lively afternoon, evening & weekend foot traffic ($220/player).",
    descZh: "霓虹復古電玩與夾娃娃機（耗電5 kW）！午後、夜間與週末吸引大批人潮（$220/位）。",
  },
  sport_center: {
    type: "sport_center",
    width: 3,
    depth: 2,
    heightFloors: 2,
    walkable: false,
    cost: 11500,
    dailyUpkeep: 420,
    baseRentOrFee: 310,
    capacity: 20,
    powerDrawKw: 7,
    minFloor: 0,
    maxFloor: MAX_FLOOR_CAP - 1,
    minStars: 2,
    color: "#fdba74",
    accentColor: "#ea580c",
    labelEn: "Indoor Sport Center (3×2×2)",
    labelZh: "室內運動中心 (3×2×2)",
    descEn: "2★ Double-height 3×2×2 indoor basketball & court hall (-7 kW)! Boosts condo & hotel attractiveness (+8% Family & Wellness)!",
    descZh: "2★ 雙層挑高 3×2×2 室內籃球與綜合球場（耗電7 kW）！提升鄰近住宅與飯店吸引力（+8% 親子樂活）！",
  },
  kid_center: {
    type: "kid_center",
    width: 2,
    depth: 2,
    walkable: false,
    cost: 5400,
    dailyUpkeep: 260,
    baseRentOrFee: 240,
    capacity: 16,
    powerDrawKw: 3,
    minFloor: 0,
    maxFloor: 10,
    minStars: 2,
    color: "#fde047",
    accentColor: "#f59e0b",
    labelEn: "Kid Center (2×2)",
    labelZh: "兒童遊樂中心 (2×2)",
    descEn: "2★ Colorful ball pit, slide & family playland (-3 kW)! Weekend magnet granting +8% Family & Wellness synergy to nearby condos & hotels!",
    descZh: "2★ 彩虹球池、溜滑梯與親子樂園（耗電3 kW）！週末人潮焦點，為鄰近 2 層住宅與飯店帶來 +8% 親子樂活加成！",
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
  metro: {
    type: "metro",
    width: 4,
    depth: 10,
    heightFloors: 2,
    walkable: false,
    cost: 38000,
    dailyUpkeep: 1100,
    baseRentOrFee: 850,
    capacity: 96,
    powerDrawKw: 14,
    minFloor: MIN_FLOOR,
    maxFloor: MIN_FLOOR,
    minStars: 4,
    color: "#bfdbfe",
    accentColor: "#1d4ed8",
    labelEn: "Subway Station (4×10×2 · B2–B1)",
    labelZh: "地下捷運站 (4×10×2 · B2–B1)",
    descEn: "4★ Unlock (B2–B1, 2-level). Lower B2 train & platform + upper B1 concourse with escalators & fare gates — floods your tower with massive footfall!",
    descZh: "4★ 解鎖（B2–B1 雙層巨型車站）。下層為列車月台、上層為大廳閘門與手扶梯，為整棟大樓帶來海量人潮與極高人流量！",
  },
  cathedral: {
    type: "cathedral",
    width: 4,
    depth: 3,
    walkable: false,
    cost: 42000,
    dailyUpkeep: 950,
    baseRentOrFee: 1400,
    capacity: 30,
    powerDrawKw: 8,
    minFloor: 6,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 5,
    color: "#fef08a",
    accentColor: "#b45309",
    labelEn: "Sky Cathedral (4×3 · 5★)",
    labelZh: "雲端大教堂 (4×3 · 5★)",
    descEn: "5★ Ultimate Crown (6F+, -8 kW). Unlocks the legendary 👑 TOWER Rating & hosts joyous Weekend Weddings!",
    descZh: "5★ 終極地標（6F以上、耗電8 kW）。解鎖傳奇 👑 TOWER 評級，週末舉辦盛大婚禮與鐘聲慶典！",
  },
  atrium: {
    type: "atrium",
    width: 1,
    depth: 1,
    walkable: false,
    cost: 350,
    dailyUpkeep: 10,
    baseRentOrFee: 0,
    capacity: 0,
    powerDrawKw: 0,
    minFloor: 0,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#e0f2fe",
    accentColor: "#38bdf8",
    labelEn: "Mall Atrium Void (1×1)",
    labelZh: "商場中庭挑空 (1×1)",
    descEn: "Open hollow floor tile with sleek glass balcony railings — paint multi-tile, multi-story mall atriums looking down onto shops & live stages!",
    descZh: "開放挑空的中庭空磚與玻璃護欄，可串聯出多層商場大中庭，俯瞰下方商店與演藝舞台！",
  },
  stage: {
    type: "stage",
    width: 6,
    depth: 2,
    walkable: false,
    cost: 12000,
    dailyUpkeep: 260,
    baseRentOrFee: 45,
    capacity: 56,
    powerDrawKw: 6,
    minFloor: 0,
    maxFloor: MAX_FLOOR_CAP,
    minStars: 1,
    color: "#c084fc",
    accentColor: "#9333ea",
    labelEn: "Performing Area (6×2)",
    labelZh: "演藝表演舞台 (6×2)",
    descEn: "Live 6×2 concert & show stage! Draws large crowds to gather, cheer & watch shows around the stage while boosting mall & atrium footfall.",
    descZh: "6×2 現場演藝舞台！舉辦精彩演出吸引大量群眾駐足圍觀歡呼，大幅帶動周圍商場與中庭人流！",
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

export const LIFT_DOOR_CYCLE_SEC = 1.5;
export const LIFT_DOOR_SLIDE_SEC = 0.25;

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
  service: {
    type: "service",
    baseCost: 5400,
    extendCost: 900,
    carCapacity: 10,
    speedFloorsPerSec: 3.8,
    dailyUpkeep: 240,
    powerDrawKw: 5,
    minStars: 2,
    defaultSpan: 8,
    color: "#f59e0b",
    labelEn: "Service Lift Well",
    labelZh: "勤務專用電梯井",
    descEn: "2★ Unlock (-5 kW). Staff-only elevator exclusively for Housekeepers & Security Firefighters!",
    descZh: "2★ 解鎖（耗電5 kW）。員工專用電梯，僅供房務員與消防保全迅速穿梭各樓層，不受乘客排隊阻擋！",
  },
};

export interface LiftUpgradeTier {
  level: 1 | 2 | 3;
  nameEn: string;
  nameZh: string;
  cost: number;
  speedMult: number;
  capacityBonus: number;
  extraUpkeep: number;
  extraPowerKw: number;
}

export const LIFT_UPGRADE_TIERS: Record<1 | 2 | 3, LiftUpgradeTier> = {
  1: {
    level: 1,
    nameEn: "Mk I Standard Drive",
    nameZh: "Lv.1 標準驅動",
    cost: 0,
    speedMult: 1.0,
    capacityBonus: 0,
    extraUpkeep: 0,
    extraPowerKw: 0,
  },
  2: {
    level: 2,
    nameEn: "Mk II Turbo Drive",
    nameZh: "Lv.2 高速渦輪驅動",
    cost: 4800,
    speedMult: 1.4,
    capacityBonus: 4,
    extraUpkeep: 140,
    extraPowerKw: 5,
  },
  3: {
    level: 3,
    nameEn: "Mk III Hyper Double-Deck",
    nameZh: "Lv.3 磁浮雙層超高速",
    cost: 9800,
    speedMult: 1.85,
    capacityBonus: 8,
    extraUpkeep: 310,
    extraPowerKw: 11,
  },
};

export function getLiftUpgradedStats(type: LiftType, level: 1 | 2 | 3 = 1, techs?: readonly TechId[]) {
  const base = LIFT_DEFS[type];
  const tier = LIFT_UPGRADE_TIERS[level] ?? LIFT_UPGRADE_TIERS[1];
  return {
    capacity: base.carCapacity + tier.capacityBonus + (techs?.includes("smart_dispatch") ? 2 : 0),
    speedFloorsPerSec: Math.round(base.speedFloorsPerSec * tier.speedMult * 10) / 10,
    dailyUpkeep: base.dailyUpkeep + tier.extraUpkeep,
    powerDrawKw: base.powerDrawKw + tier.extraPowerKw,
    tier,
  };
}

/** Daily power & HVAC utility bill per kW drawn across rooms and upgraded lifts (keeps economy challenging!). */
export const POWER_UTILITY_COST_PER_KW = 10;

/** Clear Benefit-vs-Expense trade-offs for every room type (shown in BuildDock & Inspector). */
export const ROOM_TRADEOFFS: Partial<Record<RoomType, { en: string; zh: string }>> = {
  commercial: {
    en: "+Steady office rent & Office ★ · −Heavy rush-hour lift load, power (-4 kW) & demands dining nearby",
    zh: "+穩定商辦租金與商辦星級 · −尖峰電梯重壓、耗電(-4 kW)且需鄰近餐飲",
  },
  mall: {
    en: "+Daytime sales & Mall ★ · −Emits noise (-14% near hotels/condos), litter & needs steady footfall",
    zh: "+日間業績與商場星級 · −製造噪音(-14% 干擾飯店/住宅)、垃圾且高度依賴人潮",
  },
  foodcourt: {
    en: "+Boosts nearby Offices (+10%) & Mall ★ · −High grease/noise (-14% near quiet rooms), litter & fire risk",
    zh: "+加成商辦(+10%)與商場星級 · −油煙噪音(-14% 干擾安靜區)、高垃圾量與火災風險",
  },
  hotel: {
    en: "+Premium nightly ADR & Hotel ★ · −Demands Reception, Housekeeping, Facilities & strict quiet zoning",
    zh: "+高額房費與飯店星級 · −需櫃檯、房務、飯店設施與嚴格安靜分區（髒亂零收入）",
  },
  hotel_single: {
    en: "+Compact nightly income & Hotel ★ · −Demands Reception, Housekeeping & quiet floors away from malls",
    zh: "+精巧房費與飯店星級 · −需櫃檯、房務與遠離商場的安靜樓層",
  },
  residential: {
    en: "+Instant $12k sale cash · −Strict quiet/security demands, permanent lift load & low net margin",
    zh: "+立即出售獲利 $12k · −極度怕吵怕髒、永久佔用電梯運力且長期利潤偏低",
  },
  escalator: {
    en: "+1.9× faster mall flow & +8% Mall boost · −High power (-8 kW), upkeep & mechanical hum near quiet rooms",
    zh: "+1.9倍高速疏運與 +8% 商場加成 · −高耗電(-8 kW)、維護費且鄰近安靜房會扣分",
  },
  stairs: {
    en: "+Cheap 1×1 vertical link (-1 kW) · −Slower climb, no mall flow synergy",
    zh: "+平價 1×1 垂直連通(-1 kW) · −步行較慢、無商場動線加成",
  },
  stage: {
    en: "+Massive Mall footfall magnet (+45) & Mall ★ · −Loud noise (-14% near hotels/condos), litter & high upkeep",
    zh: "+超強商場聚客磁鐵(+45人流)與商場星級 · −高音量噪音、垃圾與高額演藝維護費",
  },
  cinema: {
    en: "+Draws evening crowds & Mall ★ · −Double-height space, high power (-7 kW) & noise penalty to quiet rooms",
    zh: "+吸引晚間人潮與商場星級 · −佔用雙層空間、高耗電(-7 kW)與噪音干擾",
  },
  arcade: {
    en: "+Youth crowds & Mall ★ · −Noisy (-12% near quiet rooms), high power (-5 kW) & litter",
    zh: "+吸引年輕客群與商場星級 · −吵雜干擾、耗電(-5 kW)與垃圾量",
  },
  garden: {
    en: "+8% Garden Zen calm & offsets stress · −Zero direct revenue, costs space & daily upkeep",
    zh: "+8% 綠意減壓與舒緩焦躁 · −無直接收入，消耗樓面空間與維護費",
  },
  atrium: {
    en: "+8% Mall prestige & open sky view · −Sacrifices rentable floor tiles",
    zh: "+8% 商場挑空景觀加成 · −犧牲該格可出租營業面積",
  },
  toilet: {
    en: "+8% comfort & -20% queue stress · −No revenue, costs upkeep & plumbing power",
    zh: "+8% 舒適度與 -20% 排隊焦躁 · −無營收，消耗維護費與空間",
  },
  security: {
    en: "+6% calm, deploys Guards & fights fires · −High payroll upkeep ($260/day) & power",
    zh: "+6% 安心加成、派駐保全與滅火 · −高額人事維護費($260/日)與耗電",
  },
  housekeeping: {
    en: "+Keeps Hotels clean & earning · −Zero revenue, high daily payroll ($180/day)",
    zh: "+維持飯店清潔與房費收入 · −無營收，高額房務維護費($180/日)",
  },
  medical: {
    en: "+8% care synergy & heals illness/stress · −Zero direct rent, high upkeep ($290/day)",
    zh: "+8% 醫療安心與舒緩不適 · −無直接租金，高額維護費($290/日)",
  },
  hotel_counter: {
    en: "+Unlocks all Hotel check-ins & Hotel ★ · −Zero direct rent, costs lobby space & upkeep",
    zh: "+解鎖所有飯店入住與飯店星級 · −無直接租金，佔用大廳與維護費",
  },
  gym: {
    en: "+8% Hotel Facility synergy & boosts Hotel ★ · −High upkeep & power (-4 kW)",
    zh: "+8% 飯店設施加成與飯店星級 · −高維護費與耗電(-4 kW)",
  },
  pool: {
    en: "+8% Luxury Hotel synergy & boosts Hotel ★ · −Very high upkeep & heating power (-6 kW)",
    zh: "+8% 奢華飯店加成與飯店星級 · −極高維護費與加熱耗電(-6 kW)",
  },
  hotel_restaurant: {
    en: "+Fine dining revenue & Hotel ★ · −High upkeep, power (-5 kW) & needs steady traffic",
    zh: "+高檔餐飲收入與飯店星級 · −高維護費、耗電(-5 kW)且需足夠客源",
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
      id: "c-connected",
      titleEn: "Connected Tower Hub",
      titleZh: "暢通大樓",
      descEn: "Keep all rooms connected with 20+ people for 2 game hours",
      descZh: "連續 2 個遊戲小時維持所有房間連通，大樓內至少有 20 人",
      reward: 6000,
      progress: 0,
      target: 120,
      completed: false,
    },
    {
      id: "smooth_logistics",
      titleEn: "Grade A Logistics",
      titleZh: "A 級垂直物流",
      descEn: "Serve 15 people today, then maintain 82% efficiency with 15+ people for 90 game minutes",
      descZh: "當天疏運 15 人後，連續 90 個遊戲分鐘維持至少 82% 效率及 15 人在場",
      reward: 10000,
      progress: 0,
      target: 90,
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
      descEn: "Maintain +10% average synergy across 8+ tenant rooms for 1 game hour",
      descZh: "讓至少 8 間租戶房間連續 1 個遊戲小時維持平均 10% 協同加成",
      reward: 18000,
      progress: 0,
      target: 60,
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

/** SimTower 7-day calendar: 0=Mon..4=Fri (Weekday), 5=Sat, 6=Sun (Weekend). */
export function getDayOfWeek(day: number): number {
  const d = Math.max(1, Math.floor(day));
  return (d - 1) % 7;
}

export function isWeekendDay(day: number): boolean {
  return getDayOfWeek(day) >= 5;
}

const WEEKDAY_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const WEEKDAY_ZH = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"] as const;

export function formatDayOfWeek(day: number, lang: "en" | "zh"): string {
  const idx = getDayOfWeek(day);
  return lang === "zh" ? WEEKDAY_ZH[idx] : WEEKDAY_EN[idx];
}

export function isHotelRoomType(type: RoomType): boolean {
  return type === "hotel" || type === "hotel_single";
}

export function isHotelFacilityType(type: RoomType): boolean {
  return (
    type === "gym" ||
    type === "pool" ||
    type === "conference" ||
    type === "hotel_restaurant"
  );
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

export const DAYS_PER_QUARTER = 3;
export const TREASURE_REWARD = 25000;
export const RENT_TIER_META: Record<RentTier, { rentMult: number; satDelta: number; labelEn: string; labelZh: string }> = {
  low: { rentMult: 0.8, satDelta: 8, labelEn: "Low (-20%)", labelZh: "低廉 (-20%)" },
  normal: { rentMult: 1, satDelta: 0, labelEn: "Normal", labelZh: "標準" },
  high: { rentMult: 1.25, satDelta: -10, labelEn: "High (+25%)", labelZh: "高價 (+25%)" },
};
export function getYearAndQuarter(day: number): { year: number; quarter: 1 | 2 | 3 | 4 } {
  const q = Math.floor((Math.max(1, Math.floor(day)) - 1) / DAYS_PER_QUARTER);
  return { year: Math.floor(q / 4) + 1, quarter: (q % 4 + 1) as 1 | 2 | 3 | 4 };
}
export function getSeasonForQuarter(quarter: 1 | 2 | 3 | 4): Season {
  return (["spring", "summer", "autumn", "winter"] as const)[quarter - 1];
}
export const MAINTENANCE_REPAIR_COST = 350;

export function supportsRentTier(type: RoomType): boolean {
  return ["commercial", "mall", "foodcourt", "hotel", "hotel_single", "cinema", "museum", "ski", "arcade", "sport_center", "kid_center", "gym", "pool", "conference", "hotel_restaurant"].includes(type);
}

/** Rooms where prospective tenants decide whether to open shop based on floor footfall & rent. */
export function isFootfallLeasedRoom(type: RoomType): boolean {
  return (
    type === "mall" ||
    type === "foodcourt" ||
    type === "commercial" ||
    type === "cinema" ||
    type === "ski" ||
    type === "arcade" ||
    type === "sport_center" ||
    type === "kid_center" ||
    type === "hotel_restaurant"
  );
}

export function isStaffRole(role: PersonRole): boolean {
  return (
    role === "housekeeper" ||
    role === "firefighter" ||
    role === "security_guard" ||
    role === "cleaner"
  );
}

export const FOODCOURT_STYLES: ReadonlyArray<{ en: string; zh: string }> = [
  { en: "Classic Burger Diner", zh: "美式復古漢堡店" },
  { en: "Ramen & Sushi Bar", zh: "日式拉麵壽司吧" },
  { en: "Artisan Bakery Café", zh: "職人烘焙咖啡廳" },
  { en: "Fiesta Taco Plaza", zh: "墨西哥街頭塔可吧" },
];

export const HOTEL_RESTAURANT_STYLES: ReadonlyArray<{ en: string; zh: string }> = [
  { en: "French Candlelight Bistro", zh: "法式燭光餐酒館" },
  { en: "Teppanyaki & Sushi Lounge", zh: "鐵板燒懷石料理" },
  { en: "Italian Brick-Oven Trattoria", zh: "義式窯烤披薩餐廳" },
  { en: "Skyline Prime Steakhouse", zh: "高空景觀牛排館" },
];

export const RESIDENTIAL_STYLES: ReadonlyArray<{ en: string; zh: string }> = [
  { en: "Scandinavian Minimalist Loft", zh: "北歐極簡暖木宅" },
  { en: "Mid-Century Modern Flat", zh: "復古現代胡桃寓所" },
  { en: "Japanese Tatami Suite", zh: "日式和風榻榻米宅" },
  { en: "Penthouse Marble Luxury", zh: "大理石頂奢景觀宅" },
];
