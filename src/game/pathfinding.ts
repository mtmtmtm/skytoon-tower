import { isExpressStopFloor } from "./constants";
import type { LiftShaft, RoomInstance, RouteStep } from "./types";

const WALK_COST_PER_COL = 1 / 2.4; // ~0.417 sec per column walked
const STAIRS_COST_PER_FLOOR = 2.05; // Prefers nearby stairs for 1-2 floor hops, lifts for 3+
const NON_LOBBY_TRANSFER_PENALTY = 0.45; // Mild preference to transfer at Lobby / Sky Lobby floors

export function getLiftServedFloors(shaft: LiftShaft): number[] {
  const floors: number[] = [];
  for (let f = shaft.minFloor; f <= shaft.maxFloor; f += 1) {
    if (shaft.type === "standard" || isExpressStopFloor(shaft, f)) {
      floors.push(f);
    }
  }
  return floors;
}

export function doesLiftServeFloor(shaft: LiftShaft, floor: number): boolean {
  if (floor < shaft.minFloor || floor > shaft.maxFloor) return false;
  if (shaft.type === "standard") return true;
  return isExpressStopFloor(shaft, floor);
}

function estimateLiftWaitCost(shaft: LiftShaft): number {
  const carFactor = Math.max(1, shaft.cars.length * 0.78);
  const measuredWait = shaft.totalWaitSamples > 0 ? shaft.avgWaitSec : 4.2;
  const clampedWait = Math.max(2.2, Math.min(22, measuredWait));
  return clampedWait / carFactor + 1.4;
}

interface GraphEdge {
  to: number;
  cost: number;
  kind: "walk" | "lift" | "stairs";
  fromFloor: number;
  toFloor: number;
  col: number;
  shaftId?: string;
}

interface GraphNode {
  id: number;
  floor: number;
  col: number;
}

/**
 * Computes an optimal multi-hop route across floors using Dijkstra's algorithm
 * over walking segments, stairs/escalators, standard lifts, and express lifts.
 */
