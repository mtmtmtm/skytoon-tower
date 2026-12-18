import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import {
  deletePlayerLeaderboardEntries,
  isValidBoardId,
  listLeaderboardEntries,
  submitLeaderboardEntry,
  type LeaderboardSubmitMetrics,
} from "@/lib/challengeLeaderboard";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const board = url.searchParams.get("board") || "overall";
  if (!isValidBoardId(board)) {
    return NextResponse.json(
      { error: "invalid_board" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const cookieStore = await cookies();
  const user = verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  const result = await listLeaderboardEntries(board, user?.sub);

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: Request) {
  const cookieStore = await cookies();
  const user = verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!user) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_json" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "invalid_payload" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const payload = body as {
    boardId?: unknown;
    displayName?: unknown;
    optIn?: unknown;
    sandboxMode?: unknown;
    visitSession?: unknown;
    towerJson?: unknown;
    metrics?: Partial<LeaderboardSubmitMetrics>;
  };

  // Never fall back to user.email — use user.name or sanitized default only.
  const preferredName =
    typeof payload.displayName === "string" && payload.displayName.trim()
      ? payload.displayName
      : user.name || "Tower Builder";

  const result = await submitLeaderboardEntry({
    playerSub: user.sub,
    displayName: preferredName,
    boardId: typeof payload.boardId === "string" ? payload.boardId : "overall",
    optIn: payload.optIn === true,
    sandboxMode: payload.sandboxMode === true,
    visitSession: payload.visitSession === true,
    towerJson: typeof payload.towerJson === "string" ? payload.towerJson : "",
    metrics: payload.metrics && typeof payload.metrics === "object" ? payload.metrics : {},
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      entry: result.entry,
      rank: result.rank,
      entries: result.entries,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(req: Request) {
  const cookieStore = await cookies();
  const user = verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!user) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const url = new URL(req.url);
  const board = url.searchParams.get("board") || "all";
  if (board !== "all" && !isValidBoardId(board)) {
    return NextResponse.json(
      { error: "invalid_board" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const removed = await deletePlayerLeaderboardEntries(user.sub, board);
  return NextResponse.json(
    { ok: true, removed },
    { headers: { "Cache-Control": "no-store" } },
  );
}
