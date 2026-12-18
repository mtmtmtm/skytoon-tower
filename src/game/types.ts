export type ExampleTowerId = "burj_khalifa" | "marina_bay_sands" | "hk_ifc1" | "taipei_101";

export type WeatherType = "sunny" | "rainy" | "heatwave";

export interface PlotBounds {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
}

export type Season = "spring" | "summer" | "autumn" | "winter";
export type RentTier = "low" | "normal" | "high";
export interface QuarterlyReport { year: number; quarter: 1 | 2 | 3 | 4; season: Season; income: number; upkeep: number; netProfit: number; population: number; avgSatisfaction: number; vacantCount: number; grade: "S" | "A" | "B" | "C" | "D"; }

export type Language = "en" | "zh";

export type CardinalDir = "n" | "s" | "e" | "w";

export type RoomType =
  | "corridor"
  | "lobby"
  | "door"
  | "garden"
  | "road"
  | "car_ramp"
  | "carpark"
  | "mall"
  | "foodcourt"
  | "commercial"
  | "residential"
  | "stairs"
  | "escalator"
  | "toilet"
  | "housekeeping"
  | "security"
  | "hotel_counter"
  | "hotel_single"
  | "hotel"
  | "gym"
  | "pool"
  | "conference"
  | "hotel_restaurant"
  | "medical"
  | "cinema"
  | "museum"
  | "ski"
  | "arcade"
  | "sport_center"
  | "kid_center"
  | "helipad"
  | "metro"
  | "cathedral"
  | "atrium"
  | "stage";

export type RoomCleanliness = "clean" | "dirty" | "infested";

export type LiftType = "standard" | "express" | "service";

export type LiftPolicy = "balanced" | "up_peak" | "down_peak" | "express_mall";

export type LiftZoneMode = "all" | "low" | "high" | "odd" | "even";

export type SynergyTag =
  | "window_view"
  | "amenity_boost"
  | "restroom_comfort"
  | "security_calm"
  | "medical_care"
  | "hotel_amenity"
  | "garden_zen"
  | "family_fun"
  | "escalator_flow"
  | "no_hotel_counter"
  | "no_hotel_facility"
  | "no_dining"
  | "low_footfall"
  | "noise_penalty"
  | "no_corridor";

export type EfficiencyGrade = "S" | "A" | "B" | "C" | "D";

export type BuildTool =
  | "select"
  | "demolish"
  | RoomType
  | "lift_standard"
  | "lift_express"
  | "lift_service";

export type OverlayMode = "none" | "traffic" | "satisfaction" | "zones";

export type CameraPreset =
  | "iso_right"
  | "iso_left"
  | "front"
  | "birds_eye"
  | "top_2d"
  | "front_2d";

export type RushPhase =
  | "late_night"
  | "morning_rush"
  | "midday"
  | "lunch_rush"
  | "afternoon"
  | "evening_rush"
  | "nightlife";

export type PersonRole =
  | "worker"
  | "resident"
  | "shopper"
  | "vip"
  | "housekeeper"
  | "firefighter"
  | "security_guard"
  | "cleaner";

export type PersonState =
  | "walking"
  | "waiting_lift"
  | "riding_lift"
  | "using_stairs"
  | "inside_room"
  | "leaving";

export interface RoomDef {
  type: RoomType;
  width: number; // cols (X axis)
  depth: number; // rows (Z axis)
  heightFloors?: number; // 1 (default) or 2 for 3x2x2 double-height halls (cinema, ski)
  walkable: boolean;
  cost: number;
  dailyUpkeep: number;
  baseRentOrFee: number;
  capacity: number;
  powerDrawKw?: number;
  powerSupplyKw?: number;
  minFloor: number;
  maxFloor: number;
  minStars: number;
  color: string;
  accentColor: string;
  labelEn: string;
  labelZh: string;
  descEn: string;
  descZh: string;
  tradeoffEn?: string;
  tradeoffZh?: string;
}

