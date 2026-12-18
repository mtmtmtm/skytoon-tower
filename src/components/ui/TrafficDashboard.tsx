"use client";

import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  Briefcase,
  Car,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Flame,
  Home,
  ShoppingBag,
  Sparkles,
  Unlink,
  Users,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import {
  formatClock,
  formatFloorLabel,
  getRushPhase,
  LIFT_POLICY_INFO,
  MIN_FLOOR,
  ROOM_DEFS,
} from "@/game/constants";
import { formatMoney, getRushPhaseLabel, t } from "@/game/i18n";
import { useGameStore } from "@/store/useGameStore";

interface TimelineSegment {
  startHour: number;
  endHour: number;
  colorClass: string;
  labelKey: Parameters<typeof t>[1];
}

const TIMELINE_SEGMENTS: TimelineSegment[] = [
  { startHour: 0, endHour: 7.5, colorClass: "bg-slate-600/85", labelKey: "rushLateNight" },
  { startHour: 7.5, endHour: 10, colorClass: "bg-amber-400", labelKey: "rushMorning" },
  { startHour: 10, endHour: 11.5, colorClass: "bg-sky-400", labelKey: "rushMidday" },
  { startHour: 11.5, endHour: 13.5, colorClass: "bg-rose-400", labelKey: "rushLunch" },
  { startHour: 13.5, endHour: 17, colorClass: "bg-cyan-400", labelKey: "rushAfternoon" },
  { startHour: 17, endHour: 19.5, colorClass: "bg-violet-500", labelKey: "rushEvening" },
  { startHour: 19.5, endHour: 23, colorClass: "bg-indigo-600", labelKey: "rushNightlife" },
  { startHour: 23, endHour: 24, colorClass: "bg-slate-600/85", labelKey: "rushLateNight" },
];

function getEfficiencyRingStyle(grade: string) {
  switch (grade) {
    case "S":
      return "from-amber-300 via-yellow-300 to-amber-400 text-slate-950 ring-amber-400/50 shadow-[0_0_22px_rgba(251,191,36,0.5)]";
    case "A":
      return "from-emerald-300 via-teal-300 to-emerald-400 text-slate-950 ring-emerald-400/50 shadow-[0_0_22px_rgba(52,211,153,0.45)]";
    case "B":
      return "from-sky-300 via-cyan-300 to-sky-400 text-slate-950 ring-sky-400/50 shadow-[0_0_20px_rgba(56,189,248,0.4)]";
    case "C":
      return "from-orange-300 to-amber-400 text-slate-950 ring-orange-400/45 shadow-[0_0_18px_rgba(251,146,60,0.4)]";
    default:
      return "from-rose-400 to-red-500 text-white ring-rose-400/50 shadow-[0_0_20px_rgba(244,63,94,0.45)]";
  }
}

export function TrafficDashboard() {
  const showDashboard = useGameStore((s) => s.showDashboard);
  if (!showDashboard) return null;
  return <TrafficDashboardBody />;
}

