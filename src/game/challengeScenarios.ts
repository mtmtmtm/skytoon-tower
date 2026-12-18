import {
  createInitialContracts,
  createInitialVipInspection,
  INITIAL_PLOT_BOUNDS,
  MAX_FLOOR_CAP,
} from "./constants";
import { assignLiftBanks, computeCarRoadPath, updateRoomConnectivity } from "./pathfinding";
import { makeLiftShaft, makeRoom, type PresetTowerState } from "./presets";
import {
  computeMetrics,
  createNotification,
  getCarParkingSlotPos,
  makePerson,
  nextEntityId,
  RAMP_X,
  STREET_IN_Z,
  STREET_START_X,
} from "./simulation";
import type {
  CarAgent,
  LiftShaft,
  PersonAgent,
  PlotBounds,
  RoomInstance,
} from "./types";
import type { WeeklyChallengeTemplate } from "./challengeWeekly";
import { getWeeklyPlotBounds } from "./challengeWeekly";

export type ScenarioId =
  | "first_property"
  | "shopping_paradise"
  | "parking_nightmare"
  | "monday_morning"
  | "rescue_tower"
  | "typhoon_night"
  | "cbd_spire"
  | "property_emperor";

export type ScenarioDifficulty = "easy" | "medium" | "hard" | "master";

export interface ScenarioDef {
  id: ScenarioId;
  order: number;
  difficulty: ScenarioDifficulty;
  titleEn: string;
  titleZh: string;
  subtitleEn: string;
  subtitleZh: string;
  briefingEn: string;
  briefingZh: string;
  goalSummaryEn: string;
  goalSummaryZh: string;
  adaptationNoteEn?: string;
  adaptationNoteZh?: string;
  timeLimitDays: number;
  bankruptcyLimit: number;
  startingFunds: number;
  startingStars: number;
  startDay: number;
  startTimeMinutes: number;
  initialActiveFloor: number;
  lockedPlotBounds?: PlotBounds;
  maxLifts?: number;
  forcesTyphoon?: boolean;
  rewardBadgeEn: string;
  rewardBadgeZh: string;
}

export const CBD_PLOT_BOUNDS: PlotBounds = {
  minCol: 1,
  maxCol: 8,
  minRow: 1,
  maxRow: 8,
};

