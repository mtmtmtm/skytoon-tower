import {
  createInitialContracts,
  createInitialVipInspection,
  ROOM_DEFS,
} from "../constants";
import {
  assignLiftBanks,
  cellKey,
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
  LiftType,
  PersonAgent,
  PersonRole,
  PlotBounds,
  RoomInstance,
  RoomType,
} from "../types";

/**
 * Iconic Landmark Preset — Marina Bay Sands (Singapore) · by Claude Code (Provider 2).
 *
 * 16×10 plot, 18 levels (B2..15F):
 *
 *   B2–B1   Bayfront MRT 4×10×2 subway station (cols 12..15, all rows) + two-level car park.
 *           B1 West Gate: IN (0,5) / OUT (0,6). East-facing car ramp on B2 at (8..9, 7).
 *   0F–2F   The Shoppes podium spanning the whole plot. A 6×2 waterfront show `stage` on 0F
 *           (cols 5..10, rows 7..8) sits under a 2-storey void of `atrium` tiles on 1F & 2F.
 *           Sky Cinema 3×2×2 on 1F (cols 0..2, rows 4..5) — 2F left open above it.
 *   3F–13F  THREE freestanding hotel towers (rows 2..7):
 *             Tower 1 cols 0..3 · [sky gap cols 4..5] · Tower 2 cols 6..9 ·
 *             [sky gap cols 10..11] · Tower 3 cols 12..15
 *           5F & 10F are sky lobbies in every tower.
 *   14F–15F The cantilevered SkyPark boat deck (cols 0..15, rows 2..7) bridging all 3 towers:
 *           14F promenade / Cé La Vi dining / conference / gym / rooftop event stage;
 *           15F infinity pools, palm gardens, sky dining & helipad.
 *
 * Every tower owns a 4-well lift core on its row 2 (std · std · express · service), doors South
 * onto the row-3 spine of every floor it serves.
 */
const PLOT: PlotBounds = { minCol: 0, maxCol: 15, minRow: 0, maxRow: 9 };
const LOWEST = -2;
const TOP = 15;
const TOWER_COLS = [0, 6, 12] as const;
const TOWER_FIRST = 3;
const TOWER_LAST = 13;

type Rotation = 0 | 1 | 2 | 3;

