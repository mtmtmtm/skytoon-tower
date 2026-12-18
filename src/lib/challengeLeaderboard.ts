import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { INITIAL_PLOT_BOUNDS, MAX_ACTIVE_PEOPLE, MAX_FLOOR_CAP } from "@/game/constants";
import { isValidScenarioId, scoreScenario, SCENARIO_MAP, type ScenarioId } from "@/game/challengeScenarios";
import { computeMetrics } from "@/game/simulation";
import {
  computeOverallCompetitiveScore,
  computeWeeklyScore,
  getIsoWeekInfo,
  getWeeklyTemplateForWeekKey,
} from "@/game/challengeWeekly";
import { parseAndMigrateTowerJson } from "@/game/storage";
import type { PlotBounds } from "@/game/types";
import { getCloudStorageBackend, type CloudStorageBackend } from "@/lib/cloudSaves";

export interface PublicLeaderboardEntry {
  id: string;
  boardId: string;
  displayName: string;
  score: number;
  stars: number;
  day: number;
  highestFloor: number;
  population: number;
  efficiency: number;
  netCashflow: number;
  scenariosCompleted: number;
  submittedAt: number;
  isSelf?: boolean;
}

interface StoredLeaderboardEntry {
  playerKey: string;
  id: string;
  boardId: string;
  displayName: string;
  score: number;
  stars: number;
  day: number;
  highestFloor: number;
  population: number;
  efficiency: number;
  netCashflow: number;
  scenariosCompleted: number;
  submittedAt: number;
}

export interface LeaderboardSubmitMetrics {
  population: number;
  efficiency: number;
  netCashflow: number;
  avgLiftWaitSec: number;
  dailyShoppers: number;
  dailyWorkers: number;
  hotelScore: number;
  mallScore: number;
  scenariosCompleted: number;
}

export interface SubmitLeaderboardParams {
  playerSub: string;
  displayName: string;
  boardId: string;
  optIn: boolean;
  sandboxMode: boolean;
  visitSession: boolean;
  towerJson: string;
  metrics: Partial<LeaderboardSubmitMetrics>;
  now?: Date;
}

const MAX_PAYLOAD_BYTES = 512 * 1024;
const MAX_BOARD_ENTRIES = 50;

function hashPlayerSub(playerSub: string): string {
  return crypto
    .createHash("sha256")
    .update(`skytoon:lb:v1:${playerSub}`)
    .digest("hex")
    .slice(0, 24);
}

function publicPlayerTag(playerKey: string): string {
  return `p_${playerKey.slice(0, 10)}`;
}

/**
 * Sanitizes a public leaderboard handle and guarantees no email addresses leak.
 */
export function sanitizeLeaderboardName(raw: unknown): string {
  if (typeof raw !== "string") return "Tower Builder";
  const cleaned = raw.replace(/[\r\n\t\0<>]/g, " ").trim();
  // Never allow email addresses on the public leaderboard.
  const withoutEmail = cleaned.includes("@") ? cleaned.split("@")[0].trim() : cleaned;
  const safe = withoutEmail
    .replace(/[^a-zA-Z0-9 _\-\u4e00-\u9fff\u3400-\u4dbf]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 28);
  return safe || "Tower Builder";
}

export function isValidBoardId(boardId: unknown): boardId is string {
  if (typeof boardId !== "string") return false;
  if (boardId === "overall") return true;
  if (boardId.startsWith("scenario:")) {
    return isValidScenarioId(boardId.slice("scenario:".length));
  }
  if (boardId.startsWith("weekly:")) {
    const wk = boardId.slice("weekly:".length);
    return getWeeklyTemplateForWeekKey(wk) !== null;
  }
  return false;
}

function getKvConfig(): { url: string; token: string } | null {
  const url = (
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    ""
  ).trim();
  const token = (
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    ""
  ).trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

export function getLeaderboardStorageBackend(): CloudStorageBackend {
  return getCloudStorageBackend();
}

async function kvCommand(args: Array<string | number>): Promise<unknown> {
  const cfg = getKvConfig();
  if (!cfg) throw new Error("KV not configured");
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`KV error ${res.status}`);
  const json = (await res.json()) as { result?: unknown; error?: string };
  if (json.error) throw new Error(json.error);
  return json.result;
}

function kvBoardKey(boardId: string): string {
  return `skytoon:lb:v1:board:${boardId}`;
}

