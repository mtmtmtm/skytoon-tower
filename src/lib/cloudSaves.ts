import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { parseAndMigrateTowerJson } from "@/game/storage";
import type { SaveSlotMeta, SerializedTowerState } from "@/game/types";

export type CloudStorageBackend = "upstash_kv" | "local_fs";

export interface CloudSaveRecord {
  slotId: string;
  meta: SaveSlotMeta;
  data: SerializedTowerState;
}

const MAX_PAYLOAD_BYTES = 512 * 1024; // 512 KB cap per saved tower
const MAX_SLOTS_PER_USER = 10;
const SLOT_ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;

export function isValidSlotId(slotId: string): boolean {
  return SLOT_ID_RE.test(slotId);
}

function hashUserKey(userSub: string): string {
  return crypto.createHash("sha256").update(`skytoon:user:${userSub}`).digest("hex").slice(0, 32);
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

export function getCloudStorageBackend(): CloudStorageBackend {
  return getKvConfig() ? "upstash_kv" : "local_fs";
}

function buildMeta(slotId: string, name: string | undefined, data: SerializedTowerState): SaveSlotMeta {
  return {
    slotId,
    name: (name?.trim() || data.name?.trim() || slotId).slice(0, 48),
    savedAt: data.savedAt || Date.now(),
    day: data.day,
    stars: data.stars,
    funds: data.funds,
    roomCount: data.rooms.length,
    liftCount: data.lifts.length,
  };
}

// ---------------------------------------------------------------------------
// Upstash Redis / Vercel KV REST backend (zero external npm packages!)
// ---------------------------------------------------------------------------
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
  if (!res.ok) {
    throw new Error(`KV error ${res.status}`);
  }
  const json = (await res.json()) as { result?: unknown; error?: string };
  if (json.error) throw new Error(json.error);
  return json.result;
}

function kvHashKey(userSub: string): string {
  return `skytoon:saves:v1:${hashUserKey(userSub)}`;
}

// ---------------------------------------------------------------------------
// Local Filesystem fallback (works out-of-the-box in local dev / self-hosting)
// ---------------------------------------------------------------------------
function getLocalStoreDir(): string {
  const base =
    process.env.SKYTOON_CLOUD_DIR?.trim() ||
    (process.env.VERCEL ? path.join(os.tmpdir(), "skytoon-cloud-saves") : path.join(process.cwd(), ".skytoon-cloud-saves"));
  return base;
}

function getLocalUserFile(userSub: string): string {
  return path.join(getLocalStoreDir(), `${hashUserKey(userSub)}.json`);
}

async function readLocalUserMap(userSub: string): Promise<Record<string, CloudSaveRecord>> {
  try {
    const raw = await fs.readFile(getLocalUserFile(userSub), "utf8");
    const parsed = JSON.parse(raw) as Record<string, CloudSaveRecord>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeLocalUserMap(
  userSub: string,
  map: Record<string, CloudSaveRecord>,
): Promise<void> {
  const dir = getLocalStoreDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(getLocalUserFile(userSub), JSON.stringify(map), "utf8");
}

// ---------------------------------------------------------------------------
// Public Cloud Save API
// ---------------------------------------------------------------------------
export async function listCloudSaves(userSub: string): Promise<SaveSlotMeta[]> {
  if (getKvConfig()) {
    const raw = (await kvCommand(["HGETALL", kvHashKey(userSub)])) as
      | string[]
      | Record<string, string>
      | null;
    const records: CloudSaveRecord[] = [];
    if (Array.isArray(raw)) {
      for (let i = 0; i + 1 < raw.length; i += 2) {
        try {
          const parsed = JSON.parse(raw[i + 1]) as CloudSaveRecord;
          if (parsed?.meta) records.push(parsed);
        } catch {
          // Skip malformed entries
        }
      }
    } else if (raw && typeof raw === "object") {
      for (const val of Object.values(raw)) {
        try {
          const parsed = JSON.parse(val) as CloudSaveRecord;
          if (parsed?.meta) records.push(parsed);
        } catch {
          // Skip
        }
      }
    }
    return records.map((r) => r.meta).sort((a, b) => b.savedAt - a.savedAt);
  }

  const map = await readLocalUserMap(userSub);
  return Object.values(map)
    .map((r) => r.meta)
    .sort((a, b) => b.savedAt - a.savedAt);
}

export async function getCloudSave(
  userSub: string,
  slotId: string,
): Promise<CloudSaveRecord | null> {
  if (!isValidSlotId(slotId)) return null;
  if (getKvConfig()) {
    const raw = (await kvCommand(["HGET", kvHashKey(userSub), slotId])) as string | null;
    if (!raw) return null;
    try {
      return JSON.parse(raw) as CloudSaveRecord;
    } catch {
      return null;
    }
  }
  const map = await readLocalUserMap(userSub);
  return map[slotId] ?? null;
}

export async function putCloudSave(
  userSub: string,
  slotId: string,
  rawJson: string,
  name?: string,
): Promise<{ ok: true; meta: SaveSlotMeta } | { ok: false; error: string }> {
  if (!isValidSlotId(slotId)) {
    return { ok: false, error: "Invalid slot ID." };
  }
  if (Buffer.byteLength(rawJson, "utf8") > MAX_PAYLOAD_BYTES) {
    return { ok: false, error: "Save file exceeds 512 KB limit." };
  }
  const validated = parseAndMigrateTowerJson(rawJson);
  if (!validated) {
    return { ok: false, error: "Invalid or corrupted tower save payload." };
  }

  const existing = await listCloudSaves(userSub);
  const alreadyExists = existing.some((m) => m.slotId === slotId);
  if (!alreadyExists && existing.length >= MAX_SLOTS_PER_USER) {
    return { ok: false, error: `Maximum ${MAX_SLOTS_PER_USER} cloud slots reached.` };
  }

  const now = Date.now();
  const stamped: SerializedTowerState = {
    ...validated,
    savedAt: now,
    name: (name?.trim() || validated.name?.trim() || slotId).slice(0, 48),
  };
  const meta = buildMeta(slotId, stamped.name, stamped);
  const record: CloudSaveRecord = { slotId, meta, data: stamped };

  if (getKvConfig()) {
    await kvCommand(["HSET", kvHashKey(userSub), slotId, JSON.stringify(record)]);
  } else {
    const map = await readLocalUserMap(userSub);
    map[slotId] = record;
    await writeLocalUserMap(userSub, map);
  }

  return { ok: true, meta };
}

export async function deleteCloudSave(userSub: string, slotId: string): Promise<boolean> {
  if (!isValidSlotId(slotId)) return false;
  if (getKvConfig()) {
    await kvCommand(["HDEL", kvHashKey(userSub), slotId]);
    return true;
  }
  const map = await readLocalUserMap(userSub);
  if (!(slotId in map)) return false;
  delete map[slotId];
  await writeLocalUserMap(userSub, map);
  return true;
}
