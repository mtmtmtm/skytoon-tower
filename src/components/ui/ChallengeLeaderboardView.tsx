"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Globe,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
} from "lucide-react";
import {
  buildCompetitiveScoreInputs,
  computeOverallCompetitiveScore,
  computeWeeklyScore,
  getCurrentWeeklyChallenge,
  SCENARIOS,
} from "@/game/challenges";
import { setLeaderboardPreferences } from "./ChallengeActions";
import type { PublicLeaderboardEntry } from "@/lib/challengeLeaderboard";
import { useAuthStore } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";

export function ChallengeLeaderboardView({ zh }: { zh: boolean }) {
  const user = useAuthStore((s) => s.user);
  const authConfigured = useAuthStore((s) => s.authConfigured);
  const challenges = useGameStore((s) => s.challenges);
  const sandboxMode = useGameStore((s) => s.sandboxMode);
  const visitSession = useGameStore((s) => s.visitSession);
  const exportTowerJson = useGameStore((s) => s.exportTowerJson);

  const weekly = useMemo(() => getCurrentWeeklyChallenge(), []);
  const [boardId, setBoardId] = useState<string>("overall");
  const [entries, setEntries] = useState<PublicLeaderboardEntry[]>([]);
  const [storageBackend, setStorageBackend] = useState<string>("local_fs");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [handleInput, setHandleInput] = useState(
    challenges?.leaderboardDisplayName || (user?.name && !user.name.includes("@") ? user.name : ""),
  );

  const optIn = challenges?.leaderboardOptIn ?? false;

  const boards = useMemo(
    () => [
      { id: "overall", en: "Global Overall", zh: "全球綜合排行" },
      { id: `weekly:${weekly.weekKey}`, en: `Weekly (${weekly.weekKey})`, zh: `本週挑戰（${weekly.weekKey}）` },
      ...SCENARIOS.map((s) => ({
        id: `scenario:${s.id}`,
        en: s.titleEn,
        zh: s.titleZh,
      })),
    ],
    [weekly.weekKey],
  );

  const fetchBoard = useCallback(async (targetBoard: string) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/challenges/leaderboard?board=${encodeURIComponent(targetBoard)}`,
        { cache: "no-store" },
      );
      if (!res.ok) throw new Error();
      const data = (await res.json()) as {
        entries?: PublicLeaderboardEntry[];
        storageBackend?: string;
      };
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      if (data.storageBackend) setStorageBackend(data.storageBackend);
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBoard(boardId);
  }, [boardId, fetchBoard]);

  const previewScore = useMemo(() => {
    const state = useGameStore.getState();
    const ch = state.challenges;
    if (!ch) return 0;
    const inputs = buildCompetitiveScoreInputs(state, ch);
    if (boardId === "overall") return computeOverallCompetitiveScore(inputs);
    if (boardId === `weekly:${weekly.weekKey}`) {
      return computeWeeklyScore(weekly.template.id, inputs);
    }
    return ch.activeRun?.currentScore || computeOverallCompetitiveScore(inputs);
  }, [boardId, weekly.template.id, weekly.weekKey, challenges?.activeRun?.currentScore]);

  const handleToggleOptIn = () => {
    const next = !optIn;
    setLeaderboardPreferences({ optIn: next, displayName: handleInput });
    setStatusMsg(null);
  };

  const handleSaveHandle = () => {
    setLeaderboardPreferences({ displayName: handleInput });
    setStatusMsg({
      kind: "ok",
      text: zh ? "已更新公開建築師名稱。" : "Public builder handle saved.",
    });
  };

  const handleSubmitScore = async () => {
    const state = useGameStore.getState();
    if (!user || !optIn || state.sandboxMode || state.visitSession) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const ch = state.challenges;
      const inputs = buildCompetitiveScoreInputs(state, ch);
      const towerJson = exportTowerJson();
      const res = await fetch("/api/challenges/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          boardId,
          displayName: handleInput.trim() || ch.leaderboardDisplayName || user.name || "Tower Builder",
          optIn: true,
          sandboxMode: state.sandboxMode,
          visitSession: Boolean(state.visitSession),
          towerJson,
          metrics: {
            population: inputs.population,
            efficiency: inputs.efficiency,
            netCashflow: inputs.netCashflow,
            avgLiftWaitSec: inputs.avgLiftWaitSec,
            dailyShoppers: inputs.dailyShoppers,
            dailyWorkers: inputs.dailyWorkers,
            hotelScore: inputs.hotelScore,
            mallScore: inputs.mallScore,
            scenariosCompleted: inputs.scenariosCompleted,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        entries?: PublicLeaderboardEntry[];
        rank?: number;
        entry?: PublicLeaderboardEntry;
        error?: string;
      };
      if (!res.ok) {
        setStatusMsg({
          kind: "err",
          text: data.error || (zh ? "提交失敗，請檢查條件。" : "Submission rejected."),
        });
        return;
      }
      if (Array.isArray(data.entries)) setEntries(data.entries);
      setStatusMsg({
        kind: "ok",
        text: zh
          ? `提交成功！目前排名 #${data.rank ?? "-"}（${(data.entry?.score ?? 0).toLocaleString()} 分）。`
          : `Submitted! Current rank #${data.rank ?? "-"} (${(data.entry?.score ?? 0).toLocaleString()} pts).`,
      });
    } catch {
      setStatusMsg({
        kind: "err",
        text: zh ? "網路錯誤，無法連線排行榜。" : "Network error contacting leaderboard.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async () => {
    if (!user) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/challenges/leaderboard?board=all", { method: "DELETE" });
      if (!res.ok) throw new Error();
      setLeaderboardPreferences({ optIn: false });
      await fetchBoard(boardId);
      setStatusMsg({
        kind: "ok",
        text: zh ? "已退出並清除您的所有公開排行紀錄。" : "Opted out and removed your leaderboard entries.",
      });
    } catch {
      setStatusMsg({
        kind: "err",
        text: zh ? "退出排行榜失敗。" : "Could not remove entries.",
      });
    } finally {
      setBusy(false);
    }
  };

  const run = challenges?.activeRun;
  const ineligible = boardId.startsWith("scenario:") && (run?.status !== "won" || boardId !== "scenario:" + run.scenarioId)
    ? zh ? "請先完成此情境，再於還原原有大樓前提交分數。" : "Win this scenario and submit before restoring your tower."
    : boardId.startsWith("weekly:") && (run?.kind !== "weekly" || run.status === "lost" || boardId !== "weekly:" + run.weekKey)
      ? zh ? "請先開始本週挑戰。" : "Start this week's challenge to submit a score."
      : null;
  const blockedReason = visitSession
    ? zh
      ? "參觀其他玩家大樓時無法提交排行。"
      : "Visited towers are excluded from competitive leaderboards."
    : sandboxMode
      ? zh
        ? "沙盒模式無法提交至全球排行榜。"
        : "Sandbox mode is excluded from competitive leaderboards."
      : !user
        ? zh
          ? "請先登入 Google 帳號以驗證並提交分數。"
          : "Sign in to submit scores."
        : !optIn
          ? zh
            ? "請先勾選上方「加入全球排行榜」授權。"
            : "Enable opt-in participation above before submitting."
          : ineligible;

  return (
    <div className="space-y-3">
      {/* Opt-in & Privacy Controls */}
      <section className="rounded-2xl border border-indigo-500/20 bg-indigo-50/60 p-3 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900">
                {zh ? "自願加入全球排行榜（隱私保護）" : "Opt-In Global Leaderboard (Privacy-Safe)"}
              </h3>
              <p className="text-[11px] font-medium text-slate-600">
                {zh
                  ? "絕不公開您的 Email 或帳號 ID。僅顯示您自訂的建築師暱稱與經伺服器驗證的非沙盒大樓分數。"
                  : "Emails and account IDs are never stored or exposed. Only your chosen handle and server-validated non-sandbox scores are shown."}
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-white/90 border border-slate-900/10 px-2 py-0.5 text-[10px] font-black text-slate-600">
            {storageBackend === "upstash_kv" ? "Cloud KV" : zh ? "本機儲存" : "Local Store"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 rounded-xl bg-white/90 border border-slate-900/10 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={optIn}
              onChange={handleToggleOptIn}
              className="accent-indigo-600 w-3.5 h-3.5"
            />
            {zh ? "我同意公開提交排行榜成績" : "Opt in to public leaderboard"}
          </label>

          <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
            <input
              type="text"
              maxLength={28}
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
              onBlur={handleSaveHandle}
              placeholder={zh ? "公開建築師暱稱（勿填 Email）" : "Public handle (no email)"}
              className="flex-1 rounded-xl bg-white border border-slate-900/15 px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500"
            />
            {!user ? (
              <a
                href="/api/auth/google"
                className={`toon-btn inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-black border ${
                  authConfigured
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-200 text-slate-600 border-slate-300 pointer-events-none"
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                {zh ? "登入" : "Sign In"}
              </a>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleWithdraw}
                title={zh ? "退出並刪除所有公開排行紀錄" : "Opt out and remove all your entries"}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {zh ? "清除紀錄" : "Withdraw"}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Board Picker & Submit Bar */}
      <div className="rounded-2xl border border-slate-900/10 bg-white/85 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-1 min-w-[220px]">
            <Globe className="w-4 h-4 text-sky-600 shrink-0" />
            <select
              value={boardId}
              onChange={(e) => setBoardId(e.target.value)}
              aria-label={zh ? "選擇排行榜" : "Select leaderboard"}
              className="flex-1 rounded-xl bg-slate-50 border border-slate-900/15 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 cursor-pointer"
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {zh ? b.zh : b.en}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void fetchBoard(boardId)}
              disabled={loading}
              aria-label={zh ? "重新整理" : "Refresh"}
              className="rounded-xl p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-900/10 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-black text-slate-600">
              {zh ? "預估積分：" : "Est. Score: "}
              <span className="text-indigo-700">{previewScore.toLocaleString()}</span>
            </span>
            <button
              type="button"
              disabled={Boolean(blockedReason) || busy}
              title={blockedReason ?? undefined}
              onClick={handleSubmitScore}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-black border ${
                !blockedReason && !busy
                  ? "toon-btn cursor-pointer bg-gradient-to-b from-emerald-500 to-emerald-600 text-white border-emerald-700/30"
                  : "bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed"
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              {zh ? "提交目前大樓" : "Submit Tower"}
            </button>
          </div>
        </div>

        {blockedReason && (
          <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-300/60 rounded-xl px-2.5 py-1.5">
            {blockedReason}
          </p>
        )}

        {statusMsg && (
          <p
            className={`text-[11px] font-bold rounded-xl px-2.5 py-1.5 border ${
              statusMsg.kind === "ok"
                ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                : "bg-rose-50 text-rose-800 border-rose-300"
            }`}
          >
            {statusMsg.text}
          </p>
        )}

        {/* Rankings Table */}
        {loading ? (
          <p className="text-xs font-semibold text-slate-500 py-6 text-center">
            {zh ? "載入排行榜中…" : "Loading rankings…"}
          </p>
        ) : entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center space-y-1">
            <Trophy className="w-6 h-6 text-amber-400 mx-auto" />
            <p className="text-xs font-extrabold text-slate-700">
              {zh ? "此榜單尚無紀錄，搶先登頂吧！" : "No entries yet on this board—claim #1!"}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-black uppercase tracking-wide text-slate-500">
                  <th className="py-1.5 pr-2">#</th>
                  <th className="py-1.5 pr-2">{zh ? "建築師" : "Builder"}</th>
                  <th className="py-1.5 px-2 text-right">{zh ? "積分" : "Score"}</th>
                  <th className="py-1.5 px-2 text-right">{zh ? "星等" : "Stars"}</th>
                  <th className="py-1.5 px-2 text-right">{zh ? "最高層" : "Floor"}</th>
                  <th className="py-1.5 px-2 text-right">{zh ? "人口" : "Pop"}</th>
                  <th className="py-1.5 pl-2 text-right">{zh ? "效率" : "Eff"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((row, idx) => (
                  <tr
                    key={`${row.id}-${idx}`}
                    className={row.isSelf ? "bg-indigo-50/80 font-extrabold" : "hover:bg-slate-50"}
                  >
                    <td className="py-2 pr-2 font-black text-slate-700">
                      {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                    </td>
                    <td className="py-2 pr-2 text-slate-900">
                      <span className="font-bold">{row.displayName}</span>
                      {row.isSelf && (
                        <span className="ml-1.5 rounded-full bg-indigo-600 text-white px-1.5 py-0.5 text-[9px] font-black">
                          {zh ? "你" : "You"}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right font-black text-indigo-700">
                      {row.score.toLocaleString()}
                    </td>
                    <td className="py-2 px-2 text-right text-amber-600 font-bold">{row.stars}★</td>
                    <td className="py-2 px-2 text-right text-slate-700 font-semibold">
                      {row.highestFloor}F
                    </td>
                    <td className="py-2 px-2 text-right text-slate-700 font-semibold">
                      {row.population}
                    </td>
                    <td className="py-2 pl-2 text-right text-emerald-700 font-bold">
                      {row.efficiency}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
