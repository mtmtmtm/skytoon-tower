import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * Persist tip / supporter status so engagement prompts stop after a real tip.
 * Prefer Upstash / Vercel KV; fall back to local JSON in development.
 */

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

function hashUserKey(userSub: string): string {
  return crypto.createHash("sha256").update(`skytoon:user:${userSub}`).digest("hex").slice(0, 32);
}

function tipKey(userSub: string): string {
  return `skytoon:tips:v1:${hashUserKey(userSub)}`;
}

function getLocalTipPath(userSub: string): string {
  const base =
    process.env.SKYTOON_TIP_DIR?.trim() ||
    (process.env.VERCEL
      ? path.join(os.tmpdir(), "skytoon-tips")
      : path.join(process.cwd(), ".skytoon-tips"));
  return path.join(base, `${hashUserKey(userSub)}.json`);
}

export function isTrackableTipUser(userSub: string | null | undefined): boolean {
  return Boolean(userSub && userSub !== "anon");
}

export interface TipRecord {
  tippedAt: number;
  sessionId?: string;
  tier?: string;
  amountTotal?: number;
}

export async function hasUserTipped(userSub: string): Promise<boolean | null> {
  if (!isTrackableTipUser(userSub)) return false;
  const cfg = getKvConfig();
  if (cfg) {
    try {
      const raw = await kvCommand(["GET", tipKey(userSub)]);
      return raw === undefined ? null : Boolean(raw);
    } catch {
      // An unavailable supporter record must not trigger a tip request.
      return null;
    }
  }
  try {
    await fs.access(getLocalTipPath(userSub));
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? false : null;
  }
}

export async function markUserTipped(
  userSub: string,
  details: Omit<TipRecord, "tippedAt"> & { tippedAt?: number } = {},
): Promise<boolean> {
  if (!isTrackableTipUser(userSub)) return false;
  const record: TipRecord = {
    tippedAt: details.tippedAt ?? Date.now(),
    ...(details.sessionId ? { sessionId: details.sessionId } : {}),
    ...(details.tier ? { tier: details.tier } : {}),
    ...(typeof details.amountTotal === "number" ? { amountTotal: details.amountTotal } : {}),
  };
  const payload = JSON.stringify(record);
  const cfg = getKvConfig();
  if (cfg) {
    // Keep forever — tips should permanently suppress tip nags.
    await kvCommand(["SET", tipKey(userSub), payload]);
    return true;
  }
  const file = getLocalTipPath(userSub);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, payload, "utf8");
  return true;
}
