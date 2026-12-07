import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONDO_BUYBACK_MULTIPLIER,
  CONDO_SALE_PRICE,
  FIRE_HELICOPTER_COST,
  formatDayOfWeek,
  getDayOfWeek,
  isWeekendDay,
  LIFT_DEFS,
  MIN_FLOOR,
  ROOM_DEFS,
} from "../constants";
import { computeRoute, computeSpatialSynergies } from "../pathfinding";
import { makeLiftShaft, makeRoom } from "../presets";
import { getMainEntranceLobby } from "../simulation";
import {
  parseAndMigrateTowerJson,
  serializeTowerToJson,
} from "../storage";
import type { SerializedTowerState } from "../types";
import { useGameStore } from "../../store/useGameStore";

describe("Classic SimTower Features QA Suite", () => {
  beforeEach(() => {
    useGameStore.getState().startFreshTower();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("1. tracks the 7-day Weekday/Weekend calendar and exposes isWeekend/dayOfWeek in metrics", () => {
    // Pure calendar helpers: Day 1..5 Mon..Fri (weekday), Day 6..7 Sat..Sun (weekend)
    expect(getDayOfWeek(1)).toBe(0);
    expect(getDayOfWeek(5)).toBe(4);
    expect(getDayOfWeek(6)).toBe(5);
    expect(getDayOfWeek(7)).toBe(6);
    expect(getDayOfWeek(8)).toBe(0);

    for (let d = 1; d <= 5; d++) {
      expect(isWeekendDay(d)).toBe(false);
    }
    expect(isWeekendDay(6)).toBe(true);
    expect(isWeekendDay(7)).toBe(true);
    expect(isWeekendDay(8)).toBe(false);
    expect(isWeekendDay(13)).toBe(true);
    expect(isWeekendDay(14)).toBe(true);

    expect(formatDayOfWeek(1, "en")).toBe("Mon");
    expect(formatDayOfWeek(5, "en")).toBe("Fri");
    expect(formatDayOfWeek(6, "en")).toBe("Sat");
    expect(formatDayOfWeek(7, "en")).toBe("Sun");
    expect(formatDayOfWeek(1, "zh")).toBe("週一");
    expect(formatDayOfWeek(6, "zh")).toBe("週六");
    expect(formatDayOfWeek(7, "zh")).toBe("週日");

    // Store metrics reflect weekday (Day 3 = Wed) vs weekend (Day 6 = Sat, Day 7 = Sun)
    useGameStore.setState({ day: 3, timeMinutes: 10 * 60, speed: 1 });
    useGameStore.getState().tick(0.1);
    expect(useGameStore.getState().metrics.dayOfWeek).toBe(2);
    expect(useGameStore.getState().metrics.isWeekend).toBe(false);

    useGameStore.setState({ day: 6, timeMinutes: 10 * 60, speed: 1 });
    useGameStore.getState().tick(0.1);
    expect(useGameStore.getState().metrics.dayOfWeek).toBe(5);
    expect(useGameStore.getState().metrics.isWeekend).toBe(true);

    useGameStore.setState({ day: 7, timeMinutes: 10 * 60, speed: 1 });
    useGameStore.getState().tick(0.1);
    expect(useGameStore.getState().metrics.dayOfWeek).toBe(6);
    expect(useGameStore.getState().metrics.isWeekend).toBe(true);
  });

  it("2. enforces Star-gating and floor restrictions for Housekeeping, Service Lift, Medical, Metro (B2), and Cathedral (6F+) with Sandbox bypass", () => {
    expect(ROOM_DEFS.housekeeping.minStars).toBe(2);
    expect(LIFT_DEFS.service.minStars).toBe(2);
    expect(ROOM_DEFS.medical.minStars).toBe(3);
    expect(ROOM_DEFS.metro.minStars).toBe(4);
    expect(ROOM_DEFS.metro.minFloor).toBe(MIN_FLOOR);
    expect(ROOM_DEFS.metro.maxFloor).toBe(MIN_FLOOR);
    expect(ROOM_DEFS.cathedral.minStars).toBe(5);
    expect(ROOM_DEFS.cathedral.minFloor).toBe(6);

    useGameStore.setState({ funds: 500000, stars: 1, sandboxMode: false });

    // 1★: all new SimTower rooms & service lift are locked
    expect(useGameStore.getState().canPlaceAt("housekeeping", 2, 0, 0).ok).toBe(false);
    // (8, 1) stays clear of the starter mall (1F cols 6–7) and lobby spine
    expect(useGameStore.getState().canPlaceAt("lift_service", 0, 8, 1).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("medical", 2, 0, 0).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("metro", -2, 0, 0).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("cathedral", 6, 0, 0).ok).toBe(false);

    // 2★: Housekeeping & Service Lift unlock; Medical, Metro & Cathedral remain locked
    useGameStore.setState({ stars: 2 });
    expect(useGameStore.getState().canPlaceAt("housekeeping", 2, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("lift_service", 0, 8, 1).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("medical", 2, 0, 0).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("metro", -2, 0, 0).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("cathedral", 6, 0, 0).ok).toBe(false);

    // 3★: Medical unlocks; Metro & Cathedral remain locked
    useGameStore.setState({ stars: 3 });
    expect(useGameStore.getState().canPlaceAt("medical", 2, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("metro", -2, 0, 0).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("cathedral", 6, 0, 0).ok).toBe(false);

    // 4★: Metro unlocks strictly on B2 (-2), rejected on B1 (-1) and G (0)
    useGameStore.setState({ stars: 4 });
    expect(useGameStore.getState().canPlaceAt("metro", -2, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("metro", -1, 0, 0).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("metro", 0, 5, 0).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("cathedral", 6, 0, 0).ok).toBe(false);

    // 5★: Cathedral unlocks strictly on 6F+, rejected below 6F (e.g. 5F and 2F)
    useGameStore.setState({ stars: 5 });
    expect(useGameStore.getState().canPlaceAt("cathedral", 6, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("cathedral", 5, 0, 0).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("cathedral", 2, 0, 0).ok).toBe(false);

    // Sandbox bypasses Star & Funds gates (while preserving physical floor constraints)
    useGameStore.setState({ stars: 1, sandboxMode: true, funds: 0 });
    expect(useGameStore.getState().canPlaceAt("housekeeping", 2, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("lift_service", 0, 8, 1).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("medical", 2, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("metro", -2, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("metro", -1, 0, 0).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("cathedral", 6, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("cathedral", 5, 0, 0).ok).toBe(false);
  });

  it("3. restricts Service Lift routing strictly to staff (regular commuters never take service lifts)", () => {
    const groundLobby = makeRoom("lobby", 0, 4, 4);
    const floor2Corridor = makeRoom("corridor", 2, 4, 4);
    const serviceLift = makeLiftShaft("service", 4, 3, 0, 2);
    const rooms = [groundLobby, floor2Corridor];

    // Regular commuters (staffOnly = false / omitted) CANNOT use a service lift
    expect(
      computeRoute(0, 4, 4, 2, 4, 4, rooms, [serviceLift], undefined, false),
    ).toBeNull();
    expect(
      computeRoute(0, 4, 4, 2, 4, 4, rooms, [serviceLift]),
    ).toBeNull();

    // Staff (Housekeepers / Firefighters, staffOnly = true) CAN ride the service lift
    const staffRoute = computeRoute(
      0,
      4,
      4,
      2,
      4,
      4,
      rooms,
      [serviceLift],
      undefined,
      true,
    );
    expect(staffRoute).not.toBeNull();
    expect(
      staffRoute!.some(
        (step) =>
          step.kind === "lift" &&
          step.shaftId === serviceLift.id &&
          step.fromFloor === 0 &&
          step.toFloor === 2,
      ),
    ).toBe(true);

    // When both a standard lift and a service lift are present, commuters only use the standard lift
    const groundLobby2 = makeRoom("lobby", 0, 5, 4);
    const floor2Corridor2 = makeRoom("corridor", 2, 5, 4);
    const standardLift = makeLiftShaft("standard", 5, 3, 0, 2);
    const mixedRoute = computeRoute(
      0,
      4,
      4,
      2,
      4,
      4,
      [groundLobby, groundLobby2, floor2Corridor, floor2Corridor2],
      [serviceLift, standardLift],
      undefined,
      false,
    );
    expect(mixedRoute).not.toBeNull();
    expect(
      mixedRoute!.some(
        (step) => step.kind === "lift" && step.shaftId === serviceLift.id,
      ),
    ).toBe(false);
    expect(
      mixedRoute!.some(
        (step) => step.kind === "lift" && step.shaftId === standardLift.id,
      ),
    ).toBe(true);
  });

  it("4. applies Medical Center +8% medical_care synergy to connected tenant rooms within 2 floors", () => {
    useGameStore.setState({ funds: 250000, stars: 3, sandboxMode: false });

    const officeBefore = useGameStore
      .getState()
      .rooms.find((r) => r.floor === 1 && r.type === "commercial")!;
    expect(officeBefore).toBeDefined();
    expect(officeBefore.connected).toBe(true);
    expect(officeBefore.synergyTags ?? []).not.toContain("medical_care");

    // Place a connected Medical Center on Ground (0F) at (7, 2) touching the 0F lobby spine on row 4
    useGameStore.getState().setTool("medical");
    expect(useGameStore.getState().placeAt(0, 7, 2)).toBe(true);

    const officeAfter = useGameStore
      .getState()
      .rooms.find((r) => r.id === officeBefore.id)!;
    expect(officeAfter.synergyTags ?? []).toContain("medical_care");
    expect(officeAfter.synergyBonus ?? 0).toBe(
      (officeBefore.synergyBonus ?? 0) + 8,
    );

    // Verify 2-floor range boundary: room 3 floors away (4F vs 0F medical) does NOT receive medical_care
    const med0 = { ...makeRoom("medical", 0, 7, 2), connected: true };
    const office2F = { ...makeRoom("commercial", 2, 0, 2), connected: true };
    const office4F = { ...makeRoom("commercial", 4, 0, 2), connected: true };
    const evaluated = computeSpatialSynergies([med0, office2F, office4F]);
    const eval2F = evaluated.find((r) => r.id === office2F.id)!;
    const eval4F = evaluated.find((r) => r.id === office4F.id)!;
    expect(eval2F.synergyTags ?? []).toContain("medical_care");
    expect(eval4F.synergyTags ?? []).not.toContain("medical_care");
  });

  it("5. escalates uncleaned dirty Hotel rooms to infested after 60s and dispatches Housekeepers to clean them", () => {
    useGameStore.setState({ funds: 300000, stars: 2, sandboxMode: false, speed: 1 });

    // Extend starter lift to 2F and build 2F corridor spine
    const starterLift = useGameStore.getState().lifts[0];
    expect(useGameStore.getState().extendLiftShaft(starterLift.id, "up")).toBe(true);
    useGameStore.getState().setTool("corridor");
    for (let c = 0; c < 10; c++) {
      useGameStore.getState().placeAt(2, c, 4);
    }

    // Place connected Hotel suite on 2F at (0, 2)
    useGameStore.getState().setTool("hotel");
    expect(useGameStore.getState().placeAt(2, 0, 2)).toBe(true);

    const hotel = useGameStore
      .getState()
      .rooms.find((r) => r.floor === 2 && r.type === "hotel")!;
    expect(hotel).toBeDefined();
    expect(hotel.connected).toBe(true);

    // Part A: Dirty hotel with NO housekeeping escalates to "infested" after 60s
    useGameStore.setState((s) => ({
      timeMinutes: 10 * 60,
      people: [],
      rooms: s.rooms.map((r) =>
        r.id === hotel.id ? { ...r, cleanliness: "dirty", dirtySeconds: 0 } : r,
      ),
    }));

    useGameStore.getState().tick(0.5);
    expect(useGameStore.getState().metrics.dirtyHotelCount).toBe(1);
    expect(useGameStore.getState().metrics.infestedHotelCount).toBe(0);

    // Advance 65 seconds of simulation time (> 60s infestation threshold)
    for (let i = 0; i < 130; i++) {
      useGameStore.getState().tick(0.5);
    }

    const infestedHotel = useGameStore
      .getState()
      .rooms.find((r) => r.id === hotel.id)!;
    expect(infestedHotel.cleanliness).toBe("infested");
    expect(useGameStore.getState().metrics.infestedHotelCount).toBe(1);

    // Part B: Place connected Housekeeping on 2F at (6, 3) touching row 4 corridor
    useGameStore.getState().setTool("housekeeping");
    expect(useGameStore.getState().placeAt(2, 6, 3)).toBe(true);
    const hk = useGameStore
      .getState()
      .rooms.find((r) => r.type === "housekeeping")!;
    expect(hk.connected).toBe(true);

    // Reset hotel to dirty and let Housekeeping dispatch a Housekeeper to clean it
    useGameStore.setState((s) => ({
      timeMinutes: 10 * 60,
      people: [],
      rooms: s.rooms.map((r) =>
        r.id === hotel.id ? { ...r, cleanliness: "dirty", dirtySeconds: 2 } : r,
      ),
    }));

    let sawHousekeeper = false;
    for (let i = 0; i < 240; i++) {
      useGameStore.getState().tick(0.25);
      const state = useGameStore.getState();
      if (state.people.some((p) => p.role === "housekeeper")) {
        sawHousekeeper = true;
      }
      const updated = state.rooms.find((r) => r.id === hotel.id)!;
      if (updated.cleanliness === "clean") break;
    }

    const cleanedHotel = useGameStore
      .getState()
      .rooms.find((r) => r.id === hotel.id)!;
    expect(sawHousekeeper).toBe(true);
    expect(cleanedHotel.cleanliness).toBe("clean");
    expect(useGameStore.getState().metrics.dirtyHotelCount).toBe(0);
    expect(useGameStore.getState().metrics.infestedHotelCount).toBe(0);
  });

  it("6. supports Fire Drill ignition and Fire Helicopter extinguishment (paid normally, free in Sandbox)", () => {
    useGameStore.setState({ funds: 100000, stars: 2, sandboxMode: false });

    expect(useGameStore.getState().metrics.activeFireRoomId).toBeNull();
    expect(useGameStore.getState().metrics.activeFireFloor).toBeNull();

    // Trigger fire drill -> ignites a connected tenant room
    expect(useGameStore.getState().triggerFireDrill()).toBe(true);
    const duringFire = useGameStore.getState();
    expect(duringFire.metrics.activeFireRoomId).toBeTruthy();
    expect(typeof duringFire.metrics.activeFireFloor).toBe("number");
    const burningRoom = duringFire.rooms.find(
      (r) => r.id === duringFire.metrics.activeFireRoomId,
    );
    expect(burningRoom).toBeDefined();
    expect(burningRoom!.onFire).toBe(true);

    // Call Fire Helicopter -> deducts FIRE_HELICOPTER_COST and extinguishes the fire
    expect(useGameStore.getState().callFireHelicopter()).toBe(true);
    const afterHeli = useGameStore.getState();
    expect(afterHeli.funds).toBe(100000 - FIRE_HELICOPTER_COST);
    expect(afterHeli.metrics.activeFireRoomId).toBeNull();
    expect(afterHeli.metrics.activeFireFloor).toBeNull();
    expect(afterHeli.rooms.some((r) => r.onFire)).toBe(false);

    // Sandbox mode: Fire Helicopter is completely free even with low funds
    useGameStore.setState({ sandboxMode: true, funds: 500 });
    expect(useGameStore.getState().triggerFireDrill()).toBe(true);
    expect(useGameStore.getState().metrics.activeFireRoomId).toBeTruthy();
    expect(useGameStore.getState().callFireHelicopter()).toBe(true);
    expect(useGameStore.getState().funds).toBe(500);
    expect(useGameStore.getState().metrics.activeFireRoomId).toBeNull();
  });

  it("7. unlocks the legendary 👑 TOWER Rating when a connected Sky Cathedral is built on 6F+ at 5★", () => {
    useGameStore.setState({ funds: 500000, stars: 5, sandboxMode: false });
    expect(useGameStore.getState().metrics.towerRating).toBe(false);

    // Extend starter lift from 1F up to 6F
    const starterLiftId = useGameStore.getState().lifts[0].id;
    for (let step = 0; step < 5; step++) {
      expect(useGameStore.getState().extendLiftShaft(starterLiftId, "up")).toBe(true);
    }

    // Build 6F corridor spine on row 4
    useGameStore.getState().setTool("corridor");
    for (let c = 0; c < 10; c++) {
      useGameStore.getState().placeAt(6, c, 4);
    }

    // Place Sky Cathedral (4×3) on 6F at (0, 1) so rows 1..3 touch corridor row 4
    useGameStore.getState().setTool("cathedral");
    expect(useGameStore.getState().placeAt(6, 0, 1)).toBe(true);

    const state = useGameStore.getState();
    const cathedral = state.rooms.find((r) => r.type === "cathedral");
    expect(cathedral).toBeDefined();
    expect(cathedral!.floor).toBe(6);
    expect(cathedral!.connected).toBe(true);
    expect(state.metrics.towerRating).toBe(true);
  });

  it("8. round-trips v4 saves containing housekeeping, medical, metro, cathedral, and service lift cleanly", () => {
    const rooms = [
      makeRoom("lobby", 0, 4, 4),
      makeRoom("corridor", 0, 5, 4),
      makeRoom("corridor", -2, 4, 4),
      makeRoom("corridor", 2, 4, 4),
      makeRoom("corridor", 6, 4, 4),
      makeRoom("housekeeping", 2, 0, 3),
      makeRoom("medical", 2, 6, 2),
      makeRoom("metro", -2, 0, 0),
      makeRoom("cathedral", 6, 0, 1),
    ];
    const standardLift = makeLiftShaft("standard", 4, 3, -2, 6);
    const serviceLift = makeLiftShaft("service", 5, 3, -2, 6);

    const payload: SerializedTowerState = {
      version: 4,
      name: "Classic SimTower Crown",
      savedAt: Date.now(),
      funds: 123456,
      day: 12,
      timeMinutes: 14 * 60,
      stars: 5,
      sandboxMode: false,
      rooms,
      lifts: [standardLift, serviceLift],
    };

    const json = serializeTowerToJson(payload);
    expect(json).toContain('"version":4');

    const parsed = parseAndMigrateTowerJson(json);
    expect(parsed).not.toBeNull();
    expect(parsed!.version).toBe(4);
    expect(parsed!.funds).toBe(123456);
    expect(parsed!.day).toBe(12);
    expect(parsed!.stars).toBe(5);

    const parsedTypes = new Set(parsed!.rooms.map((r) => r.type));
    expect(parsedTypes.has("housekeeping")).toBe(true);
    expect(parsedTypes.has("medical")).toBe(true);
    expect(parsedTypes.has("metro")).toBe(true);
    expect(parsedTypes.has("cathedral")).toBe(true);

    const parsedMetro = parsed!.rooms.find((r) => r.type === "metro")!;
    expect(parsedMetro.floor).toBe(-2);
    expect(parsedMetro.width).toBe(4);
    expect(parsedMetro.depth).toBe(10);
    expect(parsedMetro.heightFloors).toBe(2);

    const parsedCathedral = parsed!.rooms.find((r) => r.type === "cathedral")!;
    expect(parsedCathedral.floor).toBe(6);
    expect(parsedCathedral.width).toBe(4);
    expect(parsedCathedral.depth).toBe(3);

    const parsedServiceLift = parsed!.lifts.find((l) => l.type === "service");
    expect(parsedServiceLift).toBeDefined();
    expect(parsedServiceLift!.car.capacity).toBe(LIFT_DEFS.service.carCapacity);

    // Full store import roundtrip preserves all classic SimTower entities
    expect(useGameStore.getState().importTowerJson(json)).toBe(true);
    const restored = useGameStore.getState();
    expect(restored.rooms.some((r) => r.type === "housekeeping")).toBe(true);
    expect(restored.rooms.some((r) => r.type === "medical")).toBe(true);
    expect(restored.rooms.some((r) => r.type === "metro")).toBe(true);
    expect(restored.rooms.some((r) => r.type === "cathedral")).toBe(true);
    expect(restored.lifts.some((l) => l.type === "service")).toBe(true);
  });

  it("9. requires Hotel Counter check-in before guests enter Single (2×1) or Double (2×2, 4 pax) hotel rooms and never spawns guests inside rooms", () => {
    useGameStore.setState({ funds: 300000, stars: 3, sandboxMode: false });

    // Extend starter lift to 2F & lay corridor
    const starterLiftId = useGameStore.getState().lifts[0].id;
    expect(useGameStore.getState().extendLiftShaft(starterLiftId, "up")).toBe(true);
    useGameStore.getState().setTool("corridor");
    for (let c = 0; c < 10; c++) {
      useGameStore.getState().placeAt(2, c, 4);
    }

    // Build Single Hotel (2×1, cap 1) and Double Hotel (2×2, cap 4) WITHOUT a Hotel Counter
    useGameStore.getState().setTool("hotel_single");
    expect(useGameStore.getState().placeAt(2, 0, 3)).toBe(true);
    useGameStore.getState().setTool("hotel");
    expect(useGameStore.getState().placeAt(2, 6, 2)).toBe(true);

    const singleRoom = useGameStore.getState().rooms.find((r) => r.type === "hotel_single")!;
    const doubleRoom = useGameStore.getState().rooms.find((r) => r.type === "hotel")!;
    expect(singleRoom.width).toBe(2);
    expect(singleRoom.depth).toBe(1);
    expect(singleRoom.capacity).toBe(1);
    expect(doubleRoom.width).toBe(2);
    expect(doubleRoom.depth).toBe(2);
    expect(doubleRoom.capacity).toBe(4);
    expect(singleRoom.synergyTags).toContain("no_hotel_counter");

    // Advance morning & evening WITHOUT hotel_counter -> ZERO guests spawn inside hotel rooms!
    useGameStore.setState({ timeMinutes: 8 * 60, people: [] });
    for (let i = 0; i < 40; i++) {
      useGameStore.getState().tick(0.5);
    }
    expect(
      useGameStore
        .getState()
        .people.some(
          (p) =>
            p.destinationRoomId === singleRoom.id ||
            p.destinationRoomId === doubleRoom.id ||
            p.pendingHotelRoomId === singleRoom.id ||
            p.pendingHotelRoomId === doubleRoom.id,
        ),
    ).toBe(false);

    // Now build connected Hotel Counter (2×1) on Ground Floor at (6, 3) touching row 4 corridor
    useGameStore.getState().setTool("hotel_counter");
    expect(useGameStore.getState().placeAt(0, 6, 3)).toBe(true);
    const counter = useGameStore.getState().rooms.find((r) => r.type === "hotel_counter")!;
    expect(counter.connected).toBe(true);

    // Advance evening check-in rush (18:00): guests arrive at Ground Main Door, head to Hotel Counter first!
    useGameStore.setState({ timeMinutes: 18 * 60, people: [] });
    let sawCounterCheckIn = false;
    for (let i = 0; i < 120; i++) {
      useGameStore.getState().tick(0.25);
      const st = useGameStore.getState();
      if (
        st.people.some(
          (p) =>
            p.destinationRoomId === counter.id &&
            (p.pendingHotelRoomId === singleRoom.id ||
              p.pendingHotelRoomId === doubleRoom.id),
        )
      ) {
        sawCounterCheckIn = true;
        break;
      }
    }
    expect(sawCounterCheckIn).toBe(true);
  });

  it("10. awards +8% hotel_amenity synergy for Gym, Pool, Conference & Hotel Restaurant and round-trips v4 saves", () => {
    useGameStore.setState({ funds: 400000, stars: 3, sandboxMode: false });
    const starterLiftId = useGameStore.getState().lifts[0].id;
    expect(useGameStore.getState().extendLiftShaft(starterLiftId, "up")).toBe(true);
    useGameStore.getState().setTool("corridor");
    for (let c = 0; c < 10; c++) {
      useGameStore.getState().placeAt(2, c, 4);
    }
    useGameStore.getState().setTool("hotel_counter");
    expect(useGameStore.getState().placeAt(0, 6, 3)).toBe(true);
    useGameStore.getState().setTool("hotel_single");
    expect(useGameStore.getState().placeAt(2, 0, 3)).toBe(true);
    useGameStore.getState().setTool("gym");
    expect(useGameStore.getState().placeAt(2, 2, 2)).toBe(true);
    useGameStore.getState().setTool("pool");
    expect(useGameStore.getState().placeAt(2, 0, 5)).toBe(true);
    useGameStore.getState().setTool("conference");
    expect(useGameStore.getState().placeAt(2, 5, 5)).toBe(true);
    useGameStore.getState().setTool("hotel_restaurant");
    expect(useGameStore.getState().placeAt(2, 6, 2)).toBe(true);

    const state = useGameStore.getState();
    const single = state.rooms.find((r) => r.type === "hotel_single")!;
    expect(single.synergyTags).toContain("hotel_amenity");
    expect(single.synergyTags).not.toContain("no_hotel_counter");

    const json = serializeTowerToJson({
      version: 4,
      name: "Hotel Resort Save",
      savedAt: Date.now(),
      funds: state.funds,
      day: state.day,
      timeMinutes: state.timeMinutes,
      stars: state.stars,
      sandboxMode: false,
      rooms: state.rooms,
      lifts: state.lifts,
    });
    const parsed = parseAndMigrateTowerJson(json);
    expect(parsed).not.toBeNull();
    const types = new Set(parsed!.rooms.map((r) => r.type));
    expect(types.has("hotel_counter")).toBe(true);
    expect(types.has("hotel_single")).toBe(true);
    expect(types.has("gym")).toBe(true);
    expect(types.has("pool")).toBe(true);
    expect(types.has("conference")).toBe(true);
    expect(types.has("hotel_restaurant")).toBe(true);
  });

  it("11. sells Residential Condos for immediate proceeds, earns daily management fees, and charges higher owner buyback on delete", () => {
    const startFunds = 50000;
    useGameStore.setState({ funds: startFunds, stars: 2, sandboxMode: false });
    const starterLiftId = useGameStore.getState().lifts[0].id;
    expect(useGameStore.getState().extendLiftShaft(starterLiftId, "up")).toBe(true);
    useGameStore.getState().setTool("corridor");
    for (let c = 0; c < 10; c++) {
      useGameStore.getState().placeAt(2, c, 4);
    }

    const incomeBeforeCondo = useGameStore.getState().metrics.dailyIncome;
    const fundsBeforeCondo = useGameStore.getState().funds;
    useGameStore.setState({ timeMinutes: 23 * 60 + 58 });
    useGameStore.getState().setTool("residential");
    expect(useGameStore.getState().placeAt(2, 0, 2)).toBe(true);

    // Paid build cost ($7,200) and immediately earned CONDO_SALE_PRICE ($12,000)
    const fundsAfterCondo = useGameStore.getState().funds;
    expect(fundsAfterCondo).toBe(
      fundsBeforeCondo - ROOM_DEFS.residential.cost + CONDO_SALE_PRICE,
    );
    expect(fundsAfterCondo).toBeGreaterThan(fundsBeforeCondo);

    const condo = useGameStore.getState().rooms.find((r) => r.type === "residential")!;
    expect(condo.connected).toBe(true);
    expect(condo.capacity).toBeGreaterThanOrEqual(4);
    expect(condo.capacity).toBeLessThanOrEqual(6);
    expect(condo.salePrice).toBe(CONDO_SALE_PRICE);
    expect(useGameStore.getState().metrics.dailyIncome).toBeGreaterThan(incomeBeforeCondo);

    // Roll past midnight -> Condo owner pays ongoing daily management fee into funds
    const fundsBeforeMidnight = useGameStore.getState().funds;
    for (let i = 0; i < 6; i++) {
      useGameStore.getState().tick(0.5);
    }
    expect(useGameStore.getState().day).toBe(2);
    expect(useGameStore.getState().funds).toBeGreaterThan(fundsBeforeMidnight);

    // Owner buyback cost is higher than sale price ($12,000 * 1.25 = $15,000)
    const expectedBuyback = Math.round(CONDO_SALE_PRICE * CONDO_BUYBACK_MULTIPLIER);
    expect(expectedBuyback).toBeGreaterThan(CONDO_SALE_PRICE);

    // Deleting without enough funds for owner buyback is rejected
    useGameStore.setState({ funds: expectedBuyback - 500 });
    expect(useGameStore.getState().demolishAt(2, 0, 2)).toBe(false);
    expect(useGameStore.getState().rooms.some((r) => r.id === condo.id)).toBe(true);

    // Deleting with sufficient funds deducts owner buyback and removes the flat
    useGameStore.setState({ funds: expectedBuyback + 2000 });
    expect(useGameStore.getState().demolishAt(2, 0, 2)).toBe(true);
    expect(useGameStore.getState().funds).toBe(2000);
    expect(useGameStore.getState().rooms.some((r) => r.id === condo.id)).toBe(false);
  });

  it("12. routes arrivals and departures through the South Main Entrance Door (4, 9) rather than West wall (0, 4)", () => {
    const rooms = useGameStore.getState().rooms;
    const entrance = getMainEntranceLobby(rooms);
    expect(entrance).toBeDefined();
    expect(entrance!.floor).toBe(0);
    expect(entrance!.col).toBe(4);
    expect(entrance!.row).toBe(9);
  });

  it("13. copies an entire floor and pastes it onto any selected unlocked floor with lobby/corridor mapping and Undo", () => {
    useGameStore.setState({ funds: 120000, stars: 3, sandboxMode: false });
    // Copy 1F from the starter tower (has corridors + commercial office + mall)
    useGameStore.getState().setActiveFloor(1);
    expect(useGameStore.getState().copyFloor()).toBe(true);
    const clip = useGameStore.getState().copiedFloor;
    expect(clip).not.toBeNull();
    expect(clip!.sourceFloor).toBe(1);
    expect(clip!.items.length).toBeGreaterThan(5);

    // Select 3F (skipping 2F!) and paste the entire 1F blueprint onto 3F
    useGameStore.getState().setActiveFloor(3);
    const fundsBefore3F = useGameStore.getState().funds;
    expect(useGameStore.getState().pasteFloor()).toBe(true);
    const f3Rooms = useGameStore.getState().rooms.filter((r) => r.floor === 3);
    expect(f3Rooms.some((r) => r.type === "commercial")).toBe(true);
    expect(f3Rooms.some((r) => r.type === "corridor")).toBe(true);
    expect(useGameStore.getState().funds).toBeLessThan(fundsBefore3F);

    // Clipboard stays populated so we can paste onto 5F (Sky Lobby!) where corridors auto-convert to lobbies
    useGameStore.getState().setActiveFloor(5);
    expect(useGameStore.getState().pasteFloor(5)).toBe(true);
    const f5Rooms = useGameStore.getState().rooms.filter((r) => r.floor === 5);
    expect(f5Rooms.some((r) => r.type === "lobby")).toBe(true);
    expect(f5Rooms.some((r) => r.type === "corridor")).toBe(false);

    // Single Undo reverts the entire 5F paste atomically
    expect(useGameStore.getState().undo()).toBe(true);
    expect(useGameStore.getState().rooms.filter((r) => r.floor === 5)).toHaveLength(0);

    useGameStore.getState().clearCopiedFloor();
    expect(useGameStore.getState().copiedFloor).toBeNull();
  });

  it("14. builds a 2-level 4×10×2 Subway Station (B2 platform + B1 concourse), blocks B1 overlaps, connects via B1 concourse, and drives massive footfall + train surges", () => {
    expect(ROOM_DEFS.metro.width).toBe(4);
    expect(ROOM_DEFS.metro.depth).toBe(10);
    expect(ROOM_DEFS.metro.heightFloors).toBe(2);

    useGameStore.setState({ funds: 300000, stars: 4, sandboxMode: false, people: [], timeMinutes: 600 });

    // Place 4×10×2 Subway Station on B2 East wing (cols 6..9, rows 0..9, spanning B2 platform + B1 concourse)
    useGameStore.getState().setTool("metro");
    expect(useGameStore.getState().placeAt(-2, 6, 0)).toBe(true);
    const metro = useGameStore.getState().rooms.find((r) => r.type === "metro")!;
    expect(metro).toBeDefined();
    expect(metro.width).toBe(4);
    expect(metro.depth).toBe(10);
    expect(metro.heightFloors).toBe(2);

    // Upper B1 concourse footprint (cols 6..9, rows 0..9) must block overlapping builds on B1
    expect(useGameStore.getState().canPlaceAt("corridor", -1, 6, 4).ok).toBe(false);

    // Connect ONLY the upper B1 concourse (no B2 corridors needed!) via a B1 corridor + lift down to B1
    useGameStore.getState().setTool("corridor");
    expect(useGameStore.getState().placeAt(-1, 4, 4)).toBe(true);
    expect(useGameStore.getState().placeAt(-1, 5, 4)).toBe(true);
    expect(useGameStore.getState().extendLiftShaft(useGameStore.getState().lifts[0].id, "down")).toBe(true);

    const stateAfterLink = useGameStore.getState();
    const linkedMetro = stateAfterLink.rooms.find((r) => r.type === "metro")!;
    expect(linkedMetro.connected).toBe(true);

    // Massive footfall boost across B2 platform, B1 concourse, and Ground 0F!
    expect(stateAfterLink.metrics.floorFootfall?.[-2] ?? 0).toBeGreaterThanOrEqual(60);
    expect(stateAfterLink.metrics.floorFootfall?.[-1] ?? 0).toBeGreaterThanOrEqual(75);
    expect(stateAfterLink.metrics.floorFootfall?.[0] ?? 0).toBeGreaterThanOrEqual(80);

    // Trigger a subway train arrival and verify a massive commuter surge floods out of the B1 concourse!
    useGameStore.setState({
      rooms: stateAfterLink.rooms.map((r) =>
        r.type === "mall" || r.type === "commercial" ? { ...r, capacity: 40, vacant: false } : r,
      ),
      people: [],
    });
    const randSpy = vi.spyOn(Math, "random").mockReturnValue(0.001);
    try {
      useGameStore.getState().tick(0.25);
    } finally {
      randSpy.mockRestore();
    }
    const afterArrive = useGameStore.getState();
    const arrivedMetro = afterArrive.rooms.find((r) => r.type === "metro")!;
    expect(arrivedMetro.metroTrainTimer).toBeGreaterThan(0);
    // Staggered metro wave streams commuters out across the 7.5s platform stop!
    for (let step = 0; step < 28; step++) {
      useGameStore.getState().tick(0.25);
    }
    const postTrain = useGameStore.getState();
    expect(postTrain.people.length).toBeGreaterThanOrEqual(15);
  });
});
