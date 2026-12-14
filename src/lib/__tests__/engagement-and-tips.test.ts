import { afterEach, describe, expect, it } from "vitest";
import { decideEngagementPrompt, ENGAGEMENT_PLAY_MS } from "@/lib/engagementPrompt";
import {
  hasUserTipped,
  isTrackableTipUser,
  markUserTipped,
} from "@/lib/tipSupporters";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

describe("decideEngagementPrompt", () => {
  it("waits until playtime threshold", () => {
    expect(
      decideEngagementPrompt({
        playMs: ENGAGEMENT_PLAY_MS - 1,
        dismissed: false,
        signedIn: false,
        hasTipped: false,
      }).show,
    ).toBe(false);
  });

  it("asks for login and tip when anonymous and not tipped", () => {
    expect(
      decideEngagementPrompt({
        playMs: ENGAGEMENT_PLAY_MS,
        dismissed: false,
        signedIn: false,
        hasTipped: false,
      }),
    ).toEqual({ show: true, showLogin: true, showTip: true });
  });

  it("skips tip CTA when already tipped", () => {
    expect(
      decideEngagementPrompt({
        playMs: ENGAGEMENT_PLAY_MS,
        dismissed: false,
        signedIn: false,
        hasTipped: true,
      }),
    ).toEqual({ show: true, showLogin: true, showTip: false });
  });

  it("skips login when signed in, still tips if needed", () => {
    expect(
      decideEngagementPrompt({
        playMs: ENGAGEMENT_PLAY_MS,
        dismissed: false,
        signedIn: true,
        hasTipped: false,
      }),
    ).toEqual({ show: true, showLogin: false, showTip: true });
  });

  it("hides entirely when signed in and tipped, or dismissed", () => {
    expect(
      decideEngagementPrompt({
        playMs: ENGAGEMENT_PLAY_MS,
        dismissed: false,
        signedIn: true,
        hasTipped: true,
      }).show,
    ).toBe(false);
    expect(
      decideEngagementPrompt({
        playMs: ENGAGEMENT_PLAY_MS,
        dismissed: true,
        signedIn: false,
        hasTipped: false,
      }).show,
    ).toBe(false);
  });
});

describe("tipSupporters local backend", () => {
  const prevDir = process.env.SKYTOON_TIP_DIR;
  const prevKvUrl = process.env.KV_REST_API_URL;
  const prevKvToken = process.env.KV_REST_API_TOKEN;
  const prevUpUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevUpToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  let tipDir = "";

  afterEach(async () => {
    if (prevDir === undefined) delete process.env.SKYTOON_TIP_DIR;
    else process.env.SKYTOON_TIP_DIR = prevDir;
    if (prevKvUrl === undefined) delete process.env.KV_REST_API_URL;
    else process.env.KV_REST_API_URL = prevKvUrl;
    if (prevKvToken === undefined) delete process.env.KV_REST_API_TOKEN;
    else process.env.KV_REST_API_TOKEN = prevKvToken;
    if (prevUpUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = prevUpUrl;
    if (prevUpToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = prevUpToken;
    if (tipDir) {
      await fs.rm(tipDir, { recursive: true, force: true });
      tipDir = "";
    }
  });

  it("tracks tippers and ignores anon", async () => {
    tipDir = await fs.mkdtemp(path.join(os.tmpdir(), "skytoon-tips-"));
    process.env.SKYTOON_TIP_DIR = tipDir;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    expect(isTrackableTipUser("anon")).toBe(false);
    expect(await markUserTipped("anon")).toBe(false);
    expect(await hasUserTipped("user-alice")).toBe(false);
    expect(await markUserTipped("user-alice", { sessionId: "cs_test_1", tier: "espresso" })).toBe(
      true,
    );
    expect(await hasUserTipped("user-alice")).toBe(true);
    expect(await hasUserTipped("user-bob")).toBe(false);
  });
});