export type TechId = "maglev_drives" | "smart_dispatch" | "acoustic_dampening" | "luxury_hospitality" | "expedition_radar" | "architectural_prestige";
export type RelicId = "t_rex_skull" | "golden_pharaoh" | "star_meteor" | "apollo_capsule" | "jade_dragon" | "cyber_prism" | "royal_crown" | "ammonite_shell";
export type RelicRarity = "common" | "rare" | "legendary";
export type ExpeditionSiteId = "fossil_canyon" | "sunken_atlantis" | "orbital_wreckage" | "dynasty_vault";
export type MarketingCampaignId = "office_drive" | "mall_frenzy" | "museum_gala" | "luxury_promo";

export interface OwnedRelic {
  id: string;
  relicId: RelicId;
  foundDay: number;
}

export interface ActiveExpedition {
  siteId: ExpeditionSiteId;
  remainingSec: number;
  totalSec: number;
  ready: boolean;
  rewardRelicId: RelicId;
}

export interface ActiveCampaign {
  id: MarketingCampaignId;
  remainingSec: number;
  totalSec: number;
}

export interface PaBroadcast {
  id: number;
  category: "traffic" | "museum" | "hospitality" | "emergency" | "whimsy";
  textEn: string;
  textZh: string;
}

export type TowerAwardId =
  | "tidiest_tower"
  | "best_value"
  | "fastest_transit"
  | "best_scenery"
  | "five_star_hospitality";

export type InspectionInterval = "frequent" | "standard" | "manual";

export interface RoomInstance {
  reliability?: number;
  brokenDown?: boolean;
  upgradeLevel?: 1 | 2 | 3;
  exhibitId?: RelicId | null;
  id: string;
  type: RoomType;
  rentTier?: RentTier;
  vacant?: boolean;
  lowSatSeconds?: number;
  leaseProgress?: number; // 0..100 prospective tenant decision progress on newly built shops/offices
  leaseAppeal?: number; // 0..100 floor-footfall & rent leasing appeal score
  floor: number;
  col: number; // leftmost column (X)
  row: number; // back-most row (Z, 0 = north/back, GRID_ROWS-1 = south/front)
  width: number;
  depth: number;
  heightFloors?: number; // 1 (default) or 2 for 3x2x2 double-height spaces (cinema, ski)
  facing: CardinalDir;
  doorSide?: CardinalDir;
  connected: boolean;
  occupants: number;
  capacity: number;
  satisfaction: number; // 0..100
  dailyRevenue: number;
  variant: number; // 0..3 visual variety seed
  synergyBonus?: number; // percentage modifier e.g. -12..+28
  synergyTags?: SynergyTag[];
  // Classic SimTower room lifecycle states
  cleanliness?: RoomCleanliness; // Hotel housekeeping state ("clean" | "dirty" | "infested")
  dirtySeconds?: number; // Seconds spent uncleaned (turns infested past 60s)
  onFire?: boolean; // Active SimTower fire emergency
  fireProgress?: number; // 0..100 fire intensity (firefighters drain to 0)
  metroTrainTimer?: number; // >0 shows animated subway train docked at B2 Metro Station
  metroPendingReleases?: number; // Staggered wave of alighting metro passengers releasing over 7.5s
  metroReleaseAccum?: number;
  builtAtTime?: number; // Timestamp (ms) when room was built for 2.2s construction pop-in animation
  leasedDay?: number; // Game day when room finished leasing (drives day-1 move-in crates & thriving tenure)
  thrivingDays?: number; // Days of healthy occupancy (drives thriving decor/signs)
  salePrice?: number; // Upfront sale price earned when a residential condo flat was sold
}

export interface LiftCar {
  id: string;
  shaftId: string;
  currentFloor: number; // continuous float for smooth rendering
  targetFloor: number | null;
  direction: -1 | 0 | 1;
  velocity?: number; // signed floors/sec for realistic acceleration & braking inertia
  doorTimer: number; // >0 means doors are open at floor
  boardingIds?: string[]; // FIFO seat reservations for people still walking to the open door
  passengerIds: string[];
  capacity: number;
  state: "idle" | "moving" | "doors_open";
  isFull: boolean;
}

/**
 * Strictly ONE lift car per 1x1 lift well (col, row).
 * Adjacent wells of the same type coordinate as a Lift Bank.
 */
