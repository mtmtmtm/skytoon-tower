"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Film,
  Flag,
  Globe,
  Info,
  Lock,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
  XCircle,
} from "lucide-react";
import {
  ACHIEVEMENTS,
  buildCompetitiveScoreInputs,
  computeWeeklyScore,
  getCurrentWeeklyChallenge,
  getScenarioProgressSnapshot,
  hasPriorGameBackup,
  SCENARIO_MAP,
  SCENARIOS,
  type AchievementCategory,
  type ScenarioDifficulty,
  type ScenarioId,
} from "@/game/challenges";
import {
  abandonChallengeAndRestorePriorGame,
  retryActiveChallenge,
  startScenarioRun,
  startWeeklyChallengeRun,
} from "./ChallengeActions";
import { formatMoney } from "@/game/i18n";
import { useGameStore } from "@/store/useGameStore";
import { ChallengeLeaderboardView } from "./ChallengeLeaderboardView";
import { ChallengeTimelapsePlayer } from "./ChallengeTimelapsePlayer";

type ChallengesSubTab = "scenarios" | "weekly" | "achievements" | "leaderboard" | "timelapse";

const DIFFICULTY_BADGE: Record<
  ScenarioDifficulty,
  { cls: string; en: string; zh: string }
> = {
  easy: { cls: "bg-emerald-100 text-emerald-800 border-emerald-300", en: "Easy", zh: "入門" },
  medium: { cls: "bg-sky-100 text-sky-800 border-sky-300", en: "Medium", zh: "進階" },
  hard: { cls: "bg-amber-100 text-amber-900 border-amber-300", en: "Hard", zh: "困難" },
  master: { cls: "bg-purple-100 text-purple-900 border-purple-300", en: "Master", zh: "大師" },
};

function formatCountdownToUtc(targetMs: number, zh: boolean): string {
  const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  return zh ? `${days} 天 ${hours} 小時後輪替` : `Rotates in ${days}d ${hours}h`;
}

