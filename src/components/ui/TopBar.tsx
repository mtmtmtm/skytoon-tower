"use client";

import { useEffect, useRef, useState } from "react";
import {
  BriefcaseBusiness,
  AlertTriangle,
  BarChart3,
  Building2,
  Camera,
  Car,
  Check,
  ChevronDown,
  Clock,
  Cloud,
  Coffee,
  Coins,
  Crown,
  FastForward,
  Flame,
  FlaskConical,
  Frown,
  Globe2,
  HelpCircle,
  Infinity as InfinityIcon,
  Languages,
  Layers,
  LogIn,
  Meh,
  Menu,
  Pause,
  Play,
  Save,
  Smile,
  Sparkles,
  Star,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  FIRE_HELICOPTER_COST,
  formatClock,
  formatDayOfWeek,
  formatFloorLabel,
  getRushPhase,
  STAR_REQUIREMENTS,
} from "@/game/constants";
import {
  formatCompactMoney,
  formatMoney,
  formatYearQuarterLabel,
  getRushPhaseLabel,
  getSeasonIcon,
  getSeasonLabel,
  t,
} from "@/game/i18n";
import { EXAMPLE_TOWERS } from "@/game/presets";
import { rememberGuestTower } from "@/lib/guestTower";
import type { RushPhase, Season, WeatherType } from "@/game/types";
import { useAuthStore } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { AudioMixer } from "./AudioMixer";

const WEATHER_PILL_META: Record<
  WeatherType,
  { icon: string; labelKey: "weatherSunny" | "weatherRainy" | "weatherHeatwave"; hintKey: "weatherSunnyHint" | "weatherRainyHint" | "weatherHeatwaveHint"; cls: string }
> = {
  sunny: {
    icon: "☀️",
    labelKey: "weatherSunny",
    hintKey: "weatherSunnyHint",
    cls: "bg-amber-100 text-amber-950 border-amber-400",
  },
  rainy: {
    icon: "🌧️",
    labelKey: "weatherRainy",
    hintKey: "weatherRainyHint",
    cls: "bg-sky-200 text-sky-950 border-sky-600",
  },
  heatwave: {
    icon: "🔥",
    labelKey: "weatherHeatwave",
    hintKey: "weatherHeatwaveHint",
    cls: "bg-rose-200 text-rose-950 border-rose-600",
  },
};

export interface TopBarProps {
  onOpenManagement?: () => void;
  onOpenShare?: () => void;
  onOpenVisitGallery?: () => void;
  onOpenStrategyHub?: (tab?: "tech" | "museum" | "marketing" | "rating") => void;
}

const SEASON_PILL_STYLES: Record<Season, string> = {
  spring: "bg-pink-100 text-pink-950 border-pink-400",
  summer: "bg-amber-100 text-amber-950 border-amber-400",
  autumn: "bg-orange-100 text-orange-950 border-orange-400",
  winter: "bg-sky-100 text-sky-950 border-sky-400",
};

const RUSH_BADGE_STYLES: Record<RushPhase, string> = {
  late_night: "bg-slate-700 text-sky-100",
  morning_rush: "bg-amber-400 text-slate-900",
  midday: "bg-sky-300 text-slate-900",
  lunch_rush: "bg-rose-400 text-white",
  afternoon: "bg-cyan-300 text-slate-900",
  evening_rush: "bg-violet-500 text-white",
  nightlife: "bg-indigo-600 text-amber-200",
};

