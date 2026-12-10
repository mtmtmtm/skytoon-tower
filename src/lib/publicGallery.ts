import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseAndMigrateTowerJson } from "@/game/storage";
import type { SerializedTowerState } from "@/game/types";
import { getCloudStorageBackend } from "@/lib/cloudSaves";

export interface PublicTowerSummary {
  id: string;
  title: string;
  authorSub: string;
  authorName: string;
  authorPicture?: string;
  publishedAt: number;
  updatedAt: number;
  stars: number;
  day: number;
  funds: number;
  roomCount: number;
  liftCount: number;
  population: number;
}

export interface PublicTowerRecord extends PublicTowerSummary {
  authorSub: string;
  data: SerializedTowerState;
}

const MAX_PAYLOAD_BYTES = 512 * 1024;
const MAX_PUBLISHED_PER_USER = 3;
const MAX_GALLERY_LIST = 48;
const TOWER_ID_RE = /^g_[a-f0-9]{16}$/;

export function isValidPublicTowerId(id: string): boolean {
  return TOWER_ID_RE.test(id);
}

export function createPublicTowerId(): string {
  return `g_${crypto.randomBytes(8).toString("hex")}`;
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

const INDEX_KEY = "skytoon:gallery:v1:index";
function towerKey(id: string): string {
  return `skytoon:gallery:v1:tower:${id}`;
}

function getLocalGalleryDir(): string {
  const base =
    process.env.SKYTOON_GALLERY_DIR?.trim() ||
    (process.env.VERCEL
      ? path.join(os.tmpdir(), "skytoon-gallery")
      : path.join(process.cwd(), ".skytoon-gallery"));
  return base;
}

function getLocalIndexPath(): string {
  return path.join(getLocalGalleryDir(), "index.json");
}

function getLocalTowerPath(id: string): string {
  return path.join(getLocalGalleryDir(), "towers", `${id}.json`);
}

async function readLocalIndex(): Promise<string[]> {
  try {
    const raw = await fs.readFile(getLocalIndexPath(), "utf8");
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed.filter(isValidPublicTowerId) : [];
  } catch {
    return [];
  }
}

async function writeLocalIndex(ids: string[]): Promise<void> {
  const dir = getLocalGalleryDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(getLocalIndexPath(), JSON.stringify(ids), "utf8");
}

function toSummary(record: PublicTowerRecord): PublicTowerSummary {
  return {
    id: record.id,
    title: record.title,
    authorSub: record.authorSub,
    authorName: record.authorName,
    ...(record.authorPicture ? { authorPicture: record.authorPicture } : {}),
    publishedAt: record.publishedAt,
    updatedAt: record.updatedAt,
    stars: record.stars,
    day: record.day,
    funds: record.funds,
    roomCount: record.roomCount,
    liftCount: record.liftCount,
    population: record.population,
  };
}

function buildRecord(params: {
  id: string;
  authorSub: string;
  authorName: string;
  authorPicture?: string;
  title: string;
  data: SerializedTowerState;
  publishedAt: number;
  updatedAt: number;
}): PublicTowerRecord {
  return {
    id: params.id,
    authorSub: params.authorSub,
    authorName: params.authorName.slice(0, 48),
    ...(params.authorPicture ? { authorPicture: params.authorPicture.slice(0, 512) } : {}),
    title: params.title.slice(0, 48),
    publishedAt: params.publishedAt,
    updatedAt: params.updatedAt,
    stars: params.data.stars,
    day: params.data.day,
    funds: params.data.funds,
    roomCount: params.data.rooms.length,
    liftCount: params.data.lifts.length,
    population: 0,
    data: {
      ...params.data,
      name: params.title.slice(0, 48),
      savedAt: params.updatedAt,
    },
  };
}

export function getGalleryStorageBackend() {
  return getCloudStorageBackend();
}

export async function listPublicTowers(): Promise<PublicTowerSummary[]> {
  const records: PublicTowerRecord[] = [];

  if (getKvConfig()) {
    const ids = ((await kvCommand(["LRANGE", INDEX_KEY, 0, MAX_GALLERY_LIST - 1])) as string[]) ?? [];
    for (const id of ids) {
      if (!isValidPublicTowerId(id)) continue;
      const raw = (await kvCommand(["GET", towerKey(id)])) as string | null;
      if (!raw) continue;
      try {
        records.push(JSON.parse(raw) as PublicTowerRecord);
      } catch {
        // skip
      }
    }
  } else {
    const ids = await readLocalIndex();
    for (const id of ids.slice(0, MAX_GALLERY_LIST)) {
      try {
        const raw = await fs.readFile(getLocalTowerPath(id), "utf8");
        records.push(JSON.parse(raw) as PublicTowerRecord);
      } catch {
        // skip missing
      }
    }
  }

  return records
    .map(toSummary)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_GALLERY_LIST);
}