export function computeRoute(
  fromFloor: number,
  fromCol: number,
  toFloor: number,
  toCol: number,
  rooms: RoomInstance[],
  lifts: LiftShaft[]
): RouteStep[] | null {
  const startFloor = Math.round(fromFloor);
  const goalFloor = Math.round(toFloor);

  // Fast path: same floor -> direct walk
  if (startFloor === goalFloor) {
    return [
      {
        kind: "walk",
        fromFloor: startFloor,
        toFloor: goalFloor,
        col: toCol,
      },
    ];
  }

  // Track which floors have a lobby (mild preference for transfers)
  const lobbyFloors = new Set<number>();
  for (let i = 0; i < rooms.length; i += 1) {
    if (rooms[i].type === "lobby") {
      lobbyFloors.add(rooms[i].floor);
    }
  }

  const nodes: GraphNode[] = [];
  const nodeMap = new Map<string, number>();
  const nodesByFloor = new Map<number, GraphNode[]>();
  const adj: GraphEdge[][] = [];

  const getOrCreateNode = (floor: number, col: number): number => {
    const key = `${floor}:${col.toFixed(3)}`;
    const existing = nodeMap.get(key);
    if (existing !== undefined) return existing;

    const id = nodes.length;
    const node: GraphNode = { id, floor, col };
    nodes.push(node);
    nodeMap.set(key, id);
    adj.push([]);

    let floorList = nodesByFloor.get(floor);
    if (!floorList) {
      floorList = [];
      nodesByFloor.set(floor, floorList);
    }
    floorList.push(node);
    return id;
  };

  const startId = getOrCreateNode(startFloor, fromCol);
  const goalId = getOrCreateNode(goalFloor, toCol);

  // 1. Add stairs edges (connects room.floor <-> room.floor + 1 at room.col)
  for (let i = 0; i < rooms.length; i += 1) {
    const room = rooms[i];
    if (room.type !== "stairs") continue;
    const lowerId = getOrCreateNode(room.floor, room.col);
    const upperId = getOrCreateNode(room.floor + 1, room.col);

    adj[lowerId].push({
      to: upperId,
      cost: STAIRS_COST_PER_FLOOR,
      kind: "stairs",
      fromFloor: room.floor,
      toFloor: room.floor + 1,
      col: room.col,
    });
    adj[upperId].push({
      to: lowerId,
      cost: STAIRS_COST_PER_FLOOR,
      kind: "stairs",
      fromFloor: room.floor + 1,
      toFloor: room.floor,
      col: room.col,
    });
  }

  // 2. Add lift edges between all served stop floors in each operational shaft
  for (let sIdx = 0; sIdx < lifts.length; sIdx += 1) {
    const shaft = lifts[sIdx];
    if (shaft.cars.length === 0) continue;

    const stops = getLiftServedFloors(shaft);
    if (stops.length < 2) continue;

    const waitCost = estimateLiftWaitCost(shaft);
    const stopNodeIds = stops.map((f) => getOrCreateNode(f, shaft.col));

    for (let i = 0; i < stops.length; i += 1) {
      const f1 = stops[i];
      const u = stopNodeIds[i];
      for (let j = 0; j < stops.length; j += 1) {
        if (i === j) continue;
        const f2 = stops[j];
        const v = stopNodeIds[j];
        const travelCost = Math.abs(f2 - f1) / Math.max(0.5, shaft.speedFloorsPerSec);
        const transferBias =
          f2 !== goalFloor && !lobbyFloors.has(f2) ? NON_LOBBY_TRANSFER_PENALTY : 0;

        adj[u].push({
          to: v,
          cost: waitCost + travelCost + transferBias,
          kind: "lift",
          fromFloor: f1,
          toFloor: f2,
          col: shaft.col,
          shaftId: shaft.id,
        });
      }
    }
  }

  // 3. Connect adjacent nodes horizontally on each floor with bidirectional walk edges
  nodesByFloor.forEach((floorNodes, floor) => {
    if (floorNodes.length < 2) return;
    floorNodes.sort((a, b) => a.col - b.col);
    for (let i = 0; i < floorNodes.length - 1; i += 1) {
      const a = floorNodes[i];
      const b = floorNodes[i + 1];
      const cost = Math.abs(b.col - a.col) * WALK_COST_PER_COL;

      adj[a.id].push({
        to: b.id,
        cost,
        kind: "walk",
        fromFloor: floor,
        toFloor: floor,
        col: b.col,
      });
      adj[b.id].push({
        to: a.id,
        cost,
        kind: "walk",
        fromFloor: floor,
        toFloor: floor,
        col: a.col,
      });
    }
  });

  // 4. Dijkstra over nodes (small graph <= ~250 nodes, simple binary-heap-free or min-scan is ultra-fast)
  const n = nodes.length;
  const dist = new Float64Array(n);
  dist.fill(Infinity);
  const visited = new Uint8Array(n);
  const prevNode = new Int32Array(n);
  prevNode.fill(-1);
  const prevEdge: Array<GraphEdge | null> = new Array(n).fill(null);

  dist[startId] = 0;

  for (let iter = 0; iter < n; iter += 1) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i += 1) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }

    if (u === -1 || best === Infinity) break;
    if (u === goalId) break;
    visited[u] = 1;

    const edges = adj[u];
    for (let eIdx = 0; eIdx < edges.length; eIdx += 1) {
      const edge = edges[eIdx];
      if (visited[edge.to]) continue;
      const nd = best + edge.cost;
      if (nd < dist[edge.to]) {
        dist[edge.to] = nd;
        prevNode[edge.to] = u;
        prevEdge[edge.to] = edge;
      }
    }
  }

  if (dist[goalId] === Infinity) {
    return null;
  }

  // 5. Reconstruct path and collapse consecutive horizontal walks on the same floor
  const rawEdges: GraphEdge[] = [];
  let curr = goalId;
  while (curr !== startId && curr !== -1) {
    const edge = prevEdge[curr];
    if (!edge) break;
    rawEdges.push(edge);
    curr = prevNode[curr];
  }
  rawEdges.reverse();

  const steps: RouteStep[] = [];
  let cursorCol = fromCol;

  for (let i = 0; i < rawEdges.length; i += 1) {
    const edge = rawEdges[i];
    if (edge.kind === "walk") {
      if (Math.abs(edge.col - cursorCol) < 0.01) {
        continue;
      }
      const prev = steps[steps.length - 1];
      if (prev && prev.kind === "walk" && prev.fromFloor === edge.fromFloor) {
        prev.col = edge.col;
      } else {
        steps.push({
          kind: "walk",
          fromFloor: edge.fromFloor,
          toFloor: edge.toFloor,
          col: edge.col,
        });
      }
      cursorCol = edge.col;
    } else if (edge.kind === "lift") {
      steps.push({
        kind: "lift",
        fromFloor: edge.fromFloor,
        toFloor: edge.toFloor,
        col: edge.col,
        shaftId: edge.shaftId,
      });
      cursorCol = edge.col;
    } else {
      steps.push({
        kind: "stairs",
        fromFloor: edge.fromFloor,
        toFloor: edge.toFloor,
        col: edge.col,
      });
      cursorCol = edge.col;
    }
  }

  if (steps.length === 0) {
    steps.push({
      kind: "walk",
      fromFloor: goalFloor,
      toFloor: goalFloor,
      col: toCol,
    });
  }

  return steps;
}