export interface LiftShaft {
  reliability?: number;
  brokenDown?: boolean;
  inspectionInterval?: InspectionInterval;
  id: string;
  type: LiftType;
  col: number;
  row: number;
  doorFacing: CardinalDir;
  minFloor: number;
  maxFloor: number;
  car: LiftCar;
  policy: LiftPolicy;
  zoneMode?: LiftZoneMode;
  autoSchedule?: boolean;
  bankId?: string;
  upgradeLevel?: 1 | 2 | 3; // 1 = Base, 2 = Turbo Drive, 3 = Hyper Double-Deck
  utilizationPct?: number;
  speedFloorsPerSec: number;
  tripsToday: number;
  fullRejectionsToday: number;
  totalWaitSamples: number;
  totalWaitTimeSec: number;
  avgWaitSec: number;
}

export interface RouteStep {
  kind: "walk" | "lift" | "stairs";
  fromFloor: number;
  toFloor: number;
  col: number;
  row: number;
  shaftId?: string;
  stairCol?: number;
  stairRow?: number;
  isEscalator?: boolean;
}

export type CarryPropType = "none" | "briefcase" | "coffee" | "bag" | "suitcase" | "umbrella";
export type SocialBubbleKind = "chat" | "laugh" | "heart" | "music" | "coffee" | "zzz";

export interface SoundscapeContext {
  camDist: number;
  focusFloor: number;
  cutawayEnabled: boolean;
  weather: WeatherType;
  hour: number;
  mallFootfall: number;
  hasActiveStage: boolean;
  nearMetro: boolean;
  hasCafe: boolean;
  /** Commercial / office desks on or next to the focused floor. */
  hasOffice: boolean;
  /** Hotel rooms / lobby nearby. */
  hasHotel: boolean;
  /** 0..1 density of walking people near the camera focus. */
  walkDensity: number;
  /** 0..1 people currently indoors on the focused floor. */
  indoorCrowd: number;
}

export interface PersonAgent {
  id: string;
  role: PersonRole;
  floor: number; // continuous float while on stairs/lift
  col: number; // continuous float X grid coord
  row: number; // continuous float Z grid coord
  targetFloor: number;
  targetCol: number;
  targetRow: number;
  homeRoomId: string | null;
  destinationRoomId: string | null;
  profileId?: string | null;
  returnFlatId?: string;
  shiftEndsAt?: number;
  hasTakeaway?: boolean;
  pendingHotelRoomId?: string | null; // Assigned hotel room awaiting front-desk check-in
  carId: string | null; // if arrived by car
  state: PersonState;
  stress: number; // 0..100
  waitSeconds: number;
  staySeconds: number;
  shirtColor: string;
  pantsColor: string;
  skinColor: string;
  bodyScale?: number; // 0.72 kid, 0.88 teen, 1.0 adult, 0.94 senior
  carryProp?: CarryPropType; // Contextual hand/weather prop (briefcase, coffee, bag, suitcase, umbrella)
  pairId?: string | null; // Paired walking buddy ID (coworkers at lunch, shoppers arriving together)
  pairOffset?: number; // Side-by-side corridor offset when walking in a pair (-0.16 or +0.16)
  microPauseTimer?: number; // Brief organic hesitation/window-browse pause timer (seconds)
  socialBubble?: SocialBubbleKind | null; // Positive social micro-bubble
  socialBubbleTimer?: number;
  ridingCarId: string | null;
  waitingShaftId: string | null;
  queueIndex: number; // 0 = front of line, 1 = 2nd in line, -1 = not queuing
  queueTimestamp: number; // FIFO join order
  queueYaw?: number; // Facing angle along the snaking single-line queue toward the front
  rejectedByFullTimer: number; // >0 shows "FULL!" frustration reaction
  isVipInspector?: boolean;
  walkSpeed?: number; // Individual base walking speed multiplier (~0.76..1.32)
  laneOffset?: number; // Personal off-center corridor lane offset in tiles (-0.28..+0.28)
  lunchDoneDay?: number; // Day an office worker already took lunch break
  breakfastDoneDay?: number; // Day a hotel guest already went for morning breakfast
  afterWorkDoneDay?: number; // Day an office worker stopped for 17:30 happy hour / stage show
  crossSectorDoneDay?: number; // Day an agent did a cross-sector visit (hotel->conference, exec->hotel restaurant)
  hotelCheckoutPending?: boolean; // Hotel guest leaving tower after breakfast
  route: RouteStep[];
}

