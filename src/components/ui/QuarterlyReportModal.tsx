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
  spring: "from-pink-200 via-rose-200 to-amber-200",
  summer: "from-amber-300 via-yellow-200 to-sky-200",
  autumn: "from-orange-300 via-amber-200 to-rose-200",
  winter: "from-sky-300 via-cyan-200 to-indigo-200",
};

const GRADE_STAMP_STYLES: Record<
  QuarterlyReport["grade"],
  { bg: string; text: string; ring: string }
> = {
  S: {
    bg: "bg-gradient-to-br from-amber-300 via-yellow-200 to-amber-400",
    text: "text-amber-950",
    ring: "ring-amber-400/70",
  },
  A: {
    bg: "bg-gradient-to-br from-emerald-300 via-green-200 to-emerald-400",
    text: "text-emerald-950",
    ring: "ring-emerald-400/70",
  },
  B: {
    bg: "bg-gradient-to-br from-sky-300 via-cyan-200 to-sky-400",
    text: "text-sky-950",
    ring: "ring-sky-400/70",
  },
  C: {
    bg: "bg-gradient-to-br from-amber-200 via-orange-200 to-amber-300",
    text: "text-amber-950",
    ring: "ring-amber-400/60",
  },
  D: {
    bg: "bg-gradient-to-br from-rose-400 via-red-300 to-rose-500",
    text: "text-white",
    ring: "ring-rose-400/70",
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
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={dismissQuarterlyReport}
    >
      <div
        role="dialog"
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="quarterly-report-title"
        className="toon-panel bg-[#fffdf7] rounded-3xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Season-Tinted Header */}
        <div
          className={`px-5 py-3.5 bg-gradient-to-r ${headerGradient} border-b-2 border-slate-800 flex items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white border-2 border-slate-800 flex items-center justify-center text-xl shadow-[0_2px_0_#1e293b] shrink-0">
              <span aria-hidden="true">{seasonIcon}</span>
            </div>
            <div className="min-w-0">
              <h2
                id="quarterly-report-title"
                className="font-extrabold text-base sm:text-lg text-slate-950 leading-tight truncate"
              >
                {t(language, "quarterReportTitle")}
              </h2>
              <div className="mt-0.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white/85 border border-slate-800/40 text-[11px] font-extrabold text-slate-800">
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
            className="toon-btn rounded-xl p-1.5 bg-white text-slate-900 hover:bg-slate-100 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Report Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs text-slate-800">
          {/* Bold Letter Grade Stamp Banner */}
          <div className="bg-slate-50 border-2 border-slate-800 rounded-2xl p-3.5 flex items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <Award className="w-3.5 h-3.5 text-amber-600" />
                <span>{t(language, "quarterGradeLabel")}</span>
              </div>
              <div className="text-sm font-black text-slate-900">
                {yearQuarterLabel} · {seasonLabel}
              </div>
              <div className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-600">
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

            {/* Tilted Cartoon Letter Grade Stamp */}
            <div
              aria-label={`${t(language, "quarterGradeLabel")}: ${grade}`}
              className={`w-16 h-16 rounded-2xl border-[3px] border-slate-900 ring-4 ${gradeStyle.ring} ${gradeStyle.bg} ${gradeStyle.text} flex items-center justify-center font-black text-4xl leading-none -rotate-6 shadow-[0_3px_0_#1e293b] shrink-0 select-none`}
            >
              {grade}
            </div>
          </div>

          {/* Financial Ledger */}
          <div className="bg-emerald-50/75 border-2 border-slate-800 rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="text-slate-600 flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-amber-500" />
                <span>{t(language, "quarterIncomeLabel")}</span>
              </span>
              <span className="text-emerald-700 tabular-nums text-sm">
                +{formatMoney(income)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="text-slate-600">{t(language, "quarterUpkeepLabel")}</span>
              <span className="text-rose-700 tabular-nums text-sm">
                -{formatMoney(upkeep)}
              </span>
            </div>
            <div className="pt-2 border-t-2 border-dashed border-slate-300 flex items-center justify-between text-sm font-black">
              <span className="text-slate-900">{t(language, "quarterNetLabel")}</span>
              <span
                className={`tabular-nums text-base ${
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
            <div className="bg-sky-50 border-2 border-slate-800 rounded-2xl p-2.5 text-center space-y-1">
              <div className="flex items-center justify-center gap-1 text-[10px] font-extrabold text-slate-600">
                <Users className="w-3.5 h-3.5 text-sky-600" />
                <span>{t(language, "quarterPopLabel")}</span>
              </div>
              <div className="text-lg font-black text-slate-950 tabular-nums">
                {population}
              </div>
            </div>

            {/* Avg Satisfaction */}
            <div
              className={`border-2 border-slate-800 rounded-2xl p-2.5 text-center space-y-1 ${
                satRounded >= 72
                  ? "bg-emerald-50"
                  : satRounded >= 50
                    ? "bg-amber-50"
                    : "bg-rose-50"
              }`}
            >
              <div className="flex items-center justify-center gap-1 text-[10px] font-extrabold text-slate-600">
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
                      : "text-rose-800"
                }`}
              >
                {satRounded}%
              </div>
            </div>

            {/* Vacant Rooms */}
            <div
              className={`border-2 border-slate-800 rounded-2xl p-2.5 text-center space-y-1 ${
                vacantCount > 0 ? "bg-rose-50" : "bg-emerald-50"
              }`}
            >
              <div className="flex items-center justify-center gap-1 text-[10px] font-extrabold text-slate-600">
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
            className="toon-btn w-full rounded-2xl py-2.5 px-4 bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 hover:brightness-105 text-slate-950 font-black text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-900" />
            <span>{t(language, "quarterContinueBtn")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
