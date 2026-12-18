import {
  B1_CAR_IN_ROW,
  B1_CAR_OUT_ROW,
  dirToDelta,
  GRID_COLS,
  GRID_ROWS,
  INITIAL_PLOT_BOUNDS,
  isExpressStopFloor,
  isHotelFacilityType,
  isHotelRoomType,
  ROOM_DEFS,
} from "./constants";
import { escalatorEdgeAllowed, liftEdgeMultiplier, type TransitRoutingHints } from "./transitRouting";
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

export const QUEUE_SLOTS_PER_TILE = 8;

export interface QueueSlot extends Cell {
  /** Facing angle (radians, atan2(dx, dz)) pointing along the queue toward the front/lift door. */
  yaw: number;
  /** Smooth un-staggered centerline coordinate for drawing the continuous queue ribbon. */
  centerCol: number;
  centerRow: number;
}

interface BaseWalkableCache {
  sig: string;
  cells: Map<string, Cell>;
  baseEdges: Map<string, Edge[]>;
  skyLobbyFloors: Set<number>;
  queueSlots: Map<string, QueueSlot[]>;
  floorWalks: Map<string, RouteStep[] | null>;
}

const roomsSigWeakCache = new WeakMap<RoomInstance[], string>();
let lastWalkableCache: BaseWalkableCache | null = null;

function computeWalkTopologySig(rooms: RoomInstance[]): string {
  const hit = roomsSigWeakCache.get(rooms);
  if (hit !== undefined) return hit;
  let sig = `${rooms.length}|`;
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (ROOM_DEFS[r.type].walkable || r.type === "stairs" || r.type === "escalator" || r.type === "car_ramp") {
      sig += `${r.type[0]}${r.floor},${r.col},${r.row},${r.width}x${r.depth},${r.facing};`;
    }
  }
  roomsSigWeakCache.set(rooms, sig);
  return sig;
}

function getBaseWalkableCache(rooms: RoomInstance[]): BaseWalkableCache {
  const sig = computeWalkTopologySig(rooms);
  if (lastWalkableCache && lastWalkableCache.sig === sig) {
    return lastWalkableCache;
  }

  const cells = new Map<string, Cell>();
  const skyLobbyFloors = new Set<number>();
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (r.type === "lobby" && r.floor > 0) skyLobbyFloors.add(r.floor);
    if (ROOM_DEFS[r.type].walkable) {
      for (let col = r.col; col < r.col + r.width; col++)
        for (let row = r.row; row < r.row + r.depth; row++)
          cells.set(cellKey(r.floor, col, row), { floor: r.floor, col, row });
    }
  }

  const baseEdges = new Map<string, Edge[]>();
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
    baseEdges.set(key, outgoing);
  }

  const addBase = (
    a: Cell,
    b: Cell,
    cost: number,
    stairCol?: number,
    stairRow?: number,
    isEscalator?: boolean,
  ) => {
    const from = cellKey(a.floor, a.col, a.row);
    const to = cellKey(b.floor, b.col, b.row);
    if (!cells.has(from) || !cells.has(to)) return;
    baseEdges.get(from)!.push({
      to,
      cost,
      step: {
        kind: "stairs",
        fromFloor: a.floor,
        toFloor: b.floor,
        col: b.col,
        row: b.row,
        ...(stairCol !== undefined && stairRow !== undefined
          ? { stairCol, stairRow }
          : {}),
        ...(isEscalator ? { isEscalator: true } : {}),
      },
    });
  };

  // Pre-seed cache before calling getRoomDoor/getStairUpperLanding so they reuse `cells` immediately!
  const cache: BaseWalkableCache = {
    sig,
    cells,
    baseEdges,
    skyLobbyFloors,
    queueSlots: new Map(),
    floorWalks: new Map(),
  };
  lastWalkableCache = cache;

  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (r.type === "stairs") {
      const lowerLanding = getRoomDoor(r, rooms);
      const upperLanding = getStairUpperLanding(r, rooms)?.cell ?? null;
      if (lowerLanding && upperLanding) {
        addBase(lowerLanding, upperLanding, 2.05, r.col, r.row);
        addBase(upperLanding, lowerLanding, 2.05, r.col, r.row);
      }
    } else if (r.type === "escalator") {
      const landings = getEscalatorLandings(r, cells);
      if (landings) {
        const midCol = r.col + (r.width - 1) / 2;
        const midRow = r.row + (r.depth - 1) / 2;
        addBase(landings.low, landings.high, 1.15, midCol, midRow, true);
        addBase(landings.high, landings.low, 1.15, midCol, midRow, true);
      }
    } else if (r.type === "car_ramp") {
      const e = getCarRampEndpoints(r);
      if (cells.has(keyOf(e.lowApproach)) && cells.has(keyOf(e.highExit))) {
        addBase(e.lowApproach, e.highExit, 2.05);
        addBase(e.highExit, e.lowApproach, 2.05);
      }
    } else if (r.type === "metro" && (r.heightFloors ?? ROOM_DEFS.metro.heightFloors ?? 1) >= 2) {
      // Built-in station escalators link the lower B2 train platform to the upper B1 concourse!
      const platformDoor = getRoomDoor(r, rooms);
      const concourseDoor = getMetroConcourseDoor(r, rooms);
      if (platformDoor && concourseDoor) {
        addBase(platformDoor, concourseDoor, 1.85);
        addBase(concourseDoor, platformDoor, 1.85);
      }
    }
  }

  return cache;
}

