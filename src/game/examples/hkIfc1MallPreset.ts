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
 * Hong Kong One IFC (IFC 1) & ifc mall — Central Waterfront · 23 levels (B2–20F).
 *
 * Plot 16×10. The facade is the occupied tiles only:
 *   B2–B1  Hong Kong Station (4×10×2 metro, cols 12–15) + west car park.
 *          B1 West Gate IN (0,5) / OUT (0,6). East ramp on B2 at (8,7).
 *   0F–3F  Full ifc mall podium. 0F oval stage (cols 6–11, rows 6–7) under a
 *          3-storey atrium void on 1F–3F. PALACE ifc cinema (3×2×2) on 1F.
 *          3F east roof is the Level-4 podium lawn.
 *   4F–16F One IFC shaft, west wing only (cols 0–6, rows 1–7). Sky lobbies 5/10/15.
 *   17F–18F Crown shoulder (cols 1–5, rows 2–6): offices, dining, gym, terraces.
 *   19F–20F Pinnacle (cols 1–5, rows 2–5). Express continues alone to the 20F
 *          helipad; the other shafts stop at 19F so the pad can sit in the crown.
 *
 * Lift doors face north onto row 2, so the 4-row pinnacle can hold real rooms
 * south of the core. Mall shuttles (cols 9–10) run 0F–3F only.
 */
const PLOT: PlotBounds = { minCol: 0, maxCol: 15, minRow: 0, maxRow: 9 };
const LOWEST = -2;
const TOP = 20;

type Rotation = 0 | 1 | 2 | 3;