function TrafficDashboardBody() {
  const timeMinutes = useGameStore((s) => s.timeMinutes);
  const stars = useGameStore((s) => s.stars);
  const metrics = useGameStore((s) => s.metrics);
  const telemetryHistory = useGameStore((s) => s.telemetryHistory);
  const contracts = useGameStore((s) => s.contracts);
  const vipInspection = useGameStore((s) => s.vipInspection);
  const lifts = useGameStore((s) => s.lifts);
  const rooms = useGameStore((s) => s.rooms);
  const people = useGameStore((s) => s.people);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const selected = useGameStore((s) => s.selected);
  const language = useGameStore((s) => s.language);

  const toggleDashboard = useGameStore((s) => s.toggleDashboard);
  const setSelected = useGameStore((s) => s.setSelected);
  const setTool = useGameStore((s) => s.setTool);
  const setActiveFloor = useGameStore((s) => s.setActiveFloor);
  const setCutawayEnabled = useGameStore((s) => s.setCutawayEnabled);
  const jumpToBottleneck = useGameStore((s) => s.jumpToBottleneck);
  const triggerFireDrill = useGameStore((s) => s.triggerFireDrill);

  const handleSelectVip = () => {
    const vip =
      (vipInspection.inspectorId
        ? people.find((p) => p.id === vipInspection.inspectorId)
        : undefined) ?? people.find((p) => p.isVipInspector || p.role === "vip");
    if (vip) {
      setActiveFloor(Math.round(vip.floor));
      setCutawayEnabled(true);
      setTool("select");
      setSelected({ kind: "person", id: vip.id });
    }
  };

  const handleJumpDisconnectedRoom = () => {
    const broken = rooms.find(
      (r) => !ROOM_DEFS[r.type].walkable && !r.connected,
    );
    if (broken) {
      setActiveFloor(broken.floor);
      setCutawayEnabled(true);
      setTool("select");
      setSelected({ kind: "room", id: broken.id });
    } else {
      jumpToBottleneck();
    }
  };

  const activeFireCount = rooms.filter((r) => r.onFire).length;
  const totalDirtyHotels = metrics.dirtyHotelCount + metrics.infestedHotelCount;
  const hasConnectedCathedral = rooms.some((r) => r.type === "cathedral" && r.connected);

  const handleJumpToFire = () => {
    if (metrics.activeFireFloor === null) return;
    setActiveFloor(metrics.activeFireFloor);
    setCutawayEnabled(true);
    setTool("select");
    if (metrics.activeFireRoomId) {
      setSelected({ kind: "room", id: metrics.activeFireRoomId });
    }
  };

  const handleJumpToDirtyHotel = () => {
    const dirtyHotel =
      rooms.find((r) => r.type === "hotel" && r.cleanliness === "infested") ??
      rooms.find((r) => r.type === "hotel" && r.cleanliness === "dirty");
    if (dirtyHotel) {
      setActiveFloor(dirtyHotel.floor);
      setCutawayEnabled(true);
      setTool("select");
      setSelected({ kind: "room", id: dirtyHotel.id });
    }
  };

  const rushPhase = getRushPhase(timeMinutes);
  const normalizedMin = ((timeMinutes % 1440) + 1440) % 1440;
  const markerPct = (normalizedMin / 1440) * 100;

  const parkingPct =
    metrics.parkingCapacity > 0
      ? Math.min(100, Math.round((metrics.parkedCars / metrics.parkingCapacity) * 100))
      : 0;

  let topFloor = 3;
  for (const r of rooms) {
    if (r.floor > topFloor) topFloor = r.floor;
  }
  for (const l of lifts) {
    if (l.maxFloor > topFloor) topFloor = l.maxFloor;
  }
  const floors: number[] = [];
  for (let f = topFloor; f >= MIN_FLOOR; f--) {
    floors.push(f);
  }

  return (
    <aside className="fixed top-16 md:top-[7.25rem] 2xl:top-[4.75rem] left-2 right-2 md:left-3 md:right-auto z-30 md:z-20 md:w-[340px] max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-9rem)] md:max-h-[calc(100dvh-18.5rem)] 2xl:max-h-[calc(100dvh-16rem)] pointer-events-auto toon-panel animate-studio-in bg-white/84 backdrop-blur-xl border border-slate-900/10 rounded-3xl flex flex-col overflow-hidden shadow-[0_18px_42px_-12px_rgba(15,23,42,0.24)]">
      {/* Executive Frosted Header */}
      <div className="px-4 py-3 bg-gradient-to-r from-indigo-600 via-indigo-500 to-sky-500 border-b border-white/15 flex items-center justify-between gap-2 text-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/18 backdrop-blur-md border border-white/25 flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <h2 className="font-extrabold text-sm tracking-tight truncate">
            {t(language, "dashboardTitle")}
          </h2>
        </div>
        <button
          type="button"
          onClick={toggleDashboard}
          aria-label={t(language, "close")}
          className="rounded-xl p-1.5 bg-white/18 hover:bg-white/30 border border-white/20 text-white shrink-0 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Analytics Studio Content */}
      <div className="p-3.5 space-y-3 overflow-y-auto text-xs text-slate-800">
        {/* VIP Inspection Active Banner */}
        {vipInspection.active && (
          <button
            type="button"
            onClick={handleSelectVip}
            title={t(language, "vipInspectingHint")}
            className="toon-btn w-full text-left rounded-2xl p-3 bg-gradient-to-r from-amber-200/90 via-yellow-100/90 to-amber-200/90 border border-amber-500/35 text-amber-950 space-y-1.5 shadow-sm cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-xs flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-amber-700 shrink-0" />
                <span>{t(language, "vipBannerTitle")}</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-900 text-amber-300 text-[10px] font-bold tabular-nums">
                {t(language, "vipTargetStar")} {vipInspection.targetStar}★
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
              <span>
                {t(language, "vipObservedWait")}:{" "}
                <strong
                  className={
                    vipInspection.observedWaitSec > vipInspection.maxWaitAllowed
                      ? "text-rose-700"
                      : "text-emerald-800"
                  }
                >
                  {vipInspection.observedWaitSec.toFixed(1)}s
                </strong>
              </span>
              <span>
                {t(language, "vipMaxWait")}: ≤ {vipInspection.maxWaitAllowed}s
              </span>
            </div>
          </button>
        )}

        {/* 0. Dark-Glass Efficiency Hero Card with Glowing Grade Ring */}
        <section className="relative bg-gradient-to-br from-slate-900/95 via-slate-900/92 to-indigo-950/95 text-white border border-white/12 rounded-2xl p-3.5 space-y-2.5 shadow-[0_14px_30px_-10px_rgba(15,23,42,0.5)] overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-full bg-gradient-to-br ring-4 font-black text-lg flex items-center justify-center shrink-0 ${getEfficiencyRingStyle(
                  metrics.efficiencyGrade,
                )}`}
              >
                {metrics.efficiencyGrade}
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-sky-300/90">
                  {t(language, "efficiencyGrade")}
                </div>
                <div className="font-black text-base tabular-nums leading-tight mt-0.5">
                  {metrics.efficiencyScore}%{" "}
                  <span className="text-slate-400 font-semibold">·</span>{" "}
                  {metrics.throughputPaxPerMin}{" "}
                  <span className="text-[10px] font-semibold text-slate-300">
                    {t(language, "paxPerHr")}
                  </span>
                </div>
              </div>
            </div>
            {(metrics.bottleneckFloor !== null || metrics.disconnectedRooms > 0) && (
              <button
                type="button"
                onClick={jumpToBottleneck}
                className="rounded-xl px-2.5 py-1.5 bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-[10px] font-bold shadow-sm shadow-rose-500/30 transition-all cursor-pointer"
              >
                {t(language, "jumpBottleneck")}
              </button>
            )}
          </div>

          {/* Clickable Disconnected Rooms Triage Row */}
          {metrics.disconnectedRooms > 0 && (
            <button
              type="button"
              onClick={handleJumpDisconnectedRoom}
              className="w-full rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 px-2.5 py-1.5 flex items-center justify-between text-[11px] font-bold text-amber-200 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Unlink className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>
                  {t(language, "disconnectedRoomsLabel")}:{" "}
                  <strong className="text-white tabular-nums">
                    {metrics.disconnectedRooms}
                  </strong>
                </span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[10px] font-extrabold">
                {t(language, "clickToFixRoom")}
              </span>
            </button>
          )}

          {/* Live SVG Sparkline: Wait Time (amber) & Throughput (cyan) */}
          {telemetryHistory.length >= 2 && (
            <div className="pt-2 border-t border-white/10">
              <div className="flex items-center justify-between text-[9.5px] font-semibold text-slate-300 mb-1.5">
                <span>{t(language, "telemetryTitle")}</span>
                <span className="flex items-center gap-2">
                  <span className="text-amber-300">● {t(language, "avgWait")}</span>
                  <span className="text-sky-300">● {t(language, "throughputRate")}</span>
                </span>
              </div>
              <svg viewBox="0 0 240 44" className="w-full h-11 overflow-visible">
                <polyline
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={telemetryHistory
                    .map((pt, i) => {
                      const x = (i / Math.max(1, telemetryHistory.length - 1)) * 240;
                      const y = 40 - Math.min(1, pt.avgWaitSec / 30) * 36;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(" ")}
                />
                <polyline
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={telemetryHistory
                    .map((pt, i) => {
                      const x = (i / Math.max(1, telemetryHistory.length - 1)) * 240;
                      const y = 40 - Math.min(1, pt.throughput / 60) * 36;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(" ")}
                />
              </svg>
            </div>
          )}
        </section>

        {/* SimTower Operations & Milestones */}
        <section className="bg-white/70 border border-slate-900/8 rounded-2xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[10px] uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-amber-500" />
              {t(language, "simTowerMilestones")}
            </span>
            <button
              type="button"
              onClick={() => triggerFireDrill()}
              disabled={activeFireCount > 0}
              title={
                activeFireCount > 0 ? t(language, "fireDrillActiveHint") : t(language, "fireDrillHint")
              }
              className={`rounded-full px-2.5 py-1 text-white text-[10px] font-bold flex items-center gap-1 transition-all ${
                activeFireCount > 0
                  ? "bg-slate-400 cursor-not-allowed opacity-65"
                  : "bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 shadow-xs cursor-pointer"
              }`}
            >
              <Flame className="w-3 h-3 fill-amber-200 text-amber-200" />
              <span>{t(language, "triggerFireDrillBtn")}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleJumpToFire}
              disabled={activeFireCount === 0}
              className={`rounded-xl border px-2.5 py-2 flex items-center justify-between text-left transition-all ${
                activeFireCount > 0
                  ? "bg-gradient-to-r from-rose-500 to-red-600 border-rose-400 text-white animate-pulse cursor-pointer shadow-sm"
                  : "bg-white/75 border-slate-900/8 text-slate-600 cursor-default"
              }`}
            >
              <span className="text-[10px] font-bold flex items-center gap-1.5">
                <Flame
                  className={`w-3.5 h-3.5 shrink-0 ${
                    activeFireCount > 0 ? "text-amber-200 fill-amber-200" : "text-slate-400"
                  }`}
                />
                {t(language, "activeFiresLabel")}
              </span>
              <span className="font-black text-sm tabular-nums">{activeFireCount}</span>
            </button>

            <button
              type="button"
              onClick={handleJumpToDirtyHotel}
              disabled={totalDirtyHotels === 0}
              className={`rounded-xl border px-2.5 py-2 flex items-center justify-between text-left transition-all ${
                metrics.infestedHotelCount > 0
                  ? "bg-rose-50/90 border-rose-500/30 text-rose-900 cursor-pointer"
                  : totalDirtyHotels > 0
                    ? "bg-amber-50/90 border-amber-500/30 text-amber-950 cursor-pointer"
                    : "bg-white/75 border-slate-900/8 text-slate-600 cursor-default"
              }`}
            >
              <span className="text-[10px] font-bold flex items-center gap-1.5">
                <Sparkles
                  className={`w-3.5 h-3.5 shrink-0 ${
                    metrics.infestedHotelCount > 0
                      ? "text-rose-600"
                      : totalDirtyHotels > 0
                        ? "text-amber-600"
                        : "text-emerald-500"
                  }`}
                />
                {t(language, "dirtyHotelsLabel")}
              </span>
              <span className="font-black text-sm tabular-nums">
                {totalDirtyHotels}
                {metrics.infestedHotelCount > 0 && (
                  <span className="ml-0.5 text-[10px] text-rose-700">
                    ({metrics.infestedHotelCount}!)
                  </span>
                )}
              </span>
            </button>
          </div>

          {/* TOWER Rating Milestone Row */}
          <div
            className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
              metrics.towerRating
                ? "bg-gradient-to-r from-amber-100/90 via-yellow-50/90 to-amber-100/90 border-amber-500/35 text-amber-950"
                : "bg-slate-900/4 border-slate-900/8 text-slate-700"
            }`}
          >
            <div className="min-w-0">
              <div className="font-extrabold text-[11px] flex items-center gap-1">
                <span>👑 {t(language, "towerRatingBadge")}</span>
              </div>
              <div className="text-[10px] font-medium opacity-80 truncate">
                {t(language, "towerRatingMilestoneHint")} ({stars}/5★
                {hasConnectedCathedral ? " · ✓" : ""})
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                metrics.towerRating
                  ? "bg-slate-900 text-amber-300"
                  : "bg-slate-900/10 text-slate-600"
              }`}
            >
              {metrics.towerRating
                ? t(language, "towerRatingUnlocked")
                : t(language, "towerRatingLocked")}
            </span>
          </div>
        </section>

        {/* Active Engineering Management Contracts */}
        {contracts.length > 0 && (
          <section className="bg-amber-50/55 border border-amber-500/20 rounded-2xl p-3 space-y-2">
            <div className="font-bold text-[10px] uppercase tracking-wider text-amber-900/75">
              {t(language, "contractsTitle")}
            </div>
            <div className="space-y-1.5">
              {contracts.map((c) => {
                const pct = Math.min(100, Math.floor((c.progress / Math.max(1, c.target)) * 100));
                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border px-2.5 py-2 ${
                      c.completed
                        ? "bg-emerald-50/85 border-emerald-500/25"
                        : "bg-white/80 border-slate-900/8"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 font-bold text-[11px]">
                      <span className="truncate">
                        {c.completed ? "✓ " : ""}
                        {language === "zh" ? c.titleZh : c.titleEn}
                        {!c.completed && (
                          <span className="ml-1.5 font-semibold tabular-nums text-slate-600">
                            {Math.floor(c.progress)}/{c.target}
                            {c.id !== "throughput_master" && (language === "zh" ? " 分鐘" : " min")}
                          </span>
                        )}
                      </span>
                      <span className="text-emerald-700 shrink-0 tabular-nums font-extrabold">
                        {c.completed ? t(language, "completed") : `+${formatMoney(c.reward)}`}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 leading-snug mt-0.5">
                      {language === "zh" ? c.descZh : c.descEn}
                    </div>
                    {!c.completed && (
                      <div className="mt-1.5 h-1.5 rounded-full bg-slate-900/8 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 1. Sleek 24h Rush-Hour Timeline with Live Pulsing Cursor */}
        <section className="bg-white/70 border border-slate-900/8 rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[10px] uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-500" />
              {t(language, "rushTimeline")}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-900 text-amber-300 font-bold text-[10px] tabular-nums">
              {formatClock(timeMinutes)} · {getRushPhaseLabel(language, rushPhase)}
            </span>
          </div>

          {/* 24h Segmented Bar with Live Pulsing Cursor */}
          <div className="relative pt-2.5 pb-1">
            <div className="h-3.5 w-full rounded-full border border-slate-900/12 overflow-hidden flex shadow-inner">
              {TIMELINE_SEGMENTS.map((seg, i) => {
                const widthPct = ((seg.endHour - seg.startHour) / 24) * 100;
                return (
                  <div
                    key={i}
                    style={{ width: `${widthPct}%` }}
                    className={`h-full ${seg.colorClass}`}
                    title={t(language, seg.labelKey)}
                  />
                );
              })}
            </div>

            {/* Live Pulsing Time Needle */}
            <div
              className="absolute top-0 bottom-0 -translate-x-1/2 pointer-events-none flex flex-col items-center"
              style={{ left: `${markerPct}%` }}
            >
              <span className="relative flex h-3 w-3 items-center justify-center">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-500 opacity-60" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white border-2 border-slate-900 shadow-sm" />
              </span>
              <div className="w-0.5 flex-1 bg-slate-900/90 rounded-full" />
            </div>
          </div>

          {/* Hour ticks + Rush Legend */}
          <div className="flex justify-between text-[9px] font-semibold text-slate-400 tabular-nums">
            <span>00:00</span>
            <span>06:00</span>
            <span>12:00</span>
            <span>18:00</span>
            <span>24:00</span>
          </div>
          <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] font-semibold text-slate-600">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              {t(language, "rushMorning")}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              {t(language, "rushLunch")}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-violet-500" />
              {t(language, "rushEvening")}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-indigo-600" />
              {t(language, "rushNightlife")}
            </span>
          </div>
        </section>

        {/* 2. People & Car Park Traffic */}
        <section className="bg-white/70 border border-slate-900/8 rounded-2xl p-3 space-y-2.5">
          <div className="font-bold text-[10px] uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-sky-500" />
            {t(language, "peopleAndParking")}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-2xl bg-sky-50/75 border border-sky-500/18 px-2 py-2 text-center">
              <Briefcase className="w-3.5 h-3.5 text-sky-600 mx-auto mb-0.5" />
              <div className="text-sm font-black text-slate-900 tabular-nums">
                {metrics.workers}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">{t(language, "workers")}</div>
            </div>
            <div className="rounded-2xl bg-emerald-50/75 border border-emerald-500/18 px-2 py-2 text-center">
              <Home className="w-3.5 h-3.5 text-emerald-600 mx-auto mb-0.5" />
              <div className="text-sm font-black text-slate-900 tabular-nums">
                {metrics.residents}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">
                {t(language, "residents")}
              </div>
            </div>
            <div className="rounded-2xl bg-pink-50/75 border border-pink-500/18 px-2 py-2 text-center">
              <ShoppingBag className="w-3.5 h-3.5 text-pink-600 mx-auto mb-0.5" />
              <div className="text-sm font-black text-slate-900 tabular-nums">
                {metrics.shoppers}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">
                {t(language, "shoppers")}
              </div>
            </div>
          </div>

          {/* Car Park Occupancy */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="flex items-center gap-1.5 text-slate-600">
                <Car className="w-3.5 h-3.5 text-indigo-500" />
                {t(language, "parkingOccupancy")}
              </span>
              <span className="tabular-nums font-extrabold text-slate-900">
                {metrics.parkedCars} / {metrics.parkingCapacity} ({parkingPct}%)
              </span>
            </div>
            <div className="h-2 bg-slate-900/8 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  parkingPct >= 90
                    ? "bg-gradient-to-r from-amber-400 to-orange-500"
                    : "bg-gradient-to-r from-indigo-500 to-sky-400"
                }`}
                style={{ width: `${parkingPct}%` }}
              />
            </div>
          </div>

          {/* Served vs Angry Leavers */}
          <div className="grid grid-cols-2 gap-1.5">
            <div className="rounded-xl bg-emerald-50/75 border border-emerald-500/20 px-2.5 py-2 flex items-center justify-between">
              <span className="text-[10px] font-bold text-emerald-900 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                {t(language, "servedToday")}
              </span>
              <span className="font-extrabold text-emerald-800 tabular-nums">
                {metrics.servedToday}
              </span>
            </div>
            <div
              className={`rounded-xl border px-2.5 py-2 flex items-center justify-between ${
                metrics.angryLeaversToday > 0
                  ? "bg-rose-50/85 border-rose-500/25"
                  : "bg-slate-900/4 border-slate-900/8"
              }`}
            >
              <span
                className={`text-[10px] font-bold flex items-center gap-1 ${
                  metrics.angryLeaversToday > 0 ? "text-rose-900" : "text-slate-600"
                }`}
              >
                <AlertTriangle
                  className={`w-3.5 h-3.5 shrink-0 ${
                    metrics.angryLeaversToday > 0 ? "text-rose-600" : "text-slate-400"
                  }`}
                />
                {t(language, "angryLeavers")}
              </span>
              <span
                className={`font-extrabold tabular-nums ${
                  metrics.angryLeaversToday > 0 ? "text-rose-700" : "text-slate-700"
                }`}
              >
                {metrics.angryLeaversToday}
              </span>
            </div>
          </div>
        </section>

        {/* 3. Lift Network Health */}
        <section className="bg-white/70 border border-slate-900/8 rounded-2xl p-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-amber-50/75 border border-amber-500/22 px-3 py-2">
              <div className="text-[10px] font-semibold text-amber-900/75">
                {t(language, "maxQueueLine")}
              </div>
              <strong className="text-lg font-black text-slate-900 tabular-nums">
                {metrics.maxQueueLength}
              </strong>
            </div>
            <div className="rounded-2xl bg-rose-50/75 border border-rose-500/22 px-3 py-2">
              <div className="text-[10px] font-semibold text-rose-900/75">
                {t(language, "leftBehindFull")}
              </div>
              <strong className="text-lg font-black text-slate-900 tabular-nums">
                {metrics.fullRejectionsToday}
              </strong>
            </div>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <span className="font-bold text-[10px] uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-500" />
              {t(language, "liftNetwork")}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-900/6 text-[10px] font-bold text-slate-600 tabular-nums">
              {lifts.length}
            </span>
          </div>

          {lifts.length === 0 ? (
            <p className="text-[11px] text-slate-500 bg-slate-900/4 rounded-xl p-2.5 text-center">
              {t(language, "noLiftsYet")}
            </p>
          ) : (
            <div className="space-y-1.5">
              <div className="text-[10px] text-slate-500">{t(language, "clickToInspect")}</div>
              {lifts.map((shaft) => {
                const waiting = people.filter(
                  (person) => person.state === "waiting_lift" && person.waitingShaftId === shaft.id,
                ).length;
                const policyInfo = LIFT_POLICY_INFO[shaft.policy];
                const isSelected = selected?.kind === "lift" && selected.id === shaft.id;
                const waitRatio = Math.min(1, shaft.avgWaitSec / 30);
                const waitBarColor =
                  shaft.avgWaitSec <= 12
                    ? "bg-gradient-to-r from-emerald-400 to-teal-500"
                    : shaft.avgWaitSec <= 20
                      ? "bg-gradient-to-r from-amber-400 to-orange-400"
                      : "bg-gradient-to-r from-rose-500 to-red-500";

                return (
                  <button
                    key={shaft.id}
                    type="button"
                    onClick={() => setSelected({ kind: "lift", id: shaft.id })}
                    className={`w-full text-left rounded-2xl border p-2.5 transition-all cursor-pointer ${
                      isSelected
                        ? "bg-indigo-50/90 border-indigo-500/40 ring-2 ring-indigo-500/20 shadow-xs"
                        : "bg-white/75 border-slate-900/8 hover:bg-white hover:border-indigo-500/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="font-extrabold text-slate-900 flex items-center gap-1.5 tabular-nums">
                        {shaft.type === "express" ? (
                          <Zap className="w-3.5 h-3.5 text-sky-500" />
                        ) : shaft.type === "service" ? (
                          <Wrench className="w-3.5 h-3.5 text-amber-600" />
                        ) : (
                          <ArrowUpDown className="w-3.5 h-3.5 text-amber-500" />
                        )}
                        ({shaft.col}, {shaft.row}) · {formatFloorLabel(shaft.minFloor)}–
                        {formatFloorLabel(shaft.maxFloor)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-900/6 text-[10px] font-bold text-slate-700 truncate max-w-[115px]">
                        {language === "zh" ? policyInfo.labelZh : policyInfo.labelEn}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 mb-1">
                      <span>
                        {t(language, "cabinLoad")} {shaft.car.passengerIds.length}/{shaft.car.capacity}
                      </span>
                      <span>
                        {t(language, "tripsToday")}:{" "}
                        <strong className="text-slate-900 tabular-nums">{shaft.tripsToday}</strong>
                      </span>
                      <span className="tabular-nums font-extrabold text-slate-900">
                        {shaft.avgWaitSec.toFixed(1)}s
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5 text-[10px] font-semibold text-slate-600">
                      <span>{t(language, "singleCarPerWell")}</span>
                      <span>
                        · {waiting} {t(language, "waitingQueue")}
                      </span>
                      {shaft.car.isFull && (
                        <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[9px] font-extrabold text-white">
                          {t(language, "fullBadgeShort")}
                        </span>
                      )}
                    </div>

                    <div className="h-1.5 bg-slate-900/8 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${waitBarColor}`}
                        style={{ width: `${Math.max(6, Math.round(waitRatio * 100))}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Clickable Floor Congestion Monitor */}
        <section className="bg-white/70 border border-slate-900/8 rounded-2xl p-3 space-y-1.5">
          <div className="font-bold text-[10px] uppercase tracking-wider text-slate-500">
            {t(language, "floorCongestion")}
          </div>
          <p className="text-[10px] text-slate-500">{t(language, "clickFloorToJump")}</p>

          <div className="max-h-44 overflow-y-auto pr-1 space-y-1">
            {floors.map((f) => {
              const st = metrics.floorStats[f];
              const waiting = st?.waitingCount ?? 0;
              const total = st?.peopleCount ?? 0;
              const cong = Math.max(0, Math.min(1, st?.congestion ?? 0));
              const barCls =
                cong >= 0.7
                  ? "bg-gradient-to-r from-rose-500 to-red-500"
                  : cong >= 0.35
                    ? "bg-gradient-to-r from-amber-400 to-orange-400"
                    : "bg-gradient-to-r from-emerald-400 to-teal-500";

              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setActiveFloor(f);
                    setCutawayEnabled(true);
                  }}
                  aria-pressed={activeFloor === f}
                  className={`w-full rounded-xl px-2 py-1.5 flex items-center gap-2 text-[11px] transition-colors cursor-pointer ${
                    activeFloor === f
                      ? "bg-indigo-500/12 ring-1 ring-indigo-500/25"
                      : "hover:bg-slate-900/5"
                  }`}
                >
                  <span className="w-7 text-right font-extrabold text-slate-700 tabular-nums shrink-0">
                    {formatFloorLabel(f)}
                  </span>
                  <div className="flex-1 h-2 bg-slate-900/8 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barCls}`}
                      style={{ width: `${Math.round(cong * 100)}%` }}
                    />
                  </div>
                  <span
                    className={`w-16 text-right font-bold tabular-nums shrink-0 ${
                      waiting > 0 ? "text-slate-900" : "text-slate-400"
                    }`}
                  >
                    {waiting > 0
                      ? `${waiting} ${t(language, "waitingQueue")}`
                      : `${total} · 0`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. Daily Cashflow Stat Tiles */}
        <section className="bg-emerald-50/55 border border-emerald-500/20 rounded-2xl p-3 space-y-2">
          <div className="font-bold text-[10px] uppercase tracking-wider text-emerald-900/75 flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-amber-500" />
            {t(language, "financialSummary")}
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="bg-white/80 rounded-xl border border-slate-900/8 p-2">
              <div className="text-[10px] font-semibold text-slate-500">{t(language, "income")}</div>
              <div className="font-extrabold text-emerald-700 tabular-nums mt-0.5">
                +{formatMoney(metrics.dailyIncome)}
              </div>
            </div>
            <div className="bg-white/80 rounded-xl border border-slate-900/8 p-2">
              <div className="text-[10px] font-semibold text-slate-500">{t(language, "expenses")}</div>
              <div className="font-extrabold text-rose-600 tabular-nums mt-0.5">
                -{formatMoney(metrics.dailyExpenses)}
              </div>
            </div>
            <div className="bg-white/80 rounded-xl border border-slate-900/8 p-2">
              <div className="text-[10px] font-semibold text-slate-500">{t(language, "netFlow")}</div>
              <div
                className={`font-extrabold tabular-nums mt-0.5 ${
                  metrics.netCashflow >= 0 ? "text-emerald-800" : "text-rose-700"
                }`}
              >
                {metrics.netCashflow >= 0 ? "+" : ""}
                {formatMoney(metrics.netCashflow)}
              </div>
            </div>
          </div>
        </section>
      </div>
    </aside>
  );
}
