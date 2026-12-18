import { createInitialContracts, createInitialVipInspection, getLiftUpgradedStats, INITIAL_PLOT_BOUNDS } from "./constants";
import { createEngagementState } from "./engagement";
import { managementSnapshot, readManagement } from "./management";
import { assignLiftBanks, updateRoomConnectivity } from "./pathfinding";
import { computeTowerRating } from "./rctMechanics";
import { computeMetrics, createSoundEvent } from "./simulation";
import type { GameStoreState, SerializedTowerState } from "./types";

export function buildSavePayload(
  s: GameStoreState,
  name?: string,
): SerializedTowerState {
  return {
    version: 4,
    ...managementSnapshot(s),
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

export function hydrateTowerState(data: SerializedTowerState) {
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
    ...readManagement(data),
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
