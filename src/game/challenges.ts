import { startTyphoon } from "@/game/city";
import { connectedTowerCount } from "@/game/transit";
import {
  INITIAL_PLOT_BOUNDS,
  LAND_EXPANSION_COST,
  MAX_FLOOR_CAP,
  PLOT_LIMITS,
} from "./constants";
import { createEngagementState } from "./engagement";
import { buildSavePayload, hydrateTowerState } from "./towerSnapshot";
import { createManagement } from "./management";
import { createFreshTowerState, type PresetTowerState } from "./presets";
import { computeTowerRating } from "./rctMechanics";
import {
  createNotification,
  createSoundEvent,
} from "./simulation";
import { parseAndMigrateTowerJson, serializeTowerToJson } from "./storage";
import {
  buildScenarioInitialState,
  buildWeeklyInitialState,
  scoreScenario,
  isValidScenarioId,
  SCENARIO_MAP,
  SCENARIOS,
  type ScenarioDef,
  type ScenarioId,
} from "./challengeScenarios";
import {
  appendTimelapseFrame,
  captureTimelapseFrame,
  parseTimelapseFrames,
  shouldAutoCaptureTimelapse,
  type TimelapseFrame,
} from "./challengeTimelapse";
import {
  computeOverallCompetitiveScore,
  computeWeeklyScore,
  getCurrentWeeklyChallenge,
  getWeeklyPlotBounds,
  getWeeklyTemplateForWeekKey,
  WEEKLY_TEMPLATES,
  type CompetitiveScoreInputs,
  type WeeklyTemplateId,
} from "./challengeWeekly";
import type {
  GameStoreState,
  PlotBounds,
} from "./types";

export {
  SCENARIOS,
  SCENARIO_MAP,
  isValidScenarioId,
  buildScenarioInitialState,
  type ScenarioDef,
  type ScenarioDifficulty,
  type ScenarioId,
} from "./challengeScenarios";
export {
  WEEKLY_TEMPLATES,
  getCurrentWeeklyChallenge,
  getIsoWeekInfo,
  getWeeklyTemplateForWeekKey,
  computeWeeklyScore,
  computeOverallCompetitiveScore,
  type WeeklyChallengeTemplate,
  type WeeklyTemplateId,
  type ActiveWeeklyChallenge,
  type CompetitiveScoreInputs,
} from "./challengeWeekly";
export {
  captureTimelapseFrame,
  decodeElevationRle,
  ZONE_COLORS,
  MAX_TIMELAPSE_FRAMES,
  type TimelapseFrame,
  type ElevationZoneCode,
} from "./challengeTimelapse";

export type AchievementId =
  | "first_win"
  | "half_campaign"
  | "all_scenarios"
  | "rescue_hero"
  | "storm_guardian"
  | "spire_architect"
  | "emperor_crown"
  | "first_profit"
  | "century_crowd"
  | "mega_crowd"
  | "s_grade_ops"
  | "five_star_icon"
  | "sky_high_25"
  | "cash_millionaire"
  | "weekly_contender"
  | "historian_reel";

export type AchievementCategory = "scenarios" | "operations" | "growth" | "competitive";

export interface AchievementDef {
  id: AchievementId;
  category: AchievementCategory;
  points: number;
  titleEn: string;
  titleZh: string;
  descEn: string;
  descZh: string;
}

export const ACHIEVEMENTS: ReadonlyArray<AchievementDef> = [
  {
    id: "first_win",
    category: "scenarios",
    points: 50,
    titleEn: "First Milestone",
    titleZh: "初戰告捷",
    descEn: "Complete any playable scenario.",
    descZh: "完成任一可遊玩情境關卡。",
  },
  {
    id: "half_campaign",
    category: "scenarios",
    points: 100,
    titleEn: "Seasoned Developer",
    titleZh: "資深開發商",
    descEn: "Complete 4 different scenarios.",
    descZh: "完成 4 個不同情境關卡。",
  },
  {
    id: "all_scenarios",
    category: "scenarios",
    points: 250,
    titleEn: "Grand Architect",
    titleZh: "殿堂級建築大師",
    descEn: "Complete all 8 SkyToon Tower scenarios.",
    descZh: "通關全部 8 個天空卡通大樓情境。",
  },
  {
    id: "rescue_hero",
    category: "scenarios",
    points: 80,
    titleEn: "Turnaround Hero",
    titleZh: "起死回生英雄",
    descEn: "Complete the Rescue the Tower scenario.",
    descZh: "完成「拯救破產大樓」情境。",
  },
  {
    id: "storm_guardian",
    category: "scenarios",
    points: 80,
    titleEn: "Eye of the Storm",
    titleZh: "暴風眼守護者",
    descEn: "Complete the Typhoon Night scenario.",
    descZh: "完成「颱風夜防災」情境。",
  },
  {
    id: "spire_architect",
    category: "scenarios",
    points: 120,
    titleEn: "50-Floor Needle",
    titleZh: "五十層摩天針",
    descEn: "Complete Central Business District on the locked 8×8 lot.",
    descZh: "在鎖定 8×8 基地上完成「核心商務區尖塔」。",
  },
  {
    id: "emperor_crown",
    category: "scenarios",
    points: 150,
    titleEn: "Skyline Emperor",
    titleZh: "天際線帝王",
    descEn: "Complete the Property Emperor 3-tower scenario.",
    descZh: "完成「地產帝王」三塔連通情境。",
  },
  {
    id: "first_profit",
    category: "operations",
    points: 40,
    titleEn: "In the Black",
    titleZh: "轉虧為盈",
    descEn: "Reach +$2,000/day net cashflow in standard play.",
    descZh: "於非沙盒模式達成每日淨利 $2,000 以上。",
  },
  {
    id: "century_crowd",
    category: "operations",
    points: 50,
    titleEn: "Bustling Atrium",
    titleZh: "人潮洶湧",
    descEn: "Host 100 simultaneous people inside your tower.",
    descZh: "大樓同時在場人數達到 100 人。",
  },
  {
    id: "mega_crowd",
    category: "operations",
    points: 80,
    titleEn: "Transit Powerhouse",
    titleZh: "超級疏運樞紐",
    descEn: "Serve 500 commuters in a single day.",
    descZh: "單日服務達 500 名通行人次。",
  },
  {
    id: "s_grade_ops",
    category: "operations",
    points: 90,
    titleEn: "Swiss Clockwork",
    titleZh: "精密鐘錶調度",
    descEn: "Achieve S-Grade efficiency (90%+) with 40+ people.",
    descZh: "在 40 人以上規模達成 S 級（90%+）營運效率。",
  },
  {
    id: "five_star_icon",
    category: "growth",
    points: 100,
    titleEn: "Five-Star Landmark",
    titleZh: "五星級地標",
    descEn: "Attain a 5★ tower rating in standard play.",
    descZh: "於標準模式獲得 5★ 大樓評等。",
  },
  {
    id: "sky_high_25",
    category: "growth",
    points: 90,
    titleEn: "Above the Clouds",
    titleZh: "直入雲霄",
    descEn: "Build a connected room on Floor 25 or higher.",
    descZh: "在 25F 或更高樓層建成連通房間。",
  },
  {
    id: "cash_millionaire",
    category: "growth",
    points: 90,
    titleEn: "Quarter-Million Reserve",
    titleZh: "雄厚資本儲備",
    descEn: "Accumulate $250,000 in tower funds.",
    descZh: "累積大樓營運資金達 $250,000。",
  },
  {
    id: "weekly_contender",
    category: "competitive",
    points: 100,
    titleEn: "Weekly Contender",
    titleZh: "週賽挑戰者",
    descEn: "Complete a rotating Weekly Challenge.",
    descZh: "完成任一期輪替每週挑戰。",
  },
  {
    id: "historian_reel",
    category: "competitive",
    points: 40,
    titleEn: "Tower Historian",
    titleZh: "大樓編年史官",
    descEn: "Record 5 or more tower growth Time-Lapse frames.",
    descZh: "記錄至少 5 張大樓成長縮時影格。",
  },
];

const VALID_ACHIEVEMENT_IDS = new Set<string>(ACHIEVEMENTS.map((a) => a.id));

export interface ScenarioCompletionRecord {
  bestDays: number;
  bestScore: number;
  completedAt: number;
  attempts: number;
}

export interface WeeklyBestRecord {
  weekKey: string;
  templateId: WeeklyTemplateId;
  bestScore: number;
  completed: boolean;
  bestDay: number;
  updatedAt: number;
}

export interface AchievementUnlockRecord {
  unlockedAt: number;
  day: number;
}

export interface PriorGameBackupMeta {
  savedAt: number;
  name?: string;
  day: number;
  stars: number;
  funds: number;
  roomCount: number;
}

export interface ActiveChallengeRun {
  kind: "scenario" | "weekly";
  scenarioId?: ScenarioId;
  weekKey?: string;
  weeklyTemplateId?: WeeklyTemplateId;
  status: "active" | "won" | "lost";
  startedDay: number;
  timeLimitDays: number;
  attempts: number;
  streakMinutes: number;
  currentScore: number;
  bestScore: number;
  completedDay?: number;
  failReasonEn?: string;
  failReasonZh?: string;
  ruleWarningEn?: string;
  ruleWarningZh?: string;
  lockedPlotBounds?: PlotBounds;
  maxLifts?: number;
  typhoonWaveDay?: number;
}

