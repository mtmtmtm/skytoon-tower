import {
  B1_CAR_GATE_ROW,
  dirToDelta,
  GRID_COLS,
  GRID_ROWS,
  INITIAL_PLOT_BOUNDS,
  isExpressStopFloor,
  isHotelFacilityType,
  isHotelRoomType,
  ROOM_DEFS,
} from "./constants";
import type {
  CardinalDir,
  LiftShaft,
  PlotBounds,
  RoomInstance,
  RoomType,
  RouteStep,
  SynergyTag,
} from "./types";

export interface Cell {
  floor: number;
  col: number;
  row: number;
}

export const cellKey = (floor: number, col: number, row: number) =>
  `${floor}:${col}:${row}`;

export function roomContains(
  room: RoomInstance,
  floor: number,
  col: number,
  row: number,
): boolean {
  return (
    room.floor === floor &&
    col >= room.col - 0.49 &&
    col < room.col + room.width - 0.49 &&
    row >= room.row - 0.49 &&
    row < room.row + room.depth - 0.49
  );
}

export function getSkyLobbyFloors(rooms: RoomInstance[]): Set<number> {
  const floors = new Set<number>();
  for (const r of rooms) {
    if (r.type === "lobby" && r.floor > 0) {
      floors.add(r.floor);
    }
  }
  return floors;
}

export function doesLiftServeFloor(
  shaft: LiftShaft,
  floor: number,
  skyLobbyFloors?: Set<number>,
): boolean {
  if (floor < shaft.minFloor || floor > shaft.maxFloor) return false;
  if (
    shaft.type === "express" &&
    !isExpressStopFloor(shaft, floor, skyLobbyFloors)
  ) {
    return false;
  }

  const zone = shaft.zoneMode ?? "all";
  if (zone === "all") return true;
  if (floor <= 0) return true; // All zones always connect to Basement & Ground Lobby

  const topPositive = Math.max(1, shaft.maxFloor);
  const midFloor = Math.max(1, Math.ceil(topPositive / 2));

  if (zone === "low") return floor <= midFloor;
  if (zone === "high") return floor >= midFloor || floor === shaft.maxFloor;
  if (zone === "odd") return floor % 2 !== 0 || floor === shaft.maxFloor;
  if (zone === "even") return floor % 2 === 0 || floor === shaft.maxFloor;
  return true;
}

export function getLiftServedFloors(
  shaft: LiftShaft,
  skyLobbyFloors?: Set<number>,
): number[] {
  return Array.from(
    { length: shaft.maxFloor - shaft.minFloor + 1 },
    (_, i) => shaft.minFloor + i,
  ).filter((f) => doesLiftServeFloor(shaft, f, skyLobbyFloors));
}

export function getLiftDoorCell(shaft: LiftShaft, floor: number): Cell {
  const d = dirToDelta(shaft.doorFacing);
  return { floor, col: shaft.col + d.dCol, row: shaft.row + d.dRow };
}

/**
 * Groups orthogonally adjacent lift wells of the same type into coordinated Lift Banks
 * (Bank A, Bank B, ...) so side-by-side wells share hall calls like a real skyscraper core.
 */
export function assignLiftBanks(lifts: LiftShaft[]): LiftShaft[] {
  const visited = new Set<string>();
  const bankById = new Map<string, string>();
  let bankIndex = 0;

  const sorted = [...lifts].sort((a, b) => a.col - b.col || a.row - b.row);

  for (const start of sorted) {
    if (visited.has(start.id)) continue;
    const bankLabel = `Bank ${String.fromCharCode(65 + (bankIndex % 26))}`;
    bankIndex++;

    const queue = [start];
    visited.add(start.id);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      bankById.set(curr.id, bankLabel);
      for (const other of sorted) {
        if (visited.has(other.id)) continue;
        if (other.type !== curr.type) continue;
        const manhattan =
          Math.abs(other.col - curr.col) + Math.abs(other.row - curr.row);
        if (manhattan === 1) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }
  }

  return lifts.map((l) => ({
    ...l,
    bankId: bankById.get(l.id) ?? "Bank A",
    zoneMode: l.zoneMode ?? "all",
    autoSchedule: l.autoSchedule ?? false,
    utilizationPct: l.utilizationPct ?? 0,
  }));
}