export interface CarAgent {
  id: string;
  color: string;
  style: "sedan" | "hatch" | "van" | "taxi";
  state: "arriving" | "parking" | "parked" | "leaving" | "curb_dropoff";
  x: number; // world X
  y: number; // world Y
  z: number; // world Z
  rotationY: number;
  parkedRoomId: string | null;
  parkedFloor: number;
  parkedCol: number;
  parkedRow: number;
  slotIndex: number; // 0 inside 1x1 carpark
  ownerPersonId: string | null;
  progress: number; // 0..1 interpolation along ramp/road
  curbTimer?: number; // Pause seconds at main entrance curb while releasing passengers
  curbDropped?: boolean; // Whether curb drop-off passengers were already released
  roadPath?: Array<{ floor: number; col: number; row: number }>;
  exitRoadPath?: Array<{ floor: number; col: number; row: number }>;
  blockedSeconds?: number;
}

export interface FloorTrafficStats {
  floor: number;
  waitingCount: number;
  maxQueueLength: number;
  peopleCount: number;
  avgWaitSec: number;
  congestion: number; // 0..1
}

export interface TelemetrySample {
  timeMinutes: number;
  avgWaitSec: number;
  throughput: number;
  waitingCount: number;
  powerPct: number;
}

export interface ManagementContract {
  id: string;
  titleEn: string;
  titleZh: string;
  descEn: string;
  descZh: string;
  reward: number;
  progress: number;
  target: number;
  completed: boolean;
}

export interface VisualEffectEvent {
  id: number;
  kind:
    | "build"
    | "demolish"
    | "cash"
    | "vip"
    | "full"
    | "fire"
    | "clean"
    | "metro"
    | "wedding"
    | "treasure";
  floor: number;
  col: number;
  row: number;
  label?: string;
}

export interface VipInspectionState {
  active: boolean;
  targetStar: number;
  inspectorId: string | null;
  maxWaitAllowed: number;
  observedWaitSec: number;
  status: "idle" | "inspecting" | "passed" | "failed";
}

export interface GameNotification {
  id: string;
  kind: "info" | "success" | "warning" | "star";
  messageEn: string;
  messageZh: string;
  timestamp: number;
}

export interface SelectedEntity {
  kind: "room" | "lift" | "person";
  id: string;
}

export interface FloorBlueprintItem {
  type: RoomType;
  col: number;
  row: number;
  width: number;
  depth: number;
  facing: CardinalDir;
  variant: number;
  rentTier?: RentTier;
}

export interface FloorClipboard {
  sourceFloor: number;
  items: FloorBlueprintItem[];
}

export interface SectorStars {
  hotel: number; // 0..5 (0 = no hotel sector built yet, 1..5 = active rating)
  office: number; // 0..5
  mall: number; // 0..5
  overall: number; // 1..5 combined tower star rating from balanced sectors
  hotelScore: number; // 0..100 detailed sector score
  officeScore: number; // 0..100
  mallScore: number; // 0..100
  hotelCount: number;
  officeCount: number;
  mallCount: number;
}

