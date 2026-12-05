import { create } from "zustand";
import {
  createInitialContracts,
  getMaxUnlockedFloor,
  getRotatedDimensions,
  GRID_COLS,
  GRID_ROWS,
  LIFT_DEFS,
  MAX_FLOOR_CAP,
  MIN_FLOOR,
  ROOM_DEFS,
  SAVE_STORAGE_KEY,
} from "@/game/constants";
import {
  assignLiftBanks,
  cellKey,
  computeRoute,
  doesLiftServeFloor,
  getLiftDoorCell,
  getWalkableCells,
  roomContains,
  updateRoomConnectivity,
} from "@/game/pathfinding";
import {
  createDemoTowerState,
  createFreshTowerState,
  makeLiftShaft,
  makeRoom,
} from "@/game/presets";
import {
  computeMetrics,
  createNotification,
  createSoundEvent,
  stepSimulation,
} from "@/game/simulation";
import type {
  BuildTool,
  CardinalDir,
  GameStoreState,
  LiftShaft,
  LiftZoneMode,
  RoomInstance,
  RoomType,
  SerializedTowerState,
} from "@/game/types";

interface UndoSnapshot {
  funds: number;
  rooms: RoomInstance[];
  lifts: LiftShaft[];
}

const MAX_UNDO_HISTORY = 15;
let undoStack: UndoSnapshot[] = [];

function pushUndoSnapshot(state: GameStoreState) {
  undoStack = [
    ...undoStack.slice(-(MAX_UNDO_HISTORY - 1)),
    {
      funds: state.funds,
      rooms: state.rooms.map((r) => ({ ...r })),
      lifts: state.lifts.map((l) => ({
        ...l,
        car: { ...l.car, passengerIds: [...l.car.passengerIds] },
      })),
    },
  ];
}

const isRoomTool = (tool: BuildTool): tool is RoomType =>
  Object.hasOwn(ROOM_DEFS, tool);

const overlaps = (
  a: { col: number; row: number; width: number; depth: number },
  b: { col: number; row: number; width: number; depth: number },
) =>
  a.col < b.col + b.width &&
  a.col + a.width > b.col &&
  a.row < b.row + b.depth &&
  a.row + a.depth > b.row;

function span(floor: number, max: number, size: number) {
  let minFloor = floor,
    maxFloor = Math.min(max, floor + size - 1);
  if (maxFloor === minFloor) minFloor = Math.max(MIN_FLOOR, maxFloor - 1);
  return { minFloor, maxFloor };
}

function occupied(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  floor: number,
  col: number,
  row: number,
  width = 1,
  depth = 1,
) {
  const rect = { col, row, width, depth };
  return (
    rooms.some((r) => r.floor === floor && overlaps(rect, r)) ||
    lifts.some(
      (l) =>
        floor >= l.minFloor &&
        floor <= l.maxFloor &&
        overlaps(rect, { ...l, width: 1, depth: 1 }),
    )
  );
}

function chooseLiftFacing(lift: LiftShaft, rooms: RoomInstance[]): CardinalDir {
  const cells = getWalkableCells(rooms);
  const dirs: CardinalDir[] = [lift.doorFacing, "s", "n", "e", "w"];
  let bestDir: CardinalDir = lift.doorFacing;
  let bestScore = -1;
  for (const dir of dirs) {
    let score = 0;
    for (let f = lift.minFloor; f <= lift.maxFloor; f++) {
      const c = getLiftDoorCell({ ...lift, doorFacing: dir }, f);
      if (cells.has(cellKey(c.floor, c.col, c.row))) score += f === 0 ? 3 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDir = dir;
    }
  }
  return bestScore > 0 ? bestDir : "s";
}