export async function getPublicTower(id: string): Promise<PublicTowerRecord | null> {
  if (!isValidPublicTowerId(id)) return null;
  if (getKvConfig()) {
    const raw = (await kvCommand(["GET", towerKey(id)])) as string | null;
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PublicTowerRecord;
    } catch {
      return null;
    }
  }
  try {
    const raw = await fs.readFile(getLocalTowerPath(id), "utf8");
    return JSON.parse(raw) as PublicTowerRecord;
  } catch {
    return null;
  }
}

export async function listAuthorPublicTowerIds(authorSub: string): Promise<string[]> {
  const all = await listPublicTowers();
  const owned: string[] = [];
  for (const summary of all) {
    const full = await getPublicTower(summary.id);
    if (full?.authorSub === authorSub) owned.push(full.id);
  }
  return owned;
}

export async function publishPublicTower(params: {
  authorSub: string;
  authorName: string;
  authorPicture?: string;
  title?: string;
  rawJson: string;
  replaceId?: string;
}): Promise<{ ok: true; record: PublicTowerSummary } | { ok: false; error: string }> {
  if (Buffer.byteLength(params.rawJson, "utf8") > MAX_PAYLOAD_BYTES) {
    return { ok: false, error: "Tower exceeds 512 KB publish limit." };
  }
  const validated = parseAndMigrateTowerJson(params.rawJson);
  if (!validated) {
    return { ok: false, error: "Invalid or corrupted tower save." };
  }

  const ownedIds = await listAuthorPublicTowerIds(params.authorSub);
  let id = params.replaceId?.trim() || "";
  if (id) {
    if (!isValidPublicTowerId(id)) return { ok: false, error: "Invalid gallery id." };
    const existing = await getPublicTower(id);
    if (!existing || existing.authorSub !== params.authorSub) {
      return { ok: false, error: "You can only update your own published tower." };
    }
  } else {
    if (ownedIds.length >= MAX_PUBLISHED_PER_USER) {
      return {
        ok: false,
        error: `Maximum ${MAX_PUBLISHED_PER_USER} published towers reached. Unpublish one first.`,
      };
    }
    id = createPublicTowerId();
  }

  const now = Date.now();
  const existing = id ? await getPublicTower(id) : null;
  const title =
    params.title?.trim() ||
    validated.name?.trim() ||
    existing?.title ||
    "SkyToon Tower";

  const record = buildRecord({
    id,
    authorSub: params.authorSub,
    authorName: params.authorName || "Tower Builder",
    authorPicture: params.authorPicture,
    title,
    data: validated,
    publishedAt: existing?.publishedAt ?? now,
    updatedAt: now,
  });

  if (getKvConfig()) {
    await kvCommand(["SET", towerKey(id), JSON.stringify(record)]);
    // Keep newest-first index without duplicates
    await kvCommand(["LREM", INDEX_KEY, 0, id]);
    await kvCommand(["LPUSH", INDEX_KEY, id]);
    await kvCommand(["LTRIM", INDEX_KEY, 0, MAX_GALLERY_LIST - 1]);
  } else {
    const dir = path.join(getLocalGalleryDir(), "towers");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(getLocalTowerPath(id), JSON.stringify(record), "utf8");
    const index = (await readLocalIndex()).filter((x) => x !== id);
    index.unshift(id);
    await writeLocalIndex(index.slice(0, MAX_GALLERY_LIST));
  }

  return { ok: true, record: toSummary(record) };
}

export async function unpublishPublicTower(
  authorSub: string,
  id: string,
): Promise<boolean> {
  if (!isValidPublicTowerId(id)) return false;
  const existing = await getPublicTower(id);
  if (!existing || existing.authorSub !== authorSub) return false;

  if (getKvConfig()) {
    await kvCommand(["DEL", towerKey(id)]);
    await kvCommand(["LREM", INDEX_KEY, 0, id]);
    return true;
  }

  try {
    await fs.unlink(getLocalTowerPath(id));
  } catch {
    // ignore
  }
  const index = (await readLocalIndex()).filter((x) => x !== id);
  await writeLocalIndex(index);
  return true;
}