export const SCENARIOS: ReadonlyArray<ScenarioDef> = [
  {
    id: "first_property",
    order: 1,
    difficulty: "easy",
    titleEn: "First Property",
    titleZh: "第一桶金物業",
    subtitleEn: "Turn a starter tower profitable within 30 days.",
    subtitleZh: "在 30 天內讓起步小樓轉虧為盈。",
    briefingEn:
      "You just acquired a modest 2-floor starter property with $24,000 in working capital. Lease offices and shops, keep every room connected, and grow a healthy profit before the 30-day investor audit.",
    briefingZh:
      "你剛接手一座兩層樓的起步物業，手頭僅有 $24,000 營運資金。在 30 天投資人審查前，拓展商辦與商場、維持全面連通並實現穩定獲利。",
    goalSummaryEn: "Net cashflow ≥ +$1,500/day, Funds ≥ $36,000, 0 disconnected rooms by Day 30.",
    goalSummaryZh: "第 30 天前達成每日淨利 ≥ $1,500、資金 ≥ $36,000 且無斷連房間。",
    timeLimitDays: 30,
    bankruptcyLimit: -10000,
    startingFunds: 24000,
    startingStars: 1,
    startDay: 1,
    startTimeMinutes: 8 * 60,
    initialActiveFloor: 1,
    rewardBadgeEn: "Property Founder",
    rewardBadgeZh: "新銳物業主",
  },
  {
    id: "shopping_paradise",
    order: 2,
    difficulty: "medium",
    titleEn: "Shopping Paradise",
    titleZh: "購物天堂",
    subtitleEn: "Welcome 1,000 daily shoppers in a single day.",
    subtitleZh: "單日吸引 1,000 位逛街訪客造訪商場。",
    briefingEn:
      "Turn this bustling retail podium into the city's flagship shopping destination! Combine malls, food courts, live stages, cinemas, escalators, and a B2 Subway Station to flood the halls with happy shoppers.",
    briefingZh:
      "把這座商場基座打造成全城旗艦購物中心！善用精品店、美食街、演藝舞台、影城、手扶梯與地下捷運站，引爆滿滿人潮。",
    goalSummaryEn: "1,000 cumulative shoppers in one day with ≥ 68% satisfaction by Day 14.",
    goalSummaryZh: "第 14 天前單日累積 1,000 名逛街訪客且滿意度 ≥ 68%。",
    adaptationNoteEn:
      "Engine cap is 1,000 simultaneous agents across all roles, so 1,000 daily shoppers tracks cumulative unique shopper arrivals within a single game day.",
    adaptationNoteZh:
      "因引擎同時在場上限為 1,000 人，本關以單日累計獨立逛街訪客人次計算 1,000 人目標。",
    timeLimitDays: 14,
    bankruptcyLimit: -25000,
    startingFunds: 115000,
    startingStars: 4,
    startDay: 1,
    startTimeMinutes: 7 * 60 + 30,
    initialActiveFloor: 0,
    rewardBadgeEn: "Retail Visionary",
    rewardBadgeZh: "零售策展大師",
  },
  {
    id: "parking_nightmare",
    order: 3,
    difficulty: "medium",
    titleEn: "Parking Nightmare",
    titleZh: "停車惡夢",
    subtitleEn: "Clear garage congestion without expanding the 10×10 plot.",
    subtitleZh: "在不擴展 10×10 基地的前提下徹底疏通停車擁堵。",
    briefingEn:
      "Commuters are gridlocked in a cramped, dead-end B1 garage and basement lift queues are boiling over. City zoning forbids buying extra land—re-engineer B1/B2 roads with a car ramp, expand bays to 24+, and clear the jam!",
    briefingZh:
      "狹窄的 B1 單線死路車庫嚴重塞車，地下電梯也大排長龍！市府禁止擴地，請善用 B2 車道坡道重整地下動線、擴充至 24 個以上車位並消除壅塞。",
    goalSummaryEn:
      "No plot expansion · 24+ parking bays · 0 blocked cars · Avg wait ≤ 14s & Efficiency ≥ 78% for 45 game min (by Day 10).",
    goalSummaryZh:
      "禁止擴地 · 24+ 停車格 · 零卡車 · 連續 45 遊戲分鐘維持候梯 ≤ 14秒且效率 ≥ 78%（10 天內）。",
    adaptationNoteEn:
      "Zoning freeze automatically blocks land expansion during this scenario so you cannot accidentally invalidate the run.",
    adaptationNoteZh:
      "本關啟用基地凍結規則，自動攔截擴地操作以免誤觸導致挑戰失效。",
    timeLimitDays: 10,
    bankruptcyLimit: -20000,
    startingFunds: 52000,
    startingStars: 3,
    startDay: 1,
    startTimeMinutes: 8 * 60,
    initialActiveFloor: -1,
    lockedPlotBounds: { ...INITIAL_PLOT_BOUNDS },
    rewardBadgeEn: "Traffic Tamer",
    rewardBadgeZh: "地下交通剋星",
  },
  {
    id: "monday_morning",
    order: 4,
    difficulty: "hard",
    titleEn: "Monday Morning",
    titleZh: "星期一早晨",
    subtitleEn: "Move 500 workers with a strict maximum of three lifts.",
    subtitleZh: "最多只能使用 3 座電梯，疏運 500 位上班族。",
    briefingEn:
      "It's 06:30 on Monday morning and corporate tenants are flooding in—but structural codes cap your core at 3 lift shafts! Upgrade lift drives, configure zoning/auto-schedule, add escalators/stairs for lower floors, and scale offices to handle 500 daily workers smoothly.",
    briefingZh:
      "週一清晨 06:30，上班人潮即將湧入，但結構規範限制全棟最多 3 座電梯井！升級高速雙層電梯、設定分層調度、在低樓層搭配樓梯與手扶梯，順暢疏運 500 名上班族。",
    goalSummaryEn:
      "Max 3 lifts · 500 daily workers (or simultaneous) · ≥ 300 office capacity · Avg wait ≤ 24s by Day 10.",
    goalSummaryZh:
      "上限 3 座電梯 · 單日 500 名上班族 · 商辦容量 ≥ 300 · 平均候梯 ≤ 24 秒（10 天內）。",
    adaptationNoteEn:
      "Because morning rush lasts 34 simulated seconds and 3 lifts cap instantaneous throughput, 500 workers counts unique worker arrivals across a single workday (or 500 simultaneous) while holding ≤ 3 lifts and ≤ 24s wait.",
    adaptationNoteZh:
      "考量早尖峰時長與 3 座電梯物理運能，500 上班族以單日累計上班族進場人次（或同時在場 500 人）計分，並須同時維持電梯 ≤ 3 座與候梯 ≤ 24 秒。",
    timeLimitDays: 10,
    bankruptcyLimit: -25000,
    startingFunds: 95000,
    startingStars: 4,
    startDay: 1,
    startTimeMinutes: 6 * 60 + 30,
    initialActiveFloor: 1,
    maxLifts: 3,
    rewardBadgeEn: "Rush-Hour Ace",
    rewardBadgeZh: "尖峰調度王牌",
  },
  {
    id: "rescue_tower",
    order: 5,
    difficulty: "hard",
    titleEn: "Rescue the Tower",
    titleZh: "拯救破產大樓",
    subtitleEn: "Revive a bankrupt, broken-down, infested building.",
    subtitleZh: "挽救一座負債累累、設備故障又蟲害肆虐的爛尾高樓。",
    briefingEn:
      "You bought this distressed tower at auction for -$8,000 cash. Lifts are broken, hotel rooms are infested with no housekeeping, overpriced offices are miserable, and bloated money-losing venues bleed cash daily. Liquidate dead weight, repair infrastructure, reconnect the tower, and restore solvency!",
    briefingZh:
      "你接手了一座資金 -$8,000 的破產大樓：電梯停擺、飯店套房沒有房務導致蟲害、辦公室高價低滿意度，還有高耗能賠錢設施。果斷拆除冗餘設施變現、修復故障、重整營運！",
    goalSummaryEn:
      "Funds ≥ $25,000 · Net cashflow ≥ +$1,500/day · Satisfaction ≥ 75% · 0 broken rooms/lifts & 0 infested hotels by Day 14.",
    goalSummaryZh:
      "第 14 天前達成資金 ≥ $25,000、每日淨利 ≥ $1,500、滿意度 ≥ 75%，且零故障與零蟲害。",
    adaptationNoteEn:
      "Starts in real debt (-$8,000) alongside high-upkeep salvageable venues (ski dome & pool) that refund 50% cash on demolition so repairs and restructuring are immediately playable.",
    adaptationNoteZh:
      "開局真實負債 -$8,000，並附帶可拆除變現 50% 現金的高耗能設施（滑雪場／泳池），讓玩家能立刻籌措維修與重整資金。",
    timeLimitDays: 14,
    bankruptcyLimit: -35000,
    startingFunds: -8000,
    startingStars: 3,
    startDay: 1,
    startTimeMinutes: 8 * 60 + 30,
    initialActiveFloor: 2,
    rewardBadgeEn: "Turnaround Legend",
    rewardBadgeZh: "企業重整傳奇",
  },
  {
    id: "typhoon_night",
    order: 6,
    difficulty: "medium",
    titleEn: "Typhoon Night",
    titleZh: "颱風夜防災",
    subtitleEn: "Keep essential services online through a Signal No. 8 typhoon.",
    subtitleZh: "在八號風球肆虐的夜晚維持關鍵民生與防災服務不中斷。",
    briefingEn:
      "A Signal No. 8 typhoon has just struck at nightfall! Ensure your tower has connected Security, Medical Center, Restroom, and Dining/Shelter facilities, keep aging lifts repaired, prevent fires or disconnections, and hold essential services steady through the storm.",
    briefingZh:
      "入夜時分八號風球突然來襲！立即建置並連通保全室、醫療中心、洗手間與餐飲庇護區，確保老舊電梯零故障、零火警且滿意度穩定，撐過狂風暴雨。",
    goalSummaryEn:
      "Security + Medical + Toilet + Dining connected, 0 broken lifts/fires/disconnections, Satisfaction ≥ 68% for 6 storm hours (360 game min) by Day 4.",
    goalSummaryZh:
      "第 4 天前在颱風下連續維持保全、醫療、洗手間、餐飲連通且零故障、零火警、滿意度 ≥ 68% 達 6 遊戲小時（360 分鐘）。",
    timeLimitDays: 4,
    bankruptcyLimit: -20000,
    startingFunds: 55000,
    startingStars: 3,
    startDay: 1,
    startTimeMinutes: 19 * 60,
    initialActiveFloor: 0,
    forcesTyphoon: true,
    rewardBadgeEn: "Storm Guardian",
    rewardBadgeZh: "風暴守護者",
  },
  {
    id: "cbd_spire",
    order: 7,
    difficulty: "hard",
    titleEn: "Central Business District",
    titleZh: "核心商務區尖塔",
    subtitleEn: "Reach Floor 50 on a tight 8×8 downtown parcel.",
    subtitleZh: "在受限的 8×8 市中心精巧基地上蓋到 50 樓。",
    briefingEn:
      "Downtown land prices are astronomical—your entire skyscraper must rise from a locked 8×8 parcel (64 tiles per floor). Design compact Sky Lobbies, Express/Local lift transfers, and profitable offices to top out at Floor 50 without ever expanding the footprint!",
    briefingZh:
      "市中心寸土寸金，基地嚴格鎖定為 8×8（每層僅 64 格）。巧妙規劃空中大廳、高速與區域電梯轉乘以及高效率商辦，不擴地直衝 50F 雲端！",
    goalSummaryEn:
      "Locked 8×8 plot · Connected room on Floor 50 (50F) · 0 disconnected rooms · Net cashflow ≥ $0 · Satisfaction ≥ 65% by Day 30.",
    goalSummaryZh:
      "鎖定 8×8 基地 · 於 50F 建成連通房間 · 零斷連 · 每日淨利 ≥ $0 · 滿意度 ≥ 65%（30 天內）。",
    adaptationNoteEn:
      `Engine height cap is ${MAX_FLOOR_CAP}F (unlocked at 5★) and save cap is 2,000 rooms. Starts at 5★ on a locked 8×8 lot so 50F is immediately buildable while staying well below the 2,000-room limit.`,
    adaptationNoteZh:
      `引擎樓高上限為 ${MAX_FLOOR_CAP}F（需 5★ 解鎖）且存檔上限為 2,000 房。本關以 5★ 鎖定 8×8 基地開局，確保可直接挑戰 50F 且不觸及房間數上限。`,
    timeLimitDays: 30,
    bankruptcyLimit: -30000,
    startingFunds: 240000,
    startingStars: 5,
    startDay: 1,
    startTimeMinutes: 8 * 60,
    initialActiveFloor: 4,
    lockedPlotBounds: { ...CBD_PLOT_BOUNDS },
    rewardBadgeEn: "CBD Spire Master",
    rewardBadgeZh: "商務區摩天巨匠",
  },
  {
    id: "property_emperor",
    order: 8,
    difficulty: "master",
    titleEn: "Property Emperor",
    titleZh: "地產帝王",
    subtitleEn: "Operate 3 connected profitable towers.",
    subtitleZh: "打造並營運 3 座相連且獲利的摩天大樓王國。",
    briefingEn:
      "Ascend from single-tower landlord to city-scale property emperor! Open the Transit tab to build skybridge-linked satellite towers until 3 connected towers operate in harmony, while generating $3,500+/day net profit and 72%+ satisfaction.",
    briefingZh:
      "從單棟業主晉升地產帝王！善用交通與空橋系統興建相連副塔，達成 3 座連通大樓同時營運，並連續維持每日淨利 $3,500 以上與 72% 以上滿意度。",
    goalSummaryEn:
      "3+ connected towers (via Transit) · Net cashflow ≥ +$3,500/day · Satisfaction ≥ 72% · 4★+ held for 60 game min by Day 30.",
    goalSummaryZh:
      "3 座以上連通大樓（含原塔）· 每日淨利 ≥ $3,500 · 滿意度 ≥ 72% · 4★ 以上維持 60 遊戲分鐘（30 天內）。",
    timeLimitDays: 30,
    bankruptcyLimit: -30000,
    startingFunds: 160000,
    startingStars: 4,
    startDay: 1,
    startTimeMinutes: 8 * 60,
    initialActiveFloor: 1,
    rewardBadgeEn: "Property Emperor",
    rewardBadgeZh: "地產帝王",
  },
];

