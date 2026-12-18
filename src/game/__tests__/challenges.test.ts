import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCity, startTyphoon } from "@/game/city";

let mockConnectedTowers = 1;
vi.mock("@/game/transit", () => ({
  connectedTowerCount: vi.fn(() => mockConnectedTowers),
  createTransit: () => ({}),
  parseTransit: () => ({}),
  stepTransit: () => ({}),
}));

import {
  ACHIEVEMENTS,
  buildScenarioInitialState,
  captureTimelapseFrame,
  computeWeeklyScore,
  createChallenges,
  decodeElevationRle,
  getCurrentWeeklyChallenge,
  getIsoWeekInfo,
  getScenarioProgressSnapshot,
  hasPriorGameBackup,
  MAX_TIMELAPSE_FRAMES,
  parseChallenges,
  resetChallengeRuntimeCaches,
  SCENARIOS,
  stepChallenges,
} from "@/game/challenges";
import {
  abandonChallengeAndRestorePriorGame,
  retryActiveChallenge,
  startScenarioRun,
  startWeeklyChallengeRun,
} from "@/components/ui/ChallengeActions";
import { appendTimelapseFrame, encodeElevationRle, parseTimelapseFrames } from "@/game/challengeTimelapse";
import { INITIAL_PLOT_BOUNDS, LAND_EXPANSION_COST, MAX_FLOOR_CAP } from "@/game/constants";
import { makeRoom } from "@/game/presets";
import { parseAndMigrateTowerJson, serializeTowerToJson } from "@/game/storage";
import type { GameStoreState, PersonAgent } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

function makeDummyPerson(id: string, role: PersonAgent["role"]): PersonAgent {
  return {
    id,
    role,
    floor: 0,
    col: 4,
    row: 4,
    targetFloor: 0,
    targetCol: 4,
    targetRow: 4,
    homeRoomId: null,
    destinationRoomId: null,
    carId: null,
    state: "walking",
    stress: 0,
    waitSeconds: 0,
    staySeconds: 10,
    shirtColor: "#fff",
    pantsColor: "#000",
    skinColor: "#fca",
    ridingCarId: null,
    waitingShaftId: null,
    queueIndex: -1,
    queueTimestamp: 0,
    rejectedByFullTimer: 0,
    route: [],
  };
}

function resetStoreForTest() {
  resetChallengeRuntimeCaches();
  mockConnectedTowers = 1;
  useGameStore.getState().startFreshTower();
  useGameStore.setState({
    city: createCity(),
    challenges: createChallenges(),
    transit: {} as GameStoreState["transit"],
    life: {} as GameStoreState["life"],
  });
}