export function ChallengesPanel({ onClose }: { onClose: () => void }) {
  const state = useGameStore();
  const zh = state.language === "zh";
  const challenges = state.challenges;
  const [subTab, setSubTab] = useState<ChallengesSubTab>("scenarios");
  const [achFilter, setAchFilter] = useState<AchievementCategory | "all">("all");

  const weekly = useMemo(() => getCurrentWeeklyChallenge(), []);
  const activeRun = challenges?.activeRun ?? null;
  const objectives = useMemo(
    () => (activeRun ? getScenarioProgressSnapshot(state, challenges) : []),
    [activeRun, state, challenges],
  );

  const completedCount = Object.keys(challenges?.completedScenarios ?? {}).length;
  const unlockedAchIds = challenges?.achievements ?? {};
  const totalAchPoints = useMemo(
    () =>
      ACHIEVEMENTS.reduce(
        (sum, a) => (unlockedAchIds[a.id] ? sum + a.points : sum),
        0,
      ),
    [unlockedAchIds],
  );
  const maxAchPoints = useMemo(
    () => ACHIEVEMENTS.reduce((sum, a) => sum + a.points, 0),
    [],
  );

  const canRestorePrior = useMemo(() => hasPriorGameBackup(useGameStore.getState().challenges),
    [challenges.priorGameBackupMeta?.savedAt, activeRun?.kind]);
  const isVisit = Boolean(state.visitSession);

  const handleStartScenario = (id: ScenarioId) => {
    if (startScenarioRun(id)) {
      onClose();
    }
  };

  const handleStartWeekly = () => {
    if (startWeeklyChallengeRun()) {
      onClose();
    }
  };

  const handleRetry = () => {
    if (retryActiveChallenge()) {
      onClose();
    }
  };

  const handleRestorePrior = () => {
    if (abandonChallengeAndRestorePriorGame()) {
      onClose();
    }
  };

  const tabs: Array<{
    id: ChallengesSubTab;
    en: string;
    zh: string;
    icon: typeof Flag;
    badge?: string;
  }> = [
    { id: "scenarios", en: "Scenarios", zh: "情境關卡", icon: Flag, badge: `${completedCount}/${SCENARIOS.length}` },
    { id: "weekly", en: "Weekly", zh: "每週挑戰", icon: Calendar },
    { id: "achievements", en: "Achievements", zh: "成就", icon: Award, badge: `${Object.keys(unlockedAchIds).length}/${ACHIEVEMENTS.length}` },
    { id: "leaderboard", en: "Leaderboard", zh: "排行榜", icon: Globe },
    { id: "timelapse", en: "Time-Lapse", zh: "成長縮時", icon: Film, badge: `${challenges?.timelapse.length ?? 0}` },
  ];

  const activeTitle = activeRun
    ? activeRun.kind === "scenario" && activeRun.scenarioId
      ? zh
        ? SCENARIO_MAP[activeRun.scenarioId].titleZh
        : SCENARIO_MAP[activeRun.scenarioId].titleEn
      : zh
        ? `每週挑戰：${weekly.template.titleZh}`
        : `Weekly: ${weekly.template.titleEn}`
    : null;

  const daysRemaining = activeRun
    ? Math.max(0, activeRun.timeLimitDays - (state.day - activeRun.startedDay))
    : 0;

  return (
    <div className="space-y-3 text-slate-800 tabular-nums">
      {/* Visit-mode notice */}
      {isVisit && (
        <div className="rounded-2xl border border-amber-400/50 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>
            {zh
              ? "您正在參觀其他玩家的大樓。請先離開參觀模式，再啟動情境關卡或提交排行榜。"
              : "You are visiting another player's tower. Exit the visit to launch scenarios or submit scores."}
          </span>
        </div>
      )}

      {/* Active Challenge Status Banner */}
      {activeRun && (
        <section
          className={`rounded-2xl border p-3 space-y-2.5 ${
            activeRun.status === "won"
              ? "bg-emerald-50/90 border-emerald-400/60"
              : activeRun.status === "lost"
                ? "bg-rose-50/90 border-rose-400/60"
                : "bg-gradient-to-r from-indigo-50/90 via-sky-50/80 to-amber-50/70 border-indigo-400/40"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {activeRun.status === "won" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-black">
                    <CheckCircle2 className="w-3 h-3" />
                    {zh ? "挑戰勝利！" : "VICTORY!"}
                  </span>
                ) : activeRun.status === "lost" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 text-white px-2 py-0.5 text-[10px] font-black">
                    <XCircle className="w-3 h-3" />
                    {zh ? "挑戰失敗" : "FAILED"}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 text-white px-2 py-0.5 text-[10px] font-black">
                    <Sparkles className="w-3 h-3" />
                    {zh ? "進行中" : "ACTIVE RUN"}
                  </span>
                )}
                <h3 className="text-sm font-extrabold text-slate-900 truncate">{activeTitle}</h3>
              </div>
              <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
                {zh
                  ? `第 ${state.day} / ${activeRun.startedDay + activeRun.timeLimitDays - 1} 天（剩餘 ${daysRemaining} 天）· 第 ${activeRun.attempts} 次嘗試 · 目前積分 ${activeRun.currentScore.toLocaleString()}`
                  : `Day ${state.day} / ${activeRun.startedDay + activeRun.timeLimitDays - 1} (${daysRemaining}d left) · Attempt #${activeRun.attempts} · Score ${activeRun.currentScore.toLocaleString()}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleRetry}
                className="toon-btn inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-black bg-white hover:bg-slate-50 text-slate-800 border border-slate-900/15 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {zh ? "重試本關" : "Retry"}
              </button>
              <button
                type="button"
                onClick={handleRestorePrior}
                className="toon-btn inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-black bg-slate-900 hover:bg-slate-800 text-white border border-slate-900 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                {canRestorePrior
                  ? zh
                    ? "還原先前大樓"
                    : "Restore Prior Tower"
                  : zh
                    ? "退出挑戰"
                    : "Exit Challenge"}
              </button>
            </div>
          </div>

          {activeRun.failReasonEn && (
            <p className="text-xs font-bold text-rose-800 bg-white/80 rounded-xl px-2.5 py-1.5 border border-rose-300">
              {zh ? activeRun.failReasonZh : activeRun.failReasonEn}
            </p>
          )}

          {activeRun.ruleWarningEn && activeRun.status === "active" && (
            <p className="text-xs font-bold text-amber-900 bg-amber-100/80 rounded-xl px-2.5 py-1.5 border border-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {zh ? activeRun.ruleWarningZh : activeRun.ruleWarningEn}
            </p>
          )}

          {objectives.length > 0 && (
            <div className="grid gap-1.5 sm:grid-cols-2">
              {objectives.map((obj) => (
                <div
                  key={obj.id}
                  className="rounded-xl bg-white/85 border border-slate-900/8 px-2.5 py-1.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-slate-700 flex items-center gap-1 truncate">
                      {obj.met ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                      <span className="truncate">{zh ? obj.labelZh : obj.labelEn}</span>
                    </span>
                    <span className={`font-black shrink-0 ${obj.met ? "text-emerald-700" : "text-slate-800"}`}>
                      {obj.currentText} / {obj.targetText}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-200 ${
                        obj.met ? "bg-emerald-500" : "bg-indigo-500"
                      }`}
                      style={{ width: `${obj.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Sub-tabs */}
      <div
        role="tablist"
        aria-label={zh ? "挑戰與競賽分頁" : "Challenges sections"}
        className="grid grid-cols-2 sm:grid-cols-5 gap-1 p-1 rounded-2xl bg-slate-100/90 border border-slate-900/8"
      >
        {tabs.map((tab) => {
          const selected = subTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSubTab(tab.id)}
              className={`rounded-xl px-2 py-1.5 text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                selected
                  ? "bg-white text-slate-950 shadow-sm border border-slate-900/10"
                  : "text-slate-600 hover:text-slate-900 border border-transparent"
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{zh ? tab.zh : tab.en}</span>
              {tab.badge && (
                <span className="rounded-full bg-slate-100 text-slate-700 px-1.5 py-0.2 text-[9px] font-black">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. SCENARIOS TAB */}
      {subTab === "scenarios" && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-[11px] font-semibold text-slate-600">
              {zh
                ? "開始情境前會在此瀏覽器備份大樓。切換裝置或清除瀏覽器資料前，請另存到手動存檔。"
                : "Your original tower is backed up in this browser. Save a separate copy before switching devices or clearing browser data."}
            </p>
            {canRestorePrior && !activeRun && (
              <button
                type="button"
                onClick={handleRestorePrior}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-black bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-900/10 cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
                {zh ? "還原備份大樓" : "Restore Backup Tower"}
              </button>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {SCENARIOS.map((sc) => {
              const record = challenges?.completedScenarios[sc.id];
              const isCurrent = activeRun?.kind === "scenario" && activeRun.scenarioId === sc.id;
              const diff = DIFFICULTY_BADGE[sc.difficulty];
              return (
                <article
                  key={sc.id}
                  className={`rounded-2xl border p-3 flex flex-col gap-2 bg-white/90 ${
                    isCurrent
                      ? "border-indigo-500 ring-1 ring-indigo-300"
                      : record
                        ? "border-emerald-400/50"
                        : "border-slate-900/10"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-black text-slate-400">#{sc.order}</span>
                        <h4 className="text-sm font-extrabold text-slate-900 leading-tight">
                          {zh ? sc.titleZh : sc.titleEn}
                        </h4>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
                        {zh ? sc.subtitleZh : sc.subtitleEn}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`rounded-full border px-2 py-0.5 text-[9px] font-black ${diff.cls}`}>
                        {zh ? diff.zh : diff.en}
                      </span>
                      {record && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 px-1.5 py-0.5 text-[9px] font-black">
                          <Check className="w-2.5 h-2.5" />
                          {zh ? `${record.bestDays}天通關` : `${record.bestDays}d`}
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-[11px] font-medium text-slate-600 leading-snug">
                    {zh ? sc.briefingZh : sc.briefingEn}
                  </p>

                  <div className="rounded-xl bg-slate-50 border border-slate-900/8 px-2.5 py-1.5 text-[10px] font-bold text-slate-700 space-y-1">
                    <p>
                      <span className="text-indigo-700">{zh ? "目標：" : "Goal: "}</span>
                      {zh ? sc.goalSummaryZh : sc.goalSummaryEn}
                    </p>
                    <p className="text-slate-500">
                      {zh
                        ? `開局：${formatMoney(sc.startingFunds)} · ${sc.startingStars}★ · 限時 ${sc.timeLimitDays} 天`
                        : `Start: ${formatMoney(sc.startingFunds)} · ${sc.startingStars}★ · ${sc.timeLimitDays}d limit`}
                      {sc.maxLifts !== undefined &&
                        (zh ? ` · 上限 ${sc.maxLifts} 梯` : ` · Max ${sc.maxLifts} lifts`)}
                      {sc.lockedPlotBounds && (zh ? " · 禁止擴地" : " · Locked lot")}
                    </p>
                  </div>

                  {sc.adaptationNoteEn && (
                    <p className="text-[10px] font-medium text-slate-500 flex items-start gap-1 leading-snug">
                      <Info className="w-3 h-3 mt-0.5 shrink-0 text-sky-600" />
                      <span>{zh ? sc.adaptationNoteZh : sc.adaptationNoteEn}</span>
                    </p>
                  )}

                  <div className="mt-auto pt-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-amber-800">
                      🏆 {zh ? sc.rewardBadgeZh : sc.rewardBadgeEn}
                    </span>
                    <button
                      type="button"
                      disabled={isVisit}
                      onClick={() => handleStartScenario(sc.id)}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-black border ${
                        !isVisit
                          ? "toon-btn cursor-pointer bg-gradient-to-b from-indigo-500 to-indigo-600 text-white border-indigo-700/30"
                          : "bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed"
                      }`}
                    >
                      <Play className="w-3 h-3" />
                      {isCurrent
                        ? zh
                          ? "重新開始"
                          : "Restart"
                        : record
                          ? zh
                            ? "再次挑戰"
                            : "Replay"
                          : zh
                            ? "開始情境"
                            : "Play Scenario"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. WEEKLY CHALLENGE TAB */}
      {subTab === "weekly" && (
        <div className="space-y-3">
          <section className="rounded-2xl border border-amber-400/50 bg-gradient-to-br from-amber-50 via-white to-sky-50 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rounded-full bg-amber-400 text-slate-950 px-2.5 py-0.5 text-[10px] font-black">
                    {weekly.weekKey}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600">
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    {formatCountdownToUtc(weekly.endsAtUtc, zh)}
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-slate-900 mt-1">
                  {zh ? weekly.template.titleZh : weekly.template.titleEn}
                </h3>
                <p className="text-xs font-semibold text-slate-600">
                  {zh ? weekly.template.subtitleZh : weekly.template.subtitleEn}
                </p>
              </div>
              <button
                type="button"
                disabled={isVisit}
                onClick={handleStartWeekly}
                className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-black border ${
                  !isVisit
                    ? "toon-btn cursor-pointer bg-gradient-to-b from-amber-400 to-amber-500 text-slate-950 border-amber-600/30"
                    : "bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed"
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                {zh ? "開始本週挑戰" : "Launch Weekly Run"}
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-white/85 border border-slate-900/10 p-2.5 space-y-1">
                <p className="text-[10px] font-black uppercase text-slate-500">
                  {zh ? "規則與限制" : "Rules & Starting Setup"}
                </p>
                <p className="font-bold text-slate-800">
                  {zh ? weekly.template.rulesZh : weekly.template.rulesEn}
                </p>
                <p className="text-[11px] text-slate-600">
                  {zh
                    ? `起始資金 ${formatMoney(weekly.template.startingFunds)} · ${weekly.template.startingStars}★ · 目標 ${weekly.template.targetScore.toLocaleString()} 分`
                    : `Start ${formatMoney(weekly.template.startingFunds)} · ${weekly.template.startingStars}★ · Target ${weekly.template.targetScore.toLocaleString()} pts`}
                </p>
              </div>
              <div className="rounded-xl bg-white/85 border border-slate-900/10 p-2.5 space-y-1">
                <p className="text-[10px] font-black uppercase text-slate-500">
                  {zh ? "積分公式" : "Scoring Formula"}
                </p>
                <p className="font-bold text-indigo-800 text-[11px] leading-snug">
                  {zh ? weekly.template.scoringZh : weekly.template.scoringEn}
                </p>
                <p className="text-[11px] text-slate-600">
                  {zh ? "目前大樓即時預估：" : "Current tower live preview: "}
                  <strong className="text-slate-900">
                    {computeWeeklyScore(
                      weekly.template.id,
                      buildCompetitiveScoreInputs(state, challenges),
                    ).toLocaleString()}
                  </strong>
                </p>
              </div>
            </div>
          </section>

          {/* Past Weekly Personal Bests */}
          <section className="rounded-2xl border border-slate-900/10 bg-white/85 p-3 space-y-2">
            <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-500" />
              {zh ? "個人每週挑戰紀錄" : "Your Weekly Challenge History"}
            </h4>
            {Object.keys(challenges?.weeklyRecords ?? {}).length === 0 ? (
              <p className="text-[11px] font-medium text-slate-500 py-3 text-center">
                {zh ? "尚未完成任何每週挑戰。" : "No weekly challenge runs recorded yet."}
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                {Object.values(challenges.weeklyRecords)
                  .sort((a, b) => b.weekKey.localeCompare(a.weekKey))
                  .map((rec) => (
                    <div
                      key={rec.weekKey}
                      className="rounded-xl bg-slate-50 border border-slate-900/8 px-3 py-2 flex items-center justify-between"
                    >
                      <div>
                        <p className="text-xs font-black text-slate-900">{rec.weekKey}</p>
                        <p className="text-[10px] font-semibold text-slate-500">
                          {rec.completed
                            ? zh
                              ? `已達標 · 第 ${rec.bestDay} 天`
                              : `Cleared · Day ${rec.bestDay}`
                            : zh
                              ? "進行中／未達標"
                              : "Attempted"}
                        </p>
                      </div>
                      <span className="text-sm font-black text-indigo-700">
                        {rec.bestScore.toLocaleString()} pts
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 3. ACHIEVEMENTS TAB */}
      {subTab === "achievements" && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-amber-400/35 bg-amber-50/70 p-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-slate-900">
                {zh
                  ? `成就點數：${totalAchPoints} / ${maxAchPoints} 點`
                  : `Achievement Score: ${totalAchPoints} / ${maxAchPoints} pts`}
              </p>
              <p className="text-[11px] font-medium text-slate-600">
                {zh
                  ? "標準模式與情境關卡自動累計（沙盒與參觀模式除外）。"
                  : "Earned automatically during standard play and scenarios (sandbox & visits excluded)."}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ["all", "All", "全部"],
                  ["scenarios", "Scenarios", "情境"],
                  ["operations", "Ops", "營運"],
                  ["growth", "Growth", "成長"],
                  ["competitive", "Comp", "競賽"],
                ] as const
              ).map(([key, en, zhLabel]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setAchFilter(key)}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-black border cursor-pointer ${
                    achFilter === key
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-600 border-slate-300 hover:text-slate-900"
                  }`}
                >
                  {zh ? zhLabel : en}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {ACHIEVEMENTS.filter(
              (a) => achFilter === "all" || a.category === achFilter,
            ).map((ach) => {
              const unlock = unlockedAchIds[ach.id];
              return (
                <article
                  key={ach.id}
                  className={`rounded-2xl border p-2.5 flex items-start gap-2.5 ${
                    unlock
                      ? "bg-white border-amber-400/60 shadow-sm"
                      : "bg-slate-50/80 border-slate-900/8 opacity-80"
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                      unlock
                        ? "bg-amber-100 text-amber-700 border-amber-300"
                        : "bg-slate-200/80 text-slate-500 border-slate-300"
                    }`}
                  >
                    {unlock ? <Trophy className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-extrabold text-slate-900 truncate">
                        {zh ? ach.titleZh : ach.titleEn}
                      </h4>
                      <span className="shrink-0 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 px-1.5 py-0.5 text-[9px] font-black">
                        +{ach.points}
                      </span>
                    </div>
                    <p className="text-[11px] font-medium text-slate-600 leading-snug mt-0.5">
                      {zh ? ach.descZh : ach.descEn}
                    </p>
                    {unlock && (
                      <p className="text-[10px] font-bold text-emerald-700 mt-1">
                        {zh ? `已於第 ${unlock.day} 天解鎖` : `Unlocked on Day ${unlock.day}`}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. LEADERBOARD TAB */}
      {subTab === "leaderboard" && <ChallengeLeaderboardView zh={zh} />}

      {/* 5. TIME-LAPSE TAB */}
      {subTab === "timelapse" && <ChallengeTimelapsePlayer zh={zh} />}
    </div>
  );
}
