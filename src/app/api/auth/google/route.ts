import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleAuthUrl,
  createPkcePair,
  getCookieSecurityFlags,
  isGoogleAuthConfigured,
  OAUTH_COOKIE_NAME,
  OAUTH_TTL_SEC,
  sealToken,
  type OAuthStatePayload,
} from "@/lib/auth";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;

  if (!isGoogleAuthConfigured()) {
    return NextResponse.redirect(new URL("/?auth=unconfigured", origin));
  }

  const returnToRaw = request.nextUrl.searchParams.get("returnTo") || "/";
  // Prevent open redirects: only allow same-origin relative paths
  const returnTo =
    returnToRaw.startsWith("/") && !returnToRaw.startsWith("//") ? returnToRaw : "/";

  const { codeVerifier, codeChallenge, state } = createPkcePair();
  const oauthPayload: OAuthStatePayload = {
    state,
    codeVerifier,
    returnTo,
    exp: Math.floor(Date.now() / 1000) + OAUTH_TTL_SEC,
  };

  const cookieStore = await cookies();
  cookieStore.set(OAUTH_COOKIE_NAME, sealToken(oauthPayload), {
    ...getCookieSecurityFlags(),
    maxAge: OAUTH_TTL_SEC,
  });

  const authUrl = buildGoogleAuthUrl({ origin, state, codeChallenge });
  return NextResponse.redirect(authUrl);
}
