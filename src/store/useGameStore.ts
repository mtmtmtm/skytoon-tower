import { create } from "zustand";
import {
  formatFloorLabel,
  getMaxUnlockedFloor,
  GRID_COLS,
  LIFT_DEFS,
  MIN_FLOOR,
  ROOM_DEFS,
  SAVE_STORAGE_KEY,
} from "@/game/constants";
import { computeRoute } from "@/game/pathfinding";
import { createDemoTowerState, createFreshTowerState } from "@/game/presets";
import {
  computeMetrics,
  createNotification,
  createSoundEvent,
  nextEntityId,
  stepSimulation,
} from "@/game/simulation";
import type {
  BuildTool,
  CameraPreset,
  GameNotification,
  GameStoreState,
  Language,
  LiftCar,
  LiftPolicy,
  LiftShaft,
  LiftType,
  OverlayMode,
  RoomInstance,
  RoomType,
  SelectedEntity,
  SerializedTowerState,
} from "@/game/types";

const MAX_NOTIFICATIONS = 12;

function isRoomTool(tool: BuildTool): tool is RoomType {
  return tool !== "select" && tool !== "demolish" && tool !== "lift_standard" && tool !== "lift_express";
}

function isLiftTool(tool: BuildTool): tool is "lift_standard" | "lift_express" {
  return tool === "lift_standard" || tool === "lift_express";
}

function computeNewLiftSpan(
  floor: number,
  defaultSpan: number,
  maxUnlockedFloor: number
): { minFloor: number; maxFloor: number } {
  let minFloor = Math.max(MIN_FLOOR, Math.min(floor, maxUnlockedFloor));
  let maxFloor = Math.min(maxUnlockedFloor, minFloor + defaultSpan - 1);
  if (maxFloor <= minFloor) {
    minFloor = Math.max(MIN_FLOOR, maxFloor - defaultSpan + 1);
  }
  return { minFloor, maxFloor };
}

function pushNotif(list: GameNotification[], notif: GameNotification): GameNotification[] {
  const next = [notif, ...list];
  return next.length > MAX_NOTIFICATIONS ? next.slice(0, MAX_NOTIFICATIONS) : next;
}

function isValidSerializedTower(data: unknown): data is SerializedTowerState {
  if (!data || typeof data !== "object") return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.version === "number" &&
    typeof obj.funds === "number" &&
    typeof obj.day === "number" &&
    typeof obj.timeMinutes === "number" &&
    typeof obj.stars === "number" &&
    typeof obj.sandboxMode === "boolean" &&
    Array.isArray(obj.rooms) &&
    Array.isArray(obj.lifts)
  );
}

const initialDemo = createDemoTowerState();

