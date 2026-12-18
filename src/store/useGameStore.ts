import { create } from "zustand";
import {
  CONDO_BUYBACK_MULTIPLIER,
  TREASURE_REWARD,
  supportsRentTier,
  CONDO_SALE_PRICE,
  createInitialContracts,
  createInitialVipInspection,
  formatFloorLabel,
  FIRE_HELICOPTER_COST,
  getMaxUnlockedFloor,
  getRotatedDimensions,
  INITIAL_PLOT_BOUNDS,
  isFootfallLeasedRoom,
  LAND_EXPANSION_COST,
  LIFT_DEFS,
  LIFT_UPGRADE_TIERS,
  getLiftUpgradedStats,
  MAINTENANCE_REPAIR_COST,
  MIN_FLOOR,
  PLOT_EXPAND_STEP,
  PLOT_LIMITS,
  ROOM_DEFS,
  rotationToDir,
  STAR_REQUIREMENTS,
} from "@/game/constants";
import { computeTowerRating, isMaintainableRoomType, TOWER_AWARDS } from "@/game/rctMechanics";
import {
  assignLiftBanks,
  cellKey,
  computeRoute,
  doesLiftServeFloor,
  getLiftDoorCell,
  getNextQueueStep,
  getSkyLobbyFloors,
  getWalkableCells,
  roomContains,
  updateRoomConnectivity,
} from "@/game/pathfinding";
import {
  createDemoTowerState,
  createExampleTowerState,
  createFreshTowerState,
  EXAMPLE_TOWERS,
  makeLiftShaft,
  makeRoom,
} from "@/game/presets";
import {
  computeMetrics,
  createNotification,
  createSoundEvent,
  createVisualEffect,
  nextEntityId,
  makePerson,
  stepSimulation,
} from "@/game/simulation";
import {
  loadTowerSlot,
  parseAndMigrateTowerJson,
  saveTowerSlot,
  serializeTowerToJson,
} from "@/game/storage";
import type {
  BuildTool,
  CardinalDir,
  GameStoreState,
  LiftShaft,
  LiftZoneMode,
  RoomInstance,
  RoomType,
  SerializedTowerState,
  VisualEffectEvent,
} from "@/game/types";

import {
  createEngagementState,
  EXPEDITION_SITES,
  getRoomUpgradeCost,
  getRoomUpgradeMultiplier,
  MARKETING_CAMPAIGNS,
  RELIC_CATALOG,
  TECH_TREE,
} from "@/game/engagement";

interface UndoSnapshot {
  researchRefund: number;
  upgrade?: { roomId: string; funds: number };
  funds: number;
  rooms: RoomInstance[];
  lifts: LiftShaft[];
}

const MAX_UNDO_HISTORY = 15;
let undoStack: UndoSnapshot[] = [];
/** JSON snapshot of the player's tower before entering a gallery visit. */
let preVisitSnapshotJson: string | null = null;

function pushUndoSnapshot(state: GameStoreState, researchRefund = 0, upgrade?: UndoSnapshot["upgrade"]) {
  undoStack = [
    ...undoStack.slice(-(MAX_UNDO_HISTORY - 1)),
    {
      researchRefund,
      upgrade,
      funds: state.funds,
      rooms: state.rooms.map((r) => ({ ...r })),
      lifts: state.lifts.map((l) => ({
        ...l,
        car: { ...l.car, passengerIds: [...l.car.passengerIds] },
      })),
    },
  ];
}

function applyPermanentExpenseToUndoHistory(cost: number) {
  for (const snapshot of undoStack) snapshot.funds -= cost;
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

function isUpperOpeningFromBelow(
  rooms: RoomInstance[],
  floor: number,
  col: number,
  row: number,
  width = 1,
  depth = 1,
  placingType?: BuildTool,
) {
  const rect = { col, row, width, depth };
  return rooms.some(
    (r) =>
      r.floor === floor - 1 &&
      ((r.type === "stairs" && placingType !== "stairs") ||
        (r.type === "escalator" && placingType !== "escalator") ||
        r.type === "car_ramp" ||
        (r.heightFloors ?? ROOM_DEFS[r.type].heightFloors ?? 1) >= 2) &&
      overlaps(rect, r),
  );
}

function occupied(
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  floor: number,
  col: number,
  row: number,
  width = 1,
  depth = 1,
  placingType?: BuildTool,
) {
  const rect = { col, row, width, depth };
  return (
    rooms.some((r) => r.floor === floor && overlaps(rect, r)) ||
    isUpperOpeningFromBelow(rooms, floor, col, row, width, depth, placingType) ||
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
    rawLifts.map((l) => {
      const upgraded = getLiftUpgradedStats(l.type, l.upgradeLevel, state.unlockedTechs);
      return {
        ...l,
        speedFloorsPerSec: upgraded.speedFloorsPerSec,
        car: {
          ...l.car,
          capacity: upgraded.capacity,
          passengerIds: [...l.car.passengerIds],
        },
      };
    }),
  );
  const rooms = updateRoomConnectivity(rawRooms, lifts, state.plotBounds ?? INITIAL_PLOT_BOUNDS),
    walkable = getWalkableCells(rooms),
    skyLobbyFloors = getSkyLobbyFloors(rooms);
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
        doesLiftServeFloor(shaft, first.toFloor, skyLobbyFloors)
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
          undefined,
          p.role === "housekeeper" || p.role === "firefighter",
        );
        const source = getLiftDoorCell(shaft, first.fromFloor);
        if (
          tail && walkable.has(cellKey(landing.floor, landing.col, landing.row)) &&
          (p.state === "riding_lift" ||
            (doesLiftServeFloor(shaft, source.floor, skyLobbyFloors) &&
              getNextQueueStep(source.floor, p.col, p.row, source.col, source.row, rooms)))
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
      undefined,
      p.role === "housekeeper" || p.role === "firefighter",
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
      state.day,
      state.stars,
      state.unlockedTechs,
    ),
  };
}

function appendVisualEffect(
  list: VisualEffectEvent[],
  ev: VisualEffectEvent,
): VisualEffectEvent[] {
  return [...list, ev].slice(-12);
}

function buildSavePayload(
  s: GameStoreState,
  name?: string,
): SerializedTowerState {
  return {
    version: 4,
    ...(name ? { name } : {}),
    savedAt: Date.now(),
    funds: s.funds,
    day: s.day,
    timeMinutes: s.timeMinutes,
    stars: s.stars,
    sandboxMode: s.sandboxMode,
    treasureFound: s.treasureFound,
    plotBounds: s.plotBounds,
    rooms: s.rooms,
    lifts: s.lifts,
    contracts: s.contracts,
    researchPoints: s.researchPoints,
    unlockedTechs: s.unlockedTechs,
    relicInventory: s.relicInventory,
    earnedAwards: s.earnedAwards,
  };
}