export function getWalkableCells(rooms: RoomInstance[]): Map<string, Cell> {
  const cells = new Map<string, Cell>();
  for (const r of rooms)
    if (ROOM_DEFS[r.type].walkable) {
      for (let col = r.col; col < r.col + r.width; col++)
        for (let row = r.row; row < r.row + r.depth; row++)
          cells.set(cellKey(r.floor, col, row), { floor: r.floor, col, row });
    }
  return cells;
}

/**
 * Finds all basement `road` cells connected to the real B1 West Car Entrance/Exit portal
 * at `(floor: -1, col: plotBounds.minCol, row: B1_CAR_GATE_ROW)`.
 * Also allows a connected B1 road cell to feed a B2 road cell directly beneath it (ramp link).
 */
export function getConnectedRoadCells(
  rooms: RoomInstance[],
  plotBounds: PlotBounds = INITIAL_PLOT_BOUNDS,
): Set<string> {
  const roadSet = new Map<string, Cell>();
  const rampCells = new Set<string>();
  for (const r of rooms) {
    if (r.type !== "road" && r.type !== "car_ramp") continue;
    for (let c = r.col; c < r.col + r.width; c++) {
      for (let row = r.row; row < r.row + r.depth; row++) {
        roadSet.set(cellKey(r.floor, c, row), { floor: r.floor, col: c, row });
        if (r.type === "car_ramp") {
          rampCells.add(cellKey(r.floor, c, row));
          // The 2×1 uphill/downhill ramp on B2 rises right up into B1 above its footprint!
          roadSet.set(cellKey(r.floor + 1, c, row), { floor: r.floor + 1, col: c, row });
          rampCells.add(cellKey(r.floor + 1, c, row));
        }
      }
    }
  }
  const gateKey = cellKey(-1, plotBounds.minCol, B1_CAR_GATE_ROW);
  const connected = new Set<string>();
  if (!roadSet.has(gateKey)) return connected;

  connected.add(gateKey);
  const queue: Cell[] = [roadSet.get(gateKey)!];
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    const curKey = cellKey(cur.floor, cur.col, cur.row);
    const neighbors: Cell[] = [
      { floor: cur.floor, col: cur.col + 1, row: cur.row },
      { floor: cur.floor, col: cur.col - 1, row: cur.row },
      { floor: cur.floor, col: cur.col, row: cur.row + 1 },
      { floor: cur.floor, col: cur.col, row: cur.row - 1 },
    ];
    // Connect B1 <-> B2 via 2x1 car_ramp (or stacked road fallback)
    if (cur.floor === -1 && (rampCells.has(curKey) || roadSet.has(cellKey(-2, cur.col, cur.row)))) {
      neighbors.push({ floor: -2, col: cur.col, row: cur.row });
    } else if (cur.floor === -2 && (rampCells.has(curKey) || roadSet.has(cellKey(-1, cur.col, cur.row)))) {
      neighbors.push({ floor: -1, col: cur.col, row: cur.row });
    }
    for (const n of neighbors) {
      const k = cellKey(n.floor, n.col, n.row);
      if (roadSet.has(k) && !connected.has(k)) {
        connected.add(k);
        queue.push(n);
      }
    }
  }
  return connected;
}

/**
 * Computes a tile-by-tile 2D BFS road route for a car from the B1 West Car Entrance
 * `(floor: -1, col: plotBounds.minCol, row: B1_CAR_GATE_ROW)` along connected `road` tiles
 * to the `road` adjacent to `targetCarPark`, finishing inside the 1×1 car park bay.
 */
