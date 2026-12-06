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
  getMainEntranceLobby,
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
  PersonRole,
  PlotBounds,
  RoomInstance,
  RoomType,
} from "../types";

/**
 * Iconic 10-Floor Example Tower #3 — Marina Bay SkyPark Resort (by Claude Code).
 *
 * A 14×10 twin-wing resort complex (West wing cols 0..5, central lift core cols 5..9,
 * East wing cols 8..13) rising B2..9F and crowned by the SkyPark infinity pools & helipad.
 *
 * Grid template shared by every above-ground floor:
 *   rows 0..1  North rooms (2-deep), doors open South onto the row-2 corridor
 *   row  2     North corridor spine
 *   row  3     2×1 service rooms / gardens · switchback stairs at col 3|4 · lift core cols 5..9
 *   row  4     Central corridor spine (every lift door opens here)
 *   rows 5..6  South rooms, doors North onto row 4 · cols 6..7 = cross-link corridor
 *   row  7     South corridor spine
 *   rows 8..9  Front rooms, doors North onto row 7
 *
 * Layout invariants (verified by hand + script):
 *   - zero overlapping rooms / lift wells
 *   - (floor + 1) is left empty above every stairs, car_ramp and 3×2×2 hall (cinema, ski)
 *   - every 1×1 carpark touches a road from Car Park IN (col 0, row 5) through to OUT (col 0, row 6)
 */
const PLOT: PlotBounds = { minCol: 0, maxCol: 13, minRow: 0, maxRow: 9 };
const LOWEST = -2;
const TOP = 9;