export const useGameStore = create<GameStoreState>((set, get) => ({
  // Core world
  funds: initialDemo.funds,
  day: initialDemo.day,
  timeMinutes: initialDemo.timeMinutes,
  speed: 1,
  stars: initialDemo.stars,
  sandboxMode: initialDemo.sandboxMode,

  // Entities
  rooms: initialDemo.rooms,
  lifts: initialDemo.lifts,
  people: initialDemo.people,
  cars: initialDemo.cars,

  // UI & Interaction
  activeTool: "select",
  overlayMode: "none",
  cameraPreset: "iso_right",
  cameraPresetNonce: 0,
  selected: null,
  hoveredCell: null,
  language: "en",
  muted: false,
  showDashboard: false,
  showHelp: false,

  // Derived & Feedback
  metrics: initialDemo.metrics,
  notifications: initialDemo.notifications,
  lastSoundEvent: null,

  // Simulation Tick
  tick: (dtSeconds: number) => {
    const state = get();
    if (state.speed === 0 || dtSeconds <= 0) return;
    const next = stepSimulation(state, dtSeconds);
    set(next);
  },

  // UI & Controls
  setTool: (tool: BuildTool) =>
    set((state) => ({
      activeTool: tool,
      selected: tool === "select" ? state.selected : null,
      lastSoundEvent: createSoundEvent("click"),
    })),

  setSpeed: (speed: 0 | 1 | 2 | 4) =>
    set({
      speed,
      lastSoundEvent: createSoundEvent("click"),
    }),

  setOverlayMode: (mode: OverlayMode) =>
    set({
      overlayMode: mode,
      lastSoundEvent: createSoundEvent("click"),
    }),

  setCameraPreset: (preset: CameraPreset) =>
    set((state) => ({
      cameraPreset: preset,
      cameraPresetNonce: state.cameraPresetNonce + 1,
    })),

  setSelected: (sel: SelectedEntity | null) => set({ selected: sel }),

  setHoveredCell: (cell: { floor: number; col: number } | null) =>
    set({ hoveredCell: cell }),

  setLanguage: (lang: Language) => set({ language: lang }),

  toggleMute: () => set((state) => ({ muted: !state.muted })),

  toggleSandbox: () =>
    set((state) => {
      const nextSandbox = !state.sandboxMode;
      const notif = createNotification(
        "info",
        nextSandbox
          ? "Sandbox Mode ON: Unlimited budget & all 20 floors unlocked!"
          : "Sandbox Mode OFF: Normal budget & star floor limits restored.",
        nextSandbox
          ? "沙盒模式開啟：無限資金並解鎖全部 20 樓！"
          : "沙盒模式關閉：恢復正常預算與星級樓層限制。"
      );
      return {
        sandboxMode: nextSandbox,
        notifications: pushNotif(state.notifications, notif),
        lastSoundEvent: createSoundEvent("click"),
      };
    }),

  toggleDashboard: () => set((state) => ({ showDashboard: !state.showDashboard })),

  setShowHelp: (show: boolean) => set({ showHelp: show }),

  // Validation
  canPlaceAt: (tool: BuildTool, floor: number, col: number) => {
    const state = get();
    const maxUnlockedFloor = getMaxUnlockedFloor(state.stars, state.sandboxMode);

    if (tool === "select") {
      return { ok: false };
    }

    if (tool === "demolish") {
      if (col < 0 || col >= GRID_COLS || floor < MIN_FLOOR || floor > maxUnlockedFloor) {
        return {
          ok: false,
          reasonEn: "Out of buildable bounds",
          reasonZh: "超出建築範圍",
        };
      }
      const hasRoom = state.rooms.some(
        (r) => r.floor === floor && col >= r.col && col < r.col + r.width
      );
      const hasLift = state.lifts.some(
        (s) => s.col === col && floor >= s.minFloor && floor <= s.maxFloor
      );
      if (!hasRoom && !hasLift) {
        return {
          ok: false,
          reasonEn: "Nothing to demolish here",
          reasonZh: "此處沒有可拆除的設施",
        };
      }
      return { ok: true, cost: 0 };
    }

    if (isLiftTool(tool)) {
      const liftType: LiftType = tool === "lift_standard" ? "standard" : "express";
      const def = LIFT_DEFS[liftType];

      if (col < 0 || col >= GRID_COLS) {
        return {
          ok: false,
          reasonEn: "Column out of tower bounds",
          reasonZh: "欄位超出大樓範圍",
        };
      }
      if (floor < MIN_FLOOR || floor > maxUnlockedFloor) {
        return {
          ok: false,
          reasonEn: `Floor locked (max ${formatFloorLabel(maxUnlockedFloor)})`,
          reasonZh: `樓層尚未解鎖（最高 ${formatFloorLabel(maxUnlockedFloor)}）`,
        };
      }
      if (!state.sandboxMode && state.stars < def.minStars) {
        return {
          ok: false,
          reasonEn: `Requires ${def.minStars}★ tower rating`,
          reasonZh: `需要 ${def.minStars}★ 大樓評等`,
        };
      }

      const { minFloor, maxFloor } = computeNewLiftSpan(floor, def.defaultSpan, maxUnlockedFloor);
      if (maxFloor <= minFloor) {
        return {
          ok: false,
          reasonEn: "Lift shaft needs at least 2 floors",
          reasonZh: "電梯井至少需要跨越 2 個樓層",
        };
      }

      // Check collision with existing lift shafts in same column
      const liftOverlap = state.lifts.some(
        (s) => s.col === col && !(maxFloor < s.minFloor || minFloor > s.maxFloor)
      );
      if (liftOverlap) {
        return {
          ok: false,
          reasonEn: "Overlaps an existing lift shaft",
          reasonZh: "與現有電梯井重疊",
        };
      }

      // Lift shafts CAN pass through Lobby rooms, but cannot cut through non-lobby rooms
      const blockedByRoom = state.rooms.find(
        (r) =>
          r.type !== "lobby" &&
          r.floor >= minFloor &&
          r.floor <= maxFloor &&
          col >= r.col &&
          col < r.col + r.width
      );
      if (blockedByRoom) {
        return {
          ok: false,
          reasonEn: `Blocked by ${ROOM_DEFS[blockedByRoom.type].labelEn} on ${formatFloorLabel(blockedByRoom.floor)}`,
          reasonZh: `被 ${formatFloorLabel(blockedByRoom.floor)} 的${ROOM_DEFS[blockedByRoom.type].labelZh}阻擋`,
        };
      }

      const cost = state.sandboxMode ? 0 : def.baseCost;
      if (!state.sandboxMode && state.funds < def.baseCost) {
        return {
          ok: false,
          reasonEn: `Insufficient funds (need $${def.baseCost.toLocaleString()})`,
          reasonZh: `資金不足（需要 $${def.baseCost.toLocaleString()}）`,
          cost,
        };
      }

      return { ok: true, cost };
    }

    if (isRoomTool(tool)) {
      const def = ROOM_DEFS[tool];

      if (col < 0 || col + def.width > GRID_COLS) {
        return {
          ok: false,
          reasonEn: "Exceeds tower width",
          reasonZh: "超出大樓寬度範圍",
        };
      }
      if (floor < MIN_FLOOR || floor > maxUnlockedFloor) {
        return {
          ok: false,
          reasonEn: `Floor locked (max ${formatFloorLabel(maxUnlockedFloor)} at ${state.stars}★)`,
          reasonZh: `樓層尚未解鎖（${state.stars}★ 最高至 ${formatFloorLabel(maxUnlockedFloor)}）`,
        };
      }
      if (floor < def.minFloor || floor > def.maxFloor) {
        return {
          ok: false,
          reasonEn: `${def.labelEn} allowed on ${formatFloorLabel(def.minFloor)}–${formatFloorLabel(def.maxFloor)}`,
          reasonZh: `${def.labelZh}僅限建造於 ${formatFloorLabel(def.minFloor)}–${formatFloorLabel(def.maxFloor)}`,
        };
      }
      if (tool === "stairs" && floor + 1 > maxUnlockedFloor) {
        return {
          ok: false,
          reasonEn: "Upper floor for stairs is locked",
          reasonZh: "樓梯連接的上層尚未解鎖",
        };
      }
      if (!state.sandboxMode && state.stars < def.minStars) {
        return {
          ok: false,
          reasonEn: `Requires ${def.minStars}★ tower rating`,
          reasonZh: `需要 ${def.minStars}★ 大樓評等`,
        };
      }

      // Check collision with existing rooms on same floor
      const roomOverlap = state.rooms.some(
        (r) =>
          r.floor === floor &&
          col < r.col + r.width &&
          col + def.width > r.col
      );
      if (roomOverlap) {
        return {
          ok: false,
          reasonEn: "Space already occupied",
          reasonZh: "此位置已有設施",
        };
      }

      // Non-lobby rooms cannot overlap lift shafts; Lobby gracefully coexists with lift shafts
      if (tool !== "lobby") {
        const liftOverlap = state.lifts.some(
          (s) =>
            s.col >= col &&
            s.col < col + def.width &&
            floor >= s.minFloor &&
            floor <= s.maxFloor
        );
        if (liftOverlap) {
          return {
            ok: false,
            reasonEn: "Blocked by a lift shaft (only Lobby can span lifts)",
            reasonZh: "與電梯井衝突（僅大廳可跨越電梯井）",
          };
        }
      }

      const cost = state.sandboxMode ? 0 : def.cost;
      if (!state.sandboxMode && state.funds < def.cost) {
        return {
          ok: false,
          reasonEn: `Insufficient funds (need $${def.cost.toLocaleString()})`,
          reasonZh: `資金不足（需要 $${def.cost.toLocaleString()}）`,
          cost,
        };
      }

      return { ok: true, cost };
    }

    return { ok: false };
  },

  // Placement & Selection
  placeAt: (floor: number, col: number) => {
    const state = get();
    const tool = state.activeTool;

    if (tool === "demolish") {
      return state.demolishAt(floor, col);
    }

    if (tool === "select") {
      // Prefer non-lobby room -> lift shaft -> lobby room
      const nonLobby = state.rooms.find(
        (r) => r.type !== "lobby" && r.floor === floor && col >= r.col && col < r.col + r.width
      );
      if (nonLobby) {
        set({ selected: { kind: "room", id: nonLobby.id }, lastSoundEvent: createSoundEvent("click") });
        return true;
      }
      const shaft = state.lifts.find(
        (s) => s.col === col && floor >= s.minFloor && floor <= s.maxFloor
      );
      if (shaft) {
        set({ selected: { kind: "lift", id: shaft.id }, lastSoundEvent: createSoundEvent("click") });
        return true;
      }
      const lobby = state.rooms.find(
        (r) => r.type === "lobby" && r.floor === floor && col >= r.col && col < r.col + r.width
      );
      if (lobby) {
        set({ selected: { kind: "room", id: lobby.id }, lastSoundEvent: createSoundEvent("click") });
        return true;
      }
      set({ selected: null });
      return false;
    }

    const check = state.canPlaceAt(tool, floor, col);
    if (!check.ok) {
      set({ lastSoundEvent: createSoundEvent("error") });
      return false;
    }

    const cost = check.cost ?? 0;

    if (isLiftTool(tool)) {
      const liftType: LiftType = tool === "lift_standard" ? "standard" : "express";
      const def = LIFT_DEFS[liftType];
      const maxUnlockedFloor = getMaxUnlockedFloor(state.stars, state.sandboxMode);
      const { minFloor, maxFloor } = computeNewLiftSpan(floor, def.defaultSpan, maxUnlockedFloor);
      const shaftId = nextEntityId("lift");
      const startFloor = Math.max(minFloor, Math.min(maxFloor, floor));

      const newCar: LiftCar = {
        id: `${shaftId}-car-1`,
        shaftId,
        currentFloor: startFloor,
        targetFloor: null,
        direction: 0,
        doorTimer: 0,
        passengerIds: [],
        capacity: def.carCapacity,
        state: "idle",
      };

      const newShaft: LiftShaft = {
        id: shaftId,
        type: liftType,
        col,
        minFloor,
        maxFloor,
        cars: [newCar],
        policy: "balanced",
        speedFloorsPerSec: def.speedFloorsPerSec,
        tripsToday: 0,
        totalWaitSamples: 0,
        totalWaitTimeSec: 0,
        avgWaitSec: 0,
      };

      const nextLifts = [...state.lifts, newShaft];
      const metrics = computeMetrics(state.rooms, nextLifts, state.people, state.cars, state.metrics);

      set({
        funds: state.funds - cost,
        lifts: nextLifts,
        metrics,
        selected: { kind: "lift", id: shaftId },
        lastSoundEvent: createSoundEvent("build"),
      });
      return true;
    }

    if (isRoomTool(tool)) {
      const def = ROOM_DEFS[tool];
      const roomId = nextEntityId("room");
      const newRoom: RoomInstance = {
        id: roomId,
        type: tool,
        floor,
        col,
        width: def.width,
        occupants: 0,
        capacity: def.capacity,
        satisfaction: 80,
        dailyRevenue: 0,
        variant: Math.floor(Math.random() * 4),
      };

      const nextRooms = [...state.rooms, newRoom];
      const metrics = computeMetrics(nextRooms, state.lifts, state.people, state.cars, state.metrics);

      set({
        funds: state.funds - cost,
        rooms: nextRooms,
        metrics,
        lastSoundEvent: createSoundEvent("build"),
      });
      return true;
    }

    return false;
  },

  demolishAt: (floor: number, col: number) => {
    const state = get();

    // Priority: non-lobby room -> lift shaft -> lobby room
    const nonLobby = state.rooms.find(
      (r) => r.type !== "lobby" && r.floor === floor && col >= r.col && col < r.col + r.width
    );
    const shaft = !nonLobby
      ? state.lifts.find((s) => s.col === col && floor >= s.minFloor && floor <= s.maxFloor)
      : undefined;
    const lobby =
      !nonLobby && !shaft
        ? state.rooms.find(
            (r) => r.type === "lobby" && r.floor === floor && col >= r.col && col < r.col + r.width
          )
        : undefined;

    const targetRoom = nonLobby ?? lobby;

    if (targetRoom) {
      const refund = state.sandboxMode ? 0 : Math.round(ROOM_DEFS[targetRoom.type].cost * 0.5);
      const nextRooms = state.rooms.filter((r) => r.id !== targetRoom.id);
      const nextCars = state.cars.map((c) =>
        c.parkedRoomId === targetRoom.id
          ? { ...c, parkedRoomId: null, state: "leaving" as const, progress: 0 }
          : c
      );
      const nextPeople = state.people.map((p) => {
        if (p.destinationRoomId === targetRoom.id && p.state === "inside_room") {
          return { ...p, destinationRoomId: null, staySeconds: 0 };
        }
        return p;
      });
      const metrics = computeMetrics(nextRooms, state.lifts, nextPeople, nextCars, state.metrics);

      set({
        funds: state.funds + refund,
        rooms: nextRooms,
        cars: nextCars,
        people: nextPeople,
        metrics,
        selected:
          state.selected?.kind === "room" && state.selected.id === targetRoom.id
            ? null
            : state.selected,
        lastSoundEvent: createSoundEvent("demolish"),
      });
      return true;
    }

    if (shaft) {
      const def = LIFT_DEFS[shaft.type];
      const invested = def.baseCost + Math.max(0, shaft.cars.length - 1) * def.addCarCost;
      const refund = state.sandboxMode ? 0 : Math.round(invested * 0.5);
      const nextLifts = state.lifts.filter((s) => s.id !== shaft.id);
      const carIds = new Set(shaft.cars.map((c) => c.id));
      const nextPeople = state.people.flatMap((p) => {
        if (p.waitingShaftId === shaft.id || (p.ridingCarId && carIds.has(p.ridingCarId))) {
          const safeFloor = Math.round(p.floor);
          const reroute = computeRoute(
            safeFloor,
            p.col,
            p.targetFloor,
            p.targetCol,
            state.rooms,
            nextLifts
          );
          if (reroute) {
            return [
              {
                ...p,
                floor: safeFloor,
                waitingShaftId: null,
                ridingCarId: null,
                state: "walking" as const,
                route: reroute,
              },
            ];
          }
          const exitCol = p.col < GRID_COLS / 2 ? -0.6 : GRID_COLS - 0.4;
          const exitRoute = computeRoute(safeFloor, p.col, 0, exitCol, state.rooms, nextLifts);
          if (exitRoute) {
            return [
              {
                ...p,
                floor: safeFloor,
                destinationRoomId: null,
                targetFloor: 0,
                targetCol: exitCol,
                waitingShaftId: null,
                ridingCarId: null,
                state: "walking" as const,
                route: exitRoute,
              },
            ];
          }
          return [];
        }
        return [p];
      });
      const metrics = computeMetrics(state.rooms, nextLifts, nextPeople, state.cars, state.metrics);

      set({
        funds: state.funds + refund,
        lifts: nextLifts,
        people: nextPeople,
        metrics,
        selected:
          state.selected?.kind === "lift" && state.selected.id === shaft.id
            ? null
            : state.selected,
        lastSoundEvent: createSoundEvent("demolish"),
      });
      return true;
    }

    set({ lastSoundEvent: createSoundEvent("error") });
    return false;
  },

  // Lift Management
  setLiftPolicy: (shaftId: string, policy: LiftPolicy) =>
    set((state) => ({
      lifts: state.lifts.map((s) => (s.id === shaftId ? { ...s, policy } : s)),
      lastSoundEvent: createSoundEvent("click"),
    })),

  addLiftCar: (shaftId: string) => {
    const state = get();
    const shaft = state.lifts.find((s) => s.id === shaftId);
    if (!shaft) return false;

    const def = LIFT_DEFS[shaft.type];
    if (shaft.cars.length >= def.maxCars) {
      set({
        notifications: pushNotif(
          state.notifications,
          createNotification(
            "warning",
            `This ${def.labelEn} already has the maximum ${def.maxCars} cars.`,
            `此${def.labelZh}已達最大車廂數（${def.maxCars} 台）。`
          )
        ),
        lastSoundEvent: createSoundEvent("error"),
      });
      return false;
    }

    const cost = state.sandboxMode ? 0 : def.addCarCost;
    if (!state.sandboxMode && state.funds < def.addCarCost) {
      set({
        notifications: pushNotif(
          state.notifications,
          createNotification(
            "warning",
            `Need $${def.addCarCost.toLocaleString()} to add a new lift cabin.`,
            `新增電梯車廂需要 $${def.addCarCost.toLocaleString()}。`
          )
        ),
        lastSoundEvent: createSoundEvent("error"),
      });
      return false;
    }

    const spawnFloor =
      shaft.cars.length === 1
        ? shaft.maxFloor
        : Math.round((shaft.minFloor + shaft.maxFloor) / 2);

    const newCar: LiftCar = {
      id: nextEntityId(`${shaft.id}-car`),
      shaftId: shaft.id,
      currentFloor: spawnFloor,
      targetFloor: null,
      direction: 0,
      doorTimer: 0,
      passengerIds: [],
      capacity: def.carCapacity,
      state: "idle",
    };

    const nextLifts = state.lifts.map((s) =>
      s.id === shaftId ? { ...s, cars: [...s.cars, newCar] } : s
    );
    const metrics = computeMetrics(state.rooms, nextLifts, state.people, state.cars, state.metrics);

    set({
      funds: state.funds - cost,
      lifts: nextLifts,
      metrics,
      lastSoundEvent: createSoundEvent("build"),
    });
    return true;
  },

  extendLiftShaft: (shaftId: string, direction: "up" | "down") => {
    const state = get();
    const shaft = state.lifts.find((s) => s.id === shaftId);
    if (!shaft) return false;

    const def = LIFT_DEFS[shaft.type];
    const maxUnlockedFloor = getMaxUnlockedFloor(state.stars, state.sandboxMode);
    const nextFloor = direction === "up" ? shaft.maxFloor + 1 : shaft.minFloor - 1;

    if (direction === "up" && nextFloor > maxUnlockedFloor) {
      set({
        notifications: pushNotif(
          state.notifications,
          createNotification(
            "warning",
            `Cannot extend above ${formatFloorLabel(maxUnlockedFloor)} at ${state.stars}★.`,
            `${state.stars}★ 評等最高僅能延伸至 ${formatFloorLabel(maxUnlockedFloor)}。`
          )
        ),
        lastSoundEvent: createSoundEvent("error"),
      });
      return false;
    }

    if (direction === "down" && nextFloor < MIN_FLOOR) {
      set({
        notifications: pushNotif(
          state.notifications,
          createNotification(
            "warning",
            `Cannot extend below ${formatFloorLabel(MIN_FLOOR)}.`,
            `無法向下延伸超過 ${formatFloorLabel(MIN_FLOOR)}。`
          )
        ),
        lastSoundEvent: createSoundEvent("error"),
      });
      return false;
    }

    const otherLiftBlocked = state.lifts.some(
      (s) => s.id !== shaft.id && s.col === shaft.col && nextFloor >= s.minFloor && nextFloor <= s.maxFloor
    );
    if (otherLiftBlocked) {
      set({
        notifications: pushNotif(
          state.notifications,
          createNotification(
            "warning",
            `Blocked by another lift shaft at ${formatFloorLabel(nextFloor)}.`,
            `${formatFloorLabel(nextFloor)} 已被其他電梯井佔用。`
          )
        ),
        lastSoundEvent: createSoundEvent("error"),
      });
      return false;
    }

    const roomBlocked = state.rooms.find(
      (r) =>
        r.type !== "lobby" &&
        r.floor === nextFloor &&
        shaft.col >= r.col &&
        shaft.col < r.col + r.width
    );
    if (roomBlocked) {
      set({
        notifications: pushNotif(
          state.notifications,
          createNotification(
            "warning",
            `Blocked by ${ROOM_DEFS[roomBlocked.type].labelEn} on ${formatFloorLabel(nextFloor)}.`,
            `被 ${formatFloorLabel(nextFloor)} 的${ROOM_DEFS[roomBlocked.type].labelZh}阻擋。`
          )
        ),
        lastSoundEvent: createSoundEvent("error"),
      });
      return false;
    }

    const cost = state.sandboxMode ? 0 : def.extendCost;
    if (!state.sandboxMode && state.funds < def.extendCost) {
      set({
        notifications: pushNotif(
          state.notifications,
          createNotification(
            "warning",
            `Need $${def.extendCost.toLocaleString()} to extend shaft.`,
            `延伸電梯井需要 $${def.extendCost.toLocaleString()}。`
          )
        ),
        lastSoundEvent: createSoundEvent("error"),
      });
      return false;
    }

    const nextLifts = state.lifts.map((s) =>
      s.id === shaftId
        ? {
            ...s,
            maxFloor: direction === "up" ? nextFloor : s.maxFloor,
            minFloor: direction === "down" ? nextFloor : s.minFloor,
          }
        : s
    );
    const metrics = computeMetrics(state.rooms, nextLifts, state.people, state.cars, state.metrics);

    set({
      funds: state.funds - cost,
      lifts: nextLifts,
      metrics,
      lastSoundEvent: createSoundEvent("build"),
    });
    return true;
  },

  // Presets & Persistence
  loadDemoTower: () => {
    const demo = createDemoTowerState();
    set({
      funds: demo.funds,
      day: demo.day,
      timeMinutes: demo.timeMinutes,
      speed: 1,
      stars: demo.stars,
      sandboxMode: demo.sandboxMode,
      rooms: demo.rooms,
      lifts: demo.lifts,
      people: demo.people,
      cars: demo.cars,
      metrics: demo.metrics,
      notifications: demo.notifications,
      selected: null,
      activeTool: "select",
      lastSoundEvent: createSoundEvent("click"),
    });
  },

  startFreshTower: () => {
    const fresh = createFreshTowerState();
    set({
      funds: fresh.funds,
      day: fresh.day,
      timeMinutes: fresh.timeMinutes,
      speed: 1,
      stars: fresh.stars,
      sandboxMode: fresh.sandboxMode,
      rooms: fresh.rooms,
      lifts: fresh.lifts,
      people: fresh.people,
      cars: fresh.cars,
      metrics: fresh.metrics,
      notifications: fresh.notifications,
      selected: null,
      activeTool: "select",
      lastSoundEvent: createSoundEvent("click"),
    });
  },

  saveToLocalStorage: () => {
    const storage =
      typeof window !== "undefined"
        ? window.localStorage
        : typeof globalThis !== "undefined" && "localStorage" in globalThis
          ? globalThis.localStorage
          : undefined;
    if (!storage) return false;
    try {
      const state = get();
      const payload: SerializedTowerState = {
        version: 1,
        funds: state.funds,
        day: state.day,
        timeMinutes: state.timeMinutes,
        stars: state.stars,
        sandboxMode: state.sandboxMode,
        rooms: state.rooms,
        lifts: state.lifts,
      };
      storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
      set({
        notifications: pushNotif(
          state.notifications,
          createNotification(
            "success",
            `Tower saved (Day ${state.day}, ${state.stars}★)!`,
            `大樓存檔完成（第 ${state.day} 天，${state.stars}★）！`
          )
        ),
        lastSoundEvent: createSoundEvent("click"),
      });
      return true;
    } catch {
      const state = get();
      set({
        notifications: pushNotif(
          state.notifications,
          createNotification("warning", "Failed to save tower to browser storage.", "無法儲存大樓至瀏覽器空間。")
        ),
        lastSoundEvent: createSoundEvent("error"),
      });
      return false;
    }
  },

  loadFromLocalStorage: () => {
    const storage =
      typeof window !== "undefined"
        ? window.localStorage
        : typeof globalThis !== "undefined" && "localStorage" in globalThis
          ? globalThis.localStorage
          : undefined;
    if (!storage) return false;
    try {
      const raw = storage.getItem(SAVE_STORAGE_KEY);
      if (!raw) {
        const state = get();
        set({
          notifications: pushNotif(
            state.notifications,
            createNotification("info", "No saved tower found yet.", "目前尚未有大樓存檔。")
          ),
          lastSoundEvent: createSoundEvent("error"),
        });
        return false;
      }

      const parsed: unknown = JSON.parse(raw);
      if (!isValidSerializedTower(parsed)) {
        return false;
      }

      const restoredRooms: RoomInstance[] = parsed.rooms.map((r) => ({
        ...r,
        occupants: 0,
      }));
      const restoredLifts: LiftShaft[] = parsed.lifts.map((s) => ({
        ...s,
        cars: s.cars.map((c) => ({
          ...c,
          currentFloor: Math.max(s.minFloor, Math.min(s.maxFloor, Math.round(c.currentFloor))),
          targetFloor: null,
          direction: 0,
          doorTimer: 0,
          passengerIds: [],
          state: "idle",
        })),
      }));

      const metrics = computeMetrics(restoredRooms, restoredLifts, [], []);

      set((state) => ({
        funds: parsed.funds,
        day: parsed.day,
        timeMinutes: parsed.timeMinutes,
        stars: parsed.stars,
        sandboxMode: parsed.sandboxMode,
        rooms: restoredRooms,
        lifts: restoredLifts,
        people: [],
        cars: [],
        metrics,
        selected: null,
        activeTool: "select",
        notifications: pushNotif(
          state.notifications,
          createNotification(
            "success",
            `Loaded saved tower (Day ${parsed.day}, ${parsed.stars}★)!`,
            `已讀取大樓存檔（第 ${parsed.day} 天，${parsed.stars}★）！`
          )
        ),
        lastSoundEvent: createSoundEvent("click"),
      }));
      return true;
    } catch {
      return false;
    }
  },

  dismissNotification: (id: string) =>
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    })),
}));