export interface GameMetrics {
  floorLitter?: Record<number, number>;
  sectorStars?: SectorStars;
  powerUtilityCost?: number;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  season: Season;
  vacantRoomCount: number;
  santaActive: boolean;
  population: number;
  workers: number;
  residents: number;
  shoppers: number;
  parkedCars: number;
  parkingCapacity: number;
  avgSatisfaction: number; // 0..100
  avgLiftWaitSec: number;
  maxQueueLength: number;
  fullRejectionsToday: number;
  angryLeaversToday: number;
  servedToday: number;
  dailyIncome: number;
  dailyExpenses: number;
  netCashflow: number;
  // Factorio-style efficiency & utility logistics metrics
  powerSupplyKw: number;
  powerDemandKw: number;
  powerSatisfaction: number; // 0..100%
  throughputPaxPerMin: number;
  avgSynergyBonus: number; // e.g. +8%
  efficiencyScore: number; // 0..100
  efficiencyGrade: EfficiencyGrade;
  disconnectedRooms: number;
  bottleneckLiftId: string | null;
  bottleneckFloor: number | null;
  // Classic SimTower progression, calendar, hotel cleanliness & emergency telemetry
  towerRating: boolean;
  isWeekend: boolean;
  dayOfWeek: number; // 0=Mon .. 6=Sun
  activeFireRoomId: string | null;
  activeFireFloor: number | null;
  dirtyHotelCount: number;
  infestedHotelCount: number;
  weather?: WeatherType;
  floorFootfall?: Record<number, number>;
  floorStats: Record<number, FloorTrafficStats>;
}

export interface SoundEvent {
  id: number;
  type:
    | "build"
    | "demolish"
    | "lift_ding"
    | "lift_full"
    | "cash"
    | "star_up"
    | "contract"
    | "vip"
    | "angry"
    | "click"
    | "error"
    | "fire_alarm"
    | "extinguish"
    | "clean"
    | "metro_arrive"
    | "wedding_bells"
    | "quarter_report"
    | "treasure"
    | "santa_bells"
    | "camera_shutter"
    | "shop_open"
    | "land_expand";
}

export interface SaveSlotMeta {
  slotId: string;
  name: string;
  savedAt: number;
  day: number;
  stars: number;
  funds: number;
  roomCount: number;
  liftCount: number;
}

export interface ManagementState {
  life: import("./life").LifeState;
  transit: import("./transit").TransitState;
  city: import("./city").CityState;
  challenges: import("./challenges").ChallengesState;
}

export interface SerializedTowerState extends Partial<ManagementState> {
  earnedAwards?: TowerAwardId[];
  researchPoints?: number;
  unlockedTechs?: TechId[];
  relicInventory?: OwnedRelic[];
  version: number;
  name?: string;
  savedAt?: number;
  funds: number;
  day: number;
  timeMinutes: number;
  stars: number;
  sandboxMode: boolean;
  rooms: RoomInstance[];
  lifts: LiftShaft[];
  contracts?: ManagementContract[];
  treasureFound?: boolean;
  plotBounds?: PlotBounds;
}

export interface GameStoreState extends ManagementState {
  applyManagementChange: (patch: Partial<GameStoreState>) => boolean;
  towerRatingScore: number;
  earnedAwards: TowerAwardId[];
  repairRoom: (roomId: string) => boolean;
  repairLift: (shaftId: string) => boolean;
  upgradeLift: (shaftId: string) => boolean;
  setLiftInspection: (shaftId: string, interval: InspectionInterval) => void;
  researchPoints: number;
  unlockedTechs: TechId[];
  relicInventory: OwnedRelic[];
  activeExpedition: ActiveExpedition | null;
  activeCampaign: ActiveCampaign | null;
  paBroadcast: PaBroadcast | null;
  paElapsedSec?: number;
  unlockTech: (techId: TechId) => boolean;
  upgradeRoom: (roomId: string) => boolean;
  launchExpedition: (siteId: ExpeditionSiteId) => boolean;
  claimExpedition: () => RelicId | null;
  assignExhibit: (roomId: string, relicId: RelicId | null) => boolean;
  launchCampaign: (campaignId: MarketingCampaignId) => boolean;
  dismissPaBroadcast: () => void;
  quarterlyReport: QuarterlyReport | null;
  treasureFound: boolean;
  plotBounds: PlotBounds;
  dismissQuarterlyReport: () => void;
  setRoomRentTier: (roomId: string, tier: RentTier) => void;
  expandPlot: (dir: CardinalDir) => boolean;
  loadExampleTower: (id: ExampleTowerId) => void;
  // Core world
  funds: number;
  day: number;
  timeMinutes: number; // 0..1440
  speed: 0 | 1 | 2 | 4;
  stars: number; // 1..5
  sandboxMode: boolean;

  // Entities
  rooms: RoomInstance[];
  lifts: LiftShaft[];
  people: PersonAgent[];
  cars: CarAgent[];

