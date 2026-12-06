import {
  createInitialContracts,
  createInitialVipInspection,
} from "../constants";
import {
  assignLiftBanks,
  computeCarRoadPath,
  updateRoomConnectivity,
} from "../pathfinding";
import type { PresetTowerState } from "../presets";
import { makeLiftShaft, makeRoom } from "../presets";
import {
  computeMetrics,
  createNotification,
  getCarParkingSlotPos,
  makePerson,
  nextEntityId,
  RAMP_X,
  STREET_IN_Z,
  STREET_START_X,
} from "../simulation";
import type {
  CarAgent,
  LiftShaft,
  PersonAgent,
  PlotBounds,
  RoomInstance,
  RoomType,
} from "../types";

const TOKYO_STATION_PLOT_BOUNDS: PlotBounds = {
  minCol: 0,
  maxCol: 13,
  minRow: 0,
  maxRow: 9,
};

function makeStyledRoom(
  type: RoomType,
  floor: number,
  col: number,
  row: number,
  variant: 0 | 1 | 2 | 3,
  rotation: 0 | 1 | 2 | 3 = 0,
): RoomInstance {
  const room = makeRoom(type, floor, col, row, rotation);
  room.variant = variant;
  return room;
}

/**
 * Iconic 10-Floor Example Tower #2 — Tokyo Station Marunouchi Complex (by Gemini).
 * 14×10 wide transit-hub skyscraper spanning B2..9F:
 * - B2: Shinkansen/Marunouchi Metro (4×2), east-facing 2×1 Car Ramp, Roads, 1×1 Car Parks & Security
 * - B1: Roads from Car Park IN (0, 5) and OUT (0, 6), 1×1 Car Parks, Security & Restroom
 * - 0F (G): Grand Marunouchi Station Lobby, Character Street Mall, Ramen Alley Food Court & Courtyard Gardens
 * - 1F: Station Shopping Arcade, Hotel Check-In Counter, Restroom & Double-Height 3×2×2 IMAX Cinema
 * - 2F–4F: Tokyo Station Hotel (2×2 & 2×1 suites), Housekeeping, Fine-Dining Bistros, Gym & Sky Gardens
 * - 5F: Express Sky Lobby, Executive Conference Halls, Medical Center, Security Hub & Sky Café
 * - 6F–8F: Marunouchi Corporate Offices (outer Window Views!) & Scenic Residential Condos (variants 0..3)
 * - 9F: Iconic Rooftop Sky Cathedral (4×3), Skyline Restaurants, Observation Sky Terrace & Helipad (3×3)
 */