export function computeCarRoadPath(
  targetCarPark: RoomInstance,
  rooms: RoomInstance[],
  plotBounds: PlotBounds = INITIAL_PLOT_BOUNDS,
): Cell[] | null {
  const connectedRoads = getConnectedRoadCells(rooms, plotBounds);
  const start: Cell = { floor: -1, col: plotBounds.minCol, row: B1_CAR_GATE_ROW };
  const startKey = cellKey(start.floor, start.col, start.row);
  if (!connectedRoads.has(startKey)) return null;

  // Adjacent road cells touching this 1×1 car park bay
  const goalKeys = new Set<string>();
  for (const [dc, dr] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const k = cellKey(targetCarPark.floor, targetCarPark.col + dc, targetCarPark.row + dr);
    if (connectedRoads.has(k)) goalKeys.add(k);
  }
  if (goalKeys.size === 0) return null;

  const prev = new Map<string, { from: string | null; cell: Cell }>();
  prev.set(startKey, { from: null, cell: start });
  const queue: Cell[] = [start];
  let hitKey: string | null = null;

  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    const curKey = cellKey(cur.floor, cur.col, cur.row);
    if (goalKeys.has(curKey)) {
      hitKey = curKey;
      break;
    }
    const neighbors: Cell[] = [
      { floor: cur.floor, col: cur.col + 1, row: cur.row },
      { floor: cur.floor, col: cur.col - 1, row: cur.row },
      { floor: cur.floor, col: cur.col, row: cur.row + 1 },
      { floor: cur.floor, col: cur.col, row: cur.row - 1 },
    ];
    if (cur.floor === -1) neighbors.push({ floor: -2, col: cur.col, row: cur.row });
    else if (cur.floor === -2) neighbors.push({ floor: -1, col: cur.col, row: cur.row });

    for (const n of neighbors) {
      const nk = cellKey(n.floor, n.col, n.row);
      if (connectedRoads.has(nk) && !prev.has(nk)) {
        prev.set(nk, { from: curKey, cell: n });
        queue.push(n);
      }
    }
  }
  if (!hitKey) return null;

  const path: Cell[] = [];
  let k: string | null = hitKey;
  while (k) {
    const entry: { from: string | null; cell: Cell } = prev.get(k)!;
    path.push(entry.cell);
    k = entry.from;
  }
  path.reverse();
  path.push({ floor: targetCarPark.floor, col: targetCarPark.col, row: targetCarPark.row });
  return path;
}

export function getRoomDoor(
  room: RoomInstance,
  rooms: RoomInstance[],
  facing: CardinalDir = room.facing,
): Cell | null {
  const cells = getWalkableCells(rooms);
  const roadOnly = room.type === "carpark";
  const roadSet = roadOnly
    ? new Set(
        rooms
          .filter((r) => (r.type === "road" || r.type === "car_ramp") && r.floor === room.floor)
          .flatMap((r) => {
            const ks: string[] = [];
            for (let c = r.col; c < r.col + r.width; c++) {
              for (let row = r.row; row < r.row + r.depth; row++) {
                ks.push(cellKey(r.floor, c, row));
              }
            }
            return ks;
          }),
      )
    : null;
  const candidates: Cell[] = [];
  if (facing === "n" || facing === "s")
    for (let c = room.col; c < room.col + room.width; c++)
      candidates.push({
        floor: room.floor,
        col: c,
        row: facing === "n" ? room.row - 1 : room.row + room.depth,
      });
  else
    for (let r = room.row; r < room.row + room.depth; r++)
      candidates.push({
        floor: room.floor,
        col: facing === "w" ? room.col - 1 : room.col + room.width,
        row: r,
      });
  return (
    candidates.find((c) => {
      const k = cellKey(c.floor, c.col, c.row);
      return roadSet ? roadSet.has(k) : cells.has(k);
    }) ?? null
  );
}

export function chooseRoomFacing(
  room: RoomInstance,
  rooms: RoomInstance[],
): CardinalDir {
  if (room.type === "door") return room.facing;
  const dirs: CardinalDir[] = [room.facing, "s", "n", "e", "w"];
  if (room.type === "stairs") {
    const upperStub: RoomInstance = { ...room, floor: room.floor + 1 };
    // U-shaped switchback: prefer an orientation where lower entry AND same-side upper exit (dir) both have walkable tiles
    const fullMatch = dirs.find(
      (dir) =>
        getRoomDoor(room, rooms, dir) &&
        getRoomDoor(upperStub, rooms, dir),
    );
    if (fullMatch) return fullMatch;
  }
  return dirs.find((dir) => getRoomDoor(room, rooms, dir)) ?? room.facing;
}

/**
 * Finds the walkable corridor/lobby landing on the floor ABOVE a stair (stair.floor + 1).
 * Stairs are U-shaped switchbacks: entered from `stair.facing` (e.g. South), they climb to a mid landing,
 * turn 180° and arrive on the SAME side `stair.facing` (e.g. South) on `stair.floor + 1`.
 */
export function getStairUpperLanding(
  stair: RoomInstance,
  rooms: RoomInstance[],
): { cell: Cell; dir: CardinalDir } | null {
  const upperStub: RoomInstance = { ...stair, floor: stair.floor + 1 };
  const exitDir = stair.facing;
  const door = getRoomDoor(upperStub, rooms, exitDir);
  return door ? { cell: door, dir: exitDir } : null;
}