export function createMarinaBayTowerState(): PresetTowerState {
  let rooms: RoomInstance[] = [];

  const add = (
    type: RoomType,
    floor: number,
    col: number,
    row: number,
    variant?: number,
    rotation: 0 | 1 | 2 | 3 = 0,
  ): RoomInstance => {
    const r = makeRoom(type, floor, col, row, rotation);
    if (variant !== undefined) r.variant = variant;
    rooms.push(r);
    return r;
  };
  const many = (type: RoomType, floor: number, cells: ReadonlyArray<readonly [number, number]>) => {
    for (const [c, r] of cells) add(type, floor, c, r);
  };
  const run = (type: RoomType, floor: number, row: number, c0: number, c1: number) => {
    for (let c = c0; c <= c1; c++) add(type, floor, c, row);
  };
  const block2x2 = (c: number, r: number) =>
    [
      [c, r],
      [c + 1, r],
      [c, r + 1],
      [c + 1, r + 1],
    ] as const;

  // ---------------------------------------------------------------------------
  // Lift banks (row 3, doors face South onto the row-4 spine on every floor)
  // ---------------------------------------------------------------------------
  const std1 = makeLiftShaft("standard", 5, 3, LOWEST, TOP);
  const std2 = makeLiftShaft("standard", 6, 3, LOWEST, TOP);
  const exp1 = makeLiftShaft("express", 7, 3, LOWEST, TOP);
  const exp2 = makeLiftShaft("express", 8, 3, LOWEST, TOP);
  const svc = makeLiftShaft("service", 9, 3, LOWEST, TOP);
  for (const l of [std2, exp1, exp2, svc]) l.autoSchedule = true;
  exp1.policy = "express_mall";
  let lifts: LiftShaft[] = assignLiftBanks([std1, std2, exp1, exp2, svc]);

  // ---------------------------------------------------------------------------
  // Shared walk spines + U-shaped switchback stairs (B2..8F)
  // ---------------------------------------------------------------------------
  for (let f = LOWEST; f <= TOP; f++) {
    const walk: RoomType = f === 0 || f === 5 ? "lobby" : "corridor";
    run(walk, f, 2, 0, 13);
    run(walk, f, 4, 0, 13);
    if (f >= 0) {
      run(walk, f, 7, 0, f === TOP ? 9 : 13);
      many(walk, f, block2x2(6, 5));
    }
    // Stairs alternate col 3 (even floors) / col 4 (odd floors) so each stairwell opening
    // on floor + 1 sits beside the next flight. Entered from & exiting onto the row-4 spine.
    if (f < TOP) add("stairs", f, ((f % 2) + 2) % 2 === 0 ? 3 : 4, 3, undefined, 0);
  }

  // ---------------------------------------------------------------------------
  // B2 — Bayfront Metro, security, car ramp & lower car park
  // ---------------------------------------------------------------------------
  add("metro", -2, 0, 0);
  for (const c of [4, 6, 8, 10, 12]) add("security", -2, c, 0);
  add("toilet", -2, 0, 3);
  many("corridor", -2, [[2, 3], [4, 3], [12, 3], [13, 3]]);
  add("housekeeping", -2, 10, 3);
  add("security", -2, 0, 5);
  add("security", -2, 2, 5);
  run("road", -2, 5, 4, 13);
  run("carpark", -2, 6, 4, 8);
  add("road", -2, 9, 6); // low approach of the east-facing ramp at (10, 6)
  add("carpark", -2, 12, 6);
  add("car_ramp", -2, 10, 6, undefined, 0); // B1 (10..11, 6) stays empty; high exit is B1 (12, 6)
  many("road", -2, [[13, 6], [13, 7]]);
  run("carpark", -2, 7, 0, 12);
  run("road", -2, 8, 0, 13);
  run("carpark", -2, 9, 0, 13);

  // ---------------------------------------------------------------------------
  // B1 — Car Park IN/OUT, parking bays & security
  // ---------------------------------------------------------------------------
  for (const c of [0, 2, 6, 8, 12]) add("security", -1, c, 0);
  add("security", -1, 4, 0);
  add("security", -1, 10, 0);
  add("toilet", -1, 0, 3);
  many("corridor", -1, [[2, 3], [12, 3], [13, 3]]);
  add("housekeeping", -1, 10, 3);
  run("road", -1, 5, 0, 13); // (0, 5) = Car Park IN
  add("road", -1, 0, 6); // (0, 6) = Car Park OUT
  add("carpark", -1, 1, 6);
  add("carpark", -1, 2, 6);
  add("carpark", -1, 3, 6);
  add("carpark", -1, 0, 7);
  add("carpark", -1, 1, 7);
  add("carpark", -1, 2, 7);
  add("carpark", -1, 3, 7);
  run("carpark", -1, 6, 4, 9);
  add("road", -1, 12, 6); // high exit of the east-facing B2 ramp
  // (10..11, 6) stays open above the B2 car ramp
  many("road", -1, [[13, 6], [13, 7]]);
  run("carpark", -1, 7, 4, 12);
  run("road", -1, 8, 0, 13);
  run("carpark", -1, 9, 0, 13);

  // ---------------------------------------------------------------------------
  // 0F — Grand Marina Atrium, Luxury Shoppes & indoor garden promenade
  // ---------------------------------------------------------------------------
  for (const c of [0, 2, 4, 8, 10, 12]) add("mall", 0, c, 0);
  many("garden", 0, block2x2(6, 0));
  add("toilet", 0, 0, 3);
  add("garden", 0, 2, 3);
  add("hotel_counter", 0, 10, 3);
  add("hotel_counter", 0, 12, 3);
  for (const c of [0, 2, 4, 8, 10, 12]) add("mall", 0, c, 5);
  add("mall", 0, 0, 8);
  add("mall", 0, 2, 8);
  many("garden", 0, block2x2(4, 8));
  many("lobby", 0, block2x2(6, 8)); // South Main Entrance atrium
  many("garden", 0, block2x2(8, 8));
  add("mall", 0, 10, 8);
  add("mall", 0, 12, 8);

  // ---------------------------------------------------------------------------
  // 1F — Shoppes, food halls, Sky Cinema (3×2×2) & Snow Dome ski slope (3×2×2)
  // ---------------------------------------------------------------------------
  add("foodcourt", 1, 0, 0, 0);
  add("foodcourt", 1, 2, 0, 1);
  add("toilet", 1, 4, 0);
  many("garden", 1, [[4, 1], [5, 1]]);
  add("mall", 1, 6, 0);
  add("foodcourt", 1, 8, 0, 2);
  add("foodcourt", 1, 10, 0, 3);
  add("mall", 1, 12, 0);
  add("toilet", 1, 0, 3);
  add("garden", 1, 2, 3);
  add("toilet", 1, 10, 3);
  many("garden", 1, [[12, 3], [13, 3]]);
  for (const c of [0, 2, 4, 8, 10, 12]) add("mall", 1, c, 5);
  add("cinema", 1, 0, 8, 0);
  add("foodcourt", 1, 3, 8, 2);
  many("garden", 1, [[5, 8], [5, 9]]);
  add("mall", 1, 6, 8);
  add("foodcourt", 1, 8, 8, 1);
  many("garden", 1, [[10, 8], [10, 9]]);
  add("ski", 1, 11, 8, 0);

  // ---------------------------------------------------------------------------
  // 2F — Shoppes mezzanine (open voids above the cinema & ski dome)
  // ---------------------------------------------------------------------------
  add("mall", 2, 0, 0);
  add("foodcourt", 2, 2, 0, 3);
  add("mall", 2, 4, 0);
  add("foodcourt", 2, 6, 0, 0);
  add("mall", 2, 8, 0);
  add("foodcourt", 2, 10, 0, 2);
  add("mall", 2, 12, 0);
  add("toilet", 2, 0, 3);
  add("garden", 2, 2, 3);
  add("toilet", 2, 10, 3);
  many("garden", 2, [[12, 3], [13, 3]]);
  add("foodcourt", 2, 0, 5, 1);
  add("mall", 2, 2, 5);
  add("mall", 2, 4, 5);
  add("mall", 2, 8, 5);
  add("foodcourt", 2, 10, 5, 3);
  add("mall", 2, 12, 5);
  // (0..2, 8..9) and (11..13, 8..9) stay clear — double-height voids
  add("foodcourt", 2, 3, 8, 0);
  many("garden", 2, [[5, 8], [5, 9]]);
  add("mall", 2, 6, 8);
  add("mall", 2, 8, 8);
  many("garden", 2, [[10, 8], [10, 9]]);

  // ---------------------------------------------------------------------------
  // 3F–4F — Twin Resort Hotel Wings with sky courts
  // ---------------------------------------------------------------------------
  for (const f of [3, 4]) {
    for (const c of [0, 2, 4, 8, 10, 12]) add("hotel", f, c, 0);
    many("garden", f, block2x2(6, 0));
    add("hotel_single", f, 0, 3);
    add("garden", f, 2, 3);
    add("housekeeping", f, 10, 3);
    add("hotel_single", f, 12, 3);
    add(f === 3 ? "security" : "medical", f, 0, 5);
    add("hotel", f, 2, 5);
    add("hotel", f, 4, 5);
    add("hotel", f, 8, 5);
    add("hotel", f, 10, 5);
    add(f === 3 ? "medical" : "security", f, 12, 5);
    for (const c of [0, 2, 4, 8, 10, 12]) add("hotel", f, c, 8);
    many("garden", f, block2x2(6, 8));
  }

  // ---------------------------------------------------------------------------
  // 5F — Express Sky Lobby bridge, conference & dining
  // ---------------------------------------------------------------------------
  add("conference", 5, 0, 0);
  add("hotel_restaurant", 5, 3, 0, 0);
  many("garden", 5, block2x2(6, 0));
  add("hotel_restaurant", 5, 8, 0, 1);
  add("conference", 5, 11, 0);
  add("toilet", 5, 0, 3);
  add("garden", 5, 2, 3);
  add("housekeeping", 5, 10, 3);
  add("toilet", 5, 12, 3);
  add("medical", 5, 0, 5);
  add("gym", 5, 2, 5);
  many("garden", 5, block2x2(4, 5));
  many("garden", 5, block2x2(8, 5));
  add("hotel_restaurant", 5, 10, 5, 2);
  many("garden", 5, [[13, 5], [13, 6]]);
  add("hotel_restaurant", 5, 0, 8, 3);
  many("garden", 5, [[3, 8], [3, 9]]);
  add("security", 5, 4, 8);
  many("garden", 5, block2x2(6, 8));
  add("foodcourt", 5, 8, 8, 2);
  add("conference", 5, 10, 8);
  many("garden", 5, [[13, 8], [13, 9]]);

  // ---------------------------------------------------------------------------
  // 6F–8F — West condo tower & East luxury hotel tower
  // ---------------------------------------------------------------------------
  for (const f of [6, 7, 8]) {
    let v = f;
    for (const [c, r] of [
      [0, 0],
      [3, 0],
      [0, 5],
      [3, 5],
      [0, 8],
      [3, 8],
    ] as const) {
      add("residential", f, c, r, v++ % 4);
    }
    many("garden", f, block2x2(6, 0));
    if (f === 7) add("gym", f, 6, 8);
    else many("garden", f, block2x2(6, 8));
    add("toilet", f, 0, 3);
    add("garden", f, 2, 3);
    add("housekeeping", f, 10, 3);
    add("hotel_single", f, 12, 3);
    for (const r of [0, 5, 8]) for (const c of [8, 10, 12]) add("hotel", f, c, r);
  }

  // ---------------------------------------------------------------------------
  // 9F — SkyPark Roof: infinity pools, sky dining, gym, palms & helipad
  // ---------------------------------------------------------------------------
  add("pool", 9, 0, 0);
  add("pool", 9, 3, 0);
  many("garden", 9, block2x2(6, 0));
  add("hotel_restaurant", 9, 8, 0, 3);
  add("gym", 9, 11, 0);
  many("garden", 9, [[13, 0], [13, 1]]);
  many("garden", 9, [[0, 3], [1, 3], [2, 3], [4, 3], [12, 3], [13, 3]]);
  add("toilet", 9, 10, 3);
  add("gym", 9, 0, 5);
  many("garden", 9, [...block2x2(2, 5), ...block2x2(4, 5), ...block2x2(8, 5)]);
  add("helipad", 9, 10, 5);
  many("garden", 9, [[13, 5], [13, 6], [13, 7]]);
  many("garden", 9, [[0, 8], [1, 8], [2, 8], [0, 9], [1, 9], [2, 9]]);
  add("hotel_restaurant", 9, 3, 8, 0);
  many("garden", 9, block2x2(6, 8));
  add("pool", 9, 8, 8);
  many("garden", 9, [[11, 8], [12, 8], [13, 8], [11, 9], [12, 9], [13, 9]]);

  for (const ramp of rooms) {
    if (ramp.type === "car_ramp" && ramp.width >= ramp.depth && ramp.facing !== "w") ramp.facing = "e";
  }
  rooms = updateRoomConnectivity(rooms, lifts, PLOT);
  lifts = assignLiftBanks(lifts);

  // ---------------------------------------------------------------------------
  // Initial commuters, staff & cars
  // ---------------------------------------------------------------------------
  const people: PersonAgent[] = [];
  const cars: CarAgent[] = [];
  const lobby =
    getMainEntranceLobby(rooms) ??
    rooms.find((r) => r.floor === 0 && r.type === "lobby" && r.connected);

  if (lobby) {
    const plan: ReadonlyArray<readonly [PersonRole, RoomType]> = [
      ["shopper", "mall"],
      ["shopper", "foodcourt"],
      ["resident", "residential"],
      ["shopper", "cinema"],
      ["worker", "conference"],
      ["shopper", "ski"],
      ["shopper", "hotel_restaurant"],
      ["resident", "residential"],
      ["shopper", "pool"],
      ["worker", "medical"],
      ["shopper", "gym"],
      ["shopper", "mall"],
      ["vip", "hotel_restaurant"],
      ["resident", "residential"],
    ];
    const byType = new Map<RoomType, RoomInstance[]>();
    for (const r of rooms) {
      if (!r.connected) continue;
      const list = byType.get(r.type) ?? [];
      list.push(r);
      byType.set(r.type, list);
    }
    const cursor = new Map<RoomType, number>();
    for (let i = 0; people.length < 28 && i < 80; i++) {
      const [role, type] = plan[i % plan.length];
      const list = byType.get(type);
      if (!list?.length) continue;
      const idx = cursor.get(type) ?? 0;
      cursor.set(type, idx + 1);
      const p = makePerson(role, lobby, list[idx % list.length], rooms, lifts);
      if (p) people.push(p);
    }
    const patrol = [
      ...(byType.get("security") ?? []),
      ...(byType.get("hotel") ?? []),
      ...(byType.get("mall") ?? []),
    ];
    for (let i = 0; i < 2 && patrol.length; i++) {
      const guard = makePerson("security_guard", lobby, patrol[(i * 3) % patrol.length], rooms, lifts);
      if (guard) people.push(guard);
    }
    const cleanTargets = [...(byType.get("toilet") ?? []), ...(byType.get("foodcourt") ?? [])];
    for (let i = 0; i < 2 && cleanTargets.length; i++) {
      const cleaner = makePerson("cleaner", lobby, cleanTargets[(i * 5) % cleanTargets.length], rooms, lifts);
      if (cleaner) people.push(cleaner);
    }
  }

  const bays = rooms.filter((r) => r.type === "carpark" && r.connected && r.floor === -1);
  const palette = ["#e11d48", "#0ea5e9", "#facc15"];
  const styles: CarAgent["style"][] = ["sedan", "taxi", "van"];
  for (let i = 0; i < Math.min(3, bays.length); i++) {
    const bay = bays[i * 2 % bays.length];
    const pos = getCarParkingSlotPos(bay, 0);
    const progress = 0.04 + i * 0.2;
    cars.push({
      id: nextEntityId("car"),
      color: palette[i],
      style: styles[i],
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
      roadPath: computeCarRoadPath(bay, rooms, PLOT) ?? undefined,
    });
  }

  const timeMinutes = 9 * 60;
  const metrics = computeMetrics(rooms, lifts, people, cars, undefined, timeMinutes, 1, 5);
  return {
    funds: 210000,
    day: 1,
    timeMinutes,
    stars: 5,
    sandboxMode: false,
    plotBounds: { ...PLOT },
    rooms,
    lifts,
    people,
    cars,
    metrics,
    telemetryHistory: [
      {
        timeMinutes,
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
        "Welcome to Marina Bay SkyPark Resort! Twin hotel wings, a Snow Dome, Sky Cinema & the rooftop infinity pool await — route guests via the 5F Express Sky Lobby!",
        "歡迎來到濱海灣金沙空中花園度假村！雙翼飯店、室內滑雪場、挑高影城與頂樓無邊際泳池已就緒——善用 5F 高速空中大廳疏導人潮！",
      ),
    ],
  };
}
