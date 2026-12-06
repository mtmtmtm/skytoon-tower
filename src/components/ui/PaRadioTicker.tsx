"use client";

import { Radio, X } from "lucide-react";
import type { PaBroadcast } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

const CATEGORY_STYLE: Record<
  PaBroadcast["category"],
  { bar: string; icon: string; badge: string }
> = {
  traffic: {
    bar: "border-l-sky-500",
    icon: "text-sky-600",
    badge: "bg-sky-100 text-sky-800",
  },
  museum: {
    bar: "border-l-amber-500",
    icon: "text-amber-600",
    badge: "bg-amber-100 text-amber-900",
  },
  hospitality: {
    bar: "border-l-rose-400",
    icon: "text-rose-600",
    badge: "bg-rose-100 text-rose-800",
  },
  emergency: {
    bar: "border-l-red-500",
    icon: "text-red-600",
    badge: "bg-red-100 text-red-800",
  },
  whimsy: {
    bar: "border-l-violet-500",
    icon: "text-violet-600",
    badge: "bg-violet-100 text-violet-800",
  },
};

export function PaRadioTicker() {
  const paBroadcast = useGameStore((s) => s.paBroadcast);
  const dismissPaBroadcast = useGameStore((s) => s.dismissPaBroadcast);
  const language = useGameStore((s) => s.language);

  if (!paBroadcast) return null;

  const zh = language === "zh";
  const accent = CATEGORY_STYLE[paBroadcast.category];
  const message = zh ? paBroadcast.textZh : paBroadcast.textEn;

  return (
    <div className="fixed top-[58px] left-1/2 -translate-x-1/2 z-20 w-max max-w-[92vw] sm:max-w-lg pointer-events-auto">
      <div
        role="status"
        aria-live="polite"
        className={`flex items-center gap-1.5 sm:gap-2 w-full bg-white/92 backdrop-blur-2xl border border-slate-900/10 border-l-[3px] ${accent.bar} rounded-2xl sm:rounded-full shadow-lg pl-1.5 pr-1 py-1`}
      >
        <Radio
          aria-hidden="true"
          className={`w-3.5 h-3.5 shrink-0 animate-pulse ${accent.icon}`}
        />
        <span
          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-black leading-none tracking-wide ${
            zh ? "" : "uppercase"
          } ${accent.badge}`}
        >
          {zh ? "大樓廣播" : "TOWER PA"}
        </span>
        <p className="min-w-0 flex-1 text-[11px] font-bold leading-tight text-slate-800 line-clamp-2 sm:text-xs sm:leading-none sm:line-clamp-1">
          {message}
        </p>
        <button
          type="button"
          onClick={dismissPaBroadcast}
          aria-label={zh ? "關閉廣播" : "Dismiss announcement"}
          className="shrink-0 rounded-full w-5 h-5 flex items-center justify-center text-slate-500 hover:text-slate-950 hover:bg-slate-900/5 cursor-pointer"
        >
          <X className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
