import type { CardinalDir, Language, RushPhase } from "./types";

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
    activeFloor: "Floor",
    floorViewShort: "Slice",
    fullTowerShort: "Full",
    maxQueue: "Max Queue",
    fullRejections: "Full Rejections",
    liveQueuesTitle: "Live Lift Queues & Full Cars",
    noActiveQueues: "No passengers are waiting for a lift.",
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
    close: "Close",
    enabled: "On",
    blocked: "Cannot build here",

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

    // Floor Control Pod
    floorControlTitle: "Floor",
    floorUpHint: "Up 1 Floor (E)",
    floorDownHint: "Down 1 Floor (Q)",
    cutawayOn: "Floor View",
    cutawayOff: "Full Tower",
    cutawayToggleHint: "Toggle floor cutaway slice vs full tower view",
    queueWaitingShort: "waiting",

    // BuildDock Categories & Tools
    catTools: "Tools",
    catZones: "Zones & Paths",
    catTransit: "Transit",
    toolSelect: "Select",
    toolDemolish: "Demolish",
    toolCorridor: "Corridor",
    toolLobby: "Lobby",
    toolCarpark: "Car Park",
    toolMall: "Mall",
    toolFoodcourt: "Food",
    toolCommercial: "Office",
    toolResidential: "Condo",
    toolStairs: "Escalator",
    toolLiftStd: "Std Lift",
    toolLiftExp: "Express",
    toolSelectDesc: "Click any room or lift well to inspect layout, queues & dispatch.",
    toolDemolishDesc: "Remove a room, corridor, or lift well for a partial refund.",
    free: "Free",
    floorRange: "Floors",
    footprintLabel: "Size",
    upkeepLabel: "Upkeep",
    singleCarWellShort: "1 Car / Well",
    corridorConnectHint: "Connects to adjacent Corridor",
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
    camTop2D: "Top 2D",
    camFront2D: "Front 2D",

    // Inspector Panel
    inspectorTitleRoom: "Room Inspector",
    inspectorTitleLift: "Lift Well Control",
    location: "Location",
    footprint: "Footprint",
    facing: "Facing",
    doorFacing: "Door Facing",
    styleVariant: "Style",
    connectedOk: "Corridor Connected",
    disconnectedWarn: "No corridor connected — build a Corridor next to this room!",
    occupancy: "Occupancy",
    parkedSlots: "Parking Slots",
    satisfaction: "Satisfaction",
    dailyRevenue: "Daily Revenue",
    dailyUpkeep: "Daily Upkeep",
    netDaily: "Net / Day",
    demolishBtn: "Demolish",
    servedSpan: "Served Span",
    singleCarPerWell: "1 Car / Well",
    cabinLoad: "Cabin Load",
    cabinFullBadge: "FULL!",
    fullRejectionsToday: "Full Rejections",
    tripsToday: "Trips Today",
    speedRate: "Speed",
    dispatchPolicy: "Dispatch Policy",
    upgrades: "Shaft Span",
    extendUp: "Extend Up (+1F)",
    extendDown: "Extend Down (-1F)",
    capacityTip: "Need more capacity? Build another Lift Well side-by-side along the corridor!",
    cabinStatus: "Live Cabin",
    cabinLabel: "Car",
    stateIdle: "Idle",
    stateMoving: "Moving",
    stateDoorsOpen: "Boarding",
    expressStopsNote: "Express stops: Basement, G, every 5F Sky Lobby & Top.",

    // Cardinal Directions
    dirNorth: "North (N)",
    dirSouth: "South (S)",
    dirEast: "East (E)",
    dirWest: "West (W)",

    // Traffic Dashboard
    dashboardTitle: "Traffic & Queue Analytics",
    rushTimeline: "24h Rush-Hour Timeline",
    peopleAndParking: "People & Car Park",
    workers: "Workers",
    residents: "Residents",
    shoppers: "Shoppers",
    parkingOccupancy: "Car Park Occupancy",
    servedToday: "Served Today",
    angryLeavers: "Angry Leavers",
    maxQueueLine: "Max Queue Line",
    leftBehindFull: "Left Behind (Full)",
    liftNetwork: "Lift Network Health",
    noLiftsYet: "No lift wells built yet. Add a lift well beside a corridor!",
    clickToInspect: "Click a lift well to tune dispatch policy & span",
    floorCongestion: "Floor Congestion Monitor",
    clickFloorToJump: "Click a floor row to jump & slice cutaway",
    waitingQueue: "waiting",
    queuePeakShort: "max",
    fullBadgeShort: "FULL",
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
    helpSubtitle: "Design 10×10 2D floorplates, walkable corridors & side-by-side lift banks!",
    helpFloorplateTitle: "10×10 Floorplates, Corridors & Cutaway",
    helpFloorplate1:
      "Every floor is a full 10×10 2D floorplate! Lay Corridors (1×1) and Lobbies (1×1) to link rooms, lift wells, and escalators.",
    helpFloorplate2:
      "Rooms automatically face adjacent corridors—if a room shows an amber warning, lay a Corridor tile right beside it.",
    helpFloorplate3:
      "Use the floating Floor Control Bar (or Q / E keys) to step floor-by-floor. Toggle Floor View to slice upper floors cleanly while building, or Full Tower to admire the whole skyscraper!",
    helpCameraTitle: "Bird's-Eye Camera Controls",
    helpCameraOrbit: "Right-hold + drag to orbit/rotate around the 3D tower (quick right-click cancels/deselects).",
    helpCameraPan: "Left-hold + drag to pan smoothly across the floorplate (quick left-click selects or builds).",
    helpCameraZoom: "Mouse wheel to zoom in on lift queues or out to see the entire skyline.",
    helpCameraPresets: "Use Cam pills (Iso R / Iso L / Front / Bird's-Eye / Top 2D / Front 2D) for instant angles.",
    helpEcosystemTitle: "Building Ecosystem & Footprints",
    helpEcoCarpark:
      "Car Park (2×2, B2–B1): Cars drive down the ramp and park in bays—connect a Corridor to your lift bank!",
    helpEcoMall:
      "Mall Shop & Food Court (2×2, G–lower floors): Earns fees from shoppers and boosts lunchtime happiness.",
    helpEcoOffice:
      "Commercial Office (3×2, 1F+): High daily rent, triggers heavy Morning (07:30) & Evening (17:00) lift queues.",
    helpEcoCondo:
      "Residential Condo (3×2, 2F+): Cozy apartments with steady rent and evening shoppers.",
    helpEcoTransit:
      "Escalators (1×1) connect adjacent floors with zero wait; Standard & Express Lift Wells (10 pax each, 1 car per well) placed side-by-side auto-group into coordinated Lift Banks!",
    helpTrafficTitle: "10-Pax Lift Banks, Power & Efficiency",
    helpTrafficTip1:
      "Strictly ONE 10-person lift car per 1×1 well! Place wells side-by-side to form a coordinated Lift Bank, assign Low/High/Odd/Even floor zones, and enable Auto Rush Schedule.",
    helpTrafficTip2:
      "Guests line up in FIFO queues outside lift doors. If a car arrives FULL (10/10), overflow riders wait in line—watch Power Satisfaction (⚡100%) so lifts run at full speed!",
    helpTrafficTip3:
      "Optimize 2D floorplate synergies (+12% outer-wall Window View, +10% Food/Mall near Offices, buffer Condos from noise) and use Clone ↑, Rotate (R), and Undo (Ctrl+Z) like a pro!",
    helpShortcutsTitle: "Keyboard Shortcuts",
    keyQE: "Q / E",
    keyQEDesc: "Step active floor Down / Up",
    keyC: "C",
    keyCDesc: "Toggle floor slice / full tower",
    keySpace: "Space",
    keySpaceDesc: "Pause / Resume simulation",
    keyNumbers: "1 – 0 / − / U / X",
    keyNumbersDesc: "Quick-select build tools, Power Plant & Demolish",
    keyH: "H",
    keyHDesc: "Cycle Traffic / Happiness / Zone overlays",
    keyT: "T",
    keyTDesc: "Toggle Traffic & Efficiency Dashboard",
    keyR: "R / Ctrl+Z",
    keyRDesc: "Rotate room while building (Reset camera in Select) / Undo",
    keyEsc: "Esc",
    keyEscDesc: "Select tool / Close panels",
    gotIt: "Let's Build!",

    // Factorio-style Management & Blueprints
    toolUtility: "Power Plant",
    powerGrid: "Power Grid",
    powerLowWarn: "Low Power! Build Power & HVAC Plant",
    efficiencyGrade: "Efficiency",
    throughputRate: "Throughput",
    paxPerHr: "pax/h",
    rotateBtn: "Rotate",
    undoBtn: "Undo",
    cloneFloorUp: "Clone ↑",
    cloneFloorHint: "Copy this 10×10 floorplan up 1 floor",
    jumpBottleneck: "Jump to Bottleneck",
    autoSchedule: "Auto Rush Schedule",
    autoScheduleHint: "Automatically switches dispatch policy by rush hour",
    zoneFilter: "Served Floor Zone",
    syncBank: "Apply to Whole Bank",
    utilizationLabel: "Utilization",
    synergyBonus: "2D Synergy",
    tagWindowView: "Window View +12%",
    tagAmenityBoost: "Food/Mall Synergy +10%",
    tagNoisePenalty: "Noise Penalty -12%",
    tagNoCorridor: "No Corridor -25%",
    contractsTitle: "Management Contracts",
    telemetryTitle: "24h Wait & Throughput Trend",
    completed: "Done",

    // v3.0 Star-Gated Facilities
    toolToilet: "Toilet",
    toolSecurity: "Security",
    toolHotel: "Hotel",
    toolCinema: "Cinema",
    toolHelipad: "Helipad",
    tagRestroomComfort: "Restroom Nearby +8%",
    tagSecurityCalm: "Security Calm +6%",
    requiresStar: "Requires",
    orSandbox: "or Sandbox",

    // v3.0 Commuter Inspector
    inspectorTitlePerson: "Commuter Inspector",
    roleWorker: "Worker",
    roleShopper: "Shopper",
    roleResident: "Resident",
    roleVip: "VIP Inspector",
    personStateWalking: "Walking",
    personStateWaitingLift: "Waiting Lift",
    personStateRidingLift: "Riding Lift",
    personStateInsideRoom: "Inside Room",
    personStateUsingStairs: "Using Stairs",
    personStateLeaving: "Leaving",
    stressLevel: "Stress",
    waitTimerLabel: "Wait Timer",
    queuePositionLabel: "Queue Pos",
    inLineSuffix: "in line",
    notQueuing: "Not queuing",
    leftBehindAlert: "Left Behind (Full)",
    destinationRoom: "Destination Room",
    noDestination: "Tower Entrance / Exit",
    clickToSelectRoom: "Click to inspect room",
    routePlanTitle: "Route Plan",
    routeStepWalk: "Walk",
    routeStepLift: "Lift",
    routeStepStairs: "Stairs",
    routeArrived: "At destination",
    vipBadgeNote: "Inspecting tower wait times & satisfaction for your next Star!",

    // v3.0 Multi-Slot Save Manager & Share Codes
    savesBtn: "Saves",
    saveModalTitle: "Tower Saves & Share Codes",
    saveTabSlots: "Save Slots",
    saveTabShare: "Share / Backup JSON",
    slot1Name: "Slot 1",
    slot2Name: "Slot 2",
    slot3Name: "Slot 3",
    slotAutosaveName: "Auto-Save",
    slotEmpty: "Empty Slot",
    slotEmptyHint: "Save your current tower layout here.",
    slotRoomsLifts: "Rooms / Lifts",
    slotSavedAt: "Saved",
    slotNamePlaceholder: "Tower name...",
    saveHere: "Save",
    loadSlot: "Load",
    deleteSlot: "Delete",
    saveSuccessToast: "Tower saved!",
    loadSuccessToast: "Tower loaded!",
    deleteSuccessToast: "Slot cleared.",
    shareExportTitle: "Export Share Code / Backup",
    shareExportDesc: "Copy your tower JSON share code or download a .json backup file.",
    copyShareCode: "Copy Share Code",
    copiedShareCode: "Copied!",
    downloadJson: "Download .json",
    shareImportTitle: "Import Tower JSON",
    shareImportDesc: "Paste a SkyToon Tower JSON share code below to load it instantly.",
    importPlaceholder: 'Paste tower JSON here (e.g. {"version":3,...})',
    importTowerBtn: "Import Tower",
    importSuccess: "Tower imported successfully!",
    importError: "Invalid tower JSON. Please verify the share code and try again.",

    // v3.0 TopBar Audio Popover, VIP & Dashboard
    audioSettings: "Audio Controls",
    masterVolumeLabel: "Master Volume",
    ambientHumLabel: "Ambient Tower Hum",
    callVipBtn: "Call VIP Inspector",
    vipInspectingPill: "VIP Inspecting!",
    vipInspectingHint: "Click to inspect the VIP Inspector",
    vipBannerTitle: "VIP Star Inspection Active",
    vipTargetStar: "Target",
    vipMaxWait: "Max Wait",
    vipObservedWait: "Observed",
    disconnectedRoomsLabel: "Disconnected Rooms",
    clickToFixRoom: "Click to jump",

    // v3.0 Help Modal additions
    helpStarFacilitiesTitle: "Star-Unlocked Iconic Facilities",
    helpEcoSecurity:
      "Security Hub (2×2, 2★): Calms lift queues within 1 floor (-45% stress) & gives nearby rooms +6% calm synergy.",
    helpEcoHotel:
      "Hotel Suite (2×2, 2★): High-margin evening check-ins & morning check-outs; thrives on quiet outer-wall views.",
    helpEcoCinema:
      "Sky Cinema (3×2, 3★): Scheduled 13:00 / 17:30 / 20:30 showtimes create thrilling ticket rush bursts ($320/ticket)!",
    helpEcoHelipad:
      "Rooftop Helipad (3×3, 4★): Cartoon helicopters deliver wealthy VIPs directly to upper floors ($650/landing)!",
    helpVipSavesTitle: "VIP Inspections, Commuters & Saves",
    helpVipTip1:
      "Click the Star Rating badge in the top bar to view next-star goals and Call a VIP Inspector—keep lift waits low during their visit!",
    helpVipTip2:
      "Click any commuter in 3D (or the golden VIP Inspecting! pill) to open the Commuter Inspector and see their live stress, queue position & route.",
    helpVipTip3:
      "Open Saves in the top bar for 3 manual slots + Auto-Save, or export/import JSON Share Codes to back up and share your skyscraper.",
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
    activeFloor: "目前樓層",
    floorViewShort: "剖面",
    fullTowerShort: "全棟",
    maxQueue: "最長排隊",
    fullRejections: "滿載拒登",
    liveQueuesTitle: "即時電梯排隊與滿載狀態",
    noActiveQueues: "目前沒有乘客排隊候梯。",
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
    close: "關閉",
    enabled: "已啟用",
    blocked: "無法在此建造",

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

    // Floor Control Pod
    floorControlTitle: "樓層",
    floorUpHint: "上一層 (E)",
    floorDownHint: "下一層 (Q)",
    cutawayOn: "單層剖面",
    cutawayOff: "全棟檢視",
    cutawayToggleHint: "切換單層平面剖面與全棟大樓檢視",
    queueWaitingShort: "人排隊",

    // BuildDock Categories & Tools
    catTools: "操作",
    catZones: "設施與走廊",
    catTransit: "垂直動線",
    toolSelect: "選取",
    toolDemolish: "拆除",
    toolCorridor: "走廊通道",
    toolLobby: "大廳",
    toolCarpark: "停車場",
    toolMall: "商場",
    toolFoodcourt: "美食街",
    toolCommercial: "商辦",
    toolResidential: "住宅",
    toolStairs: "手扶梯",
    toolLiftStd: "一般電梯",
    toolLiftExp: "高速電梯",
    toolSelectDesc: "點擊任何房間或電梯井查看平面格局、排隊與調度狀態。",
    toolDemolishDesc: "拆除指定房間、走廊或電梯井並退還部分建置費。",
    free: "免費",
    floorRange: "適用樓層",
    footprintLabel: "佔地",
    upkeepLabel: "日維運",
    singleCarWellShort: "單井單梯",
    corridorConnectHint: "需鄰接走廊通道",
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
    camTop2D: "2D 俯視",
    camFront2D: "2D 正視",

    // Inspector Panel
    inspectorTitleRoom: "設施詳情",
    inspectorTitleLift: "電梯井調度中心",
    location: "座標位置",
    footprint: "佔地格局",
    facing: "房間朝向",
    doorFacing: "開門方向",
    styleVariant: "裝潢樣式",
    connectedOk: "已連通走廊",
    disconnectedWarn: "尚未連接走廊 — 請在房間旁鋪設走廊通道！",
    occupancy: "使用人數",
    parkedSlots: "停放車位",
    satisfaction: "滿意度",
    dailyRevenue: "每日收益",
    dailyUpkeep: "每日維運",
    netDaily: "每日淨利",
    demolishBtn: "拆除設施",
    servedSpan: "服務樓層",
    singleCarPerWell: "單井單梯",
    cabinLoad: "車廂載客",
    cabinFullBadge: "滿載！",
    fullRejectionsToday: "今日滿載拒登",
    tripsToday: "今日趟次",
    speedRate: "運行速度",
    dispatchPolicy: "電梯調度策略",
    upgrades: "井道樓層延伸",
    extendUp: "向上延伸 (+1F)",
    extendDown: "向下延伸 (-1F)",
    capacityTip: "運能不足？請在走廊旁並排增建新的電梯井！",
    cabinStatus: "即時車廂狀態",
    cabinLabel: "車廂",
    stateIdle: "待命中",
    stateMoving: "運行中",
    stateDoorsOpen: "開門上下客",
    expressStopsNote: "高速直達：地下室、一樓大廳、每 5 層空中大廳與頂層。",

    // Cardinal Directions
    dirNorth: "北 (N)",
    dirSouth: "南 (S)",
    dirEast: "東 (E)",
    dirWest: "西 (W)",

    // Traffic Dashboard
    dashboardTitle: "人流與排隊分析",
    rushTimeline: "24 小時尖峰時段軸",
    peopleAndParking: "人流組成與停車場",
    workers: "上班族",
    residents: "住戶",
    shoppers: "顧客",
    parkingOccupancy: "地下停車場使用率",
    servedToday: "今日服務人次",
    angryLeavers: "不滿離場",
    maxQueueLine: "最長排隊人龍",
    leftBehindFull: "滿載拒登人次",
    liftNetwork: "電梯路網健康度",
    noLiftsYet: "尚未建造電梯井，快在走廊旁蓋一座串聯樓層吧！",
    clickToInspect: "點擊電梯井即可調整調度策略與樓層範圍",
    floorCongestion: "各樓層壅塞監控",
    clickFloorToJump: "點擊任一樓層立即切換剖面前往檢視",
    waitingQueue: "人排隊",
    queuePeakShort: "最長",
    fullBadgeShort: "滿載",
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
    helpSubtitle: "規劃 10×10 平面格局、鋪設走廊通道，並打造並排電梯群組！",
    helpFloorplateTitle: "10×10 平面樓層、走廊與剖面檢視",
    helpFloorplate1:
      "每一層都是完整的 10×10 平面格局！請先鋪設「走廊通道 (1×1)」與「大廳 (1×1)」串聯各房間、電梯井與手扶梯。",
    helpFloorplate2:
      "房間會自動面向相鄰走廊；若設施顯示未連通警告，請立即在旁補上走廊通道！",
    helpFloorplate3:
      "使用畫面側邊的「樓層控制列」或按 Q / E 鍵快速上下切換樓層；開啟「單層剖面」可切開上方樓層清楚編輯，切回「全棟檢視」欣賞完整摩天大樓！",
    helpCameraTitle: "鳥瞰 3D 視角操作",
    helpCameraOrbit: "按住滑鼠右鍵拖曳：環繞旋轉 3D 大樓（輕點右鍵取消建造／取消選取）。",
    helpCameraPan: "按住滑鼠左鍵拖曳：在樓層平面間流暢平移視角（輕點左鍵選取或建造）。",
    helpCameraZoom: "滾輪縮放：拉近觀察電梯排隊人龍，或拉遠俯瞰整棟天際線。",
    helpCameraPresets: "點擊右下「視角」按鈕可一鍵切換鳥瞰右／左、正面、高空、2D 俯視與 2D 正視。",
    helpEcosystemTitle: "大樓設施生態系與佔地規格",
    helpEcoCarpark:
      "地下停車場（2×2，B2–B1）：車輛沿車道駛入停車格，記得用走廊連接電梯井！",
    helpEcoMall:
      "商場精品店與美食街（2×2，G–低樓層）：賺取顧客消費收入，並提升午間滿意度。",
    helpEcoOffice:
      "商業辦公室（3×2，1F 以上）：高租金核心，早尖峰（07:30）與晚尖峰（17:00）會形成壯觀排隊潮。",
    helpEcoCondo:
      "景觀住宅（3×2，2F 以上）：溫馨室內格局，提供穩定租金並活絡晚間商場買氣。",
    helpEcoTransit:
      "手扶梯（1×1）連接相鄰樓層零等待；一般與高速電梯井（皆載重 10 人）並排會自動聯動成電梯群組！",
    helpTrafficTitle: "單井單梯、電力與效率物流",
    helpTrafficTip1:
      "嚴格採「單井單梯」設計（每座 1×1 電梯井僅配 1 台 10 人車廂），並排建造會自動聯動成電梯群組，還可設定高／低／單雙數樓層區段與自動尖峰排程！",
    helpTrafficTip2:
      "乘客會在電梯門外依序排隊；當車廂到達時若已「滿載！」，沒搭上的乘客會留在隊伍裡持續等待並累積煩躁值！",
    helpTrafficTip3:
      "保持 100% 電力供應（增建電力機電房），善用外牆景觀加成與餐飲協同、避開住宅噪音，衝刺 S 級效率並達成管理合約獎金！",
    helpShortcutsTitle: "鍵盤快捷鍵",
    keyQE: "Q / E",
    keyQEDesc: "往下 / 往上切換目前樓層",
    keyC: "C",
    keyCDesc: "切換單層剖面 / 全棟檢視",
    keySpace: "Space",
    keySpaceDesc: "暫停 / 繼續模擬",
    keyNumbers: "1 – 0 / − / U / X",
    keyNumbersDesc: "快速切換建造工具、機電房與拆除",
    keyH: "H",
    keyHDesc: "循環切換人流熱圖 / 滿意度 / 分區圖層",
    keyT: "T",
    keyTDesc: "開啟 / 關閉人流與排隊儀表板",
    keyR: "R / Ctrl+Z",
    keyRDesc: "建造時旋轉房間（選取時重設視角）／復原上一步",
    keyEsc: "Esc",
    keyEscDesc: "回到選取工具 / 關閉面板",
    gotIt: "開始建造！",

    // Factorio-style Management & Blueprints
    toolUtility: "電力機電",
    powerGrid: "電力網",
    powerLowWarn: "電力不足！請增建電力機電房",
    efficiencyGrade: "運轉效率",
    throughputRate: "疏運吞吐",
    paxPerHr: "人/時",
    rotateBtn: "旋轉",
    undoBtn: "復原",
    cloneFloorUp: "複製 ↑",
    cloneFloorHint: "將本層 10×10 格局藍圖複製到上一層",
    jumpBottleneck: "前往瓶頸",
    autoSchedule: "尖峰自動排程",
    autoScheduleHint: "依早中晚尖峰時段自動切換最佳電梯調度策略",
    zoneFilter: "停靠樓層區段",
    syncBank: "套用至整個群組",
    utilizationLabel: "稼動率",
    synergyBonus: "平面協同",
    tagWindowView: "外牆景觀 +12%",
    tagAmenityBoost: "餐飲商場加成 +10%",
    tagNoisePenalty: "噪音干擾 -12%",
    tagNoCorridor: "未連走廊 -25%",
    contractsTitle: "效率管理合約",
    telemetryTitle: "24 小時候梯與吞吐趨勢",
    completed: "已完成",

    // v3.0 Star-Gated Facilities
    toolToilet: "洗手間",
    toolSecurity: "保全室",
    toolHotel: "精品飯店",
    toolCinema: "電影院",
    toolHelipad: "停機坪",
    tagRestroomComfort: "鄰近洗手間 +8%",
    tagSecurityCalm: "保全安心 +6%",
    requiresStar: "需達",
    orSandbox: "或沙盒模式",

    // v3.0 Commuter Inspector
    inspectorTitlePerson: "乘客詳情",
    roleWorker: "上班族",
    roleShopper: "顧客",
    roleResident: "住戶",
    roleVip: "VIP 評審員",
    personStateWalking: "步行中",
    personStateWaitingLift: "候梯排隊",
    personStateRidingLift: "搭乘電梯",
    personStateInsideRoom: "房間內",
    personStateUsingStairs: "使用樓梯",
    personStateLeaving: "離場中",
    stressLevel: "焦躁壓力",
    waitTimerLabel: "已等待時間",
    queuePositionLabel: "排隊順位",
    inLineSuffix: "排隊中",
    notQueuing: "未排隊",
    leftBehindAlert: "滿載拒登（未搭上）",
    destinationRoom: "目的地設施",
    noDestination: "大樓出入口",
    clickToSelectRoom: "點擊檢視此設施",
    routePlanTitle: "行進路線步驟",
    routeStepWalk: "步行",
    routeStepLift: "電梯",
    routeStepStairs: "樓梯",
    routeArrived: "已抵達目的地",
    vipBadgeNote: "正在實地評鑑候梯時間與大樓滿意度，以決定是否晉升星級！",

    // v3.0 Multi-Slot Save Manager & Share Codes
    savesBtn: "存檔管理",
    saveModalTitle: "多欄位存檔與 JSON 分享碼",
    saveTabSlots: "存檔欄位",
    saveTabShare: "JSON 分享與備份",
    slot1Name: "存檔槽 1",
    slot2Name: "存檔槽 2",
    slot3Name: "存檔槽 3",
    slotAutosaveName: "自動存檔",
    slotEmpty: "空白欄位",
    slotEmptyHint: "可將目前的大樓進度儲存在此欄位。",
    slotRoomsLifts: "房間 / 電梯",
    slotSavedAt: "儲存時間",
    slotNamePlaceholder: "輸入大樓名稱…",
    saveHere: "儲存",
    loadSlot: "載入",
    deleteSlot: "刪除",
    saveSuccessToast: "大樓存檔成功！",
    loadSuccessToast: "大樓載入完成！",
    deleteSuccessToast: "已清除存檔欄位。",
    shareExportTitle: "匯出分享碼與備份檔",
    shareExportDesc: "一鍵複製大樓 JSON 分享碼，或下載 .json 檔案備份保存。",
    copyShareCode: "複製分享碼",
    copiedShareCode: "已複製！",
    downloadJson: "下載 .json",
    shareImportTitle: "匯入大樓 JSON",
    shareImportDesc: "在下方貼上天空卡通大樓 JSON 分享碼即可立即還原載入。",
    importPlaceholder: '在此貼上 JSON 分享碼（例如 {"version":3,...}）',
    importTowerBtn: "匯入大樓",
    importSuccess: "大樓匯入成功！",
    importError: "無效的大樓 JSON 格式，請檢查分享碼後重試。",

    // v3.0 TopBar Audio Popover, VIP & Dashboard
    audioSettings: "音效控制",
    masterVolumeLabel: "主音量",
    ambientHumLabel: "大樓環境音效",
    callVipBtn: "邀請 VIP 評審",
    vipInspectingPill: "VIP 評鑑中！",
    vipInspectingHint: "點擊追蹤並檢視 VIP 評審員",
    vipBannerTitle: "VIP 星級評鑑進行中",
    vipTargetStar: "目標評等",
    vipMaxWait: "候梯上限",
    vipObservedWait: "實測候梯",
    disconnectedRoomsLabel: "未連通走廊房間",
    clickToFixRoom: "點擊前往處理",

    // v3.0 Help Modal additions
    helpStarFacilitiesTitle: "星級解鎖特色設施",
    helpEcoSecurity:
      "保全管理室（2×2，2★）：安撫相鄰 1 層內候梯焦躁（-45% 壓力）並提供周邊房間 +6% 安心加成。",
    helpEcoHotel:
      "精品飯店套房（2×2，2★）：晚間入住與早晨退房創造豐厚收益，最愛安靜外牆景觀。",
    helpEcoCinema:
      "空中電影院（3×2，3★）：13:00／17:30／20:30 定時放映掀起大批觀影人潮與 $320 門票收入！",
    helpEcoHelipad:
      "頂樓停機坪（3×3，4★）：卡通直升機直降高樓層接送貴賓 VIP，每次降落賺取 $650！",
    helpVipSavesTitle: "VIP 評鑑、乘客檢視與多欄位存檔",
    helpVipTip1:
      "點擊上方星級評等可查看升星條件並「邀請 VIP 評審」；評鑑期間保持低候梯時間即可晉升！",
    helpVipTip2:
      "點擊 3D 畫面中的任何乘客（或金色 VIP 評鑑中標籤）即可查看壓力值、排隊順位與行進路線！",
    helpVipTip3:
      "開啟上方「存檔管理」可管理 3 個手動存檔槽與自動存檔，也能匯出／匯入 JSON 分享碼。",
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

export function formatDirectionLabel(lang: Language, dir: CardinalDir): string {
  switch (dir) {
    case "n":
      return t(lang, "dirNorth");
    case "s":
      return t(lang, "dirSouth");
    case "e":
      return t(lang, "dirEast");
    case "w":
      return t(lang, "dirWest");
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
