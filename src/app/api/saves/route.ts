import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { getCloudStorageBackend, listCloudSaves } from "@/lib/cloudSaves";

export async function GET() {
  const cookieStore = await cookies();
  const user = verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!user) {
    return NextResponse.json({ error: "Sign in with Google to access cloud saves." }, { status: 401 });
  }

  try {
    const slots = await listCloudSaves(user.sub);
    return NextResponse.json(
      { slots, storageBackend: getCloudStorageBackend() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Failed to list cloud saves." }, { status: 500 });
  }
}
