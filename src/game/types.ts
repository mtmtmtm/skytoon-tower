export type Language = "en" | "zh";

export type RoomType =
  | "lobby"
  | "carpark"
  | "mall"
  | "foodcourt"
  | "commercial"
  | "residential"
  | "stairs";

export type LiftType = "standard" | "express";

export type LiftPolicy = "balanced" | "up_peak" | "down_peak" | "express_mall";

export type BuildTool =
  | "select"
  | "demolish"
  | RoomType
  | "lift_standard"
  | "lift_express";

export type OverlayMode = "none" | "traffic" | "satisfaction" | "zones";

export type CameraPreset = "iso_right" | "iso_left" | "front" | "birds_eye";

export type RushPhase =
  | "late_night"
  | "morning_rush"
  | "midday"
  | "lunch_rush"
  | "afternoon"
  | "evening_rush"
  | "nightlife";

export type PersonRole = "worker" | "resident" | "shopper" | "vip";

export type PersonState =
  | "walking"
  | "waiting_lift"
  | "riding_lift"
  | "using_stairs"
  | "inside_room"
  | "leaving";

export interface RoomDef {
  type: RoomType;
  width: number; // in grid columns
  cost: number;
  dailyUpkeep: number;
  baseRentOrFee: number;
  capacity: number;
  minFloor: number;
  maxFloor: number;
  minStars: number;
  color: string;
  accentColor: string;
  labelEn: string;
  labelZh: string;
  descEn: string;
  descZh: string;
}

export interface RoomInstance {
  id: string;
  type: RoomType;
  floor: number;
  col: number; // leftmost column
  width: number;
  occupants: number;
  capacity: number;
  satisfaction: number; // 0..100
  dailyRevenue: number;
  variant: number; // 0..3 visual variety seed
}

export interface LiftCar {
  id: string;
  shaftId: string;
  currentFloor: number; // continuous float for smooth rendering
  targetFloor: number | null;
  direction: -1 | 0 | 1;
  doorTimer: number; // >0 means doors are open at floor
  passengerIds: string[];
  capacity: number;
  state: "idle" | "moving" | "doors_open";
}

export interface LiftShaft {
  id: string;
  type: LiftType;
  col: number;
  minFloor: number;
  maxFloor: number;
  cars: LiftCar[];
  policy: LiftPolicy;
  speedFloorsPerSec: number;
  tripsToday: number;
  totalWaitSamples: number;
  totalWaitTimeSec: number;
  avgWaitSec: number;
}

export interface RouteStep {
  kind: "walk" | "lift" | "stairs";
  fromFloor: number;
  toFloor: number;
  col: number;
  shaftId?: string;
}

export interface PersonAgent {
  id: string;
  role: PersonRole;
  floor: number; // continuous float while on stairs/lift
  col: number; // continuous float
  targetFloor: number;
  targetCol: number;
  homeRoomId: string | null;
  destinationRoomId: string | null;
  carId: string | null; // if arrived by car
  state: PersonState;
  stress: number; // 0..100
  waitSeconds: number;
  staySeconds: number; // time remaining inside room
  shirtColor: string;
  pantsColor: string;
  skinColor: string;
  ridingCarId: string | null;
  waitingShaftId: string | null;
  route: RouteStep[];
}

export interface CarAgent {
  id: string;
  color: string;
  style: "sedan" | "hatch" | "van" | "taxi";
  state: "arriving" | "parking" | "parked" | "leaving";
  x: number; // world X
  y: number; // world Y
  z: number; // world Z
  rotationY: number;
  parkedRoomId: string | null;
  parkedFloor: number;
  parkedCol: number;
  slotIndex: number; // 0..3 inside carpark
  ownerPersonId: string | null;
  progress: number; // 0..1 interpolation along ramp/road
}

export interface FloorTrafficStats {
  floor: number;
  waitingCount: number;
  peopleCount: number;
  avgWaitSec: number;
  congestion: number; // 0..1
}

export interface GameNotification {
  id: string;
  kind: "info" | "success" | "warning" | "star";
  messageEn: string;
  messageZh: string;
  timestamp: number;
}

export interface SelectedEntity {
  kind: "room" | "lift";
  id: string;
}

export interface GameMetrics {
  population: number;
  workers: number;
  residents: number;
  shoppers: number;
  parkedCars: number;
  parkingCapacity: number;
  avgSatisfaction: number; // 0..100
  avgLiftWaitSec: number;
  angryLeaversToday: number;
  servedToday: number;
  dailyIncome: number;
  dailyExpenses: number;
  netCashflow: number;
  floorStats: Record<number, FloorTrafficStats>;
}

export interface SoundEvent {
  id: number;
  type: "build" | "demolish" | "lift_ding" | "cash" | "star_up" | "angry" | "click" | "error";
}

export interface SerializedTowerState {
  version: number;
  funds: number;
  day: number;
  timeMinutes: number;
  stars: number;
  sandboxMode: boolean;
  rooms: RoomInstance[];
  lifts: LiftShaft[];
}

export interface GameStoreState {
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

  // UI & Interaction
  activeTool: BuildTool;
  overlayMode: OverlayMode;
  cameraPreset: CameraPreset;
  cameraPresetNonce: number;
  selected: SelectedEntity | null;
  hoveredCell: { floor: number; col: number } | null;
  language: Language;
  muted: boolean;
  showDashboard: boolean;
  showHelp: boolean;

  // Derived & Feedback
  metrics: GameMetrics;
  notifications: GameNotification[];
  lastSoundEvent: SoundEvent | null;

  // Actions
  tick: (dtSeconds: number) => void;
  setTool: (tool: BuildTool) => void;
  setSpeed: (speed: 0 | 1 | 2 | 4) => void;
  setOverlayMode: (mode: OverlayMode) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  setSelected: (sel: SelectedEntity | null) => void;
  setHoveredCell: (cell: { floor: number; col: number } | null) => void;
  setLanguage: (lang: Language) => void;
  toggleMute: () => void;
  toggleSandbox: () => void;
  toggleDashboard: () => void;
  setShowHelp: (show: boolean) => void;

  // Build & Management actions
  canPlaceAt: (tool: BuildTool, floor: number, col: number) => { ok: boolean; reasonEn?: string; reasonZh?: string; cost?: number };
  placeAt: (floor: number, col: number) => boolean;
  demolishAt: (floor: number, col: number) => boolean;
  setLiftPolicy: (shaftId: string, policy: LiftPolicy) => void;
  addLiftCar: (shaftId: string) => boolean;
  extendLiftShaft: (shaftId: string, direction: "up" | "down") => boolean;

  // Persistence & Presets
  loadDemoTower: () => void;
  startFreshTower: () => void;
  saveToLocalStorage: () => boolean;
  loadFromLocalStorage: () => boolean;
  dismissNotification: (id: string) => void;
}
