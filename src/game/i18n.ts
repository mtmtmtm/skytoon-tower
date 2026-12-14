import type { CardinalDir, Language, RushPhase, Season } from "./types";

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
    floorViewShort: "Slice",
    fullTowerShort: "Full",
    maxQueue: "Max Queue",
    fullRejections: "Full Rejections",
    liveQueuesTitle: "Live Lift Queues & Full Cars",
    noActiveQueues: "No passengers are waiting for a lift.",
    pause: "Pause",
    analytics: "Traffic",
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
    catPaths: "Paths & Doors",
    catZones: "Zones & Paths",
    catCommercial: "Shops & Living",
    catLeisure: "Fun & Sports",
    catServices: "Services & Icons",
    catTransit: "Lifts & Stairs",
    toolSelect: "Select",
    toolDemolish: "Demolish",
    toolCorridor: "Lobby / Hall",
    toolLobby: "Lobby",
    toolDoor: "Building Door",
    toolGarden: "Sky Garden",
    toolRoad: "Car Road",
    toolCarRamp: "Car Ramp",
    toolCarpark: "Car Park",
    toolMall: "Mall",
    toolFoodcourt: "Food",
    toolCommercial: "Office",
    toolResidential: "Condo",
    toolSki: "Ski Slope",
    toolStairs: "Stairs",
    toolEscalator: "Escalator",
    toolLiftStd: "Std Lift",
    toolLiftExp: "Express",
    liftUpgradeTitle: "Lift Drive Upgrade",
    liftUpgradeBtn: "Upgrade Lift",
    liftMaxTier: "Max Tier Reached",
    sectorHotel: "Hotel",
    sectorOffice: "Office",
    sectorMall: "Mall",
    sectorOverall: "Overall Tower",
    sectorStarsHint: "Grow & balance Hotel, Office & Mall stars to lift your Overall Tower Star!",
    powerUtilityLabel: "Power Utility",
    tradeoffLabel: "Balance",
    toolSelectDesc: "Click any room or lift well to inspect layout, queues & dispatch.",
    toolDemolishDesc: "Remove a room, corridor, or lift well for a partial refund.",
    free: "Free",
    floorRange: "Floors",
    floorOnly: "Floor",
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
    camIsoRight: "Iso R",
    camIsoLeft: "Iso L",
    camFront: "Front",
    camBirdsEye: "Bird's-Eye",
    camTop2D: "Top 2D",
    camFront2D: "Front 2D",

    // Inspector Panel
    inspectorTitleRoom: "Room Inspector",
    orientationLabel: "Orientation",
    doorOpening: "Door Opening",
    doorFacing: "Door Facing",
    styleVariant: "Style",
    connectedOk: "Corridor Connected",
    carRoadConnectedOk: "Car Road & Lift Connected",
    disconnectedWarn: "No corridor connected — build a Corridor next to this room!",
    carparkWarnNoRoad:
      "Not touching a Car Road — place a Car Road right next to this Car Park!",
    carparkWarnNoEntrance:
      "Car Road is not linked to the B1 West Entrance (green IN gate, row 5)!",
    carparkWarnNoExit:
      "Car Road is not linked to the B1 West Exit (red OUT gate, row 6)!",
    carparkWarnNoPedestrian:
      "Cars can park, but drivers have no path to the tower — extend a Lift or Stairs to touch this Car Road!",
    roadWarnDisconnected:
      "Connect this Car Road to the B1 West Entrance (row 5) & Exit (row 6) gates!",
    rampWarnDisconnected:
      "Connect BOTH ends of this Car Ramp: green low end to B2 Car Road and amber high end to B1 Car Road!",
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
    dispatchPolicy: "Dispatch Policy",
    upgrades: "Shaft Span",
    extendUp: "Extend Up (+1F)",
    extendDown: "Extend Down (-1F)",
    capacityTip: "Need more capacity? Build another Lift Well side-by-side along the corridor!",
    cabinStatus: "Live Cabin",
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
    helpFloorplateTitle: "10×10 Floorplates, Doors & Cutaway",
    helpFloorplate1:
      "Every floor is a full 10×10 2D floorplate! Lay Lobby / Hall tiles (1×1) to link rooms, lift wells, and escalators.",
    helpFloorplate2:
      "Press R to rotate a room's building orientation—your chosen orientation is preserved while its entrance door dynamically opens onto an adjacent Lobby / Hall tile! If a room shows an amber warning, lay a Lobby / Hall tile right beside it.",
    helpFloorplate3:
      "Place extra Building Doors along the Ground-floor perimeter to add more street entrances and speed up lobby entry & exit flow.",
    helpFloorplate4:
      "Use the floating Floor Control Bar (or Q / E keys) to step floor-by-floor. Toggle Floor View to slice upper floors cleanly while building, or Full Tower to admire the whole skyscraper!",
    helpCameraTitle: "Bird's-Eye Camera Controls",
    helpCameraOrbit: "Right-hold + drag to orbit/rotate around the 3D tower (quick right-click cancels/deselects).",
    helpCameraPan: "Left-hold + drag to pan smoothly across the floorplate (quick left-click selects or builds).",
    helpCameraZoom: "Mouse wheel to zoom in on lift queues or out to see the entire skyline.",
    helpCameraPresets: "Use Cam pills (Iso R / Iso L / Front / Bird's-Eye / Top 2D / Front 2D) for instant angles.",
    helpEcosystemTitle: "Building Ecosystem & Footprints",
    helpEcoCarpark:
      "Car Park, Car Road & Car Ramp (B2–B1): B1 has two distinct west gates—Entrance (row 5) and Exit (row 6). Lay Car Roads & directional Car Ramps (rotate with R) to reach parking bays, and link a Lobby / Hall to your lift bank!",
    helpEcoMall:
      "Mall Shop & Food Court (2×2, G–lower floors): Earns fees from shoppers and boosts lunchtime happiness.",
    helpEcoOffice:
      "Commercial Office (3×2, 1F+): High daily rent, triggers heavy Morning (07:30) & Evening (17:00) lift queues.",
    helpEcoCondo:
      "Residential Condo (3×2, 2F+): Houses 4–6 residents with upfront sale income, daily management fees, and evening shoppers.",
    helpEcoTransit:
      "Escalators (1×1) connect adjacent floors with zero wait; Standard & Express Lift Wells (10 pax each, 1 car per well) placed side-by-side auto-group into coordinated Lift Banks!",
    helpTrafficTitle: "10-Pax Lift Banks, Doors & Efficiency",
    helpTrafficTip1:
      "Strictly ONE 10-person lift car per 1×1 well! Place wells side-by-side to form a coordinated Lift Bank, assign Low/High/Odd/Even floor zones, and enable Auto Rush Schedule.",
    helpTrafficTip2:
      "Guests line up in FIFO queues outside lift doors. If a car arrives FULL (10/10), overflow riders wait in line—add side-by-side Lift Wells or extra Ground Building Doors to clear rush-hour bottlenecks!",
    helpTrafficTip3:
      "Optimize 2D floorplate synergies (+12% outer-wall Window View, +10% Food/Mall near Offices, buffer Condos from noise) and use Clone ↑, Rotate (R), and Undo (Ctrl+Z) like a pro!",
    helpShortcutsTitle: "Keyboard Shortcuts",
    keyQE: "Q / E",
    keyQEDesc: "Step active floor Down / Up",
    keyC: "C",
    keyCDesc: "Toggle floor slice / full tower",
    keySpace: "Space",
    keySpaceDesc: "Pause / Resume simulation",
    keyNumbers: "1 – 0 / − / X",
    keyNumbersDesc: "Quick-select build tools & Demolish",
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
    copyFloor: "Copy",
    copyFloorHint: "Copy entire active floorplan (Ctrl+C)",
    pasteFloor: "Paste",
    pasteFloorHint: "Paste copied floorplan onto the selected floor (Ctrl+V)",
    clearCopiedFloorHint: "Clear copied floorplan",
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
    slotNamePlaceholder: "Tower name...",
    saveHere: "Save",
    loadSlot: "Load",
    deleteSlot: "Delete",
    saveSuccessToast: "Tower saved!",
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
    ambientHumLabel: "Tower Atmosphere (crowd / music)",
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

    // Classic SimTower Facilities, Calendar, Fires & Housekeeping
    toolHousekeeping: "Housekeeping",
    toolMedical: "Medical",
    toolMetro: "Subway B2–B1",
    toolCathedral: "Cathedral",
    toolAtrium: "Atrium Void",
    toolStage: "Stage 6×2",
    toolLiftService: "Service Lift",
    tagMedicalCare: "Medical Care +8%",
    weekendBadge: "WEEKEND",
    weekdayBadge: "WEEKDAY",
    towerRatingBadge: "TOWER",
    fireAlertTitle: "FIRE ALERT",
    fireOnFloorPrefix: "on",
    onFireCardTitle: "ON FIRE!",
    fireIntensityLabel: "Fire Intensity",
    jumpToFire: "Jump to Fire",
    callFireCopter: "Fire Copter",
    insufficientFundsShort: "Insufficient funds",
    triggerFireDrillBtn: "Fire Drill",
    fireDrillHint: "Ignite a drill fire in a connected tenant room to test response",
    fireDrillActiveHint: "A fire is already burning!",
    hotelCleanliness: "Cleanliness",
    cleanStatusClean: "Sparkling Clean",
    cleanStatusDirty: "Needs Housekeeping",
    cleanStatusInfested: "Pest Infested!",
    pestRiskIn: "Pest risk in",
    hotelDirtyHint: "Build Housekeeping (2★) & a Service Lift for automatic cleaning.",
    hotelInfestedHint: "Closed to guests until Housekeeping cleans this suite!",
    metroDocked: "Subway Train Docked!",
    metroNextTrain: "Awaiting Next Train",
    roleHousekeeper: "Housekeeper",
    roleFirefighter: "Firefighter",
    housekeeperBadgeNote:
      "Dispatched from Housekeeping via Service Lifts to clean dirty Hotel suites before pests infest!",
    firefighterBadgeNote:
      "Security fire crew racing via Service Lifts to extinguish active tower fires!",
    staffOnlyBadge: "Staff Only",
    serviceLiftNote:
      "Staff-only well: exclusively serves Housekeepers & Security Firefighters.",
    dirtyHotelsLabel: "Dirty Hotels",
    activeFiresLabel: "Active Fires",
    simTowerMilestones: "SimTower Milestones",
    towerRatingMilestoneHint: "5★ + Connected Sky Cathedral",
    towerRatingUnlocked: "Unlocked!",
    towerRatingLocked: "Locked",

    // Hotel Check-In, Hotel Facilities & Condo Ownership
    catHotel: "Hotel & Resort",
    toolHotelCounter: "Check-In",
    toolHotelSingle: "Single 2×1",
    toolGym: "Gym",
    toolPool: "Pool",
    toolConference: "Conference",
    toolHotelRestaurant: "Bistro",
    tagHotelAmenity: "Hotel Amenity +8%",
    tagGardenZen: "Sky Garden +8%",
    tagFamilyFun: "Family & Sport +8%",
    toolArcade: "Arcade",
    toolSportCenter: "Sport 3×2×2",
    toolKidCenter: "Kid Center",
    tagNoHotelCounter: "Needs Hotel Counter -25%",
    roleSecurityGuard: "Security Guard",
    roleCleaner: "Cleaning Staff",
    hotelNoCounterWarn: "No connected Hotel Counter — guests cannot check in until you build one!",
    condoOwnershipTitle: "Sold Condo Ownership",
    condoSaleLabel: "Initial Sale Price",
    condoMgmtFeeLabel: "Daily Management Fee",
    condoBuybackLabel: "Owner Buyback on Delete",
    demolishBuybackBtn: "Buy Back & Demolish",

    // Classic SimTower Seasons, Santa, Vacancy, Rent Tiers & Quarterly Reports
    seasonSpring: "Spring",
    seasonSummer: "Summer",
    seasonAutumn: "Autumn",
    seasonWinter: "Winter",
    yearPrefix: "Y",
    quarterPrefix: "Q",
    santaFlyingBadge: "🎅 Santa!",
    vacantBannerTitle: "VACANT — FOR LEASE",
    vacantBannerHint:
      "Tenant moved out due to low satisfaction! Improve lifts, add amenities, or lower rent to attract a new tenant.",
    vacantCountLabel: "Vacant",
    rentTierTitle: "Rent / Pricing Tier",
    rentTierHint:
      "Lower rent boosts happiness; higher rent earns +25% at a satisfaction cost.",
    rentTierLow: "Low (-20%)",
    rentTierNormal: "Normal",
    rentTierHigh: "High (+25%)",
    quarterReportTitle: "Quarterly Evaluation Report",
    quarterIncomeLabel: "Quarter Income",
    quarterUpkeepLabel: "Quarter Upkeep",
    quarterNetLabel: "Net Profit",
    quarterPopLabel: "Population",
    quarterSatLabel: "Avg Satisfaction",
    quarterVacantLabel: "Vacant Rooms",
    quarterGradeLabel: "Quarter Grade",
    quarterContinueBtn: "Continue Building!",

    // Social Media Postcard Exporter
    shareBtn: "Share",
    shareModalTitle: "Share Tower Postcard",
    shareModalSubtitle: "Capture a 1200×675 cartoon postcard of your skyscraper!",
    shareTowerNameLabel: "Tower Name",
    shareTowerNamePlaceholder: "My SkyToon Tower",
    shareFullOutlookBtn: "Full Building Outlook",
    shareFullOutlookHint: "Turns off floor cutaway, frames iso exterior & recaptures!",
    shareRecaptureBtn: "Retake Snapshot",
    shareDownloadPng: "Download PNG",
    shareCopyImage: "Copy Image",
    shareCopyCaption: "Copy Caption",
    shareNativeBtn: "Share...",
    shareToX: "X (Twitter)",
    shareToThreads: "Threads",
    shareToFacebook: "Facebook",
    shareCopiedImageToast: "Postcard image copied to clipboard!",
    shareCopiedCaptionToast: "Social caption copied!",
    shareDownloadedToast: "Postcard PNG downloaded!",
    shareCopyImageError: "Clipboard image copy unavailable — use Download PNG!",
    shareCaptionPreview: "Social Media Caption",
    shareRendering: "Rendering 1200×675 postcard...",

    // Weather & Iconic 10F Example Towers
    weatherSunny: "Sunny",
    weatherRainy: "Rainy",
    weatherHeatwave: "Heatwave",
    weatherSunnyHint: "Clear skies! Balanced city foot traffic.",
    weatherRainyHint: "Rainy day! Shoppers flock indoors to Malls, Food Courts & Cinemas.",
    weatherHeatwaveHint: "Heatwave! Visitors flock indoors to cool Malls, Pools, Food Courts & Cinemas.",
    exampleTowersHeader: "Iconic 10F Example Towers",

    // Expandable Complex Plot Controls
    expandPlotTitle: "Plot",
    expandPlotHint: "Expand building complex plot",
    expandMaxed: "Max plot reached",

    // Floor-Planning Attractiveness Advisor, Footfall Leasing & Staff
    styleLabel: "Style",
    footfallLeasingTitle: "Tenant Leasing & Floor Footfall",
    floorFootfallLabel: "Floor Foot Traffic",
    leaseAppealLabel: "Lease Appeal",
    tenantOpeningProgress: "Tenant Opening Progress",
    footfallLowAdvice:
      "Low floor footfall! Add lifts, escalators, or lower rent so tenants open faster.",
    footfallGoodAdvice:
      "Strong foot traffic — prospective tenants are actively preparing to open!",
    advisorTitle: "Floor-Planning & Logistics Advisor",
    advisorRatingPrime: "Prime",
    advisorRatingGood: "Good",
    advisorRatingFair: "Fair",
    advisorRatingUnattractive: "Unattractive",
    advisorTipAddGarden: "Add a Sky Garden on this floor (+8% Garden Zen)",
    advisorTipOuterView: "Place on the outer plot perimeter for Window View (+12%)",
    advisorTipRelocateNoise: "Relocate away from noisy Mall/Food/Cinema (-12%)",
    advisorTipConnectCorridor: "Build Lobby / Hall tiles next to this room to connect it!",
    advisorTipConnectRoad: "Connect Car Road to B1 Entrance (0, 5) & Exit (0, 6)!",
    advisorTipAddHotelCounter: "Build a connected Hotel Check-In Counter so guests can check in!",
    advisorTipAddHotelAmenity: "Add a Gym, Pool, Conference, or Bistro within 3 floors (+8%)",
    advisorTipAddOfficeAmenity: "Add a Mall or Food Court within 2 floors (+10% Amenity Boost)",
    advisorTipAddToilet: "Add a Toilet within 1 floor (+8% Comfort & calmer queues)",
    advisorTipAddSecurity: "Add a Security Hub within 1 floor (+6% Calm & -45% queue stress)",
    advisorTipAddMedical: "Add a Medical Center within 2 floors (+8% Medical Care)",
    advisorTipBoostFootfall: "Add lifts/sky lobby to boost floor footfall!",
    advisorTipOptimal: "Outstanding floor planning! Prime spatial appeal & smooth logistics.",
    securityGuardBadgeNote:
      "Patrols tower corridors & lobbies to keep lift queues calm and reduce commuter stress!",
    cleanerBadgeNote:
      "Roams public corridors, malls & restrooms to keep floorplates sparkling clean!",

    // Lab, Sky Museum & Room Prestige
    toolMuseum: "Sky Museum",
    strategyHubBtn: "Lab & Museum",
    roomPrestigeTitle: "Room Prestige",
    upgradeRoomBtn: "Upgrade",
    maxLevelBadge: "MAX LV.3",
    museumExhibitTitle: "Curated Exhibit",
    noExhibitLabel: "No exhibit displayed",
    openExpeditionsBtn: "Run Expeditions",
    helpEcoMuseum:
      "Sky Museum (3×2, 1F+): Display relics found on expeditions to generate Buzz, donation income, and Research Points.",

    // RCT Management UI Controls (Rating, Guest Needs & Maintenance)
    towerRatingLabel: "Rating",
    guestNeedsTitle: "Guest Needs & Thought",
    needHappiness: "Happiness",
    needHunger: "Hunger",
    needRestroom: "Restroom",
    needEnergy: "Patience",
    maintenanceTitle: "Reliability & Maintenance",
    inspectionIntervalLabel: "Inspection Cycle",
    brokenDownAlert: "Broken Down — Service paused until repaired!",
    repairNowBtn: "Repair Now",

    // Google Account & Cross-Platform Cloud Saves
    signInBtn: "Sign in",
    signInWithGoogle: "Continue with Google",
    signOutBtn: "Sign out",
    cloudTabTitle: "Cloud Sync",
    cloudSavesHeadline: "Cross-Platform Cloud Saves",
    cloudSavesDesc:
      "Sign in with your Google account to save your towers in the cloud and load them seamlessly across desktop, laptop, tablet, and phone.",
    cloudSaveBtn: "Save to Cloud",
    cloudLoadBtn: "Load from Cloud",
    cloudSavedToast: "Tower synced to cloud!",
    cloudLoadedToast: "Loaded tower from cloud!",
    cloudDeletedToast: "Cloud save deleted.",
    cloudUnconfiguredTitle: "Google Sign-In Setup Needed",
    cloudUnconfiguredHint:
      "Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, AUTH_SECRET (and KV_REST_API_URL / KV_REST_API_TOKEN for Vercel KV) in Vercel Environment Variables to activate live Google Cloud Sync.",
    cloudSignedInAs: "Signed in as",
    cloudEmptySlot: "Empty cloud slot",
    cloudSyncing: "Syncing…",
    cloudAutoRestoredToast: "Restored your tower from Google Cloud Sync.",
    cloudAutoSavingHint: "Signed in — your tower auto-syncs across devices.",

    // Buy Me a Coffee Support
    coffeeBtn: "Coffee",
    coffeeModalTitle: "Buy Me a Coffee",
    coffeeModalSubtitle: "Support SkyToon Tower’s ongoing development",
    coffeeModalBody:
      "SkyToon Tower is built with love as a free browser-based 3D skyscraper simulator. Every coffee helps fund cloud save hosting, new iconic landmarks, and smoother 3D animations!",
    coffeeTier1Title: "1 Espresso",
    coffeeTier1Desc: "Keeps the elevators running fast",
    coffeeTier2Title: "3 Lattes",
    coffeeTier2Desc: "Fuels a new landmark & animations",
    coffeeTier3Title: "Tower Architect",
    coffeeTier3Desc: "Covers cloud hosting & big updates",
    coffeeOpenBtn: "Support on Buy Me a Coffee",
    coffeeThankYou: "Thank you so much for supporting indie building games!",
    coffeeFooterPrompt: "Enjoying SkyToon Tower?",

    // Post-playtime engagement nudge
    engagementTitle: "Having fun in the skyline?",
    engagementSubtitle: "A quick tip to keep your tower safe — and keep SkyToon growing.",
    engagementLoginHeadline: "Save progress with Google",
    engagementLoginBody:
      "Sign in so your tower syncs across devices and you never lose a busy lobby.",
    engagementLoginUnavailable: "Google sign-in is not configured on this deploy yet.",
    engagementTipHeadline: "Buy the developer a coffee",
    engagementTipBody:
      "Tips help fund cloud saves, new landmarks, and smoother 3D. Supporters won’t see this nudge again.",
    engagementTipCta: "Support with a tip",
    engagementLater: "Maybe later",

    // Public gallery / visit other towers
    galleryBtn: "Visit",
    galleryModalTitle: "Tower Gallery",
    galleryModalSubtitle: "Publish your tower or visit someone else's skyline",
    galleryPublishHeader: "Publish my tower",
    galleryPublishBtn: "Publish to Gallery",
    gallerySignInToPublish: "Sign in with Google to publish",
    galleryPublishWhileVisiting: "Exit the visit first before publishing your own tower.",
    galleryTitlePlaceholder: "Tower display name",
    galleryBrowseHeader: "Community towers",
    galleryRefresh: "Refresh",
    galleryLoading: "Loading gallery…",
    galleryEmptyTitle: "No public towers yet",
    galleryEmptyHint: "Be the first — sign in and publish your skyline!",
    galleryVisitBtn: "Visit",
    galleryCopyLink: "Copy visit link",
    galleryUnpublish: "Unpublish",
    galleryPublishedToast: "Tower published to the gallery!",
    galleryUnpublishedToast: "Tower removed from the gallery.",
    galleryLinkCopiedToast: "Visit link copied!",
    galleryLinkCopyError: "Could not copy link.",
    visitBannerLabel: "Visiting",
    visitExitBtn: "Exit visit",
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
    floorViewShort: "剖面",
    fullTowerShort: "全棟",
    maxQueue: "最長排隊",
    fullRejections: "滿載拒登",
    liveQueuesTitle: "即時電梯排隊與滿載狀態",
    noActiveQueues: "目前沒有乘客排隊候梯。",
    pause: "暫停",
    analytics: "人流分析",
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
    catPaths: "走廊與大門",
    catZones: "設施與走廊",
    catCommercial: "商辦與住宅",
    catLeisure: "休閒與娛樂",
    catServices: "服務與地標",
    catTransit: "電梯與樓梯",
    toolSelect: "選取",
    toolDemolish: "拆除",
    toolCorridor: "大廳走廊",
    toolLobby: "大廳",
    toolDoor: "建築大門",
    toolGarden: "空中花園",
    toolRoad: "地下車道",
    toolCarRamp: "車道坡道",
    toolCarpark: "停車格",
    toolMall: "商場",
    toolFoodcourt: "美食街",
    toolCommercial: "商辦",
    toolResidential: "住宅",
    toolSki: "滑雪場",
    toolStairs: "樓梯",
    toolEscalator: "手扶梯",
    toolLiftStd: "一般電梯",
    toolLiftExp: "高速電梯",
    liftUpgradeTitle: "電梯驅動升級",
    liftUpgradeBtn: "升級電梯",
    liftMaxTier: "已達最高階",
    sectorHotel: "飯店",
    sectorOffice: "商辦",
    sectorMall: "商場",
    sectorOverall: "綜合大樓星級",
    sectorStarsHint: "均衡發展飯店、商辦與商場三項星級，才能拉升大樓綜合星級！",
    powerUtilityLabel: "電力空調費",
    tradeoffLabel: "平衡取捨",
    toolSelectDesc: "點擊任何房間或電梯井查看平面格局、排隊與調度狀態。",
    toolDemolishDesc: "拆除指定房間、走廊或電梯井並退還部分建置費。",
    free: "免費",
    floorRange: "適用樓層",
    floorOnly: "限定樓層",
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
    camIsoRight: "鳥瞰右",
    camIsoLeft: "鳥瞰左",
    camFront: "正面剖面",
    camBirdsEye: "高空鳥瞰",
    camTop2D: "2D 俯視",
    camFront2D: "2D 正視",

    // Inspector Panel
    inspectorTitleRoom: "設施詳情",
    orientationLabel: "建築朝向",
    doorOpening: "開門側",
    doorFacing: "開門方向",
    styleVariant: "裝潢樣式",
    connectedOk: "已連通走廊",
    carRoadConnectedOk: "車道與動線已連通",
    disconnectedWarn: "尚未連接走廊 — 請在房間旁鋪設走廊通道！",
    carparkWarnNoRoad:
      "尚未鄰接地下車道 — 請緊鄰此停車格鋪設地下車道！",
    carparkWarnNoEntrance:
      "地下車道未連通至 B1 西側入口閘門（綠色 IN，第 5 列）！",
    carparkWarnNoExit:
      "地下車道未連通至 B1 西側出口閘門（紅色 OUT，第 6 列）！",
    carparkWarnNoPedestrian:
      "車輛可停放，但駕駛無法進入大樓 — 請延伸電梯或手扶梯鄰接此車道！",
    roadWarnDisconnected:
      "請將此地下車道連接至 B1 西側入口（第 5 列）與出口（第 6 列）閘門！",
    rampWarnDisconnected:
      "請同時連接車道坡道兩端：綠色低端接 B2 車道、琥珀高端接 B1 車道！",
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
    dispatchPolicy: "電梯調度策略",
    upgrades: "井道樓層延伸",
    extendUp: "向上延伸 (+1F)",
    extendDown: "向下延伸 (-1F)",
    capacityTip: "運能不足？請在走廊旁並排增建新的電梯井！",
    cabinStatus: "即時車廂狀態",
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
    helpFloorplateTitle: "10×10 平面樓層、動態房門與剖面檢視",
    helpFloorplate1:
      "每一層都是完整的 10×10 平面格局！請先鋪設「大廳走廊 (1×1)」串聯各房間、電梯井與手扶梯。",
    helpFloorplate2:
      "建造時按 R 旋轉建築朝向：系統會保留你的建築方位，並自動將房門動態開向相鄰的大廳走廊；若設施顯示未連通警告，請立即在旁補上大廳走廊！",
    helpFloorplate3:
      "在一樓外圍可加建多座「建築大門」，打造額外的街邊出入口並加速大廳人潮疏運。",
    helpFloorplate4:
      "使用畫面側邊的「樓層控制列」或按 Q / E 鍵快速上下切換樓層；開啟「單層剖面」可切開上方樓層清楚編輯，切回「全棟檢視」欣賞完整摩天大樓！",
    helpCameraTitle: "鳥瞰 3D 視角操作",
    helpCameraOrbit: "按住滑鼠右鍵拖曳：環繞旋轉 3D 大樓（輕點右鍵取消建造／取消選取）。",
    helpCameraPan: "按住滑鼠左鍵拖曳：在樓層平面間流暢平移視角（輕點左鍵選取或建造）。",
    helpCameraZoom: "滾輪縮放：拉近觀察電梯排隊人龍，或拉遠俯瞰整棟天際線。",
    helpCameraPresets: "點擊右下「視角」按鈕可一鍵切換鳥瞰右／左、正面、高空、2D 俯視與 2D 正視。",
    helpEcosystemTitle: "大樓設施生態系與佔地規格",
    helpEcoCarpark:
      "地下停車、車道與坡道（B2–B1）：B1 西側分為獨立的「入口 (第 5 列)」與「出口 (第 6 列)」兩格閘門；鋪設地下車道與可按 R 轉向的車道坡道連接停車格，並以大廳走廊串接電梯井！",
    helpEcoMall:
      "商場精品店與美食街（2×2，G–低樓層）：賺取顧客消費收入，並提升午間滿意度。",
    helpEcoOffice:
      "商業辦公室（3×2，1F 以上）：高租金核心，早尖峰（07:30）與晚尖峰（17:00）會形成壯觀排隊潮。",
    helpEcoCondo:
      "景觀住宅（3×2，2F 以上）：每戶容納 4–6 位住戶，完工即獲出售收益與每日管理費，並活絡晚間商場買氣。",
    helpEcoTransit:
      "手扶梯（1×1）連接相鄰樓層零等待；一般與高速電梯井（皆載重 10 人）並排會自動聯動成電梯群組！",
    helpTrafficTitle: "單井單梯、動線與效率物流",
    helpTrafficTip1:
      "嚴格採「單井單梯」設計（每座 1×1 電梯井僅配 1 台 10 人車廂），並排建造會自動聯動成電梯群組，還可設定高／低／單雙數樓層區段與自動尖峰排程！",
    helpTrafficTip2:
      "乘客會在電梯門外依序排隊；當車廂到達時若已「滿載！」，沒搭上的乘客會留在隊伍裡持續等待並累積煩躁值——並排增建電梯井或加蓋一樓建築大門即可紓解尖峰瓶頸！",
    helpTrafficTip3:
      "善用 2D 平面協同加成（外牆景觀 +12%、商辦鄰近商場美食街 +10%、住宅遠離噪音源），搭配複製 ↑、旋轉 (R) 與復原 (Ctrl+Z)，衝刺 S 級效率並達成管理合約獎金！",
    helpShortcutsTitle: "鍵盤快捷鍵",
    keyQE: "Q / E",
    keyQEDesc: "往下 / 往上切換目前樓層",
    keyC: "C",
    keyCDesc: "切換單層剖面 / 全棟檢視",
    keySpace: "Space",
    keySpaceDesc: "暫停 / 繼續模擬",
    keyNumbers: "1 – 0 / − / X",
    keyNumbersDesc: "快速切換建造工具與拆除",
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
    copyFloor: "複製層",
    copyFloorHint: "複製目前整層格局（Ctrl+C）",
    pasteFloor: "貼上層",
    pasteFloorHint: "將已複製的整層格局貼上至所選樓層（Ctrl+V）",
    clearCopiedFloorHint: "清除已複製的樓層藍圖",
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
    slotNamePlaceholder: "輸入大樓名稱…",
    saveHere: "儲存",
    loadSlot: "載入",
    deleteSlot: "刪除",
    saveSuccessToast: "大樓存檔成功！",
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
    ambientHumLabel: "大樓氛圍音效（人聲／音樂）",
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

    // Classic SimTower Facilities, Calendar, Fires & Housekeeping
    toolHousekeeping: "房務清潔室",
    toolMedical: "醫療中心",
    toolMetro: "地下捷運站",
    toolCathedral: "雲端大教堂",
    toolAtrium: "中庭挑空",
    toolStage: "演藝舞台",
    toolLiftService: "勤務電梯",
    tagMedicalCare: "醫療保障 +8%",
    weekendBadge: "週末人潮",
    weekdayBadge: "平日上班",
    towerRatingBadge: "摩天傳奇",
    fireAlertTitle: "火災警報",
    fireOnFloorPrefix: "失火樓層",
    onFireCardTitle: "火警燃燒中！",
    fireIntensityLabel: "火勢強度",
    jumpToFire: "前往火場",
    callFireCopter: "呼叫消防直升機",
    insufficientFundsShort: "資金不足",
    triggerFireDrillBtn: "消防演練",
    fireDrillHint: "在已連通的租戶房間觸發演練火警，測試消防應變速度",
    fireDrillActiveHint: "目前已有進行中的火警！",
    hotelCleanliness: "房務清潔狀態",
    cleanStatusClean: "乾淨整潔",
    cleanStatusDirty: "待房務清潔",
    cleanStatusInfested: "蟲害停業中！",
    pestRiskIn: "蟲害倒數",
    hotelDirtyHint: "建造「房務清潔室 (2★)」與勤務電梯即可自動派員清潔。",
    hotelInfestedHint: "蟲害停業中，須待房務員完成清潔後方可恢復接客！",
    metroDocked: "捷運列車進站中！",
    metroNextTrain: "等待下一班列車",
    roleHousekeeper: "房務員",
    roleFirefighter: "消防保全",
    housekeeperBadgeNote:
      "由房務清潔室派遣，搭乘勤務電梯迅速清潔退房後的飯店套房，防止蟲害停業！",
    firefighterBadgeNote:
      "保全消防隊員緊急出動！正搭乘勤務電梯趕往火場撲滅大樓火勢！",
    staffOnlyBadge: "員工專用",
    serviceLiftNote:
      "員工專用梯：僅供房務員與消防保全迅速穿梭各樓層。",
    dirtyHotelsLabel: "待清潔客房",
    activeFiresLabel: "進行中火警",
    simTowerMilestones: "經典高塔里程碑",
    towerRatingMilestoneHint: "5★ + 連通雲端大教堂",
    towerRatingUnlocked: "已達成！",
    towerRatingLocked: "未達成",

    // Hotel Check-In, Hotel Facilities & Condo Ownership
    catHotel: "飯店與設施",
    toolHotelCounter: "飯店櫃檯",
    toolHotelSingle: "單人房",
    toolGym: "健身房",
    toolPool: "游泳池",
    toolConference: "會議室",
    toolHotelRestaurant: "飯店餐廳",
    tagHotelAmenity: "飯店設施加成 +8%",
    tagGardenZen: "空中花園 +8%",
    tagFamilyFun: "親子運動 +8%",
    toolArcade: "電玩遊樂場",
    toolSportCenter: "運動中心",
    toolKidCenter: "兒童中心",
    tagNoHotelCounter: "缺飯店櫃檯 -25%",
    roleSecurityGuard: "大樓保全",
    roleCleaner: "清潔人員",
    hotelNoCounterWarn: "尚未建造連通的「飯店櫃檯」——旅客無法辦理入住！",
    condoOwnershipTitle: "已售出住宅產權",
    condoSaleLabel: "初始售屋收入",
    condoMgmtFeeLabel: "每日管理費收入",
    condoBuybackLabel: "拆除買回賠償金",
    demolishBuybackBtn: "買回並拆除",

    // Classic SimTower Seasons, Santa, Vacancy, Rent Tiers & Quarterly Reports
    seasonSpring: "春季",
    seasonSummer: "夏季",
    seasonAutumn: "秋季",
    seasonWinter: "冬季",
    yearPrefix: "第",
    quarterPrefix: "Q",
    santaFlyingBadge: "🎅 聖誕老人！",
    vacantBannerTitle: "空置招租中",
    vacantBannerHint:
      "滿意度過低導致退租！改善電梯、增設設施或調降租金即可吸引新租戶入住。",
    vacantCountLabel: "空置",
    rentTierTitle: "租金／定價策略",
    rentTierHint:
      "低價可提升滿意度，高價可增加 +25% 收益但會降低滿意度。",
    rentTierLow: "優惠 (-20%)",
    rentTierNormal: "標準",
    rentTierHigh: "高價 (+25%)",
    quarterReportTitle: "季度營運評估報告",
    quarterIncomeLabel: "本季總收入",
    quarterUpkeepLabel: "本季總維運",
    quarterNetLabel: "本季淨利",
    quarterPopLabel: "大樓人潮",
    quarterSatLabel: "平均滿意度",
    quarterVacantLabel: "空置房間",
    quarterGradeLabel: "本季評級",
    quarterContinueBtn: "繼續建造大樓！",

    // Social Media Postcard Exporter
    shareBtn: "分享大樓",
    shareModalTitle: "分享大樓明信片",
    shareModalSubtitle: "為你的摩天大樓製作 1200×675 卡通明信片！",
    shareTowerNameLabel: "大樓名稱",
    shareTowerNamePlaceholder: "我的天空卡通大樓",
    shareFullOutlookBtn: "全棟外觀取景",
    shareFullOutlookHint: "關閉單層剖面、切換鳥瞰外觀並重新擷取完整大樓！",
    shareRecaptureBtn: "重新擷取",
    shareDownloadPng: "下載 PNG",
    shareCopyImage: "複製圖片",
    shareCopyCaption: "複製貼文",
    shareNativeBtn: "原生分享",
    shareToX: "X (Twitter)",
    shareToThreads: "Threads",
    shareToFacebook: "Facebook",
    shareCopiedImageToast: "明信片圖片已複製到剪貼簿！",
    shareCopiedCaptionToast: "社群貼文文案已複製！",
    shareDownloadedToast: "已下載大樓明信片 PNG！",
    shareCopyImageError: "此瀏覽器不支援複製圖片，請改用下載 PNG！",
    shareCaptionPreview: "社群分享貼文",
    shareRendering: "正在繪製 1200×675 明信片…",

    // Weather & Iconic 10F Example Towers
    weatherSunny: "晴朗",
    weatherRainy: "下雨",
    weatherHeatwave: "熱浪",
    weatherSunnyHint: "天氣晴朗！城市訪客與通勤人流穩定。",
    weatherRainyHint: "雨天來襲！人潮湧入室內商場、美食街與電影院消費。",
    weatherHeatwaveHint: "酷熱熱浪！人潮湧入室內商場、泳池、美食街與電影院避暑。",
    exampleTowersHeader: "經典 10 層範例大樓",

    // Expandable Complex Plot Controls
    expandPlotTitle: "基地",
    expandPlotHint: "擴展大樓基地範圍",
    expandMaxed: "已達最大基地範圍",

    // Floor-Planning Attractiveness Advisor, Footfall Leasing & Staff
    styleLabel: "風格",
    footfallLeasingTitle: "招商進度與樓層人流",
    floorFootfallLabel: "樓層人流指數",
    leaseAppealLabel: "招商吸引力",
    tenantOpeningProgress: "新租戶進駐進度",
    footfallLowAdvice:
      "本層人流偏低！增建電梯／手扶梯或調降租金，讓租戶更快進駐開業。",
    footfallGoodAdvice:
      "樓層人流充沛！潛在租戶正積極籌備簽約開業中！",
    advisorTitle: "平面動線與空間魅力顧問",
    advisorRatingPrime: "頂級黃金",
    advisorRatingGood: "優良",
    advisorRatingFair: "普通",
    advisorRatingUnattractive: "待改善",
    advisorTipAddGarden: "在本層增設空中花園（+8% 綠意加成）",
    advisorTipOuterView: "移至基地外牆邊緣以獲得外牆景觀（+12%）",
    advisorTipRelocateNoise: "遠離緊鄰的商場、美食街或電影院（-12% 噪音）",
    advisorTipConnectCorridor: "在房間旁鋪設「大廳走廊」以連通動線！",
    advisorTipConnectRoad: "請將地下車道連通至 B1 西側入口 (0, 5) 與出口 (0, 6)！",
    advisorTipAddHotelCounter: "建造連通的「飯店櫃檯」，旅客才能辦理入住！",
    advisorTipAddHotelAmenity: "在 3 層內增設健身房、泳池、會議廳或飯店餐廳（+8%）",
    advisorTipAddOfficeAmenity: "在 2 層內增設商場或美食街（+10% 設施加成）",
    advisorTipAddToilet: "在 1 層內增設洗手間（+8% 舒適並安撫排隊）",
    advisorTipAddSecurity: "在 1 層內增設保全室（+6% 安心並減少 45% 排隊壓力）",
    advisorTipAddMedical: "在 2 層內增設醫療中心（+8% 醫療保障）",
    advisorTipBoostFootfall: "增設電梯或空中大廳以大幅提升本層人流！",
    advisorTipOptimal: "頂級平面規劃！空間魅力與交通動線皆達極致水準。",
    securityGuardBadgeNote:
      "巡邏大樓各樓層走廊與大廳，維持秩序並大幅安撫乘客排隊焦躁！",
    cleanerBadgeNote:
      "巡迴清潔公共走廊、商場與洗手間，維持全棟樓層潔淨亮麗！",

    // Lab, Sky Museum & Room Prestige
    toolMuseum: "空中博物館",
    strategyHubBtn: "科技與博物館",
    roomPrestigeTitle: "空間星級",
    upgradeRoomBtn: "升級模組",
    maxLevelBadge: "滿級 LV.3",
    museumExhibitTitle: "策展珍藏品",
    noExhibitLabel: "尚未展出文物",
    openExpeditionsBtn: "派遣探險隊",
    helpEcoMuseum:
      "空中博物館（3×2，1F 以上）：展出探險發掘的文物，創造話題熱度、捐款箱收入與科技點數。",

    // RCT Management UI Controls (Rating, Guest Needs & Maintenance)
    towerRatingLabel: "大樓評分",
    guestNeedsTitle: "訪客需求與心聲",
    needHappiness: "開心度",
    needHunger: "飽食度",
    needRestroom: "如廁舒適",
    needEnergy: "耐心度",
    maintenanceTitle: "妥善率與維修保養",
    inspectionIntervalLabel: "定檢頻率",
    brokenDownAlert: "設備故障停機 — 維修後方可恢復運作！",
    repairNowBtn: "立即維修",

    // Google Account & Cross-Platform Cloud Saves
    signInBtn: "登入",
    signInWithGoogle: "使用 Google 帳號登入",
    signOutBtn: "登出",
    cloudTabTitle: "雲端同步",
    cloudSavesHeadline: "跨平台雲端存檔",
    cloudSavesDesc:
      "登入 Google 帳號即可將您建造的大樓同步至雲端，在桌機、筆電、平板與手機間無縫載入進度。",
    cloudSaveBtn: "儲存至雲端",
    cloudLoadBtn: "從雲端載入",
    cloudSavedToast: "大樓已同步至雲端！",
    cloudLoadedToast: "已從雲端載入大樓！",
    cloudDeletedToast: "已刪除雲端存檔。",
    cloudUnconfiguredTitle: "需要設定 Google 登入金鑰",
    cloudUnconfiguredHint:
      "請在 Vercel 環境變數加入 GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET、AUTH_SECRET（及 KV_REST_API_URL / KV_REST_API_TOKEN）以啟用即時 Google 雲端同步。",
    cloudSignedInAs: "已登入帳號",
    cloudEmptySlot: "空白雲端格位",
    cloudSyncing: "同步中…",
    cloudAutoRestoredToast: "已從 Google 雲端同步還原你的大樓。",
    cloudAutoSavingHint: "已登入 — 大樓會自動同步到其他裝置。",

    // Buy Me a Coffee Support
    coffeeBtn: "贊助",
    coffeeModalTitle: "請我喝杯咖啡",
    coffeeModalSubtitle: "支持天空卡通大樓的持續開發與維護",
    coffeeModalBody:
      "天空卡通大樓是一款免費的 3D 瀏覽器摩天大樓模擬遊戲。您的每一杯咖啡都能支持雲端存檔主機、全新世界地標與更細緻的 3D 動畫開發！",
    coffeeTier1Title: "1 杯濃縮咖啡",
    coffeeTier1Desc: "讓電梯群組全速運轉",
    coffeeTier2Title: "3 杯拿鐵",
    coffeeTier2Desc: "加速推出新地標與動態細節",
    coffeeTier3Title: "摩天建築贊助人",
    coffeeTier3Desc: "支持雲端伺服器與大型更新",
    coffeeOpenBtn: "前往 Buy Me a Coffee 贊助",
    coffeeThankYou: "非常感謝您支持獨立模擬遊戲開發！",
    coffeeFooterPrompt: "喜歡天空卡通大樓嗎？",

    // Post-playtime engagement nudge
    engagementTitle: "玩得開心嗎？",
    engagementSubtitle: "花半分鐘保護進度，也順便支持 SkyToon 繼續開發。",
    engagementLoginHeadline: "用 Google 雲端存檔",
    engagementLoginBody: "登入後大樓會跨裝置同步，忙碌的大堂就不會白建。",
    engagementLoginUnavailable: "此部署尚未設定 Google 登入。",
    engagementTipHeadline: "請開發者喝杯咖啡",
    engagementTipBody: "贊助用於雲端存檔、新地標與更順的 3D。已贊助的帳號不會再看到此提示。",
    engagementTipCta: "前往贊助",
    engagementLater: "稍後再說",

    // Public gallery / visit other towers
    galleryBtn: "參觀",
    galleryModalTitle: "大樓藝廊",
    galleryModalSubtitle: "發布你的大樓，或參觀其他玩家的天際線",
    galleryPublishHeader: "發布我的大樓",
    galleryPublishBtn: "發布到藝廊",
    gallerySignInToPublish: "使用 Google 登入後即可發布",
    galleryPublishWhileVisiting: "請先結束參觀，再發布你自己的大樓。",
    galleryTitlePlaceholder: "大樓顯示名稱",
    galleryBrowseHeader: "社群大樓",
    galleryRefresh: "重新整理",
    galleryLoading: "載入藝廊中…",
    galleryEmptyTitle: "尚無公開大樓",
    galleryEmptyHint: "成為第一位：登入後發布你的天際線！",
    galleryVisitBtn: "參觀",
    galleryCopyLink: "複製參觀連結",
    galleryUnpublish: "取消發布",
    galleryPublishedToast: "大樓已發布到藝廊！",
    galleryUnpublishedToast: "已從藝廊移除大樓。",
    galleryLinkCopiedToast: "參觀連結已複製！",
    galleryLinkCopyError: "無法複製連結。",
    visitBannerLabel: "參觀中",
    visitExitBtn: "結束參觀",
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

export function getSeasonLabel(lang: Language, season: Season): string {
  switch (season) {
    case "spring":
      return t(lang, "seasonSpring");
    case "summer":
      return t(lang, "seasonSummer");
    case "autumn":
      return t(lang, "seasonAutumn");
    case "winter":
      return t(lang, "seasonWinter");
  }
}

export function getSeasonIcon(season: Season): string {
  switch (season) {
    case "spring":
      return "🌸";
    case "summer":
      return "☀️";
    case "autumn":
      return "🍁";
    case "winter":
      return "❄️";
  }
}

export function formatYearQuarterLabel(lang: Language, year: number, quarter: 1 | 2 | 3 | 4): string {
  return lang === "zh"
    ? `${t(lang, "yearPrefix")}${year}年 · ${t(lang, "quarterPrefix")}${quarter}`
    : `${t(lang, "yearPrefix")}${year} · ${t(lang, "quarterPrefix")}${quarter}`;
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