export const SCENARIO_MAP: Record<ScenarioId, ScenarioDef> = Object.fromEntries(
  SCENARIOS.map((s) => [s.id, s]),
) as Record<ScenarioId, ScenarioDef>;

export function scoreScenario(id: ScenarioId, days: number, efficiency: number, satisfaction: number, cashflow: number) {
  const speed = Math.max(0, (SCENARIO_MAP[id].timeLimitDays - Math.max(1, days)) * 180);
  const profit = Math.max(0, Math.min(3000, Math.round(cashflow / 5)));
  return Math.max(500, Math.min(250_000,
    1500 + speed + Math.round(efficiency * 28) + Math.round(satisfaction * 18) + profit));
}

export function isValidScenarioId(id: unknown): id is ScenarioId {
  return typeof id === "string" && Object.hasOwn(SCENARIO_MAP, id);
}

function addCorridorSpine(
  rooms: RoomInstance[],
  minFloor: number,
  maxFloor: number,
  bounds: PlotBounds,
  entranceCol = 4,
  skyLobbyFloors: number[] = [],
) {
  const skySet = new Set(skyLobbyFloors);
  for (let f = minFloor; f <= maxFloor; f++) {
    const isLobby = f === 0 || skySet.has(f);
    for (let c = bounds.minCol; c <= bounds.maxCol; c++) {
      rooms.push(makeRoom(isLobby ? "lobby" : "corridor", f, c, 4));
    }
    if (f === 0) {
      for (let r = 5; r <= bounds.maxRow; r++) {
        rooms.push(makeRoom("lobby", 0, entranceCol, r));
      }
    }
  }
}