describe("SkyToon Tower challenges & scenarios", () => {
  beforeEach(() => {
    resetStoreForTest();
  });

  it("generates valid, non-overlapping, save-migratable towers for all 8 scenarios", () => {
    expect(SCENARIOS).toHaveLength(8);
    for (const sc of SCENARIOS) {
      const preset = buildScenarioInitialState(sc.id);
      const json = serializeTowerToJson({
        version: 4,
        funds: preset.funds,
        day: preset.day,
        timeMinutes: preset.timeMinutes,
        stars: preset.stars,
        sandboxMode: preset.sandboxMode,
        plotBounds: preset.plotBounds,
        rooms: preset.rooms,
        lifts: preset.lifts,
        contracts: preset.contracts,
      });
      const parsed = parseAndMigrateTowerJson(json);
      expect(parsed, `Scenario ${sc.id} failed save validation`).not.toBeNull();
      expect(parsed?.rooms.length).toBeGreaterThan(5);
      expect(parsed?.lifts.length).toBeGreaterThan(0);
    }
  });

  it("sanitizes untrusted and malformed imports in parseChallenges", () => {
    expect(parseChallenges(null)).toEqual(createChallenges());
    expect(parseChallenges("corrupted")).toEqual(createChallenges());

    const dirty = parseChallenges({
      activeRun: {
        kind: "scenario",
        scenarioId: "first_property",
        status: "active",
        startedDay: -5,
        timeLimitDays: 999999,
        attempts: 0,
        streakMinutes: Number.NaN,
        currentScore: -100,
        bestScore: 9_999_999,
      },
      completedScenarios: {
        first_property: { bestDays: 5, bestScore: 3200, completedAt: 1000, attempts: 1 },
        fake_scenario: { bestDays: 1, bestScore: 999999, completedAt: 1000, attempts: 1 },
      },
      achievements: {
        first_win: { unlockedAt: 1000, day: 5 },
        hacked_badge: { unlockedAt: 1000, day: 1 },
      },
      leaderboardOptIn: "yes",
      leaderboardDisplayName: "alice.smith@secret-email.com",
      timelapse: [{ broken: true }],
    });

    expect(dirty.activeRun?.scenarioId).toBe("first_property");
    expect(dirty.activeRun?.startedDay).toBe(1);
    expect(dirty.activeRun?.attempts).toBe(1);
    expect(dirty.activeRun?.streakMinutes).toBe(0);
    expect(dirty.activeRun?.bestScore).toBeLessThanOrEqual(500_000);
    expect(dirty.completedScenarios.first_property?.bestDays).toBe(5);
    expect("fake_scenario" in dirty.completedScenarios).toBe(false);
    expect(dirty.achievements.first_win?.day).toBe(5);
    expect("hacked_badge" in dirty.achievements).toBe(false);
    expect(dirty.leaderboardOptIn).toBe(false);
    expect(dirty.leaderboardDisplayName).not.toContain("@");
    expect(dirty.leaderboardDisplayName).toBe("alicesmith");
    expect(dirty.timelapse).toEqual([]);
  });

  it("wins and loses First Property cleanly within its 30-day window", () => {
    expect(startScenarioRun("first_property")).toBe(true);
    let state = useGameStore.getState();
    expect(state.challenges.activeRun?.scenarioId).toBe("first_property");
    expect(state.funds).toBe(24000);

    // Timeout loss on Day 31
    const lossPatch = stepChallenges({ ...state, day: 31 }, 0.25);
    expect(lossPatch.challenges?.activeRun?.status).toBe("lost");

    // Win when profitable & funded
    const winPatch = stepChallenges(
      {
        ...state,
        day: 12,
        funds: 42000,
        metrics: { ...state.metrics, netCashflow: 1850, disconnectedRooms: 0 },
      },
      0.25,
    );
    expect(winPatch.challenges?.activeRun?.status).toBe("won");
    expect(winPatch.challenges?.completedScenarios.first_property?.bestDays).toBe(12);
    expect(winPatch.challenges?.achievements.first_win).toBeDefined();
  });

  it("tracks cumulative unique daily shoppers for Shopping Paradise and resets on new day", () => {
    expect(startScenarioRun("shopping_paradise")).toBe(true);
    let state = useGameStore.getState();

    // Seed 600 shoppers in tick 1
    const batch1 = Array.from({ length: 600 }, (_, i) => makeDummyPerson(`shopper-a-${i}`, "shopper"));
    const p1 = stepChallenges(
      { ...state, people: batch1, metrics: { ...state.metrics, shoppers: 600, avgSatisfaction: 75 } },
      0.25,
    );
    expect(p1.challenges?.dailyTracker.shoppersToday).toBe(600);
    expect(p1.challenges?.activeRun?.status).toBe("active");

    // Same 600 shoppers should NOT double count; 420 new shoppers cross 1000!
    const batch2 = [
      ...batch1.slice(0, 100),
      ...Array.from({ length: 420 }, (_, i) => makeDummyPerson(`shopper-b-${i}`, "shopper")),
    ];
    const p2 = stepChallenges(
      {
        ...state,
        challenges: p1.challenges!,
        people: batch2,
        metrics: { ...state.metrics, shoppers: 520, avgSatisfaction: 74 },
      },
      0.25,
    );
    expect(p2.challenges?.dailyTracker.shoppersToday).toBe(1020);
    expect(p2.challenges?.activeRun?.status).toBe("won");

    // New day resets daily shopper count cleanly
    const p3 = stepChallenges(
      { ...state, day: 2, challenges: p1.challenges!, people: [] },
      0.25,
    );
    expect(p3.challenges?.dailyTracker.day).toBe(2);
    expect(p3.challenges?.dailyTracker.shoppersToday).toBe(0);
  });

  it("enforces zoning freeze on Parking Nightmare and completes after sustained clear flow", () => {
    expect(startScenarioRun("parking_nightmare")).toBe(true);
    const state = useGameStore.getState();

    // Attempting to expand plot gets automatically reverted & refunded!
    const expanded = { ...INITIAL_PLOT_BOUNDS, maxCol: INITIAL_PLOT_BOUNDS.maxCol + 2 };
    const freezePatch = stepChallenges({ ...state, plotBounds: expanded }, 0.25);
    expect(freezePatch.plotBounds).toEqual(INITIAL_PLOT_BOUNDS);
    expect(freezePatch.funds).toBe(state.funds + LAND_EXPANSION_COST);

    // Sustained clear flow for 45 game minutes (11.25s * 4 = 45 min) wins!
    const clearState: GameStoreState = {
      ...state,
      cars: [],
      metrics: {
        ...state.metrics,
        parkingCapacity: 26,
        avgLiftWaitSec: 9,
        efficiencyScore: 84,
        population: 30,
      },
    };
    const winPatch = stepChallenges(clearState, 12);
    expect(winPatch.challenges?.activeRun?.status).toBe("won");
  });

  it("enforces max 3 lifts on Monday Morning and wins at 500 daily workers", () => {
    expect(startScenarioRun("monday_morning")).toBe(true);
    const state = useGameStore.getState();
    expect(state.lifts.length).toBe(3);

    // Adding a 4th lift triggers warning and blocks win even with 500 workers
    const extraLift = { ...state.lifts[0], id: "lift-extra-4", col: 7 };
    const workers = Array.from({ length: 510 }, (_, i) => makeDummyPerson(`w-${i}`, "worker"));
    const extraOffices = Array.from({ length: 12 }, (_, i) => ({
      ...makeRoom("commercial", 2 + (i % 5), 0, 5),
      id: `extra-office-${i}`,
      connected: true,
    }));

    const blockedPatch = stepChallenges(
      {
        ...state,
        lifts: [...state.lifts, extraLift],
        rooms: [...state.rooms, ...extraOffices],
        people: workers,
        metrics: { ...state.metrics, workers: 510, avgLiftWaitSec: 12 },
      },
      0.25,
    );
    expect(blockedPatch.challenges?.activeRun?.status).toBe("active");
    expect(blockedPatch.challenges?.activeRun?.ruleWarningEn).toContain("4/3");

    // Back to 3 lifts -> victory!
    const winPatch = stepChallenges(
      {
        ...state,
        challenges: blockedPatch.challenges!,
        rooms: [...state.rooms, ...extraOffices],
        people: workers,
        metrics: { ...state.metrics, workers: 510, avgLiftWaitSec: 15 },
      },
      0.25,
    );
    expect(winPatch.challenges?.activeRun?.status).toBe("won");
  });

  it("starts Rescue the Tower in real debt with broken/infested assets and wins upon recovery", () => {
    expect(startScenarioRun("rescue_tower")).toBe(true);
    const state = useGameStore.getState();
    expect(state.funds).toBeLessThan(0);
    expect(state.lifts.some((l) => l.brokenDown)).toBe(true);
    expect(state.rooms.some((r) => r.brokenDown)).toBe(true);
    expect(state.rooms.some((r) => r.cleanliness === "infested")).toBe(true);

    const fixedState: GameStoreState = {
      ...state,
      funds: 28000,
      rooms: state.rooms.map((r) => ({ ...r, brokenDown: false, cleanliness: "clean", satisfaction: 82 })),
      lifts: state.lifts.map((l) => ({ ...l, brokenDown: false, reliability: 100 })),
      metrics: {
        ...state.metrics,
        netCashflow: 2100,
        avgSatisfaction: 80,
        infestedHotelCount: 0,
      },
    };
    const winPatch = stepChallenges(fixedState, 0.25);
    expect(winPatch.challenges?.activeRun?.status).toBe("won");
    expect(winPatch.challenges?.achievements.rescue_hero).toBeDefined();
  });

  it("launches a real city typhoon for Typhoon Night and requires essential services during storm", () => {
    expect(startScenarioRun("typhoon_night")).toBe(true);
    const state = useGameStore.getState();
    expect(state.city.event).toBe("typhoon");

    // Without Security & Medical, storm uptime stays at 0
    const missingPatch = stepChallenges(state, 30);
    expect(missingPatch.challenges?.activeRun?.streakMinutes ?? 0).toBe(0);

    // Add connected Security + Medical and hold for 360 game minutes (90 sim sec)
    const sec = { ...makeRoom("security", 0, 0, 6), connected: true };
    const med = { ...makeRoom("medical", 0, 7, 6), connected: true };
    const winPatch = stepChallenges(
      {
        ...state,
        rooms: [...state.rooms, sec, med],
        metrics: { ...state.metrics, avgSatisfaction: 74, disconnectedRooms: 0, activeFireRoomId: null },
      },
      90,
    );
    expect(winPatch.challenges?.activeRun?.status).toBe("won");
    expect(winPatch.challenges?.achievements.storm_guardian).toBeDefined();
  });

  it("enforces locked 8x8 parcel and Floor 50 target on Central Business District", () => {
    expect(startScenarioRun("cbd_spire")).toBe(true);
    const state = useGameStore.getState();
    expect(state.stars).toBe(5);
    expect(state.plotBounds).toEqual({ minCol: 1, maxCol: 8, minRow: 1, maxRow: 8 });

    const topRoom = { ...makeRoom("commercial", MAX_FLOOR_CAP, 1, 2), connected: true };
    const winPatch = stepChallenges(
      {
        ...state,
        rooms: [...state.rooms, topRoom],
        metrics: { ...state.metrics, netCashflow: 800, avgSatisfaction: 72, disconnectedRooms: 0 },
      },
      0.25,
    );
    expect(winPatch.challenges?.activeRun?.status).toBe("won");
    expect(winPatch.challenges?.achievements.spire_architect).toBeDefined();
  });

  it("checks connectedTowerCount from transit for Property Emperor", () => {
    expect(startScenarioRun("property_emperor")).toBe(true);
    const state = useGameStore.getState();

    // Only 2 connected towers -> not yet winning
    mockConnectedTowers = 2;
    const partial = stepChallenges(
      { ...state, metrics: { ...state.metrics, netCashflow: 4500, avgSatisfaction: 78 } },
      20,
    );
    expect(partial.challenges?.activeRun?.status).toBe("active");

    // 3 connected towers sustained for 60 game min (15s) -> win!
    mockConnectedTowers = 3;
    const winPatch = stepChallenges(
      { ...state, metrics: { ...state.metrics, netCashflow: 4500, avgSatisfaction: 78 } },
      15,
    );
    expect(winPatch.challenges?.activeRun?.status).toBe("won");
    expect(winPatch.challenges?.achievements.emperor_crown).toBeDefined();
  });

  it("preserves prior tower safely across scenario start, retry, and full recovery while keeping achievements", () => {
    // Customize player's prior tower distinctly
    useGameStore.setState({ funds: 123456, day: 9, stars: 3 });
    const originalRoomCount = useGameStore.getState().rooms.length;

    expect(startScenarioRun("first_property")).toBe(true);
    expect(useGameStore.getState().funds).toBe(24000);
    expect(hasPriorGameBackup(useGameStore.getState().challenges)).toBe(true);

    // Retry increments attempt count and must NOT overwrite the original $123,456 tower backup
    expect(retryActiveChallenge()).toBe(true);
    expect(useGameStore.getState().challenges.activeRun?.attempts).toBe(2);

    // Simulate winning so a scenario completion & achievement are earned
    const winPatch = stepChallenges(
      {
        ...useGameStore.getState(),
        funds: 45000,
        metrics: { ...useGameStore.getState().metrics, netCashflow: 2200, disconnectedRooms: 0 },
      },
      0.25,
    );
    useGameStore.setState(winPatch);
    expect(useGameStore.getState().challenges.completedScenarios.first_property).toBeDefined();

    // Restore prior tower -> original tower returns AND newly won scenario/achievements remain!
    expect(abandonChallengeAndRestorePriorGame()).toBe(true);
    const restored = useGameStore.getState();
    expect(restored.funds).toBe(123456);
    expect(restored.day).toBe(9);
    expect(restored.stars).toBe(3);
    expect(restored.rooms.length).toBe(originalRoomCount);
    expect(restored.challenges.activeRun).toBeNull();
    expect(restored.challenges.completedScenarios.first_property).toBeDefined();
    expect(restored.challenges.achievements.first_win).toBeDefined();
  });

  it("rotates weekly challenges deterministically and tracks weekly victory", () => {
    const w1 = getCurrentWeeklyChallenge(new Date("2026-12-18T12:00:00Z"));
    const w2 = getCurrentWeeklyChallenge(new Date("2026-12-25T12:00:00Z"));
    expect(w1.weekKey).toBe(getIsoWeekInfo(new Date("2026-12-18T12:00:00Z")).weekKey);
    expect(w1.weekKey).not.toBe(w2.weekKey);
    expect(w1.template.id).not.toBe(w2.template.id);

    expect(startWeeklyChallengeRun(new Date("2026-12-18T12:00:00Z"))).toBe(true);
    const state = useGameStore.getState();
    const objs = getScenarioProgressSnapshot(state);
    expect(objs.length).toBeGreaterThan(0);

    // High metrics achieve weekly target score
    const winPatch = stepChallenges(
      {
        ...state,
        stars: 5,
        metrics: {
          ...state.metrics,
          population: 260,
          efficiencyScore: 92,
          netCashflow: 18000,
          avgLiftWaitSec: 6,
          sectorStars: {
            hotel: 5,
            office: 5,
            mall: 5,
            overall: 5,
            hotelScore: 95,
            officeScore: 92,
            mallScore: 94,
            hotelCount: 10,
            officeCount: 10,
            mallCount: 10,
          },
        },
        challenges: {
          ...state.challenges,
          dailyTracker: { day: 1, shoppersToday: 900, workersToday: 700, peakShoppers: 200, peakWorkers: 200 },
        },
      },
      0.25,
    );
    expect(winPatch.challenges?.activeRun?.status).toBe("won");
    expect(winPatch.challenges?.achievements.weekly_contender).toBeDefined();
    expect(computeWeeklyScore(w1.template.id, {
      stars: 4,
      population: 120,
      efficiency: 85,
      netCashflow: 5000,
      avgLiftWaitSec: 8,
      dailyShoppers: 400,
      dailyWorkers: 300,
      hotelScore: 70,
      mallScore: 75,
      highestFloor: 15,
      scenariosCompleted: 2,
    })).toBeGreaterThan(0);
  });

  it("excludes sandbox mode and visit sessions from competitive runs and achievements", () => {
    expect(startScenarioRun("first_property")).toBe(true);
    const state = useGameStore.getState();

    // Visit session returns empty patch
    const visitPatch = stepChallenges(
      { ...state, visitSession: { towerId: "g_123", title: "Demo", authorName: "Bob" } },
      1,
    );
    expect(visitPatch).toEqual({});

    // Turning on sandbox fails active scenario and does not award achievements
    const sandboxPatch = stepChallenges(
      { ...state, sandboxMode: true, funds: 500_000, stars: 5 },
      1,
    );
    expect(sandboxPatch.challenges?.activeRun?.status).toBe("lost");
    expect(sandboxPatch.challenges?.achievements.five_star_icon).toBeUndefined();
    expect(sandboxPatch.challenges?.achievements.cash_millionaire).toBeUndefined();
  });

  it("encodes, decodes, caps, and validates compact time-lapse elevation frames", () => {
    const state = useGameStore.getState();
    const frame = captureTimelapseFrame(state, 1);
    const cols = frame.maxCol - frame.minCol + 1;
    const floors = frame.maxFloor - frame.minFloor + 1;
    const decoded = decodeElevationRle(frame.elevationRle, cols * floors);
    expect(decoded).toHaveLength(cols * floors);
    expect(encodeElevationRle(decoded)).toBe(frame.elevationRle);
    expect(decoded.some((c) => c === "L")).toBe(true);

    // Cap & downsample cleanly past MAX_TIMELAPSE_FRAMES
    let list = [frame];
    for (let i = 2; i <= MAX_TIMELAPSE_FRAMES + 20; i++) {
      list = appendTimelapseFrame(list, { ...frame, id: i, day: i });
    }
    expect(list).toHaveLength(MAX_TIMELAPSE_FRAMES);
    expect(list[0].id).toBe(1);
    expect(list[list.length - 1].id).toBe(MAX_TIMELAPSE_FRAMES + 20);

    // Strict parser drops malformed entries
    const reparsed = parseTimelapseFrames([frame, { id: "bad" }, null]);
    expect(reparsed).toHaveLength(1);
    expect(ACHIEVEMENTS).toHaveLength(16);
    expect(startTyphoon(createCity(), 1, 1140).event).toBe("typhoon");
  });
});