/** Reconcile changed circulation without disturbing passengers on unaffected trips. */
function reconcile(
  state: GameStoreState,
  rawRooms: RoomInstance[],
  rawLifts: LiftShaft[],
) {
  const lifts = assignLiftBanks(
    rawLifts.map((l) => ({
      ...l,
      car: { ...l.car, passengerIds: [...l.car.passengerIds] },
    })),
  );
  const rooms = updateRoomConnectivity(rawRooms, lifts),
    walkable = getWalkableCells(rooms);
  const additionsOnly =
    state.rooms.every((r) => rawRooms.some((n) => n.id === r.id)) &&
    state.lifts.every((l) =>
      rawLifts.some(
        (n) =>
          n.id === l.id &&
          n.minFloor <= l.minFloor &&
          n.maxFloor >= l.maxFloor &&
          (n.zoneMode ?? "all") === (l.zoneMode ?? "all"),
      ),
    );
  const people = state.people.flatMap((original) => {
    const p = {
      ...original,
      route: original.route.map((step) => ({ ...step })),
    };
    if (p.destinationRoomId && !rooms.some((r) => r.id === p.destinationRoomId))
      return [];
    if (additionsOnly || p.state === "inside_room") return [p];
    if (p.state === "riding_lift" || p.state === "waiting_lift") {
      const first = p.route[0],
        shaft = first?.shaftId
          ? lifts.find((l) => l.id === first.shaftId)
          : undefined;
      if (
        shaft &&
        first?.kind === "lift" &&
        doesLiftServeFloor(shaft, first.toFloor)
      ) {
        const landing = getLiftDoorCell(shaft, first.toFloor);
        const tail = computeRoute(
          landing.floor,
          landing.col,
          landing.row,
          p.targetFloor,
          p.targetCol,
          p.targetRow,
          rooms,
          lifts,
        );
        const source = getLiftDoorCell(shaft, first.fromFloor);
        if (
          tail &&
          (p.state === "riding_lift" ||
            walkable.has(cellKey(source.floor, source.col, source.row)))
        ) {
          p.route = [first, ...tail];
          return [p];
        }
      }
    }
    if (p.state === "riding_lift" || p.state === "using_stairs") {
      const candidates = [...walkable.values()].sort(
        (a, b) =>
          Math.abs(a.floor - p.floor) - Math.abs(b.floor - p.floor) ||
          Math.hypot(a.col - p.col, a.row - p.row) -
            Math.hypot(b.col - p.col, b.row - p.row),
      );
      if (!candidates.length) return [];
      Object.assign(p, candidates[0]);
    }
    const route = computeRoute(
      p.floor,
      p.col,
      p.row,
      p.targetFloor,
      p.targetCol,
      p.targetRow,
      rooms,
      lifts,
    );
    if (!route) return [];
    p.route = route;
    p.state = "walking";
    p.waitingShaftId = null;
    p.ridingCarId = null;
    p.queueIndex = -1;
    p.waitSeconds = 0;
    return [p];
  });
  for (const lift of lifts) {
    lift.car.passengerIds = lift.car.passengerIds.filter((id) =>
      people.some(
        (p) =>
          p.id === id &&
          p.state === "riding_lift" &&
          p.ridingCarId === lift.car.id,
      ),
    );
    lift.car.isFull = lift.car.passengerIds.length >= lift.car.capacity;
  }
  const cars = state.cars
    .filter(
      (c) => !c.parkedRoomId || rooms.some((r) => r.id === c.parkedRoomId),
    )
    .map((c) => ({ ...c }));
  for (const c of cars)
    if (c.ownerPersonId && !people.some((p) => p.id === c.ownerPersonId)) {
      c.state = "leaving";
      c.progress = 0;
    }
  return {
    rooms,
    lifts,
    people,
    cars,
    metrics: computeMetrics(
      rooms,
      lifts,
      people,
      cars,
      state.metrics,
      state.timeMinutes,
    ),
  };
}

