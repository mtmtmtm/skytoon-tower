"use client";

import { useEffect, useRef } from "react";
import {
  AlertTriangle,
  Award,
  Coins,
  Smile,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  formatMoney,
  formatYearQuarterLabel,
  getSeasonIcon,
  getSeasonLabel,
  t,
} from "@/game/i18n";
import type { QuarterlyReport, Season } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

const SEASON_HEADER_GRADIENTS: Record<Season, string> = {
  spring: "from-pink-100/85 via-rose-50/80 to-amber-100/75",
  summer: "from-amber-100/85 via-yellow-50/80 to-sky-100/75",
  autumn: "from-orange-100/85 via-amber-50/80 to-rose-100/75",
  winter: "from-sky-100/85 via-cyan-50/80 to-indigo-100/75",
};

const GRADE_STAMP_STYLES: Record<
  QuarterlyReport["grade"],
  { bg: string; text: string; ring: string }
> = {
  S: {
    bg: "bg-gradient-to-br from-amber-300 via-yellow-300 to-amber-400",
    text: "text-amber-950",
    ring: "ring-amber-400/45 shadow-[0_8px_24px_-4px_rgba(251,191,36,0.55)]",
  },
  A: {
    bg: "bg-gradient-to-br from-emerald-400 via-teal-300 to-emerald-500",
    text: "text-emerald-950",
    ring: "ring-emerald-400/45 shadow-[0_8px_24px_-4px_rgba(16,185,129,0.45)]",
  },
  B: {
    bg: "bg-gradient-to-br from-sky-400 via-cyan-300 to-indigo-400",
    text: "text-slate-950",
    ring: "ring-sky-400/45 shadow-[0_8px_24px_-4px_rgba(56,189,248,0.45)]",
  },
  C: {
    bg: "bg-gradient-to-br from-amber-300 via-orange-300 to-amber-400",
    text: "text-amber-950",
    ring: "ring-amber-400/40 shadow-[0_8px_20px_-4px_rgba(251,146,60,0.4)]",
  },
  D: {
    bg: "bg-gradient-to-br from-rose-500 via-red-400 to-rose-600",
    text: "text-white",
    ring: "ring-rose-400/45 shadow-[0_8px_24px_-4px_rgba(244,63,94,0.45)]",
  },
};