function hydrateTowerState(data: SerializedTowerState) {
  const plotBounds = data.plotBounds ?? { ...INITIAL_PLOT_BOUNDS };
  const lifts = assignLiftBanks(
    data.lifts.map((l) => {
      const upgraded = getLiftUpgradedStats(l.type, l.upgradeLevel, data.unlockedTechs);
      return {
        ...l,
        upgradeLevel: l.upgradeLevel ?? 1,
        speedFloorsPerSec: upgraded.speedFloorsPerSec,
        zoneMode: l.zoneMode ?? "all",
        autoSchedule: l.autoSchedule ?? false,
        utilizationPct: 0,
        car: {
          ...l.car,
          capacity: upgraded.capacity,
          boardingIds: [],
          currentFloor: Math.round(l.car.currentFloor),
          targetFloor: null,
          direction: 0 as const,
          doorTimer: 0,
          passengerIds: [],
          state: "idle" as const,
          isFull: false,
        },
      };
    }),
  );
  const rooms = updateRoomConnectivity(
    data.rooms.map((r) => ({ ...r, occupants: 0 })),
    lifts,
    plotBounds,
  );
  const metrics = computeMetrics(rooms, lifts, [], [], undefined, data.timeMinutes, data.day, data.stars, data.unlockedTechs);
  return {
    ...createEngagementState(),
    researchPoints: data.researchPoints ?? 25,
    unlockedTechs: data.unlockedTechs ?? [],
    relicInventory: data.relicInventory ?? [],
    earnedAwards: data.earnedAwards ?? [],
    towerRatingScore: computeTowerRating(rooms, lifts, [], metrics).rating,
    quarterlyReport: null,
    treasureFound: data.treasureFound ?? false,
    plotBounds,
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
    vipInspection: createInitialVipInspection(),
    visualEffects: [],
    metrics,
    activeFloor: 0,
    canUndo: false,
    copiedFloor: null,
    selected: null,
    hoveredCell: null,
    lastSoundEvent: createSoundEvent("click"),
  };
}

const initial = createFreshTowerState();

