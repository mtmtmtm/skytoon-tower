"use client";

import { useEffect, useRef, useState } from "react";
import { Coffee, ExternalLink, Heart, Loader2, Sparkles, X } from "lucide-react";
import { t } from "@/game/i18n";
import { writeLocalHasTipped } from "@/lib/engagementPrompt";
import { readGuestTower, rememberGuestTower } from "@/lib/guestTower";
import { useAuthStore } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";

const COFFEE_TIERS = [
  {
    id: "espresso" as const,
    cups: 1,
    price: "$3",
    emoji: "☕",
    titleKey: "coffeeTier1Title" as const,
    descKey: "coffeeTier1Desc" as const,
    accent: "from-amber-100 to-yellow-100 border-amber-400/50",
  },
  {
    id: "lattes" as const,
    cups: 3,
    price: "$9",
    emoji: "🥐",
    titleKey: "coffeeTier2Title" as const,
    descKey: "coffeeTier2Desc" as const,
    accent: "from-orange-100 to-amber-100 border-orange-400/60 ring-2 ring-amber-400/40",
    popular: true,
  },
  {
    id: "architect" as const,
    cups: 5,
    price: "$15",
    emoji: "🏙️",
    titleKey: "coffeeTier3Title" as const,
    descKey: "coffeeTier3Desc" as const,
    accent: "from-sky-100 to-indigo-100 border-indigo-400/50",
  },
];

export function BuyMeACoffeeModal() {
  const open = useAuthStore((s) => s.showCoffeeModal);
  const setOpen = useAuthStore((s) => s.setShowCoffeeModal);
  const language = useGameStore((s) => s.language);
  const [selectedTier, setSelectedTier] = useState<string>("lattes");
  const [clickedSupport, setClickedSupport] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const coffee = params.get("coffee");
    if (coffee !== "thanks" && coffee !== "cancel") return;
    const backup = readGuestTower();
    if (backup && !params.has("visit")) useGameStore.getState().importTowerJson(backup);
    if (coffee === "thanks") setOpen(true);

    const sessionId = params.get("session_id");
    if (coffee === "thanks" && sessionId) {
      void fetch("/api/tips/ack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      }).then(async response => {
        if (!response.ok || !(await response.json()).tipped) throw new Error();
        writeLocalHasTipped();
        useAuthStore.getState().setHasTipped(true);
        setClickedSupport(true);
      }).catch(() => {
        setError(useGameStore.getState().language === "zh"
          ? "暫時未能確認付款。請先查看收據，切勿重複付款。"
          : "Payment confirmation is unavailable. Check your receipt before trying again.");
      });
    }

    params.delete("coffee");
    params.delete("session_id");
    const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`;
    window.history.replaceState({}, "", next);
  }, [setOpen]);

  if (!open) return null;

  const activeTier = COFFEE_TIERS.find((tier) => tier.id === selectedTier) ?? COFFEE_TIERS[1];

  const handleOpenSupport = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tierId: activeTier.id }),
      });
      const data = (await res.json()) as { url?: string; message?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(
          data.message ||
            (language === "zh"
              ? "暫時無法開啟付款頁，請稍後再試。"
              : "Checkout is unavailable right now. Please try again soon."),
        );
        return;
      }
      if (rememberGuestTower()) window.location.assign(data.url);
    } catch {
      setError(
        language === "zh"
          ? "網路錯誤，請稍後再試。"
          : "Network error. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4"
      onClick={() => setOpen(false)}
    >
      <div
        role="dialog"
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="bmc-modal-title"
        className="toon-panel animate-studio-in bg-white/92 backdrop-blur-2xl border border-white/70 ring-1 ring-amber-900/10 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-[#ffdd00]/90 via-amber-200 to-orange-200 border-b border-slate-900/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/95 border-2 border-slate-900/15 flex items-center justify-center shadow-sm text-amber-600">
              <Coffee className="w-6 h-6" />
            </div>
            <div>
              <h2
                id="bmc-modal-title"
                className="font-black text-lg text-slate-950 leading-tight"
              >
                {t(language, "coffeeModalTitle")}
              </h2>
              <p className="text-[11px] font-bold text-amber-950/80">
                {t(language, "coffeeModalSubtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white/85 hover:bg-white border border-slate-900/10 text-slate-700 hover:text-slate-950 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-slate-800">
          <p className="text-[12.5px] leading-relaxed font-medium text-slate-700">
            {t(language, "coffeeModalBody")}
          </p>

          <div className="grid grid-cols-3 gap-2">
            {COFFEE_TIERS.map((tier) => {
              const isSelected = tier.id === selectedTier;
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => setSelectedTier(tier.id)}
                  className={`rounded-2xl border p-2.5 text-left transition-all cursor-pointer relative bg-gradient-to-b ${tier.accent} ${
                    isSelected
                      ? "scale-[1.03] shadow-md border-slate-900"
                      : "opacity-85 hover:opacity-100"
                  }`}
                >
                  {tier.popular && (
                    <span className="absolute -top-2 right-2 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-black shadow-xs flex items-center gap-0.5">
                      <Sparkles className="w-2.5 h-2.5" />
                      POPULAR
                    </span>
                  )}
                  <div className="text-xl leading-none">{tier.emoji}</div>
                  <div className="mt-1.5 font-black text-slate-950 text-[12px] leading-tight">
                    {t(language, tier.titleKey)}
                  </div>
                  <div className="text-[11px] font-black text-amber-800 tabular-nums mt-0.5">
                    {tier.price}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-600 mt-1 leading-snug">
                    {t(language, tier.descKey)}
                  </div>
                </button>
              );
            })}
          </div>

          {clickedSupport && !error && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-400/40 px-3.5 py-2.5 flex items-center gap-2 text-emerald-900 font-bold">
              <Heart className="w-4 h-4 fill-rose-500 text-rose-500 shrink-0" />
              <span>{t(language, "coffeeThankYou")}</span>
            </div>
          )}

          {error && (
            <div className="rounded-2xl bg-rose-50 border border-rose-300/50 px-3.5 py-2.5 text-rose-900 font-bold">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleOpenSupport()}
            disabled={loading}
            className="toon-btn w-full rounded-2xl py-3 px-4 bg-[#ffdd00] hover:bg-[#facc15] border-2 border-slate-900 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer transition-transform active:scale-[0.99] disabled:opacity-70 disabled:cursor-wait"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Coffee className="w-4 h-4" />}
            <span>
              {t(language, "coffeeOpenBtn")} · {activeTier.price}
            </span>
            {!loading && <ExternalLink className="w-3.5 h-3.5 opacity-80" />}
          </button>
        </div>
      </div>
    </div>
  );
}