export function createMarinaBaySandsTowerState(): PresetTowerState {
  let rooms: RoomInstance[] = [];
  /** Footprint occupancy (rooms + lift wells) per floor. */
  const occupied = new Map<string, string>();
  /** Tiles that must stay empty because a riser (stairs / ramp / 2-storey hall) climbs through them. */
  const clearance = new Map<string, string>();

  const reserveLiftWell = (lift: LiftShaft) => {
    for (let f = lift.minFloor; f <= lift.maxFloor; f++) {
      const k = cellKey(f, lift.col, lift.row);
      if (occupied.has(k)) throw new Error(`[MBS] lift ${lift.type} overlaps ${occupied.get(k)} at ${k}`);
      if (clearance.has(k)) throw new Error(`[MBS] lift ${lift.type} blocks riser clearance at ${k}`);
      occupied.set(k, `lift:${lift.type}`);
    }
  };

  /** Strict placement: validates plot bounds, same-floor overlaps and floor+1 vertical clearance. */
  const place = (
    type: RoomType,
    floor: number,
    col: number,
    row: number,
    opts: { rotation?: Rotation; variant?: number } = {},
  ): RoomInstance => {
    const r = makeRoom(type, floor, col, row, opts.rotation ?? 0);
    if (opts.variant !== undefined) r.variant = opts.variant;
    const label = `${type}@${floor}:${col},${row}`;
    if (
      r.col < PLOT.minCol ||
      r.row < PLOT.minRow ||
      r.col + r.width - 1 > PLOT.maxCol ||
      r.row + r.depth - 1 > PLOT.maxRow ||
      floor < LOWEST ||
      floor > TOP
    ) {
      throw new Error(`[MBS] ${label} is outside the plot`);
    }
    const rises =
      type === "stairs" ||
      type === "car_ramp" ||
      (r.heightFloors ?? ROOM_DEFS[type].heightFloors ?? 1) >= 2;
    for (let c = r.col; c < r.col + r.width; c++) {
      for (let rr = r.row; rr < r.row + r.depth; rr++) {
        const k = cellKey(floor, c, rr);
        if (occupied.has(k)) throw new Error(`[MBS] ${label} overlaps ${occupied.get(k)} at ${k}`);
        if (clearance.has(k)) throw new Error(`[MBS] ${label} blocks clearance of ${clearance.get(k)} at ${k}`);
        if (rises) {
          const up = cellKey(floor + 1, c, rr);
          if (occupied.has(up)) throw new Error(`[MBS] ${label} needs ${up} empty (has ${occupied.get(up)})`);
        }
      }
    }
    for (let c = r.col; c < r.col + r.width; c++) {
      for (let rr = r.row; rr < r.row + r.depth; rr++) {
        occupied.set(cellKey(floor, c, rr), label);
        if (rises) clearance.set(cellKey(floor + 1, c, rr), label);
      }
    }
    rooms.push(r);
    return r;
  };
  const run = (type: RoomType, floor: number, row: number, c0: number, c1: number) => {
    for (let c = c0; c <= c1; c++) place(type, floor, c, row);
  };
  const col = (type: RoomType, floor: number, c: number, r0: number, r1: number) => {
    for (let r = r0; r <= r1; r++) place(type, floor, c, r);
  };

  // ---------------------------------------------------------------------------
  // Lift cores — one 4-well bank per tower on row 2 (doors South onto row 3)
  // ---------------------------------------------------------------------------
  const lifts: LiftShaft[] = [];
  const addLift = (type: LiftType, c: number, minFloor: number) => {
    const l = makeLiftShaft(type, c, 2, minFloor, TOP);
    if (type !== "standard") l.autoSchedule = true;
    reserveLiftWell(l);
    lifts.push(l);
    return l;
  };
  TOWER_COLS.forEach((c0, t) => {
    // Tower 3 sits on top of the Bayfront MRT box, so its core starts at 0F.
    const base = t === 2 ? 0 : LOWEST;
    addLift("standard", c0, base);
    addLift("standard", c0 + 1, base);
    const exp = addLift("express", c0 + 2, t === 2 ? 0 : -1); // B1 · 0F · 5F · 10F · 14F · 15F
    exp.policy = "express_mall";
    addLift("service", c0 + 3, base);
  });

  // ---------------------------------------------------------------------------
  // B2 — Bayfront MRT platform (4×10×2), security, lower car park & ramp
  // ---------------------------------------------------------------------------
  place("metro", -2, 12, 0); // occupies cols 12..15 rows 0..9 on B2 AND B1
  run("corridor", -2, 3, 0, 11);
  for (const c of [2, 4, 5, 8, 10, 11]) place("corridor", -2, c, 2);
  place("toilet", -2, 2, 0, { rotation: 1 });
  place("security", -2, 4, 0);
  place("toilet", -2, 8, 0, { rotation: 1 });
  place("security", -2, 10, 0);
  place("security", -2, 0, 4);
  place("security", -2, 2, 4);
  place("housekeeping", -2, 4, 4);
  col("corridor", -2, 7, 4, 6); // pedestrian link down to the B2 car road
  run("carpark", -2, 6, 0, 6);
  run("road", -2, 7, 0, 7);
  place("car_ramp", -2, 8, 7, { rotation: 0 }); // low approach (7,7) B2 → high exit (10,7) B1
  run("carpark", -2, 8, 0, 7);

  // ---------------------------------------------------------------------------
  // B1 — MRT concourse link, West Gate car park (IN (0,5) / OUT (0,6))
  // ---------------------------------------------------------------------------
  run("corridor", -1, 3, 0, 11);
  run("corridor", -1, 1, 0, 11);
  for (const c of [4, 5, 10, 11]) place("corridor", -1, c, 2);
  place("toilet", -1, 0, 0);
  place("housekeeping", -1, 2, 0);
  place("hotel_counter", -1, 4, 0); // MRT-to-hotel transfer concierge
  place("toilet", -1, 6, 0);
  place("housekeeping", -1, 8, 0);
  place("toilet", -1, 10, 0);
  run("carpark", -1, 4, 0, 10);
  place("corridor", -1, 11, 4); // walkway from the concourse down to the car road
  run("road", -1, 5, 0, 11); // (0,5) = Car Park IN
  place("road", -1, 0, 6); // (0,6) = Car Park OUT
  run("carpark", -1, 6, 1, 10);
  col("road", -1, 11, 6, 8);
  run("carpark", -1, 7, 0, 7);
  place("road", -1, 10, 7); // high exit of the B2 ramp; (8..9,7) stay open above it
  run("road", -1, 8, 0, 10);
  run("carpark", -1, 9, 0, 11);

  // ---------------------------------------------------------------------------
  // 0F — The Shoppes ground level, Grand Hotel Atrium Lobby & waterfront show stage
  // ---------------------------------------------------------------------------
  place("hotel_counter", 0, 0, 0);
  place("hotel_counter", 0, 2, 0);
  place("toilet", 0, 4, 0);
  place("hotel_counter", 0, 6, 0);
  place("hotel_counter", 0, 8, 0);
  place("toilet", 0, 10, 0);
  place("housekeeping", 0, 12, 0);
  place("hotel_counter", 0, 14, 0);
  run("lobby", 0, 1, 0, 15);
  for (const c of [4, 5, 10, 11]) place("lobby", 0, c, 2);
  run("lobby", 0, 3, 0, 15);
  // Lobby connectors at cols 5 / 10 / 15 link the South entrance halls to the row-3 lift spine.
  place("museum", 0, 0, 4, { variant: 0 }); // ArtScience gallery wing
  place("mall", 0, 3, 4);
  col("lobby", 0, 5, 4, 5);
  place("mall", 0, 6, 4);
  place("foodcourt", 0, 8, 4, { variant: 0 });
  col("lobby", 0, 10, 4, 5);
  place("museum", 0, 11, 4, { variant: 1 });
  place("mall", 0, 14, 4);
  run("lobby", 0, 6, 0, 15);
  place("mall", 0, 0, 7);
  place("mall", 0, 2, 7);
  col("lobby", 0, 4, 7, 8);
  place("stage", 0, 5, 7); // 6×2 waterfront show plaza under the 2-storey atrium
  col("lobby", 0, 11, 7, 8);
  place("mall", 0, 12, 7);
  place("mall", 0, 14, 7);
  run("lobby", 0, 9, 0, 15); // South Main Entrance waterfront promenade

  // ---------------------------------------------------------------------------
  // 1F — Shoppes, Sky Cinema (3×2×2) & atrium void over the stage
  // ---------------------------------------------------------------------------
  place("toilet", 1, 0, 0);
  run("garden", 1, 0, 2, 3);
  place("housekeeping", 1, 4, 0);
  run("garden", 1, 0, 6, 9);
  place("toilet", 1, 10, 0);
  run("garden", 1, 0, 12, 13);
  place("hotel_counter", 1, 14, 0);
  run("corridor", 1, 1, 0, 15);
  for (const c of [4, 5, 10, 11]) place("corridor", 1, c, 2);
  run("corridor", 1, 3, 0, 15);
  place("cinema", 1, 0, 4); // 2F (0..2, 4..5) stays open above
  place("foodcourt", 1, 3, 4, { variant: 1 });
  place("mall", 1, 5, 4);
  place("foodcourt", 1, 7, 4, { variant: 2 });
  place("mall", 1, 9, 4);
  place("foodcourt", 1, 11, 4, { variant: 3 });
  place("mall", 1, 13, 4);
  col("corridor", 1, 15, 4, 5);
  run("corridor", 1, 6, 0, 15);
  place("mall", 1, 0, 7);
  place("foodcourt", 1, 2, 7, { variant: 0 });
  col("corridor", 1, 4, 7, 8);
  for (let c = 5; c <= 10; c++) for (let r = 7; r <= 8; r++) place("atrium", 1, c, r);
  col("corridor", 1, 11, 7, 8);
  place("mall", 1, 12, 7);
  place("foodcourt", 1, 14, 7, { variant: 1 });
  run("corridor", 1, 9, 0, 15);

  // ---------------------------------------------------------------------------
  // 2F — Shoppes mezzanine (cinema void, atrium void)
  // ---------------------------------------------------------------------------
  place("toilet", 2, 0, 0);
  run("garden", 2, 0, 2, 3);
  place("toilet", 2, 4, 0);
  run("garden", 2, 0, 6, 9);
  place("housekeeping", 2, 10, 0);
  run("garden", 2, 0, 12, 13);
  place("toilet", 2, 14, 0);
  run("corridor", 2, 1, 0, 15);
  for (const c of [4, 5, 10, 11]) place("corridor", 2, c, 2);
  run("corridor", 2, 3, 0, 15);
  // (0..2, 4..5) open — double-height Sky Cinema below
  place("hotel_restaurant", 2, 3, 4, { variant: 0 });
  place("mall", 2, 6, 4);
  place("foodcourt", 2, 8, 4, { variant: 2 });
  place("mall", 2, 10, 4);
  place("museum", 2, 12, 4, { variant: 2 });
  col("corridor", 2, 15, 4, 5);
  run("corridor", 2, 6, 0, 15);
  place("foodcourt", 2, 0, 7, { variant: 3 });
  place("mall", 2, 2, 7);
  col("corridor", 2, 4, 7, 8);
  for (let c = 5; c <= 10; c++) for (let r = 7; r <= 8; r++) place("atrium", 2, c, r);
  col("corridor", 2, 11, 7, 8);
  place("mall", 2, 12, 7);
  place("mall", 2, 14, 7);
  run("corridor", 2, 9, 0, 15);

  // ---------------------------------------------------------------------------
  // 3F–13F — Three freestanding hotel towers; cols 4..5 and 10..11 stay OPEN SKY
  // ---------------------------------------------------------------------------
  type Template = "hotel" | "suite" | "service" | "conference";
  const plan: Record<number, readonly [Template, Template, Template]> = {
    3: ["hotel", "hotel", "hotel"],
    4: ["hotel", "conference", "hotel"],
    5: ["service", "service", "service"], // sky lobby
    6: ["hotel", "hotel", "hotel"],
    7: ["conference", "hotel", "suite"],
    8: ["hotel", "hotel", "hotel"],
    9: ["hotel", "suite", "hotel"],
    10: ["service", "service", "service"], // sky lobby
    11: ["suite", "hotel", "conference"],
    12: ["suite", "suite", "suite"],
    13: ["hotel", "hotel", "hotel"],
  };
  for (let f = TOWER_FIRST; f <= TOWER_LAST; f++) {
    const skyLobby = f === 5 || f === 10;
    const walk: RoomType = skyLobby ? "lobby" : "corridor";
    TOWER_COLS.forEach((c0, t) => {
      const v = (f + t) % 4;
      run(walk, f, 3, c0, c0 + 3);
      // Every template keeps a West connector column (c0, rows 4..) linked to the row-3 spine.
      switch (plan[f][t]) {
        case "hotel":
          col(walk, f, c0, 4, 6);
          place("hotel", f, c0 + 1, 4, { variant: v });
          place("hotel_single", f, c0 + 3, 4, { rotation: 1 });
          run(walk, f, 6, c0 + 1, c0 + 3);
          place("hotel_single", f, c0, 7);
          place((f + t) % 3 === 0 ? "housekeeping" : "hotel_single", f, c0 + 2, 7);
          break;
        case "suite":
          col(walk, f, c0, 4, 7);
          place("residential", f, c0 + 1, 4, { variant: v });
          place("residential", f, c0 + 1, 6, { variant: (v + 2) % 4 });
          break;
        case "conference":
          col(walk, f, c0, 4, 7);
          place("conference", f, c0 + 1, 4);
          col(walk, f, c0 + 1, 6, 7);
          place("gym", f, c0 + 2, 6);
          break;
        case "service":
          col(walk, f, c0, 4, 7);
          place("security", f, c0 + 1, 4);
          place((f + t) % 2 === 0 ? "toilet" : "housekeeping", f, c0 + 3, 4, { rotation: 1 });
          col(walk, f, c0 + 1, 6, 7);
          place("gym", f, c0 + 2, 6);
          break;
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 14F — Sands SkyPark boat deck (lower level): promenade, Cé La Vi, event stage
  // ---------------------------------------------------------------------------
  for (const c of [4, 5, 10, 11]) place("garden", 14, c, 2);
  run("lobby", 14, 3, 0, 15);
  place("hotel_restaurant", 14, 0, 4, { variant: 3 }); // Cé La Vi
  col("lobby", 14, 3, 4, 5);
  place("conference", 14, 4, 4);
  place("hotel_restaurant", 14, 7, 4, { variant: 1 });
  place("gym", 14, 10, 4);
  col("lobby", 14, 12, 4, 5);
  place("conference", 14, 13, 4);
  for (let c = 0; c <= 4; c++) col("garden", 14, c, 6, 7);
  place("stage", 14, 5, 6); // rooftop event deck
  for (let c = 11; c <= 15; c++) col("garden", 14, c, 6, 7);

  // ---------------------------------------------------------------------------
  // 15F — Open-air SkyPark: infinity pools, palm promenades, sky dining & helipad
  // ---------------------------------------------------------------------------
  for (const c of [4, 5, 10, 11]) place("garden", 15, c, 2);
  run("garden", 15, 3, 0, 15);
  place("pool", 15, 0, 4);
  col("garden", 15, 3, 4, 5);
  place("pool", 15, 4, 4);
  place("pool", 15, 7, 4);
  place("hotel_restaurant", 15, 10, 4, { variant: 2 });
  run("garden", 15, 4, 13, 15);
  place("helipad", 15, 13, 5); // cols 13..15 rows 5..7
  run("garden", 15, 6, 0, 12);
  run("garden", 15, 7, 0, 3);
  place("toilet", 15, 4, 7);
  run("garden", 15, 7, 6, 12);

  for (const ramp of rooms) {
    if (ramp.type === "car_ramp" && ramp.width >= ramp.depth && ramp.facing !== "w") ramp.facing = "e";
  }
  rooms = updateRoomConnectivity(rooms, lifts, PLOT);
  const banked = assignLiftBanks(lifts);

  // ---------------------------------------------------------------------------
  // Initial guests, staff & cars
  // ---------------------------------------------------------------------------
  const people: PersonAgent[] = [];
  const cars: CarAgent[] = [];
  const lobby =
    getMainEntranceLobby(rooms) ??
    rooms.find((r) => r.floor === 0 && r.type === "lobby" && r.connected);

  const byType = new Map<RoomType, RoomInstance[]>();
  for (const r of rooms) {
    if (!r.connected) continue;
    const list = byType.get(r.type) ?? [];
    list.push(r);
    byType.set(r.type, list);
  }

  if (lobby) {
    const mix: ReadonlyArray<readonly [PersonRole, RoomType]> = [
      ["shopper", "mall"],
      ["shopper", "foodcourt"],
      ["vip", "hotel"],
      ["shopper", "museum"],
      ["worker", "conference"],
      ["resident", "residential"],
      ["shopper", "cinema"],
      ["vip", "pool"],
      ["shopper", "hotel_restaurant"],
      ["shopper", "stage"],
      ["vip", "hotel_single"],
      ["shopper", "gym"],
      ["shopper", "mall"],
      ["worker", "hotel_counter"],
      ["vip", "helipad"],
      ["resident", "residential"],
    ];
    const cursor = new Map<RoomType, number>();
    for (let i = 0; people.length < 36 && i < 120; i++) {
      const [role, type] = mix[i % mix.length];
      const list = byType.get(type);
      if (!list?.length) continue;
      const idx = cursor.get(type) ?? 0;
      cursor.set(type, idx + 1);
      const p = makePerson(role, lobby, list[(idx * 3) % list.length], rooms, banked);
      if (p) people.push(p);
    }
    const posts = byType.get("security") ?? [];
    const patrol = [...(byType.get("hotel") ?? []), ...(byType.get("mall") ?? [])];
    for (let i = 0; i < 2 && patrol.length; i++) {
      const start = posts[i % Math.max(1, posts.length)] ?? lobby;
      const guard = makePerson("security_guard", start, patrol[(i * 7) % patrol.length], rooms, banked);
      if (guard) people.push(guard);
    }
    const cleanTargets = [...(byType.get("toilet") ?? []), ...(byType.get("foodcourt") ?? [])];
    for (let i = 0; i < 2 && cleanTargets.length; i++) {
      const cleaner = makePerson("cleaner", lobby, cleanTargets[(i * 5) % cleanTargets.length], rooms, banked);
      if (cleaner) people.push(cleaner);
    }
  }

  const bays = rooms.filter((r) => r.type === "carpark" && r.connected && r.floor === -1);
  const palette = ["#b91c1c", "#0f172a", "#facc15"];
  const styles: CarAgent["style"][] = ["sedan", "van", "taxi"];
  for (let i = 0; i < Math.min(3, bays.length); i++) {
    const bay = bays[(i * 4) % bays.length];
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
  const stars = 5;
  const metrics = computeMetrics(rooms, banked, people, cars, undefined, timeMinutes, 1, stars);
  return {
    funds: 260000,
    day: 1,
    timeMinutes,
    stars,
    sandboxMode: false,
    plotBounds: { ...PLOT },
    rooms,
    lifts: banked,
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
        "Welcome to Marina Bay Sands! Three freestanding hotel towers rise from The Shoppes podium and the Bayfront MRT, crowned by the 16-tile SkyPark boat deck — ride the express lifts to the 5F / 10F sky lobbies and the 15F infinity pools!",
        "歡迎來到濱海灣金沙！三座獨立飯店塔樓自金沙購物中心與海灣舫捷運站拔地而起，頂端以橫跨 16 格的空中花園船型平台相連——搭乘高速電梯直達 5F／10F 空中大廳與 15F 無邊際泳池！",
      ),
    ],
  };
}