export function createHkIfc1MallTowerState(): PresetTowerState {
  let rooms: RoomInstance[] = [];
  const occupied = new Map<string, string>();
  const clearance = new Map<string, string>();

  const reserveLiftWell = (lift: LiftShaft) => {
    for (let f = lift.minFloor; f <= lift.maxFloor; f++) {
      const k = cellKey(f, lift.col, lift.row);
      if (occupied.has(k)) throw new Error(`[IFC] lift ${lift.type} overlaps ${occupied.get(k)} at ${k}`);
      if (clearance.has(k)) throw new Error(`[IFC] lift ${lift.type} blocks riser clearance at ${k}`);
      occupied.set(k, `lift:${lift.type}`);
    }
  };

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
    const def = ROOM_DEFS[type];
    if (
      r.col < PLOT.minCol ||
      r.row < PLOT.minRow ||
      r.col + r.width - 1 > PLOT.maxCol ||
      r.row + r.depth - 1 > PLOT.maxRow ||
      floor < Math.max(LOWEST, def.minFloor) ||
      floor > Math.min(TOP, def.maxFloor)
    ) {
      throw new Error(`[IFC] ${label} is outside the plot or the room's floor range`);
    }
    const rises =
      type === "stairs" ||
      type === "car_ramp" ||
      (r.heightFloors ?? def.heightFloors ?? 1) >= 2;
    for (let c = r.col; c < r.col + r.width; c++) {
      for (let rr = r.row; rr < r.row + r.depth; rr++) {
        const k = cellKey(floor, c, rr);
        if (occupied.has(k)) throw new Error(`[IFC] ${label} overlaps ${occupied.get(k)} at ${k}`);
        if (clearance.has(k)) throw new Error(`[IFC] ${label} blocks clearance of ${clearance.get(k)} at ${k}`);
        if (rises && occupied.has(cellKey(floor + 1, c, rr))) {
          throw new Error(`[IFC] ${label} needs ${cellKey(floor + 1, c, rr)} empty`);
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

  // Core doors face north (row 2) so 19F–20F can hold rooms on rows 4–5.
  const lifts: LiftShaft[] = [];
  const addLift = (type: LiftType, c: number, row: number, minFloor: number, maxFloor: number) => {
    const l = makeLiftShaft(type, c, row, minFloor, maxFloor);
    l.doorFacing = "n";
    l.autoSchedule = true;
    reserveLiftWell(l);
    lifts.push(l);
    return l;
  };
  addLift("service", 1, 3, LOWEST, 19);
  addLift("standard", 2, 3, LOWEST, 19);
  addLift("standard", 3, 3, LOWEST, 19);
  const express = addLift("express", 4, 3, LOWEST, TOP);
  express.policy = "express_mall";
  addLift("standard", 9, 3, 0, 3);
  addLift("standard", 10, 3, 0, 3);

  // -------------------------------------------------------------------------
  // B2 — Hong Kong Station platform, concourse link, lower garage + ramp
  // -------------------------------------------------------------------------
  place("metro", -2, 12, 0);
  run("corridor", -2, 2, 0, 11);
  for (const c of [0, 5, 6, 7, 8, 9, 10, 11]) place("corridor", -2, c, 3);
  run("corridor", -2, 4, 0, 11);
  place("security", -2, 0, 0);
  place("security", -2, 2, 0);
  place("toilet", -2, 4, 1);
  place("housekeeping", -2, 6, 1);
  place("toilet", -2, 8, 1);
  place("housekeeping", -2, 10, 1);
  run("carpark", -2, 5, 0, 11);
  run("road", -2, 6, 0, 11);
  run("road", -2, 7, 0, 7);
  place("car_ramp", -2, 8, 7);
  run("road", -2, 8, 0, 11);
  run("carpark", -2, 9, 0, 11);

  // -------------------------------------------------------------------------
  // B1 — Station concourse (cols 12–15 stay open above the metro) + West Gate
  // -------------------------------------------------------------------------
  run("corridor", -1, 2, 0, 11);
  for (const c of [0, 5, 6, 7, 8, 9, 10, 11]) place("corridor", -1, c, 3);
  run("corridor", -1, 4, 0, 11);
  place("security", -1, 0, 0);
  place("toilet", -1, 2, 1);
  place("housekeeping", -1, 4, 1);
  place("toilet", -1, 6, 1);
  place("security", -1, 8, 0);
  place("toilet", -1, 10, 1);
  run("road", -1, 5, 0, 11);
  run("road", -1, 6, 0, 11);
  for (let c = 1; c <= 7; c++) place("carpark", -1, c, 7);
  place("road", -1, 10, 7);
  place("road", -1, 11, 7);
  run("road", -1, 8, 0, 11);
  run("carpark", -1, 9, 0, 11);

  // -------------------------------------------------------------------------
  // 0F — ifc mall ground: flagship shops, oval stage, south entrance
  // -------------------------------------------------------------------------
  place("mall", 0, 0, 0, { variant: 0 });
  place("mall", 0, 2, 0, { variant: 1 });
  place("mall", 0, 4, 0, { variant: 2 });
  place("mall", 0, 6, 0, { variant: 3 });
  place("foodcourt", 0, 8, 0, { variant: 0 });
  place("mall", 0, 10, 0, { variant: 0 });
  place("mall", 0, 12, 0, { variant: 1 });
  place("hotel_counter", 0, 14, 0);
  place("lobby", 0, 14, 1);
  place("lobby", 0, 15, 1);
  run("lobby", 0, 2, 0, 15);
  for (const c of [0, 5, 6, 7, 8, 11, 12, 15]) place("lobby", 0, c, 3);
  place("toilet", 0, 13, 3);
  run("lobby", 0, 4, 0, 15);
  run("lobby", 0, 5, 0, 15);
  place("mall", 0, 0, 6, { variant: 2 });
  place("mall", 0, 2, 6, { variant: 3 });
  place("foodcourt", 0, 4, 6, { variant: 1 });
  place("stage", 0, 6, 6);
  col("lobby", 0, 12, 6, 7);
  place("mall", 0, 13, 6, { variant: 0 });
  col("lobby", 0, 15, 6, 7);
  run("lobby", 0, 8, 0, 15);
  run("lobby", 0, 9, 0, 15);

  // -------------------------------------------------------------------------
  // 1F — PALACE ifc cinema, galleries, atrium void over the stage
  // -------------------------------------------------------------------------
  place("museum", 1, 0, 0, { variant: 0 });
  place("mall", 1, 3, 0, { variant: 1 });
  place("foodcourt", 1, 5, 0, { variant: 2 });
  place("mall", 1, 7, 0, { variant: 2 });
  place("mall", 1, 9, 0, { variant: 3 });
  place("mall", 1, 11, 0, { variant: 0 });
  place("foodcourt", 1, 13, 0, { variant: 3 });
  col("corridor", 1, 15, 0, 1);
  run("corridor", 1, 2, 0, 15);
  for (const c of [0, 5, 8, 11, 12, 13, 14, 15]) place("corridor", 1, c, 3);
  place("toilet", 1, 6, 3);
  run("corridor", 1, 4, 0, 15);
  run("corridor", 1, 5, 0, 15);
  place("mall", 1, 0, 6, { variant: 1 });
  place("foodcourt", 1, 2, 6, { variant: 0 });
  col("corridor", 1, 4, 6, 7);
  col("corridor", 1, 5, 6, 7);
  for (let c = 6; c <= 11; c++) for (let r = 6; r <= 7; r++) place("atrium", 1, c, r);
  run("corridor", 1, 6, 12, 15);
  run("corridor", 1, 7, 12, 15);
  run("corridor", 1, 8, 0, 12);
  run("corridor", 1, 9, 0, 12);
  place("cinema", 1, 13, 8);

  // -------------------------------------------------------------------------
  // 2F — mezzanine galleries. Cinema volume (cols 13–15, rows 8–9) stays open.
  // -------------------------------------------------------------------------
  place("mall", 2, 0, 0, { variant: 2 });
  place("mall", 2, 2, 0, { variant: 3 });
  place("foodcourt", 2, 4, 0, { variant: 1 });
  place("mall", 2, 6, 0, { variant: 0 });
  place("mall", 2, 8, 0, { variant: 1 });
  place("foodcourt", 2, 10, 0, { variant: 2 });
  place("mall", 2, 12, 0, { variant: 2 });
  place("toilet", 2, 14, 0);
  place("corridor", 2, 14, 1);
  place("corridor", 2, 15, 1);
  run("corridor", 2, 2, 0, 15);
  for (const c of [0, 5, 6, 7, 8, 11, 12, 15]) place("corridor", 2, c, 3);
  place("toilet", 2, 13, 3);
  run("corridor", 2, 4, 0, 15);
  run("corridor", 2, 5, 0, 15);
  place("mall", 2, 0, 6, { variant: 3 });
  place("foodcourt", 2, 2, 6, { variant: 3 });
  col("corridor", 2, 4, 6, 7);
  col("corridor", 2, 5, 6, 7);
  for (let c = 6; c <= 11; c++) for (let r = 6; r <= 7; r++) place("atrium", 2, c, r);
  col("corridor", 2, 12, 6, 7);
  place("mall", 2, 13, 6, { variant: 1 });
  col("corridor", 2, 15, 6, 7);
  run("corridor", 2, 8, 0, 12);
  run("corridor", 2, 9, 0, 12);

  // -------------------------------------------------------------------------
  // 3F — upper galleries + east podium roof garden, atrium still open
  // -------------------------------------------------------------------------
  place("museum", 3, 0, 0, { variant: 1 });
  place("mall", 3, 3, 0, { variant: 2 });
  place("foodcourt", 3, 5, 0, { variant: 0 });
  col("corridor", 3, 7, 0, 1);
  for (let c = 8; c <= 15; c++) for (let r = 0; r <= 1; r++) place("garden", 3, c, r);
  run("corridor", 3, 2, 0, 7);
  run("garden", 3, 2, 8, 15);
  for (const c of [0, 5, 6, 7]) place("corridor", 3, c, 3);
  for (const c of [8, 11, 12, 13, 14, 15]) place("garden", 3, c, 3);
  run("corridor", 3, 4, 0, 7);
  run("garden", 3, 4, 8, 15);
  run("corridor", 3, 5, 0, 7);
  run("garden", 3, 5, 8, 15);
  place("mall", 3, 0, 6, { variant: 0 });
  place("mall", 3, 2, 6, { variant: 3 });
  col("corridor", 3, 4, 6, 7);
  col("corridor", 3, 5, 6, 7);
  for (let c = 6; c <= 11; c++) for (let r = 6; r <= 7; r++) place("atrium", 3, c, r);
  for (let c = 12; c <= 15; c++) for (let r = 6; r <= 7; r++) place("garden", 3, c, r);
  for (let r = 8; r <= 9; r++) {
    run("corridor", 3, r, 0, 5);
    run("garden", 3, r, 6, 15);
  }

  // -------------------------------------------------------------------------
  // 4F–16F — One IFC financial shaft (cols 0–6, rows 1–7). Cols 7–15 are sky.
  // -------------------------------------------------------------------------
  const shaftSpine = (floor: number, walk: RoomType) => {
    run(walk, floor, 1, 0, 6);
    run(walk, floor, 2, 0, 6);
    for (const c of [0, 5, 6]) place(walk, floor, c, 3);
    run(walk, floor, 4, 0, 6);
  };
  const southEdge = (floor: number, walk: RoomType) => {
    col(walk, floor, 6, 5, 7);
    run(walk, floor, 7, 2, 5);
    place("toilet", floor, 0, 7);
  };

  for (let f = 4; f <= 16; f++) {
    const sky = f === 5 || f === 10 || f === 15;
    const walk: RoomType = sky ? "lobby" : "corridor";
    shaftSpine(f, walk);
    if (sky) {
      place("security", f, 0, 5);
      place("medical", f, 2, 5);
      place("hotel", f, 4, 5, { variant: f % 4 });
      col(walk, f, 6, 5, 7);
      run(walk, f, 7, 0, 5);
    } else if (f === 6) {
      place("conference", f, 0, 5);
      place("hotel", f, 3, 5, { variant: 1 });
      place("medical", f, 5, 5);
    } else if (f === 8 || f === 12 || f === 16) {
      place("commercial", f, 0, 5, { variant: f % 4 });
      place("conference", f, 3, 5);
      southEdge(f, walk);
    } else if (f === 9) {
      place("commercial", f, 0, 5, { variant: 2 });
      place("hotel", f, 3, 5, { variant: 2 });
      place("housekeeping", f, 5, 5);
    } else if (f === 13) {
      place("commercial", f, 0, 5, { variant: 3 });
      place("hotel", f, 3, 5, { variant: 3 });
      place("security", f, 5, 5);
    } else {
      place("commercial", f, 0, 5, { variant: 0 });
      place("commercial", f, 3, 5, { variant: 1 });
      southEdge(f, walk);
    }
  }

  // -------------------------------------------------------------------------
  // 17F–18F — stepped shoulder, Victoria Harbour terraces on the north edge
  // -------------------------------------------------------------------------
  for (const f of [17, 18]) {
    run("garden", f, 2, 1, 5);
    place("garden", f, 5, 3);
    run("corridor", f, 4, 1, 5);
  }
  place("commercial", 17, 1, 5, { variant: 0 });
  place("garden", 17, 4, 5);
  place("garden", 17, 5, 5);
  place("garden", 17, 4, 6);
  place("garden", 17, 5, 6);
  place("gym", 18, 1, 5);
  place("hotel_restaurant", 18, 3, 5, { variant: 0 });

  // -------------------------------------------------------------------------
  // 19F — executive dining lounge. All four core shafts still arrive here.
  // -------------------------------------------------------------------------
  run("garden", 19, 2, 1, 5);
  place("garden", 19, 5, 3);
  place("hotel_restaurant", 19, 1, 4, { variant: 1 });
  place("garden", 19, 4, 4);
  place("garden", 19, 5, 4);
  place("garden", 19, 4, 5);
  place("garden", 19, 5, 5);

  // -------------------------------------------------------------------------
  // 20F — luminous crown. Express only; helipad occupies the other shaft cells.
  // -------------------------------------------------------------------------
  run("garden", 20, 2, 1, 5);
  place("helipad", 20, 1, 3);
  place("garden", 20, 5, 3);
  place("gym", 20, 4, 4);

  for (const ramp of rooms) {
    if (ramp.type === "car_ramp" && ramp.width >= ramp.depth && ramp.facing !== "w") ramp.facing = "e";
  }
  rooms = updateRoomConnectivity(rooms, lifts, PLOT);
  const banked = assignLiftBanks(lifts);

  const people: PersonAgent[] = [];
  const cars: CarAgent[] = [];
  const lobby = getMainEntranceLobby(rooms);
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
      ["worker", "commercial"],
      ["vip", "hotel"],
      ["shopper", "museum"],
      ["worker", "conference"],
      ["shopper", "cinema"],
      ["shopper", "stage"],
      ["vip", "hotel_restaurant"],
      ["shopper", "gym"],
      ["vip", "helipad"],
      ["worker", "hotel_counter"],
      ["shopper", "mall"],
      ["shopper", "foodcourt"],
      ["worker", "commercial"],
      ["vip", "hotel"],
    ];
    const cursor = new Map<RoomType, number>();
    for (let i = 0; people.length < 36 && i < 160; i++) {
      const [role, type] = mix[i % mix.length];
      const list = byType.get(type);
      if (!list?.length) continue;
      const idx = cursor.get(type) ?? 0;
      cursor.set(type, idx + 1);
      const person = makePerson(role, lobby, list[(idx * 3) % list.length], rooms, banked);
      if (person) people.push(person);
    }
    const posts = byType.get("security") ?? [];
    const patrol = [...(byType.get("mall") ?? []), ...(byType.get("commercial") ?? [])];
    for (let i = 0; i < 2 && patrol.length; i++) {
      const start = posts[i % Math.max(1, posts.length)] ?? lobby;
      const guard = makePerson("security_guard", start, patrol[(i * 5) % patrol.length], rooms, banked);
      if (guard) people.push(guard);
    }
    const cleanTargets = byType.get("toilet") ?? [];
    for (let i = 0; i < 2 && cleanTargets.length; i++) {
      const cleaner = makePerson("cleaner", lobby, cleanTargets[(i * 4) % cleanTargets.length], rooms, banked);
      if (cleaner) people.push(cleaner);
    }
  }

  const bays = rooms.filter((r) => r.type === "carpark" && r.connected && r.floor === -1);
  const palette = ["#dc2626", "#0f172a", "#e2e8f0"];
  const styles: CarAgent["style"][] = ["taxi", "sedan", "van"];
  for (let i = 0; i < Math.min(3, bays.length); i++) {
    const bay = bays[(i * 5 + 2) % bays.length];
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
        "Welcome to Hong Kong One IFC & ifc mall! A 4-storey harbourfront podium wraps an oval atrium over the live stage, and the sculpted One IFC tower rises from the west wing — express lifts call at the 5F, 10F and 15F sky lobbies on the way to the crown helipad.",
        "歡迎來到香港國際金融中心一期及 ifc mall！四層海濱商場以橢圓中庭俯瞰演藝舞台，國金一期自西翼拔地而起——高速電梯停靠 5F、10F、15F 空中大廳，直達冠頂停機坪。",
      ),
    ],
  };
}