export interface DailyChallengeTracker {
  day: number;
  shoppersToday: number;
  workersToday: number;
  peakShoppers: number;
  peakWorkers: number;
}

export type ChallengesState = {
  activeRun: ActiveChallengeRun | null;
  completedScenarios: Partial<Record<ScenarioId, ScenarioCompletionRecord>>;
  weeklyRecords: Record<string, WeeklyBestRecord>;
  achievements: Partial<Record<AchievementId, AchievementUnlockRecord>>;
  dailyTracker: DailyChallengeTracker;
  timelapse: TimelapseFrame[];
  nextTimelapseId: number;
  leaderboardOptIn: boolean;
  leaderboardDisplayName: string;
  priorGameBackupMeta: PriorGameBackupMeta | null;
};

export interface ObjectiveProgressItem {
  id: string;
  labelEn: string;
  labelZh: string;
  currentText: string;
  targetText: string;
  met: boolean;
  pct: number;
}

const PRIOR_TOWER_STORAGE_KEY = "skytoon_challenge_prior_tower_v1";
const VALID_WEEKLY_TEMPLATE_IDS = new Set<string>(WEEKLY_TEMPLATES.map((t) => t.id));

let memoryPriorBackupJson: string | null = null;

// Runtime per-day unique commuter deduplication (not persisted so save JSON stays compact)
const runtimeDailySeen = {
  runKey: "",
  day: 0,
  shopperIds: new Set<string>(),
  workerIds: new Set<string>(),
};

export function resetChallengeRuntimeCaches(): void {
  memoryPriorBackupJson = null;
  runtimeDailySeen.runKey = "";
  runtimeDailySeen.day = 0;
  runtimeDailySeen.shopperIds.clear();
  runtimeDailySeen.workerIds.clear();
}

function getLocalStorageSafe(): Storage | null {
  try {
    if (typeof globalThis === "undefined") return null;
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    if (!storage || typeof storage.getItem !== "function" || typeof storage.setItem !== "function") {
      return null;
    }
    return storage;
  } catch {
    return null;
  }
}

function writePriorBackupJson(json: string): void {
  memoryPriorBackupJson = json;
  const storage = getLocalStorageSafe();
  if (!storage) return;
  try {
    storage.setItem(PRIOR_TOWER_STORAGE_KEY, json);
  } catch {
    // Ignore storage quota errors; memory fallback still holds the snapshot.
  }
}

function readPriorBackupJson(): string | null {
  if (memoryPriorBackupJson) return memoryPriorBackupJson;
  const storage = getLocalStorageSafe();
  if (!storage) return null;
  try {
    const raw = storage.getItem(PRIOR_TOWER_STORAGE_KEY);
    if (raw && raw.trim().length > 0) {
      memoryPriorBackupJson = raw;
      return raw;
    }
  } catch {
    // ignore
  }
  return null;
}

