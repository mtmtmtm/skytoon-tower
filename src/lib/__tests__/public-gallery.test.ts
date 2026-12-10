import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDemoTowerState } from "@/game/presets";
import { serializeTowerToJson } from "@/game/storage";
import {
  createPublicTowerId,
  getPublicTower,
  isValidPublicTowerId,
  listPublicTowers,
  publishPublicTower,
  unpublishPublicTower,
} from "@/lib/publicGallery";

describe("public tower gallery", () => {
  let prevDir: string | undefined;
  let tmpDir: string;

  beforeEach(async () => {
    prevDir = process.env.SKYTOON_GALLERY_DIR;
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "skytoon-gallery-"));
    process.env.SKYTOON_GALLERY_DIR = tmpDir;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  afterEach(async () => {
    if (prevDir === undefined) delete process.env.SKYTOON_GALLERY_DIR;
    else process.env.SKYTOON_GALLERY_DIR = prevDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("validates gallery ids", () => {
    expect(isValidPublicTowerId(createPublicTowerId())).toBe(true);
    expect(isValidPublicTowerId("nope")).toBe(false);
  });

  it("publishes, lists, visits payload, and unpublishes", async () => {
    const demo = createDemoTowerState();
    const json = serializeTowerToJson({
      version: 4,
      funds: demo.funds,
      day: demo.day,
      timeMinutes: demo.timeMinutes,
      stars: demo.stars,
      sandboxMode: demo.sandboxMode,
      rooms: demo.rooms,
      lifts: demo.lifts,
      contracts: demo.contracts,
      plotBounds: demo.plotBounds,
      name: "Gallery Demo",
    });

    const published = await publishPublicTower({
      authorSub: "user-alice",
      authorName: "Alice",
      title: "Alice Waterfront",
      rawJson: json,
    });
    expect(published.ok).toBe(true);
    if (!published.ok) return;

    const listed = await listPublicTowers();
    expect(listed.some((t) => t.id === published.record.id)).toBe(true);
    expect(listed[0]?.authorSub).toBe("user-alice");

    const full = await getPublicTower(published.record.id);
    expect(full?.data.rooms.length).toBeGreaterThan(0);
    expect(full?.title).toBe("Alice Waterfront");

    const removed = await unpublishPublicTower("user-alice", published.record.id);
    expect(removed).toBe(true);
    expect(await getPublicTower(published.record.id)).toBeNull();
  });

  it("rejects publishing more than 3 towers per author", async () => {
    const demo = createDemoTowerState();
    const json = serializeTowerToJson({
      version: 4,
      funds: demo.funds,
      day: demo.day,
      timeMinutes: demo.timeMinutes,
      stars: demo.stars,
      sandboxMode: demo.sandboxMode,
      rooms: demo.rooms,
      lifts: demo.lifts,
      name: "Cap Test",
    });

    for (let i = 0; i < 3; i++) {
      const result = await publishPublicTower({
        authorSub: "user-bob",
        authorName: "Bob",
        title: `Bob ${i}`,
        rawJson: json,
      });
      expect(result.ok).toBe(true);
    }

    const fourth = await publishPublicTower({
      authorSub: "user-bob",
      authorName: "Bob",
      title: "Bob 4",
      rawJson: json,
    });
    expect(fourth.ok).toBe(false);
  });
});
