import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { isTrackableTipUser, markUserTipped } from "@/lib/tipSupporters";

export const runtime = "nodejs";

/**
 * Fulfill tip payments from webhooks only (not the success page).
 * Handles both immediate and async payment methods.
 */
async function fulfillCheckoutSession(session: Stripe.Checkout.Session) {
  if (session.payment_status === "unpaid") {
    return { fulfilled: false, reason: "unpaid" as const };
  }

  const stripe = getStripe();
  // Re-fetch so late/duplicate events don't apply stale payloads
  const fresh = await stripe.checkout.sessions.retrieve(session.id);
  if (fresh.payment_status === "unpaid") {
    return { fulfilled: false, reason: "unpaid" as const };
  }

  const tipTier = fresh.metadata?.tip_tier ?? "unknown";
  const userSub = fresh.metadata?.user_sub || fresh.client_reference_id || "anon";
  const amountTotal = fresh.amount_total ?? 0;

  if (isTrackableTipUser(userSub)) {
    await markUserTipped(userSub, {
      sessionId: fresh.id,
      tier: tipTier,
      amountTotal,
    });
  }

  console.info("[stripe-webhook] tip fulfilled", {
    sessionId: fresh.id,
    tipTier,
    userSub,
    amountTotal,
    paymentStatus: fresh.payment_status,
  });

  return { fulfilled: true as const, tipTier, userSub, amountTotal };
}

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: "stripe_unconfigured" }, { status: 503 });
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    console.error("[stripe-webhook] STRIPE_WEBHOOK_SECRET missing");
    return NextResponse.json({ error: "webhook_unconfigured" }, { status: 503 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "missing_signature" }, { status: 400 });
  }

  const rawBody = await req.text();
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid signature";
    console.error("[stripe-webhook] signature failed", message);
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        await fulfillCheckoutSession(session);
        break;
      }
      case "checkout.session.async_payment_failed": {
        const session = event.data.object as Stripe.Checkout.Session;
        console.warn("[stripe-webhook] async payment failed", {
          sessionId: session.id,
          tipTier: session.metadata?.tip_tier,
        });
        break;
      }
      default:
        break;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "handler_error";
    console.error("[stripe-webhook] handler error", message);
    // Non-2xx so Stripe retries
    return NextResponse.json({ error: "handler_error", message }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