  // 2D Floor Slice & View
  activeFloor: number;
  cutawayEnabled: boolean;
  buildRotation: 0 | 1 | 2 | 3;

  // UI & Interaction
  activeTool: BuildTool;
  overlayMode: OverlayMode;
  cameraPreset: CameraPreset;
  cameraPresetNonce: number;
  selected: SelectedEntity | null;
  hoveredCell: { floor: number; col: number; row: number } | null;
  language: Language;
  muted: boolean;
  masterVolume: number;
  ambientEnabled: boolean;
  showDashboard: boolean;
  showHelp: boolean;
  showSaveModal: boolean;

  // Derived, Telemetry, Events & Feedback
  metrics: GameMetrics;
  telemetryHistory: TelemetrySample[];
  contracts: ManagementContract[];
  vipInspection: VipInspectionState;
  visualEffects: VisualEffectEvent[];
  canUndo: boolean;
  copiedFloor: FloorClipboard | null;
  notifications: GameNotification[];
  lastSoundEvent: SoundEvent | null;

  // Actions
  tick: (dtSeconds: number) => void;
  setTool: (tool: BuildTool) => void;
  setSpeed: (speed: 0 | 1 | 2 | 4) => void;
  setOverlayMode: (mode: OverlayMode) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  setActiveFloor: (floor: number) => void;
  stepActiveFloor: (delta: number) => void;
  toggleCutaway: () => void;
  setCutawayEnabled: (enabled: boolean) => void;
  toggleBuildRotation: () => void;
  setSelected: (sel: SelectedEntity | null) => void;
  setHoveredCell: (cell: { floor: number; col: number; row: number } | null) => void;
  setLanguage: (lang: Language) => void;
  toggleMute: () => void;
  setMasterVolume: (volume: number) => void;
  toggleAmbient: () => void;
  toggleSandbox: () => void;
  toggleDashboard: () => void;
  setShowHelp: (show: boolean) => void;
  setShowSaveModal: (show: boolean) => void;

  // Build & Management actions (2D floorplate: floor, col, row)
  canPlaceAt: (
    tool: BuildTool,
    floor: number,
    col: number,
    row: number,
  ) => { ok: boolean; reasonEn?: string; reasonZh?: string; cost?: number };
  placeAt: (floor: number, col: number, row: number) => boolean;
  demolishAt: (floor: number, col: number, row: number) => boolean;
  cloneFloorUp: () => boolean;
  copyFloor: (floor?: number) => boolean;
  pasteFloor: (targetFloor?: number) => boolean;
  clearCopiedFloor: () => void;
  undo: () => boolean;
  jumpToBottleneck: () => void;
  triggerVipInspection: () => boolean;
  triggerFireDrill: () => boolean;
  callFireHelicopter: () => boolean;
  setLiftPolicy: (shaftId: string, policy: LiftPolicy) => void;
  setLiftZoneMode: (shaftId: string, zoneMode: LiftZoneMode) => void;
  toggleLiftAutoSchedule: (shaftId: string) => void;
  applyLiftSettingsToBank: (shaftId: string) => void;
  extendLiftShaft: (shaftId: string, direction: "up" | "down") => boolean;

  // Persistence, Multi-Slot & Share Code
  loadDemoTower: () => void;
  startFreshTower: () => void;
  saveToLocalStorage: (slotId?: string, name?: string) => boolean;
  loadFromLocalStorage: (slotId?: string) => boolean;
  exportTowerJson: () => string;
  importTowerJson: (raw: string) => boolean;
  dismissNotification: (id: string) => void;

  /** Visiting another player's published gallery tower (temporary sandbox session). */
  visitSession: null | {
    towerId: string;
    title: string;
    authorName: string;
  };
  enterVisitTower: (payload: {
    towerId: string;
    title: string;
    authorName: string;
    data: SerializedTowerState;
  }) => boolean;
  exitVisitTower: () => boolean;
}

export type SoundEventKind = SoundEvent["type"];
export type VisualEffectKind = VisualEffectEvent["kind"];
export type TowerMetrics = GameMetrics;
