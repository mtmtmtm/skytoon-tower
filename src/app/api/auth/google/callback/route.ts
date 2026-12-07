import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  getCookieSecurityFlags,
  getGoogleRedirectUri,
  isGoogleAuthConfigured,
  OAUTH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SEC,
  unsealToken,
  type OAuthStatePayload,
} from "@/lib/auth";

interface GoogleTokenResponse {
  access_token?: string;
  id_token?: string;
  error?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  name?: string;
  picture?: string;
}

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const cookieStore = await cookies();

  const fail = (code: string) => {
    cookieStore.delete(OAUTH_COOKIE_NAME);
    return NextResponse.redirect(new URL(`/?auth=${encodeURIComponent(code)}`, origin));
  };

  if (!isGoogleAuthConfigured()) return fail("unconfigured");

  const errorParam = request.nextUrl.searchParams.get("error");
  if (errorParam) return fail("cancelled");

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const oauthCookie = cookieStore.get(OAUTH_COOKIE_NAME)?.value;
  const oauth = unsealToken<OAuthStatePayload>(oauthCookie);

  if (!code || !state || !oauth) return fail("invalid_state");

  const stateBuf = Buffer.from(state, "utf8");
  const expectedBuf = Buffer.from(oauth.state, "utf8");
  if (stateBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(stateBuf, expectedBuf)) {
    return fail("invalid_state");
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: getGoogleRedirectUri(origin),
        grant_type: "authorization_code",
        code_verifier: oauth.codeVerifier,
      }),
      cache: "no-store",
    });

    if (!tokenRes.ok) return fail("token_exchange_failed");
    const tokenData = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokenData.access_token) return fail("token_exchange_failed");

    const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: "no-store",
    });
    if (!userRes.ok) return fail("userinfo_failed");

    const profile = (await userRes.json()) as GoogleUserInfo;
    if (!profile.sub) return fail("userinfo_failed");

    const sessionToken = createSessionToken({
      sub: profile.sub,
      email: profile.email ?? "",
      name: profile.name ?? profile.email?.split("@")[0] ?? "Tower Builder",
      ...(profile.picture ? { picture: profile.picture } : {}),
    });

    cookieStore.delete(OAUTH_COOKIE_NAME);
    cookieStore.set(SESSION_COOKIE_NAME, sessionToken, {
      ...getCookieSecurityFlags(),
      maxAge: SESSION_TTL_SEC,
    });

    const dest = new URL(oauth.returnTo || "/", origin);
    dest.searchParams.set("auth", "success");
    return NextResponse.redirect(dest);
  } catch {
    return fail("oauth_error");
  }
}