function roomsAreAdjacent2D(a: RoomInstance, b: RoomInstance): boolean {
  if (a.floor !== b.floor || a.id === b.id) return false;
  const xOverlap = a.col < b.col + b.width && a.col + a.width > b.col;
  const zOverlap = a.row < b.row + b.depth && a.row + a.depth > b.row;
  const xTouch = a.col === b.col + b.width || b.col === a.col + a.width;
  const zTouch = a.row === b.row + b.depth || b.row === a.row + a.depth;
  return (xOverlap && zTouch) || (zOverlap && xTouch);
}

const TENANT_SYNERGY_TYPES: ReadonlySet<RoomType> = new Set([
  "commercial",
  "residential",
  "hotel",
  "hotel_single",
  "mall",
  "foodcourt",
  "cinema",
  "ski",
  "arcade",
  "sport_center",
  "kid_center",
  "gym",
  "pool",
  "conference",
  "hotel_restaurant",
]);

/**
 * Factorio-style 2D floorplate spatial synergy evaluator:
 * - Outer perimeter Window View (+12%) for Commercial, Residential & Hotel
 * - Connected Food Court / Mall within 2 floors (+10%) for Commercial Offices
 * - Connected Toilet within 1 floor (+8%) for tenant rooms
 * - Connected Security Hub within 1 floor (+6%) for tenant rooms
 * - Connected Medical Center within 2 floors (+8%) for tenant rooms
 * - Connected Hotel Facilities (Gym/Pool/Conference/Hotel Restaurant) within 3 floors (+8%) for Hotel rooms
 * - Missing Hotel Counter warning (-25%) for Hotel rooms with no connected Reception Counter
 * - Noise Isolation penalty (-12%) for Residential & Hotel touching Mall / Food Court / Cinema / Utility
 */
export function computeSpatialSynergies(
  rooms: RoomInstance[],
  plotBounds: PlotBounds = INITIAL_PLOT_BOUNDS,
): RoomInstance[] {
  const connectedAmenities = rooms.filter(
    (r) => r.connected && (r.type === "foodcourt" || r.type === "mall"),
  );
  const connectedHotelCounters = rooms.filter(
    (r) => r.connected && r.type === "hotel_counter",
  );
  const connectedHotelFacilities = rooms.filter(
    (r) => r.connected && isHotelFacilityType(r.type),
  );
  const connectedToilets = rooms.filter(
    (r) => r.connected && r.type === "toilet",
  );
  const connectedSecurity = rooms.filter(
    (r) => r.connected && r.type === "security",
  );
  const connectedMedical = rooms.filter(
    (r) => r.connected && r.type === "medical",
  );
  const connectedGardens = rooms.filter(
    (r) => r.connected && r.type === "garden",
  );
  const connectedFamilyVenues = rooms.filter(
    (r) => r.connected && (r.type === "kid_center" || r.type === "sport_center"),
  );
  const noisyRooms = rooms.filter(
    (r) =>
      r.type === "mall" ||
      r.type === "foodcourt" ||
      r.type === "cinema" ||
      r.type === "utility",
  );

  return rooms.map((r) => {
    if (
      ROOM_DEFS[r.type].walkable ||
      r.type === "utility" ||
      r.type === "carpark" ||
      r.type === "toilet" ||
      r.type === "security" ||
      r.type === "housekeeping" ||
      r.type === "hotel_counter" ||
      r.type === "medical" ||
      r.type === "metro" ||
      r.type === "cathedral"
    ) {
      return { ...r, synergyBonus: 0, synergyTags: [] };
    }

    let bonus = 0;
    const tags: SynergyTag[] = [];

    if (!r.connected) {
      tags.push("no_corridor");
      return { ...r, synergyBonus: -25, synergyTags: tags };
    }

    const touchesPerimeter =
      r.col <= plotBounds.minCol ||
      r.col + r.width >= plotBounds.maxCol + 1 ||
      r.row <= plotBounds.minRow ||
      r.row + r.depth >= plotBounds.maxRow + 1;

    if (
      touchesPerimeter &&
      (r.type === "commercial" || r.type === "residential" || isHotelRoomType(r.type))
    ) {
      bonus += 12;
      tags.push("window_view");
    }

    if (r.type === "commercial") {
      const hasNearbyAmenity = connectedAmenities.some(
        (a) => Math.abs(a.floor - r.floor) <= 2,
      );
      if (hasNearbyAmenity) {
        bonus += 10;
        tags.push("amenity_boost");
      }
    }

    if (r.type === "residential" || isHotelRoomType(r.type)) {
      const hasAdjacentNoise = noisyRooms.some((n) => roomsAreAdjacent2D(r, n));
      if (hasAdjacentNoise) {
        bonus -= 12;
        tags.push("noise_penalty");
      }
    }

    if (isHotelRoomType(r.type)) {
      if (connectedHotelCounters.length === 0) {
        bonus -= 25;
        tags.push("no_hotel_counter");
      }
      const hasNearbyFacility = connectedHotelFacilities.some(
        (fac) => Math.abs(fac.floor - r.floor) <= 3,
      );
      if (hasNearbyFacility) {
        bonus += 8;
        tags.push("hotel_amenity");
      }
    }

    if (TENANT_SYNERGY_TYPES.has(r.type)) {
      const hasNearbyToilet = connectedToilets.some(
        (wc) => Math.abs(r.floor - wc.floor) <= 1,
      );
      if (hasNearbyToilet) {
        bonus += 8;
        tags.push("restroom_comfort");
      }
      const hasSecurityCalm = connectedSecurity.some(
        (sec) => Math.abs(r.floor - sec.floor) <= 1,
      );
      if (hasSecurityCalm) {
        bonus += 6;
        tags.push("security_calm");
      }
      const hasMedicalCare = connectedMedical.some(
        (med) => Math.abs(r.floor - med.floor) <= 2,
      );
      if (hasMedicalCare) {
        bonus += 8;
        tags.push("medical_care");
      }
      const hasGardenZen = connectedGardens.some((g) => g.floor === r.floor);
      if (hasGardenZen) {
        bonus += 8;
        tags.push("garden_zen");
      }
      if (r.type === "residential" || isHotelRoomType(r.type)) {
        const hasFamilyVenue = connectedFamilyVenues.some(
          (fv) => Math.abs(fv.floor - r.floor) <= 2,
        );
        if (hasFamilyVenue) {
          bonus += 8;
          tags.push("family_fun");
        }
      }
    }

    return {
      ...r,
      synergyBonus: bonus,
      synergyTags: tags,
    };
  });
}

