import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  isGoogleAuthConfigured,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth";
import { getCloudStorageBackend } from "@/lib/cloudSaves";
import { hasUserTipped } from "@/lib/tipSupporters";

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const user = verifySessionToken(token);
  const hasTipped = user?.sub ? await hasUserTipped(user.sub) : false;

  return NextResponse.json(
    {
      user,
      authConfigured: isGoogleAuthConfigured(),
      storageBackend: getCloudStorageBackend(),
      hasTipped,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