function validSave(data: unknown): data is SerializedTowerState {
  if (!data || typeof data !== "object") return false;
  const d = data as SerializedTowerState;
  if (
    (d.version !== 2 && d.version !== 3) ||
    !Number.isFinite(d.funds) ||
    !Number.isInteger(d.day) ||
    d.day < 1 ||
    !Number.isFinite(d.timeMinutes) ||
    d.timeMinutes < 0 ||
    d.timeMinutes >= 1440 ||
    !Number.isInteger(d.stars) ||
    d.stars < 1 ||
    d.stars > 5 ||
    typeof d.sandboxMode !== "boolean" ||
    !Array.isArray(d.rooms) ||
    !Array.isArray(d.lifts) ||
    d.rooms.length > 2000 ||
    d.lifts.length > 100
  )
    return false;
  const ids = new Set<string>(),
    cells = new Set<string>(),
    dirs = ["n", "s", "e", "w"];
  const take = (floor: number, col: number, row: number) => {
    const key = cellKey(floor, col, row);
    if (cells.has(key)) return false;
    cells.add(key);
    return true;
  };
  for (const r of d.rooms) {
    if (
      !r ||
      typeof r.id !== "string" ||
      ids.has(r.id) ||
      !Object.hasOwn(ROOM_DEFS, r.type)
    )
      return false;
    ids.add(r.id);
    const def = ROOM_DEFS[r.type];
    const dimsMatch =
      (r.width === def.width && r.depth === def.depth) ||
      (r.width === def.depth && r.depth === def.width);
    if (
      ![r.floor, r.col, r.row].every(Number.isInteger) ||
      r.floor < def.minFloor ||
      r.floor > def.maxFloor ||
      r.col < 0 ||
      r.row < 0 ||
      !dimsMatch ||
      r.col + r.width > GRID_COLS ||
      r.row + r.depth > GRID_ROWS ||
      !dirs.includes(r.facing) ||
      r.capacity !== def.capacity ||
      ![r.satisfaction, r.dailyRevenue, r.variant].every(Number.isFinite) ||
      r.satisfaction < 0 ||
      r.satisfaction > 100
    )
      return false;
    for (let c = r.col; c < r.col + r.width; c++)
      for (let row = r.row; row < r.row + r.depth; row++)
        if (!take(r.floor, c, row)) return false;
  }
  for (const l of d.lifts) {
    if (
      !l ||
      typeof l.id !== "string" ||
      ids.has(l.id) ||
      !Object.hasOwn(LIFT_DEFS, l.type) ||
      "cars" in l
    )
      return false;
    ids.add(l.id);
    if (
      ![l.col, l.row, l.minFloor, l.maxFloor].every(Number.isInteger) ||
      l.col < 0 ||
      l.row < 0 ||
      l.col >= GRID_COLS ||
      l.row >= GRID_ROWS ||
      l.minFloor < MIN_FLOOR ||
      l.maxFloor > MAX_FLOOR_CAP ||
      l.minFloor >= l.maxFloor ||
      !dirs.includes(l.doorFacing) ||
      !["balanced", "up_peak", "down_peak", "express_mall"].includes(
        l.policy,
      ) ||
      !l.car
    )
      return false;
    const c = l.car;
    if (
      typeof c.id !== "string" ||
      c.shaftId !== l.id ||
      !Number.isFinite(c.currentFloor) ||
      c.currentFloor < l.minFloor ||
      c.currentFloor > l.maxFloor ||
      !Number.isInteger(c.capacity) ||
      c.capacity < 1 ||
      c.capacity > 20 ||
      !Array.isArray(c.passengerIds) ||
      !c.passengerIds.every((p) => typeof p === "string") ||
      ![
        l.tripsToday,
        l.fullRejectionsToday,
        l.totalWaitSamples,
        l.totalWaitTimeSec,
        l.avgWaitSec,
      ].every((v) => Number.isFinite(v) && v >= 0)
    )
      return false;
    for (let f = l.minFloor; f <= l.maxFloor; f++)
      if (!take(f, l.col, l.row)) return false;
  }
  return true;
}

const initial = createDemoTowerState();

