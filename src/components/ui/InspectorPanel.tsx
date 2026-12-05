"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Car,
  Clock,
  Coins,
  Plus,
  Smile,
  Sparkles,
  Trash2,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  formatFloorLabel,
  getMaxUnlockedFloor,
  LIFT_DEFS,
  LIFT_POLICY_INFO,
  MIN_FLOOR,
  ROOM_DEFS,
} from "@/game/constants";
import { formatMoney, t } from "@/game/i18n";
import type { LiftPolicy } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

const LIFT_POLICIES: LiftPolicy[] = ["balanced", "up_peak", "down_peak", "express_mall"];

export function InspectorPanel() {
  const selected = useGameStore((s) => s.selected);
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);
  const funds = useGameStore((s) => s.funds);
  const stars = useGameStore((s) => s.stars);
  const sandboxMode = useGameStore((s) => s.sandboxMode);
  const language = useGameStore((s) => s.language);

  const setSelected = useGameStore((s) => s.setSelected);
  const demolishAt = useGameStore((s) => s.demolishAt);
  const setLiftPolicy = useGameStore((s) => s.setLiftPolicy);
  const addLiftCar = useGameStore((s) => s.addLiftCar);
  const extendLiftShaft = useGameStore((s) => s.extendLiftShaft);

  if (!selected) return null;

  if (selected.kind === "room") {
    const room = rooms.find((r) => r.id === selected.id);
    if (!room) return null;

    const def = ROOM_DEFS[room.type];
    const roomLabel = language === "zh" ? def.labelZh : def.labelEn;
    const roomDesc = language === "zh" ? def.descZh : def.descEn;
    const occRatio = room.capacity > 0 ? Math.min(1, room.occupants / room.capacity) : 0;
    const satRounded = Math.round(room.satisfaction);
    const netDaily = room.dailyRevenue - def.dailyUpkeep;
    const colSpan =
      room.width > 1
        ? `C${room.col + 1}–C${room.col + room.width}`
        : `C${room.col + 1}`;

    return (
      <aside className="fixed top-20 right-3 z-20 w-80 max-h-[calc(100vh-13.5rem)] pointer-events-auto toon-panel bg-[#fffdf7] rounded-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div
          className="px-3.5 py-2.5 border-b-2 border-slate-800 flex items-center justify-between gap-2"
          style={{ backgroundColor: def.color }}
        >
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700/80">
              {t(language, "inspectorTitleRoom")}
            </div>
            <h2 className="font-extrabold text-base text-slate-900 truncate">{roomLabel}</h2>
          </div>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="toon-btn rounded-xl p-1 bg-white text-slate-800 hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 space-y-3 overflow-y-auto text-xs text-slate-800">
          {/* Location & Style Variant Badges */}
          <div className="flex items-center justify-between gap-2">
            <span className="px-2 py-1 rounded-xl bg-slate-800 text-white font-extrabold tabular-nums">
              {formatFloorLabel(room.floor)} · {colSpan}
            </span>
            <span className="px-2 py-1 rounded-xl bg-amber-100 border border-slate-800/30 font-bold text-slate-800 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-600" />
              {t(language, "styleVariant")} #{room.variant + 1}
            </span>
          </div>

          <p className="text-[11px] text-slate-600 leading-snug">{roomDesc}</p>

          {/* Occupancy Bar */}
          <div className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-1.5">
            <div className="flex items-center justify-between font-extrabold">
              <span className="flex items-center gap-1 text-slate-700">
                {room.type === "carpark" ? (
                  <Car className="w-3.5 h-3.5 text-sky-600" />
                ) : (
                  <Users className="w-3.5 h-3.5 text-sky-600" />
                )}
                {room.type === "carpark" ? t(language, "parkedSlots") : t(language, "occupancy")}
              </span>
              <span className="tabular-nums text-slate-900">
                {room.occupants} / {room.capacity}
              </span>
            </div>
            <div className="h-2.5 bg-slate-100 border border-slate-800/30 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-300"
                style={{ width: `${Math.round(occRatio * 100)}%` }}
              />
            </div>
          </div>

          {/* Satisfaction Gauge */}
          <div className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-1.5">
            <div className="flex items-center justify-between font-extrabold">
              <span className="flex items-center gap-1 text-slate-700">
                <Smile className="w-3.5 h-3.5 text-emerald-600" />
                {t(language, "satisfaction")}
              </span>
              <span
                className={`tabular-nums ${
                  satRounded >= 72
                    ? "text-emerald-700"
                    : satRounded >= 50
                      ? "text-amber-700"
                      : "text-rose-700"
                }`}
              >
                {satRounded}%
              </span>
            </div>
            <div className="h-2.5 bg-slate-100 border border-slate-800/30 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  satRounded >= 72
                    ? "bg-emerald-400"
                    : satRounded >= 50
                      ? "bg-amber-400"
                      : "bg-rose-400"
                }`}
                style={{ width: `${Math.max(0, Math.min(100, satRounded))}%` }}
              />
            </div>
          </div>

          {/* Financials */}
          <div className="bg-emerald-50/70 border-2 border-slate-800 rounded-xl p-2.5 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-bold flex items-center gap-1">
                <Coins className="w-3.5 h-3.5 text-amber-500" />
                {t(language, "dailyRevenue")}
              </span>
              <span className="font-extrabold text-emerald-700 tabular-nums">
                +{formatMoney(room.dailyRevenue)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-bold">{t(language, "dailyUpkeep")}</span>
              <span className="font-extrabold text-rose-700 tabular-nums">
                -{formatMoney(def.dailyUpkeep)}
              </span>
            </div>
            <div className="pt-1 border-t border-slate-300 flex items-center justify-between font-extrabold">
              <span>{t(language, "netDaily")}</span>
              <span
                className={`tabular-nums ${netDaily >= 0 ? "text-emerald-800" : "text-rose-700"}`}
              >
                {netDaily >= 0 ? "+" : ""}
                {formatMoney(netDaily)}
              </span>
            </div>
          </div>

          {/* Demolish Action */}
          <button
            type="button"
            onClick={() => {
              demolishAt(room.floor, room.col);
              setSelected(null);
            }}
            className="toon-btn w-full rounded-xl py-2 bg-rose-400 hover:bg-rose-500 text-white font-extrabold flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t(language, "demolishBtn")}</span>
          </button>
        </div>
      </aside>
    );
  }

  // Lift Shaft Inspector
  const lift = lifts.find((l) => l.id === selected.id);
  if (!lift) return null;

  const liftDef = LIFT_DEFS[lift.type];
  const liftTitle = language === "zh" ? liftDef.labelZh : liftDef.labelEn;
  const maxUnlockedFloor = getMaxUnlockedFloor(stars, sandboxMode);

  const canAddCar =
    lift.cars.length < liftDef.maxCars && (sandboxMode || funds >= liftDef.addCarCost);
  const canExtendUp =
    lift.maxFloor < maxUnlockedFloor && (sandboxMode || funds >= liftDef.extendCost);
  const canExtendDown =
    lift.minFloor > MIN_FLOOR && (sandboxMode || funds >= liftDef.extendCost);

  const waitColor =
    lift.avgWaitSec <= 12
      ? "text-emerald-700"
      : lift.avgWaitSec <= 20
        ? "text-amber-700"
        : "text-rose-700";

  return (
    <aside className="fixed top-20 right-3 z-20 w-84 max-w-[calc(100vw-1.5rem)] max-h-[calc(100vh-13.5rem)] pointer-events-auto toon-panel bg-[#fffdf7] rounded-2xl flex flex-col overflow-hidden">
      {/* Header */}
      <div
        className="px-3.5 py-2.5 border-b-2 border-slate-800 flex items-center justify-between gap-2"
        style={{ backgroundColor: liftDef.color }}
      >
        <div className="min-w-0 flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-white/90 border-2 border-slate-800 flex items-center justify-center shrink-0">
            {lift.type === "express" ? (
              <Zap className="w-4 h-4 text-sky-600" />
            ) : (
              <ArrowUpDown className="w-4 h-4 text-amber-600" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800/80">
              {t(language, "inspectorTitleLift")} · C{lift.col + 1}
            </div>
            <h2 className="font-extrabold text-sm text-slate-950 truncate">{liftTitle}</h2>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="toon-btn rounded-xl p-1 bg-white text-slate-800 hover:bg-slate-100 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-3 space-y-3 overflow-y-auto text-xs text-slate-800">
        {/* Live Telemetry Grid */}
        <div className="grid grid-cols-2 gap-1.5">
          <div className="bg-white border-2 border-slate-800 rounded-xl px-2.5 py-1.5">
            <div className="text-[10px] font-bold text-slate-500">
              {t(language, "servedSpan")}
            </div>
            <div className="font-extrabold text-sm text-slate-900 tabular-nums">
              {formatFloorLabel(lift.minFloor)} → {formatFloorLabel(lift.maxFloor)}
            </div>
          </div>
          <div className="bg-white border-2 border-slate-800 rounded-xl px-2.5 py-1.5">
            <div className="text-[10px] font-bold text-slate-500">
              {t(language, "carsInShaft")}
            </div>
            <div className="font-extrabold text-sm text-slate-900 tabular-nums">
              {lift.cars.length} / {liftDef.maxCars}
            </div>
          </div>
          <div className="bg-white border-2 border-slate-800 rounded-xl px-2.5 py-1.5">
            <div className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {t(language, "avgWait")}
            </div>
            <div className={`font-extrabold text-sm tabular-nums ${waitColor}`}>
              {lift.avgWaitSec.toFixed(1)}s
            </div>
          </div>
          <div className="bg-white border-2 border-slate-800 rounded-xl px-2.5 py-1.5">
            <div className="text-[10px] font-bold text-slate-500">
              {t(language, "tripsToday")}
            </div>
            <div className="font-extrabold text-sm text-indigo-700 tabular-nums">
              {lift.tripsToday}
            </div>
          </div>
        </div>

        {lift.type === "express" && (
          <div className="bg-sky-50 border border-sky-300 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-sky-900">
            {t(language, "expressStopsNote")}
          </div>
        )}

        {/* Dispatch Policy Selector */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
            {t(language, "dispatchPolicy")}
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {LIFT_POLICIES.map((pol) => {
              const info = LIFT_POLICY_INFO[pol];
              const isSelected = lift.policy === pol;
              return (
                <button
                  key={pol}
                  type="button"
                  onClick={() => setLiftPolicy(lift.id, pol)}
                  className={`toon-btn rounded-xl px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? "bg-amber-300 text-slate-950"
                      : "bg-white text-slate-800 hover:bg-amber-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-extrabold text-xs">
                      {language === "zh" ? info.labelZh : info.labelEn}
                    </span>
                    {isSelected && (
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-900 text-amber-300 text-[9px] font-extrabold uppercase">
                        ON
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-700 mt-0.5 leading-snug">
                    {language === "zh" ? info.hintZh : info.hintEn}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Shaft Upgrade Actions */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
            {t(language, "upgrades")}
          </div>

          <button
            type="button"
            disabled={!canAddCar}
            onClick={() => addLiftCar(lift.id)}
            className={`toon-btn w-full rounded-xl px-3 py-2 font-extrabold flex items-center justify-between ${
              canAddCar
                ? "bg-emerald-300 hover:bg-emerald-400 text-slate-950"
                : "bg-slate-200 text-slate-500 cursor-not-allowed opacity-70"
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              {lift.cars.length >= liftDef.maxCars
                ? t(language, "maxCarsReached")
                : t(language, "addLiftCar")}
            </span>
            {lift.cars.length < liftDef.maxCars && (
              <span className="tabular-nums text-[11px]">
                {sandboxMode ? t(language, "free") : formatMoney(liftDef.addCarCost)}
              </span>
            )}
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!canExtendUp}
              onClick={() => extendLiftShaft(lift.id, "up")}
              className={`toon-btn rounded-xl px-2 py-1.5 font-extrabold flex flex-col items-center ${
                canExtendUp
                  ? "bg-sky-200 hover:bg-sky-300 text-slate-950"
                  : "bg-slate-200 text-slate-500 cursor-not-allowed opacity-70"
              }`}
            >
              <span className="flex items-center gap-1 text-[11px]">
                <ArrowUp className="w-3.5 h-3.5" />
                {t(language, "extendUp")}
              </span>
              <span className="text-[10px] tabular-nums opacity-80">
                {sandboxMode ? t(language, "free") : formatMoney(liftDef.extendCost)}
              </span>
            </button>

            <button
              type="button"
              disabled={!canExtendDown}
              onClick={() => extendLiftShaft(lift.id, "down")}
              className={`toon-btn rounded-xl px-2 py-1.5 font-extrabold flex flex-col items-center ${
                canExtendDown
                  ? "bg-sky-200 hover:bg-sky-300 text-slate-950"
                  : "bg-slate-200 text-slate-500 cursor-not-allowed opacity-70"
              }`}
            >
              <span className="flex items-center gap-1 text-[11px]">
                <ArrowDown className="w-3.5 h-3.5" />
                {t(language, "extendDown")}
              </span>
              <span className="text-[10px] tabular-nums opacity-80">
                {sandboxMode ? t(language, "free") : formatMoney(liftDef.extendCost)}
              </span>
            </button>
          </div>
        </div>

        {/* Individual Cabin Mini-List */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
            {t(language, "cabinStatus")}
          </div>
          <div className="space-y-1">
            {lift.cars.map((car, idx) => {
              const dirSymbol = car.direction > 0 ? "↑" : car.direction < 0 ? "↓" : "•";
              const stateBadge =
                car.state === "moving"
                  ? { label: t(language, "stateMoving"), cls: "bg-sky-200 text-sky-900" }
                  : car.state === "doors_open"
                    ? { label: t(language, "stateDoorsOpen"), cls: "bg-emerald-200 text-emerald-900" }
                    : { label: t(language, "stateIdle"), cls: "bg-slate-200 text-slate-700" };

              return (
                <div
                  key={car.id}
                  className="bg-white border-2 border-slate-800 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <span className="text-slate-900">
                      {t(language, "cabinLabel")} #{idx + 1}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-slate-800 text-white text-[10px] tabular-nums">
                      {formatFloorLabel(Math.round(car.currentFloor))} {dirSymbol}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-700 tabular-nums flex items-center gap-0.5">
                      <Users className="w-3 h-3 text-slate-500" />
                      {car.passengerIds.length}/{car.capacity}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${stateBadge.cls}`}
                    >
                      {stateBadge.label}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Demolish Shaft */}
        <button
          type="button"
          onClick={() => {
            demolishAt(lift.minFloor, lift.col);
            setSelected(null);
          }}
          className="toon-btn w-full rounded-xl py-1.5 bg-rose-400 hover:bg-rose-500 text-white font-extrabold flex items-center justify-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{t(language, "demolishBtn")}</span>
        </button>
      </div>
    </aside>
  );
}
