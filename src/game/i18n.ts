import type { Language, RushPhase } from "./types";

const DICT = {
  en: {
    // Brand & TopBar
    gameTitle: "SkyToon Tower",
    sandbox: "Sandbox",
    sandboxUnlimited: "∞ Sandbox",
    perDay: "/day",
    dayPrefix: "Day",
    people: "People",
    parkedCars: "Parked Cars",
    happiness: "Happiness",
    avgWait: "Lift Wait",
    pause: "Pause",
    analytics: "Traffic",
    save: "Save",
    load: "Load",
    towerMenu: "Tower",
    demoTower: "Load Demo Tower",
    newTower: "Start Fresh Tower",
    mute: "Mute Audio",
    unmute: "Unmute Audio",
    help: "Guide",

    // Star Tooltip
    starRating: "Tower Rating",
    maxStarReached: "Maximum 5★ Skyscraper Master!",
    nextStarGoal: "Next Star Goal",
    reqPopulation: "Population",
    reqSatisfaction: "Happiness",
    reqMaxWait: "Avg Lift Wait",
    reqZones: "Required Zones",
    unlocksUpTo: "Unlocks up to",
    rewardBonus: "Bonus",
    zoneCarPark: "Car Park",
    zoneMall: "Mall",
    zoneOffice: "Office",
    zoneCondo: "Condo",

    // BuildDock Categories & Tools
    catTools: "Tools",
    catZones: "Zones",
    catTransit: "Transit",
    toolSelect: "Select",
    toolDemolish: "Demolish",
    toolLobby: "Lobby",
    toolCarpark: "Car Park",
    toolMall: "Mall",
    toolFoodcourt: "Food",
    toolCommercial: "Office",
    toolResidential: "Condo",
    toolStairs: "Escalator",
    toolLiftStd: "Std Lift",
    toolLiftExp: "Express",
    toolSelectDesc: "Click any room or lift shaft to inspect & configure.",
    toolDemolishDesc: "Remove a room or lift shaft for a partial refund.",
    free: "Free",
    floorRange: "Floors",
    widthCols: "Width",
    upkeepLabel: "Upkeep",
    readyToBuild: "Ready",
    emptyCell: "Empty tile",
    clickToDemolish: "Click to demolish",

    // Overlay Modes
    overlayLabel: "View",
    overlayNone: "Normal",
    overlayTraffic: "Traffic",
    overlaySatisfaction: "Happy",
    overlayZones: "Zones",

    // Camera Presets
    camLabel: "Cam",
    camIsoRight: "Iso R",
    camIsoLeft: "Iso L",
    camFront: "Front",
    camBirdsEye: "Bird's-Eye",

    // Inspector Panel
    inspectorTitleRoom: "Room Inspector",
    inspectorTitleLift: "Lift Shaft Control",
    location: "Location",
    styleVariant: "Style",
    occupancy: "Occupancy",
    parkedSlots: "Parking Slots",
    satisfaction: "Satisfaction",
    dailyRevenue: "Daily Revenue",
    dailyUpkeep: "Daily Upkeep",
    netDaily: "Net / Day",
    demolishBtn: "Demolish",
    servedSpan: "Served Span",
    carsInShaft: "Cars in Shaft",
    tripsToday: "Trips Today",
    speedRate: "Speed",
    dispatchPolicy: "Dispatch Policy",
    upgrades: "Shaft Upgrades",
    addLiftCar: "Add Lift Car",
    maxCarsReached: "Max Cars",
    extendUp: "Extend Up (+1F)",
    extendDown: "Extend Down (-1F)",
    cabinStatus: "Live Cabins",
    cabinLabel: "Car",
    stateIdle: "Idle",
    stateMoving: "Moving",
    stateDoorsOpen: "Boarding",
    expressStopsNote: "Express stops: Basement, G, every 5F Sky Lobby & Top.",

    // Traffic Dashboard
    dashboardTitle: "Traffic & Analytics",
    rushTimeline: "24h Rush-Hour Timeline",
    peopleAndParking: "People & Car Park",
    workers: "Workers",
    residents: "Residents",
    shoppers: "Shoppers",
    parkingOccupancy: "Car Park Occupancy",
    servedToday: "Served Today",
    angryLeavers: "Angry Leavers",
    liftNetwork: "Lift Network Health",
    noLiftsYet: "No lift shafts built yet. Add a lift to connect floors!",
    clickToInspect: "Click a shaft to tune policy & cars",
    floorCongestion: "Floor Congestion Monitor",
    waitingQueue: "waiting",
    financialSummary: "Daily Cashflow",
    income: "Income",
    expenses: "Upkeep",
    netFlow: "Net",

    // Rush Phases
    rushLateNight: "Late Night",
    rushMorning: "Morning Rush",
    rushMidday: "Midday",
    rushLunch: "Lunch Rush",
    rushAfternoon: "Afternoon",
    rushEvening: "Evening Rush",
    rushNightlife: "Nightlife",

    // Help Modal
    helpTitle: "SkyToon Tower Quick Guide",
    helpSubtitle: "Build a thriving cartoon skyscraper & master vertical traffic!",
    helpCameraTitle: "Bird's-Eye Camera Controls",
    helpCameraOrbit: "Left-drag to orbit around the 3D dollhouse tower.",
    helpCameraPan: "Right-drag (or Shift + Left-drag) to pan up/down & sideways.",
    helpCameraZoom: "Mouse wheel to zoom in on cabins or out to view the whole skyline.",
    helpCameraPresets: "Use the Cam pills (Iso R / Iso L / Front / Bird's-Eye) for instant angles.",
    helpEcosystemTitle: "Building Ecosystem",
    helpEcoCarpark: "Car Park (B1–B3): Cars drive down the ramp and bring shoppers & commuters!",
    helpEcoMall: "Mall & Food Court (G–lower floors): Earns fees from shoppers and boosts lunchtime morale.",
    helpEcoOffice: "Commercial Office (1F+): High rent, creates intense Morning (07:30) & Evening (17:00) rushes.",
    helpEcoCondo: "Residential Condo (2F+): Steady rent and evening visitors who shop in your mall.",
    helpEcoTransit: "Escalators connect adjacent floors with zero wait; Standard Lifts stop everywhere; Express Lifts rocket between Basement, Ground, Sky Lobbies (every 5F), and Top!",
    helpTrafficTitle: "Lift Dispatch & Rush-Hour Tips",
    helpTrafficTip1: "Click any Lift Shaft to switch Dispatch Policies: Morning Up-Peak, Evening Down-Peak, or Mall & Parking Shuttle.",
    helpTrafficTip2: "Add a 2nd or 3rd car to busy shafts before queues turn red and guests leave angry.",
    helpTrafficTip3: "Turn on the Traffic Heatmap overlay or open the Traffic panel to spot congested floors.",
    helpShortcutsTitle: "Keyboard Shortcuts",
    keySpace: "Space",
    keySpaceDesc: "Pause / Resume simulation",
    keyNumbers: "1 – 9",
    keyNumbersDesc: "Quick-select build tools",
    keyH: "H",
    keyHDesc: "Toggle Traffic Heatmap",
    keyR: "R",
    keyRDesc: "Reset camera view",
    keyEsc: "Esc",
    keyEscDesc: "Select tool / Close panels",
    gotIt: "Let's Build!",
  },
  zh: {
    // Brand & TopBar
    gameTitle: "天空卡通大樓",
    sandbox: "沙盒模式",
    sandboxUnlimited: "∞ 沙盒",
    perDay: "/日",
    dayPrefix: "第",
    people: "總人流",
    parkedCars: "停車數",
    happiness: "滿意度",
    avgWait: "候梯時間",
    pause: "暫停",
    analytics: "人流分析",
    save: "存檔",
    load: "讀檔",
    towerMenu: "大樓",
    demoTower: "載入示範大樓",
    newTower: "全新空白大樓",
    mute: "靜音",
    unmute: "開啟音效",
    help: "教學",

    // Star Tooltip
    starRating: "大樓星級評等",
    maxStarReached: "已達成最高 5★ 摩天大樓大師！",
    nextStarGoal: "下一星級目標",
    reqPopulation: "大樓人潮",
    reqSatisfaction: "平均滿意度",
    reqMaxWait: "平均候梯",
    reqZones: "必備設施",
    unlocksUpTo: "解鎖樓高至",
    rewardBonus: "升星獎金",
    zoneCarPark: "停車場",
    zoneMall: "商場",
    zoneOffice: "商辦",
    zoneCondo: "住宅",

    // BuildDock Categories & Tools
    catTools: "操作",
    catZones: "設施分區",
    catTransit: "垂直動線",
    toolSelect: "選取",
    toolDemolish: "拆除",
    toolLobby: "大廳",
    toolCarpark: "停車場",
    toolMall: "商場",
    toolFoodcourt: "美食街",
    toolCommercial: "商辦",
    toolResidential: "住宅",
    toolStairs: "手扶梯",
    toolLiftStd: "一般電梯",
    toolLiftExp: "高速電梯",
    toolSelectDesc: "點擊任何房間或電梯井查看營運狀態與調度設定。",
    toolDemolishDesc: "拆除指定房間或電梯井並退還部分建置費。",
    free: "免費",
    floorRange: "適用樓層",
    widthCols: "寬度",
    upkeepLabel: "日維運",
    readyToBuild: "可建造",
    emptyCell: "空白格位",
    clickToDemolish: "點擊拆除",

    // Overlay Modes
    overlayLabel: "圖層",
    overlayNone: "標準",
    overlayTraffic: "人流熱圖",
    overlaySatisfaction: "滿意度",
    overlayZones: "分區",

    // Camera Presets
    camLabel: "視角",
    camIsoRight: "鳥瞰右",
    camIsoLeft: "鳥瞰左",
    camFront: "正面剖面",
    camBirdsEye: "高空鳥瞰",

    // Inspector Panel
    inspectorTitleRoom: "設施詳情",
    inspectorTitleLift: "電梯調度中心",
    location: "位置",
    styleVariant: "裝潢樣式",
    occupancy: "使用人數",
    parkedSlots: "停放車位",
    satisfaction: "滿意度",
    dailyRevenue: "每日收益",
    dailyUpkeep: "每日維運",
    netDaily: "每日淨利",
    demolishBtn: "拆除設施",
    servedSpan: "服務樓層",
    carsInShaft: "井道車廂數",
    tripsToday: "今日趟次",
    speedRate: "運行速度",
    dispatchPolicy: "電梯調度策略",
    upgrades: "井道擴充與升級",
    addLiftCar: "增購車廂",
    maxCarsReached: "車廂已滿",
    extendUp: "向上延伸 (+1F)",
    extendDown: "向下延伸 (-1F)",
    cabinStatus: "即時車廂狀態",
    cabinLabel: "車廂",
    stateIdle: "待命中",
    stateMoving: "運行中",
    stateDoorsOpen: "開門上下客",
    expressStopsNote: "高速直達：地下室、一樓大廳、每 5 層空中大廳與頂層。",

    // Traffic Dashboard
    dashboardTitle: "人流與交通儀表板",
    rushTimeline: "24 小時尖峰時段軸",
    peopleAndParking: "人流組成與停車場",
    workers: "上班族",
    residents: "住戶",
    shoppers: "顧客",
    parkingOccupancy: "地下停車場使用率",
    servedToday: "今日服務人次",
    angryLeavers: "不滿離場",
    liftNetwork: "電梯路網健康度",
    noLiftsYet: "尚未建造電梯，快蓋一座串聯樓層吧！",
    clickToInspect: "點擊電梯井即可調整調度策略與增購車廂",
    floorCongestion: "各樓層壅塞監控",
    waitingQueue: "人候梯",
    financialSummary: "每日收支總覽",
    income: "總收入",
    expenses: "總維運",
    netFlow: "淨現金流",

    // Rush Phases
    rushLateNight: "深夜離峰",
    rushMorning: "早間尖峰",
    rushMidday: "上午時段",
    rushLunch: "午間尖峰",
    rushAfternoon: "午後商務",
    rushEvening: "下班尖峰",
    rushNightlife: "夜間消費",

    // Help Modal
    helpTitle: "天空卡通大樓 快速上手指南",
    helpSubtitle: "打造生氣勃勃的卡通摩天大樓，征服尖峰垂直交通！",
    helpCameraTitle: "鳥瞰 3D 視角操作",
    helpCameraOrbit: "滑鼠左鍵拖曳：環繞旋轉 3D 剖面模型大樓。",
    helpCameraPan: "滑鼠右鍵拖曳（或 Shift + 左鍵）：上下左右平移視角。",
    helpCameraZoom: "滾輪縮放：拉近觀察車廂與小人，或拉遠俯瞰整棟大樓。",
    helpCameraPresets: "點擊右下「視角」按鈕可一鍵切換鳥瞰右、鳥瞰左、正面剖面與高空鳥瞰。",
    helpEcosystemTitle: "大樓設施生態系",
    helpEcoCarpark: "地下停車場（B1–B3）：車輛會沿車道開進地下室，帶來大量通勤與購物人潮！",
    helpEcoMall: "商場與美食街（G–低樓層）：賺取顧客消費收入，並在午間提升上班族滿意度。",
    helpEcoOffice: "商業辦公室（1F 以上）：高租金核心，早尖峰（07:30）與晚尖峰（17:00）會爆發搭梯潮。",
    helpEcoCondo: "景觀住宅公寓（2F 以上）：提供穩定租金，晚間返家並活絡商場買氣。",
    helpEcoTransit: "手扶梯連接相鄰樓層零等待；一般電梯層層停靠；高速特快電梯直達地下室、大廳、每 5 層空中大廳與頂層！",
    helpTrafficTitle: "電梯調度與尖峰疏運技巧",
    helpTrafficTip1: "點擊電梯井切換調度策略：早尖峰上行優先、晚尖峰下行優先、或商場停車接駁。",
    helpTrafficTip2: "熱門井道趁排隊變紅前先增購第 2、第 3 台車廂，避免賓客不滿離場。",
    helpTrafficTip3: "切換「人流熱圖」圖層或開啟「人流分析」面板，即時掌握各樓層瓶頸。",
    helpShortcutsTitle: "鍵盤快捷鍵",
    keySpace: "Space",
    keySpaceDesc: "暫停 / 繼續模擬",
    keyNumbers: "1 – 9",
    keyNumbersDesc: "快速切換建造工具",
    keyH: "H",
    keyHDesc: "切換人流熱圖圖層",
    keyR: "R",
    keyRDesc: "重設鳥瞰視角",
    keyEsc: "Esc",
    keyEscDesc: "回到選取工具 / 關閉面板",
    gotIt: "開始建造！",
  },
} as const;

export type I18nKey = keyof typeof DICT.en;

export function t(lang: Language, key: I18nKey): string {
  return DICT[lang][key];
}

export function getRushPhaseLabel(lang: Language, phase: RushPhase): string {
  switch (phase) {
    case "late_night":
      return t(lang, "rushLateNight");
    case "morning_rush":
      return t(lang, "rushMorning");
    case "midday":
      return t(lang, "rushMidday");
    case "lunch_rush":
      return t(lang, "rushLunch");
    case "afternoon":
      return t(lang, "rushAfternoon");
    case "evening_rush":
      return t(lang, "rushEvening");
    case "nightlife":
      return t(lang, "rushNightlife");
  }
}

export function formatMoney(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return `${sign}$${Math.abs(Math.round(amount)).toLocaleString("en-US")}`;
}

export function formatCompactMoney(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1000) {
    const k = abs / 1000;
    const formatted = Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1);
    return `${sign}$${formatted}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}
