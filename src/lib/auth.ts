import crypto from "node:crypto";

export interface AuthUser {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

export interface SessionPayload extends AuthUser {
  iat: number;
  exp: number;
}

export interface OAuthStatePayload {
  state: string;
  codeVerifier: string;
  returnTo: string;
  exp: number;
}

export const SESSION_COOKIE_NAME = "skytoon_session";
export const OAUTH_COOKIE_NAME = "skytoon_oauth";
export const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
export const OAUTH_TTL_SEC = 60 * 10; // 10 minutes

const DEV_FALLBACK_SECRET = "skytoon-tower-dev-only-session-secret-change-in-prod";

function getSigningSecret(): string {
  const envSecret =
    process.env.AUTH_SECRET?.trim() ||
    process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (process.env.NODE_ENV === "production") {
    // Still produce a deterministic per-process fallback rather than crashing prerender
    return crypto
      .createHash("sha256")
      .update(process.env.VERCEL_PROJECT_ID || DEV_FALLBACK_SECRET)
      .digest("hex");
  }
  return DEV_FALLBACK_SECRET;
}

export function isGoogleAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );
}

function base64UrlEncode(buf: Buffer | string): string {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  return Buffer.from(padded, "base64");
}

function signData(encoded: string): string {
  return base64UrlEncode(
    crypto.createHmac("sha256", getSigningSecret()).update(encoded).digest(),
  );
}

export function sealToken<T extends { exp: number }>(payload: T): string {
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = signData(encoded);
  return `${encoded}.${sig}`;
}

export function unsealToken<T extends { exp: number }>(token: string | undefined | null): T | null {
  if (!token || typeof token !== "string") return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;
  const encoded = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  const expectedSig = signData(encoded);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encoded).toString("utf8")) as T;
    if (!parsed || typeof parsed !== "object") return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(parsed.exp) || parsed.exp <= nowSec) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createSessionToken(user: AuthUser): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: user.sub,
    email: user.email,
    name: user.name,
    ...(user.picture ? { picture: user.picture } : {}),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SEC,
  };
  return sealToken(payload);
}

export function verifySessionToken(token: string | undefined | null): AuthUser | null {
  const parsed = unsealToken<SessionPayload>(token);
  if (!parsed || typeof parsed.sub !== "string" || !parsed.sub) return null;
  return {
    sub: parsed.sub,
    email: typeof parsed.email === "string" ? parsed.email : "",
    name: typeof parsed.name === "string" ? parsed.name : "Tower Builder",
    ...(typeof parsed.picture === "string" && parsed.picture ? { picture: parsed.picture } : {}),
  };
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string; state: string } {
  const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
  const codeChallenge = base64UrlEncode(
    crypto.createHash("sha256").update(codeVerifier).digest(),
  );
  const state = base64UrlEncode(crypto.randomBytes(24));
  return { codeVerifier, codeChallenge, state };
}

export function getGoogleRedirectUri(origin: string): string {
  const configured = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (configured) return configured;
  return `${origin.replace(/\/$/, "")}/api/auth/google/callback`;
}

export function buildGoogleAuthUrl(params: {
  origin: string;
  state: string;
  codeChallenge: string;
}): string {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", getGoogleRedirectUri(params.origin));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export function getCookieSecurityFlags() {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isProd,
    path: "/",
  };
}