export function getWalkableCells(rooms: RoomInstance[]): Map<string, Cell> {
  return getBaseWalkableCache(rooms).cells;
}

export interface CarRampEndpoints {
  lowCell: Cell; lowApproach: Cell; highCell: Cell; highExit: Cell; climbDir: CardinalDir;
}
export function getCarRampEndpoints(ramp: RoomInstance): CarRampEndpoints {
  const { floor, col, row } = ramp;
  if (ramp.width >= ramp.depth) {
    if (ramp.facing === "w") return { lowCell: {floor,col:col+1,row}, lowApproach: {floor,col:col+2,row}, highCell: {floor:floor+1,col,row}, highExit: {floor:floor+1,col:col-1,row}, climbDir:"w" };
    return { lowCell: {floor,col,row}, lowApproach: {floor,col:col-1,row}, highCell: {floor:floor+1,col:col+1,row}, highExit: {floor:floor+1,col:col+2,row}, climbDir:"e" };
  }
  if (ramp.facing === "n") return { lowCell: {floor,col,row:row+1}, lowApproach: {floor,col,row:row+2}, highCell: {floor:floor+1,col,row}, highExit: {floor:floor+1,col,row:row-1}, climbDir:"n" };
  return { lowCell: {floor,col,row}, lowApproach: {floor,col,row:row-1}, highCell: {floor:floor+1,col,row:row+1}, highExit: {floor:floor+1,col,row:row+2}, climbDir:"s" };
}

/**
 * Finds the walkable lower (`floor`) and upper (`floor + 1`) corridor/lobby landings for a 2×1 Mall Escalator.
 * Prefers straight opposite-end approaches (like a real shopping mall escalator), and gracefully falls back
 * to adjacent side corridors touching the low/high cells so any mall layout connects effortlessly!
 */
