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
  Home,
  ShoppingBag,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  formatClock,
  formatFloorLabel,
  getRushPhase,
  LIFT_POLICY_INFO,
  MIN_FLOOR,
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
  { startHour: 0, endHour: 7.5, colorClass: "bg-slate-600", labelKey: "rushLateNight" },
  { startHour: 7.5, endHour: 10, colorClass: "bg-amber-400", labelKey: "rushMorning" },
  { startHour: 10, endHour: 11.5, colorClass: "bg-sky-300", labelKey: "rushMidday" },
  { startHour: 11.5, endHour: 13.5, colorClass: "bg-rose-400", labelKey: "rushLunch" },
  { startHour: 13.5, endHour: 17, colorClass: "bg-cyan-300", labelKey: "rushAfternoon" },
  { startHour: 17, endHour: 19.5, colorClass: "bg-violet-500", labelKey: "rushEvening" },
  { startHour: 19.5, endHour: 23, colorClass: "bg-indigo-600", labelKey: "rushNightlife" },
  { startHour: 23, endHour: 24, colorClass: "bg-slate-600", labelKey: "rushLateNight" },
];

export function TrafficDashboard() {
  const showDashboard = useGameStore((s) => s.showDashboard);
  const timeMinutes = useGameStore((s) => s.timeMinutes);
  const metrics = useGameStore((s) => s.metrics);
  const lifts = useGameStore((s) => s.lifts);
  const rooms = useGameStore((s) => s.rooms);
  const people = useGameStore((s) => s.people);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const selected = useGameStore((s) => s.selected);
  const language = useGameStore((s) => s.language);

  const toggleDashboard = useGameStore((s) => s.toggleDashboard);
  const setSelected = useGameStore((s) => s.setSelected);
  const setActiveFloor = useGameStore((s) => s.setActiveFloor);
  const setCutawayEnabled = useGameStore((s) => s.setCutawayEnabled);

  if (!showDashboard) return null;

  const rushPhase = getRushPhase(timeMinutes);
  const normalizedMin = ((timeMinutes % 1440) + 1440) % 1440;
  const markerPct = (normalizedMin / 1440) * 100;

  const parkingPct =
    metrics.parkingCapacity > 0
      ? Math.min(100, Math.round((metrics.parkedCars / metrics.parkingCapacity) * 100))
      : 0;

  // Compute active floor span from highest built floor down to the lowest basement.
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
    <aside className="fixed top-20 left-3 z-20 w-80 sm:w-[340px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100vh-13.5rem)] pointer-events-auto toon-panel bg-[#fffdf7] rounded-2xl flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-indigo-500 to-sky-500 border-b-2 border-slate-800 flex items-center justify-between gap-2 text-white">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-xl bg-white/20 border-2 border-white/60 flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <h2 className="font-extrabold text-sm truncate">{t(language, "dashboardTitle")}</h2>
        </div>
        <button
          type="button"
          onClick={toggleDashboard}
          aria-label={t(language, "close")}
          className="toon-btn rounded-xl p-1 bg-white text-slate-900 hover:bg-slate-100 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Sections */}
      <div className="p-3 space-y-3 overflow-y-auto text-xs text-slate-800">
        {/* 1. Rush-Hour Timeline */}
        <section className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-[11px] uppercase tracking-wide text-slate-600 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              {t(language, "rushTimeline")}
            </span>
            <span className="px-1.5 py-0.5 rounded-lg bg-slate-900 text-amber-300 font-extrabold text-[10px] tabular-nums">
              {formatClock(timeMinutes)} · {getRushPhaseLabel(language, rushPhase)}
            </span>
          </div>

          {/* 24h Segmented Bar with Live Pin */}
          <div className="relative pt-2 pb-1">
            <div className="h-4 w-full rounded-lg border-2 border-slate-800 overflow-hidden flex">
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

            {/* Current Time Needle */}
            <div
              className="absolute top-0.5 bottom-0 -translate-x-1/2 pointer-events-none flex flex-col items-center"
              style={{ left: `${markerPct}%` }}
            >
              <div className="w-2.5 h-2.5 rounded-full bg-white border-2 border-slate-900 shadow-sm" />
              <div className="w-0.5 flex-1 bg-slate-900" />
            </div>
          </div>

          {/* Hour ticks + Rush Legend */}
          <div className="flex justify-between text-[9px] font-bold text-slate-400 tabular-nums">
            <span>00:00</span>
            <span>06:00</span>
            <span>12:00</span>
            <span>18:00</span>
            <span>24:00</span>
          </div>
          <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] font-bold text-slate-600">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 border border-slate-800" />
              {t(language, "rushMorning")}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-400 border border-slate-800" />
              {t(language, "rushLunch")}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-violet-500 border border-slate-800" />
              {t(language, "rushEvening")}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600 border border-slate-800" />
              {t(language, "rushNightlife")}
            </span>
          </div>
        </section>

        {/* 2. People & Car Park Traffic */}
        <section className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-2">
          <div className="font-extrabold text-[11px] uppercase tracking-wide text-slate-600 flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-sky-600" />
            {t(language, "peopleAndParking")}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-xl bg-sky-50 border border-sky-300 px-2 py-1.5 text-center">
              <Briefcase className="w-3.5 h-3.5 text-sky-700 mx-auto mb-0.5" />
              <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                {metrics.workers}
              </div>
              <div className="text-[10px] font-bold text-slate-600">{t(language, "workers")}</div>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-300 px-2 py-1.5 text-center">
              <Home className="w-3.5 h-3.5 text-emerald-700 mx-auto mb-0.5" />
              <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                {metrics.residents}
              </div>
              <div className="text-[10px] font-bold text-slate-600">
                {t(language, "residents")}
              </div>
            </div>
            <div className="rounded-xl bg-pink-50 border border-pink-300 px-2 py-1.5 text-center">
              <ShoppingBag className="w-3.5 h-3.5 text-pink-700 mx-auto mb-0.5" />
              <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                {metrics.shoppers}
              </div>
              <div className="text-[10px] font-bold text-slate-600">
                {t(language, "shoppers")}
              </div>
            </div>
          </div>

          {/* Car Park Occupancy */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="flex items-center gap-1 text-slate-700">
                <Car className="w-3.5 h-3.5 text-indigo-600" />
                {t(language, "parkingOccupancy")}
              </span>
              <span className="tabular-nums font-extrabold text-slate-900">
                {metrics.parkedCars} / {metrics.parkingCapacity} ({parkingPct}%)
              </span>
            </div>
            <div className="h-2 bg-slate-100 border border-slate-800/30 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  parkingPct >= 90 ? "bg-amber-400" : "bg-indigo-400"
                }`}
                style={{ width: `${parkingPct}%` }}
              />
            </div>
          </div>

          {/* Served vs Angry Leavers */}
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <div className="rounded-xl bg-emerald-50 border border-emerald-300 px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-[10px] font-bold text-emerald-900 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                {t(language, "servedToday")}
              </span>
              <span className="font-extrabold text-emerald-800 tabular-nums">
                {metrics.servedToday}
              </span>
            </div>
            <div
              className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between ${
                metrics.angryLeaversToday > 0
                  ? "bg-rose-50 border-rose-300"
                  : "bg-slate-50 border-slate-200"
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
        <section className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-amber-50 border border-amber-300 p-2">
              <div className="text-[10px] font-bold">{t(language, "maxQueueLine")}</div>
              <strong className="text-lg tabular-nums">{metrics.maxQueueLength}</strong>
            </div>
            <div className="rounded-lg bg-rose-50 border border-rose-300 p-2">
              <div className="text-[10px] font-bold">{t(language, "leftBehindFull")}</div>
              <strong className="text-lg tabular-nums">{metrics.fullRejectionsToday}</strong>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-[11px] uppercase tracking-wide text-slate-600 flex items-center gap-1">
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-600" />
              {t(language, "liftNetwork")}
            </span>
            <span className="text-[10px] font-bold text-slate-400">{lifts.length}</span>
          </div>

          {lifts.length === 0 ? (
            <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg p-2 text-center">
              {t(language, "noLiftsYet")}
            </p>
          ) : (
            <div className="space-y-1.5">
              <div className="text-[10px] text-slate-500">{t(language, "clickToInspect")}</div>
              {lifts.map((shaft) => {
                const waiting = people.filter((person) => person.state === "waiting_lift" && person.waitingShaftId === shaft.id).length;
                const policyInfo = LIFT_POLICY_INFO[shaft.policy];
                const isSelected = selected?.kind === "lift" && selected.id === shaft.id;
                const waitRatio = Math.min(1, shaft.avgWaitSec / 30);
                const waitBarColor =
                  shaft.avgWaitSec <= 12
                    ? "bg-emerald-400"
                    : shaft.avgWaitSec <= 20
                      ? "bg-amber-400"
                      : "bg-rose-500";

                return (
                  <button
                    key={shaft.id}
                    type="button"
                    onClick={() => setSelected({ kind: "lift", id: shaft.id })}
                    className={`w-full text-left rounded-xl border-2 p-2 transition-colors ${
                      isSelected
                        ? "bg-amber-100 border-slate-900"
                        : "bg-slate-50 border-slate-300 hover:bg-amber-50 hover:border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="font-extrabold text-slate-900 flex items-center gap-1">
                        {shaft.type === "express" ? (
                          <Zap className="w-3.5 h-3.5 text-sky-600" />
                        ) : (
                          <ArrowUpDown className="w-3.5 h-3.5 text-amber-600" />
                        )}
                        ({shaft.col}, {shaft.row}) · {formatFloorLabel(shaft.minFloor)}–
                        {formatFloorLabel(shaft.maxFloor)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-white border border-slate-800/30 text-[10px] font-extrabold text-slate-700 truncate max-w-[115px]">
                        {language === "zh" ? policyInfo.labelZh : policyInfo.labelEn}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 mb-1">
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

                    <div className="flex flex-wrap gap-1.5 mb-1 text-[10px] font-bold">
                      <span>{t(language, "singleCarPerWell")}</span>
                      <span>· {waiting} {t(language, "waitingQueue")}</span>
                      {shaft.car.isFull && <span className="rounded bg-rose-500 px-1 text-white">{t(language, "fullBadgeShort")}</span>}
                    </div>

                    <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${waitBarColor}`}
                        style={{ width: `${Math.max(6, Math.round(waitRatio * 100))}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Floor Congestion Monitor */}
        <section className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-1.5">
          <div className="font-extrabold text-[11px] uppercase tracking-wide text-slate-600">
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
                cong >= 0.7 ? "bg-rose-500" : cong >= 0.35 ? "bg-amber-400" : "bg-emerald-400";

              return (
                <button key={f} type="button" onClick={() => { setActiveFloor(f); setCutawayEnabled(true); }} aria-pressed={activeFloor === f} className={`w-full rounded-lg px-1 py-1 flex items-center gap-2 text-[11px] ${activeFloor === f ? "bg-amber-100" : "hover:bg-sky-50"}`}>
                  <span className="w-7 text-right font-extrabold text-slate-700 tabular-nums shrink-0">
                    {formatFloorLabel(f)}
                  </span>
                  <div className="flex-1 h-2.5 bg-slate-100 border border-slate-800/20 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${barCls}`}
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

        {/* 5. Financial Summary */}
        <section className="bg-emerald-50 border-2 border-slate-800 rounded-xl p-2.5 space-y-1.5">
          <div className="font-extrabold text-[11px] uppercase tracking-wide text-slate-700 flex items-center gap-1">
            <Coins className="w-3.5 h-3.5 text-amber-500" />
            {t(language, "financialSummary")}
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="bg-white rounded-lg border border-slate-800/20 p-1.5">
              <div className="text-[10px] font-bold text-slate-500">{t(language, "income")}</div>
              <div className="font-extrabold text-emerald-700 tabular-nums">
                +{formatMoney(metrics.dailyIncome)}
              </div>
            </div>
            <div className="bg-white rounded-lg border border-slate-800/20 p-1.5">
              <div className="text-[10px] font-bold text-slate-500">{t(language, "expenses")}</div>
              <div className="font-extrabold text-rose-700 tabular-nums">
                -{formatMoney(metrics.dailyExpenses)}
              </div>
            </div>
            <div className="bg-white rounded-lg border border-slate-800/20 p-1.5">
              <div className="text-[10px] font-bold text-slate-500">{t(language, "netFlow")}</div>
              <div
                className={`font-extrabold tabular-nums ${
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
