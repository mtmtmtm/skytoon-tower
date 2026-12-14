import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { isTrackableTipUser, markUserTipped } from "@/lib/tipSupporters";

export const runtime = "nodejs";

/**
 * Client calls this after returning from Checkout (?coffee=thanks&session_id=…).
 * Verifies the session is paid, then records tip status for the signed-in Google account.
 * Works even when Live webhooks are not configured yet.
 */
export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: "stripe_unconfigured" }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const sessionId =
    body && typeof body === "object" && "sessionId" in body
      ? (body as { sessionId?: unknown }).sessionId
      : undefined;

  if (typeof sessionId !== "string" || !sessionId.startsWith("cs_")) {
    return NextResponse.json({ error: "invalid_session" }, { status: 400 });
  }

  const cookieStore = await cookies();
  const user = verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status === "unpaid") {
      return NextResponse.json({ ok: false, tipped: false, reason: "unpaid" });
    }

    const metaSub = session.metadata?.user_sub || session.client_reference_id || "";
    const userSub = user?.sub || (isTrackableTipUser(metaSub) ? metaSub : "");

    if (userSub) {
      await markUserTipped(userSub, {
        sessionId: session.id,
        tier: session.metadata?.tip_tier,
        amountTotal: session.amount_total ?? undefined,
      });
    }

    return NextResponse.json({
      ok: true,
      tipped: true,
      linkedToAccount: Boolean(userSub),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "ack_failed";
    console.error("[tips/ack]", message);
    return NextResponse.json({ error: "ack_failed", message }, { status: 502 });
  }
}