export function TopBar({ onOpenManagement, onOpenShare, onOpenVisitGallery, onOpenStrategyHub }: TopBarProps = {}) {
  const funds = useGameStore((s) => s.funds);
  const day = useGameStore((s) => s.day);
  const challenge = useGameStore(s => s.challenges.activeRun);
  const timeMinutes = useGameStore((s) => s.timeMinutes);
  const speed = useGameStore((s) => s.speed);
  const stars = useGameStore((s) => s.stars);
  const sandboxMode = useGameStore((s) => s.sandboxMode);
  const researchPoints = useGameStore((s) => s.researchPoints);
  const activeExpedition = useGameStore((s) => s.activeExpedition);
  const unlockedTechs = useGameStore((s) => s.unlockedTechs);
  const towerRatingScore = useGameStore((s) => s.towerRatingScore);
  const earnedAwards = useGameStore((s) => s.earnedAwards);
  const rooms = useGameStore((s) => s.rooms);
  const people = useGameStore((s) => s.people);
  const metrics = useGameStore((s) => s.metrics);
  const vipInspection = useGameStore((s) => s.vipInspection);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);
  const language = useGameStore((s) => s.language);
  const muted = useGameStore((s) => s.muted);
  const showDashboard = useGameStore((s) => s.showDashboard);

  const setSpeed = useGameStore((s) => s.setSpeed);
  const authUser = useAuthStore((s) => s.user);
  const authConfigured = useAuthStore((s) => s.authConfigured);
  const setShowCoffeeModal = useAuthStore((s) => s.setShowCoffeeModal);
  const setPreferredSaveTab = useAuthStore((s) => s.setPreferredSaveTab);
  const toggleCutaway = useGameStore((s) => s.toggleCutaway);
  const setCutawayEnabled = useGameStore((s) => s.setCutawayEnabled);
  const setActiveFloor = useGameStore((s) => s.setActiveFloor);
  const setSelected = useGameStore((s) => s.setSelected);
  const setTool = useGameStore((s) => s.setTool);
  const toggleDashboard = useGameStore((s) => s.toggleDashboard);
  const jumpToBottleneck = useGameStore((s) => s.jumpToBottleneck);
  const triggerVipInspection = useGameStore((s) => s.triggerVipInspection);
  const callFireHelicopter = useGameStore((s) => s.callFireHelicopter);
  const toggleSandbox = useGameStore((s) => s.toggleSandbox);
  const setShowSaveModal = useGameStore((s) => s.setShowSaveModal);
  const loadDemoTower = useGameStore((s) => s.loadDemoTower);
  const loadExampleTower = useGameStore((s) => s.loadExampleTower);
  const startFreshTower = useGameStore((s) => s.startFreshTower);
  const visitSession = useGameStore((s) => s.visitSession);
  const exitVisitTower = useGameStore((s) => s.exitVisitTower);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const setLanguage = useGameStore((s) => s.setLanguage);
  const setShowHelp = useGameStore((s) => s.setShowHelp);

  const [starPopoverOpen, setStarPopoverOpen] = useState(false);
  const [towerMenuOpen, setTowerMenuOpen] = useState(false);
  const [audioPopoverOpen, setAudioPopoverOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const starRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!towerMenuOpen && !starPopoverOpen && !audioPopoverOpen && !mobileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (towerMenuOpen && menuRef.current && !menuRef.current.contains(target)) {
        setTowerMenuOpen(false);
      }
      if (starPopoverOpen && starRef.current && !starRef.current.contains(target)) {
        setStarPopoverOpen(false);
      }
      if (audioPopoverOpen && audioRef.current && !audioRef.current.contains(target)) {
        setAudioPopoverOpen(false);
      }
      if (mobileMenuOpen && mobileMenuRef.current && !mobileMenuRef.current.contains(target)) {
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTowerMenuOpen(false);
        setStarPopoverOpen(false);
        setAudioPopoverOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [towerMenuOpen, starPopoverOpen, audioPopoverOpen, mobileMenuOpen]);

  const cycleMobileSpeed = () => {
    const next: 0 | 1 | 2 | 4 = speed === 0 ? 1 : speed === 1 ? 2 : speed === 2 ? 4 : 0;
    setSpeed(next);
  };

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

  const rushPhase = getRushPhase(timeMinutes);
  const nextStarReq = STAR_REQUIREMENTS.find((r) => r.star === stars + 1) ?? null;

  const hasCarPark = rooms.some((r) => r.type === "carpark");
  const hasMall = rooms.some((r) => r.type === "mall" || r.type === "foodcourt");
  const hasCommercial = rooms.some((r) => r.type === "commercial");
  const hasResidential = rooms.some((r) => r.type === "residential");

  const satRounded = Math.round(metrics.avgSatisfaction);
  const satTone =
    satRounded >= 72
      ? "bg-emerald-100 text-emerald-800 border-emerald-700/30"
      : satRounded >= 50
        ? "bg-amber-100 text-amber-800 border-amber-700/30"
        : "bg-rose-100 text-rose-800 border-rose-700/30";

  const waitTone =
    metrics.avgLiftWaitSec <= 12
      ? "bg-emerald-100 text-emerald-800 border-emerald-700/30"
      : metrics.avgLiftWaitSec <= 20
        ? "bg-amber-100 text-amber-800 border-amber-700/30"
        : "bg-rose-100 text-rose-800 border-rose-700/30";

  const hasQueuePressure = metrics.maxQueueLength >= 3 || metrics.fullRejectionsToday > 0;
  const totalWaitingNow = Object.values(metrics.floorStats).reduce(
    (sum, st) => sum + (st?.waitingCount ?? 0),
    0
  );

  const netPrefix = metrics.netCashflow >= 0 ? "+" : "";
  const dayLabel =
    language === "zh" ? `${t(language, "dayPrefix")}${day}日` : `${t(language, "dayPrefix")} ${day}`;
  const dayOfWeekLabel = formatDayOfWeek(day, language);
  const canAffordFireCopter = sandboxMode || funds >= FIRE_HELICOPTER_COST;
  const burningRooms = rooms.filter((r) => r.onFire);
  const fireFloor = metrics.activeFireFloor ?? burningRooms[0]?.floor ?? null;
  const fireRoomId = metrics.activeFireRoomId ?? burningRooms[0]?.id ?? null;

  const handleJumpToFire = () => {
    if (fireFloor === null) return;
    setActiveFloor(fireFloor);
    setCutawayEnabled(true);
    setTool("select");
    if (fireRoomId) {
      setSelected({ kind: "room", id: fireRoomId });
    }
  };

  const handleJumpToVacant = () => {
    const vacantRoom = rooms.find((r) => r.vacant);
    if (!vacantRoom) return;
    setActiveFloor(vacantRoom.floor);
    setCutawayEnabled(true);
    setTool("select");
    setSelected({ kind: "room", id: vacantRoom.id });
  };

  const yearQuarterLabel = formatYearQuarterLabel(language, metrics.year, metrics.quarter);
  const seasonLabel = getSeasonLabel(language, metrics.season);
  const seasonIcon = getSeasonIcon(metrics.season);

  const ratingScore = Math.round(towerRatingScore ?? 0);
  const awardCount = earnedAwards?.length ?? 0;
  const ratingTone =
    ratingScore >= 700
      ? "bg-emerald-100 hover:bg-emerald-200 text-emerald-950 border-emerald-600/35"
      : ratingScore >= 450
        ? "bg-amber-100 hover:bg-amber-200 text-amber-950 border-amber-600/35"
        : "bg-rose-100 hover:bg-rose-200 text-rose-950 border-rose-600/35";
  const ratingIconTone =
    ratingScore >= 700
      ? "text-emerald-700"
      : ratingScore >= 450
        ? "text-amber-700"
        : "text-rose-700";

  return (
    <header className="fixed [anchor-name:--tower-toolbar] top-1.5 md:top-2.5 left-1.5 md:left-2.5 right-1.5 md:right-2.5 z-30 pointer-events-none flex flex-col gap-1.5 md:gap-2 safe-top safe-x">
      {visitSession && (
        <div className="pointer-events-auto glass-panel rounded-2xl px-3 py-2 flex items-center justify-between gap-2 border border-cyan-500/40 bg-cyan-50/95">
          <div className="min-w-0 text-[11px] md:text-xs font-extrabold text-cyan-950 truncate">
            {t(language, "visitBannerLabel")}: {visitSession.title}
            <span className="font-bold text-cyan-800/80"> · {visitSession.authorName}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              exitVisitTower();
              try {
                const url = new URL(window.location.href);
                url.searchParams.delete("visit");
                window.history.replaceState({}, "", url.pathname + url.search + url.hash);
              } catch {
                // ignore
              }
            }}
            className="toon-btn shrink-0 rounded-xl px-2.5 py-1 bg-white border border-cyan-700/30 text-cyan-950 text-[11px] font-black"
          >
            {t(language, "visitExitBtn")}
          </button>
        </div>
      )}
      {/* === COMPACT SINGLE-ROW IPHONE / MOBILE TOPBAR (< md) — leaves 85%+ of 3D tower unobstructed! === */}
      <div className="relative flex h-11 md:hidden items-center justify-between gap-1 pointer-events-auto glass-panel rounded-full px-2" ref={mobileMenuRef}>
        <div className="flex items-center gap-1.5 min-w-0">
          {/* Compact Star / TOWER pill */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={language === "zh" ? "大樓選單" : "Tower menu"}
            aria-expanded={mobileMenuOpen}
            className="px-1.5 py-0.5 rounded-xl bg-amber-200 border border-slate-800 text-slate-950 text-[11px] font-black flex items-center gap-0.5 shrink-0"
          >
            {metrics.towerRating ? (
              <span>👑</span>
            ) : (
              <>
                <Star className="w-3 h-3 fill-amber-400 text-slate-900" />
                <span className="tabular-nums">{stars}</span>
              </>
            )}
          </button>

          {/* Compact Funds */}
          <span className="px-1.5 py-0.5 rounded-xl bg-emerald-100 border border-slate-800/30 text-emerald-950 text-[11px] font-black tabular-nums whitespace-nowrap">
            {sandboxMode ? "∞" : formatCompactMoney(funds)}
          </span>

          {/* Compact Population */}
          <span className="px-1.5 py-0.5 rounded-xl bg-sky-100 border border-slate-800/30 text-sky-950 text-[11px] font-extrabold tabular-nums flex items-center gap-0.5 whitespace-nowrap">
            <Users className="w-3 h-3 text-sky-700" />
            {metrics.population}
          </span>

          {/* Compact Clock + Weather icon */}
          <span className="text-[11px] font-extrabold text-slate-700 tabular-nums whitespace-nowrap">
            {WEATHER_PILL_META[metrics.weather ?? "sunny"].icon} {formatClock(timeMinutes)}
          </span>
        </div>

        {/* Right Compact Action Icons: 1-tap Speed Cycle, Share Postcard, Menu Drawer */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={cycleMobileSpeed}
            aria-label={speed === 0 ? t(language, "pause") : `${speed}x`}
            className={`toon-btn rounded-xl px-2 py-1 text-[11px] font-black tabular-nums ${
              speed === 0 ? "bg-rose-400 text-white" : "bg-sky-300 text-slate-950"
            }`}
          >
            {speed === 0 ? "⏸" : `${speed}×`}
          </button>
          <button
            type="button"
            onClick={() => onOpenVisitGallery?.()}
            aria-label={t(language, "galleryModalTitle")}
            className="toon-btn rounded-xl p-1.5 bg-cyan-200 text-cyan-950"
          >
            <Globe2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenShare?.()}
            aria-label={t(language, "shareModalTitle")}
            className="toon-btn rounded-xl p-1.5 bg-pink-200 text-pink-950"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={t(language, "towerMenu")}
            aria-expanded={mobileMenuOpen}
            className={`toon-btn rounded-xl p-1.5 relative ${
              mobileMenuOpen ? "bg-amber-300 text-slate-950" : "bg-white text-slate-900"
            }`}
          >
            {mobileMenuOpen ? <X className="w-3.5 h-3.5" /> : <Menu className="w-3.5 h-3.5" />}
            {activeExpedition?.ready && !mobileMenuOpen && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5"
              >
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 ring-1 ring-white" />
              </span>
            )}
          </button>
        </div>

        {/* Compact Mobile Quick Menu Sheet (drops cleanly under the 44px bar) */}
        {mobileMenuOpen && (
          <div className="absolute top-full mt-2 left-0 right-0 z-50 glass-panel animate-studio-in rounded-2xl p-3 space-y-2.5 max-h-[72dvh] overflow-y-auto text-xs text-slate-800">
            {/* Live Status Summary Strip */}
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-xl bg-amber-50 border border-amber-300 py-1 px-1.5">
                <div className="text-[10px] font-bold text-slate-500">{seasonIcon} {yearQuarterLabel}</div>
                <div className="font-black text-slate-900 tabular-nums">
                  {language === "zh" ? `第${day}天` : `Day ${day}`} ({formatDayOfWeek(day, language)})
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-300 py-1 px-1.5">
                <div className="text-[10px] font-bold text-slate-500">{t(language, "happiness")}</div>
                <div className="font-black text-emerald-800 tabular-nums">
                  {Math.round(metrics.avgSatisfaction)}% · {metrics.efficiencyGrade}
                </div>
              </div>
              <div className="rounded-xl bg-sky-50 border border-sky-300 py-1 px-1.5">
                <div className="text-[10px] font-bold text-slate-500">{t(language, "netFlow")}</div>
                <div
                  className={`font-black tabular-nums ${
                    metrics.netCashflow >= 0 ? "text-emerald-800" : "text-rose-700"
                  }`}
                >
                  {metrics.netCashflow >= 0 ? "+" : ""}
                  {formatCompactMoney(metrics.netCashflow)}
                  {t(language, "perDay")}
                </div>
              </div>
            </div>

            {!visitSession && <button type="button" onClick={() => {
              setMobileMenuOpen(false);
              onOpenManagement?.();
            }} className="toon-btn w-full rounded-xl bg-sky-700 p-2 text-xs font-extrabold text-white flex items-center justify-center gap-2">
              <BriefcaseBusiness size={16}/>{language === "zh" ? "大樓管理" : "Tower Management"}
            </button>}
            {/* Lab & Museum Strategy Hub CTA + RCT Tower Rating Pill */}
            <div className="flex items-stretch gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onOpenStrategyHub?.(activeExpedition?.ready ? "museum" : "tech");
                  setMobileMenuOpen(false);
                }}
                className={`toon-btn flex-1 min-w-0 rounded-xl py-2 px-3 text-xs font-extrabold flex items-center justify-between gap-2 relative ${
                  activeExpedition?.ready
                    ? "bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-200 text-slate-950"
                    : "bg-gradient-to-r from-violet-100 via-indigo-100 to-amber-100 text-slate-900"
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <FlaskConical className="w-4 h-4 text-indigo-700 shrink-0" />
                  <span className="truncate">{t(language, "strategyHubBtn")}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2 py-0.5 rounded-full bg-slate-900 text-amber-300 text-[10px] font-black tabular-nums">
                    {Math.floor(researchPoints)} RP
                  </span>
                  {activeExpedition?.ready && (
                    <span aria-hidden="true" className="relative flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 ring-1 ring-white" />
                    </span>
                  )}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onOpenStrategyHub?.("rating");
                  setMobileMenuOpen(false);
                }}
                title={`${t(language, "towerRatingLabel")}: ${ratingScore}/999${awardCount > 0 ? ` · ${awardCount} 🏆` : ""}`}
                className={`toon-btn shrink-0 rounded-xl py-2 px-2.5 text-xs font-extrabold border flex items-center gap-1 whitespace-nowrap ${ratingTone}`}
              >
                <Trophy className={`w-3.5 h-3.5 shrink-0 ${ratingIconTone}`} />
                <span className="tabular-nums font-black">{ratingScore}</span>
                {awardCount > 0 && (
                  <span className="px-1 rounded-md bg-slate-900/12 text-[10px] font-black tabular-nums leading-tight">
                    {awardCount}
                  </span>
                )}
              </button>
            </div>

            {/* Quick Action Grid */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  toggleSandbox();
                  setMobileMenuOpen(false);
                }}
                className={`toon-btn rounded-xl py-1.5 px-2 text-[11px] font-extrabold flex items-center justify-center gap-1 ${
                  sandboxMode ? "bg-violet-500 text-white" : "bg-white text-slate-800"
                }`}
              >
                <InfinityIcon className="w-3.5 h-3.5" />
                <span>{t(language, "sandbox")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleDashboard();
                  setMobileMenuOpen(false);
                }}
                className={`toon-btn rounded-xl py-1.5 px-2 text-[11px] font-extrabold flex items-center justify-center gap-1 ${
                  showDashboard ? "bg-indigo-500 text-white" : "bg-white text-slate-800"
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>{t(language, "analytics")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreferredSaveTab("slots");
                  setShowSaveModal(true);
                  setMobileMenuOpen(false);
                }}
                className="toon-btn rounded-xl py-1.5 px-2 text-[11px] font-extrabold bg-emerald-100 text-emerald-950 flex items-center justify-center gap-1"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t(language, "savesBtn")}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleMute()}
                className={`toon-btn rounded-xl py-1.5 px-2 text-[11px] font-extrabold flex items-center justify-center gap-1 ${
                  muted ? "bg-rose-100 text-rose-800" : "bg-white text-slate-800"
                }`}
              >
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{muted ? t(language, "unmute") : t(language, "mute")}</span>
              </button>
              <button
                type="button"
                onClick={() => setLanguage(language === "en" ? "zh" : "en")}
                className="toon-btn rounded-xl py-1.5 px-2 text-[11px] font-extrabold bg-white text-slate-900 flex items-center justify-center gap-1"
              >
                <Languages className="w-3.5 h-3.5 text-indigo-600" />
                <span>{language === "en" ? "繁體中文" : "English"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHelp(true);
                  setMobileMenuOpen(false);
                }}
                className="toon-btn rounded-xl py-1.5 px-2 text-[11px] font-extrabold bg-amber-200 text-slate-950 flex items-center justify-center gap-1"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>{t(language, "help")}</span>
              </button>
            </div>

            <details className="rounded-xl bg-white/80 px-3 py-2">
              <summary className="cursor-pointer text-xs font-extrabold">{t(language, "audioSettings")}</summary>
              <div className="pt-2"><AudioMixer /></div>
            </details>

            {/* Mobile Google Cloud Sync & Buy Me a Coffee Row */}
            <div className="grid grid-cols-2 gap-1.5">
              {authUser || !authConfigured ? (
                <button
                  type="button"
                  onClick={() => {
                    setPreferredSaveTab("cloud");
                    setShowSaveModal(true);
                    setMobileMenuOpen(false);
                  }}
                  className="toon-btn rounded-xl py-1.5 px-2.5 text-[11px] font-extrabold bg-sky-100 text-sky-950 flex items-center justify-center gap-1.5 min-w-0"
                >
                  <Cloud className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span className="truncate">
                    {authUser ? authUser.name.split(" ")[0] : t(language, "cloudTabTitle")}
                  </span>
                </button>
              ) : (
                <a
                  href="/api/auth/google"
                  onClick={rememberGuestTower}
                  className="toon-btn rounded-xl py-1.5 px-2.5 text-[11px] font-extrabold bg-white text-slate-900 flex items-center justify-center gap-1.5"
                >
                  <LogIn className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span className="truncate">{t(language, "signInBtn")}</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowCoffeeModal(true);
                  setMobileMenuOpen(false);
                }}
                className="toon-btn rounded-xl py-1.5 px-2.5 text-[11px] font-extrabold bg-[#ffdd00] text-slate-950 flex items-center justify-center gap-1.5"
              >
                <Coffee className="w-3.5 h-3.5 text-amber-950 shrink-0" />
                <span className="truncate">{t(language, "coffeeBtn")}</span>
              </button>
            </div>

            {/* VIP Star Upgrade Button when eligible */}
            {nextStarReq && (
              <button
                type="button"
                disabled={vipInspection.active}
                onClick={() => {
                  triggerVipInspection();
                  setMobileMenuOpen(false);
                }}
                className="toon-btn w-full rounded-xl py-1.5 px-2.5 bg-gradient-to-r from-amber-300 to-yellow-300 text-slate-950 text-[11px] font-black flex items-center justify-center gap-1.5"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>
                  {t(language, "callVipBtn")} ({stars}★ → {nextStarReq.star}★)
                </span>
              </button>
            )}

            {/* Iconic 10F Example Towers + Demo / Fresh */}
            <div className="pt-1.5 border-t border-slate-200 space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                🏙️ {t(language, "exampleTowersHeader")}
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {EXAMPLE_TOWERS.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      loadExampleTower(ex.id);
                      setMobileMenuOpen(false);
                    }}
                    className="toon-btn w-full rounded-xl px-2.5 py-1.5 bg-white hover:bg-amber-50 text-left"
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold text-[11px] text-slate-900 truncate">
                        {language === "zh" ? ex.nameZh : ex.nameEn}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {language === "zh" ? ex.subtitleZh : ex.subtitleEn}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    loadDemoTower();
                    setMobileMenuOpen(false);
                  }}
                  className="toon-btn rounded-xl py-1.5 px-2 bg-sky-100 text-sky-950 text-[11px] font-extrabold"
                >
                  {t(language, "demoTower")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    startFreshTower();
                    setMobileMenuOpen(false);
                  }}
                  className="toon-btn rounded-xl py-1.5 px-2 bg-slate-100 text-slate-900 text-[11px] font-extrabold"
                >
                  {t(language, "newTower")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Keep tower and account controls together above the live simulation strip. */}
      <div className="hidden md:flex w-full flex-wrap items-start justify-center gap-1.5">
      {/* Left Cluster: Brand, Stars, Cash */}
      <div className="relative z-10 pointer-events-auto glass-panel rounded-2xl px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full">
        {/* Brand Badge */}
        <div className="flex items-center gap-1.5 pr-1">
          <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 border border-slate-800/10 flex items-center justify-center text-white shadow-sm">
            <Building2 className="w-4 h-4" />
          </div>
          <span className="font-extrabold text-sm tracking-tight text-slate-900 hidden min-[1380px]:inline">
            {t(language, "gameTitle")}
          </span>
        </div>

        {/* Clickable Star Rating + Tap-Friendly Goal & VIP Popover */}
        <div className="relative" ref={starRef}>
          <button
            type="button"
            onClick={() => {
              setStarPopoverOpen((v) => !v);
              setTowerMenuOpen(false);
              setAudioPopoverOpen(false);
            }}
            aria-expanded={starPopoverOpen}
            title={t(language, "starRating")}
            className={`toon-btn flex items-center gap-0.5 rounded-xl px-2 py-1 cursor-pointer ${
              starPopoverOpen
                ? "bg-amber-300"
                : "bg-amber-100/90 hover:bg-amber-200"
            }`}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                className={`w-3.5 h-3.5 ${
                  n <= stars
                    ? "fill-amber-400 text-slate-800"
                    : "fill-slate-200 text-slate-400"
                }`}
              />
            ))}
            {metrics.sectorStars && (
              <span className="hidden xl:inline-flex items-center gap-1 ml-1 pl-1.5 border-l border-amber-800/20 text-[10px] font-black tabular-nums text-slate-800">
                <span title={t(language, "sectorHotel")}>🏨{metrics.sectorStars.hotel || "-"}</span>
                <span title={t(language, "sectorOffice")}>🏢{metrics.sectorStars.office || "-"}</span>
                <span title={t(language, "sectorMall")}>🛍️{metrics.sectorStars.mall || "-"}</span>
              </span>
            )}
            <ChevronDown className="w-3 h-3 ml-0.5 text-slate-700" />
          </button>

          {/* Clickable Star & VIP Inspection Popover */}
          {starPopoverOpen && (
            <div className="absolute left-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] glass-panel animate-studio-in rounded-2xl p-3 z-50 text-xs text-slate-800">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-extrabold text-slate-900">
                  {t(language, "sectorOverall")} · {stars}★
                </span>
                {nextStarReq && (
                  <span className="px-1.5 py-0.5 rounded-lg bg-amber-300 border border-slate-800 font-bold text-[11px]">
                    → {nextStarReq.star}★
                  </span>
                )}
              </div>

              {/* Separate Hotel / Office / Mall Sector Star Breakdown */}
              {metrics.sectorStars && (
                <div className="mb-2 p-2 rounded-xl bg-slate-900/5 border border-slate-900/8 space-y-1.5">
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    {[
                      {
                        icon: "🏨",
                        label: t(language, "sectorHotel"),
                        star: metrics.sectorStars.hotel,
                        score: metrics.sectorStars.hotelScore,
                        tone: "text-purple-700 bg-purple-100/80 border-purple-400/35",
                      },
                      {
                        icon: "🏢",
                        label: t(language, "sectorOffice"),
                        star: metrics.sectorStars.office,
                        score: metrics.sectorStars.officeScore,
                        tone: "text-sky-700 bg-sky-100/80 border-sky-400/35",
                      },
                      {
                        icon: "🛍️",
                        label: t(language, "sectorMall"),
                        star: metrics.sectorStars.mall,
                        score: metrics.sectorStars.mallScore,
                        tone: "text-pink-700 bg-pink-100/80 border-pink-400/35",
                      },
                    ].map((sec) => (
                      <div
                        key={sec.label}
                        className={`rounded-lg px-1.5 py-1 border ${sec.tone}`}
                      >
                        <div className="text-[10px] font-bold leading-none">
                          {sec.icon} {sec.label}
                        </div>
                        <div className="text-xs font-black tabular-nums mt-0.5">
                          {sec.star > 0 ? `${sec.star}★` : "—"}
                        </div>
                        <div className="h-1 mt-1 rounded-full bg-slate-900/10 overflow-hidden">
                          <div
                            className="h-full bg-current opacity-80"
                            style={{ width: `${sec.score}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 px-0.5">
                    <span>{t(language, "sectorStarsHint")}</span>
                    <span className="tabular-nums font-black text-amber-700 shrink-0 ml-1">
                      {metrics.sectorStars.overall}★
                    </span>
                  </div>
                </div>
              )}

              {!nextStarReq ? (
                <div className="space-y-1.5">
                  <div className="text-emerald-700 font-bold bg-emerald-50 border border-emerald-300 rounded-xl p-2 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>{t(language, "maxStarReached")}</span>
                  </div>
                  {metrics.towerRating ? (
                    <div className="bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-300 border border-slate-900/10 rounded-xl p-2 flex items-center justify-center gap-1.5 font-black text-amber-950 shadow-sm">
                      <span>👑 {t(language, "towerRatingBadge")} · {t(language, "towerRatingUnlocked")}</span>
                    </div>
                  ) : (
                    <div className="bg-amber-50 border border-amber-300 rounded-xl p-2 text-[11px] font-bold text-amber-950 flex items-center justify-between gap-2">
                      <span>👑 {t(language, "towerRatingBadge")}</span>
                      <span className="text-[10px] text-amber-800">
                        {t(language, "towerRatingMilestoneHint")}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600">{t(language, "reqPopulation")}</span>
                    <span
                      className={`font-bold ${
                        metrics.population >= nextStarReq.minPopulation
                          ? "text-emerald-600"
                          : "text-slate-900"
                      }`}
                    >
                      {metrics.population} / {nextStarReq.minPopulation}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">{t(language, "reqSatisfaction")}</span>
                    <span
                      className={`font-bold ${
                        satRounded >= nextStarReq.minSatisfaction
                          ? "text-emerald-600"
                          : "text-slate-900"
                      }`}
                    >
                      {satRounded}% / {nextStarReq.minSatisfaction}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">{t(language, "reqMaxWait")}</span>
                    <span
                      className={`font-bold ${
                        metrics.avgLiftWaitSec <= nextStarReq.maxAvgWait
                          ? "text-emerald-600"
                          : "text-rose-600"
                      }`}
                    >
                      {metrics.avgLiftWaitSec.toFixed(1)}s ≤ {nextStarReq.maxAvgWait}s
                    </span>
                  </div>

                  {/* Required Zones */}
                  <div className="pt-1 border-t border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500 mb-1">
                      {t(language, "reqZones")}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {nextStarReq.requireCarPark && (
                        <ZoneCheckBadge label={t(language, "zoneCarPark")} ok={hasCarPark} />
                      )}
                      {nextStarReq.requireMall && (
                        <ZoneCheckBadge label={t(language, "zoneMall")} ok={hasMall} />
                      )}
                      {nextStarReq.requireCommercial && (
                        <ZoneCheckBadge label={t(language, "zoneOffice")} ok={hasCommercial} />
                      )}
                      {nextStarReq.requireResidential && (
                        <ZoneCheckBadge label={t(language, "zoneCondo")} ok={hasResidential} />
                      )}
                    </div>
                  </div>

                  <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">
                      {t(language, "unlocksUpTo")}{" "}
                      <strong className="text-slate-900">
                        {formatFloorLabel(nextStarReq.maxFloor)}
                      </strong>
                    </span>
                    <span className="font-extrabold text-emerald-700">
                      {t(language, "rewardBonus")} +{formatMoney(nextStarReq.bonusCash)}
                    </span>
                  </div>

                  {/* Call VIP Inspector CTA */}
                  <div className="pt-2 border-t border-slate-200">
                    {vipInspection.active ? (
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectVip();
                          setStarPopoverOpen(false);
                        }}
                        className="toon-btn w-full rounded-xl py-1.5 px-2.5 bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-300 text-amber-950 font-black text-xs flex items-center justify-center gap-1.5"
                      >
                        <Crown className="w-3.5 h-3.5 text-amber-800" />
                        <span>{t(language, "vipInspectingPill")}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          triggerVipInspection();
                          setStarPopoverOpen(false);
                        }}
                        className="toon-btn w-full rounded-xl py-1.5 px-2.5 bg-gradient-to-r from-amber-300 to-yellow-400 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
                      >
                        <Crown className="w-3.5 h-3.5 text-amber-900" />
                        <span>{t(language, "callVipBtn")}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Gleaming Gold TOWER Crown Prestige Pill */}
        {metrics.towerRating && (
          <div
            title={t(language, "towerRatingMilestoneHint")}
            className="rounded-xl px-2.5 py-1 bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 border border-slate-900/10 ring-1 ring-amber-200/80 text-amber-950 text-xs font-black flex items-center gap-1 shadow-sm whitespace-nowrap"
          >
            <span aria-hidden="true">👑</span>
            <span className="tracking-wide">{t(language, "towerRatingBadge")}</span>
          </div>
        )}

        {/* Shimmering Golden VIP Inspecting Pill */}
        {vipInspection.active && (
          <button
            type="button"
            onClick={handleSelectVip}
            title={t(language, "vipInspectingHint")}
            className="toon-btn rounded-xl px-2.5 py-1 bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-300 hover:brightness-105 text-amber-950 text-xs font-black flex items-center gap-1 animate-pulse whitespace-nowrap"
          >
            <Crown className="w-3.5 h-3.5 text-amber-800 shrink-0" />
            <span>{t(language, "vipInspectingPill")}</span>
          </button>
        )}

        {/* Cash & Daily Net Cashflow */}
        <div className="flex items-center gap-1.5 bg-emerald-50 border border-slate-800/10 rounded-xl px-2.5 py-1">
          <Coins className="w-4 h-4 text-amber-500 shrink-0" />
          <span className="font-extrabold text-sm text-slate-900 tabular-nums">
            {sandboxMode ? t(language, "sandboxUnlimited") : formatMoney(funds)}
          </span>
          <span
            className={`text-[11px] font-bold px-1.5 py-0.5 rounded-lg tabular-nums ${
              metrics.netCashflow >= 0
                ? "bg-emerald-200/80 text-emerald-900"
                : "bg-rose-200/80 text-rose-900"
            }`}
          >
            {netPrefix}
            {formatMoney(metrics.netCashflow)}
            {t(language, "perDay")}
          </span>
        </div>
      </div>

      {/* Center Cluster: Active Floor, Vitals + Queue Tooltip, Day/Clock/Rush + Speed */}
      <div className="order-last pointer-events-auto glass-panel rounded-2xl px-2.5 py-1.5 flex flex-wrap items-center justify-center gap-1.5 max-w-full">
        {/* Active Floor & Cutaway Quick Badge */}
        <button
          type="button"
          onClick={toggleCutaway}
          title={t(language, "cutawayToggleHint")}
          className={`toon-btn rounded-xl px-2 py-1 text-xs font-extrabold flex items-center gap-1 tabular-nums ${
            cutawayEnabled
              ? "bg-sky-200 text-slate-950 hover:bg-sky-300"
              : "bg-indigo-100 text-indigo-950 hover:bg-indigo-200"
          }`}
        >
          {cutawayEnabled ? (
            <Layers className="w-3.5 h-3.5 text-sky-700" />
          ) : (
            <Building2 className="w-3.5 h-3.5 text-indigo-700" />
          )}
          <span>{formatFloorLabel(activeFloor)}</span>
          <span className="text-[10px] font-extrabold px-1 py-0 rounded bg-white/80 text-slate-700 hidden md:inline">
            {cutawayEnabled ? t(language, "floorViewShort") : t(language, "fullTowerShort")}
          </span>
        </button>

        {/* Population & Car Park */}
        <div
          className="flex items-center gap-2 bg-sky-50 border border-slate-800/20 rounded-xl px-2 py-1 text-xs font-bold text-slate-800"
          title={`${t(language, "people")} / ${t(language, "parkedCars")}`}
        >
          <span className="flex items-center gap-1 tabular-nums">
            <Users className="w-3.5 h-3.5 text-sky-600" />
            {metrics.population}
          </span>
          <span className="text-slate-300">|</span>
          <span className="flex items-center gap-1 tabular-nums">
            <Car className="w-3.5 h-3.5 text-indigo-600" />
            {metrics.parkedCars}/{metrics.parkingCapacity}
          </span>
        </div>

        {/* Happiness Badge */}
        <div
          className={`flex items-center gap-1 border rounded-xl px-2 py-1 text-xs font-extrabold tabular-nums ${satTone}`}
          title={t(language, "happiness")}
        >
          {satRounded >= 72 ? (
            <Smile className="w-3.5 h-3.5" />
          ) : satRounded >= 50 ? (
            <Meh className="w-3.5 h-3.5" />
          ) : (
            <Frown className="w-3.5 h-3.5" />
          )}
          <span>{satRounded}%</span>
        </div>

        {/* Vacant Rooms Compact Alert Pill */}
        {metrics.vacantRoomCount > 0 && (
          <button
            type="button"
            onClick={handleJumpToVacant}
            title={`${t(language, "vacantBannerTitle")} (${metrics.vacantRoomCount})`}
            className="flex items-center gap-1 border border-rose-500/70 bg-gradient-to-r from-amber-100 to-rose-100 hover:brightness-95 text-rose-900 rounded-xl px-2 py-1 text-xs font-extrabold tabular-nums cursor-pointer transition whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>{t(language, "vacantCountLabel")}</span>
            <span className="px-1 py-0 rounded-md bg-rose-600 text-white text-[10px] font-black leading-tight">
              {metrics.vacantRoomCount}
            </span>
          </button>
        )}

        {/* Factorio Tower Efficiency Grade Badge */}
        <button
          type="button"
          onClick={toggleDashboard}
          title={`${t(language, "efficiencyGrade")}: ${metrics.efficiencyScore}% · ${metrics.throughputPaxPerMin} ${t(language, "paxPerHr")}`}
          className={`flex items-center gap-1 border rounded-xl px-2 py-1 text-xs font-extrabold tabular-nums cursor-pointer transition hover:brightness-95 ${
            metrics.efficiencyGrade === "S" || metrics.efficiencyGrade === "A"
              ? "bg-indigo-100 text-indigo-950 border-indigo-700/30"
              : metrics.efficiencyGrade === "B"
                ? "bg-sky-100 text-sky-950 border-sky-700/30"
                : "bg-amber-100 text-amber-950 border-amber-700/30"
          }`}
        >
          <span className="px-1 rounded bg-slate-900 text-amber-300 text-[10px]">
            {metrics.efficiencyGrade}
          </span>
          <span>{metrics.efficiencyScore}%</span>
        </button>

        {/* Avg Lift Wait + Live Queue / 1-Click Bottleneck Jump */}
        <div className="relative group">
          <button
            type="button"
            onClick={hasQueuePressure ? jumpToBottleneck : toggleDashboard}
            className={`flex items-center gap-1 border rounded-xl px-2 py-1 text-xs font-extrabold tabular-nums cursor-pointer transition hover:brightness-95 ${
              hasQueuePressure
                ? "bg-rose-100 text-rose-900 border-rose-700/40"
                : waitTone
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{metrics.avgLiftWaitSec.toFixed(1)}s</span>
            {hasQueuePressure && (
              <span className="ml-0.5 inline-flex items-center gap-0.5 px-1 py-0 rounded-md bg-rose-500 text-white text-[10px] leading-tight">
                <AlertTriangle className="w-2.5 h-2.5" />
                {metrics.maxQueueLength}
              </span>
            )}
          </button>

          {/* Live Queue & Full-Lift Rejections Tooltip */}
          <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-opacity duration-150 absolute left-1/2 -translate-x-1/2 top-full mt-2 w-60 glass-panel rounded-2xl p-2.5 z-50 text-xs text-slate-800 pointer-events-none">
            <div className="font-extrabold text-slate-900 mb-1.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>{t(language, "liveQueuesTitle")}</span>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-bold">{t(language, "avgWait")}</span>
                <span className="font-extrabold tabular-nums">
                  {metrics.avgLiftWaitSec.toFixed(1)}s
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-bold">{t(language, "maxQueue")}</span>
                <span
                  className={`font-extrabold tabular-nums ${
                    metrics.maxQueueLength >= 5
                      ? "text-rose-600"
                      : metrics.maxQueueLength >= 3
                        ? "text-amber-600"
                        : "text-emerald-700"
                  }`}
                >
                  {metrics.maxQueueLength} ({totalWaitingNow} {t(language, "queueWaitingShort")})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-bold">{t(language, "fullRejections")}</span>
                <span
                  className={`font-extrabold tabular-nums ${
                    metrics.fullRejectionsToday > 0 ? "text-rose-600" : "text-slate-700"
                  }`}
                >
                  {metrics.fullRejectionsToday}
                </span>
              </div>
              {totalWaitingNow === 0 && metrics.fullRejectionsToday === 0 && (
                <div className="pt-1 border-t border-slate-200 text-[10px] font-bold text-emerald-700">
                  {t(language, "noActiveQueues")}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Day, Day-of-Week, Clock, Weekend Badge & Rush Phase */}
        <div
          className="flex items-center gap-1.5 bg-slate-100 border border-slate-800/10 rounded-xl px-2 py-0.5"
          title={metrics.isWeekend ? t(language, "weekendBadge") : t(language, "weekdayBadge")}
        >
          <span className="text-xs font-extrabold text-slate-800 tabular-nums whitespace-nowrap">
            {dayLabel} ({dayOfWeekLabel}) · {formatClock(timeMinutes)}
          </span>
          {metrics.isWeekend && (
            <span className="text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 border border-amber-700 text-amber-950 whitespace-nowrap shadow-[0_1px_0_#92400e]">
              {t(language, "weekendBadge")}
            </span>
          )}
          <span
            className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-lg whitespace-nowrap ${RUSH_BADGE_STYLES[rushPhase]}`}
          >
            {getRushPhaseLabel(language, rushPhase)}
          </span>
        </div>

        {/* Year / Quarter / Season Pill */}
        <div
          title={`${yearQuarterLabel} · ${seasonLabel}`}
          className={`flex items-center gap-1 border-2 rounded-xl px-2 py-0.5 text-xs font-extrabold tabular-nums whitespace-nowrap shadow-[0_2px_0_rgba(30,41,59,0.2)] ${SEASON_PILL_STYLES[metrics.season]}`}
        >
          <span>{yearQuarterLabel}</span>
          <span aria-hidden="true">{seasonIcon}</span>
        </div>

        {/* Crisp Weather Pill */}
        {(() => {
          const weather: WeatherType = metrics.weather ?? "sunny";
          const wMeta = WEATHER_PILL_META[weather];
          return (
            <div
              title={t(language, wMeta.hintKey)}
              className={`flex items-center gap-1 border-2 rounded-xl px-2 py-0.5 text-xs font-extrabold whitespace-nowrap shadow-[0_2px_0_rgba(30,41,59,0.18)] ${wMeta.cls}`}
            >
              <span aria-hidden="true">{wMeta.icon}</span>
              <span className="hidden sm:inline">{t(language, wMeta.labelKey)}</span>
            </div>
          );
        })()}

        {/* Festive Pulsing Santa Flying Pill */}
        {metrics.santaActive && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-1 rounded-xl px-2.5 py-1 bg-gradient-to-r from-red-600 via-rose-500 to-amber-400 border border-slate-900/10 text-white text-xs font-black tracking-wide animate-pulse shadow-sm whitespace-nowrap"
          >
            <span>{t(language, "santaFlyingBadge")}</span>
          </div>
        )}

        {/* Speed Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSpeed(0)}
            title={t(language, "pause")}
            className={`toon-btn rounded-xl px-2 py-1 text-xs font-extrabold flex items-center justify-center ${
              speed === 0
                ? "bg-rose-400 text-white"
                : "bg-white text-slate-800 hover:bg-slate-100"
            }`}
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
          {([1, 2, 4] as const).map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => setSpeed(sp)}
              className={`toon-btn rounded-xl px-2 py-1 text-xs font-extrabold flex items-center gap-0.5 ${
                speed === sp
                  ? "bg-amber-300 text-slate-900"
                  : "bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {sp === 1 ? (
                <Play className="w-3 h-3 fill-current" />
              ) : (
                <FastForward className="w-3 h-3" />
              )}
              <span>{sp}x</span>
            </button>
          ))}
        </div>
      </div>

      {/* Right Cluster: Utility Actions */}
      <div className="relative z-10 pointer-events-auto glass-panel rounded-2xl px-2 py-1.5 flex flex-wrap items-center gap-1.5 max-w-full">
        {!visitSession && <button type="button" onClick={onOpenManagement}
          title={language === "zh" ? "大樓管理 (M)" : "Tower Management (M)"}
          className="toon-btn flex items-center gap-1 rounded-xl bg-sky-700 px-2 py-1 text-xs font-extrabold text-white hover:bg-sky-800">
          {challenge ? <Trophy size={15}/> : <BriefcaseBusiness size={15}/>}
          <span className="hidden lg:inline">{challenge
            ? challenge.status === "active"
              ? (language === "zh" ? "挑戰 " : "Day ") + (day - challenge.startedDay + 1) + "/" + challenge.timeLimitDays
              : challenge.status === "won" ? language === "zh" ? "過關" : "Won" : language === "zh" ? "再試" : "Retry"
            : language === "zh" ? "管理" : "Manage"}</span>
        </button>}
        {/* Strategy Hub (R&D Lab, Sky Museum Expeditions & Marketing) */}
        <button
          type="button"
          onClick={() =>
            onOpenStrategyHub?.(activeExpedition?.ready ? "museum" : "tech")
          }
          title={`${t(language, "strategyHubBtn")} · ${Math.floor(researchPoints)} RP (${unlockedTechs.length})`}
          className={`toon-btn rounded-xl px-2.5 py-1 text-xs font-extrabold flex items-center gap-1.5 relative whitespace-nowrap cursor-pointer ${
            activeExpedition?.ready
              ? "bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-200 text-slate-950"
              : "bg-gradient-to-r from-violet-100 via-indigo-100 to-amber-100 hover:brightness-95 text-slate-900"
          }`}
        >
          <FlaskConical className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
          <span className="tabular-nums font-black text-indigo-950">
            {Math.floor(researchPoints)} RP
          </span>
          <span className="hidden 2xl:inline text-[11px] font-extrabold text-slate-700">
            {t(language, "strategyHubBtn")}
          </span>
          {activeExpedition?.ready && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 flex h-2.5 w-2.5"
            >
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 ring-1 ring-white" />
            </span>
          )}
        </button>

        {/* RCT Tower Rating & Awards Pill */}
        <button
          type="button"
          onClick={() => onOpenStrategyHub?.("rating")}
          title={`${t(language, "towerRatingLabel")}: ${ratingScore}/999${awardCount > 0 ? ` · ${awardCount} 🏆` : ""}`}
          className={`toon-btn rounded-xl px-2 py-1 text-xs font-extrabold border flex items-center gap-1 whitespace-nowrap cursor-pointer ${ratingTone}`}
        >
          <Trophy className={`w-3.5 h-3.5 shrink-0 ${ratingIconTone}`} />
          <span className="tabular-nums font-black">{ratingScore}</span>
          {awardCount > 0 && (
            <span className="px-1 rounded-md bg-slate-900/12 text-[10px] font-black tabular-nums leading-tight">
              {awardCount}
            </span>
          )}
        </button>

        {/* Traffic Analytics Toggle */}
        <button
          type="button"
          onClick={toggleDashboard}
          title={t(language, "analytics")}
          className={`toon-btn rounded-xl px-2.5 py-1 text-xs font-extrabold flex items-center gap-1 relative ${
            showDashboard
              ? "bg-indigo-500 text-white"
              : "bg-sky-100 text-slate-900 hover:bg-sky-200"
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span className="hidden md:inline">{t(language, "analytics")}</span>
          {(metrics.angryLeaversToday > 0 || metrics.fullRejectionsToday > 0) && (
            <span className="ml-0.5 px-1 rounded-full bg-rose-500 text-white text-[10px] leading-tight tabular-nums">
              {metrics.angryLeaversToday > 0
                ? metrics.angryLeaversToday
                : metrics.fullRejectionsToday}
            </span>
          )}
        </button>

        {/* Sandbox Toggle */}
        <button
          type="button"
          onClick={toggleSandbox}
          title={t(language, "sandbox")}
          className={`toon-btn rounded-xl px-2 py-1 text-xs font-extrabold flex items-center gap-1 ${
            sandboxMode
              ? "bg-fuchsia-400 text-slate-900"
              : "bg-white text-slate-700 hover:bg-slate-100"
          }`}
        >
          <InfinityIcon className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">{t(language, "sandbox")}</span>
        </button>

        {/* Multi-Slot Saves & Share Code Button */}
        <button
          type="button"
          onClick={() => {
            setPreferredSaveTab("slots");
            setShowSaveModal(true);
          }}
          title={t(language, "saveModalTitle")}
          className="toon-btn rounded-xl px-2 py-1 text-xs font-extrabold bg-emerald-100 text-slate-900 hover:bg-emerald-200 flex items-center gap-1"
        >
          <Save className="w-3.5 h-3.5 text-emerald-700" />
          <span className="hidden lg:inline">{t(language, "savesBtn")}</span>
        </button>

        {/* Google Account / Cloud Sync Button */}
        {authUser ? (
          <button
            type="button"
            onClick={() => {
              setPreferredSaveTab("cloud");
              setShowSaveModal(true);
            }}
            title={`${authUser.name} (${authUser.email}) — ${t(language, "cloudTabTitle")}`}
            className="toon-btn rounded-xl pl-1 pr-2 py-0.5 text-xs font-extrabold bg-sky-100 hover:bg-sky-200 text-slate-900 flex items-center gap-1.5 max-w-[130px]"
          >
            {authUser.picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={authUser.picture}
                alt={authUser.name}
                referrerPolicy="no-referrer"
                className="w-5 h-5 rounded-full border border-white object-cover shrink-0"
              />
            ) : (
              <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                {authUser.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="hidden xl:inline truncate">{authUser.name.split(" ")[0]}</span>
            <Cloud className="w-3 h-3 text-emerald-600 shrink-0" />
          </button>
        ) : authConfigured ? (
          <a
            href="/api/auth/google"
            onClick={rememberGuestTower}
            title={t(language, "signInWithGoogle")}
            className="toon-btn rounded-xl px-2 py-1 text-xs font-extrabold bg-white hover:bg-sky-50 text-slate-900 flex items-center gap-1 whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5 text-sky-600" />
            <span className="hidden xl:inline">{t(language, "signInBtn")}</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => {
              setPreferredSaveTab("cloud");
              setShowSaveModal(true);
            }}
            title={t(language, "cloudTabTitle")}
            className="toon-btn rounded-xl px-2 py-1 text-xs font-extrabold bg-white hover:bg-sky-50 text-slate-800 flex items-center gap-1 whitespace-nowrap"
          >
            <Cloud className="w-3.5 h-3.5 text-sky-600" />
            <span className="hidden xl:inline">{t(language, "signInBtn")}</span>
          </button>
        )}

        {/* Buy Me a Coffee Support Button */}
        <button
          type="button"
          onClick={() => setShowCoffeeModal(true)}
          title={t(language, "coffeeModalTitle")}
          className="toon-btn rounded-xl px-2 py-1 text-xs font-extrabold bg-[#ffdd00] hover:bg-[#facc15] text-slate-950 flex items-center gap-1 whitespace-nowrap"
        >
          <Coffee className="w-3.5 h-3.5 text-amber-950" />
          <span className="hidden 2xl:inline">{t(language, "coffeeBtn")}</span>
        </button>

        {/* Visit other players' towers */}
        {onOpenVisitGallery && (
          <button
            type="button"
            onClick={onOpenVisitGallery}
            title={t(language, "galleryModalTitle")}
            className="toon-btn rounded-xl px-2 py-1 text-xs font-extrabold bg-gradient-to-r from-cyan-200 to-sky-200 hover:brightness-95 text-slate-950 flex items-center gap-1 whitespace-nowrap"
          >
            <Globe2 className="w-3.5 h-3.5 text-cyan-800" />
            <span className="hidden 2xl:inline">{t(language, "galleryBtn")}</span>
          </button>
        )}

        {/* Social Media Postcard Share Button */}
        {onOpenShare && (
          <button
            type="button"
            onClick={onOpenShare}
            title={t(language, "shareModalTitle")}
            className="toon-btn rounded-xl px-2 py-1 text-xs font-extrabold bg-gradient-to-r from-sky-200 to-indigo-200 hover:brightness-95 text-slate-950 flex items-center gap-1 whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5 text-indigo-700" />
            <span className="hidden 2xl:inline">{t(language, "shareBtn")}</span>
          </button>
        )}

        {/* Demo / Fresh / Iconic 10F Example Towers Dropdown */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => {
              setTowerMenuOpen((v) => !v);
              setStarPopoverOpen(false);
              setAudioPopoverOpen(false);
            }}
            title={t(language, "towerMenu")}
            className="toon-btn rounded-xl px-2 py-1 text-xs font-extrabold bg-amber-100 text-slate-900 hover:bg-amber-200 flex items-center gap-0.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <ChevronDown className="w-3 h-3" />
          </button>

          {towerMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-1.5rem)] max-h-[70dvh] overflow-y-auto glass-panel animate-studio-in rounded-2xl p-2 z-50 flex flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  loadDemoTower();
                  setTowerMenuOpen(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-xl text-xs font-extrabold text-slate-800 hover:bg-amber-100 flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>{t(language, "demoTower")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  startFreshTower();
                  setTowerMenuOpen(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-xl text-xs font-extrabold text-slate-800 hover:bg-sky-100 flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>{t(language, "newTower")}</span>
              </button>

              {/* Dedicated Iconic 10F Example Towers Section */}
              <div className="mt-1 pt-1.5 border-t-2 border-slate-200 space-y-1">
                <div className="px-2 text-[10px] font-black uppercase tracking-wider text-indigo-700 flex items-center gap-1">
                  <Crown className="w-3 h-3 text-amber-600" />
                  <span>{t(language, "exampleTowersHeader")}</span>
                </div>
                {EXAMPLE_TOWERS.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      loadExampleTower(entry.id);
                      setTowerMenuOpen(false);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-xl border border-slate-200/90 hover:border-slate-800 hover:bg-amber-50 transition-colors cursor-pointer space-y-0.5"
                  >
                    <div className="text-xs font-black text-slate-900 truncate">
                      {language === "zh" ? entry.nameZh : entry.nameEn}
                    </div>
                    <div className="text-[10px] font-bold text-slate-600 leading-snug">
                      {language === "zh" ? entry.subtitleZh : entry.subtitleEn}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Compact Audio Popover */}
        <div className="relative" ref={audioRef}>
          <button
            type="button"
            onClick={() => {
              setAudioPopoverOpen((v) => !v);
              setStarPopoverOpen(false);
              setTowerMenuOpen(false);
            }}
            aria-expanded={audioPopoverOpen}
            aria-label={t(language, "audioSettings")}
            title={t(language, "audioSettings")}
            className={`toon-btn rounded-xl p-1.5 ${
              muted
                ? "bg-slate-200 text-slate-500"
                : audioPopoverOpen
                  ? "bg-sky-200 text-slate-900"
                  : "bg-white text-slate-800 hover:bg-slate-100"
            }`}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {audioPopoverOpen && (
            <div className="absolute right-0 top-full mt-2 w-60 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-11rem)] overflow-y-auto glass-panel animate-studio-in rounded-2xl p-3 z-50 space-y-2.5 text-xs text-slate-800">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-slate-900">
                  {t(language, "audioSettings")}
                </span>
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`toon-btn rounded-lg px-2 py-0.5 text-[10px] font-extrabold flex items-center gap-1 ${
                    muted
                      ? "bg-rose-100 text-rose-800"
                      : "bg-emerald-100 text-emerald-900"
                  }`}
                >
                  {muted ? (
                    <VolumeX className="w-3 h-3" />
                  ) : (
                    <Volume2 className="w-3 h-3" />
                  )}
                  <span>{muted ? t(language, "unmute") : t(language, "mute")}</span>
                </button>
              </div>

              <AudioMixer />
            </div>
          )}
        </div>

        {/* EN / 繁中 Toggle */}
        <button
          type="button"
          onClick={() => setLanguage(language === "en" ? "zh" : "en")}
          className="toon-btn rounded-xl px-2 py-1 text-xs font-extrabold bg-white text-slate-900 hover:bg-amber-100 flex items-center gap-1"
        >
          <Languages className="w-3.5 h-3.5 text-indigo-600" />
          <span>{language === "en" ? "繁中" : "EN"}</span>
        </button>

        {/* Help Button */}
        <button
          type="button"
          onClick={() => setShowHelp(true)}
          title={t(language, "help")}
          className="toon-btn rounded-xl p-1.5 bg-amber-300 text-slate-900 hover:bg-amber-400"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      </div>
      </div>

      {/* High-Visibility Pulsing Crimson FIRE ALERT Banner */}
      {fireFloor !== null && (
        <div className="w-full flex justify-center px-1">
          <div
            role="alert"
            aria-live="assertive"
            className="pointer-events-auto bg-gradient-to-r from-rose-600 via-red-600 to-rose-600 text-white rounded-2xl px-3.5 py-1.5 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 border-2 border-slate-950 ring-2 ring-rose-400/70 shadow-lg max-w-full"
          >
            <div className="flex items-center gap-1.5 font-black text-xs sm:text-sm tracking-wide animate-pulse">
              <span aria-hidden="true">🔥</span>
              <span>
                {language === "zh"
                  ? `${t(language, "fireAlertTitle")} · ${t(language, "fireOnFloorPrefix")} ${formatFloorLabel(fireFloor)}！`
                  : `${t(language, "fireAlertTitle")} ${t(language, "fireOnFloorPrefix")} ${formatFloorLabel(fireFloor)}!`}
              </span>
              {burningRooms.length > 1 && (
                <span className="px-1.5 py-0.5 rounded-md bg-slate-950/75 text-amber-300 text-[10px] font-black tabular-nums">
                  ×{burningRooms.length}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={handleJumpToFire}
                className="toon-btn rounded-xl px-2.5 py-1 bg-amber-300 hover:bg-amber-200 text-slate-950 text-xs font-black flex items-center gap-1 whitespace-nowrap"
              >
                <Flame className="w-3.5 h-3.5 text-rose-700" />
                <span>{t(language, "jumpToFire")}</span>
              </button>

              <button
                type="button"
                disabled={!canAffordFireCopter}
                onClick={() => callFireHelicopter()}
                title={
                  canAffordFireCopter
                    ? t(language, "callFireCopter")
                    : `${t(language, "insufficientFundsShort")} (${formatMoney(FIRE_HELICOPTER_COST)})`
                }
                className={`toon-btn rounded-xl px-2.5 py-1 text-xs font-black flex items-center gap-1 whitespace-nowrap ${
                  canAffordFireCopter
                    ? "bg-white hover:bg-sky-100 text-rose-950"
                    : "bg-rose-900/60 text-rose-200 cursor-not-allowed opacity-75"
                }`}
              >
                <span>
                  🚁 {t(language, "callFireCopter")} (
                  {sandboxMode ? t(language, "free") : formatMoney(FIRE_HELICOPTER_COST)})
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

function ZoneCheckBadge({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg text-[10px] font-bold border ${
        ok
          ? "bg-emerald-100 text-emerald-800 border-emerald-400"
          : "bg-slate-100 text-slate-500 border-slate-300"
      }`}
    >
      {ok && <Check className="w-2.5 h-2.5" />}
      {label}
    </span>
  );
}
