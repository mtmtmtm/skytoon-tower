import Stripe from "stripe";

export type TipTierId = "espresso" | "lattes" | "architect";

export const TIP_TIERS: Record<
  TipTierId,
  { id: TipTierId; name: string; unitAmount: number; cups: number }
> = {
  espresso: {
    id: "espresso",
    name: "SkyToon Tower Tip — Espresso",
    unitAmount: 300,
    cups: 1,
  },
  lattes: {
    id: "lattes",
    name: "SkyToon Tower Tip — Lattes",
    unitAmount: 900,
    cups: 3,
  },
  architect: {
    id: "architect",
    name: "SkyToon Tower Tip — Architect",
    unitAmount: 1500,
    cups: 5,
  },
};

export function isTipTierId(value: unknown): value is TipTierId {
  return value === "espresso" || value === "lattes" || value === "architect";
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    throw new Error("STRIPE_SECRET_KEY is not configured");
  }
  return new Stripe(key, {
    typescript: true,
    appInfo: {
      name: "SkyToon Tower",
      url: "https://skytoon-tower.vercel.app",
    },
  });
}

/** Prefer Dashboard price IDs when set; otherwise Checkout uses inline price_data. */
export function getTipPriceId(tierId: TipTierId): string | null {
  const map: Record<TipTierId, string | undefined> = {
    espresso: process.env.STRIPE_PRICE_ESPRESSO?.trim(),
    lattes: process.env.STRIPE_PRICE_LATTES?.trim(),
    architect: process.env.STRIPE_PRICE_ARCHITECT?.trim(),
  };
  const priceId = map[tierId];
  return priceId || null;
}