export function getEscalatorLandings(
  esc: RoomInstance,
  walkableCells?: Map<string, Cell>,
  rooms?: RoomInstance[],
): { low: Cell; high: Cell } | null {
  const cells = walkableCells ?? (rooms ? getBaseWalkableCache(rooms).cells : null);
  if (!cells) return null;
  const ep = getCarRampEndpoints(esc);
  const findNearestWalkable = (preferred: Cell, anchor: Cell): Cell | null => {
    if (cells.has(cellKey(preferred.floor, preferred.col, preferred.row))) return preferred;
    for (const [dc, dr] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]) {
      const cand: Cell = { floor: anchor.floor, col: anchor.col + dc, row: anchor.row + dr };
      if (cells.has(cellKey(cand.floor, cand.col, cand.row))) return cand;
    }
    return null;
  };
  const low = findNearestWalkable(ep.lowApproach, ep.lowCell);
  const high = findNearestWalkable(ep.highExit, ep.highCell);
  return low && high ? { low, high } : null;
}
const keyOf = (c: Cell) => cellKey(c.floor,c.col,c.row);
function roadGraph(rooms: RoomInstance[]) {
  const cells = new Map<string, Cell>();
  for (const r of rooms.filter(r => r.type === "road"))
    for (let col=r.col; col<r.col+r.width; col++) for (let row=r.row; row<r.row+r.depth; row++) {
      const c={floor:r.floor,col,row}; cells.set(keyOf(c),c);
    }
  const edges = new Map<string, string[]>();
  for (const [k,c] of cells) edges.set(k, [[1,0],[-1,0],[0,1],[0,-1]].map(([dc,dr]) => cellKey(c.floor,c.col+dc,c.row+dr)).filter(n => cells.has(n)));
  const link=(a: Cell,b: Cell) => { edges.get(keyOf(a))!.push(keyOf(b)); edges.get(keyOf(b))!.push(keyOf(a)); };
  for (const r of rooms.filter(r => r.type === "car_ramp")) {
    const e=getCarRampEndpoints(r);
    if (!cells.has(keyOf(e.lowApproach)) || !cells.has(keyOf(e.highExit))) continue;
    for (const c of [e.lowCell,e.highCell]) { cells.set(keyOf(c),c); edges.set(keyOf(c),[]); }
    link(e.lowApproach,e.lowCell); link(e.lowCell,e.highCell); link(e.highCell,e.highExit);
  }
  return {cells,edges};
}
function roadRoute(rooms: RoomInstance[], starts: Cell[], goals: Set<string>, avoidKey?: string): Cell[] | null {
  const {cells,edges}=roadGraph(rooms);
  const runBfs = (skipKey?: string): Cell[] | null => {
    const prev=new Map<string,string|null>(); const queue:string[]=[];
    for (const c of starts) { const k=keyOf(c); if (cells.has(k) && k !== skipKey && !prev.has(k)) {prev.set(k,null);queue.push(k);} }
    for (let i=0;i<queue.length;i++) { const k=queue[i]; if (goals.has(k)) { const out:Cell[]=[]; let cur:string|null=k; while(cur !== null) {out.push(cells.get(cur)!);cur=prev.get(cur)!;} return out.reverse(); } for(const n of edges.get(k) ?? []) if(n !== skipKey && !prev.has(n)){prev.set(n,k);queue.push(n);} }
    return null;
  };
  return (avoidKey ? runBfs(avoidKey) : null) ?? runBfs();
}
function adjacentRoads(room: RoomInstance, rooms: RoomInstance[]): Cell[] {
  const {cells}=roadGraph(rooms); const roads=new Set(rooms.filter(r=>r.type === "road").flatMap(r=>{const a:string[]=[]; for(let c=r.col;c<r.col+r.width;c++) for(let row=r.row;row<r.row+r.depth;row++) a.push(cellKey(r.floor,c,row)); return a;}));
  return [...cells.values()].filter(c=>roads.has(keyOf(c)) && c.floor===room.floor && ((c.col>=room.col && c.col<room.col+room.width && (c.row===room.row-1 || c.row===room.row+room.depth)) || (c.row>=room.row && c.row<room.row+room.depth && (c.col===room.col-1 || c.col===room.col+room.width))));
}
export function getConnectedRoadCells(rooms: RoomInstance[], plotBounds: PlotBounds = INITIAL_PLOT_BOUNDS): Set<string> {
  const {cells,edges}=roadGraph(rooms); const start=cellKey(-1,plotBounds.minCol,B1_CAR_IN_ROW); const seen=new Set<string>(); if(!cells.has(start)) return seen; const q=[start];seen.add(start); for(let i=0;i<q.length;i++) for(const n of edges.get(q[i]) ?? []) if(!seen.has(n)){seen.add(n);q.push(n);} return seen;
}
export function computeCarRoadPath(targetCarPark: RoomInstance, rooms: RoomInstance[], plotBounds: PlotBounds = INITIAL_PLOT_BOUNDS): Cell[] | null {
  const path=roadRoute(rooms,[{floor:-1,col:plotBounds.minCol,row:B1_CAR_IN_ROW}],new Set(adjacentRoads(targetCarPark,rooms).map(keyOf)),cellKey(-1,plotBounds.minCol,B1_CAR_OUT_ROW)); return path ? [...path,{floor:targetCarPark.floor,col:targetCarPark.col,row:targetCarPark.row}] : null;
}
export function computeCarExitPath(sourceCarPark: RoomInstance, rooms: RoomInstance[], plotBounds: PlotBounds = INITIAL_PLOT_BOUNDS): Cell[] | null {
  const path=roadRoute(rooms,adjacentRoads(sourceCarPark,rooms),new Set([cellKey(-1,plotBounds.minCol,B1_CAR_OUT_ROW)]),cellKey(-1,plotBounds.minCol,B1_CAR_IN_ROW)); return path ? [{floor:sourceCarPark.floor,col:sourceCarPark.col,row:sourceCarPark.row},...path] : null;
}
function doorOnSide(room: RoomInstance, rooms: RoomInstance[], side: CardinalDir): Cell | null {
  const cells=getWalkableCells(rooms); const roads=room.type === "carpark" ? new Set(adjacentRoads(room,rooms).map(keyOf)) : null; const candidates:Cell[]=[];
  if(side === "n" || side === "s") for(let col=room.col;col<room.col+room.width;col++) candidates.push({floor:room.floor,col,row:side === "n" ? room.row-1 : room.row+room.depth});
  else for(let row=room.row;row<room.row+room.depth;row++) candidates.push({floor:room.floor,col:side === "w" ? room.col-1 : room.col+room.width,row});
  return candidates.filter(c => roads ? roads.has(keyOf(c)) : cells.has(keyOf(c))).sort((a,b)=>Math.abs(a.col-GRID_COLS/2)+Math.abs(a.row-GRID_ROWS/2)-Math.abs(b.col-GRID_COLS/2)-Math.abs(b.row-GRID_ROWS/2))[0] ?? null;
}
export function getRoomDoorInfo(room: RoomInstance, rooms: RoomInstance[]): {cell: Cell; side: CardinalDir} | null {
  const dirs:CardinalDir[]=[room.facing,...(["n","e","s","w"] as CardinalDir[]).filter(d=>d!==room.facing)];
  const matches=dirs.flatMap(side=>{const cell=doorOnSide(room,rooms,side); if(!cell || (room.type === "stairs" && !doorOnSide({...room,floor:room.floor+1},rooms,side))) return []; return [{cell,side}];});
  return matches.find(m=>m.side===room.facing) ?? matches.sort((a,b)=>Math.abs(a.cell.col-GRID_COLS/2)+Math.abs(a.cell.row-GRID_ROWS/2)-Math.abs(b.cell.col-GRID_COLS/2)-Math.abs(b.cell.row-GRID_ROWS/2))[0] ?? null;
}
export function getRoomDoor(room: RoomInstance, rooms: RoomInstance[], preferredSide?: CardinalDir): Cell | null {
  return preferredSide ? doorOnSide(room,rooms,preferredSide) : getRoomDoorInfo(room,rooms)?.cell ?? null;
}

/** Finds the walkable corridor/lobby door adjacent to a 2-level Subway Station's upper B1 Concourse. */
export function getMetroConcourseDoorInfo(
  metro: RoomInstance,
  rooms: RoomInstance[],
): { cell: Cell; side: CardinalDir } | null {
  if ((metro.heightFloors ?? ROOM_DEFS[metro.type].heightFloors ?? 1) < 2) return null;
  const upperStub: RoomInstance = { ...metro, floor: metro.floor + 1 };
  return getRoomDoorInfo(upperStub, rooms);
}

