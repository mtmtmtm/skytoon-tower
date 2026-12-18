"use client";

import { useEffect, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, Star, X } from "lucide-react";
import type { GameNotification } from "@/game/types";
import { t } from "@/game/i18n";
import { useGameStore } from "@/store/useGameStore";

const KIND_STYLES: Record<
  GameNotification["kind"],
  { bg: string; iconBg: string; icon: ReactNode }
> = {
  star: {
    bg: "border-l-amber-400 text-slate-800",
    iconBg: "bg-amber-400 text-slate-950",
    icon: <Star className="w-4 h-4 fill-white" />,
  },
  success: {
    bg: "border-l-emerald-400 text-slate-800",
    iconBg: "bg-emerald-400 text-slate-950",
    icon: <CheckCircle2 className="w-4 h-4" />,
  },
  warning: {
    bg: "border-l-rose-400 text-slate-800",
    iconBg: "bg-rose-400 text-white",
    icon: <AlertTriangle className="w-4 h-4" />,
  },
  info: {
    bg: "border-l-sky-400 text-slate-800",
    iconBg: "bg-sky-400 text-slate-950",
    icon: <Info className="w-4 h-4" />,
  },
};

export function ToastFeed() {
  const notifications = useGameStore((s) => s.notifications);
  const language = useGameStore((s) => s.language);
  const selected = useGameStore((s) => s.selected);
  const dismissNotification = useGameStore((s) => s.dismissNotification);

  useEffect(() => {
    const timers = notifications.map((notice) => window.setTimeout(
      () => dismissNotification(notice.id),
      Math.max(0, 10000 - (Date.now() - notice.timestamp)),
    ));
    return () => timers.forEach(window.clearTimeout);
  }, [notifications, dismissNotification]);

  if (notifications.length === 0) return null;

  const visible = [...notifications]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 3);

  return (
    <div
      className={`tower-notices fixed top-[calc(env(safe-area-inset-top,0px)+4rem)] md:top-48 xl:top-28 z-20 pointer-events-none flex flex-col gap-1.5 md:gap-2 w-[calc(100vw-1.5rem)] md:w-80 max-h-[22vh] md:max-h-[30vh] overflow-y-auto transition-all duration-200 ${
        selected ? "right-3 md:right-[22rem]" : "right-3"
      }`}
    >
      {visible.map((item, idx) => {
        const style = KIND_STYLES[item.kind];
        const msg = language === "zh" ? item.messageZh : item.messageEn;

        return (
          <div
            key={item.id}
            role="status"
            onClick={() => dismissNotification(item.id)}
            className={`${idx > 0 ? "hidden md:flex" : "flex"} pointer-events-auto cursor-pointer glass-panel animate-studio-in !border-l-4 rounded-2xl px-2.5 md:px-3 py-2 items-center gap-2 hover:brightness-95 transition ${style.bg}`}
          >
            <div
              className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${style.iconBg}`}
            >
              {style.icon}
            </div>
            <p className="text-xs font-extrabold leading-snug flex-1">{msg}</p>
            <button
              type="button"
              aria-label={t(language, "close")}
              onClick={(e) => {
                e.stopPropagation();
                dismissNotification(item.id);
              }}
              className="p-0.5 rounded-lg hover:bg-black/10 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
