import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import {
  getGalleryStorageBackend,
  listPublicTowers,
  publishPublicTower,
} from "@/lib/publicGallery";

export const runtime = "nodejs";

export async function GET() {
  const towers = await listPublicTowers();
  return NextResponse.json(
    {
      towers,
      storageBackend: getGalleryStorageBackend(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const cookieStore = await cookies();
  const user = verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const json =
    body && typeof body === "object" && "json" in body
      ? (body as { json?: unknown }).json
      : undefined;
  const title =
    body && typeof body === "object" && "title" in body
      ? (body as { title?: unknown }).title
      : undefined;
  const replaceId =
    body && typeof body === "object" && "replaceId" in body
      ? (body as { replaceId?: unknown }).replaceId
      : undefined;

  if (typeof json !== "string" || !json.trim()) {
    return NextResponse.json({ error: "missing_json" }, { status: 400 });
  }

  const result = await publishPublicTower({
    authorSub: user.sub,
    authorName: user.name || user.email || "Tower Builder",
    authorPicture: user.picture,
    title: typeof title === "string" ? title : undefined,
    rawJson: json,
    replaceId: typeof replaceId === "string" ? replaceId : undefined,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json(
    { tower: result.record },
    { headers: { "Cache-Control": "no-store" } },
  );
}