export function getMetroConcourseDoor(
  metro: RoomInstance,
  rooms: RoomInstance[],
): Cell | null {
  return getMetroConcourseDoorInfo(metro, rooms)?.cell ?? null;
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
  const exitDir = getRoomDoorInfo(stair, rooms)?.side ?? stair.facing;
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
    (r) => r.connected && (r.type === "foodcourt" || r.type === "mall" || r.type === "stage"),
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
    (r) => r.connected && (r.type === "garden" || r.type === "atrium"),
  );
  const connectedFamilyVenues = rooms.filter(
    (r) => r.connected && (r.type === "kid_center" || r.type === "sport_center"),
  );
  const connectedEscalators = rooms.filter(
    (r) => r.connected && r.type === "escalator",
  );
  const connectedHotelRoomsCount = rooms.filter(
    (r) => r.connected && isHotelRoomType(r.type),
  ).length;
  const noisyRooms = rooms.filter(
    (r) =>
      r.type === "mall" ||
      r.type === "foodcourt" ||
      r.type === "cinema" ||
      r.type === "stage" ||
      r.type === "arcade" ||
      r.type === "escalator",
  );

  // Track every occupied tile per floor (including double-height voids/stairs/escalators from f-1)
  // so ANY room sitting on the actual boundary of the building on its floor gets Window View!
  const floorOccupied = new Set<string>();
  for (const room of rooms) {
    for (let c = room.col; c < room.col + room.width; c++) {
      for (let row = room.row; row < room.row + room.depth; row++) {
        floorOccupied.add(cellKey(room.floor, c, row));
        if (
          (room.heightFloors ?? ROOM_DEFS[room.type].heightFloors ?? 1) >= 2 ||
          room.type === "stairs" ||
          room.type === "escalator"
        ) {
          floorOccupied.add(cellKey(room.floor + 1, c, row));
        }
      }
    }
  }

  return rooms.map((r) => {
    if (
      ROOM_DEFS[r.type].walkable ||
      r.type === "carpark" ||
      r.type === "toilet" ||
      r.type === "security" ||
      r.type === "housekeeping" ||
      r.type === "hotel_counter" ||
      r.type === "medical" ||
      r.type === "metro" ||
      r.type === "cathedral" ||
      r.type === "atrium" ||
      r.type === "escalator"
    ) {
      return { ...r, synergyBonus: 0, synergyTags: [] };
    }

    let bonus = 0;
    const tags: SynergyTag[] = [];

    if (!r.connected) {
      tags.push("no_corridor");
      return { ...r, synergyBonus: -25, synergyTags: tags };
    }

    const touchesPlotEdge =
      r.col <= plotBounds.minCol ||
      r.col + r.width >= plotBounds.maxCol + 1 ||
      r.row <= plotBounds.minRow ||
      r.row + r.depth >= plotBounds.maxRow + 1;

    let touchesBuildingBoundary = touchesPlotEdge;
    if (!touchesBuildingBoundary && r.floor >= 0) {
      for (let c = r.col; c < r.col + r.width && !touchesBuildingBoundary; c++) {
        if (
          !floorOccupied.has(cellKey(r.floor, c, r.row - 1)) ||
          !floorOccupied.has(cellKey(r.floor, c, r.row + r.depth))
        ) {
          touchesBuildingBoundary = true;
        }
      }
      for (let row = r.row; row < r.row + r.depth && !touchesBuildingBoundary; row++) {
        if (
          !floorOccupied.has(cellKey(r.floor, r.col - 1, row)) ||
          !floorOccupied.has(cellKey(r.floor, r.col + r.width, row))
        ) {
          touchesBuildingBoundary = true;
        }
      }
    }

    if (
      touchesBuildingBoundary &&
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
      } else {
        // Trade-off: Offices without nearby dining/retail lose productivity & rent appeal!
        bonus -= 8;
        tags.push("no_dining");
      }
    }

    if (
      r.type === "mall" ||
      r.type === "foodcourt" ||
      r.type === "stage" ||
      r.type === "cinema" ||
      r.type === "arcade"
    ) {
      const hasMallEscalator = connectedEscalators.some(
        (esc) => r.floor === esc.floor || r.floor === esc.floor + 1,
      );
      if (hasMallEscalator) {
        bonus += 8;
        tags.push("escalator_flow");
      }
    }

    if (r.type === "residential" || isHotelRoomType(r.type)) {
      const hasAdjacentNoise = noisyRooms.some((n) => roomsAreAdjacent2D(r, n));
      if (hasAdjacentNoise) {
        bonus -= 14;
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
      } else if (connectedHotelRoomsCount >= 3) {
        // Trade-off: Scaling up hotels without Gym/Pool/Restaurant/Conference hurts hotel ADR!
        bonus -= 10;
        tags.push("no_hotel_facility");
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

function buildLiftEdges(
  cells: Map<string, Cell>,
  skyLobbyFloors: Set<number>,
  lifts: LiftShaft[],
  queuePressure?: Map<string, number>,
  staffOnly = false,
  hints?: TransitRoutingHints,
): Map<string, Edge[]> {
  const liftEdges = new Map<string, Edge[]>();
  for (const s of lifts) {
    if (s.brokenDown || (!staffOnly && s.type === "service")) continue;
    const isService = s.type === "service";
    const stops = getLiftServedFloors(s, skyLobbyFloors).map((f) =>
      getLiftDoorCell(s, f),
    );
    for (const a of stops) {
      const from = cellKey(a.floor, a.col, a.row);
      if (!cells.has(from)) continue;
      const qCount = queuePressure?.get(`${s.id}:${a.floor}`) ?? 0;
      const queuePenalty = (qCount / Math.max(1, s.car.capacity)) * 5.0;
      const waitCost = isService
        ? Math.max(1.0, Math.min(14, (s.avgWaitSec || 2.0) * 0.65)) +
          queuePenalty * 0.5
        : Math.max(2.0, Math.min(20, s.avgWaitSec || 3.8)) + queuePenalty;
      const boardOverhead = isService ? 0.6 : 1.1;
      let bucket = liftEdges.get(from);
      for (const b of stops) {
        if (a.floor === b.floor) continue;
        const to = cellKey(b.floor, b.col, b.row);
        if (!cells.has(to)) continue;
        if (!bucket) {
          bucket = [];
          liftEdges.set(from, bucket);
        }
        bucket.push({
          to,
          cost:
            (waitCost +
              Math.abs(a.floor - b.floor) / s.speedFloorsPerSec +
              boardOverhead) *
            liftEdgeMultiplier(s.id, a.floor, b.floor, hints),
          step: {
            kind: "lift",
            fromFloor: a.floor,
            toFloor: b.floor,
            col: b.col,
            row: b.row,
            shaftId: s.id,
          },
        });
      }
    }
  }
  return liftEdges;
}

function buildGraph(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  queuePressure?: Map<string, number>,
  staffOnly = false,
) {
  const base = getBaseWalkableCache(rooms);
  const liftEdges = buildLiftEdges(base.cells, base.skyLobbyFloors, lifts, queuePressure, staffOnly);
  if (liftEdges.size === 0) {
    return { cells: base.cells, edges: base.baseEdges };
  }
  const edges = new Map<string, Edge[]>(base.baseEdges);
  for (const [k, extra] of liftEdges) {
    const existing = edges.get(k);
    edges.set(k, existing ? [...existing, ...extra] : extra);
  }
  return { cells: base.cells, edges };
}

export type CarParkDiagnostic = "ok" | "no_road" | "no_entrance" | "no_exit" | "no_pedestrian_link";

function pedestrianReachable(rooms: RoomInstance[], lifts: LiftShaft[]): Set<string> {
  const { edges } = buildGraph(rooms, lifts);
  const seeds = rooms.filter(r => r.floor === 0 && (r.type === "lobby" || r.type === "door"))
    .map(r => cellKey(0, r.col, r.row));
  const seen = new Set(seeds);
  for (let i = 0; i < seeds.length; i++) {
    for (const edge of edges.get(seeds[i]) ?? []) {
      if (!seen.has(edge.to)) { seen.add(edge.to); seeds.push(edge.to); }
    }
  }
  return seen;
}

export function diagnoseCarParkConnection(
  room: RoomInstance, rooms: RoomInstance[], lifts: LiftShaft[],
  plotBounds: PlotBounds = INITIAL_PLOT_BOUNDS,
): CarParkDiagnostic {
  const adjacent = adjacentRoads(room, rooms);
  if (!adjacent.length) return "no_road";
  if (!computeCarRoadPath(room, rooms, plotBounds)) return "no_entrance";
  if (!computeCarExitPath(room, rooms, plotBounds)) return "no_exit";
  const seen = pedestrianReachable(rooms, lifts);
  const entrance = getConnectedRoadCells(rooms, plotBounds);
  const exitGoal = new Set([cellKey(-1, plotBounds.minCol, B1_CAR_OUT_ROW)]);
  return adjacent.some(c => seen.has(keyOf(c)) && entrance.has(keyOf(c)) && roadRoute(rooms, [c], exitGoal))
    ? "ok" : "no_pedestrian_link";
}

export function updateRoomConnectivity(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  plotBounds: PlotBounds = INITIAL_PLOT_BOUNDS,
): RoomInstance[] {
  const oriented = rooms.map((r) => ({
    ...r,
    doorSide:
      (r.type === "metro"
        ? getMetroConcourseDoorInfo(r, rooms)?.side ?? getRoomDoorInfo(r, rooms)?.side
        : getRoomDoorInfo(r, rooms)?.side) ?? r.facing,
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
    if (r.type === "car_ramp") {
      const e = getCarRampEndpoints(r);
      return { ...r, connected: connectedRoads.has(keyOf(e.lowApproach)) && connectedRoads.has(keyOf(e.highExit)) };
    }
    if (r.type === "road") {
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
      const exitGoal = new Set([cellKey(-1, plotBounds.minCol, B1_CAR_OUT_ROW)]);
      return {
        ...r,
        connected: adjacentRoads(r, oriented).some(c =>
          connectedRoads.has(keyOf(c)) && seen.has(keyOf(c)) &&
          !!roadRoute(oriented, [c], exitGoal)),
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
    if (r.type === "escalator") {
      const landings = getEscalatorLandings(r, cells);
      return {
        ...r,
        connected:
          !!landings &&
          seen.has(cellKey(landings.low.floor, landings.low.col, landings.low.row)) &&
          seen.has(cellKey(landings.high.floor, landings.high.col, landings.high.row)),
      };
    }
    if (r.type === "atrium") {
      // Architectural mall atrium void tile is always valid & never flashes a missing-corridor warning
      return { ...r, connected: true };
    }
    if (r.type === "metro" && (r.heightFloors ?? ROOM_DEFS.metro.heightFloors ?? 1) >= 2) {
      // A 2-level Subway Station connects via its upper B1 Concourse OR lower B2 Platform!
      const concourseDoor = getMetroConcourseDoor(r, oriented);
      const platformDoor = getRoomDoor(r, oriented);
      const concourseOk =
        !!concourseDoor &&
        cells.has(cellKey(concourseDoor.floor, concourseDoor.col, concourseDoor.row)) &&
        seen.has(cellKey(concourseDoor.floor, concourseDoor.col, concourseDoor.row));
      const platformOk =
        !!platformDoor &&
        cells.has(cellKey(platformDoor.floor, platformDoor.col, platformDoor.row)) &&
        seen.has(cellKey(platformDoor.floor, platformDoor.col, platformDoor.row));
      return {
        ...r,
        connected: concourseOk || platformOk,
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

/** Fast binary min-heap Dijkstra over cached base walkable graph + dynamic lift edges. */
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
  hints?: TransitRoutingHints,
): RouteStep[] | null {
  const base = getBaseWalkableCache(rooms);
  const { cells, baseEdges, skyLobbyFloors } = base;
  const liftEdges =
    lifts.length > 0
      ? buildLiftEdges(cells, skyLobbyFloors, lifts, queuePressure, staffOnly, hints)
      : null;

  function resolve(f: number, c: number, r: number): Cell | null {
    const rf = Math.round(f);
    const cell = {
      floor: rf,
      col: Math.round(c),
      row: Math.round(r),
    };
    if (cells.has(cellKey(cell.floor, cell.col, cell.row))) return cell;
    // Support resolving into/out of a 2-level Subway Station from either its B1 Concourse or B2 Platform!
    const metro = rooms.find(
      (room) =>
        room.type === "metro" &&
        (room.heightFloors ?? ROOM_DEFS.metro.heightFloors ?? 1) >= 2 &&
        (rf === room.floor || rf === room.floor + 1) &&
        c >= room.col - 0.001 &&
        c <= room.col + room.width - 1 + 0.001 &&
        r >= room.row - 0.001 &&
        r <= room.row + room.depth - 1 + 0.001,
    );
    if (metro) {
      const concourseDoor = getMetroConcourseDoor(metro, rooms);
      const platformDoor = getRoomDoor(metro, rooms);
      return rf === metro.floor + 1
        ? (concourseDoor ?? platformDoor)
        : (platformDoor ?? concourseDoor);
    }
    const room = rooms.find(
      (room) =>
        !ROOM_DEFS[room.type].walkable &&
        roomContains(room, rf, c, r),
    );
    return room ? getRoomDoor(room, rooms) : null;
  }

  const start = resolve(fromFloor, fromCol, fromRow),
    goal = resolve(toFloor, toCol, toRow);
  if (!start || !goal) return null;
  const startKey = cellKey(start.floor, start.col, start.row),
    goalKey = cellKey(goal.floor, goal.col, goal.row);

  if (startKey === goalKey) {
    const direct: RouteStep[] = [];
    if (Math.hypot(start.col - fromCol, start.row - fromRow) > 0.01)
      direct.push({ kind: "walk", fromFloor: start.floor, toFloor: start.floor, col: start.col, row: start.row });
    if (Math.hypot(goal.col - toCol, goal.row - toRow) > 0.01)
      direct.push({ kind: "walk", fromFloor: goal.floor, toFloor: goal.floor, col: toCol, row: toRow });
    return direct;
  }

  const dist = new Map<string, number>([[startKey, 0]]);
  const prev = new Map<string, { from: string; edge: Edge }>();
  // Binary min-heap of [cost, key]
  const heapCost: number[] = [0];
  const heapKey: string[] = [startKey];

  const pushHeap = (cost: number, key: string) => {
    let i = heapCost.length;
    heapCost.push(cost);
    heapKey.push(key);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heapCost[parent] <= cost) break;
      heapCost[i] = heapCost[parent];
      heapKey[i] = heapKey[parent];
      i = parent;
    }
    heapCost[i] = cost;
    heapKey[i] = key;
  };

  while (heapCost.length > 0) {
    const best = heapCost[0];
    const key = heapKey[0];
    const lastCost = heapCost.pop()!;
    const lastKey = heapKey.pop()!;
    if (heapCost.length > 0) {
      let i = 0;
      const n = heapCost.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let smallest = i;
        if (l < n && heapCost[l] < lastCost) smallest = l;
        if (r < n && heapCost[r] < (smallest === i ? lastCost : heapCost[l])) smallest = r;
        if (smallest === i) break;
        heapCost[i] = heapCost[smallest];
        heapKey[i] = heapKey[smallest];
        i = smallest;
      }
      heapCost[i] = lastCost;
      heapKey[i] = lastKey;
    }

    if (best > (dist.get(key) ?? Infinity)) continue;
    if (key === goalKey) break;

    const bList = baseEdges.get(key);
    if (bList) {
      for (let i = 0; i < bList.length; i++) {
        const e = bList[i];
        if (!escalatorEdgeAllowed(e.step, hints)) continue;
        const nextCost = best + e.cost;
        if (nextCost < (dist.get(e.to) ?? Infinity)) {
          dist.set(e.to, nextCost);
          prev.set(e.to, { from: key, edge: e });
          pushHeap(nextCost, e.to);
        }
      }
    }
    const lList = liftEdges?.get(key);
    if (lList) {
      for (let i = 0; i < lList.length; i++) {
        const e = lList[i];
        const nextCost = best + e.cost;
        if (nextCost < (dist.get(e.to) ?? Infinity)) {
          dist.set(e.to, nextCost);
          prev.set(e.to, { from: key, edge: e });
          pushHeap(nextCost, e.to);
        }
      }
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

/** Exact door-to-door walks. A lift connection cannot use stairs or snap to a nearby room. */
export function findFloorWalk(from: Cell, to: Cell, rooms: RoomInstance[]): RouteStep[] | null {
  if (from.floor !== to.floor) return null;
  const { cells, baseEdges, floorWalks } = getBaseWalkableCache(rooms);
  const start = cellKey(from.floor, Math.round(from.col), Math.round(from.row));
  const goal = cellKey(to.floor, Math.round(to.col), Math.round(to.row));
  if (!cells.has(start) || !cells.has(goal)) return null;
  if (start === goal) return [];

  // Adjacent shafts and queues repeatedly ask for the same walks. Cache both
  // reachable and disconnected pairs until a layout change rebuilds the graph.
  const key = start + ">" + goal;
  const cached = floorWalks.get(key);
  if (cached !== undefined) return cached;
  if (floorWalks.size >= 1024) floorWalks.clear();
  const queue = [start];
  const parent = new Map<string, { prev: string; step: RouteStep }>();
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    for (const edge of baseEdges.get(cur) ?? []) {
      if (edge.step.kind !== "walk" || edge.to === start || parent.has(edge.to)) continue;
      parent.set(edge.to, { prev: cur, step: edge.step });
      if (edge.to === goal) {
        const path: RouteStep[] = [];
        for (let k = goal; k !== start;) {
          const { prev, step } = parent.get(k)!;
          path.push(step);
          k = prev;
        }
        path.reverse();
        floorWalks.set(key, path);
        return path;
      }
      queue.push(edge.to);
    }
  }
  floorWalks.set(key, null);
  return null;
}

export function getNextQueueStep(
  floor: number,
  fromCol: number,
  fromRow: number,
  toCol: number,
  toRow: number,
  rooms: RoomInstance[],
): { col: number; row: number } | null {
  const walk = findFloorWalk(
    { floor, col: fromCol, row: fromRow },
    { floor, col: toCol, row: toRow },
    rooms,
  );
  if (!walk) return null;
  return walk.length <= 1 ? { col: toCol, row: toRow } : walk[0];
}

const QUEUE_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * Single-line high-density queue layout (any corridor/lobby shape: straight, L-turn, U-turn, S-snake).
 * - Builds ONE continuous ordered chain of walkable tiles from the lift door outward (no radial blobbing!)
 * - Packs QUEUE_SLOTS_PER_TILE (8) neatly staggered people inside every single tile along a smooth curve
 * - Provides exact forward `yaw` (facing the next person ahead / lift door) and smooth centerline coordinates
 *   so 3D visuals can draw the queue ribbon, direction chevrons, FRONT marker, and END marker unmistakably.
 */
export function getQueuePositions(
  shaft: LiftShaft,
  floor: number,
  rooms: RoomInstance[],
  count: number,
): QueueSlot[] {
  if (count <= 0) return [];
  const base = getBaseWalkableCache(rooms);
  const cacheKey = `${shaft.id}:${floor}:${shaft.col}:${shaft.row}:${shaft.doorFacing}`;
  let slots = base.queueSlots.get(cacheKey);
  if (slots && slots.length >= count) {
    return slots.slice(0, count);
  }

  const cells = base.cells;
  const start = getLiftDoorCell(shaft, floor);
  if (!cells.has(cellKey(floor, start.col, start.row))) {
    base.queueSlots.set(cacheKey, []);
    return [];
  }

  const targetLen = Math.max(count, 48);
  const neededTiles = Math.ceil(targetLen / QUEUE_SLOTS_PER_TILE);
  const initD = dirToDelta(shaft.doorFacing);

  // Step 1: Trace ONE continuous single-line tile chain (prefers straight runs, clean 90° turns, wall-hugging U/S snakes)
  const chain: Cell[] = [start];
  const visited = new Set<string>([cellKey(floor, start.col, start.row)]);
  let curDc = initD.dCol;
  let curDr = initD.dRow;

  const countUnvisitedNeighbors = (col: number, row: number): number => {
    let n = 0;
    for (const [dc, dr] of QUEUE_DIRS) {
      const k = cellKey(floor, col + dc, row + dr);
      if (!visited.has(k) && cells.has(k)) n++;
    }
    return n;
  };

  while (chain.length < neededTiles) {
    const cur = chain[chain.length - 1];
    let bestNext: { col: number; row: number; dc: number; dr: number; score: number } | null = null;

    for (const [dc, dr] of QUEUE_DIRS) {
      const nc = cur.col + dc;
      const nr = cur.row + dr;
      const k = cellKey(floor, nc, nr);
      if (visited.has(k) || !cells.has(k)) continue;

      let score = 0;
      if (dc === curDc && dr === curDr) {
        score += 12; // Strongly prefer continuing straight along the corridor/lobby
      } else if (dc === -curDr && dr === curDc) {
        score += 5.2; // Clean 90° right-hand turn (creates tidy U/S ribbons in open lobbies)
      } else if (dc === curDr && dr === -curDc) {
        score += 4.6; // Clean 90° left-hand turn
      } else {
        score += 1;
      }
      // Mild Warnsdorff bias hugs walls/edges cleanly instead of stranding dead-end pockets
      score -= countUnvisitedNeighbors(nc, nr) * 0.35;

      if (!bestNext || score > bestNext.score) {
        bestNext = { col: nc, row: nr, dc, dr, score };
      }
    }

    if (bestNext) {
      visited.add(cellKey(floor, bestNext.col, bestNext.row));
      chain.push({ floor, col: bestNext.col, row: bestNext.row });
      curDc = bestNext.dc;
      curDr = bestNext.dr;
      continue;
    }

    // Dead end reached before neededTiles: backtrack to the nearest tile with an unvisited branch
    let extended = false;
    for (let back = chain.length - 2; back >= 0; back--) {
      const anchor = chain[back];
      for (const [dc, dr] of QUEUE_DIRS) {
        const nc = anchor.col + dc;
        const nr = anchor.row + dr;
        const k = cellKey(floor, nc, nr);
        if (!visited.has(k) && cells.has(k)) {
          visited.add(k);
          chain.push({ floor, col: nc, row: nr });
          curDc = dc;
          curDr = dr;
          extended = true;
          break;
        }
      }
      if (extended) break;
    }
    if (!extended) break;
  }

  // Step 2: Sample QUEUE_SLOTS_PER_TILE (8) densely packed single-line slots inside each tile along a smooth curve
  slots = [];
  const clampInTile = (val: number, center: number) =>
    Math.max(center - 0.44, Math.min(center + 0.44, val));
  const doorFaceYaw = Math.atan2(-initD.dCol, -initD.dRow);

  for (let tIdx = 0; tIdx < chain.length; tIdx++) {
    const c = chain[tIdx];

    // Determine incoming direction (from previous tile / lift door into this tile)
    let inDc = initD.dCol;
    let inDr = initD.dRow;
    if (tIdx > 0) {
      const prev = chain[tIdx - 1];
      const ddc = c.col - prev.col;
      const ddr = c.row - prev.row;
      if (Math.abs(ddc) + Math.abs(ddr) === 1) {
        inDc = ddc;
        inDr = ddr;
      } else {
        // Branched from an earlier anchor tile: find any orthogonally adjacent earlier tile
        for (let b = tIdx - 1; b >= 0; b--) {
          const cand = chain[b];
          const ad = c.col - cand.col;
          const ar = c.row - cand.row;
          if (Math.abs(ad) + Math.abs(ar) === 1) {
            inDc = ad;
            inDr = ar;
            break;
          }
        }
      }
    }

    // Determine outgoing direction (from this tile toward next tile in the single line)
    let outDc = inDc;
    let outDr = inDr;
    if (tIdx + 1 < chain.length) {
      const next = chain[tIdx + 1];
      const ddc = next.col - c.col;
      const ddr = next.row - c.row;
      if (Math.abs(ddc) + Math.abs(ddr) === 1) {
        outDc = ddc;
        outDr = ddr;
      }
    }

    const isCorner = inDc !== outDc || inDr !== outDr;
    const p0Col = c.col - inDc * 0.43;
    const p0Row = c.row - inDr * 0.43;
    const p1Col = c.col;
    const p1Row = c.row;
    const p2Col = c.col + outDc * 0.43;
    const p2Row = c.row + outDr * 0.43;
    const staggerMag = isCorner ? 0.1 : 0.115;

    for (let k = 0; k < QUEUE_SLOTS_PER_TILE; k++) {
      const u = (k + 0.5) / QUEUE_SLOTS_PER_TILE;
      const inv = 1 - u;
      // Smooth quadratic Bezier spine through the tile (straight line when inDir == outDir, crisp arc on L-turns!)
      const centerCol = inv * inv * p0Col + 2 * inv * u * p1Col + u * u * p2Col;
      const centerRow = inv * inv * p0Row + 2 * inv * u * p1Row + u * u * p2Row;

      // Tangent pointing toward the TAIL (increasing u); negate to face FRONT!
      let tanCol = 2 * inv * (p1Col - p0Col) + 2 * u * (p2Col - p1Col);
      let tanRow = 2 * inv * (p1Row - p0Row) + 2 * u * (p2Row - p1Row);
      const tanLen = Math.hypot(tanCol, tanRow) || 1;
      tanCol /= tanLen;
      tanRow /= tanLen;

      // Alternating slight lateral shoulder stagger packs 8 people per tile cleanly with ~0.65m spacing!
      const perpCol = -tanRow;
      const perpRow = tanCol;
      const side = (k % 2 === 0 ? -1 : 1) * staggerMag;

      const slotCol = clampInTile(centerCol + perpCol * side, c.col);
      const slotRow = clampInTile(centerRow + perpRow * side, c.row);
      const yaw =
        tIdx === 0 && k === 0
          ? doorFaceYaw
          : Math.atan2(-tanCol, -tanRow);

      slots.push({
        floor,
        col: slotCol,
        row: slotRow,
        yaw,
        centerCol: clampInTile(centerCol, c.col),
        centerRow: clampInTile(centerRow, c.row),
      });
    }
  }

  // Fallback dense overflow if every reachable corridor tile on the floor is already full (> 8 pax/tile!)
  if (slots.length < count && chain.length > 0) {
    const baseCount = slots.length;
    for (let extra = baseCount; extra < count; extra++) {
      const tile = chain[extra % chain.length];
      const ringIdx = Math.floor(extra / chain.length);
      const angle = extra * 2.3999632; // Golden angle spiral inside the tile
      const rad = Math.min(0.42, 0.16 + ((ringIdx % 4) + 1) * 0.065);
      const col = clampInTile(tile.col + Math.cos(angle) * rad, tile.col);
      const row = clampInTile(tile.row + Math.sin(angle) * rad, tile.row);
      slots.push({
        floor,
        col,
        row,
        yaw: doorFaceYaw,
        centerCol: tile.col,
        centerRow: tile.row,
      });
    }
  }

  base.queueSlots.set(cacheKey, slots);
  return slots.slice(0, count);
}
