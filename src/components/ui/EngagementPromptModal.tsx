"use client";

import { Coffee, Cloud, Heart, LogIn, X } from "lucide-react";
import { t } from "@/game/i18n";
import {
  LS_ENGAGEMENT_DISMISSED,
  decideEngagementPrompt,
  readLocalHasTipped,
} from "@/lib/engagementPrompt";
import { useAuthStore } from "@/store/useAuthStore";
import { rememberGuestTower } from "@/lib/guestTower";
import { useGameStore } from "@/store/useGameStore";

function dismissEngagement() {
  try {
    window.localStorage.setItem(LS_ENGAGEMENT_DISMISSED, "1");
  } catch {
    // ignore
  }
  useAuthStore.getState().setShowEngagementPrompt(false);
}

export function EngagementPromptModal() {
  const open = useAuthStore((s) => s.showEngagementPrompt);
  const ready = useAuthStore(s => !s.loading && s.supporterStatusKnown);
  const user = useAuthStore((s) => s.user);
  const hasTippedAccount = useAuthStore((s) => s.hasTipped);
  const authConfigured = useAuthStore((s) => s.authConfigured);
  const setShowCoffeeModal = useAuthStore((s) => s.setShowCoffeeModal);
  const language = useGameStore((s) => s.language);

  if (!open || !ready) return null;

  const decision = decideEngagementPrompt({
    playMs: Number.MAX_SAFE_INTEGER,
    dismissed: false,
    signedIn: Boolean(user),
    hasTipped: hasTippedAccount || readLocalHasTipped(),
  });

  if (!decision.show) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="engagement-prompt-title"
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-amber-200/70 bg-gradient-to-b from-amber-50 to-orange-50 shadow-2xl shadow-amber-900/20"
      >
        <button
          type="button"
          onClick={dismissEngagement}
          className="absolute right-3 top-3 rounded-full p-1.5 text-slate-500 hover:bg-white/70 hover:text-slate-800"
          aria-label={t(language, "close")}
        >
          <X className="h-4 w-4" />
        </button>

        <div className="space-y-4 p-5 pt-6 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-200/80 text-amber-900">
              <Heart className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="engagement-prompt-title"
                className="text-lg font-semibold tracking-tight text-slate-900"
              >
                {t(language, "engagementTitle")}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                {t(language, "engagementSubtitle")}
              </p>
            </div>
          </div>

          {decision.showLogin && (
            <div className="rounded-xl border border-sky-200/80 bg-white/80 p-3.5">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Cloud className="h-4 w-4 text-sky-600" />
                {t(language, "engagementLoginHeadline")}
              </div>
              <p className="mb-3 text-xs leading-relaxed text-slate-600">
                {t(language, "engagementLoginBody")}
              </p>
              {authConfigured ? (
                <a
                  href="/api/auth/google"
                  onClick={event => {
                    rememberGuestTower(event);
                    if (!event.defaultPrevented) dismissEngagement();
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
                >
                  <LogIn className="h-4 w-4" />
                  {t(language, "signInWithGoogle")}
                </a>
              ) : (
                <p className="text-xs text-slate-500">{t(language, "engagementLoginUnavailable")}</p>
              )}
            </div>
          )}

          {decision.showTip && (
            <div className="rounded-xl border border-amber-300/80 bg-white/80 p-3.5">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Coffee className="h-4 w-4 text-amber-700" />
                {t(language, "engagementTipHeadline")}
              </div>
              <p className="mb-3 text-xs leading-relaxed text-slate-600">
                {t(language, "engagementTipBody")}
              </p>
              <button
                type="button"
                onClick={() => {
                  dismissEngagement();
                  setShowCoffeeModal(true);
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-3 py-2.5 text-sm font-semibold text-amber-950 hover:bg-amber-400"
              >
                <Coffee className="h-4 w-4" />
                {t(language, "engagementTipCta")}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={dismissEngagement}
            className="w-full rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-white/60 hover:text-slate-700"
          >
            {t(language, "engagementLater")}
          </button>
        </div>
      </div>
    </div>
  );
}