export const useGameStore = create<GameStoreState>((set, get) => ({
  ...initial,
  ...createEngagementState(),
  towerRatingScore: 700,
  earnedAwards: [],
  repairRoom: (roomId) => {
    const s = get();
    const room = s.rooms.find(({ id }) => id === roomId);
    const cost = s.sandboxMode ? 0 : MAINTENANCE_REPAIR_COST;
    if (!room || !isMaintainableRoomType(room.type) || (!s.sandboxMode && s.funds < cost)) return false;
    if (!room.brokenDown && (room.reliability ?? 100) >= 100) return false;
    const condition = { reliability: 100, brokenDown: false };
    applyPermanentExpenseToUndoHistory(cost);
    for (const snapshot of undoStack) {
      const previous = snapshot.rooms.find(({ id }) => id === roomId);
      if (previous) Object.assign(previous, condition);
    }
    const rooms = s.rooms.map((entry) => entry.id === roomId ? { ...entry, ...condition } : entry);
    set({
      rooms,
      funds: s.funds - cost,
      towerRatingScore: computeTowerRating(rooms, s.lifts, s.people, s.metrics).rating,
      lastSoundEvent: createSoundEvent("clean"),
      visualEffects: appendVisualEffect(s.visualEffects, createVisualEffect("clean", room.floor, room.col, room.row, "FIXED!")),
    });
    return true;
  },
  repairLift: (shaftId) => {
    const s = get();
    const lift = s.lifts.find(({ id }) => id === shaftId);
    const cost = s.sandboxMode ? 0 : MAINTENANCE_REPAIR_COST;
    if (!lift || (!s.sandboxMode && s.funds < cost)) return false;
    if (!lift.brokenDown && (lift.reliability ?? 100) >= 100) return false;
    const condition = { reliability: 100, brokenDown: false };
    applyPermanentExpenseToUndoHistory(cost);
    for (const snapshot of undoStack) {
      const previous = snapshot.lifts.find(({ id }) => id === shaftId);
      if (previous) Object.assign(previous, condition);
    }
    const lifts = s.lifts.map((entry) => entry.id === shaftId ? { ...entry, ...condition } : entry);
    set({
      lifts,
      funds: s.funds - cost,
      towerRatingScore: computeTowerRating(s.rooms, lifts, s.people, s.metrics).rating,
      lastSoundEvent: createSoundEvent("clean"),
      visualEffects: appendVisualEffect(s.visualEffects, createVisualEffect("clean", Math.round(lift.car.currentFloor), lift.col, lift.row, "FIXED!")),
    });
    return true;
  },
  upgradeLift: (shaftId) => {
    const s = get();
    const lift = s.lifts.find(({ id }) => id === shaftId);
    if (!lift) return false;
    const currentLevel = lift.upgradeLevel ?? 1;
    if (currentLevel >= 3) return false;
    const nextLevel = (currentLevel + 1) as 2 | 3;
    const tier = LIFT_UPGRADE_TIERS[nextLevel];
    const cost = s.sandboxMode ? 0 : tier.cost;
    if (!s.sandboxMode && s.funds < cost) return false;
    const upgraded = getLiftUpgradedStats(lift.type, nextLevel, s.unlockedTechs);
    applyPermanentExpenseToUndoHistory(cost);
    const lifts = s.lifts.map((entry) =>
      entry.id === shaftId
        ? {
            ...entry,
            upgradeLevel: nextLevel,
            speedFloorsPerSec: upgraded.speedFloorsPerSec,
            car: {
              ...entry.car,
              capacity: upgraded.capacity,
              isFull: entry.car.passengerIds.length >= upgraded.capacity,
            },
          }
        : entry,
    );
    const metrics = computeMetrics(
      s.rooms,
      lifts,
      s.people,
      s.cars,
      s.metrics,
      s.timeMinutes,
      s.day,
      s.stars,
      s.unlockedTechs,
    );
    set({
      lifts,
      funds: s.funds - cost,
      metrics,
      lastSoundEvent: createSoundEvent("star_up"),
      visualEffects: appendVisualEffect(
        s.visualEffects,
        createVisualEffect("build", Math.round(lift.car.currentFloor), lift.col, lift.row, `LV.${nextLevel}`),
      ),
      notifications: [
        createNotification(
          "success",
          `Upgraded ${LIFT_DEFS[lift.type].labelEn} to ${tier.nameEn} (${upgraded.speedFloorsPerSec.toFixed(1)} fl/s, ${upgraded.capacity} pax)!`,
          `${LIFT_DEFS[lift.type].labelZh}已升級至 ${tier.nameZh}（${upgraded.speedFloorsPerSec.toFixed(1)} 層/秒、載重 ${upgraded.capacity} 人）！`,
        ),
        ...s.notifications,
      ].slice(0, 12),
    });
    return true;
  },
  setLiftInspection: (shaftId, inspectionInterval) => {
    const s = get();
    if (!s.lifts.some(({ id }) => id === shaftId)) return;
    const lifts = s.lifts.map((lift) => lift.id === shaftId ? { ...lift, inspectionInterval } : lift);
    for (const snapshot of undoStack) {
      const previous = snapshot.lifts.find(({ id }) => id === shaftId);
      if (previous) previous.inspectionInterval = inspectionInterval;
    }
    set({
      lifts,
      metrics: computeMetrics(s.rooms, lifts, s.people, s.cars, s.metrics, s.timeMinutes, s.day, s.stars, s.unlockedTechs),
    });
  },
  unlockTech: (techId) => {
    const s = get();
    const tech = TECH_TREE.find(({ id }) => id === techId);
    if (!tech || s.unlockedTechs.includes(techId) || s.funds < tech.costFunds || s.researchPoints < tech.costRp) return false;
    applyPermanentExpenseToUndoHistory(tech.costFunds);
    const unlockedTechs = [...s.unlockedTechs, techId];
    set({
      ...reconcile({ ...s, unlockedTechs }, s.rooms, s.lifts),
      unlockedTechs,
      funds: s.funds - tech.costFunds,
      researchPoints: s.researchPoints - tech.costRp,
    });
    return true;
  },
  upgradeRoom: (roomId) => {
    const s = get();
    const room = s.rooms.find(({ id }) => id === roomId);
    const cost = room && getRoomUpgradeCost(room);
    if (!room || !cost || s.funds < cost.funds || s.researchPoints < cost.rp) return false;
    pushUndoSnapshot(s, cost.rp, { roomId, funds: cost.funds });
    const baseCapacity = Math.round(room.capacity / getRoomUpgradeMultiplier(room.upgradeLevel));
    const rooms = s.rooms.map((r) => r.id === roomId ? {
      ...r,
      upgradeLevel: cost.nextLevel,
      capacity: Math.round(baseCapacity * getRoomUpgradeMultiplier(cost.nextLevel)),
    } : r);
    set({
      ...reconcile(s, rooms, s.lifts),
      funds: s.funds - cost.funds,
      researchPoints: s.researchPoints - cost.rp,
      canUndo: true,
      visualEffects: appendVisualEffect(s.visualEffects, createVisualEffect("build", room.floor, room.col, room.row, `Lv. ${cost.nextLevel}`)),
      lastSoundEvent: createSoundEvent("build"),
    });
    return true;
  },
  launchExpedition: (siteId) => {
    const s = get();
    const site = EXPEDITION_SITES.find(({ id }) => id === siteId);
    if (!site || s.activeExpedition || s.funds < site.costFunds) return false;
    applyPermanentExpenseToUndoHistory(site.costFunds);
    set({
      funds: s.funds - site.costFunds,
      activeExpedition: {
        siteId,
        remainingSec: site.durationSec,
        totalSec: site.durationSec,
        ready: false,
        rewardRelicId: site.pool[Math.floor(Math.random() * site.pool.length)],
      },
    });
    return true;
  },
  claimExpedition: () => {
    const s = get();
    if (!s.activeExpedition?.ready) return null;
    const relicId = s.activeExpedition.rewardRelicId;
    const relic = RELIC_CATALOG[relicId];
    const id = nextEntityId("relic");
    let uniqueId = id;
    while (s.relicInventory.some((entry) => entry.id === uniqueId)) uniqueId = nextEntityId("relic");
    set({
      activeExpedition: null,
      relicInventory: [...s.relicInventory, { id: uniqueId, relicId, foundDay: s.day }],
      notifications: [
        createNotification("success", `Expedition recovered ${relic.nameEn}!`, `探險隊帶回了${relic.nameZh}！`),
        ...s.notifications,
      ].slice(0, 12),
    });
    return relicId;
  },
  assignExhibit: (roomId, relicId) => {
    const s = get();
    const room = s.rooms.find(({ id }) => id === roomId);
    if (room?.type !== "museum") return false;
    if (relicId !== null && s.relicInventory.filter((entry) => entry.relicId === relicId).length <=
      s.rooms.filter((r) => r.id !== roomId && r.type === "museum" && r.exhibitId === relicId).length) return false;
    set({ rooms: s.rooms.map((r) => r.id === roomId ? { ...r, exhibitId: relicId } : r) });
    return true;
  },
  launchCampaign: (campaignId) => {
    const s = get();
    const campaign = MARKETING_CAMPAIGNS.find(({ id }) => id === campaignId);
    if (!campaign || s.activeCampaign || s.funds < campaign.costFunds) return false;
    applyPermanentExpenseToUndoHistory(campaign.costFunds);
    set({
      funds: s.funds - campaign.costFunds,
      activeCampaign: { id: campaignId, remainingSec: campaign.durationSec, totalSec: campaign.durationSec },
    });
    return true;
  },
  dismissPaBroadcast: () => set({ paBroadcast: null }),
  plotBounds: initial.plotBounds ?? { ...INITIAL_PLOT_BOUNDS },
  quarterlyReport: null,
  treasureFound: false,
  dismissQuarterlyReport: () => set({ quarterlyReport: null }),
  setRoomRentTier: (roomId, tier) => {
    const s = get();
    if (!s.rooms.some((r) => r.id === roomId && supportsRentTier(r.type)) || !["low", "normal", "high"].includes(tier)) return;
    const rooms = s.rooms.map((r) => r.id === roomId ? { ...r, rentTier: tier } : r);
    set(reconcile(s, rooms, s.lifts));
  },
  expandPlot: (dir) => {
    const s = get();
    const b = s.plotBounds ?? INITIAL_PLOT_BOUNDS;
    const next = { ...b };
    if (dir === "e") {
      if (b.maxCol >= PLOT_LIMITS.maxCol) return false;
      next.maxCol = Math.min(PLOT_LIMITS.maxCol, b.maxCol + PLOT_EXPAND_STEP);
    } else if (dir === "w") {
      if (b.minCol <= PLOT_LIMITS.minCol) return false;
      next.minCol = Math.max(PLOT_LIMITS.minCol, b.minCol - PLOT_EXPAND_STEP);
    } else if (dir === "s") {
      if (b.maxRow >= PLOT_LIMITS.maxRow) return false;
      next.maxRow = Math.min(PLOT_LIMITS.maxRow, b.maxRow + PLOT_EXPAND_STEP);
    } else if (dir === "n") {
      if (b.minRow <= PLOT_LIMITS.minRow) return false;
      next.minRow = Math.max(PLOT_LIMITS.minRow, b.minRow - PLOT_EXPAND_STEP);
    }
    const cost = s.sandboxMode ? 0 : LAND_EXPANSION_COST;
    if (!s.sandboxMode && s.funds < cost) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "warning",
            `Need $${LAND_EXPANSION_COST.toLocaleString()} to expand the building plot.`,
            `擴展基地面積需要 $${LAND_EXPANSION_COST.toLocaleString()}。`,
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }
    const cols = next.maxCol - next.minCol + 1;
    const rows = next.maxRow - next.minRow + 1;
    const updatedState = { ...s, plotBounds: next };
    set({
      ...reconcile(updatedState, s.rooms, s.lifts),
      plotBounds: next,
      funds: s.funds - cost,
      lastSoundEvent: createSoundEvent("land_expand"),
      notifications: [
        createNotification(
          "success",
          `Expanded tower complex plot to ${cols}×${rows}! Connect skybridges & twin wings!`,
          `基地已擴展至 ${cols}×${rows}！快打造相連的飯店與商辦複合雙塔吧！`,
        ),
        ...s.notifications,
      ].slice(0, 12),
    });
    return true;
  },
  loadExampleTower: (id) => {
    undoStack = [];
    const preset = createExampleTowerState(id);
    const meta = EXAMPLE_TOWERS.find((e) => e.id === id);
    set((s) => ({
      ...preset,
      towerRatingScore: 700,
      earnedAwards: [],
      ...createEngagementState(),
      plotBounds: preset.plotBounds ?? { ...INITIAL_PLOT_BOUNDS },
      quarterlyReport: null,
      treasureFound: false,
      speed: 1,
      activeFloor: 1,
      cutawayEnabled: true,
      buildRotation: 0,
      activeTool: "select",
      selected: null,
      hoveredCell: null,
      canUndo: false,
      copiedFloor: null,
      cameraPreset: "iso_right",
      cameraPresetNonce: s.cameraPresetNonce + 1,
      lastSoundEvent: createSoundEvent("star_up"),
      notifications: meta
        ? [
            createNotification(
              "star",
              `Loaded landmark: ${meta.nameEn}!`,
              `已載入經典地標：${meta.nameZh}！`,
            ),
            ...preset.notifications,
          ].slice(0, 12)
        : preset.notifications,
    }));
  },
  speed: 1,
  activeFloor: 1,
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
  // On by default so diegetic beds (crowd / footsteps / typing / stage) actually play after unlock.
  ambientEnabled: true,
  showDashboard: false,
  showHelp: false,
  showSaveModal: false,
  canUndo: false,
  copiedFloor: null,
  lastSoundEvent: null,
  visitSession: null,

  tick: (dt) => {
    if (get().speed && Number.isFinite(dt) && dt > 0) {
      let remaining = Math.min(dt, 10);
      while (remaining > 0) {
        const step = Math.min(remaining, 0.25);
        const current = get();
        const next = stepSimulation(current, step);
        // A contract stays completed when a build is undone. Its payout must also stay.
        if (undoStack.length && next.contracts) {
          const paid = next.contracts.reduce((sum, goal, index) =>
            goal.completed && !current.contracts[index]?.completed ? sum + goal.reward : sum, 0);
          if (paid) for (const snapshot of undoStack) snapshot.funds += paid;
        }
        if (next.earnedAwards && next.earnedAwards !== current.earnedAwards) {
          const reward = TOWER_AWARDS.reduce((sum, award) =>
            next.earnedAwards?.includes(award.id) && !current.earnedAwards.includes(award.id)
              ? sum + award.reward : sum, 0);
          for (const snapshot of undoStack) snapshot.funds += reward;
        }
        set(next);
        remaining -= step;
      }
    }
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
      buildRotation: (((s.buildRotation + 1) % 4) as 0 | 1 | 2 | 3),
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
  toggleAmbient: () => set((s) => ({ ambientEnabled: !s.ambientEnabled })),
  toggleSandbox: () => set((s) => ({ sandboxMode: !s.sandboxMode })),
  toggleDashboard: () => set((s) => ({ showDashboard: !s.showDashboard })),
  setShowHelp: (showHelp) => set({ showHelp }),
  setShowSaveModal: (showSaveModal) => set({ showSaveModal }),

  canPlaceAt: (tool, floor, col, row) => {
    const s = get(),
      b = s.plotBounds ?? INITIAL_PLOT_BOUNDS,
      fail = (reasonEn: string, reasonZh: string) => ({
        ok: false,
        reasonEn,
        reasonZh,
      });
    if (
      ![floor, col, row].every(Number.isInteger) ||
      floor < MIN_FLOOR ||
      floor > getMaxUnlockedFloor(s.stars, s.sandboxMode) ||
      col < b.minCol ||
      row < b.minRow ||
      col > b.maxCol ||
      row > b.maxRow
    )
      return fail("Outside the available floor grid.", "超出可用樓層範圍。");
    if (tool === "select" || tool === "demolish") return { ok: true, cost: 0 };
    let cost: number;
    if (isRoomTool(tool)) {
      const d = ROOM_DEFS[tool];
      if (!s.sandboxMode && s.stars < d.minStars)
        return fail(
          `Requires ${d.minStars}★ Tower (or Sandbox mode).`,
          `需要 ${d.minStars}★ 大樓（或開啟沙盒模式）。`,
        );
      const { width, depth } = getRotatedDimensions(d, s.buildRotation);
      cost = d.cost;
      if (floor < d.minFloor || floor > d.maxFloor)
        return fail(
          "This room is not allowed on this floor.",
          "此房間不適用於這一層。",
        );
      if (col + width > b.maxCol + 1 || row + depth > b.maxRow + 1)
        return fail(
          "The room extends beyond the current land plot (expand land to build further!).",
          "房間超出目前基地範圍（可先擴展基地面積！）。",
        );
      if (isUpperOpeningFromBelow(s.rooms, floor, col, row, width, depth, tool))
        return fail(
          "This space is occupied by a stairwell, car ramp, or 2-story hall rising from below.",
          "此空間被下方樓梯、坡道或挑高兩層設施佔用。",
        );
      if (occupied(s.rooms, s.lifts, floor, col, row, width, depth, tool))
        return fail(
          "Another room or lift occupies these tiles.",
          "此位置已有房間或升降機。",
        );
      if (tool === "door") {
        const onPerimeter =
          col === b.minCol || col === b.maxCol || row === b.minRow || row === b.maxRow;
        if (!onPerimeter) {
          return fail(
            "Building Doors must be placed on the outer edge of Ground Floor (G).",
            "建築大門必須建於一樓 (G) 的外圍邊界。",
          );
        }
      }
      if ((d.heightFloors ?? 1) >= 2 || tool === "car_ramp") {
        const maxUnlocked = getMaxUnlockedFloor(s.stars, s.sandboxMode);
        if (floor + 1 > maxUnlocked) {
          return fail(
            `Requires unlocked ${formatFloorLabel(floor + 1)} above for 2-floor clearance.`,
            `上方需解鎖 ${formatFloorLabel(floor + 1)} 以保留兩層空間。`,
          );
        }
        if (occupied(s.rooms, s.lifts, floor + 1, col, row, width, depth)) {
          return fail(
            "Upper floor space above this 2-story hall / ramp must be clear.",
            "此雙層挑高空間或坡道的正上方樓層必須保持空位。",
          );
        }
      }
      if (tool === "stairs" || tool === "escalator") {
        // Stairs & Mall Escalators must sit NEXT TO a walkable corridor or lobby (never replacing one)
        const walkable = getWalkableCells(s.rooms);
        let adjacentToWalkable = false;
        for (let dc = 0; dc < width && !adjacentToWalkable; dc++) {
          for (let dr = 0; dr < depth && !adjacentToWalkable; dr++) {
            if (
              [
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1],
              ].some(([oc, or]) => walkable.has(cellKey(floor, col + dc + oc, row + dr + or)))
            ) {
              adjacentToWalkable = true;
            }
          }
        }
        if (!adjacentToWalkable) {
          return fail(
            tool === "escalator"
              ? "Mall Escalator must be built next to a corridor or lobby."
              : "Stairs must be built next to a corridor or lobby.",
            tool === "escalator"
              ? "商場手扶梯必須建在走廊或大廳旁。"
              : "樓梯必須建在走廊或大廳旁。",
          );
        }
        // Matching tiles on floor + 1 must be empty OR vertically stacked same vertical-link type!
        const maxUnlocked = getMaxUnlockedFloor(s.stars, s.sandboxMode);
        if (floor + 1 > maxUnlocked) {
          return fail(
            `Cannot open a vertical link above unlocked ${maxUnlocked}F.`,
            `無法在已解鎖的 ${maxUnlocked}F 以上開設通道。`,
          );
        }
        const blockedAbove =
          s.rooms.some(
            (r) =>
              r.floor === floor + 1 &&
              r.type !== tool &&
              overlaps({ col, row, width, depth }, r),
          ) ||
          s.lifts.some(
            (l) =>
              floor + 1 >= l.minFloor &&
              floor + 1 <= l.maxFloor &&
              overlaps({ col, row, width, depth }, { ...l, width: 1, depth: 1 }),
          );
        if (blockedAbove) {
          return fail(
            tool === "escalator"
              ? "The 2×1 space on the floor above must be empty (or another stacked escalator)."
              : "The tile on the floor above must be empty (or another stair) for the rising stairwell.",
            tool === "escalator"
              ? "正上方樓層的 2×1 格位必須保持空位或為垂直堆疊的手扶梯。"
              : "正上方樓層的同格位必須保持空位或為垂直堆疊的樓梯。",
          );
        }
      }
    } else {
      if (tool !== "lift_standard" && tool !== "lift_express" && tool !== "lift_service")
        return fail("Unknown build tool.", "未知建造工具。");
      const d = LIFT_DEFS[tool === "lift_standard" ? "standard" : tool === "lift_service" ? "service" : "express"];
      if (!s.sandboxMode && s.stars < d.minStars)
        return fail(
          `Requires ${d.minStars}★ Tower (or Sandbox mode).`,
          `需要 ${d.minStars}★ 大樓（或開啟沙盒模式）。`,
        );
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
      const room =
          s.rooms.find((r) => roomContains(r, floor, col, row)) ??
          s.rooms.find(
            (r) =>
              (r.type === "stairs" ||
                r.type === "escalator" ||
                r.type === "car_ramp" ||
                (r.heightFloors ?? ROOM_DEFS[r.type].heightFloors ?? 1) >= 2) &&
              r.floor === floor - 1 &&
              col >= r.col &&
              col < r.col + r.width &&
              row >= r.row &&
              row < r.row + r.depth,
          ),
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
    let fxCol = col;
    let fxRow = row;
    if (isRoomTool(s.activeTool)) {
      // Combined Lobby & Corridor: placing "corridor" on Ground (0F) or Sky Lobby floors (5F, 10F, 15F) builds a Grand Lobby!
      const resolvedType: RoomType =
        s.activeTool === "corridor" && (floor === 0 || (floor > 0 && floor % 5 === 0))
          ? "lobby"
          : s.activeTool;
      const created = makeRoom(resolvedType, floor, col, row, s.buildRotation);
      created.builtAtTime = Date.now();
      if (resolvedType === "door") {
        const b = s.plotBounds ?? INITIAL_PLOT_BOUNDS;
        const rotDir = rotationToDir(s.buildRotation);
        const outwardDirs: CardinalDir[] = [];
        if (row === b.maxRow) outwardDirs.push("s");
        if (row === b.minRow) outwardDirs.push("n");
        if (col === b.minCol) outwardDirs.push("w");
        if (col === b.maxCol) outwardDirs.push("e");
        created.facing = outwardDirs.includes(rotDir) ? rotDir : (outwardDirs[0] ?? "s");
      }
      // Tenants do not appear immediately: leaseable shops/offices/restaurants start vacant & dark until floor footfall attracts them!
      if (isFootfallLeasedRoom(resolvedType)) {
        created.vacant = true;
        created.leaseProgress = 0;
        created.leaseAppeal = 0;
      }
      rooms = [...rooms, created];
      fxCol = created.col + (created.width - 1) / 2;
      fxRow = created.row + (created.depth - 1) / 2;
    } else {
      const type = s.activeTool === "lift_standard" ? "standard" : s.activeTool === "lift_service" ? "service" : "express",
        extent = span(
          floor,
          getMaxUnlockedFloor(s.stars, s.sandboxMode),
          LIFT_DEFS[type].defaultSpan,
        ),
        lift = makeLiftShaft(type, col, row, extent.minFloor, extent.maxFloor);
      lift.doorFacing = rotationToDir(s.buildRotation);
      lifts = [...lifts, lift];
    }
    const spent = check.cost ?? 0;
    const isSoldCondo = s.activeTool === "residential";
    const saleProceeds = !s.sandboxMode && isSoldCondo ? CONDO_SALE_PRICE : 0;
    const foundTreasure = !s.treasureFound && floor <= -2;
    const nextFunds = s.funds - spent + saleProceeds + (foundTreasure && !s.sandboxMode ? TREASURE_REWARD : 0);
    let nextEffects = appendVisualEffect(
      s.visualEffects,
      createVisualEffect(
        isSoldCondo ? "cash" : "build",
        floor,
        fxCol,
        fxRow,
        isSoldCondo && saleProceeds > 0
          ? `SOLD +$${saleProceeds.toLocaleString()}`
          : spent > 0
            ? `-$${spent.toLocaleString()}`
            : undefined,
      ),
    );
    if (foundTreasure) nextEffects = appendVisualEffect(nextEffects, createVisualEffect("treasure", floor, fxCol, fxRow, "+$25,000 TREASURE!"));
    let nextNotifications = isSoldCondo
      ? [
          createNotification(
            "success",
            `Sold Condo flat for +$${CONDO_SALE_PRICE.toLocaleString()}! Earns $${ROOM_DEFS.residential.baseRentOrFee}/day management fee (buyback if deleted: $${Math.round(CONDO_SALE_PRICE * CONDO_BUYBACK_MULTIPLIER).toLocaleString()}).`,
            `住宅已立即售出獲得 +$${CONDO_SALE_PRICE.toLocaleString()}！每日收取 $${ROOM_DEFS.residential.baseRentOrFee} 管理費（拆除須向屋主買回 $${Math.round(CONDO_SALE_PRICE * CONDO_BUYBACK_MULTIPLIER).toLocaleString()}）。`,
          ),
          ...s.notifications,
        ].slice(0, 12)
      : s.notifications;
    if (foundTreasure) nextNotifications = [createNotification("success", "You unearthed a buried Golden Treasure Chest! +$25,000!", "地下開挖發現埋藏的黃金寶箱！獲得 +$25,000！"), ...nextNotifications].slice(0, 12);
    set({
      ...reconcile(s, rooms, lifts),
      treasureFound: s.treasureFound || foundTreasure,
      funds: nextFunds,
      canUndo: undoStack.length > 0,
      visualEffects: nextEffects,
      notifications: nextNotifications,
      lastSoundEvent: createSoundEvent(foundTreasure ? "treasure" : isSoldCondo ? "cash" : "build"),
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

    // Sold Residential Condo flats require buying back from the owner at a higher price than sale price!
    if (room?.type === "residential") {
      const salePrice = room.salePrice ?? CONDO_SALE_PRICE;
      const buybackCost = s.sandboxMode
        ? 0
        : Math.round(salePrice * CONDO_BUYBACK_MULTIPLIER);
      if (!s.sandboxMode && s.funds < buybackCost) {
        set({
          lastSoundEvent: createSoundEvent("error"),
          notifications: [
            createNotification(
              "warning",
              `Need $${buybackCost.toLocaleString()} to buy back this sold condo from its owner before deleting!`,
              `拆除已售出住宅需支付 $${buybackCost.toLocaleString()} 向屋主買回產權！`,
            ),
            ...s.notifications,
          ].slice(0, 12),
        });
        return false;
      }
      pushUndoSnapshot(s);
      const fxCol = room.col + (room.width - 1) / 2;
      const fxRow = room.row + (room.depth - 1) / 2;
      set({
        ...reconcile(
          s,
          s.rooms.filter((r) => r.id !== room.id),
          s.lifts,
        ),
        funds: s.funds - buybackCost,
        selected: null,
        canUndo: undoStack.length > 0,
        visualEffects: appendVisualEffect(
          s.visualEffects,
          createVisualEffect(
            "demolish",
            floor,
            fxCol,
            fxRow,
            buybackCost > 0 ? `-$${buybackCost.toLocaleString()}` : undefined,
          ),
        ),
        notifications: buybackCost > 0
          ? [
              createNotification(
                "info",
                `Paid $${buybackCost.toLocaleString()} condo buyback to owner and removed flat.`,
                `已支付 $${buybackCost.toLocaleString()} 向屋主買回並拆除住宅。`,
              ),
              ...s.notifications,
            ].slice(0, 12)
          : s.notifications,
        lastSoundEvent: createSoundEvent("demolish"),
      });
      return true;
    }

    pushUndoSnapshot(s);
    const refund = s.sandboxMode
      ? 0
      : Math.round(
          (room ? ROOM_DEFS[room.type].cost : LIFT_DEFS[lift!.type].baseCost) *
            0.5,
        );
    const fxCol = room ? room.col + (room.width - 1) / 2 : col;
    const fxRow = room ? room.row + (room.depth - 1) / 2 : row;
    set({
      ...reconcile(
        s,
        s.rooms.filter((r) => r.id !== room?.id),
        s.lifts.filter((l) => l.id !== lift?.id),
      ),
      funds: s.funds + refund,
      selected: null,
      canUndo: undoStack.length > 0,
      visualEffects: appendVisualEffect(
        s.visualEffects,
        createVisualEffect(
          "demolish",
          floor,
          fxCol,
          fxRow,
          refund > 0 ? `+$${refund.toLocaleString()}` : undefined,
        ),
      ),
      lastSoundEvent: createSoundEvent("demolish"),
    });
    return true;
  },

  /**
   * Factorio-style Blueprint Clone: copies the active floor's layout one floor up!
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
    const prevCopied = s.copiedFloor;
    const items = sourceRooms.map((r) => ({
      type: r.type,
      col: r.col,
      row: r.row,
      width: r.width,
      depth: r.depth,
      facing: r.facing,
      variant: r.variant,
      ...(r.rentTier ? { rentTier: r.rentTier } : {}),
    }));
    set({ copiedFloor: { sourceFloor: s.activeFloor, items } });
    const ok = get().pasteFloor(targetFloor);
    set({ copiedFloor: prevCopied });
    return ok;
  },

  /**
   * Copies every room on the specified (or currently active) floor into the floor clipboard.
   */
  copyFloor: (floor?: number) => {
    const s = get();
    const sourceFloor = floor !== undefined && Number.isFinite(floor) ? Math.round(floor) : s.activeFloor;
    const sourceRooms = s.rooms.filter((r) => r.floor === sourceFloor);
    if (!sourceRooms.length) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "info",
            `${formatFloorLabel(sourceFloor)} is empty — nothing to copy.`,
            `${formatFloorLabel(sourceFloor)} 目前沒有房間可複製。`,
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }
    const items = sourceRooms.map((r) => ({
      type: r.type,
      col: r.col,
      row: r.row,
      width: r.width,
      depth: r.depth,
      facing: r.facing,
      variant: r.variant,
      ...(r.rentTier ? { rentTier: r.rentTier } : {}),
    }));
    set({
      copiedFloor: { sourceFloor, items },
      lastSoundEvent: createSoundEvent("click"),
      notifications: [
        createNotification(
          "info",
          `Copied ${formatFloorLabel(sourceFloor)} (${items.length} tiles/rooms). Select any floor and click Paste!`,
          `已複製 ${formatFloorLabel(sourceFloor)} 整層（${items.length} 個區塊），切換到任意樓層即可貼上！`,
        ),
        ...s.notifications,
      ].slice(0, 12),
    });
    return true;
  },

  clearCopiedFloor: () => set({ copiedFloor: null }),

  /**
   * Pastes the copied floor blueprint onto any selected unlocked floor (defaults to activeFloor).
   * Auto-converts Lobby <-> Corridor based on destination floor, validates bounds/unlocks/occupancy,
   * and pushes one atomic Undo snapshot.
   */
  pasteFloor: (targetFloorArg?: number) => {
    const s = get();
    const clip = s.copiedFloor;
    if (!clip || clip.items.length === 0) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "info",
            "Copy a floor first before pasting.",
            "請先複製任一樓層再進行貼上。",
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }
    const targetFloor =
      targetFloorArg !== undefined && Number.isFinite(targetFloorArg)
        ? Math.round(targetFloorArg)
        : s.activeFloor;
    const maxUnlocked = getMaxUnlockedFloor(s.stars, s.sandboxMode);
    if (targetFloor < MIN_FLOOR || targetFloor > maxUnlocked) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "warning",
            `Cannot paste onto locked floor ${formatFloorLabel(targetFloor)} (max ${formatFloorLabel(maxUnlocked)}).`,
            `無法貼上至未解鎖的 ${formatFloorLabel(targetFloor)}（目前上限 ${formatFloorLabel(maxUnlocked)}）。`,
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }

    const bounds = s.plotBounds ?? INITIAL_PLOT_BOUNDS;
    const isLobbyFloor = targetFloor === 0 || (targetFloor > 0 && targetFloor % 5 === 0);
    const toBuild: RoomInstance[] = [];
    let totalCost = 0;
    let totalCondoSales = 0;
    let skippedCount = 0;

    for (const item of clip.items) {
      // Automatically map Lobby <-> Corridor when pasting between lobby floors (0F, 5F, 10F...) and standard floors
      const resolvedType: RoomType =
        item.type === "lobby" || item.type === "corridor"
          ? isLobbyFloor
            ? "lobby"
            : "corridor"
          : item.type;
      const def = ROOM_DEFS[resolvedType];
      if (!s.sandboxMode && s.stars < def.minStars) {
        skippedCount++;
        continue;
      }
      if (targetFloor < def.minFloor || targetFloor > def.maxFloor) {
        skippedCount++;
        continue;
      }
      if (
        item.col < bounds.minCol ||
        item.row < bounds.minRow ||
        item.col + item.width > bounds.maxCol + 1 ||
        item.row + item.depth > bounds.maxRow + 1
      ) {
        skippedCount++;
        continue;
      }
      if (
        isUpperOpeningFromBelow(
          [...s.rooms, ...toBuild],
          targetFloor,
          item.col,
          item.row,
          item.width,
          item.depth,
          resolvedType,
        )
      ) {
        skippedCount++;
        continue;
      }
      if (
        occupied(
          [...s.rooms, ...toBuild],
          s.lifts,
          targetFloor,
          item.col,
          item.row,
          item.width,
          item.depth,
          resolvedType,
        )
      ) {
        skippedCount++;
        continue;
      }
      const rot: 0 | 1 = item.width === def.width ? 0 : 1;
      const cloned = makeRoom(resolvedType, targetFloor, item.col, item.row, rot);
      cloned.facing = item.facing;
      cloned.variant = item.variant;
      if (item.rentTier && supportsRentTier(resolvedType)) {
        cloned.rentTier = item.rentTier;
      }
      toBuild.push(cloned);
      totalCost += def.cost;
      if (resolvedType === "residential") {
        totalCondoSales += cloned.salePrice ?? CONDO_SALE_PRICE;
      }
    }

    if (!toBuild.length) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "info",
            `${formatFloorLabel(targetFloor)} is already occupied or incompatible with the copied floorplan.`,
            `${formatFloorLabel(targetFloor)} 已被佔用或無可貼上的相容房間。`,
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }

    const charge = s.sandboxMode ? 0 : totalCost;
    const condoBonus = s.sandboxMode ? 0 : totalCondoSales;
    if (!s.sandboxMode && s.funds < charge) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "warning",
            `Need $${charge.toLocaleString()} to paste onto ${formatFloorLabel(targetFloor)}.`,
            `貼上藍圖至 ${formatFloorLabel(targetFloor)} 需要 $${charge.toLocaleString()}。`,
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }

    pushUndoSnapshot(s);
    const nextRooms = [...s.rooms, ...toBuild];
    const skipNoteEn = skippedCount > 0 ? ` (${skippedCount} skipped)` : "";
    const skipNoteZh = skippedCount > 0 ? `（略過 ${skippedCount} 個不相容或已佔用格）` : "";
    set({
      ...reconcile(s, nextRooms, s.lifts),
      funds: s.funds - charge + condoBonus,
      activeFloor: targetFloor,
      cutawayEnabled: true,
      canUndo: undoStack.length > 0,
      visualEffects: appendVisualEffect(
        s.visualEffects,
        createVisualEffect("build", targetFloor, 4.5, 4.5, `+${toBuild.length}`),
      ),
      lastSoundEvent: createSoundEvent("build"),
      notifications: [
        createNotification(
          "success",
          `Pasted ${toBuild.length} blueprints from ${formatFloorLabel(clip.sourceFloor)} onto ${formatFloorLabel(targetFloor)}!${skipNoteEn}`,
          `已將 ${formatFloorLabel(clip.sourceFloor)} 的 ${toBuild.length} 個區塊貼上至 ${formatFloorLabel(targetFloor)}！${skipNoteZh}`,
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
    const upgrade = snap.upgrade;
    const originalRoom = upgrade && snap.rooms.find(({ id }) => id === upgrade.roomId);
    const rooms = originalRoom
      ? s.rooms.map((room) => room.id === originalRoom.id
        ? { ...room, capacity: originalRoom.capacity, upgradeLevel: originalRoom.upgradeLevel }
        : room)
      : snap.rooms;
    set({
      ...reconcile(s, rooms, upgrade ? s.lifts : snap.lifts),
      funds: upgrade ? s.funds + upgrade.funds : snap.funds,
      researchPoints: s.researchPoints + snap.researchRefund,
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
        (r) => !ROOM_DEFS[r.type].walkable && !r.connected,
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

  triggerVipInspection: () => {
    const s = get();
    if (
      s.vipInspection.active &&
      s.vipInspection.inspectorId &&
      s.people.some((p) => p.id === s.vipInspection.inspectorId)
    ) {
      set({
        notifications: [
          createNotification(
            "info",
            "A VIP Inspector is already touring your tower!",
            "VIP 評鑑員已在巡視您的高塔中！",
          ),
          ...s.notifications,
        ].slice(0, 12),
        lastSoundEvent: createSoundEvent("click"),
      });
      return false;
    }

    const lobby = s.rooms.find(
      (r) => r.type === "lobby" && r.floor === 0 && r.connected,
    );
    const destCandidates = s.rooms
      .filter(
        (r) =>
          r.connected &&
          (r.type === "commercial" ||
            r.type === "residential" ||
            r.type === "hotel" ||
            r.type === "cinema" ||
            r.type === "mall" ||
            r.type === "foodcourt"),
      )
      .sort((a, b) => b.floor - a.floor);

    const upperTargets = destCandidates.filter((r) => r.floor > 0);
    const pool = upperTargets.length > 0 ? upperTargets : destCandidates;

    if (!lobby || pool.length === 0) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "warning",
            "Connect a Ground Lobby and tenant rooms via lifts before inviting the VIP Inspector.",
            "邀請 VIP 評鑑員前，請先以電梯連通一樓大廳與租戶房間。",
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }

    let inspector = null;
    let chosenDest: RoomInstance | null = null;
    for (const candidate of pool) {
      const p = makePerson("vip", lobby, candidate, s.rooms, s.lifts);
      if (p) {
        p.isVipInspector = true;
        inspector = p;
        chosenDest = candidate;
        break;
      }
    }

    if (!inspector || !chosenDest) {
      set({
        lastSoundEvent: createSoundEvent("error"),
        notifications: [
          createNotification(
            "warning",
            "No valid lift/corridor route found for the VIP Inspector.",
            "找不到可供 VIP 評鑑員通行的電梯與走廊動線。",
          ),
          ...s.notifications,
        ].slice(0, 12),
      });
      return false;
    }

    const targetStar = Math.min(5, s.stars + 1);
    const req = STAR_REQUIREMENTS.find((r) => r.star === targetStar);
    const maxWaitAllowed = req ? Math.min(30, req.maxAvgWait) : 15;
    const people = [...s.people, inspector];

    set({
      people,
      metrics: computeMetrics(
        s.rooms,
        s.lifts,
        people,
        s.cars,
        s.metrics,
        s.timeMinutes,
        s.day,
        s.stars,
      ),
      vipInspection: {
        active: true,
        targetStar,
        inspectorId: inspector.id,
        maxWaitAllowed,
        observedWaitSec: 0,
        status: "inspecting",
      },
      visualEffects: appendVisualEffect(
        s.visualEffects,
        createVisualEffect("vip", lobby.floor, lobby.col, lobby.row, "VIP"),
      ),
      lastSoundEvent: createSoundEvent("vip"),
      notifications: [
        createNotification(
          "star",
          `VIP Inspector arrived! Deliver them to ${formatFloorLabel(chosenDest.floor)} with ≤${maxWaitAllowed}s wait for ${targetStar}★!`,
          `VIP 評鑑員已抵達大廳！請在候梯 ≤${maxWaitAllowed} 秒內送達 ${formatFloorLabel(chosenDest.floor)} 爭取 ${targetStar}★！`,
        ),
        ...s.notifications,
      ].slice(0, 12),
    });
    return true;
  },

  triggerFireDrill: () => {
    const s = get();
    if (s.rooms.some((r) => r.onFire)) return false;
    const eligible = s.rooms.filter((r) =>
      r.connected &&
      [
        "commercial",
        "residential",
        "hotel",
        "hotel_single",
        "mall",
        "foodcourt",
        "cinema",
        "gym",
        "pool",
        "conference",
        "hotel_restaurant",
      ].includes(r.type),
    );
    if (!eligible.length) return false;
    const target = eligible[Math.floor(Math.random() * eligible.length)];
    const rooms = s.rooms.map((r) => r.id === target.id ? { ...r, onFire: true, fireProgress: 100 } : r);
    set({
      rooms,
      metrics: computeMetrics(rooms, s.lifts, s.people, s.cars, s.metrics, s.timeMinutes, s.day, s.stars),
      lastSoundEvent: createSoundEvent("fire_alarm"),
      visualEffects: appendVisualEffect(s.visualEffects, createVisualEffect("fire", target.floor, target.col, target.row, "FIRE!")),
      notifications: [
        createNotification("warning", "Fire drill: fire reported!", "消防演練：火警通報！"),
        ...s.notifications,
      ].slice(0, 12),
    });
    return true;
  },

  callFireHelicopter: () => {
    const s = get();
    const fires = s.rooms.filter((r) => r.onFire);
    if (!fires.length || (!s.sandboxMode && s.funds < FIRE_HELICOPTER_COST)) return false;
    const rooms = s.rooms.map((r) => r.onFire ? { ...r, onFire: false, fireProgress: 0 } : r);
    let effects = s.visualEffects;
    for (const r of fires) effects = appendVisualEffect(effects, createVisualEffect("clean", r.floor, r.col, r.row, "EXTINGUISHED!"));
    set({
      rooms,
      funds: s.funds - (s.sandboxMode ? 0 : FIRE_HELICOPTER_COST),
      metrics: computeMetrics(rooms, s.lifts, s.people, s.cars, s.metrics, s.timeMinutes, s.day, s.stars),
      visualEffects: effects,
      lastSoundEvent: createSoundEvent("extinguish"),
      notifications: [
        createNotification("success", "Fire helicopter extinguished the fires.", "消防直升機已撲滅火勢！"),
        ...s.notifications,
      ].slice(0, 12),
    });
    return true;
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
      visualEffects: appendVisualEffect(
        s.visualEffects,
        createVisualEffect("build", floor, lift.col, lift.row),
      ),
      lastSoundEvent: createSoundEvent("build"),
    });
    return true;
  },

  loadDemoTower: () => {
    undoStack = [];
    preVisitSnapshotJson = null;
    const demo = createDemoTowerState();
    set((s) => ({
      ...demo,
      towerRatingScore: 700,
      earnedAwards: [],
      ...createEngagementState(),
      plotBounds: demo.plotBounds ?? { ...INITIAL_PLOT_BOUNDS },
      quarterlyReport: null, treasureFound: false,
      speed: 1,
      activeFloor: 0,
      cutawayEnabled: true,
      buildRotation: 0,
      activeTool: "select",
      selected: null,
      hoveredCell: null,
      canUndo: false,
      copiedFloor: null,
      visitSession: null,
      cameraPreset: "iso_right",
      cameraPresetNonce: s.cameraPresetNonce + 1,
      lastSoundEvent: null,
    }));
  },

  startFreshTower: () => {
    undoStack = [];
    preVisitSnapshotJson = null;
    const fresh = createFreshTowerState();
    set((s) => ({
      ...fresh,
      towerRatingScore: 700,
      earnedAwards: [],
      ...createEngagementState(),
      plotBounds: fresh.plotBounds ?? { ...INITIAL_PLOT_BOUNDS },
      quarterlyReport: null, treasureFound: false,
      speed: 1,
      activeFloor: 1,
      cutawayEnabled: true,
      buildRotation: 0,
      activeTool: "select",
      visitSession: null,
      selected: null,
      hoveredCell: null,
      canUndo: false,
      copiedFloor: null,
      cameraPreset: "iso_right",
      cameraPresetNonce: s.cameraPresetNonce + 1,
      lastSoundEvent: null,
    }));
  },

  saveToLocalStorage: (slotId = "slot-1", name?: string) => {
    try {
      const s = get();
      // Never overwrite the player's own slots while visiting someone else's tower.
      if (s.visitSession) return false;
      const save = buildSavePayload(s, name);
      if (!saveTowerSlot(slotId, save)) return false;
      set({
        notifications: [
          createNotification(
            "success",
            name ? `Saved "${name}".` : "Tower saved.",
            name ? `已儲存「${name}」。` : "大樓已儲存。",
          ),
          ...s.notifications,
        ].slice(0, 12),
        lastSoundEvent: createSoundEvent("click"),
      });
      return true;
    } catch {
      return false;
    }
  },

  loadFromLocalStorage: (slotId = "slot-1") => {
    try {
      const data = loadTowerSlot(slotId);
      if (!data) return false;
      undoStack = [];
      preVisitSnapshotJson = null;
      set({
        ...hydrateTowerState(data),
        visitSession: null,
        notifications: [
          createNotification(
            "success",
            data.name ? `Loaded "${data.name}".` : "Tower loaded.",
            data.name ? `已載入「${data.name}」。` : "已載入大樓存檔。",
          ),
          ...get().notifications,
        ].slice(0, 12),
      });
      return true;
    } catch {
      return false;
    }
  },

  exportTowerJson: () => {
    return serializeTowerToJson(buildSavePayload(get()));
  },

  importTowerJson: (raw: string) => {
    try {
      const data = parseAndMigrateTowerJson(raw);
      if (!data) {
        set((s) => ({
          lastSoundEvent: createSoundEvent("error"),
          notifications: [
            createNotification(
              "warning",
              "Invalid tower share JSON.",
              "無效的大樓分享代碼。",
            ),
            ...s.notifications,
          ].slice(0, 12),
        }));
        return false;
      }
      undoStack = [];
      preVisitSnapshotJson = null;
      set({
        ...hydrateTowerState(data),
        visitSession: null,
        notifications: [
          createNotification(
            "success",
            data.name
              ? `Imported "${data.name}"!`
              : "Tower blueprint imported!",
            data.name
              ? `已匯入「${data.name}」！`
              : "已成功匯入大樓藍圖！",
          ),
          ...get().notifications,
        ].slice(0, 12),
      });
      return true;
    } catch {
      return false;
    }
  },

  enterVisitTower: ({ towerId, title, authorName, data }) => {
    try {
      // Preserve the player's own tower so Exit can restore it.
      if (!get().visitSession) {
        preVisitSnapshotJson = serializeTowerToJson(buildSavePayload(get()));
      }
      undoStack = [];
      set({
        ...hydrateTowerState({ ...data, sandboxMode: true }),
        sandboxMode: true,
        visitSession: { towerId, title, authorName },
        activeTool: "select",
        notifications: [
          createNotification(
            "star",
            `Visiting "${title}" by ${authorName}`,
            `正在參觀「${title}」（作者：${authorName}）`,
          ),
          ...get().notifications,
        ].slice(0, 12),
        lastSoundEvent: createSoundEvent("star_up"),
      });
      return true;
    } catch {
      return false;
    }
  },

  exitVisitTower: () => {
    const session = get().visitSession;
    if (!session) return false;
    const snapshot = preVisitSnapshotJson;
    preVisitSnapshotJson = null;
    if (snapshot) {
      const data = parseAndMigrateTowerJson(snapshot);
      if (data) {
        undoStack = [];
        set({
          ...hydrateTowerState(data),
          visitSession: null,
          notifications: [
            createNotification(
              "success",
              "Returned to your tower.",
              "已返回你的大樓。",
            ),
            ...get().notifications,
          ].slice(0, 12),
          lastSoundEvent: createSoundEvent("click"),
        });
        return true;
      }
    }
    // Fallback if snapshot missing
    undoStack = [];
    set({
      ...createFreshTowerState(),
      visitSession: null,
      notifications: [
        createNotification(
          "warning",
          "Visit ended. Started a fresh tower.",
          "參觀結束，已開始新的大樓。",
        ),
      ],
      lastSoundEvent: createSoundEvent("click"),
    });
    return true;
  },

  dismissNotification: (id) =>
    set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
}));