const KV_BOARDS_INDEX = "skytoon:lb:v1:boards";

function getLocalLeaderboardDir(): string {
  return (
    process.env.SKYTOON_LEADERBOARD_DIR?.trim() ||
    (process.env.VERCEL
      ? path.join(os.tmpdir(), "skytoon-leaderboard")
      : path.join(process.cwd(), ".skytoon-leaderboard"))
  );
}

function boardFileName(boardId: string): string {
  return `${boardId.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`;
}

async function readBoardEntries(boardId: string): Promise<StoredLeaderboardEntry[]> {
  if (getKvConfig()) {
    const raw = (await kvCommand(["GET", kvBoardKey(boardId)])) as string | null;
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as StoredLeaderboardEntry[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  try {
    const raw = await fs.readFile(path.join(getLocalLeaderboardDir(), boardFileName(boardId)), "utf8");
    const parsed = JSON.parse(raw) as StoredLeaderboardEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeBoardEntries(boardId: string, entries: StoredLeaderboardEntry[]): Promise<void> {
  const sorted = [...entries]
    .sort((a, b) => b.score - a.score || a.submittedAt - b.submittedAt)
    .slice(0, MAX_BOARD_ENTRIES);

  if (getKvConfig()) {
    await kvCommand(["SET", kvBoardKey(boardId), JSON.stringify(sorted)]);
    await kvCommand(["SADD", KV_BOARDS_INDEX, boardId]);
    return;
  }
  const dir = getLocalLeaderboardDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, boardFileName(boardId)), JSON.stringify(sorted), "utf8");
}

function toPublicEntry(
  entry: StoredLeaderboardEntry,
  viewerKey?: string,
): PublicLeaderboardEntry {
  return {
    id: entry.id,
    boardId: entry.boardId,
    displayName: entry.displayName,
    score: entry.score,
    stars: entry.stars,
    day: entry.day,
    highestFloor: entry.highestFloor,
    population: entry.population,
    efficiency: entry.efficiency,
    netCashflow: entry.netCashflow,
    scenariosCompleted: entry.scenariosCompleted,
    submittedAt: entry.submittedAt,
    ...(viewerKey && entry.playerKey === viewerKey ? { isSelf: true } : {}),
  };
}

function isWithinPlot(actual: PlotBounds | undefined, lock: PlotBounds): boolean {
  const b = actual ?? INITIAL_PLOT_BOUNDS;
  return (
    b.minCol >= lock.minCol &&
    b.maxCol <= lock.maxCol &&
    b.minRow >= lock.minRow &&
    b.maxRow <= lock.maxRow
  );
}

function clampFinite(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export async function listLeaderboardEntries(
  boardId: string,
  viewerSub?: string | null,
): Promise<{
  boardId: string;
  entries: PublicLeaderboardEntry[];
  selfEntry: PublicLeaderboardEntry | null;
  storageBackend: CloudStorageBackend;
}> {
  const normalizedBoard = isValidBoardId(boardId) ? boardId : "overall";
  const viewerKey = viewerSub ? hashPlayerSub(viewerSub) : undefined;
  const stored = await readBoardEntries(normalizedBoard);
  const entries = stored
    .sort((a, b) => b.score - a.score || a.submittedAt - b.submittedAt)
    .slice(0, MAX_BOARD_ENTRIES)
    .map((entry) => toPublicEntry(entry, viewerKey));
  const selfEntry = entries.find((e) => e.isSelf) ?? null;

  return {
    boardId: normalizedBoard,
    entries,
    selfEntry,
    storageBackend: getLeaderboardStorageBackend(),
  };
}

export async function submitLeaderboardEntry(
  params: SubmitLeaderboardParams,
): Promise<
  | { ok: true; entry: PublicLeaderboardEntry; rank: number; entries: PublicLeaderboardEntry[] }
  | { ok: false; error: string; status: number }
> {
  if (!params.playerSub || typeof params.playerSub !== "string") {
    return { ok: false, error: "unauthorized", status: 401 };
  }
  if (params.optIn !== true) {
    return { ok: false, error: "Leaderboard participation is opt-in.", status: 400 };
  }
  if (params.sandboxMode || params.visitSession) {
    return { ok: false, error: "Sandbox and visited towers are excluded from leaderboards.", status: 400 };
  }
  if (!isValidBoardId(params.boardId)) {
    return { ok: false, error: "Invalid leaderboard board ID.", status: 400 };
  }
  if (typeof params.towerJson !== "string" || !params.towerJson.trim()) {
    return { ok: false, error: "Tower verification payload is required.", status: 400 };
  }
  if (Buffer.byteLength(params.towerJson, "utf8") > MAX_PAYLOAD_BYTES) {
    return { ok: false, error: "Tower verification payload exceeds 512 KB limit.", status: 400 };
  }

  // Validate saved structure and run eligibility. Live metrics remain client-reported.
  const parsed = parseAndMigrateTowerJson(params.towerJson);
  if (!parsed) {
    return { ok: false, error: "Invalid or corrupted tower save.", status: 400 };
  }
  if (parsed.sandboxMode) {
    return { ok: false, error: "Sandbox towers cannot be submitted to leaderboards.", status: 400 };
  }

  const highestFloor = parsed.rooms.reduce(
    (max, r) => Math.max(max, r.floor + (r.heightFloors ?? 1) - 1),
    0,
  );
  const totalRoomCap = parsed.rooms.reduce((sum, r) => sum + (r.capacity ?? 0), 0);
  const plausibleMaxPop = Math.min(MAX_ACTIVE_PEOPLE, Math.max(40, totalRoomCap + 80));
  const plausibleMaxCashflow = Math.max(15000, parsed.rooms.length * 2500);

  const population = Math.round(clampFinite(params.metrics.population, 0, plausibleMaxPop, 0));
  const efficiency = Math.round(clampFinite(params.metrics.efficiency, 0, 100, 0));
  const netCashflow = Math.round(
    clampFinite(params.metrics.netCashflow, -250_000, plausibleMaxCashflow, 0),
  );
  const avgLiftWaitSec = clampFinite(params.metrics.avgLiftWaitSec, 0, 600, 15);
  const dailyShoppers = Math.round(clampFinite(params.metrics.dailyShoppers, 0, 5000, 0));
  const dailyWorkers = Math.round(clampFinite(params.metrics.dailyWorkers, 0, 5000, 0));
  const hotelScore = Math.round(clampFinite(params.metrics.hotelScore, 0, 100, 0));
  const mallScore = Math.round(clampFinite(params.metrics.mallScore, 0, 100, 0));
  const scenariosCompleted = Object.keys(parsed.challenges?.completedScenarios ?? {}).length;
  const run = parsed.challenges?.activeRun;

  let score = 0;
  const now = params.now ?? new Date();

  if (params.boardId === "overall") {
    score = computeOverallCompetitiveScore({
      stars: parsed.stars,
      population,
      efficiency,
      netCashflow,
      avgLiftWaitSec,
      dailyShoppers,
      dailyWorkers,
      hotelScore,
      mallScore,
      highestFloor: Math.min(MAX_FLOOR_CAP, highestFloor),
      scenariosCompleted,
    });
  } else if (params.boardId.startsWith("weekly:")) {
    const weekKey = params.boardId.slice("weekly:".length);
    const currentWeek = getIsoWeekInfo(now).weekKey;
    const prevWeek = getIsoWeekInfo(new Date(now.getTime() - 7 * 86_400_000)).weekKey;
    if (weekKey !== currentWeek && weekKey !== prevWeek) {
      return { ok: false, error: "Submissions are only open for the current or previous week.", status: 400 };
    }
    const template = getWeeklyTemplateForWeekKey(weekKey);
    if (!template) {
      return { ok: false, error: "Unknown weekly challenge.", status: 400 };
    }
    if (run?.kind !== "weekly" || run.weekKey !== weekKey || run.status === "lost" ||
        parsed.day - run.startedDay >= template.timeLimitDays || parsed.day < run.startedDay) {
      return { ok: false, error: "Submit a tower from this week's challenge.", status: 400 };
    }
    if (template.maxLifts !== undefined && parsed.lifts.length > template.maxLifts) {
      return { ok: false, error: `Exceeds weekly lift cap (${template.maxLifts}).`, status: 400 };
    }
    if (template.lockedPlotBounds && !isWithinPlot(parsed.plotBounds, template.lockedPlotBounds)) {
      return { ok: false, error: "Plot expansion is not permitted for this weekly challenge.", status: 400 };
    }
    score = computeWeeklyScore(template.id, {
      stars: parsed.stars,
      population,
      efficiency,
      netCashflow,
      avgLiftWaitSec,
      dailyShoppers,
      dailyWorkers,
      hotelScore,
      mallScore,
      highestFloor: Math.min(MAX_FLOOR_CAP, highestFloor),
      scenariosCompleted,
    });
  } else if (params.boardId.startsWith("scenario:")) {
    const scenarioId = params.boardId.slice("scenario:".length) as ScenarioId;
    const def = SCENARIO_MAP[scenarioId];
    if (run?.kind !== "scenario" || run.scenarioId !== scenarioId || run.status !== "won" ||
        !parsed.challenges?.completedScenarios[scenarioId] || !run.completedDay ||
        run.completedDay < run.startedDay || run.completedDay - run.startedDay >= def.timeLimitDays) {
      return { ok: false, error: "Complete this scenario before submitting your score.", status: 400 };
    }
    if (def.maxLifts !== undefined && parsed.lifts.length > def.maxLifts) {
      return { ok: false, error: `Exceeds scenario lift limit (${def.maxLifts}).`, status: 400 };
    }
    if (def.lockedPlotBounds && !isWithinPlot(parsed.plotBounds, def.lockedPlotBounds)) {
      return { ok: false, error: "Plot expansion is not permitted for this scenario.", status: 400 };
    }
    const satisfaction = computeMetrics(parsed.rooms, parsed.lifts, [], []).avgSatisfaction;
    score = Math.min(run.currentScore, scoreScenario(scenarioId, run.completedDay - run.startedDay + 1,
      efficiency, satisfaction, netCashflow));
  }

  const playerKey = hashPlayerSub(params.playerSub);
  const displayName = sanitizeLeaderboardName(params.displayName);
  const submittedAt = now.getTime();

  const existingEntries = await readBoardEntries(params.boardId);
  const previous = existingEntries.find((e) => e.playerKey === playerKey);

  const nextEntry: StoredLeaderboardEntry =
    previous && previous.score > score
      ? { ...previous, displayName }
      : {
          playerKey,
          id: publicPlayerTag(playerKey),
          boardId: params.boardId,
          displayName,
          score,
          stars: parsed.stars,
          day: parsed.day,
          highestFloor: Math.min(MAX_FLOOR_CAP, highestFloor),
          population,
          efficiency,
          netCashflow,
          scenariosCompleted,
          submittedAt,
        };

  const merged = [
    ...existingEntries.filter((e) => e.playerKey !== playerKey),
    nextEntry,
  ]
    .sort((a, b) => b.score - a.score || a.submittedAt - b.submittedAt)
    .slice(0, MAX_BOARD_ENTRIES);

  await writeBoardEntries(params.boardId, merged);

  const rankIndex = merged.findIndex((e) => e.playerKey === playerKey);
  const publicList = merged.map((e) => toPublicEntry(e, playerKey));

  return {
    ok: true,
    entry: toPublicEntry(nextEntry, playerKey),
    rank: rankIndex >= 0 ? rankIndex + 1 : merged.length + 1,
    entries: publicList,
  };
}

export async function deletePlayerLeaderboardEntries(
  playerSub: string,
  boardId?: string,
): Promise<number> {
  if (!playerSub) return 0;
  const playerKey = hashPlayerSub(playerSub);
  let boardIds: string[] = [];

  if (boardId && boardId !== "all") {
    if (!isValidBoardId(boardId)) return 0;
    boardIds = [boardId];
  } else if (getKvConfig()) {
    const members = ((await kvCommand(["SMEMBERS", KV_BOARDS_INDEX])) as string[] | null) ?? [];
    boardIds = members.filter(isValidBoardId);
  } else {
    try {
      const files = await fs.readdir(getLocalLeaderboardDir());
      for (const file of files) {
        if (!file.endsWith(".json")) continue;
        try {
          const raw = await fs.readFile(path.join(getLocalLeaderboardDir(), file), "utf8");
          const parsed = JSON.parse(raw) as StoredLeaderboardEntry[];
          if (Array.isArray(parsed) && parsed[0]?.boardId && isValidBoardId(parsed[0].boardId)) {
            boardIds.push(parsed[0].boardId);
          }
        } catch {
          // skip unreadable
        }
      }
    } catch {
      return 0;
    }
  }

  let removed = 0;
  for (const id of boardIds) {
    const entries = await readBoardEntries(id);
    const filtered = entries.filter((e) => e.playerKey !== playerKey);
    if (filtered.length !== entries.length) {
      removed += entries.length - filtered.length;
      await writeBoardEntries(id, filtered);
    }
  }
  return removed;
}