function seedCommuters(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  count: number,
  timeMinutes: number,
  preferredTypes?: ReadonlySet<string>,
): PersonAgent[] {
  const people: PersonAgent[] = [];
  const lobby = rooms
    .filter((r) => r.floor === 0 && r.type === "lobby" && r.connected)
    .sort((a, b) => b.row - a.row || Math.abs(a.col - 4) - Math.abs(b.col - 4))[0];
  if (!lobby) return people;
  const destinations = rooms.filter(
    (r) =>
      r.connected &&
      !r.vacant &&
      !r.brokenDown &&
      (preferredTypes
        ? preferredTypes.has(r.type)
        : r.type === "commercial" || r.type === "mall" || r.type === "foodcourt" || r.type === "residential"),
  );
  if (destinations.length === 0) return people;
  for (let i = 0; i < count; i++) {
    const dest = destinations[i % destinations.length];
    const role =
      dest.type === "commercial"
        ? "worker"
        : dest.type === "residential"
          ? "resident"
          : "shopper";
    const p = makePerson(role, lobby, dest, rooms, lifts, null, undefined, timeMinutes);
    if (p) people.push(p);
  }
  return people;
}

function finalizePreset(params: {
  funds: number;
  day: number;
  timeMinutes: number;
  stars: number;
  plotBounds: PlotBounds;
  rooms: RoomInstance[];
  lifts: LiftShaft[];
  people?: PersonAgent[];
  cars?: CarAgent[];
  bannerEn: string;
  bannerZh: string;
}): PresetTowerState {
  const lifts = assignLiftBanks(params.lifts);
  const rooms = updateRoomConnectivity(params.rooms, lifts, params.plotBounds);
  const people = params.people ?? [];
  const cars = params.cars ?? [];
  const metrics = computeMetrics(
    rooms,
    lifts,
    people,
    cars,
    undefined,
    params.timeMinutes,
    params.day,
    params.stars,
  );
  return {
    funds: params.funds,
    day: params.day,
    timeMinutes: params.timeMinutes,
    stars: params.stars,
    sandboxMode: false,
    plotBounds: { ...params.plotBounds },
    rooms,
    lifts,
    people,
    cars,
    metrics,
    telemetryHistory: [
      {
        timeMinutes: params.timeMinutes,
        avgWaitSec: metrics.avgLiftWaitSec,
        throughput: metrics.throughputPaxPerMin,
        waitingCount: 0,
        powerPct: metrics.powerSatisfaction,
      },
    ],
    contracts: createInitialContracts(),
    vipInspection: createInitialVipInspection(),
    visualEffects: [],
    notifications: [createNotification("star", params.bannerEn, params.bannerZh)],
  };
}