export const useGameStore = create<GameStoreState>((set, get) => ({
  ...initial,
  speed: 1,
  activeFloor: 0,
  cutawayEnabled: true,
  buildRotation: 0,
  activeTool: "select",
  overlayMode: "none",
  cameraPreset: "iso_right",
  cameraPresetNonce: 0,
  selected: null,
  hoveredCell: null,
  language: "en",
  muted: false,
  masterVolume: 0.85,
  showDashboard: false,
  showHelp: false,
  canUndo: false,
  lastSoundEvent: null,

  tick: (dt) => {
    if (get().speed && Number.isFinite(dt) && dt > 0)
      set(stepSimulation(get(), dt));
  },

  setTool: (tool) =>
    set((s) => ({
      activeTool: tool,
      selected: tool === "select" ? s.selected : null,
      cutawayEnabled: tool === "select" ? s.cutawayEnabled : true,
      lastSoundEvent: createSoundEvent("click"),
    })),

  setSpeed: (speed) => set({ speed }),
  setOverlayMode: (overlayMode) => set({ overlayMode }),
  setCameraPreset: (cameraPreset) =>
    set((s) => ({ cameraPreset, cameraPresetNonce: s.cameraPresetNonce + 1 })),

  setActiveFloor: (floor) => {
    if (Number.isFinite(floor))
      set({
        activeFloor: Math.max(
          MIN_FLOOR,
          Math.min(
            getMaxUnlockedFloor(get().stars, get().sandboxMode),
            Math.round(floor),
          ),
        ),
        hoveredCell: null,
        selected: null,
      });
  },

  stepActiveFloor: (delta) => get().setActiveFloor(get().activeFloor + delta),
  toggleCutaway: () => set((s) => ({ cutawayEnabled: !s.cutawayEnabled })),
  setCutawayEnabled: (cutawayEnabled) => set({ cutawayEnabled }),

  toggleBuildRotation: () =>
    set((s) => ({
      buildRotation: s.buildRotation === 0 ? 1 : 0,
      lastSoundEvent: createSoundEvent("click"),
    })),

  setSelected: (selected) => set({ selected }),
  setHoveredCell: (hoveredCell) => set({ hoveredCell }),
  setLanguage: (language) => set({ language }),
  toggleMute: () => set((s) => ({ muted: !s.muted })),
  setMasterVolume: (masterVolume) =>
    set({
      masterVolume: Math.max(0, Math.min(1, masterVolume)),
      muted: masterVolume <= 0.01,
    }),
  toggleSandbox: () => set((s) => ({ sandboxMode: !s.sandboxMode })),
  toggleDashboard: () => set((s) => ({ showDashboard: !s.showDashboard })),
  setShowHelp: (showHelp) => set({ showHelp }),

  canPlaceAt: (tool, floor, col, row) => {
    const s = get(),
      fail = (reasonEn: string, reasonZh: string) => ({
        ok: false,
        reasonEn,
        reasonZh,
      });
    if (
      ![floor, col, row].every(Number.isInteger) ||
      floor < MIN_FLOOR ||
      floor > getMaxUnlockedFloor(s.stars, s.sandboxMode) ||
      col < 0 ||
      row < 0 ||
      col >= GRID_COLS ||
      row >= GRID_ROWS
    )
      return fail("Outside the available floor grid.", "超出可用樓層範圍。");
    if (tool === "select" || tool === "demolish") return { ok: true, cost: 0 };
    let cost: number;
    if (isRoomTool(tool)) {
      const d = ROOM_DEFS[tool];
      const { width, depth } = getRotatedDimensions(d, s.buildRotation);
      cost = d.cost;
      if (floor < d.minFloor || floor > d.maxFloor)
        return fail(
          "This room is not allowed on this floor.",
          "此房間不適用於這一層。",
        );
      if (col + width > GRID_COLS || row + depth > GRID_ROWS)
        return fail(
          "The room extends beyond the 10 × 10 floor.",
          "房間超出 10 × 10 樓層範圍。",
        );
      if (occupied(s.rooms, s.lifts, floor, col, row, width, depth))
        return fail(
          "Another room or lift occupies these tiles.",
          "此位置已有房間或升降機。",
        );
    } else {
      if (tool !== "lift_standard" && tool !== "lift_express")
        return fail("Unknown build tool.", "未知建造工具。");
      const d = LIFT_DEFS[tool === "lift_standard" ? "standard" : "express"];
      cost = d.baseCost;
      const extent = span(
        floor,
        getMaxUnlockedFloor(s.stars, s.sandboxMode),
        d.defaultSpan,
      );
      for (let f = extent.minFloor; f <= extent.maxFloor; f++)
        if (occupied(s.rooms, s.lifts, f, col, row))
          return fail(
            "The lift well must be clear on every served floor.",
            "升降機井在每層都必須暢通。",
          );
    }
    if (!s.sandboxMode && s.funds < cost)
      return fail("Not enough funds.", "資金不足。");
    return { ok: true, cost: s.sandboxMode ? 0 : cost };
  },

  placeAt: (floor, col, row) => {
    const s = get();
    if (s.activeTool === "demolish") return s.demolishAt(floor, col, row);
    if (s.activeTool === "select") {
      const room = s.rooms.find((r) => roomContains(r, floor, col, row)),
        lift = s.lifts.find(
          (l) =>
            l.col === col &&
            l.row === row &&
            floor >= l.minFloor &&
            floor <= l.maxFloor,
        );
      set({
        selected: room
          ? { kind: "room", id: room.id }
          : lift
            ? { kind: "lift", id: lift.id }
            : null,
      });
      return !!(room || lift);
    }
    const check = s.canPlaceAt(s.activeTool, floor, col, row);
    if (!check.ok) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification("warning", check.reasonEn!, check.reasonZh!),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }
    pushUndoSnapshot(s);
    let rooms = s.rooms,
      lifts = s.lifts;
    if (isRoomTool(s.activeTool))
      rooms = [
        ...rooms,
        makeRoom(s.activeTool, floor, col, row, s.buildRotation),
      ];
    else {
      const type = s.activeTool === "lift_standard" ? "standard" : "express",
        extent = span(
          floor,
          getMaxUnlockedFloor(s.stars, s.sandboxMode),
          LIFT_DEFS[type].defaultSpan,
        ),
        lift = makeLiftShaft(type, col, row, extent.minFloor, extent.maxFloor);
      lift.doorFacing = chooseLiftFacing(lift, rooms);
      lifts = [...lifts, lift];
    }
    set({
      ...reconcile(s, rooms, lifts),
      funds: s.funds - (check.cost ?? 0),
      canUndo: undoStack.length > 0,
      lastSoundEvent: createSoundEvent("build"),
    });
    return true;
  },

  demolishAt: (floor, col, row) => {
    const s = get();
    if (![floor, col, row].every(Number.isInteger)) return false;
    const room = s.rooms.find((r) => roomContains(r, floor, col, row)),
      lift = s.lifts.find(
        (l) =>
          l.col === col &&
          l.row === row &&
          floor >= l.minFloor &&
          floor <= l.maxFloor,
      );
    if (!room && !lift) return false;
    pushUndoSnapshot(s);
    const refund = s.sandboxMode
      ? 0
      : Math.round(
          (room ? ROOM_DEFS[room.type].cost : LIFT_DEFS[lift!.type].baseCost) *
            0.5,
        );
    set({
      ...reconcile(
        s,
        s.rooms.filter((r) => r.id !== room?.id),
        s.lifts.filter((l) => l.id !== lift?.id),
      ),
      funds: s.funds + refund,
      selected: null,
      canUndo: undoStack.length > 0,
      lastSoundEvent: createSoundEvent("demolish"),
    });
    return true;
  },

  /**
   * Factorio-style Blueprint Clone: copies the active floor's 10×10 layout one floor up!
   */
  cloneFloorUp: () => {
    const s = get();
    const targetFloor = s.activeFloor + 1;
    const maxUnlocked = getMaxUnlockedFloor(s.stars, s.sandboxMode);
    if (targetFloor > maxUnlocked) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "warning",
            `Cannot clone above unlocked ${maxUnlocked}F.`,
            `無法複製至未解鎖的 ${maxUnlocked}F 以上。`,
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }
    const sourceRooms = s.rooms.filter((r) => r.floor === s.activeFloor);
    if (!sourceRooms.length) return false;

    const toBuild: RoomInstance[] = [];
    let totalCost = 0;

    for (const r of sourceRooms) {
      const def = ROOM_DEFS[r.type];
      if (targetFloor < def.minFloor || targetFloor > def.maxFloor) continue;
      if (
        occupied(
          [...s.rooms, ...toBuild],
          s.lifts,
          targetFloor,
          r.col,
          r.row,
          r.width,
          r.depth,
        )
      ) {
        continue;
      }
      const rot: 0 | 1 = r.width === def.width ? 0 : 1;
      const cloned = makeRoom(r.type, targetFloor, r.col, r.row, rot);
      cloned.facing = r.facing;
      toBuild.push(cloned);
      totalCost += def.cost;
    }

    if (!toBuild.length) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "info",
            "Target floor is already occupied or incompatible.",
            "上方樓層已被佔用或無可複製房間。",
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }

    const charge = s.sandboxMode ? 0 : totalCost;
    if (!s.sandboxMode && s.funds < charge) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "warning",
            `Need $${charge.toLocaleString()} to clone this floor.`,
            `複製樓層藍圖需要 $${charge.toLocaleString()}。`,
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }

    pushUndoSnapshot(s);
    const nextRooms = [...s.rooms, ...toBuild];
    set({
      ...reconcile(s, nextRooms, s.lifts),
      funds: s.funds - charge,
      activeFloor: targetFloor,
      cutawayEnabled: true,
      canUndo: undoStack.length > 0,
      lastSoundEvent: createSoundEvent("build"),
      notifications: [
        createNotification(
          "success",
          `Cloned ${toBuild.length} blueprints onto ${targetFloor}F!`,
          `已複製 ${toBuild.length} 個區塊藍圖至 ${targetFloor}F！`,
        ),
        ...s.notifications,
      ].slice(0, 12),
    });
    return true;
  },

  undo: () => {
    const snap = undoStack.pop();
    if (!snap) return false;
    const s = get();
    set({
      ...reconcile(s, snap.rooms, snap.lifts),
      funds: snap.funds,
      selected: null,
      canUndo: undoStack.length > 0,
      lastSoundEvent: createSoundEvent("click"),
    });
    return true;
  },

  jumpToBottleneck: () => {
    const s = get();
    const { bottleneckFloor, bottleneckLiftId } = s.metrics;
    if (bottleneckFloor !== null) {
      set({
        activeFloor: bottleneckFloor,
        cutawayEnabled: true,
        activeTool: "select",
        selected: bottleneckLiftId
          ? { kind: "lift", id: bottleneckLiftId }
          : null,
        lastSoundEvent: createSoundEvent("click"),
      });
    } else if (s.metrics.disconnectedRooms > 0) {
      const broken = s.rooms.find(
        (r) => !ROOM_DEFS[r.type].walkable && r.type !== "utility" && !r.connected,
      );
      if (broken) {
        set({
          activeFloor: broken.floor,
          cutawayEnabled: true,
          activeTool: "select",
          selected: { kind: "room", id: broken.id },
          lastSoundEvent: createSoundEvent("click"),
        });
      }
    }
  },

  setLiftPolicy: (shaftId, policy) => {
    if (["balanced", "up_peak", "down_peak", "express_mall"].includes(policy))
      set((s) => ({
        lifts: s.lifts.map((l) =>
          l.id === shaftId ? { ...l, policy, autoSchedule: false } : l,
        ),
      }));
  },

  setLiftZoneMode: (shaftId, zoneMode: LiftZoneMode) => {
    if (!["all", "low", "high", "odd", "even"].includes(zoneMode)) return;
    const s = get();
    const lifts = s.lifts.map((l) =>
      l.id === shaftId ? { ...l, zoneMode } : l,
    );
    set({
      ...reconcile(s, s.rooms, lifts),
      lastSoundEvent: createSoundEvent("click"),
    });
  },

  toggleLiftAutoSchedule: (shaftId) =>
    set((s) => ({
      lifts: s.lifts.map((l) =>
        l.id === shaftId ? { ...l, autoSchedule: !l.autoSchedule } : l,
      ),
      lastSoundEvent: createSoundEvent("click"),
    })),

  applyLiftSettingsToBank: (shaftId) => {
    const s = get();
    const src = s.lifts.find((l) => l.id === shaftId);
    if (!src || !src.bankId) return;
    const lifts = s.lifts.map((l) =>
      l.bankId === src.bankId
        ? {
            ...l,
            policy: src.policy,
            zoneMode: src.zoneMode ?? "all",
            autoSchedule: !!src.autoSchedule,
          }
        : l,
    );
    set({
      ...reconcile(s, s.rooms, lifts),
      lastSoundEvent: createSoundEvent("build"),
      notifications: [
        createNotification(
          "success",
          `Synced schedule & zone to all wells in ${src.bankId}!`,
          `已將調度與樓層區段套用至整個 ${src.bankId} 電梯群組！`,
        ),
        ...s.notifications,
      ].slice(0, 12),
    });
  },

  extendLiftShaft: (shaftId, direction) => {
    const s = get(),
      lift = s.lifts.find((l) => l.id === shaftId);
    if (!lift) return false;
    const floor = direction === "up" ? lift.maxFloor + 1 : lift.minFloor - 1,
      cost = s.sandboxMode ? 0 : LIFT_DEFS[lift.type].extendCost;
    if (
      floor < MIN_FLOOR ||
      floor > getMaxUnlockedFloor(s.stars, s.sandboxMode) ||
      s.funds < cost ||
      occupied(
        s.rooms,
        s.lifts.filter((l) => l.id !== shaftId),
        floor,
        lift.col,
        lift.row,
      )
    )
      return false;
    pushUndoSnapshot(s);
    const lifts = s.lifts.map((l) =>
      l.id === shaftId
        ? {
            ...l,
            minFloor: Math.min(floor, l.minFloor),
            maxFloor: Math.max(floor, l.maxFloor),
          }
        : l,
    );
    set({
      ...reconcile(s, s.rooms, lifts),
      funds: s.funds - cost,
      canUndo: undoStack.length > 0,
      lastSoundEvent: createSoundEvent("build"),
    });
    return true;
  },

  loadDemoTower: () => {
    undoStack = [];
    set((s) => ({
      ...createDemoTowerState(),
      speed: 1,
      activeFloor: 0,
      cutawayEnabled: true,
      buildRotation: 0,
      activeTool: "select",
      selected: null,
      hoveredCell: null,
      canUndo: false,
      cameraPreset: "iso_right",
      cameraPresetNonce: s.cameraPresetNonce + 1,
      lastSoundEvent: null,
    }));
  },

  startFreshTower: () => {
    undoStack = [];
    set((s) => ({
      ...createFreshTowerState(),
      speed: 1,
      activeFloor: 0,
      cutawayEnabled: true,
      buildRotation: 0,
      activeTool: "select",
      selected: null,
      hoveredCell: null,
      canUndo: false,
      cameraPreset: "iso_right",
      cameraPresetNonce: s.cameraPresetNonce + 1,
      lastSoundEvent: null,
    }));
  },

  saveToLocalStorage: () => {
    try {
      const s = get();
      const save: SerializedTowerState = {
        version: 3,
        funds: s.funds,
        day: s.day,
        timeMinutes: s.timeMinutes,
        stars: s.stars,
        sandboxMode: s.sandboxMode,
        rooms: s.rooms,
        lifts: s.lifts,
        contracts: s.contracts,
      };
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
      set({
        notifications: [
          createNotification("success", "Tower saved.", "大樓已儲存。"),
          ...s.notifications,
        ].slice(0, 12),
        lastSoundEvent: createSoundEvent("click"),
      });
      return true;
    } catch {
      return false;
    }
  },

  loadFromLocalStorage: () => {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return false;
      const data: unknown = JSON.parse(raw);
      if (!validSave(data)) return false;
      undoStack = [];
      const lifts = assignLiftBanks(
        data.lifts.map((l) => ({
          ...l,
          speedFloorsPerSec: LIFT_DEFS[l.type].speedFloorsPerSec,
          zoneMode: l.zoneMode ?? "all",
          autoSchedule: l.autoSchedule ?? false,
          utilizationPct: 0,
          car: {
            ...l.car,
            capacity: LIFT_DEFS[l.type].carCapacity,
            currentFloor: Math.round(l.car.currentFloor),
            targetFloor: null,
            direction: 0 as const,
            doorTimer: 0,
            passengerIds: [],
            state: "idle" as const,
            isFull: false,
          },
        })),
      );
      const rooms = updateRoomConnectivity(
        data.rooms.map((r) => ({ ...r, occupants: 0 })),
        lifts,
      );
      set({
        funds: data.funds,
        day: data.day,
        timeMinutes: data.timeMinutes,
        stars: data.stars,
        sandboxMode: data.sandboxMode,
        rooms,
        lifts,
        people: [],
        cars: [],
        contracts: data.contracts ?? createInitialContracts(),
        telemetryHistory: [],
        metrics: computeMetrics(rooms, lifts, [], [], undefined, data.timeMinutes),
        activeFloor: 0,
        canUndo: false,
        selected: null,
        hoveredCell: null,
        lastSoundEvent: createSoundEvent("click"),
      });
      return true;
    } catch {
      return false;
    }
  },

  dismissNotification: (id) =>
    set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
}));