function clearPriorBackupJson(): void {
  memoryPriorBackupJson = null;
  const storage = getLocalStorageSafe();
  if (!storage) return;
  try {
    storage.removeItem(PRIOR_TOWER_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function hasPriorGameBackup(challenges?: ChallengesState): boolean {
  const backup = readPriorBackupJson();
  if (!backup) return false;
  if (!challenges?.activeRun) return true;
  try {
    return JSON.parse(backup)?.savedAt === challenges.priorGameBackupMeta?.savedAt;
  } catch {
    return false;
  }
}

export function sanitizePublicHandle(raw: unknown): string {
  if (typeof raw !== "string") return "";
  // Strip any email-like address or unsafe control chars
  const trimmed = raw.replace(/[\r\n\t\0]/g, " ").trim();
  const noEmail = trimmed.includes("@") ? trimmed.split("@")[0].trim() : trimmed;
  return noEmail.replace(/[^a-zA-Z0-9 _\-\u4e00-\u9fff\u3400-\u4dbf]/g, "").trim().slice(0, 28);
}

function sanitizePlotBounds(raw: unknown): PlotBounds | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const b = raw as Partial<PlotBounds>;
  if (
    ![b.minCol, b.maxCol, b.minRow, b.maxRow].every((n) => typeof n === "number" && Number.isInteger(n))
  ) {
    return undefined;
  }
  if (
    b.minCol! < PLOT_LIMITS.minCol ||
    b.maxCol! > PLOT_LIMITS.maxCol ||
    b.minRow! < PLOT_LIMITS.minRow ||
    b.maxRow! > PLOT_LIMITS.maxRow ||
    b.minCol! > b.maxCol! ||
    b.minRow! > b.maxRow!
  ) {
    return undefined;
  }
  return {
    minCol: b.minCol!,
    maxCol: b.maxCol!,
    minRow: b.minRow!,
    maxRow: b.maxRow!,
  };
}

export function createChallenges(): ChallengesState {
  return {
    activeRun: null,
    completedScenarios: {},
    weeklyRecords: {},
    achievements: {},
    dailyTracker: {
      day: 1,
      shoppersToday: 0,
      workersToday: 0,
      peakShoppers: 0,
      peakWorkers: 0,
    },
    timelapse: [],
    nextTimelapseId: 1,
    leaderboardOptIn: false,
    leaderboardDisplayName: "",
    priorGameBackupMeta: null,
  };
}

export function parseChallenges(raw: unknown): ChallengesState {
  const base = createChallenges();
  if (!raw || typeof raw !== "object") return base;
  const input = raw as Partial<ChallengesState>;

  // 1. activeRun
  if (input.activeRun && typeof input.activeRun === "object") {
    const r = input.activeRun as Partial<ActiveChallengeRun>;
    const status = r.status === "active" || r.status === "won" || r.status === "lost" ? r.status : null;
    if (status) {
      if (r.kind === "scenario" && isValidScenarioId(r.scenarioId)) {
        const def = SCENARIO_MAP[r.scenarioId];
        base.activeRun = {
          kind: "scenario",
          scenarioId: r.scenarioId,
          status,
          startedDay: Number.isInteger(r.startedDay) && r.startedDay! >= 1 ? r.startedDay! : 1,
          timeLimitDays:
            Number.isInteger(r.timeLimitDays) && r.timeLimitDays! >= 1 && r.timeLimitDays! <= 365
              ? r.timeLimitDays!
              : def.timeLimitDays,
          attempts: Number.isInteger(r.attempts) && r.attempts! >= 1 ? Math.min(999, r.attempts!) : 1,
          streakMinutes:
            typeof r.streakMinutes === "number" && Number.isFinite(r.streakMinutes) && r.streakMinutes >= 0
              ? Math.min(10000, r.streakMinutes)
              : 0,
          currentScore:
            typeof r.currentScore === "number" && Number.isFinite(r.currentScore) && r.currentScore >= 0
              ? Math.min(500_000, Math.round(r.currentScore))
              : 0,
          bestScore:
            typeof r.bestScore === "number" && Number.isFinite(r.bestScore) && r.bestScore >= 0
              ? Math.min(500_000, Math.round(r.bestScore))
              : 0,
          ...(Number.isInteger(r.completedDay) && r.completedDay! >= 1 ? { completedDay: r.completedDay } : {}),
          ...(typeof r.failReasonEn === "string" ? { failReasonEn: r.failReasonEn.slice(0, 180) } : {}),
          ...(typeof r.failReasonZh === "string" ? { failReasonZh: r.failReasonZh.slice(0, 180) } : {}),
          ...(typeof r.ruleWarningEn === "string" ? { ruleWarningEn: r.ruleWarningEn.slice(0, 180) } : {}),
          ...(typeof r.ruleWarningZh === "string" ? { ruleWarningZh: r.ruleWarningZh.slice(0, 180) } : {}),
          ...(def.lockedPlotBounds
            ? { lockedPlotBounds: { ...def.lockedPlotBounds } }
            : sanitizePlotBounds(r.lockedPlotBounds)
              ? { lockedPlotBounds: sanitizePlotBounds(r.lockedPlotBounds) }
              : {}),
          ...(def.maxLifts !== undefined
            ? { maxLifts: def.maxLifts }
            : Number.isInteger(r.maxLifts) && r.maxLifts! >= 1 && r.maxLifts! <= 30
              ? { maxLifts: r.maxLifts }
              : {}),
          ...(Number.isInteger(r.typhoonWaveDay) && r.typhoonWaveDay! >= 1
            ? { typhoonWaveDay: r.typhoonWaveDay }
            : {}),
        };
      } else if (
        r.kind === "weekly" &&
        typeof r.weekKey === "string" &&
        /^\d{4}-W\d{2}$/.test(r.weekKey) &&
        typeof r.weeklyTemplateId === "string" &&
        VALID_WEEKLY_TEMPLATE_IDS.has(r.weeklyTemplateId)
      ) {
        const template = getWeeklyTemplateForWeekKey(r.weekKey);
        if (template) {
          base.activeRun = {
            kind: "weekly",
            weekKey: r.weekKey,
            weeklyTemplateId: template.id,
            status,
            startedDay: Number.isInteger(r.startedDay) && r.startedDay! >= 1 ? r.startedDay! : 1,
            timeLimitDays: template.timeLimitDays,
            attempts: Number.isInteger(r.attempts) && r.attempts! >= 1 ? Math.min(999, r.attempts!) : 1,
            streakMinutes: 0,
            currentScore:
              typeof r.currentScore === "number" && Number.isFinite(r.currentScore) && r.currentScore >= 0
                ? Math.min(500_000, Math.round(r.currentScore))
                : 0,
            bestScore:
              typeof r.bestScore === "number" && Number.isFinite(r.bestScore) && r.bestScore >= 0
                ? Math.min(500_000, Math.round(r.bestScore))
                : 0,
            ...(Number.isInteger(r.completedDay) && r.completedDay! >= 1 ? { completedDay: r.completedDay } : {}),
            ...(typeof r.failReasonEn === "string" ? { failReasonEn: r.failReasonEn.slice(0, 180) } : {}),
            ...(typeof r.failReasonZh === "string" ? { failReasonZh: r.failReasonZh.slice(0, 180) } : {}),
            ...(template.lockedPlotBounds ? { lockedPlotBounds: { ...template.lockedPlotBounds } } : {}),
            ...(template.maxLifts !== undefined ? { maxLifts: template.maxLifts } : {}),
          };
        }
      }
    }
  }

  // 2. completedScenarios
  if (input.completedScenarios && typeof input.completedScenarios === "object") {
    for (const [key, val] of Object.entries(input.completedScenarios)) {
      if (!isValidScenarioId(key) || !val || typeof val !== "object") continue;
      const rec = val as Partial<ScenarioCompletionRecord>;
      if (
        Number.isInteger(rec.bestDays) &&
        rec.bestDays! >= 1 &&
        Number.isFinite(rec.bestScore) &&
        rec.bestScore! >= 0 &&
        Number.isFinite(rec.completedAt)
      ) {
        base.completedScenarios[key] = {
          bestDays: Math.min(9999, rec.bestDays!),
          bestScore: Math.min(500_000, Math.round(rec.bestScore!)),
          completedAt: Math.round(rec.completedAt!),
          attempts: Number.isInteger(rec.attempts) && rec.attempts! >= 1 ? Math.min(999, rec.attempts!) : 1,
        };
      }
    }
  }

  // 3. weeklyRecords
  if (input.weeklyRecords && typeof input.weeklyRecords === "object") {
    const entries = Object.entries(input.weeklyRecords).slice(0, 52);
    for (const [weekKey, val] of entries) {
      if (!/^\d{4}-W\d{2}$/.test(weekKey) || !val || typeof val !== "object") continue;
      const rec = val as Partial<WeeklyBestRecord>;
      if (
        typeof rec.templateId === "string" &&
        VALID_WEEKLY_TEMPLATE_IDS.has(rec.templateId) &&
        Number.isFinite(rec.bestScore) &&
        rec.bestScore! >= 0
      ) {
        base.weeklyRecords[weekKey] = {
          weekKey,
          templateId: rec.templateId as WeeklyTemplateId,
          bestScore: Math.min(500_000, Math.round(rec.bestScore!)),
          completed: rec.completed === true,
          bestDay: Number.isInteger(rec.bestDay) && rec.bestDay! >= 1 ? rec.bestDay! : 1,
          updatedAt: Number.isFinite(rec.updatedAt) ? Math.round(rec.updatedAt!) : Date.now(),
        };
      }
    }
  }

  // 4. achievements
  if (input.achievements && typeof input.achievements === "object") {
    for (const [id, val] of Object.entries(input.achievements)) {
      if (!VALID_ACHIEVEMENT_IDS.has(id) || !val || typeof val !== "object") continue;
      const rec = val as Partial<AchievementUnlockRecord>;
      if (Number.isFinite(rec.unlockedAt) && Number.isInteger(rec.day) && rec.day! >= 1) {
        base.achievements[id as AchievementId] = {
          unlockedAt: Math.round(rec.unlockedAt!),
          day: Math.min(99999, rec.day!),
        };
      }
    }
  }

  // 5. dailyTracker
  if (input.dailyTracker && typeof input.dailyTracker === "object") {
    const dt = input.dailyTracker as Partial<DailyChallengeTracker>;
    base.dailyTracker = {
      day: Number.isInteger(dt.day) && dt.day! >= 1 ? dt.day! : 1,
      shoppersToday:
        Number.isFinite(dt.shoppersToday) && dt.shoppersToday! >= 0
          ? Math.min(20000, Math.round(dt.shoppersToday!))
          : 0,
      workersToday:
        Number.isFinite(dt.workersToday) && dt.workersToday! >= 0
          ? Math.min(20000, Math.round(dt.workersToday!))
          : 0,
      peakShoppers:
        Number.isFinite(dt.peakShoppers) && dt.peakShoppers! >= 0
          ? Math.min(2000, Math.round(dt.peakShoppers!))
          : 0,
      peakWorkers:
        Number.isFinite(dt.peakWorkers) && dt.peakWorkers! >= 0
          ? Math.min(2000, Math.round(dt.peakWorkers!))
          : 0,
    };
  }

  // 6. timelapse
  base.timelapse = parseTimelapseFrames(input.timelapse);
  const maxFrameId = base.timelapse.reduce((m, f) => Math.max(m, f.id), 0);
  base.nextTimelapseId =
    Number.isInteger(input.nextTimelapseId) && input.nextTimelapseId! > maxFrameId
      ? input.nextTimelapseId!
      : maxFrameId + 1;

  // 7. leaderboard preferences & backup metadata
  base.leaderboardOptIn = input.leaderboardOptIn === true;
  base.leaderboardDisplayName = sanitizePublicHandle(input.leaderboardDisplayName);

  if (input.priorGameBackupMeta && typeof input.priorGameBackupMeta === "object") {
    const m = input.priorGameBackupMeta as Partial<PriorGameBackupMeta>;
    if (
      Number.isFinite(m.savedAt) &&
      Number.isInteger(m.day) &&
      m.day! >= 1 &&
      Number.isInteger(m.stars) &&
      Number.isFinite(m.funds) &&
      Number.isInteger(m.roomCount)
    ) {
      base.priorGameBackupMeta = {
        savedAt: Math.round(m.savedAt!),
        ...(typeof m.name === "string" && m.name.trim() ? { name: m.name.trim().slice(0, 48) } : {}),
        day: m.day!,
        stars: Math.max(1, Math.min(5, m.stars!)),
        funds: Math.round(m.funds!),
        roomCount: Math.max(0, m.roomCount!),
      };
    }
  }

  return base;
}

function getHighestConnectedFloor(state: GameStoreState): number {
  let maxFloor = 0;
  for (const r of state.rooms) {
    if (!r.connected) continue;
    const top = r.floor + (r.heightFloors ?? 1) - 1;
    if (top > maxFloor) maxFloor = top;
  }
  return maxFloor;
}

function getConnectedOfficeCapacity(state: GameStoreState): number {
  let cap = 0;
  for (const r of state.rooms) {
    if (r.type === "commercial" && r.connected && !r.vacant && !r.brokenDown) {
      cap += r.capacity;
    }
  }
  return cap;
}

function getConnectedTowerTotal(state: GameStoreState): number {
  try {
    if (!state.transit) return 1;
    const count = connectedTowerCount(state.transit, state.rooms);
    return Number.isFinite(count) && count >= 1 ? Math.floor(count) : 1;
  } catch {
    return 1;
  }
}

function isPlotWithinLock(bounds: PlotBounds | undefined, lock: PlotBounds): boolean {
  const b = bounds ?? INITIAL_PLOT_BOUNDS;
  return (
    b.minCol >= lock.minCol &&
    b.maxCol <= lock.maxCol &&
    b.minRow >= lock.minRow &&
    b.maxRow <= lock.maxRow
  );
}

function hasEntitiesOutsideBounds(state: GameStoreState, lock: PlotBounds): boolean {
  for (const r of state.rooms) {
    if (
      r.col < lock.minCol ||
      r.row < lock.minRow ||
      r.col + r.width - 1 > lock.maxCol ||
      r.row + r.depth - 1 > lock.maxRow
    ) {
      return true;
    }
  }
  for (const l of state.lifts) {
    if (l.col < lock.minCol || l.col > lock.maxCol || l.row < lock.minRow || l.row > lock.maxRow) {
      return true;
    }
  }
  return false;
}

export function buildCompetitiveScoreInputs(
  state: GameStoreState,
  challenges: ChallengesState,
): CompetitiveScoreInputs {
  const completedCount = Object.keys(challenges.completedScenarios).length;
  return {
    stars: state.stars,
    population: state.metrics.population,
    efficiency: state.metrics.efficiencyScore,
    netCashflow: state.metrics.netCashflow,
    avgLiftWaitSec: state.metrics.avgLiftWaitSec,
    dailyShoppers: Math.max(challenges.dailyTracker.shoppersToday, state.metrics.shoppers),
    dailyWorkers: Math.max(challenges.dailyTracker.workersToday, state.metrics.workers),
    hotelScore: state.metrics.sectorStars?.hotelScore ?? 0,
    mallScore: state.metrics.sectorStars?.mallScore ?? 0,
    highestFloor: getHighestConnectedFloor(state),
    scenariosCompleted: completedCount,
  };
}


export function getScenarioProgressSnapshot(
  state: GameStoreState,
  challenges: ChallengesState = state.challenges ?? createChallenges(),
): ObjectiveProgressItem[] {
  const run = challenges.activeRun;
  if (!run) return [];

  if (run.kind === "weekly" && run.weeklyTemplateId) {
    const template = WEEKLY_TEMPLATES.find((t) => t.id === run.weeklyTemplateId) ?? WEEKLY_TEMPLATES[0];
    const score = computeWeeklyScore(template.id, buildCompetitiveScoreInputs(state, challenges));
    const items: ObjectiveProgressItem[] = [
      {
        id: "weekly_score",
        labelEn: "Weekly Score Target",
        labelZh: "每週積分目標",
        currentText: score.toLocaleString(),
        targetText: template.targetScore.toLocaleString(),
        met: score >= template.targetScore,
        pct: Math.min(100, Math.round((score / Math.max(1, template.targetScore)) * 100)),
      },
    ];
    if (template.maxLifts !== undefined) {
      const ok = state.lifts.length <= template.maxLifts;
      items.push({
        id: "weekly_lifts",
        labelEn: "Lift Shaft Cap",
        labelZh: "電梯井數量上限",
        currentText: `${state.lifts.length}`,
        targetText: `≤ ${template.maxLifts}`,
        met: ok,
        pct: ok ? 100 : 0,
      });
    }
    if (template.lockedPlotBounds) {
      const ok = isPlotWithinLock(state.plotBounds, template.lockedPlotBounds);
      items.push({
        id: "weekly_plot",
        labelEn: "Locked 8×8 Lot",
        labelZh: "鎖定 8×8 基地",
        currentText: ok ? "OK" : "Expanded",
        targetText: "8×8",
        met: ok,
        pct: ok ? 100 : 0,
      });
    }
    return items;
  }

  const scenarioId = run.scenarioId;
  if (!scenarioId) return [];

  const m = state.metrics;
  const dailyShoppers = Math.max(challenges.dailyTracker.shoppersToday, m.shoppers);
  const dailyWorkers = Math.max(challenges.dailyTracker.workersToday, m.workers);

  switch (scenarioId) {
    case "first_property":
      return [
        {
          id: "net_profit",
          labelEn: "Daily Net Profit",
          labelZh: "每日淨利",
          currentText: `$${Math.round(m.netCashflow).toLocaleString()}`,
          targetText: "$1,500",
          met: m.netCashflow >= 1500,
          pct: Math.max(0, Math.min(100, Math.round((m.netCashflow / 1500) * 100))),
        },
        {
          id: "funds",
          labelEn: "Tower Funds",
          labelZh: "大樓資金",
          currentText: `$${Math.round(state.funds).toLocaleString()}`,
          targetText: "$36,000",
          met: state.funds >= 36000,
          pct: Math.max(0, Math.min(100, Math.round((state.funds / 36000) * 100))),
        },
        {
          id: "connected",
          labelEn: "Disconnected Rooms",
          labelZh: "斷連房間數",
          currentText: `${m.disconnectedRooms}`,
          targetText: "0",
          met: m.disconnectedRooms === 0,
          pct: m.disconnectedRooms === 0 ? 100 : 0,
        },
      ];

    case "shopping_paradise":
      return [
        {
          id: "daily_shoppers",
          labelEn: "Daily Shoppers",
          labelZh: "單日逛街訪客",
          currentText: `${dailyShoppers.toLocaleString()}`,
          targetText: "1,000",
          met: dailyShoppers >= 1000,
          pct: Math.min(100, Math.round((dailyShoppers / 1000) * 100)),
        },
        {
          id: "satisfaction",
          labelEn: "Avg Satisfaction",
          labelZh: "平均滿意度",
          currentText: `${Math.round(m.avgSatisfaction)}%`,
          targetText: "68%",
          met: m.avgSatisfaction >= 68,
          pct: Math.min(100, Math.round((m.avgSatisfaction / 68) * 100)),
        },
      ];

    case "parking_nightmare": {
      const blockedCars = state.cars.filter((c) => (c.blockedSeconds ?? 0) >= 2).length;
      const plotOk = isPlotWithinLock(state.plotBounds, INITIAL_PLOT_BOUNDS);
      const waitOk = m.avgLiftWaitSec <= 14;
      const effOk = m.efficiencyScore >= 78;
      return [
        {
          id: "parking_cap",
          labelEn: "Connected Parking Bays",
          labelZh: "連通停車格數量",
          currentText: `${m.parkingCapacity}`,
          targetText: "24",
          met: m.parkingCapacity >= 24,
          pct: Math.min(100, Math.round((m.parkingCapacity / 24) * 100)),
        },
        {
          id: "no_jam",
          labelEn: "Blocked Cars",
          labelZh: "阻塞車輛數",
          currentText: `${blockedCars}`,
          targetText: "0",
          met: blockedCars === 0,
          pct: blockedCars === 0 ? 100 : 0,
        },
        {
          id: "smooth_flow",
          labelEn: "Avg Wait ≤ 14s & Eff ≥ 78%",
          labelZh: "候梯 ≤ 14秒 且 效率 ≥ 78%",
          currentText: `${m.avgLiftWaitSec.toFixed(1)}s · ${Math.round(m.efficiencyScore)}%`,
          targetText: "≤14s · ≥78%",
          met: waitOk && effOk && m.population >= 20,
          pct: Math.min(100, Math.round((m.efficiencyScore / 78) * 100)),
        },
        {
          id: "streak",
          labelEn: "Sustained Clear Traffic",
          labelZh: "穩定順暢維持時間",
          currentText: `${Math.floor(run.streakMinutes)}m`,
          targetText: "45m",
          met: run.streakMinutes >= 45 && plotOk,
          pct: Math.min(100, Math.round((run.streakMinutes / 45) * 100)),
        },
      ];
    }

    case "monday_morning": {
      const officeCap = getConnectedOfficeCapacity(state);
      const liftOk = state.lifts.length <= 3;
      return [
        {
          id: "daily_workers",
          labelEn: "Daily Workers Served",
          labelZh: "單日上班族人次",
          currentText: `${dailyWorkers.toLocaleString()}`,
          targetText: "500",
          met: dailyWorkers >= 500,
          pct: Math.min(100, Math.round((dailyWorkers / 500) * 100)),
        },
        {
          id: "max_lifts",
          labelEn: "Lift Shaft Limit",
          labelZh: "電梯數量上限",
          currentText: `${state.lifts.length} / 3`,
          targetText: "≤ 3",
          met: liftOk,
          pct: liftOk ? 100 : 0,
        },
        {
          id: "office_cap",
          labelEn: "Connected Office Capacity",
          labelZh: "連通商辦容量",
          currentText: `${officeCap}`,
          targetText: "300",
          met: officeCap >= 300,
          pct: Math.min(100, Math.round((officeCap / 300) * 100)),
        },
        {
          id: "wait_cap",
          labelEn: "Avg Lift Wait",
          labelZh: "平均候梯時間",
          currentText: `${m.avgLiftWaitSec.toFixed(1)}s`,
          targetText: "≤ 24s",
          met: m.avgLiftWaitSec <= 24,
          pct: m.avgLiftWaitSec <= 24 ? 100 : Math.max(0, Math.round((24 / Math.max(24, m.avgLiftWaitSec)) * 100)),
        },
      ];
    }

    case "rescue_tower": {
      const brokenCount =
        state.rooms.filter((r) => r.brokenDown).length +
        state.lifts.filter((l) => l.brokenDown).length;
      return [
        {
          id: "solvency",
          labelEn: "Tower Funds",
          labelZh: "大樓資金",
          currentText: `$${Math.round(state.funds).toLocaleString()}`,
          targetText: "$25,000",
          met: state.funds >= 25000,
          pct: Math.max(0, Math.min(100, Math.round(((state.funds + 8000) / 33000) * 100))),
        },
        {
          id: "cashflow",
          labelEn: "Daily Net Profit",
          labelZh: "每日淨利",
          currentText: `$${Math.round(m.netCashflow).toLocaleString()}`,
          targetText: "$1,500",
          met: m.netCashflow >= 1500,
          pct: Math.max(0, Math.min(100, Math.round((m.netCashflow / 1500) * 100))),
        },
        {
          id: "satisfaction",
          labelEn: "Avg Satisfaction",
          labelZh: "平均滿意度",
          currentText: `${Math.round(m.avgSatisfaction)}%`,
          targetText: "75%",
          met: m.avgSatisfaction >= 75,
          pct: Math.min(100, Math.round((m.avgSatisfaction / 75) * 100)),
        },
        {
          id: "repairs",
          labelEn: "Broken & Infested Issues",
          labelZh: "故障與蟲害數量",
          currentText: `${brokenCount + m.infestedHotelCount}`,
          targetText: "0",
          met: brokenCount === 0 && m.infestedHotelCount === 0,
          pct: brokenCount === 0 && m.infestedHotelCount === 0 ? 100 : 0,
        },
      ];
    }

    case "typhoon_night": {
      const hasSecurity = state.rooms.some((r) => r.type === "security" && r.connected && !r.brokenDown);
      const hasMedical = state.rooms.some((r) => r.type === "medical" && r.connected && !r.brokenDown);
      const hasToilet = state.rooms.some((r) => r.type === "toilet" && r.connected && !r.brokenDown);
      const hasShelter = state.rooms.some(
        (r) => (r.type === "foodcourt" || r.type === "hotel_restaurant") && r.connected && !r.brokenDown,
      );
      const servicesCount = [hasSecurity, hasMedical, hasToilet, hasShelter].filter(Boolean).length;
      const brokenLifts = state.lifts.filter((l) => l.brokenDown).length;
      const safetyOk = brokenLifts === 0 && !m.activeFireRoomId && m.disconnectedRooms === 0 && m.avgSatisfaction >= 68;
      return [
        {
          id: "essentials",
          labelEn: "Essential Services (Sec / Med / WC / Food)",
          labelZh: "關鍵服務（保全／醫療／廁所／餐飲）",
          currentText: `${servicesCount} / 4`,
          targetText: "4 / 4",
          met: servicesCount === 4,
          pct: Math.round((servicesCount / 4) * 100),
        },
        {
          id: "stability",
          labelEn: "0 Fires · 0 Broken Lifts · Sat ≥ 68%",
          labelZh: "零火警 · 零故障電梯 · 滿意度 ≥ 68%",
          currentText: `${Math.round(m.avgSatisfaction)}% · ${brokenLifts} err`,
          targetText: "Online",
          met: safetyOk,
          pct: safetyOk ? 100 : Math.min(90, Math.round((m.avgSatisfaction / 68) * 90)),
        },
        {
          id: "storm_hold",
          labelEn: "Storm Uptime Held",
          labelZh: "颱風期間維持時數",
          currentText: `${(run.streakMinutes / 60).toFixed(1)}h`,
          targetText: "6.0h",
          met: run.streakMinutes >= 360,
          pct: Math.min(100, Math.round((run.streakMinutes / 360) * 100)),
        },
      ];
    }

    case "cbd_spire": {
      const topFloor = getHighestConnectedFloor(state);
      const lock = SCENARIO_MAP.cbd_spire.lockedPlotBounds!;
      const plotOk = isPlotWithinLock(state.plotBounds, lock);
      return [
        {
          id: "height_50",
          labelEn: "Highest Connected Floor",
          labelZh: "最高連通樓層",
          currentText: `${topFloor}F`,
          targetText: `${MAX_FLOOR_CAP}F`,
          met: topFloor >= MAX_FLOOR_CAP,
          pct: Math.min(100, Math.round((topFloor / MAX_FLOOR_CAP) * 100)),
        },
        {
          id: "lot_8x8",
          labelEn: "Locked 8×8 Parcel",
          labelZh: "鎖定 8×8 基地",
          currentText: plotOk ? "8×8" : "Expanded",
          targetText: "8×8",
          met: plotOk,
          pct: plotOk ? 100 : 0,
        },
        {
          id: "profitable_healthy",
          labelEn: "Net Profit ≥ $0 · Sat ≥ 65% · 0 Disconnected",
          labelZh: "淨利 ≥ $0 · 滿意度 ≥ 65% · 零斷連",
          currentText: `$${Math.round(m.netCashflow).toLocaleString()} · ${Math.round(m.avgSatisfaction)}%`,
          targetText: "Healthy",
          met: m.netCashflow >= 0 && m.avgSatisfaction >= 65 && m.disconnectedRooms === 0,
          pct: m.netCashflow >= 0 && m.avgSatisfaction >= 65 && m.disconnectedRooms === 0 ? 100 : 40,
        },
      ];
    }

    case "property_emperor": {
      const towers = getConnectedTowerTotal(state);
      return [
        {
          id: "towers",
          labelEn: "Connected Towers (Transit)",
          labelZh: "相連大樓總數（含原塔）",
          currentText: `${towers}`,
          targetText: "3",
          met: towers >= 3,
          pct: Math.min(100, Math.round((towers / 3) * 100)),
        },
        {
          id: "profit",
          labelEn: "Daily Net Profit",
          labelZh: "每日淨利",
          currentText: `$${Math.round(m.netCashflow).toLocaleString()}`,
          targetText: "$3,500",
          met: m.netCashflow >= 3500,
          pct: Math.max(0, Math.min(100, Math.round((m.netCashflow / 3500) * 100))),
        },
        {
          id: "quality",
          labelEn: "4★+ & Avg Satisfaction ≥ 72%",
          labelZh: "4★ 以上且滿意度 ≥ 72%",
          currentText: `${state.stars}★ · ${Math.round(m.avgSatisfaction)}%`,
          targetText: "4★ · 72%",
          met: state.stars >= 4 && m.avgSatisfaction >= 72,
          pct: Math.min(100, Math.round((m.avgSatisfaction / 72) * 100)),
        },
        {
          id: "empire_streak",
          labelEn: "Empire Stability Held",
          labelZh: "帝國穩定維持時間",
          currentText: `${Math.floor(run.streakMinutes)}m`,
          targetText: "60m",
          met: run.streakMinutes >= 60,
          pct: Math.min(100, Math.round((run.streakMinutes / 60) * 100)),
        },
      ];
    }
  }
}

export function stepChallenges(
  state: GameStoreState,
  dtSeconds: number,
): Partial<GameStoreState> {
  // Never process competitive progress or snapshots while visiting another player's tower.
  if (state.visitSession) return {};
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return {};

  const prevChallenges = state.challenges ?? createChallenges();
  const elapsedGameMinutes = dtSeconds * 4;

  // 1. Track daily unique shoppers & workers accurately without mutating state
  const runKey = prevChallenges.activeRun
    ? `${prevChallenges.activeRun.kind}:${prevChallenges.activeRun.scenarioId ?? prevChallenges.activeRun.weekKey}:${prevChallenges.activeRun.attempts}`
    : "freeplay";

  let dailyTracker = prevChallenges.dailyTracker;
  let dailyChanged = false;

  if (runtimeDailySeen.runKey !== runKey || runtimeDailySeen.day !== state.day) {
    runtimeDailySeen.runKey = runKey;
    runtimeDailySeen.day = state.day;
    runtimeDailySeen.shopperIds.clear();
    runtimeDailySeen.workerIds.clear();

    // If the day rolled over compared to persisted state, reset daily counts.
    if (dailyTracker.day !== state.day) {
      dailyTracker = {
        day: state.day,
        shoppersToday: 0,
        workersToday: 0,
        peakShoppers: 0,
        peakWorkers: 0,
      };
      dailyChanged = true;
    } else {
      // Reloaded mid-day with already-counted arrivals: seed runtime sets to avoid double counting.
      for (const p of state.people) {
        if (p.role === "shopper" && dailyTracker.shoppersToday > 0) {
          runtimeDailySeen.shopperIds.add(p.id);
        } else if (p.role === "worker" && dailyTracker.workersToday > 0) {
          runtimeDailySeen.workerIds.add(p.id);
        }
      }
    }
  }

  let newShoppers = 0;
  let newWorkers = 0;
  for (let i = 0; i < state.people.length; i++) {
    const p = state.people[i];
    if (p.role === "shopper") {
      if (runtimeDailySeen.shopperIds.size < 6000 && !runtimeDailySeen.shopperIds.has(p.id)) {
        runtimeDailySeen.shopperIds.add(p.id);
        newShoppers++;
      }
    } else if (p.role === "worker") {
      if (runtimeDailySeen.workerIds.size < 6000 && !runtimeDailySeen.workerIds.has(p.id)) {
        runtimeDailySeen.workerIds.add(p.id);
        newWorkers++;
      }
    }
  }

  const nextPeakShoppers = Math.max(dailyTracker.peakShoppers, state.metrics.shoppers);
  const nextPeakWorkers = Math.max(dailyTracker.peakWorkers, state.metrics.workers);
  if (
    newShoppers > 0 ||
    newWorkers > 0 ||
    nextPeakShoppers !== dailyTracker.peakShoppers ||
    nextPeakWorkers !== dailyTracker.peakWorkers
  ) {
    dailyTracker = {
      day: state.day,
      shoppersToday: dailyTracker.shoppersToday + newShoppers,
      workersToday: dailyTracker.workersToday + newWorkers,
      peakShoppers: nextPeakShoppers,
      peakWorkers: nextPeakWorkers,
    };
    dailyChanged = true;
  }

  let nextChallenges: ChallengesState = dailyChanged
    ? { ...prevChallenges, dailyTracker }
    : prevChallenges;
  const patch: Partial<GameStoreState> = {};
  let notifications = state.notifications;
  let lastSoundEvent = state.lastSoundEvent;
  let changed = dailyChanged;

  const pushToast = (kind: "info" | "success" | "warning" | "star", en: string, zh: string) => {
    notifications = [createNotification(kind, en, zh), ...notifications].slice(0, 12);
    patch.notifications = notifications;
  };

  // 2. Auto-capture compact architectural time-lapse frames
  if (shouldAutoCaptureTimelapse(nextChallenges.timelapse, state)) {
    const frame = captureTimelapseFrame(state, nextChallenges.nextTimelapseId);
    nextChallenges = {
      ...nextChallenges,
      timelapse: appendTimelapseFrame(nextChallenges.timelapse, frame),
      nextTimelapseId: nextChallenges.nextTimelapseId + 1,
    };
    changed = true;
  }

  // 3. Evaluate active Scenario or Weekly Challenge run
  const run = nextChallenges.activeRun;
  if (run && run.status === "active") {
    let nextRun: ActiveChallengeRun = { ...run };
    let runModified = false;

    // Sandbox toggle immediately invalidates competitive runs
    if (state.sandboxMode) {
      nextRun.status = "lost";
      nextRun.failReasonEn = "Sandbox mode is not permitted during scenarios or weekly challenges.";
      nextRun.failReasonZh = "情境關卡與每週挑戰中禁止開啟沙盒模式。";
      runModified = true;
      lastSoundEvent = createSoundEvent("error");
      pushToast("warning", nextRun.failReasonEn, nextRun.failReasonZh);
    }

    // Enforce locked plot bounds (zoning freeze)
    if (nextRun.status === "active" && nextRun.lockedPlotBounds) {
      if (!isPlotWithinLock(state.plotBounds, nextRun.lockedPlotBounds)) {
        if (!hasEntitiesOutsideBounds(state, nextRun.lockedPlotBounds)) {
          patch.plotBounds = { ...nextRun.lockedPlotBounds };
          patch.funds = state.funds + LAND_EXPANSION_COST;
          lastSoundEvent = createSoundEvent("error");
          pushToast(
            "warning",
            "Zoning freeze active: land expansion is locked in this challenge (cost refunded).",
            "本挑戰啟用基地凍結：無法擴展基地（費用已退還）。",
          );
        } else {
          nextRun.status = "lost";
          nextRun.failReasonEn = "Land expansion violated this challenge's zoning freeze.";
          nextRun.failReasonZh = "違反本挑戰的禁止擴地規範。";
          runModified = true;
          lastSoundEvent = createSoundEvent("error");
          pushToast("warning", nextRun.failReasonEn, nextRun.failReasonZh);
        }
      }
    }

    // Check lift cap warning (non-fatal so player can demolish excess lifts)
    if (nextRun.status === "active" && nextRun.maxLifts !== undefined) {
      if (state.lifts.length > nextRun.maxLifts) {
        const warnEn = `Lift cap exceeded (${state.lifts.length}/${nextRun.maxLifts}) — demolish extra lifts to qualify.`;
        const warnZh = `超過電梯上限（${state.lifts.length}/${nextRun.maxLifts}）— 請拆除多餘電梯以符合資格。`;
        if (nextRun.ruleWarningEn !== warnEn) {
          nextRun.ruleWarningEn = warnEn;
          nextRun.ruleWarningZh = warnZh;
          runModified = true;
        }
      } else if (nextRun.ruleWarningEn) {
        nextRun.ruleWarningEn = undefined;
        nextRun.ruleWarningZh = undefined;
        runModified = true;
      }
    }

    // Evaluate Scenario-specific conditions
    if (nextRun.status === "active" && nextRun.kind === "scenario" && nextRun.scenarioId) {
      const def = SCENARIO_MAP[nextRun.scenarioId];

      // Ensure typhoon wave stays active during Typhoon Night on subsequent evenings if needed
      if (
        def.forcesTyphoon &&
        state.city &&
        state.city.event !== "typhoon" &&
        state.timeMinutes >= 18 * 60 &&
        (nextRun.typhoonWaveDay ?? 0) < state.day
      ) {
        patch.city = startTyphoon(state.city, state.day, state.timeMinutes);
        nextRun.typhoonWaveDay = state.day;
        runModified = true;
      }

      const daysElapsed = state.day - nextRun.startedDay + 1;

      // Evaluate streak / win conditions
      let won = false;
      const m = state.metrics;
      const dailyShoppers = Math.max(nextChallenges.dailyTracker.shoppersToday, m.shoppers);
      const dailyWorkers = Math.max(nextChallenges.dailyTracker.workersToday, m.workers);

      switch (nextRun.scenarioId) {
        case "first_property": {
          won = m.netCashflow >= 1500 && state.funds >= 36000 && m.disconnectedRooms === 0;
          break;
        }
        case "shopping_paradise": {
          won = dailyShoppers >= 1000 && m.avgSatisfaction >= 68;
          break;
        }
        case "parking_nightmare": {
          const blockedCars = state.cars.filter((c) => (c.blockedSeconds ?? 0) >= 2).length;
          const plotOk = isPlotWithinLock(patch.plotBounds ?? state.plotBounds, INITIAL_PLOT_BOUNDS);
          const criteriaMet =
            plotOk &&
            m.parkingCapacity >= 24 &&
            blockedCars === 0 &&
            m.avgLiftWaitSec <= 14 &&
            m.efficiencyScore >= 78 &&
            m.population >= 20;
          const nextStreak = criteriaMet ? nextRun.streakMinutes + elapsedGameMinutes : 0;
          if (Math.abs(nextStreak - nextRun.streakMinutes) > 1e-6) {
            nextRun.streakMinutes = nextStreak;
            runModified = true;
          }
          won = nextRun.streakMinutes >= 45;
          break;
        }
        case "monday_morning": {
          const officeCap = getConnectedOfficeCapacity(state);
          won =
            state.lifts.length <= 3 &&
            dailyWorkers >= 500 &&
            officeCap >= 300 &&
            m.avgLiftWaitSec <= 24;
          break;
        }
        case "rescue_tower": {
          const brokenCount =
            state.rooms.filter((r) => r.brokenDown).length +
            state.lifts.filter((l) => l.brokenDown).length;
          won =
            state.funds >= 25000 &&
            m.netCashflow >= 1500 &&
            m.avgSatisfaction >= 75 &&
            brokenCount === 0 &&
            m.infestedHotelCount === 0;
          break;
        }
        case "typhoon_night": {
          const hasSecurity = state.rooms.some((r) => r.type === "security" && r.connected && !r.brokenDown);
          const hasMedical = state.rooms.some((r) => r.type === "medical" && r.connected && !r.brokenDown);
          const hasToilet = state.rooms.some((r) => r.type === "toilet" && r.connected && !r.brokenDown);
          const hasShelter = state.rooms.some(
            (r) => (r.type === "foodcourt" || r.type === "hotel_restaurant") && r.connected && !r.brokenDown,
          );
          const brokenLifts = state.lifts.filter((l) => l.brokenDown).length;
          const stormOk =
            state.city?.event === "typhoon" &&
            hasSecurity &&
            hasMedical &&
            hasToilet &&
            hasShelter &&
            brokenLifts === 0 &&
            !m.activeFireRoomId &&
            m.disconnectedRooms === 0 &&
            m.avgSatisfaction >= 68;
          const nextStreak = stormOk
            ? nextRun.streakMinutes + elapsedGameMinutes
            : 0;
          if (Math.abs(nextStreak - nextRun.streakMinutes) > 1e-6) {
            nextRun.streakMinutes = nextStreak;
            runModified = true;
          }
          won = nextRun.streakMinutes >= 360;
          break;
        }
        case "cbd_spire": {
          const topFloor = getHighestConnectedFloor(state);
          const plotOk = isPlotWithinLock(patch.plotBounds ?? state.plotBounds, def.lockedPlotBounds!);
          won =
            plotOk &&
            topFloor >= MAX_FLOOR_CAP &&
            m.disconnectedRooms === 0 &&
            m.netCashflow >= 0 &&
            m.avgSatisfaction >= 65;
          break;
        }
        case "property_emperor": {
          const towers = getConnectedTowerTotal(state);
          const ok =
            towers >= 3 &&
            m.netCashflow >= 3500 &&
            m.avgSatisfaction >= 72 &&
            state.stars >= 4;
          const nextStreak = ok ? nextRun.streakMinutes + elapsedGameMinutes : 0;
          if (Math.abs(nextStreak - nextRun.streakMinutes) > 1e-6) {
            nextRun.streakMinutes = nextStreak;
            runModified = true;
          }
          won = nextRun.streakMinutes >= 60;
          break;
        }
      }

      const liveScore = scoreScenario(nextRun.scenarioId, daysElapsed, m.efficiencyScore, m.avgSatisfaction, m.netCashflow);
      if (liveScore !== nextRun.currentScore) {
        nextRun.currentScore = liveScore;
        if (liveScore > nextRun.bestScore) nextRun.bestScore = liveScore;
        runModified = true;
      }

      if (won && daysElapsed <= nextRun.timeLimitDays && state.funds >= def.bankruptcyLimit) {
        nextRun.status = "won";
        nextRun.completedDay = state.day;
        runModified = true;
        const prevBest = nextChallenges.completedScenarios[nextRun.scenarioId];
        const completedScenarios = {
          ...nextChallenges.completedScenarios,
          [nextRun.scenarioId]: {
            bestDays: prevBest ? Math.min(prevBest.bestDays, daysElapsed) : daysElapsed,
            bestScore: prevBest ? Math.max(prevBest.bestScore, liveScore) : liveScore,
            completedAt: Date.now(),
            attempts: Math.max(prevBest?.attempts ?? 0, nextRun.attempts),
          },
        };
        nextChallenges = { ...nextChallenges, completedScenarios };
        changed = true;
        lastSoundEvent = createSoundEvent("star_up");
        pushToast(
          "star",
          `Scenario Victory: ${def.titleEn}! Earned "${def.rewardBadgeEn}" (${liveScore.toLocaleString()} pts).`,
          `情境勝利：${def.titleZh}！獲得稱號「${def.rewardBadgeZh}」（${liveScore.toLocaleString()} 分）。`,
        );
      } else if (state.funds < def.bankruptcyLimit) {
        nextRun.status = "lost";
        nextRun.failReasonEn = `Bankruptcy! Funds fell below $${def.bankruptcyLimit.toLocaleString()}.`;
        nextRun.failReasonZh = `破產失敗！資金跌破 $${def.bankruptcyLimit.toLocaleString()}。`;
        runModified = true;
        lastSoundEvent = createSoundEvent("error");
        pushToast("warning", nextRun.failReasonEn, nextRun.failReasonZh);
      } else if (daysElapsed > nextRun.timeLimitDays) {
        nextRun.status = "lost";
        nextRun.failReasonEn = `Time limit reached (${nextRun.timeLimitDays} days) before completing all objectives.`;
        nextRun.failReasonZh = `已超過 ${nextRun.timeLimitDays} 天期限，未能完成所有目標。`;
        runModified = true;
        lastSoundEvent = createSoundEvent("error");
        pushToast("warning", nextRun.failReasonEn, nextRun.failReasonZh);
      }
    }

    // Evaluate Weekly Challenge run
    if (nextRun.status === "active" && nextRun.kind === "weekly" && nextRun.weekKey && nextRun.weeklyTemplateId) {
      const template =
        WEEKLY_TEMPLATES.find((t) => t.id === nextRun.weeklyTemplateId) ?? WEEKLY_TEMPLATES[0];
      const liftsOk = template.maxLifts === undefined || state.lifts.length <= template.maxLifts;
      const plotOk =
        !template.lockedPlotBounds ||
        isPlotWithinLock(patch.plotBounds ?? state.plotBounds, template.lockedPlotBounds);

      const score =
        liftsOk && plotOk
          ? computeWeeklyScore(template.id, buildCompetitiveScoreInputs(state, nextChallenges))
          : 0;
      if (score !== nextRun.currentScore) {
        nextRun.currentScore = score;
        if (score > nextRun.bestScore) nextRun.bestScore = score;
        runModified = true;
      }

      const daysElapsed = state.day - nextRun.startedDay + 1;
      if (score >= template.targetScore && liftsOk && plotOk && daysElapsed <= nextRun.timeLimitDays && state.funds >= -25000) {
        nextRun.status = "won";
        nextRun.completedDay = state.day;
        runModified = true;
        const prevRec = nextChallenges.weeklyRecords[nextRun.weekKey];
        nextChallenges = {
          ...nextChallenges,
          weeklyRecords: {
            ...nextChallenges.weeklyRecords,
            [nextRun.weekKey]: {
              weekKey: nextRun.weekKey,
              templateId: template.id,
              bestScore: Math.max(prevRec?.bestScore ?? 0, score),
              completed: true,
              bestDay: prevRec?.completed ? Math.min(prevRec.bestDay, daysElapsed) : daysElapsed,
              updatedAt: Date.now(),
            },
          },
        };
        changed = true;
        lastSoundEvent = createSoundEvent("star_up");
        pushToast(
          "star",
          `Weekly Challenge Cleared (${nextRun.weekKey}): ${score.toLocaleString()} pts!`,
          `每週挑戰達標（${nextRun.weekKey}）：${score.toLocaleString()} 分！`,
        );
      } else if (state.funds < -25000) {
        nextRun.status = "lost";
        nextRun.failReasonEn = "Bankruptcy during Weekly Challenge (-$25,000 limit).";
        nextRun.failReasonZh = "每週挑戰期間資金低於 -$25,000 破產。";
        runModified = true;
        lastSoundEvent = createSoundEvent("error");
        pushToast("warning", nextRun.failReasonEn, nextRun.failReasonZh);
      } else if (daysElapsed > nextRun.timeLimitDays) {
        const finalBest = nextRun.bestScore;
        const prevRec = nextChallenges.weeklyRecords[nextRun.weekKey];
        nextChallenges = {
          ...nextChallenges,
          weeklyRecords: {
            ...nextChallenges.weeklyRecords,
            [nextRun.weekKey]: {
              weekKey: nextRun.weekKey,
              templateId: template.id,
              bestScore: Math.max(prevRec?.bestScore ?? 0, finalBest),
              completed: prevRec?.completed ?? false,
              bestDay: prevRec?.bestDay ?? daysElapsed,
              updatedAt: Date.now(),
            },
          },
        };
        nextRun.status = "lost";
        nextRun.failReasonEn = `Weekly window closed (Best: ${finalBest.toLocaleString()} / ${template.targetScore.toLocaleString()}).`;
        nextRun.failReasonZh = `每週挑戰時間結束（最高分：${finalBest.toLocaleString()} / ${template.targetScore.toLocaleString()}）。`;
        runModified = true;
        pushToast("info", nextRun.failReasonEn, nextRun.failReasonZh);
      }
    }

    if (runModified) {
      nextChallenges = { ...nextChallenges, activeRun: nextRun };
      changed = true;
    }
  }

  // 4. Evaluate Achievements (excluded in Sandbox mode!)
  if (!state.sandboxMode) {
    const unlocked = nextChallenges.achievements;
    const completedIds = Object.keys(nextChallenges.completedScenarios) as ScenarioId[];
    const highestFloor = getHighestConnectedFloor(state);
    const hasCompletedWeekly = Object.values(nextChallenges.weeklyRecords).some((r) => r.completed);

    const checks: Array<[AchievementId, boolean]> = [
      ["first_win", completedIds.length >= 1],
      ["half_campaign", completedIds.length >= 4],
      ["all_scenarios", completedIds.length >= SCENARIOS.length],
      ["rescue_hero", Boolean(nextChallenges.completedScenarios.rescue_tower)],
      ["storm_guardian", Boolean(nextChallenges.completedScenarios.typhoon_night)],
      ["spire_architect", Boolean(nextChallenges.completedScenarios.cbd_spire)],
      ["emperor_crown", Boolean(nextChallenges.completedScenarios.property_emperor)],
      ["first_profit", state.metrics.netCashflow >= 2000],
      ["century_crowd", state.metrics.population >= 100],
      ["mega_crowd", state.metrics.servedToday >= 500],
      ["s_grade_ops", state.metrics.efficiencyScore >= 90 && state.metrics.population >= 40],
      ["five_star_icon", state.stars >= 5],
      ["sky_high_25", highestFloor >= 25],
      ["cash_millionaire", state.funds >= 250_000],
      ["weekly_contender", hasCompletedWeekly],
      ["historian_reel", nextChallenges.timelapse.length >= 5],
    ];

    let nextAchievements = unlocked;
    for (const [id, ok] of checks) {
      if (ok && !nextAchievements[id]) {
        if (nextAchievements === unlocked) {
          nextAchievements = { ...unlocked };
        }
        nextAchievements[id] = { unlockedAt: Date.now(), day: state.day };
        const def = ACHIEVEMENTS.find((a) => a.id === id)!;
        lastSoundEvent = createSoundEvent("star_up");
        pushToast(
          "star",
          `Achievement Unlocked: ${def.titleEn} (+${def.points} pts)!`,
          `成就解鎖：${def.titleZh}（+${def.points} 點）！`,
        );
      }
    }

    if (nextAchievements !== unlocked) {
      nextChallenges = { ...nextChallenges, achievements: nextAchievements };
      changed = true;
    }
  }

  if (!changed && Object.keys(patch).length === 0) return {};

  if (changed) {
    patch.challenges = nextChallenges;
  }
  if (lastSoundEvent !== state.lastSoundEvent) {
    patch.lastSoundEvent = lastSoundEvent;
  }
  return patch;
}

function buildRunTransitionPatch(
  state: GameStoreState,
  preset: PresetTowerState,
  activeRun: ActiveChallengeRun,
  initialActiveFloor: number,
  priorBackupMeta: PriorGameBackupMeta | null,
  forcesTyphoon = false,
): Partial<GameStoreState> {
  const prevChallenges = state.challenges ?? createChallenges();
  const initialFrame = captureTimelapseFrame(
    {
      day: preset.day,
      timeMinutes: preset.timeMinutes,
      stars: preset.stars,
      funds: preset.funds,
      rooms: preset.rooms,
      lifts: preset.lifts,
      metrics: preset.metrics,
      plotBounds: preset.plotBounds ?? { ...INITIAL_PLOT_BOUNDS },
    },
    1,
  );

  const nextChallenges: ChallengesState = {
    ...prevChallenges,
    activeRun,
    priorGameBackupMeta: priorBackupMeta,
    dailyTracker: {
      day: preset.day,
      shoppersToday: 0,
      workersToday: 0,
      peakShoppers: 0,
      peakWorkers: 0,
    },
    timelapse: [initialFrame],
    nextTimelapseId: 2,
  };

  const patch: Partial<GameStoreState> = {
    ...preset,
    ...createManagement(),
    ...createEngagementState(),
    towerRatingScore: computeTowerRating(preset.rooms, preset.lifts, preset.people, preset.metrics).rating,
    earnedAwards: [],
    quarterlyReport: null,
    treasureFound: false,
    plotBounds: preset.plotBounds ?? { ...INITIAL_PLOT_BOUNDS },
    speed: 1,
    activeFloor: initialActiveFloor,
    cutawayEnabled: true,
    buildRotation: 0,
    activeTool: "select",
    selected: null,
    hoveredCell: null,
    copiedFloor: null,
    challenges: nextChallenges,
    lastSoundEvent: createSoundEvent("star_up"),
  };

  if (forcesTyphoon && patch.city) {
    patch.city = startTyphoon(patch.city, preset.day, preset.timeMinutes);
  }

  return patch;
}

function ensurePriorBackupSaved(state: GameStoreState): PriorGameBackupMeta | null {
  const prevChallenges = state.challenges ?? createChallenges();
  // Keep original pre-scenario tower intact when retrying or switching between scenarios!
  if (prevChallenges.activeRun && prevChallenges.priorGameBackupMeta) {
    return prevChallenges.priorGameBackupMeta;
  }
  const payload = buildSavePayload(state);
  const json = serializeTowerToJson(payload);
  writePriorBackupJson(json);
  return {
    savedAt: payload.savedAt ?? Date.now(),
    day: state.day,
    stars: state.stars,
    funds: Math.round(state.funds),
    roomCount: state.rooms.length,
  };
}

export function createStartScenarioPatch(
  state: GameStoreState,
  scenarioId: ScenarioId,
): Partial<GameStoreState> | null {
  if (!isValidScenarioId(scenarioId) || state.visitSession) return null;

  const def = SCENARIO_MAP[scenarioId];
  const prevChallenges = state.challenges ?? createChallenges();
  const priorMeta = ensurePriorBackupSaved(state);
  const prevAttempts =
    prevChallenges.activeRun?.kind === "scenario" && prevChallenges.activeRun.scenarioId === scenarioId
      ? prevChallenges.activeRun.attempts
      : prevChallenges.completedScenarios[scenarioId]?.attempts ?? 0;

  const preset = buildScenarioInitialState(scenarioId);
  const activeRun: ActiveChallengeRun = {
    kind: "scenario",
    scenarioId,
    status: "active",
    startedDay: preset.day,
    timeLimitDays: def.timeLimitDays,
    attempts: prevAttempts + 1,
    streakMinutes: 0,
    currentScore: 0,
    bestScore: 0,
    ...(def.lockedPlotBounds ? { lockedPlotBounds: { ...def.lockedPlotBounds } } : {}),
    ...(def.maxLifts !== undefined ? { maxLifts: def.maxLifts } : {}),
    ...(def.forcesTyphoon ? { typhoonWaveDay: preset.day } : {}),
  };

  return buildRunTransitionPatch(
    state,
    preset,
    activeRun,
    def.initialActiveFloor,
    priorMeta,
    Boolean(def.forcesTyphoon),
  );
}

export function createStartWeeklyPatch(
  state: GameStoreState,
  now: Date = new Date(),
): Partial<GameStoreState> | null {
  if (state.visitSession) return null;

  const weekly = getCurrentWeeklyChallenge(now);
  const prevChallenges = state.challenges ?? createChallenges();
  const priorMeta = ensurePriorBackupSaved(state);
  const prevAttempts =
    prevChallenges.activeRun?.kind === "weekly" && prevChallenges.activeRun.weekKey === weekly.weekKey
      ? prevChallenges.activeRun.attempts
      : 0;

  const preset = buildWeeklyInitialState(weekly.weekKey, weekly.template);
  const activeRun: ActiveChallengeRun = {
    kind: "weekly",
    weekKey: weekly.weekKey,
    weeklyTemplateId: weekly.template.id,
    status: "active",
    startedDay: preset.day,
    timeLimitDays: weekly.template.timeLimitDays,
    attempts: prevAttempts + 1,
    streakMinutes: 0,
    currentScore: 0,
    bestScore: 0,
    ...(weekly.template.lockedPlotBounds
      ? { lockedPlotBounds: getWeeklyPlotBounds(weekly.template) }
      : {}),
    ...(weekly.template.maxLifts !== undefined ? { maxLifts: weekly.template.maxLifts } : {}),
  };

  return buildRunTransitionPatch(state, preset, activeRun, 1, priorMeta, false);
}

export function createRetryChallengePatch(
  state: GameStoreState,
  now: Date = new Date(),
): Partial<GameStoreState> | null {
  const run = state.challenges?.activeRun;
  if (!run || state.visitSession) return null;
  if (run.kind === "scenario" && run.scenarioId) {
    return createStartScenarioPatch(state, run.scenarioId);
  }
  if (run.kind === "weekly") {
    return createStartWeeklyPatch(state, now);
  }
  return null;
}

export function createRestorePriorGamePatch(
  state: GameStoreState,
): Partial<GameStoreState> | null {
  if (state.visitSession) return null;

  const prevChallenges = state.challenges ?? createChallenges();
  const rawBackup = readPriorBackupJson();

  const restoredChallenges: ChallengesState = {
    ...prevChallenges,
    activeRun: null,
    priorGameBackupMeta: null,
  };

  if (rawBackup) {
    const parsed = parseAndMigrateTowerJson(rawBackup);
    if (parsed && (!prevChallenges.activeRun || parsed.savedAt === prevChallenges.priorGameBackupMeta?.savedAt)) {
      const hydrated = hydrateTowerState(parsed);
      clearPriorBackupJson();
      return {
        ...hydrated,
        challenges: {
          ...restoredChallenges,
          dailyTracker: hydrated.challenges.dailyTracker,
          timelapse: hydrated.challenges.timelapse,
          nextTimelapseId: hydrated.challenges.nextTimelapseId,
        },
        notifications: [
          createNotification(
            "success",
            "Restored your prior tower safely. All scenario progress & achievements were kept!",
            "已安全還原您原本的大樓，所有情境進度與成就均已保留！",
          ),
        ],
        lastSoundEvent: createSoundEvent("click"),
      };
    }
  }

  if (!prevChallenges.activeRun) return null;
  // Graceful fallback if local storage was wiped mid-scenario
  const fresh = createFreshTowerState();
  return {
    ...fresh,
    ...createManagement(),
    ...createEngagementState(),
    towerRatingScore: 700,
    earnedAwards: [],
    quarterlyReport: null,
    treasureFound: false,
    plotBounds: fresh.plotBounds ?? { ...INITIAL_PLOT_BOUNDS },
    challenges: restoredChallenges,
    notifications: [
      createNotification(
        "info",
        "Exited challenge and started a fresh tower (prior backup unavailable). Achievements kept.",
        "已結束挑戰並建立新大樓（找不到先前備份），成就與記錄已保留。",
      ),
    ],
    lastSoundEvent: createSoundEvent("click"),
  };
}

export function createManualTimelapsePatch(
  state: GameStoreState,
): Partial<GameStoreState> | null {
  if (state.visitSession) return null;
  const prev = state.challenges ?? createChallenges();
  const frame = captureTimelapseFrame(state, prev.nextTimelapseId);
  return {
    challenges: {
      ...prev,
      timelapse: appendTimelapseFrame(prev.timelapse, frame),
      nextTimelapseId: prev.nextTimelapseId + 1,
    },
  };
}

export function createLeaderboardPrefsPatch(
  state: GameStoreState,
  opts: { optIn?: boolean; displayName?: string },
): Partial<GameStoreState> | null {
  if (state.visitSession) return null;
  const prev = state.challenges ?? createChallenges();
  return {
    challenges: {
      ...prev,
      ...(typeof opts.optIn === "boolean" ? { leaderboardOptIn: opts.optIn } : {}),
      ...(typeof opts.displayName === "string"
        ? { leaderboardDisplayName: sanitizePublicHandle(opts.displayName) }
        : {}),
    },
  };
}