export function buildScenarioInitialState(scenarioId: ScenarioId): PresetTowerState {
  const def = SCENARIO_MAP[scenarioId];
  const bounds: PlotBounds = def.lockedPlotBounds
    ? { ...def.lockedPlotBounds }
    : { ...INITIAL_PLOT_BOUNDS };

  switch (scenarioId) {
    case "first_property": {
      const rooms: RoomInstance[] = [];
      const lifts: LiftShaft[] = [makeLiftShaft("standard", 4, 3, 0, 1)];
      addCorridorSpine(rooms, 0, 1, bounds, 4);
      rooms.push(
        makeRoom("stairs", 0, 5, 5, 3),
        makeRoom("mall", 0, 1, 2),
        makeRoom("commercial", 1, 0, 2),
      );
      const connectedRooms = updateRoomConnectivity(rooms, assignLiftBanks(lifts), bounds);
      const people = seedCommuters(connectedRooms, lifts, 8, def.startTimeMinutes);
      return finalizePreset({
        funds: def.startingFunds,
        day: def.startDay,
        timeMinutes: def.startTimeMinutes,
        stars: def.startingStars,
        plotBounds: bounds,
        rooms,
        lifts,
        people,
        bannerEn: "Scenario started: First Property — Reach +$1,500/day net profit & $36,000 funds by Day 30!",
        bannerZh: "情境開始：第一桶金物業 — 第 30 天前達成日淨利 $1,500 與資金 $36,000！",
      });
    }

    case "shopping_paradise": {
      const rooms: RoomInstance[] = [];
      const lifts: LiftShaft[] = [
        makeLiftShaft("standard", 4, 3, 0, 3),
        makeLiftShaft("standard", 5, 3, 0, 3),
        makeLiftShaft("express", 6, 3, 0, 3),
      ];
      addCorridorSpine(rooms, 0, 3, bounds, 4);
      rooms.push(
        makeRoom("escalator", 0, 1, 5, 0),
        makeRoom("escalator", 1, 7, 5, 0),
        makeRoom("mall", 0, 0, 2),
        makeRoom("mall", 0, 7, 2),
        makeRoom("foodcourt", 1, 0, 2),
        makeRoom("mall", 1, 7, 2),
        makeRoom("mall", 2, 0, 2),
        makeRoom("foodcourt", 2, 7, 2),
        makeRoom("toilet", 0, 6, 5),
        makeRoom("garden", 0, 3, 6),
        makeRoom("garden", 0, 5, 6),
      );
      const connectedRooms = updateRoomConnectivity(rooms, assignLiftBanks(lifts), bounds);
      const people = seedCommuters(
        connectedRooms,
        lifts,
        24,
        def.startTimeMinutes,
        new Set(["mall", "foodcourt"]),
      );
      return finalizePreset({
        funds: def.startingFunds,
        day: def.startDay,
        timeMinutes: def.startTimeMinutes,
        stars: def.startingStars,
        plotBounds: bounds,
        rooms,
        lifts,
        people,
        bannerEn: "Scenario started: Shopping Paradise — Welcome 1,000 daily shoppers by Day 14!",
        bannerZh: "情境開始：購物天堂 — 第 14 天前達成單日 1,000 位逛街訪客！",
      });
    }

    case "parking_nightmare": {
      const rooms: RoomInstance[] = [];
      const lifts: LiftShaft[] = [
        makeLiftShaft("standard", 4, 3, -1, 5),
        makeLiftShaft("standard", 5, 3, -1, 5),
      ];
      addCorridorSpine(rooms, 0, 5, bounds, 4);
      // Cramped B1 garage: single-lane dead-end road (row 5) with only 6 bays and NO B2 ramp!
      for (let c = 0; c <= 9; c++) rooms.push(makeRoom("corridor", -1, c, 4));
      for (const [rc, rr] of [
        [0, 5], [0, 6],
        [1, 5], [2, 5], [3, 5], [4, 5], [5, 5], [6, 5],
      ]) {
        rooms.push(makeRoom("road", -1, rc, rr));
      }
      for (const [pc, pr] of [
        [1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 6],
      ]) {
        rooms.push(makeRoom("carpark", -1, pc, pr));
      }
      // Busy upper tower driving high parking demand
      rooms.push(
        makeRoom("mall", 0, 0, 2),
        makeRoom("mall", 0, 7, 2),
        makeRoom("foodcourt", 1, 0, 2),
        makeRoom("mall", 1, 7, 2),
      );
      for (const f of [2, 3, 4, 5]) {
        rooms.push(
          makeRoom("commercial", f, 0, 2),
          makeRoom("commercial", f, 7, 2),
        );
      }

      const assignedLifts = assignLiftBanks(lifts);
      const connectedRooms = updateRoomConnectivity(rooms, assignedLifts, bounds);
      const people = seedCommuters(connectedRooms, assignedLifts, 32, def.startTimeMinutes);

      // Seed 5 arriving/jammed cars in the cramped garage
      const carparks = connectedRooms.filter((r) => r.type === "carpark" && r.connected);
      const cars: CarAgent[] = [];
      const colors = ["#ef4444", "#f59e0b", "#3b82f6", "#10b981", "#8b5cf6"];
      const styles: CarAgent["style"][] = ["sedan", "hatch", "van", "taxi", "sedan"];
      for (let i = 0; i < Math.min(5, carparks.length); i++) {
        const bay = carparks[i];
        const pos = getCarParkingSlotPos(bay, 0);
        const progress = 0.08 + i * 0.16;
        cars.push({
          id: nextEntityId("car"),
          color: colors[i % colors.length],
          style: styles[i % styles.length],
          state: "arriving",
          x: STREET_START_X + (RAMP_X - STREET_START_X) * progress,
          y: 0,
          z: STREET_IN_Z,
          rotationY: Math.PI,
          parkedRoomId: bay.id,
          parkedFloor: bay.floor,
          parkedCol: pos.col,
          parkedRow: pos.row,
          slotIndex: 0,
          ownerPersonId: null,
          progress,
          blockedSeconds: i < 2 ? 2.5 : 0,
          roadPath: computeCarRoadPath(bay, connectedRooms, bounds) ?? undefined,
        });
      }

      return finalizePreset({
        funds: def.startingFunds,
        day: def.startDay,
        timeMinutes: def.startTimeMinutes,
        stars: def.startingStars,
        plotBounds: bounds,
        rooms,
        lifts,
        people,
        cars,
        bannerEn: "Scenario started: Parking Nightmare — Build 24+ bays on B1/B2 without expanding land & clear the jam!",
        bannerZh: "情境開始：停車惡夢 — 不擴地擴充 B1/B2 至 24+ 車位並解除壅塞！",
      });
    }

    case "monday_morning": {
      const rooms: RoomInstance[] = [];
      const lifts: LiftShaft[] = [
        makeLiftShaft("standard", 4, 3, 0, 8),
        makeLiftShaft("standard", 5, 3, 0, 8),
        makeLiftShaft("standard", 6, 3, 0, 8),
      ];
      addCorridorSpine(rooms, 0, 8, bounds, 4, [5]);
      rooms.push(
        makeRoom("stairs", 0, 3, 5, 1),
        makeRoom("foodcourt", 0, 0, 2),
        makeRoom("mall", 0, 7, 2),
        makeRoom("foodcourt", 5, 7, 2),
        makeRoom("toilet", 1, 5, 5),
        makeRoom("toilet", 5, 1, 5),
      );
      for (const f of [1, 2, 3, 4, 6, 7, 8]) {
        rooms.push(
          makeRoom("commercial", f, 0, 2),
          makeRoom("commercial", f, 7, 2),
          makeRoom("commercial", f, 0, 5),
        );
      }
      const assignedLifts = assignLiftBanks(lifts);
      const connectedRooms = updateRoomConnectivity(rooms, assignedLifts, bounds);
      const people = seedCommuters(
        connectedRooms,
        assignedLifts,
        28,
        def.startTimeMinutes,
        new Set(["commercial"]),
      );
      return finalizePreset({
        funds: def.startingFunds,
        day: def.startDay,
        timeMinutes: def.startTimeMinutes,
        stars: def.startingStars,
        plotBounds: bounds,
        rooms,
        lifts,
        people,
        bannerEn: "Scenario started: Monday Morning — Move 500 daily workers using at most 3 lifts!",
        bannerZh: "情境開始：星期一早晨 — 最多 3 座電梯，疏運 500 位上班族！",
      });
    }

    case "rescue_tower": {
      const rooms: RoomInstance[] = [];
      const brokenLift = makeLiftShaft("standard", 5, 3, 0, 7);
      brokenLift.brokenDown = true;
      brokenLift.reliability = 12;
      const workingLift = makeLiftShaft("standard", 4, 3, 0, 7);
      workingLift.reliability = 42;
      const bloatedExpress = makeLiftShaft("express", 6, 3, 0, 7);
      bloatedExpress.reliability = 55;
      const lifts: LiftShaft[] = [workingLift, brokenLift, bloatedExpress];

      addCorridorSpine(rooms, 0, 7, bounds, 4);
      // Leave col 8 on 3F missing a corridor? Keep spines intact so it's legible, and create real broken/infested/bloated assets
      const hotelCounter = makeRoom("hotel_counter", 0, 7, 5);
      const badOffice1 = makeRoom("commercial", 1, 0, 2);
      badOffice1.rentTier = "high";
      badOffice1.satisfaction = 44;
      badOffice1.brokenDown = true;
      badOffice1.reliability = 14;

      const badOffice2 = makeRoom("commercial", 1, 7, 2);
      badOffice2.rentTier = "high";
      badOffice2.satisfaction = 46;

      const badOffice3 = makeRoom("commercial", 2, 0, 2);
      badOffice3.rentTier = "high";
      badOffice3.satisfaction = 42;
      badOffice3.brokenDown = true;
      badOffice3.reliability = 18;

      const badMall = makeRoom("mall", 0, 0, 2);
      badMall.rentTier = "high";
      badMall.satisfaction = 48;
      badMall.brokenDown = true;
      badMall.reliability = 16;

      // Expensive idle money-losing venues the player can demolish for 50% salvage cash!
      const bloatedSki = makeRoom("ski", 3, 7, 2); // $16,500 build -> $8,250 salvage, high $580/day upkeep!
      bloatedSki.rentTier = "high";
      bloatedSki.satisfaction = 45;

      const bloatedPool = makeRoom("pool", 2, 7, 2); // $8,800 build -> $4,400 salvage!
      bloatedPool.rentTier = "high";
      bloatedPool.satisfaction = 48;

      // Infested hotel suites (missing Housekeeping!)
      const infested1 = makeRoom("hotel", 5, 0, 2);
      infested1.cleanliness = "infested";
      infested1.dirtySeconds = 95;
      infested1.satisfaction = 35;

      const infested2 = makeRoom("hotel", 5, 7, 2);
      infested2.cleanliness = "infested";
      infested2.dirtySeconds = 85;
      infested2.satisfaction = 38;

      const dirty3 = makeRoom("hotel_single", 6, 0, 2);
      dirty3.cleanliness = "dirty";
      dirty3.dirtySeconds = 35;
      dirty3.satisfaction = 50;

      const office4 = makeRoom("commercial", 6, 7, 2);
      office4.rentTier = "high";
      office4.satisfaction = 49;

      const office5 = makeRoom("commercial", 7, 0, 2);
      office5.rentTier = "high";
      office5.satisfaction = 45;

      rooms.push(
        hotelCounter,
        badMall,
        badOffice1,
        badOffice2,
        badOffice3,
        bloatedPool,
        bloatedSki,
        infested1,
        infested2,
        dirty3,
        office4,
        office5,
      );

      const assignedLifts = assignLiftBanks(lifts);
      const connectedRooms = updateRoomConnectivity(rooms, assignedLifts, bounds);
      const people = seedCommuters(connectedRooms, assignedLifts, 12, def.startTimeMinutes);

      return finalizePreset({
        funds: def.startingFunds,
        day: def.startDay,
        timeMinutes: def.startTimeMinutes,
        stars: def.startingStars,
        plotBounds: bounds,
        rooms,
        lifts,
        people,
        bannerEn: "Scenario started: Rescue the Tower — Sell bloated venues, fix broken lifts/rooms, clean infested hotels & reach $25k!",
        bannerZh: "情境開始：拯救破產大樓 — 拆除虧損設施變現、修復電梯與蟲害套房，重返 $25,000 獲利！",
      });
    }

    case "typhoon_night": {
      const rooms: RoomInstance[] = [];
      const liftA = makeLiftShaft("standard", 4, 3, 0, 5);
      liftA.reliability = 52;
      const liftB = makeLiftShaft("standard", 5, 3, 0, 5);
      liftB.reliability = 48;
      const lifts: LiftShaft[] = [liftA, liftB];

      addCorridorSpine(rooms, 0, 5, bounds, 4);
      // Mixed tower with guests/residents & lobby, intentionally missing Security & Medical so the player must deploy emergency services!
      rooms.push(
        makeRoom("mall", 0, 0, 2),
        makeRoom("hotel_counter", 0, 7, 2),
        makeRoom("foodcourt", 1, 0, 2),
        makeRoom("mall", 1, 7, 2),
        makeRoom("toilet", 1, 5, 5),
        makeRoom("commercial", 2, 0, 2),
        makeRoom("commercial", 2, 7, 2),
        makeRoom("hotel", 3, 0, 2),
        makeRoom("hotel", 3, 7, 2),
        makeRoom("residential", 4, 0, 2),
        makeRoom("residential", 4, 7, 2),
        makeRoom("residential", 5, 0, 2),
        makeRoom("residential", 5, 7, 2),
      );

      const assignedLifts = assignLiftBanks(lifts);
      const connectedRooms = updateRoomConnectivity(rooms, assignedLifts, bounds);
      const people = seedCommuters(connectedRooms, assignedLifts, 22, def.startTimeMinutes);

      return finalizePreset({
        funds: def.startingFunds,
        day: def.startDay,
        timeMinutes: def.startTimeMinutes,
        stars: def.startingStars,
        plotBounds: bounds,
        rooms,
        lifts,
        people,
        bannerEn: "Typhoon Signal No. 8! Deploy Security, Medical, Restroom & Dining shelter and keep all systems online!",
        bannerZh: "八號風球來襲！立即部署保全室、醫療中心、洗手間與餐飲庇護，維持全棟正常運作！",
      });
    }

    case "cbd_spire": {
      const rooms: RoomInstance[] = [];
      const lifts: LiftShaft[] = [
        makeLiftShaft("standard", 4, 3, 0, 5),
        makeLiftShaft("express", 5, 3, 0, 5),
      ];
      addCorridorSpine(rooms, 0, 5, bounds, 4, [5]);
      // Compact 8x8 starter core (cols 1..8, rows 1..8)
      rooms.push(
        makeRoom("mall", 0, 1, 2),
        makeRoom("foodcourt", 0, 6, 2),
        makeRoom("commercial", 1, 1, 2),
        makeRoom("commercial", 1, 6, 2),
        makeRoom("commercial", 2, 1, 2),
        makeRoom("commercial", 2, 6, 2),
        makeRoom("commercial", 3, 1, 2),
        makeRoom("commercial", 4, 6, 2),
        makeRoom("toilet", 1, 6, 5),
      );

      const assignedLifts = assignLiftBanks(lifts);
      const connectedRooms = updateRoomConnectivity(rooms, assignedLifts, bounds);
      const people = seedCommuters(connectedRooms, assignedLifts, 20, def.startTimeMinutes);

      return finalizePreset({
        funds: def.startingFunds,
        day: def.startDay,
        timeMinutes: def.startTimeMinutes,
        stars: def.startingStars,
        plotBounds: bounds,
        rooms,
        lifts,
        people,
        bannerEn: "Scenario started: Central Business District — Top out at Floor 50 on your locked 8×8 lot!",
        bannerZh: "情境開始：核心商務區尖塔 — 在鎖定 8×8 基地上直衝 50F 雲端！",
      });
    }

    case "property_emperor": {
      const rooms: RoomInstance[] = [];
      const lifts: LiftShaft[] = [
        makeLiftShaft("standard", 4, 3, 0, 7),
        makeLiftShaft("standard", 5, 3, 0, 7),
        makeLiftShaft("express", 6, 3, 0, 7),
      ];
      addCorridorSpine(rooms, 0, 7, bounds, 4, [5]);
      rooms.push(
        makeRoom("mall", 0, 0, 2),
        makeRoom("mall", 0, 7, 2),
        makeRoom("foodcourt", 1, 0, 2),
        makeRoom("foodcourt", 1, 7, 2),
        makeRoom("toilet", 1, 5, 5),
        makeRoom("security", 0, 0, 6),
        makeRoom("garden", 0, 3, 6),
        makeRoom("garden", 0, 5, 6),
      );
      for (const f of [2, 3, 4, 5]) {
        rooms.push(
          makeRoom("commercial", f, 0, 2),
          makeRoom("commercial", f, 7, 2),
        );
      }
      for (const f of [6, 7]) {
        rooms.push(
          makeRoom("residential", f, 0, 2),
          makeRoom("residential", f, 7, 2),
        );
      }

      const assignedLifts = assignLiftBanks(lifts);
      const connectedRooms = updateRoomConnectivity(rooms, assignedLifts, bounds);
      const people = seedCommuters(connectedRooms, assignedLifts, 34, def.startTimeMinutes);

      return finalizePreset({
        funds: def.startingFunds,
        day: def.startDay,
        timeMinutes: def.startTimeMinutes,
        stars: def.startingStars,
        plotBounds: bounds,
        rooms,
        lifts,
        people,
        bannerEn: "Scenario started: Property Emperor — Connect 3 profitable towers via Transit skybridges!",
        bannerZh: "情境開始：地產帝王 — 透過交通空橋串聯 3 座獲利大樓！",
      });
    }
  }
}