interface Edge {
  to: string;
  step: RouteStep;
  cost: number;
}

function buildGraph(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  queuePressure?: Map<string, number>,
  staffOnly = false,
) {
  const cells = getWalkableCells(rooms);
  const edges = new Map<string, Edge[]>();
  for (const [key, c] of cells) {
    const outgoing: Edge[] = [];
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const to = cellKey(c.floor, c.col + dc, c.row + dr);
      if (cells.has(to))
        outgoing.push({
          to,
          cost: 1 / 2.4,
          step: {
            kind: "walk",
            fromFloor: c.floor,
            toFloor: c.floor,
            col: c.col + dc,
            row: c.row + dr,
          },
        });
    }
    edges.set(key, outgoing);
  }
  const add = (
    a: Cell,
    b: Cell,
    kind: "lift" | "stairs",
    cost: number,
    shaftId?: string,
    stairCol?: number,
    stairRow?: number,
  ) => {
    const from = cellKey(a.floor, a.col, a.row),
      to = cellKey(b.floor, b.col, b.row);
    if (!cells.has(from) || !cells.has(to)) return;
    edges.get(from)!.push({
      to,
      cost,
      step: {
        kind,
        fromFloor: a.floor,
        toFloor: b.floor,
        col: b.col,
        row: b.row,
        ...(shaftId ? { shaftId } : {}),
        ...(stairCol !== undefined && stairRow !== undefined
          ? { stairCol, stairRow }
          : {}),
      },
    });
  };
  for (const r of rooms)
    if (r.type === "stairs") {
      // Stairs sit beside a walkable corridor/lobby on f, keep (f+1, col, row) open as the stairwell,
      // and MUST connect to an adjacent walkable corridor/lobby landing on f+1!
      const lowerLanding =
        getRoomDoor(r, rooms, r.facing) ??
        getRoomDoor(r, rooms, chooseRoomFacing(r, rooms));
      const upperLanding = getStairUpperLanding(r, rooms)?.cell ?? null;
      if (lowerLanding && upperLanding) {
        add(lowerLanding, upperLanding, "stairs", 2.05, undefined, r.col, r.row);
        add(upperLanding, lowerLanding, "stairs", 2.05, undefined, r.col, r.row);
      }
    }
  const skyLobbyFloors = getSkyLobbyFloors(rooms);
  for (const s of lifts) {
    // Classic SimTower Service Lift: strictly staff-only (Housekeepers & Security Firefighters)
    if (!staffOnly && s.type === "service") continue;
    const isService = s.type === "service";
    const stops = getLiftServedFloors(s, skyLobbyFloors).map((f) =>
      getLiftDoorCell(s, f),
    );
    for (const a of stops) {
      const qCount = queuePressure?.get(`${s.id}:${a.floor}`) ?? 0;
      const queuePenalty = (qCount / Math.max(1, s.car.capacity)) * 5.0;
      const waitCost = isService
        ? Math.max(1.0, Math.min(14, (s.avgWaitSec || 2.0) * 0.65)) +
          queuePenalty * 0.5
        : Math.max(2.0, Math.min(20, s.avgWaitSec || 3.8)) + queuePenalty;
      const boardOverhead = isService ? 0.6 : 1.1;
      for (const b of stops)
        if (a.floor !== b.floor)
          add(
            a,
            b,
            "lift",
            waitCost +
              Math.abs(a.floor - b.floor) / s.speedFloorsPerSec +
              boardOverhead,
            s.id,
          );
    }
  }
  return { cells, edges };
}