export function createTokyoStationTowerState(): PresetTowerState {
  const plotBounds: PlotBounds = { ...TOKYO_STATION_PLOT_BOUNDS };
  let rooms: RoomInstance[] = [];

  // Coordinated Lift Core along row 3 (all doors face South onto row 4 concourse):
  // - Service Lift: col 4 (B2..9F) for Housekeepers & Firefighters
  // - Standard Low Bank A: cols 5 & 6 (B2..5F) serving Metro, Parking, Mall, Cinema, Hotel & Sky Lobby
  // - Express Trunk Bank B: cols 7 & 8 (B2..9F) expressing B2/B1/G <-> 5F Sky Lobby <-> 9F Rooftop
  // - Standard Upper Bank C: cols 9 & 10 (5F..9F) serving Corporate Offices, Residences & Rooftop from 5F Sky Lobby
  const liftSvc = makeLiftShaft("service", 4, 3, -2, 9);
  liftSvc.autoSchedule = true;

  const liftLow1 = makeLiftShaft("standard", 5, 3, -2, 5);
  liftLow1.autoSchedule = true;
  const liftLow2 = makeLiftShaft("standard", 6, 3, -2, 5);
  liftLow2.autoSchedule = true;

  const liftExp1 = makeLiftShaft("express", 7, 3, -2, 9);
  liftExp1.autoSchedule = true;
  const liftExp2 = makeLiftShaft("express", 8, 3, -2, 9);
  liftExp2.autoSchedule = true;

  const liftHigh1 = makeLiftShaft("standard", 9, 3, 5, 9);
  liftHigh1.autoSchedule = true;
  liftHigh1.car.currentFloor = 5;
  const liftHigh2 = makeLiftShaft("standard", 10, 3, 5, 9);
  liftHigh2.autoSchedule = true;
  liftHigh2.car.currentFloor = 5;

  const lifts: LiftShaft[] = assignLiftBanks([
    liftSvc,
    liftLow1,
    liftLow2,
    liftExp1,
    liftExp2,
    liftHigh1,
    liftHigh2,
  ]);

  // East-West Concourse / Corridor Spine on row 4 for every floor B2..9F
  for (let f = -2; f <= 9; f++) {
    const spineType: RoomType = f === 0 || f === 5 ? "lobby" : "corridor";
    for (let c = 0; c <= 13; c++) {
      rooms.push(makeRoom(spineType, f, c, 4));
    }
  }

  // ==================== B2 (-2): Shinkansen/Marunouchi Metro Hub & Lower Parking ====================
  rooms.push(
    makeRoom("metro", -2, 0, 2), // col 0..3, row 2..3
    makeRoom("security", -2, 9, 2), // col 9..10, row 2..3
    makeRoom("security", -2, 11, 2), // col 11..12, row 2..3
    makeRoom("security", -2, 0, 5), // col 0..1, row 5..6 (opens north onto row 4)
    makeRoom("corridor", -2, 2, 5),
    makeRoom("corridor", -2, 2, 6),
    makeRoom("corridor", -2, 2, 7),
    makeRoom("security", -2, 0, 7), // col 0..1, row 7..8 (touches col 2 service corridor)
    makeRoom("car_ramp", -2, 8, 5, 0), // east climb: B2 (7,5) -> B1 (10,5); B1 (8..9,5) stays clear
    makeRoom("stairs", -2, 13, 5, 2), // col 13, row 5 facing North onto (13,4); leaves B1 (13,5) clear!
  );
  for (const rc of [3, 4, 5, 6, 7, 10, 11, 12]) {
    rooms.push(makeRoom("road", -2, rc, 5));
  }
  for (const rc of [7, 8, 9, 10]) {
    rooms.push(makeRoom("road", -2, rc, 6));
  }
  for (const rc of [3, 4, 5, 6, 11, 12]) {
    rooms.push(makeRoom("carpark", -2, rc, 6));
  }
  for (const rc of [7, 8, 9, 10]) {
    rooms.push(makeRoom("carpark", -2, rc, 7));
  }

  // ==================== B1 (-1): Car Park IN (0,5), OUT (0,6), bays & security ====================
  rooms.push(
    makeRoom("security", -1, 0, 2), // col 0..1, row 2..3
    makeRoom("security", -1, 2, 2), // col 2..3, row 2..3
    makeRoom("security", -1, 9, 2), // col 9..10, row 2..3
    makeRoom("toilet", -1, 11, 3), // col 11..12, row 3
    makeRoom("stairs", -1, 12, 5, 2), // col 12, row 5 facing North; leaves 0F (12,5) clear!
  );
  // Row 5 reaches the ramp high exit at (10,5). Row 6 bridges the empty cells above the ramp.
  for (const rc of [0, 1, 2, 3, 4, 5, 6, 7, 10, 11]) {
    rooms.push(makeRoom("road", -1, rc, 5));
  }
  rooms.push(makeRoom("road", -1, 0, 6));
  for (const rc of [7, 8, 9, 10]) {
    rooms.push(makeRoom("road", -1, rc, 6));
  }
  for (const rc of [1, 2, 3, 4, 5, 6, 11]) {
    rooms.push(makeRoom("carpark", -1, rc, 6));
  }
  for (const rc of [0, 7, 8, 9, 10]) {
    rooms.push(makeRoom("carpark", -1, rc, 7));
  }

  // ==================== 0F (G): Grand Marunouchi Station Hall, Character Street & Ramen Alley ====================
  // Grand South Entrance Foyer reaching row 9 (Main Entrance Door!)
  for (let r = 5; r <= 9; r++) {
    rooms.push(makeRoom("lobby", 0, 6, r));
    rooms.push(makeRoom("lobby", 0, 7, r));
  }
  rooms.push(makeRoom("lobby", 0, 5, 5), makeRoom("lobby", 0, 8, 5));

  // North Arcade: Character Street & Ramen Alley (all 4 foodcourt styles featured!)
  rooms.push(
    makeStyledRoom("mall", 0, 0, 2, 0), // Character Street West
    makeStyledRoom("foodcourt", 0, 2, 2, 1), // Ramen & Sushi Bar
    makeStyledRoom("foodcourt", 0, 9, 2, 2), // Artisan Bakery Café
    makeStyledRoom("mall", 0, 11, 2, 2), // Marunouchi Boutique
  );
  // South Plaza: Courtyard Gardens, Diner, Souvenir Shop & U-shaped Stairs
  rooms.push(
    makeStyledRoom("foodcourt", 0, 0, 5, 0), // Classic Burger Diner
    makeStyledRoom("mall", 0, 2, 5, 1), // Tokyo Gift Gallery
    makeRoom("garden", 0, 4, 5),
    makeRoom("garden", 0, 4, 6),
    makeRoom("garden", 0, 5, 6),
    makeRoom("garden", 0, 8, 6),
    makeRoom("garden", 0, 9, 5),
    makeRoom("garden", 0, 9, 6),
    makeStyledRoom("foodcourt", 0, 10, 5, 3), // Fiesta Taco Plaza
    // (12, 5) kept clear for B1 stair upper opening!
    makeRoom("stairs", 0, 13, 5, 2), // Leaves 1F (13, 5) clear!
  );

  // ==================== 1F: Station Shopping Arcade, Hotel Check-In & 3×2×2 Sky Cinema ====================
  rooms.push(
    makeStyledRoom("mall", 1, 0, 2, 3),
    makeStyledRoom("foodcourt", 1, 2, 2, 1), // Ramen & Sushi Bar
    makeRoom("hotel_counter", 1, 9, 3), // Tokyo Station Hotel Front Desk
    makeRoom("toilet", 1, 11, 3), // Restroom serving 0F..2F
    // South Side: 3×2×2 double-height Sky Cinema (leaves 2F col 0..2, row 5..6 clear!)
    makeStyledRoom("cinema", 1, 0, 5, 0),
    makeRoom("garden", 1, 3, 5),
    makeRoom("garden", 1, 4, 5),
    makeStyledRoom("mall", 1, 5, 5, 0),
    makeStyledRoom("foodcourt", 1, 7, 5, 2),
    makeStyledRoom("mall", 1, 9, 5, 1),
    makeRoom("stairs", 1, 12, 5, 2), // Leaves 2F (12, 5) clear!
    // (13, 5) kept clear for 0F stair upper opening!
  );

  // ==================== 2F: Tokyo Station Hotel — Suites, Housekeeping, Gym & Teppanyaki ====================
  rooms.push(
    makeStyledRoom("hotel", 2, 0, 2, 0), // West Window View
    makeStyledRoom("hotel", 2, 2, 2, 1),
    makeRoom("housekeeping", 2, 9, 3),
    makeRoom("garden", 2, 11, 3),
    makeStyledRoom("hotel_single", 2, 12, 3, 2), // East Window View
    // South Side: (0..2, 5..6) kept completely clear above 1F Cinema!
    makeStyledRoom("hotel_restaurant", 2, 3, 5, 1), // Teppanyaki & Sushi Lounge
    makeRoom("gym", 2, 6, 5),
    makeStyledRoom("hotel", 2, 8, 5, 2),
    makeStyledRoom("hotel", 2, 10, 5, 3),
    // (12, 5) kept clear for 1F stair upper opening!
    makeRoom("garden", 2, 13, 5),
  );

  // ==================== 3F: Tokyo Station Hotel — Heritage Twin & Single Suites ====================
  rooms.push(
    makeStyledRoom("hotel", 3, 0, 2, 1), // West Window View
    makeStyledRoom("hotel", 3, 2, 2, 2),
    makeRoom("toilet", 3, 9, 3), // Restroom serving 2F..4F
    makeRoom("garden", 3, 11, 3),
    makeStyledRoom("hotel", 3, 12, 2, 3), // East Window View
    // South Side
    makeStyledRoom("hotel", 3, 0, 5, 0), // West Window View
    makeStyledRoom("hotel_single", 3, 2, 5, 1),
    makeStyledRoom("hotel_single", 3, 4, 5, 2),
    makeStyledRoom("hotel", 3, 6, 5, 3),
    makeStyledRoom("hotel", 3, 8, 5, 0),
    makeStyledRoom("hotel_single", 3, 10, 5, 3),
    makeStyledRoom("hotel", 3, 12, 5, 1), // East Window View
  );

  // ==================== 4F: Tokyo Station Hotel — Executive Wing & French Bistro ====================
  rooms.push(
    makeStyledRoom("hotel", 4, 0, 2, 2), // West Window View
    makeStyledRoom("hotel", 4, 2, 2, 3),
    makeRoom("housekeeping", 4, 9, 3),
    makeRoom("garden", 4, 11, 3),
    makeStyledRoom("hotel", 4, 12, 2, 0), // East Window View
    // South Side
    makeStyledRoom("hotel", 4, 0, 5, 3), // West Window View
    makeStyledRoom("hotel_restaurant", 4, 2, 5, 0), // French Candlelight Bistro
    makeStyledRoom("hotel_single", 4, 5, 5, 0),
    makeStyledRoom("hotel", 4, 7, 5, 1),
    makeStyledRoom("hotel_single", 4, 9, 5, 1),
    makeRoom("garden", 4, 11, 5),
    makeStyledRoom("hotel", 4, 12, 5, 2), // East Window View
  );

  // ==================== 5F: Express Sky Lobby, Conference Halls, Medical & Security ====================
  rooms.push(
    makeRoom("security", 5, 0, 2), // Calms 4F..6F
    makeRoom("medical", 5, 2, 2), // Medical Care for 3F..7F
    // Lifts occupy cols 4..10 at row 3
    makeRoom("toilet", 5, 11, 3),
    makeRoom("garden", 5, 13, 3),
    // South Side
    makeStyledRoom("conference", 5, 0, 5, 0),
    makeRoom("garden", 5, 3, 5),
    makeRoom("garden", 5, 4, 5),
    makeRoom("garden", 5, 5, 5),
    makeStyledRoom("conference", 5, 6, 5, 1),
    makeStyledRoom("foodcourt", 5, 9, 5, 2), // Sky Lobby Café (grants Amenity Boost to 6F-7F offices!)
    makeRoom("garden", 5, 11, 5),
    makeStyledRoom("mall", 5, 12, 5, 3),
  );

  // ==================== 6F: Marunouchi Corporate Offices (Outer Perimeter Views) ====================
  rooms.push(
    makeStyledRoom("commercial", 6, 0, 2, 0), // West Window View
    makeRoom("garden", 6, 3, 3),
    // Service lift at (4,3)
    makeRoom("toilet", 6, 5, 3), // Restroom serving 5F..7F
    // Express & Upper lifts at (7..10, 3)
    makeStyledRoom("commercial", 6, 11, 2, 1), // East Window View
    // South Side
    makeStyledRoom("commercial", 6, 0, 5, 2), // West Window View
    makeStyledRoom("commercial", 6, 4, 5, 3),
    makeStyledRoom("commercial", 6, 7, 5, 0),
    makeStyledRoom("commercial", 6, 11, 5, 1), // East Window View
  );

  // ==================== 7F: Marunouchi Corporate Offices & Scenic Condos ====================
  rooms.push(
    makeStyledRoom("commercial", 7, 0, 2, 2), // West Window View
    makeRoom("garden", 7, 3, 3),
    // Service lift at (4,3)
    makeRoom("security", 7, 5, 2), // Calms 6F..8F
    // Express & Upper lifts at (7..10, 3)
    makeStyledRoom("commercial", 7, 11, 2, 3), // East Window View
    // South Side
    makeStyledRoom("residential", 7, 0, 5, 0), // Scandinavian Minimalist Loft (West Window View)
    makeStyledRoom("commercial", 7, 4, 5, 1),
    makeStyledRoom("commercial", 7, 7, 5, 2),
    makeStyledRoom("residential", 7, 11, 5, 2), // Japanese Tatami Suite (East Window View)
  );

  // ==================== 8F: Marunouchi Skyline Residences (All 4 Interior Styles) ====================
  rooms.push(
    makeStyledRoom("residential", 8, 0, 2, 1), // Mid-Century Modern Flat (West Window View)
    makeRoom("garden", 8, 3, 3),
    // Service lift at (4,3)
    makeRoom("toilet", 8, 5, 3), // Restroom serving 7F..9F
    // Express & Upper lifts at (7..10, 3)
    makeStyledRoom("residential", 8, 11, 2, 3), // Penthouse Marble Luxury (East Window View)
    // South Side
    makeStyledRoom("residential", 8, 0, 5, 2), // Japanese Tatami Suite (West Window View)
    makeStyledRoom("residential", 8, 4, 5, 0), // Scandinavian Minimalist Loft
    makeStyledRoom("residential", 8, 7, 5, 1), // Mid-Century Modern Flat
    makeStyledRoom("residential", 8, 11, 5, 3), // Penthouse Marble Luxury (East Window View)
  );

  // ==================== 9F: Rooftop Sky Cathedral, Skyline Dining, Sky Terrace & Helipad ====================
  rooms.push(
    makeStyledRoom("cathedral", 9, 0, 1, 0), // col 0..3, row 1..3 (Unlocks 👑 TOWER rating!)
    // Service lift at (4,3)
    makeRoom("garden", 9, 5, 3),
    makeRoom("garden", 9, 6, 3),
    // Express & Upper lifts at (7..10, 3)
    makeRoom("helipad", 9, 11, 1), // col 11..13, row 1..3
    // South Observation Terrace & Fine Dining
    makeRoom("garden", 9, 0, 5),
    makeRoom("garden", 9, 1, 5),
    makeRoom("garden", 9, 2, 5),
    makeRoom("garden", 9, 3, 5),
    makeStyledRoom("hotel_restaurant", 9, 4, 5, 3), // Skyline Prime Steakhouse
    makeStyledRoom("hotel_restaurant", 9, 7, 5, 1), // Teppanyaki & Sushi Lounge
    makeRoom("garden", 9, 10, 5),
    makeRoom("garden", 9, 11, 5),
    makeRoom("garden", 9, 12, 5),
    makeRoom("garden", 9, 13, 5),
  );

  for (const ramp of rooms) {
    if (ramp.type === "car_ramp" && ramp.width >= ramp.depth && ramp.facing !== "w") ramp.facing = "e";
  }
  rooms = updateRoomConnectivity(rooms, lifts, plotBounds);

  // Populate lively Tokyo Station Marunouchi commuters (~28), 2 security guards, 2 cleaners & 3 cars!
  const people: PersonAgent[] = [];
  const cars: CarAgent[] = [];

  const mainLobby =
    rooms
      .filter((r) => r.floor === 0 && r.type === "lobby" && r.connected)
      .sort((a, b) => b.row - a.row || Math.abs(a.col - 6) - Math.abs(b.col - 6))[0] ??
    rooms.find((r) => r.floor === 0 && r.type === "lobby")!;

  const officeDests = rooms.filter((r) => r.connected && r.type === "commercial");
  const shopDests = rooms.filter(
    (r) =>
      r.connected &&
      (r.type === "mall" ||
        r.type === "foodcourt" ||
        r.type === "cinema" ||
        r.type === "hotel_restaurant" ||
        r.type === "conference"),
  );
  const condoDests = rooms.filter((r) => r.connected && r.type === "residential");
  const hotelDests = rooms.filter(
    (r) => r.connected && (r.type === "hotel" || r.type === "hotel_single"),
  );

  const spawnDestinations: Array<{ role: PersonAgent["role"]; room: RoomInstance }> = [];
  for (let i = 0; i < 11 && officeDests.length > 0; i++) {
    spawnDestinations.push({ role: "worker", room: officeDests[i % officeDests.length] });
  }
  for (let i = 0; i < 9 && shopDests.length > 0; i++) {
    spawnDestinations.push({ role: "shopper", room: shopDests[i % shopDests.length] });
  }
  for (let i = 0; i < 5 && condoDests.length > 0; i++) {
    spawnDestinations.push({ role: "resident", room: condoDests[i % condoDests.length] });
  }
  for (let i = 0; i < 3 && hotelDests.length > 0; i++) {
    spawnDestinations.push({ role: "shopper", room: hotelDests[i % hotelDests.length] });
  }

  for (const item of spawnDestinations) {
    const p = makePerson(item.role, mainLobby, item.room, rooms, lifts);
    if (p) people.push(p);
  }

  // 2 Security Guards & 2 Cleaning Staff patrolling Tokyo Station
  const patrolTargets = [...shopDests, ...officeDests, ...hotelDests];
  for (let i = 0; i < 2; i++) {
    const target = patrolTargets[i % Math.max(1, patrolTargets.length)] ?? mainLobby;
    const guard = makePerson("security_guard", mainLobby, target, rooms, lifts);
    if (guard) people.push(guard);
  }
  for (let i = 0; i < 2; i++) {
    const target = patrolTargets[(i + 3) % Math.max(1, patrolTargets.length)] ?? mainLobby;
    const cleaner = makePerson("cleaner", mainLobby, target, rooms, lifts);
    if (cleaner) people.push(cleaner);
  }

  // 3 Cars arriving/parking along the connected B1/B2 underground garage road network
  const carparks = rooms.filter((r) => r.type === "carpark" && r.connected);
  const carPalette = ["#ef4444", "#3b82f6", "#f59e0b"];
  const carStyles: CarAgent["style"][] = ["taxi", "sedan", "hatch"];
  for (let i = 0; i < Math.min(3, carparks.length); i++) {
    const bay = carparks[i];
    const pos = getCarParkingSlotPos(bay, 0);
    const progress = 0.04 + i * 0.2;
    cars.push({
      id: nextEntityId("car"),
      color: carPalette[i % carPalette.length],
      style: carStyles[i % carStyles.length],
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
      roadPath: computeCarRoadPath(bay, rooms, plotBounds) ?? undefined,
    });
  }

  const startTimeMinutes = 9 * 60;
  const metrics = computeMetrics(
    rooms,
    lifts,
    people,
    cars,
    undefined,
    startTimeMinutes,
    1,
    5,
  );

  return {
    funds: 195000,
    day: 1,
    timeMinutes: startTimeMinutes,
    stars: 5,
    sandboxMode: false,
    plotBounds,
    rooms,
    lifts,
    people,
    cars,
    metrics,
    telemetryHistory: [
      {
        timeMinutes: startTimeMinutes,
        avgWaitSec: metrics.avgLiftWaitSec,
        throughput: metrics.throughputPaxPerMin,
        waitingCount: 0,
        powerPct: metrics.powerSatisfaction,
      },
    ],
    contracts: createInitialContracts(),
    vipInspection: createInitialVipInspection(),
    visualEffects: [],
    notifications: [
      createNotification(
        "star",
        "Welcome to Tokyo Station Marunouchi (14×10 · 10F)! Shinkansen B2 Metro, Ramen Alley, Tokyo Station Hotel, 5F Express Sky Lobby & Rooftop Cathedral are live!",
        "歡迎蒞臨東京車站丸之內複合體（14×10 · 10 層）！B2 地下捷運樞紐、拉麵一番街、車站飯店、5F 高速空中大廳與頂樓雲端大教堂已全面營運！",
      ),
    ],
  };
}
