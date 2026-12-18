import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import {
  deleteCloudSave,
  getCloudSave,
  isValidSlotId,
  putCloudSave,
} from "@/lib/cloudSaves";

async function requireUser() {
  const cookieStore = await cookies();
  return verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slotId: string }> },
) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { slotId } = await context.params;
  if (!isValidSlotId(slotId)) {
    return NextResponse.json({ error: "Invalid slot ID" }, { status: 400 });
  }

  try {
    const record = await getCloudSave(user.sub, slotId);
    if (!record) {
      return NextResponse.json({ error: "Cloud save slot not found" }, { status: 404 });
    }
    return NextResponse.json(record, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Failed to load cloud save" }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ slotId: string }> },
) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { slotId } = await context.params;
  if (!isValidSlotId(slotId)) {
    return NextResponse.json({ error: "Invalid slot ID" }, { status: 400 });
  }

  try {
    const body = (await request.json()) as {
      name?: string; json?: string; expectedSavedAt?: number | null; account?: string;
    };
    if (!body || typeof body.json !== "string") {
      return NextResponse.json({ error: "Missing save payload" }, { status: 400 });
    }
    if (body.account !== undefined && body.account !== user.sub) {
      return NextResponse.json({ error: "Account changed. Reload before saving." }, { status: 409 });
    }
    if (body.expectedSavedAt != null && !Number.isSafeInteger(body.expectedSavedAt)) {
      return NextResponse.json({ error: "Invalid save revision" }, { status: 400 });
    }
    const result = await putCloudSave(user.sub, slotId, body.json, body.name, body.expectedSavedAt);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.conflict ? 409 : 400 });
    }
    return NextResponse.json({ ok: true, meta: result.meta });
  } catch {
    return NextResponse.json({ error: "Failed to save tower to cloud" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ slotId: string }> },
) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { slotId } = await context.params;
  if (!isValidSlotId(slotId)) {
    return NextResponse.json({ error: "Invalid slot ID" }, { status: 400 });
  }

  try {
    const deleted = await deleteCloudSave(user.sub, slotId);
    return NextResponse.json({ ok: true, deleted });
  } catch {
    return NextResponse.json({ error: "Failed to delete cloud save" }, { status: 500 });
  }
}