export function updateRoomConnectivity(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  plotBounds: PlotBounds = INITIAL_PLOT_BOUNDS,
): RoomInstance[] {
  const oriented = rooms.map((r) => ({
    ...r,
    facing: chooseRoomFacing(r, rooms),
  }));
  const { cells, edges } = buildGraph(oriented, lifts, undefined, false);
  const connectedRoads = getConnectedRoadCells(oriented, plotBounds);
  const seeds = oriented
    .filter((r) => r.floor === 0 && (r.type === "lobby" || r.type === "door"))
    .map((r) => cellKey(0, r.col, r.row));
  const seen = new Set(seeds),
    pending = [...seeds];
  for (let i = 0; i < pending.length; i++)
    for (const e of edges.get(pending[i]) ?? [])
      if (!seen.has(e.to)) {
        seen.add(e.to);
        pending.push(e.to);
      }

  // Staff connectivity (includes Service Lifts) so Housekeeping rooms stay connected via Service Lifts too
  let staffSeen = seen;
  const hasServiceLifts = lifts.some((l) => l.type === "service");
  const hasStaffRooms = oriented.some((r) => r.type === "housekeeping");
  if (hasServiceLifts && hasStaffRooms) {
    const staffGraph = buildGraph(oriented, lifts, undefined, true);
    staffSeen = new Set(seeds);
    const staffPending = [...seeds];
    for (let i = 0; i < staffPending.length; i++)
      for (const e of staffGraph.edges.get(staffPending[i]) ?? [])
        if (!staffSeen.has(e.to)) {
          staffSeen.add(e.to);
          staffPending.push(e.to);
        }
  }

  const connectedRooms = oriented.map((r) => {
    if (r.type === "road" || r.type === "car_ramp") {
      let ok = false;
      for (let c = r.col; c < r.col + r.width; c++) {
        for (let row = r.row; row < r.row + r.depth; row++) {
          if (connectedRoads.has(cellKey(r.floor, c, row))) ok = true;
        }
      }
      return {
        ...r,
        connected: ok,
      };
    }
    if (r.type === "carpark") {
      // 1×1 car park MUST touch a road connected to the B1 West Car Gate AND allow driver pedestrian access!
      const door = getRoomDoor(r, oriented);
      const dk = door ? cellKey(door.floor, door.col, door.row) : "";
      return {
        ...r,
        connected: !!door && connectedRoads.has(dk) && seen.has(dk),
      };
    }
    if (r.type === "stairs") {
      const lowerDoor = getRoomDoor(r, oriented);
      const upperDoor = getStairUpperLanding(r, oriented)?.cell ?? null;
      return {
        ...r,
        connected:
          !!lowerDoor &&
          !!upperDoor &&
          cells.has(cellKey(lowerDoor.floor, lowerDoor.col, lowerDoor.row)) &&
          cells.has(cellKey(upperDoor.floor, upperDoor.col, upperDoor.row)) &&
          seen.has(cellKey(lowerDoor.floor, lowerDoor.col, lowerDoor.row)) &&
          seen.has(cellKey(upperDoor.floor, upperDoor.col, upperDoor.row)),
      };
    }
    const door = ROOM_DEFS[r.type].walkable ? r : getRoomDoor(r, oriented);
    const reachSet = r.type === "housekeeping" ? staffSeen : seen;
    return {
      ...r,
      connected:
        !!door &&
        cells.has(cellKey(door.floor, door.col, door.row)) &&
        reachSet.has(cellKey(door.floor, door.col, door.row)),
    };
  });
  return computeSpatialSynergies(connectedRooms, plotBounds);
}