export function QuarterlyReportModal() {
  const quarterlyReport = useGameStore((s) => s.quarterlyReport);
  const language = useGameStore((s) => s.language);
  const dismissQuarterlyReport = useGameStore((s) => s.dismissQuarterlyReport);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!quarterlyReport) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLButtonElement>("[data-primary-cta]")?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismissQuarterlyReport();
      }
      if (e.key === "Tab") {
        const buttons = dialogRef.current?.querySelectorAll<HTMLButtonElement>("button");
        if (!buttons?.length) return;
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [quarterlyReport, dismissQuarterlyReport]);

  if (!quarterlyReport) return null;

  const {
    year,
    quarter,
    season,
    income,
    upkeep,
    netProfit,
    population,
    avgSatisfaction,
    vacantCount,
    grade,
  } = quarterlyReport;

  const seasonIcon = getSeasonIcon(season);
  const seasonLabel = getSeasonLabel(language, season);
  const yearQuarterLabel = formatYearQuarterLabel(language, year, quarter);
  const headerGradient = SEASON_HEADER_GRADIENTS[season];
  const gradeStyle = GRADE_STAMP_STYLES[grade];
  const satRounded = Math.round(avgSatisfaction);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4"
      onClick={dismissQuarterlyReport}
    >
      <div
        role="dialog"
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="quarterly-report-title"
        className="toon-panel animate-studio-in bg-white/88 backdrop-blur-2xl border border-white/60 ring-1 ring-slate-900/10 rounded-3xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Season-Tinted Frosted Header */}
        <div
          className={`px-5 py-4 bg-gradient-to-r ${headerGradient} border-b border-slate-900/8 flex items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/90 border border-slate-900/10 flex items-center justify-center text-xl shadow-sm shrink-0">
              <span aria-hidden="true">{seasonIcon}</span>
            </div>
            <div className="min-w-0">
              <h2
                id="quarterly-report-title"
                className="font-extrabold text-base sm:text-lg text-slate-900 leading-tight truncate"
              >
                {t(language, "quarterReportTitle")}
              </h2>
              <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/80 border border-slate-900/10 text-[11px] font-bold text-slate-700">
                <span>{yearQuarterLabel}</span>
                <span className="text-slate-400">·</span>
                <span>
                  {seasonIcon} {seasonLabel}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissQuarterlyReport}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white/80 hover:bg-white border border-slate-900/10 text-slate-600 hover:text-slate-950 shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Report Body */}
        <div className="p-5 space-y-3.5 overflow-y-auto text-xs text-slate-800">
          {/* Executive Grade Stamp Banner */}
          <div className="bg-slate-900/[0.03] border border-slate-900/8 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <Award className="w-3.5 h-3.5 text-amber-500" />
                <span>{t(language, "quarterGradeLabel")}</span>
              </div>
              <div className="text-sm font-extrabold text-slate-900">
                {yearQuarterLabel} · {seasonLabel}
              </div>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600">
                {netProfit >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-rose-600" />
                )}
                <span className={netProfit >= 0 ? "text-emerald-700" : "text-rose-700"}>
                  {t(language, "quarterNetLabel")}: {netProfit >= 0 ? "+" : ""}
                  {formatMoney(netProfit)}
                </span>
              </div>
            </div>

            {/* Glowing Architectural Grade Medallion */}
            <div
              aria-label={`${t(language, "quarterGradeLabel")}: ${grade}`}
              className={`w-16 h-16 rounded-2xl border border-white/60 ring-4 ${gradeStyle.ring} ${gradeStyle.bg} ${gradeStyle.text} flex items-center justify-center font-black text-4xl leading-none -rotate-3 shrink-0 select-none`}
            >
              {grade}
            </div>
          </div>

          {/* Financial Ledger */}
          <div className="bg-emerald-50/55 border border-emerald-500/20 rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-600 flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-amber-500" />
                <span>{t(language, "quarterIncomeLabel")}</span>
              </span>
              <span className="text-emerald-700 tabular-nums text-sm font-extrabold">
                +{formatMoney(income)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-600">{t(language, "quarterUpkeepLabel")}</span>
              <span className="text-rose-600 tabular-nums text-sm font-extrabold">
                -{formatMoney(upkeep)}
              </span>
            </div>
            <div className="pt-2 border-t border-emerald-500/20 flex items-center justify-between text-sm font-extrabold">
              <span className="text-slate-900">{t(language, "quarterNetLabel")}</span>
              <span
                className={`tabular-nums text-base font-black ${
                  netProfit >= 0 ? "text-emerald-800" : "text-rose-700"
                }`}
              >
                {netProfit >= 0 ? "+" : ""}
                {formatMoney(netProfit)}
              </span>
            </div>
          </div>

          {/* Tower Vitals Grid */}
          <div className="grid grid-cols-3 gap-2">
            {/* Population */}
            <div className="bg-sky-50/70 border border-sky-500/20 rounded-2xl p-3 text-center space-y-1">
              <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-slate-600">
                <Users className="w-3.5 h-3.5 text-sky-600" />
                <span>{t(language, "quarterPopLabel")}</span>
              </div>
              <div className="text-lg font-black text-slate-900 tabular-nums">
                {population}
              </div>
            </div>

            {/* Avg Satisfaction */}
            <div
              className={`border rounded-2xl p-3 text-center space-y-1 ${
                satRounded >= 72
                  ? "bg-emerald-50/70 border-emerald-500/20"
                  : satRounded >= 50
                    ? "bg-amber-50/75 border-amber-500/25"
                    : "bg-rose-50/75 border-rose-500/25"
              }`}
            >
              <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-slate-600">
                <Smile
                  className={`w-3.5 h-3.5 ${
                    satRounded >= 72
                      ? "text-emerald-600"
                      : satRounded >= 50
                        ? "text-amber-600"
                        : "text-rose-600"
                  }`}
                />
                <span>{t(language, "quarterSatLabel")}</span>
              </div>
              <div
                className={`text-lg font-black tabular-nums ${
                  satRounded >= 72
                    ? "text-emerald-800"
                    : satRounded >= 50
                      ? "text-amber-800"
                      : "text-rose-700"
                }`}
              >
                {satRounded}%
              </div>
            </div>

            {/* Vacant Rooms */}
            <div
              className={`border rounded-2xl p-3 text-center space-y-1 ${
                vacantCount > 0
                  ? "bg-rose-50/75 border-rose-500/25"
                  : "bg-emerald-50/70 border-emerald-500/20"
              }`}
            >
              <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-slate-600">
                <AlertTriangle
                  className={`w-3.5 h-3.5 ${
                    vacantCount > 0 ? "text-rose-600" : "text-emerald-600"
                  }`}
                />
                <span>{t(language, "quarterVacantLabel")}</span>
              </div>
              <div
                className={`text-lg font-black tabular-nums ${
                  vacantCount > 0 ? "text-rose-700" : "text-emerald-800"
                }`}
              >
                {vacantCount}
              </div>
            </div>
          </div>

          {/* Primary CTA */}
          <button
            type="button"
            data-primary-cta="true"
            onClick={dismissQuarterlyReport}
            className="toon-btn w-full rounded-2xl py-2.5 px-4 bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-indigo-500/25 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>{t(language, "quarterContinueBtn")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
