import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  isGoogleAuthConfigured,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth";
import { getCloudStorageBackend } from "@/lib/cloudSaves";

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const user = verifySessionToken(token);

  return NextResponse.json(
    {
      user,
      authConfigured: isGoogleAuthConfigured(),
      storageBackend: getCloudStorageBackend(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