/** Tile-by-tile routing preserves corners and never walks through unrelated rooms. */
export function computeRoute(
  fromFloor: number,
  fromCol: number,
  fromRow: number,
  toFloor: number,
  toCol: number,
  toRow: number,
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  queuePressure?: Map<string, number>,
  staffOnly = false,
): RouteStep[] | null {
  const { cells, edges } = buildGraph(rooms, lifts, queuePressure, staffOnly);
  function resolve(f: number, c: number, r: number): Cell | null {
    const cell = {
      floor: Math.round(f),
      col: Math.round(c),
      row: Math.round(r),
    };
    if (cells.has(cellKey(cell.floor, cell.col, cell.row))) return cell;
    const room = rooms.find(
      (room) =>
        !ROOM_DEFS[room.type].walkable &&
        roomContains(room, Math.round(f), c, r),
    );
    return room ? getRoomDoor(room, rooms) : null;
  }
  const start = resolve(fromFloor, fromCol, fromRow),
    goal = resolve(toFloor, toCol, toRow);
  if (!start || !goal) return null;
  const startKey = cellKey(start.floor, start.col, start.row),
    goalKey = cellKey(goal.floor, goal.col, goal.row);
  const dist = new Map<string, number>([[startKey, 0]]),
    prev = new Map<string, { from: string; edge: Edge }>();
  const pending = new Set([startKey]);
  while (pending.size) {
    let key = "",
      best = Infinity;
    for (const k of pending)
      if (dist.get(k)! < best) {
        key = k;
        best = dist.get(k)!;
      }
    pending.delete(key);
    if (key === goalKey) break;
    for (const e of edges.get(key) ?? [])
      if (best + e.cost < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, best + e.cost);
        prev.set(e.to, { from: key, edge: e });
        pending.add(e.to);
      }
  }
  if (!dist.has(goalKey)) return null;
  const route: RouteStep[] = [];
  let k = goalKey;
  while (k !== startKey) {
    const p = prev.get(k)!;
    route.push(p.edge.step);
    k = p.from;
  }
  route.reverse();
  if (Math.hypot(start.col - fromCol, start.row - fromRow) > 0.01)
    route.unshift({
      kind: "walk",
      fromFloor: start.floor,
      toFloor: start.floor,
      col: start.col,
      row: start.row,
    });
  if (Math.hypot(goal.col - toCol, goal.row - toRow) > 0.01)
    route.push({
      kind: "walk",
      fromFloor: goal.floor,
      toFloor: goal.floor,
      col: toCol,
      row: toRow,
    });
  return route;
}

/** Breadth-first corridor slots keep every waiter out of walls and lift wells. */
export function getQueuePositions(
  shaft: LiftShaft,
  floor: number,
  rooms: RoomInstance[],
  count: number,
): Cell[] {
  const cells = getWalkableCells(rooms),
    start = getLiftDoorCell(shaft, floor),
    pending = [start],
    seen = new Set([cellKey(floor, start.col, start.row)]),
    slots: Cell[] = [];
  for (let i = 0; i < pending.length && slots.length < count; i++) {
    const c = pending[i];
    if (!cells.has(cellKey(floor, c.col, c.row))) continue;
    for (const offset of [0, -0.25, 0.25])
      slots.push({
        ...c,
        ...(shaft.doorFacing === "n" || shaft.doorFacing === "s"
          ? { col: c.col + offset }
          : { row: c.row + offset }),
      });
    const d = dirToDelta(shaft.doorFacing);
    for (const [dc, dr] of [
      [d.dCol, d.dRow],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nc = c.col + dc,
        nr = c.row + dr,
        key = cellKey(floor, nc, nr);
      if (!seen.has(key) && cells.has(key)) {
        seen.add(key);
        pending.push({ floor, col: nc, row: nr });
      }
    }
  }
  return slots.slice(0, count);
}
