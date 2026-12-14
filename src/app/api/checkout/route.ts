import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { getSiteUrl } from "@/lib/siteConfig";
import {
  getStripe,
  getTipPriceId,
  isStripeConfigured,
  isTipTierId,
  TIP_TIERS,
  type TipTierId,
} from "@/lib/stripe";

export const runtime = "nodejs";

function originFromRequest(req: Request): string {
  const url = new URL(req.url);
  const forwardedHost = req.headers.get("x-forwarded-host");
  const forwardedProto = req.headers.get("x-forwarded-proto") ?? "https";
  if (forwardedHost) return `${forwardedProto}://${forwardedHost}`.replace(/\/$/, "");
  return url.origin;
}

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "stripe_unconfigured", message: "Stripe is not configured yet." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const tierId =
    body && typeof body === "object" && "tierId" in body
      ? (body as { tierId?: unknown }).tierId
      : undefined;

  if (!isTipTierId(tierId)) {
    return NextResponse.json(
      { error: "invalid_tier", message: "tierId must be espresso, lattes, or architect." },
      { status: 400 },
    );
  }

  const tier = TIP_TIERS[tierId as TipTierId];
  const cookieStore = await cookies();
  const user = verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  const origin = originFromRequest(req);
  const siteUrl = getSiteUrl();
  const successUrl = `${origin}/?coffee=thanks&session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${origin}/?coffee=cancel`;

  const priceId = getTipPriceId(tier.id);
  // General - Electronically Supplied Services (covers tip / digital support).
  const tipTaxCode = "txcd_10000000";
  const lineItems = priceId
    ? [{ price: priceId, quantity: 1 }]
    : [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: tier.unitAmount,
            product_data: {
              name: tier.name,
              tax_code: tipTaxCode,
              metadata: { tip_tier: tier.id },
            },
          },
        },
      ];

  const stripe = getStripe();

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: lineItems,
      success_url: successUrl,
      cancel_url: cancelUrl,
      customer_email: user?.email || undefined,
      client_reference_id: user?.sub || undefined,
      metadata: {
        tip_tier: tier.id,
        tip_cups: String(tier.cups),
        tip_unit_amount: String(tier.unitAmount),
        user_sub: user?.sub ?? "",
        user_email: user?.email ?? "",
        site: siteUrl,
      },
      // Tips are creator support, not Managed Payments MoR catalog sales.
      // Account default enables Managed Payments → requires tax codes; opt out per tip session.
      managed_payments: { enabled: false },
      // Omit payment_method_types → dynamic payment methods
    } as Parameters<typeof stripe.checkout.sessions.create>[0]);

    if (!session.url) {
      return NextResponse.json(
        { error: "missing_checkout_url", message: "Checkout session has no URL." },
        { status: 502 },
      );
    }

    return NextResponse.json(
      { url: session.url, sessionId: session.id },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Checkout failed";
    console.error("[checkout]", message);
    return NextResponse.json({ error: "checkout_failed", message }, { status: 502 });
  }
}

export async function GET() {
  return NextResponse.json({
    configured: isStripeConfigured(),
    tiers: Object.values(TIP_TIERS).map((t) => ({
      id: t.id,
      unitAmount: t.unitAmount,
      cups: t.cups,
      hasPriceId: Boolean(getTipPriceId(t.id)),
    })),
  });
}
