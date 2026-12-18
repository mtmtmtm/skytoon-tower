import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoTowerState } from "@/game/presets";
import { serializeTowerToJson } from "@/game/storage";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  deletePlayerLeaderboardEntries,
  isValidBoardId,
  listLeaderboardEntries,
  sanitizeLeaderboardName,
  submitLeaderboardEntry,
} from "@/lib/challengeLeaderboard";

let mockSessionCookie: string | undefined;
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && mockSessionCookie
        ? { name, value: mockSessionCookie }
        : undefined,
  })),
}));

import { DELETE, GET, POST } from "@/app/api/challenges/leaderboard/route";

function makeTowerJson(overrides: Partial<{ sandboxMode: boolean; stars: number; day: number }> = {}) {
  const demo = createDemoTowerState();
  return serializeTowerToJson({
    version: 4,
    funds: demo.funds,
    day: overrides.day ?? 4,
    timeMinutes: demo.timeMinutes,
    stars: overrides.stars ?? demo.stars,
    sandboxMode: overrides.sandboxMode ?? false,
    rooms: demo.rooms,
    lifts: demo.lifts,
    contracts: demo.contracts,
    plotBounds: demo.plotBounds,
  });
}

describe("challenge leaderboard backend & API route", () => {
  let prevDir: string | undefined;
  let tmpDir: string;

  it("keeps regular saves off scenario and weekly boards", async () => {
    for (const boardId of ["scenario:first_property", "weekly:2026-W51"]) {
      const result = await submitLeaderboardEntry({
        boardId, playerSub: "ordinary", displayName: "Ordinary", optIn: true,
        sandboxMode: false, visitSession: false, towerJson: makeTowerJson(),
        metrics: {}, now: new Date("2026-12-18T00:00:00Z"),
      });
      expect(result.ok).toBe(false);
    }
  });

  beforeEach(async () => {
    prevDir = process.env.SKYTOON_LEADERBOARD_DIR;
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "skytoon-lb-"));
    process.env.SKYTOON_LEADERBOARD_DIR = tmpDir;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    mockSessionCookie = undefined;
  });

  afterEach(async () => {
    if (prevDir === undefined) delete process.env.SKYTOON_LEADERBOARD_DIR;
    else process.env.SKYTOON_LEADERBOARD_DIR = prevDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("sanitizes public names and never leaks email addresses", () => {
    expect(sanitizeLeaderboardName("secret.user@gmail.com")).toBe("secretuser");
    expect(sanitizeLeaderboardName("  <script>alert(1)</script>  ")).toBe("script alert1 script");
    expect(sanitizeLeaderboardName("天空建築師 88")).toBe("天空建築師 88");
    expect(sanitizeLeaderboardName("   ")).toBe("Tower Builder");
    expect(isValidBoardId("overall")).toBe(true);
    expect(isValidBoardId("scenario:first_property")).toBe(true);
    expect(isValidBoardId("weekly:2026-W51")).toBe(true);
    expect(isValidBoardId("scenario:../../etc/passwd")).toBe(false);
    expect(isValidBoardId("weekly:2026-W99")).toBe(false);
  });

  it("rejects non-opt-in, sandbox, visit, and forged submissions", async () => {
    const normalJson = makeTowerJson();
    const sandboxJson = makeTowerJson({ sandboxMode: true });

    const notOptedIn = await submitLeaderboardEntry({
      playerSub: "sub-1",
      displayName: "Alice",
      boardId: "overall",
      optIn: false,
      sandboxMode: false,
      visitSession: false,
      towerJson: normalJson,
      metrics: { efficiency: 85, population: 40 },
    });
    expect(notOptedIn.ok).toBe(false);

    const sandboxFlag = await submitLeaderboardEntry({
      playerSub: "sub-1",
      displayName: "Alice",
      boardId: "overall",
      optIn: true,
      sandboxMode: true,
      visitSession: false,
      towerJson: normalJson,
      metrics: { efficiency: 85, population: 40 },
    });
    expect(sandboxFlag.ok).toBe(false);

    // Even if client lies sandboxMode=false, server inspects parsed towerJson.sandboxMode!
    const forgedSandbox = await submitLeaderboardEntry({
      playerSub: "sub-1",
      displayName: "Alice",
      boardId: "overall",
      optIn: true,
      sandboxMode: false,
      visitSession: false,
      towerJson: sandboxJson,
      metrics: { efficiency: 100, population: 1000 },
    });
    expect(forgedSandbox.ok).toBe(false);

    const visit = await submitLeaderboardEntry({
      playerSub: "sub-1",
      displayName: "Alice",
      boardId: "overall",
      optIn: true,
      sandboxMode: false,
      visitSession: true,
      towerJson: normalJson,
      metrics: { efficiency: 85, population: 40 },
    });
    expect(visit.ok).toBe(false);
  });

  it("ranks validated submissions, keeps personal best, hides emails/subs, and supports opt-out delete", async () => {
    const json = makeTowerJson({ stars: 4 });

    const resA = await submitLeaderboardEntry({
      playerSub: "google-sub-alice-999",
      displayName: "alice.private@example.com",
      boardId: "overall",
      optIn: true,
      sandboxMode: false,
      visitSession: false,
      towerJson: json,
      metrics: { efficiency: 82, population: 60, netCashflow: 4500, scenariosCompleted: 2 },
    });
    expect(resA.ok).toBe(true);

    const resB = await submitLeaderboardEntry({
      playerSub: "google-sub-bob-777",
      displayName: "SkyBob",
      boardId: "overall",
      optIn: true,
      sandboxMode: false,
      visitSession: false,
      towerJson: json,
      metrics: { efficiency: 95, population: 120, netCashflow: 12000, scenariosCompleted: 6 },
    });
    expect(resB.ok).toBe(true);

    const list = await listLeaderboardEntries("overall", "google-sub-alice-999");
    expect(list.entries).toHaveLength(2);
    expect(list.entries[0].displayName).toBe("SkyBob");
    expect(list.entries[1].isSelf).toBe(true);

    // Zero leakage of email or Google sub anywhere in serialized public payload!
    const serialized = JSON.stringify(list);
    expect(serialized).not.toContain("@example.com");
    expect(serialized).not.toContain("google-sub-alice-999");
    expect(serialized).not.toContain("google-sub-bob-777");

    // Opt-out deletes player entries
    const removed = await deletePlayerLeaderboardEntries("google-sub-alice-999", "all");
    expect(removed).toBe(1);
    const afterDelete = await listLeaderboardEntries("overall");
    expect(afterDelete.entries).toHaveLength(1);
    expect(afterDelete.entries[0].displayName).toBe("SkyBob");
  });

  it("enforces signed session authentication on POST/DELETE and allows public GET", async () => {
    const towerJson = makeTowerJson();

    // Unauthenticated POST -> 401
    const unauthRes = await POST(
      new Request("http://localhost/api/challenges/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardId: "overall", optIn: true, towerJson }),
      }),
    );
    expect(unauthRes.status).toBe(401);

    // Signed session POST -> 200 and never leaks email even if user.name is empty
    mockSessionCookie = createSessionToken({
      sub: "oauth-sub-42",
      email: "hidden@private.org",
      name: "TowerAce",
    });

    const okRes = await POST(
      new Request("http://localhost/api/challenges/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          boardId: "overall",
          optIn: true,
          sandboxMode: false,
          visitSession: false,
          towerJson,
          metrics: { efficiency: 88, population: 80, netCashflow: 5000, scenariosCompleted: 3 },
        }),
      }),
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as { rank: number; entry: { displayName: string; score: number } };
    expect(body.rank).toBe(1);
    expect(body.entry.displayName).toBe("TowerAce");
    expect(JSON.stringify(body)).not.toContain("hidden@private.org");

    // Public GET works even without cookie
    mockSessionCookie = undefined;
    const getRes = await GET(new Request("http://localhost/api/challenges/leaderboard?board=overall"));
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as { entries: Array<{ displayName: string }> };
    expect(getBody.entries).toHaveLength(1);
    expect(getBody.entries[0].displayName).toBe("TowerAce");

    // Signed DELETE removes entries
    mockSessionCookie = createSessionToken({
      sub: "oauth-sub-42",
      email: "hidden@private.org",
      name: "TowerAce",
    });
    const delRes = await DELETE(new Request("http://localhost/api/challenges/leaderboard?board=all"));
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as { removed: number };
    expect(delBody.removed).toBe(1);
  });
});