export function buildWeeklyInitialState(
  weekKey: string,
  template: WeeklyChallengeTemplate,
): PresetTowerState {
  const bounds = getWeeklyPlotBounds(template);
  const rooms: RoomInstance[] = [];
  const lifts: LiftShaft[] = [
    makeLiftShaft("standard", 4, 3, 0, 4),
    makeLiftShaft("standard", 5, 3, 0, 4),
  ];
  addCorridorSpine(rooms, 0, 4, bounds, 4);
  const leftCol = bounds.minCol;
  const rightCol = bounds.maxCol - 2;
  rooms.push(
    makeRoom("mall", 0, leftCol, 2),
    makeRoom("foodcourt", 0, Math.max(leftCol + 2, bounds.maxCol - 1), 2),
    makeRoom("commercial", 1, leftCol, 2),
    makeRoom("commercial", 1, rightCol, 2),
    makeRoom("commercial", 2, leftCol, 2),
    makeRoom("toilet", 1, Math.min(bounds.maxCol - 1, 6), 5),
  );
  const assignedLifts = assignLiftBanks(lifts);
  const connectedRooms = updateRoomConnectivity(rooms, assignedLifts, bounds);
  const people = seedCommuters(connectedRooms, assignedLifts, 16, 8 * 60);

  return finalizePreset({
    funds: template.startingFunds,
    day: 1,
    timeMinutes: 8 * 60,
    stars: template.startingStars,
    plotBounds: bounds,
    rooms,
    lifts,
    people,
    bannerEn: `Weekly Challenge (${weekKey}): ${template.titleEn} — Score ${template.targetScore.toLocaleString()}+ by Day ${template.timeLimitDays}!`,
    bannerZh: `每週挑戰（${weekKey}）：${template.titleZh} — 第 ${template.timeLimitDays} 天前衝刺 ${template.targetScore.toLocaleString()}+ 分！`,
  });
}
