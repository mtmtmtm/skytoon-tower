import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildGoogleAuthUrl,
  createPkcePair,
  createSessionToken,
  isGoogleAuthConfigured,
  sealToken,
  unsealToken,
  verifySessionToken,
} from "@/lib/auth";
import {
  deleteCloudSave,
  getCloudSave,
  getCloudStorageBackend,
  isValidSlotId,
  listCloudSaves,
  putCloudSave,
} from "@/lib/cloudSaves";
import { createDemoTowerState } from "@/game/presets";
import { serializeTowerToJson } from "@/game/storage";
import { getTipPriceId, isStripeConfigured, isTipTierId, TIP_TIERS } from "@/lib/stripe";

describe("Google OAuth & signed session tokens", () => {
  const prevEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...prevEnv };
  });

  it("seals and unseals valid payloads and rejects tampered or expired tokens", () => {
    process.env.AUTH_SECRET = "unit-test-secret-key-at-least-32-chars-long";
    const futureExp = Math.floor(Date.now() / 1000) + 300;
    const token = sealToken({ hello: "skytoon", exp: futureExp });

    const verified = unsealToken<{ hello: string; exp: number }>(token);
    expect(verified?.hello).toBe("skytoon");

    // Tamper signature
    const tampered = `${token.slice(0, -2)}xx`;
    expect(unsealToken(tampered)).toBeNull();

    // Expired token
    const expiredToken = sealToken({ hello: "old", exp: Math.floor(Date.now() / 1000) - 10 });
    expect(unsealToken(expiredToken)).toBeNull();
  });

  it("round-trips a Google user session token", () => {
    process.env.AUTH_SECRET = "unit-test-secret-key-at-least-32-chars-long";
    const token = createSessionToken({
      sub: "google-sub-12345",
      email: "architect@example.com",
      name: "Sky Architect",
      picture: "https://example.com/avatar.png",
    });

    const user = verifySessionToken(token);
    expect(user).toEqual({
      sub: "google-sub-12345",
      email: "architect@example.com",
      name: "Sky Architect",
      picture: "https://example.com/avatar.png",
    });
  });

  it("generates a valid PKCE S256 pair and Google OAuth authorization URL", () => {
    process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
    expect(isGoogleAuthConfigured()).toBe(true);

    const { codeVerifier, codeChallenge, state } = createPkcePair();
    const expectedChallenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");

    expect(codeChallenge).toBe(expectedChallenge);
    expect(state.length).toBeGreaterThan(16);

    const authUrl = new URL(
      buildGoogleAuthUrl({
        origin: "https://skytoon-tower.vercel.app",
        state,
        codeChallenge,
      }),
    );
    expect(authUrl.origin).toBe("https://accounts.google.com");
    expect(authUrl.searchParams.get("client_id")).toBe(process.env.GOOGLE_CLIENT_ID);
    expect(authUrl.searchParams.get("redirect_uri")).toBe(
      "https://skytoon-tower.vercel.app/api/auth/google/callback",
    );
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authUrl.searchParams.get("code_challenge")).toBe(codeChallenge);
    expect(authUrl.searchParams.get("state")).toBe(state);
  });
});

describe("Cross-platform cloud saves (user-isolated storage)", () => {
  const prevEnv = { ...process.env };
  let tempDir = "";

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "skytoon-cloud-test-"));
    process.env.SKYTOON_CLOUD_DIR = tempDir;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  afterEach(async () => {
    process.env = { ...prevEnv };
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("saves, lists, loads, isolates per user, and deletes valid tower snapshots", async () => {
    expect(getCloudStorageBackend()).toBe("local_fs");
    expect(isValidSlotId("slot-1")).toBe(true);
    expect(isValidSlotId("../evil")).toBe(false);

    const demo = createDemoTowerState();
    const rawJson = serializeTowerToJson({
      version: 4,
      name: "My Cross-Platform Tower",
      savedAt: Date.now(),
      funds: demo.funds,
      day: demo.day,
      timeMinutes: demo.timeMinutes,
      stars: demo.stars,
      sandboxMode: demo.sandboxMode,
      rooms: demo.rooms,
      lifts: demo.lifts,
    });

    const putRes = await putCloudSave("user-alice", "slot-1", rawJson, "Alice Skyline");
    expect(putRes.ok).toBe(true);
    if (putRes.ok) {
      expect(putRes.meta.name).toBe("Alice Skyline");
      expect(putRes.meta.roomCount).toBe(demo.rooms.length);
      expect(putRes.meta.liftCount).toBe(demo.lifts.length);
    }

    // User isolation: Bob cannot see Alice's cloud saves
    expect(await listCloudSaves("user-bob")).toEqual([]);
    expect(await getCloudSave("user-bob", "slot-1")).toBeNull();

    // Alice can list and load her cloud save
    const aliceList = await listCloudSaves("user-alice");
    expect(aliceList).toHaveLength(1);
    expect(aliceList[0]?.slotId).toBe("slot-1");

    const loaded = await getCloudSave("user-alice", "slot-1");
    expect(loaded).not.toBeNull();
    expect(loaded?.data.rooms.length).toBe(demo.rooms.length);
    expect(loaded?.data.lifts.length).toBe(demo.lifts.length);

    // A stale tab cannot create over, or replace, a revision it didn't load.
    const revision = loaded!.meta.savedAt;
    const updated = await putCloudSave("user-alice", "slot-1", rawJson, "Newer", revision);
    expect(updated.ok && updated.meta.savedAt > revision).toBe(true);
    for (const stale of [null, revision]) {
      expect(await putCloudSave("user-alice", "slot-1", rawJson, "Old", stale))
        .toMatchObject({ ok: false, conflict: true });
    }
    expect((await getCloudSave("user-alice", "slot-1"))?.meta.name).toBe("Newer");

    // Reject invalid slot ID and corrupted payloads
    const badSlot = await putCloudSave("user-alice", "bad/slot", rawJson);
    expect(badSlot.ok).toBe(false);

    const badJson = await putCloudSave("user-alice", "slot-2", "{not-valid-tower");
    expect(badJson.ok).toBe(false);

    // Delete works
    expect(await deleteCloudSave("user-alice", "slot-1")).toBe(true);
    expect(await listCloudSaves("user-alice")).toEqual([]);
  });
});

describe("Stripe tip tier configuration", () => {
  const prevSecret = process.env.STRIPE_SECRET_KEY;
  const prevEspresso = process.env.STRIPE_PRICE_ESPRESSO;

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevSecret;
    if (prevEspresso === undefined) delete process.env.STRIPE_PRICE_ESPRESSO;
    else process.env.STRIPE_PRICE_ESPRESSO = prevEspresso;
  });

  it("validates tip tiers and optional price IDs", () => {
    expect(isTipTierId("espresso")).toBe(true);
    expect(isTipTierId("nope")).toBe(false);
    expect(TIP_TIERS.lattes.unitAmount).toBe(900);

    delete process.env.STRIPE_SECRET_KEY;
    expect(isStripeConfigured()).toBe(false);
    process.env.STRIPE_SECRET_KEY = "rk_test_example";
    expect(isStripeConfigured()).toBe(true);

    delete process.env.STRIPE_PRICE_ESPRESSO;
    expect(getTipPriceId("espresso")).toBeNull();
    process.env.STRIPE_PRICE_ESPRESSO = "price_123";
    expect(getTipPriceId("espresso")).toBe("price_123");
  });
});
