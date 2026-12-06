"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Ban,
  Briefcase,
  Car,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  Crown,
  DoorOpen,
  Flame,
  Footprints,
  HeartPulse,
  Home,
  Lightbulb,
  MapPin,
  Route,
  Shield,
  ShoppingBag,
  Smile,
  Sparkles,
  Tag,
  Trash2,
  TreePine,
  TrendingUp,
  User,
  Users,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import {
  CONDO_BUYBACK_MULTIPLIER,
  CONDO_SALE_PRICE,
  FIRE_HELICOPTER_COST,
  FOODCOURT_STYLES,
  formatFloorLabel,
  getMaxUnlockedFloor,
  HOTEL_RESTAURANT_STYLES,
  isFootfallLeasedRoom,
  isHotelRoomType,
  LIFT_DEFS,
  LIFT_POLICY_INFO,
  LIFT_ZONE_INFO,
  MIN_FLOOR,
  RENT_TIER_META,
  RESIDENTIAL_STYLES,
  ROOM_DEFS,
  supportsRentTier,
} from "@/game/constants";
import { formatDirectionLabel, formatMoney, t } from "@/game/i18n";
import type {
  Language,
  LiftPolicy,
  LiftZoneMode,
  PersonRole,
  PersonState,
  RentTier,
  RoomInstance,
  RoomType,
  RouteStep,
  SynergyTag,
} from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

const LIFT_POLICIES: LiftPolicy[] = ["balanced", "up_peak", "down_peak", "express_mall"];
const LIFT_ZONES: LiftZoneMode[] = ["all", "low", "high", "odd", "even"];
const RENT_TIERS: RentTier[] = ["low", "normal", "high"];

const ADVISOR_TENANT_TYPES: ReadonlySet<RoomType> = new Set([
  "commercial",
  "residential",
  "hotel",
  "hotel_single",
  "mall",
  "foodcourt",
  "cinema",
  "ski",
  "gym",
  "pool",
  "conference",
  "hotel_restaurant",
]);

function getRealisticRoomStyleName(
  room: RoomInstance,
  lang: Language,
): string | null {
  const idx = Math.abs(Math.floor(room.variant)) % 4;
  if (room.type === "foodcourt") {
    const entry = FOODCOURT_STYLES[idx];
    return entry ? (lang === "zh" ? entry.zh : entry.en) : null;
  }
  if (room.type === "hotel_restaurant") {
    const entry = HOTEL_RESTAURANT_STYLES[idx];
    return entry ? (lang === "zh" ? entry.zh : entry.en) : null;
  }
  if (room.type === "residential") {
    const entry = RESIDENTIAL_STYLES[idx];
    return entry ? (lang === "zh" ? entry.zh : entry.en) : null;
  }
  return null;
}

function evaluateFloorPlanningAdvisor(
  room: RoomInstance,
  floorFootfall: number,
  lang: Language,
) {
  const tags = new Set<SynergyTag>(room.synergyTags ?? []);
  const bonus = room.synergyBonus ?? 0;
  const isTenant = ADVISOR_TENANT_TYPES.has(room.type);
  const isLeased = isFootfallLeasedRoom(room.type);
  const tips: string[] = [];

  if (!room.connected) {
    if (room.type === "carpark") {
      tips.push(t(lang, "advisorTipConnectRoad"));
    } else {
      tips.push(t(lang, "advisorTipConnectCorridor"));
    }
  } else {
    if (tags.has("no_hotel_counter")) {
      tips.push(t(lang, "advisorTipAddHotelCounter"));
    }
    if (tags.has("noise_penalty")) {
      tips.push(t(lang, "advisorTipRelocateNoise"));
    }
    if (isLeased && floorFootfall < 35) {
      tips.push(t(lang, "advisorTipBoostFootfall"));
    }
    if (
      (room.type === "commercial" ||
        room.type === "residential" ||
        isHotelRoomType(room.type)) &&
      !tags.has("window_view")
    ) {
      tips.push(t(lang, "advisorTipOuterView"));
    }
    if (isTenant && !tags.has("garden_zen")) {
      tips.push(t(lang, "advisorTipAddGarden"));
    }
    if (room.type === "commercial" && !tags.has("amenity_boost")) {
      tips.push(t(lang, "advisorTipAddOfficeAmenity"));
    }
    if (isHotelRoomType(room.type) && !tags.has("hotel_amenity")) {
      tips.push(t(lang, "advisorTipAddHotelAmenity"));
    }
    if (isTenant && !tags.has("restroom_comfort")) {
      tips.push(t(lang, "advisorTipAddToilet"));
    }
    if (isTenant && !tags.has("security_calm")) {
      tips.push(t(lang, "advisorTipAddSecurity"));
    }
    if (isTenant && !tags.has("medical_care")) {
      tips.push(t(lang, "advisorTipAddMedical"));
    }
  }

  let rating: "prime" | "good" | "fair" | "unattractive";
  if (
    !room.connected ||
    tags.has("no_hotel_counter") ||
    bonus < 0 ||
    (isLeased && room.vacant && floorFootfall < 15)
  ) {
    rating = "unattractive";
  } else if (
    (isTenant &&
      bonus >=
        (room.type === "commercial" ||
        room.type === "residential" ||
        isHotelRoomType(room.type)
          ? 24
          : 16) &&
      (!isLeased || floorFootfall >= 30)) ||
    (!isTenant && room.connected)
  ) {
    rating = "prime";
  } else if (bonus >= 10) {
    rating = "good";
  } else {
    rating = "fair";
  }

  const ratingMeta =
    rating === "prime"
      ? {
          label: t(lang, "advisorRatingPrime"),
          badgeCls: "bg-emerald-300 text-emerald-950 border-emerald-800",
          boxCls: "bg-emerald-50/85 border-emerald-700",
        }
      : rating === "good"
        ? {
            label: t(lang, "advisorRatingGood"),
            badgeCls: "bg-sky-200 text-sky-950 border-sky-700",
            boxCls: "bg-sky-50/85 border-sky-700",
          }
        : rating === "fair"
          ? {
              label: t(lang, "advisorRatingFair"),
              badgeCls: "bg-amber-200 text-amber-950 border-amber-700",
              boxCls: "bg-amber-50/85 border-amber-700",
            }
          : {
              label: t(lang, "advisorRatingUnattractive"),
              badgeCls: "bg-rose-200 text-rose-950 border-rose-700",
              boxCls: "bg-rose-50/85 border-rose-700",
            };

  return {
    rating,
    ratingMeta,
    tips: tips.slice(0, 3),
    isOptimal: tips.length === 0,
  };
}

function getRentTierLabel(lang: Language, tier: RentTier): string {
  const meta = RENT_TIER_META[tier];
  if (lang === "zh") {
    if (meta.labelZh && !meta.labelZh.includes("??")) {
      return meta.labelZh;
    }
    return tier === "low"
      ? t(lang, "rentTierLow")
      : tier === "high"
        ? t(lang, "rentTierHigh")
        : t(lang, "rentTierNormal");
  }
  return meta.labelEn;
}

function getSynergyTagLabel(lang: Language, tag: SynergyTag): string {
  switch (tag) {
    case "window_view":
      return t(lang, "tagWindowView");
    case "amenity_boost":
      return t(lang, "tagAmenityBoost");
    case "restroom_comfort":
      return t(lang, "tagRestroomComfort");
    case "security_calm":
      return t(lang, "tagSecurityCalm");
    case "medical_care":
      return t(lang, "tagMedicalCare");
    case "hotel_amenity":
      return t(lang, "tagHotelAmenity");
    case "garden_zen":
      return t(lang, "tagGardenZen");
    case "family_fun":
      return t(lang, "tagFamilyFun");
    case "no_hotel_counter":
      return t(lang, "tagNoHotelCounter");
    case "noise_penalty":
      return t(lang, "tagNoisePenalty");
    case "no_corridor":
      return t(lang, "tagNoCorridor");
  }
}

function getPersonRoleMeta(lang: Language, role: PersonRole, isVip?: boolean) {
  if (role === "vip" || isVip) {
    return {
      label: t(lang, "roleVip"),
      headerBg: "#fde047",
      badgeCls: "bg-amber-300 text-amber-950 border-amber-700",
      icon: <Crown className="w-3.5 h-3.5 text-amber-800" />,
    };
  }
  switch (role) {
    case "worker":
      return {
        label: t(lang, "roleWorker"),
        headerBg: "#bae6fd",
        badgeCls: "bg-sky-100 text-sky-900 border-sky-400",
        icon: <Briefcase className="w-3.5 h-3.5 text-sky-700" />,
      };
    case "shopper":
      return {
        label: t(lang, "roleShopper"),
        headerBg: "#fbcfe8",
        badgeCls: "bg-pink-100 text-pink-900 border-pink-400",
        icon: <ShoppingBag className="w-3.5 h-3.5 text-pink-700" />,
      };
    case "resident":
      return {
        label: t(lang, "roleResident"),
        headerBg: "#bbf7d0",
        badgeCls: "bg-emerald-100 text-emerald-900 border-emerald-400",
        icon: <Home className="w-3.5 h-3.5 text-emerald-700" />,
      };
    case "housekeeper":
      return {
        label: t(lang, "roleHousekeeper"),
        headerBg: "#f5d0fe",
        badgeCls: "bg-fuchsia-100 text-fuchsia-900 border-fuchsia-400",
        icon: <Sparkles className="w-3.5 h-3.5 text-fuchsia-700" />,
      };
    case "firefighter":
      return {
        label: t(lang, "roleFirefighter"),
        headerBg: "#fecaca",
        badgeCls: "bg-red-100 text-red-900 border-red-500",
        icon: <Shield className="w-3.5 h-3.5 text-red-700" />,
      };
    case "security_guard":
      return {
        label: t(lang, "roleSecurityGuard"),
        headerBg: "#bfdbfe",
        badgeCls: "bg-blue-100 text-blue-950 border-blue-500",
        icon: <Shield className="w-3.5 h-3.5 text-blue-800" />,
      };
    case "cleaner":
      return {
        label: t(lang, "roleCleaner"),
        headerBg: "#99f6e4",
        badgeCls: "bg-teal-100 text-teal-950 border-teal-500",
        icon: <Sparkles className="w-3.5 h-3.5 text-teal-700" />,
      };
  }
}

function getPersonStateMeta(lang: Language, state: PersonState) {
  switch (state) {
    case "walking":
      return { label: t(lang, "personStateWalking"), cls: "bg-sky-100 text-sky-900 border-sky-400" };
    case "waiting_lift":
      return { label: t(lang, "personStateWaitingLift"), cls: "bg-amber-200 text-amber-950 border-amber-500" };
    case "riding_lift":
      return { label: t(lang, "personStateRidingLift"), cls: "bg-indigo-100 text-indigo-950 border-indigo-400" };
    case "inside_room":
      return { label: t(lang, "personStateInsideRoom"), cls: "bg-emerald-100 text-emerald-900 border-emerald-400" };
    case "using_stairs":
      return { label: t(lang, "personStateUsingStairs"), cls: "bg-violet-100 text-violet-950 border-violet-400" };
    case "leaving":
      return { label: t(lang, "personStateLeaving"), cls: "bg-rose-100 text-rose-900 border-rose-400" };
  }
}

function formatRouteChipLabel(lang: Language, step: RouteStep): string {
  if (step.kind === "lift") {
    return `${t(lang, "routeStepLift")} (${formatFloorLabel(step.toFloor)})`;
  }
  if (step.kind === "stairs") {
    return `${t(lang, "routeStepStairs")} (${formatFloorLabel(step.toFloor)})`;
  }
  return t(lang, "routeStepWalk");
}

export function InspectorPanel() {
  const hasSelection = useGameStore((s) => s.selected !== null);
  if (!hasSelection) return null;
  return <InspectorPanelBody />;
}

function InspectorPanelBody() {
  const selected = useGameStore((s) => s.selected);
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);
  const people = useGameStore((s) => s.people);
  const metrics = useGameStore((s) => s.metrics);
  const funds = useGameStore((s) => s.funds);
  const stars = useGameStore((s) => s.stars);
  const sandboxMode = useGameStore((s) => s.sandboxMode);
  const language = useGameStore((s) => s.language);

  const setSelected = useGameStore((s) => s.setSelected);
  const demolishAt = useGameStore((s) => s.demolishAt);
  const setLiftPolicy = useGameStore((s) => s.setLiftPolicy);
  const setLiftZoneMode = useGameStore((s) => s.setLiftZoneMode);
  const toggleLiftAutoSchedule = useGameStore((s) => s.toggleLiftAutoSchedule);
  const applyLiftSettingsToBank = useGameStore((s) => s.applyLiftSettingsToBank);
  const extendLiftShaft = useGameStore((s) => s.extendLiftShaft);
  const setActiveFloor = useGameStore((s) => s.setActiveFloor);
  const setCutawayEnabled = useGameStore((s) => s.setCutawayEnabled);
  const callFireHelicopter = useGameStore((s) => s.callFireHelicopter);
  const setRoomRentTier = useGameStore((s) => s.setRoomRentTier);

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

    return (
      <aside className="fixed bottom-[4.25rem] left-2 right-2 md:top-[7.25rem] xl:top-[4.75rem] md:right-3 md:left-auto md:bottom-auto z-20 md:w-80 max-w-[calc(100vw-1rem)] max-h-[38dvh] md:max-h-[calc(100dvh-21rem)] xl:max-h-[calc(100dvh-18.5rem)] pointer-events-auto toon-panel bg-[#fffdf7] rounded-2xl flex flex-col overflow-hidden">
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
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1 bg-white text-slate-800 hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 space-y-3 overflow-y-auto text-xs text-slate-800">
          {/* Bold Crimson ON FIRE Alert Card */}
          {room.onFire && (
            <div className="bg-gradient-to-br from-rose-600 to-red-700 border-2 border-slate-950 rounded-xl p-2.5 space-y-2 text-white shadow-[0_2px_0_#1e293b]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-xs flex items-center gap-1.5 animate-pulse">
                  <Flame className="w-4 h-4 text-amber-300 fill-amber-300 shrink-0" />
                  <span>🔥 {t(language, "onFireCardTitle")}</span>
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-slate-950/70 text-amber-300 text-[10px] font-black tabular-nums">
                  {t(language, "fireIntensityLabel")}: {Math.max(0, Math.min(100, Math.round(room.fireProgress ?? 0)))}%
                </span>
              </div>
              <div className="h-2.5 bg-rose-950/70 border border-rose-200/40 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-300 via-orange-400 to-yellow-200 transition-all duration-200"
                  style={{ width: `${Math.max(4, Math.min(100, Math.round(room.fireProgress ?? 0)))}%` }}
                />
              </div>
              <button
                type="button"
                disabled={!sandboxMode && funds < FIRE_HELICOPTER_COST}
                onClick={() => callFireHelicopter()}
                className={`toon-btn w-full rounded-xl py-1.5 px-2.5 text-xs font-black flex items-center justify-center gap-1.5 ${
                  sandboxMode || funds >= FIRE_HELICOPTER_COST
                    ? "bg-amber-300 hover:bg-amber-200 text-slate-950"
                    : "bg-rose-900/70 text-rose-200 cursor-not-allowed opacity-75"
                }`}
              >
                <span>
                  🚁 {t(language, "callFireCopter")} (
                  {sandboxMode ? t(language, "free") : formatMoney(FIRE_HELICOPTER_COST)})
                </span>
              </button>
            </div>
          )}

          {/* Bright Amber Disconnected Corridor Warning */}
          {!room.connected && (
            <div className="bg-amber-200 border-2 border-amber-700 rounded-xl p-2.5 flex items-start gap-2 text-amber-950 shadow-[0_2px_0_#b45309]">
              <AlertTriangle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
              <span className="text-[11px] font-extrabold leading-snug">
                {t(language, "disconnectedWarn")}
              </span>
            </div>
          )}

          {/* Footfall Leasing Card for newly built vacant rooms OR classic SimTower Vacancy Banner */}
          {room.vacant && room.leaseProgress !== undefined ? (
            (() => {
              const floorFootfall = Math.round(metrics.floorFootfall?.[room.floor] ?? 0);
              const leaseAppeal = Math.max(0, Math.min(100, Math.round(room.leaseAppeal ?? 0)));
              const leaseProgress = Math.max(
                0,
                Math.min(100, Math.round(room.leaseProgress ?? 0)),
              );
              const isLowTraffic = floorFootfall < 25 || leaseAppeal < 35;
              return (
                <div
                  role="status"
                  className="bg-gradient-to-br from-sky-50 via-indigo-50 to-amber-50 border-2 border-indigo-700 rounded-xl p-2.5 space-y-2 text-slate-900 shadow-[0_2px_0_#3730a3]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-xs text-indigo-950 flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>{t(language, "footfallLeasingTitle")}</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-black tabular-nums">
                      {leaseProgress}%
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="bg-white/90 border border-indigo-300 rounded-lg px-2 py-1">
                      <div className="text-[9px] font-extrabold uppercase text-slate-500">
                        {t(language, "floorFootfallLabel")}
                      </div>
                      <div
                        className={`text-sm font-black tabular-nums ${
                          floorFootfall >= 30
                            ? "text-emerald-700"
                            : floorFootfall >= 15
                              ? "text-amber-700"
                              : "text-rose-700"
                        }`}
                      >
                        {floorFootfall}
                      </div>
                    </div>
                    <div className="bg-white/90 border border-indigo-300 rounded-lg px-2 py-1">
                      <div className="text-[9px] font-extrabold uppercase text-slate-500">
                        {t(language, "leaseAppealLabel")}
                      </div>
                      <div
                        className={`text-sm font-black tabular-nums ${
                          leaseAppeal >= 60
                            ? "text-emerald-700"
                            : leaseAppeal >= 35
                              ? "text-amber-700"
                              : "text-rose-700"
                        }`}
                      >
                        {leaseAppeal}%
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-extrabold text-slate-700">
                      <span>{t(language, "tenantOpeningProgress")}</span>
                      <span className="tabular-nums">{leaseProgress}%</span>
                    </div>
                    <div className="h-2.5 bg-white border border-slate-800/30 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isLowTraffic
                            ? "bg-amber-400"
                            : "bg-gradient-to-r from-sky-400 to-emerald-400"
                        }`}
                        style={{ width: `${Math.max(3, leaseProgress)}%` }}
                      />
                    </div>
                  </div>

                  <p
                    className={`text-[10px] font-bold leading-snug ${
                      isLowTraffic ? "text-amber-900" : "text-emerald-800"
                    }`}
                  >
                    {isLowTraffic
                      ? t(language, "footfallLowAdvice")
                      : t(language, "footfallGoodAdvice")}
                  </p>
                </div>
              );
            })()
          ) : (
            room.vacant && (
              <div
                role="alert"
                className="bg-gradient-to-br from-amber-100 via-orange-100 to-rose-100 border-2 border-rose-700 rounded-xl p-2.5 space-y-1 text-rose-950 shadow-[0_2px_0_#9f1239]"
              >
                <div className="flex items-center gap-1.5 font-black text-xs tracking-wide text-rose-900">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>🏷️ {t(language, "vacantBannerTitle")}</span>
                </div>
                <p className="text-[11px] font-bold leading-snug text-rose-950/90">
                  {t(language, "vacantBannerHint")}
                </p>
              </div>
            )
          )}

          {/* Missing Hotel Counter Warning */}
          {isHotelRoomType(room.type) &&
            !rooms.some((r) => r.type === "hotel_counter" && r.connected) && (
              <div className="bg-amber-100 border-2 border-amber-700 rounded-xl p-2.5 flex items-start gap-2 text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span className="text-[11px] font-extrabold leading-snug">
                  {t(language, "hotelNoCounterWarn")}
                </span>
              </div>
            )}

          {/* Hotel Cleanliness Status Card */}
          {isHotelRoomType(room.type) && (() => {
            const cleanliness = room.cleanliness ?? "clean";
            const cleanMeta =
              cleanliness === "infested"
                ? {
                    boxCls: "bg-rose-500 border-slate-950 text-white animate-pulse shadow-[0_2px_0_#1e293b]",
                    badgeCls: "bg-slate-950 text-rose-200",
                    icon: <AlertTriangle className="w-4 h-4 text-amber-200 shrink-0" />,
                    label: t(language, "cleanStatusInfested"),
                  }
                : cleanliness === "dirty"
                  ? {
                      boxCls: "bg-amber-100 border-amber-700 text-amber-950",
                      badgeCls: "bg-amber-300 text-amber-950 border border-amber-700",
                      icon: <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />,
                      label: t(language, "cleanStatusDirty"),
                    }
                  : {
                      boxCls: "bg-emerald-50 border-emerald-600 text-emerald-950",
                      badgeCls: "bg-emerald-200 text-emerald-900 border border-emerald-500",
                      icon: <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />,
                      label: t(language, "cleanStatusClean"),
                    };
            const pestSecondsLeft = Math.max(0, Math.ceil(60 - (room.dirtySeconds ?? 0)));
            return (
              <div className={`border-2 rounded-xl p-2.5 space-y-1.5 ${cleanMeta.boxCls}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-extrabold text-[11px]">
                    {cleanMeta.icon}
                    <span>{t(language, "hotelCleanliness")}</span>
                  </span>
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black whitespace-nowrap ${cleanMeta.badgeCls}`}>
                    {cleanMeta.label}
                  </span>
                </div>
                {cleanliness === "dirty" && (
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                    <span className="leading-snug">{t(language, "hotelDirtyHint")}</span>
                    <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-amber-950 text-amber-200 font-black tabular-nums">
                      {t(language, "pestRiskIn")} {pestSecondsLeft}s
                    </span>
                  </div>
                )}
                {cleanliness === "infested" && (
                  <div className="text-[10px] font-bold leading-snug">
                    {t(language, "hotelInfestedHint")}
                  </div>
                )}
              </div>
            );
          })()}

          {/* B2 Metro Station Train Status */}
          {room.type === "metro" && (
            <div
              className={`border-2 rounded-xl px-2.5 py-2 flex items-center gap-2 text-[11px] font-extrabold ${
                (room.metroTrainTimer ?? 0) > 0
                  ? "bg-blue-500 border-slate-900 text-white shadow-[0_2px_0_#1e293b]"
                  : "bg-blue-50 border-blue-400 text-blue-950"
              }`}
            >
              <span aria-hidden="true">🚇</span>
              <span>
                {(room.metroTrainTimer ?? 0) > 0
                  ? t(language, "metroDocked")
                  : t(language, "metroNextTrain")}
              </span>
            </div>
          )}

          {/* 2D Location, Footprint, Orientation, Door Opening & Realistic Style Name Badges */}
          {(() => {
            const realisticStyle = getRealisticRoomStyleName(room, language);
            const heightFloors = room.heightFloors ?? def.heightFloors ?? 1;
            const doorSide = room.doorSide ?? room.facing;
            const showDoorOpening = !def.walkable || room.doorSide !== undefined;
            return (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-1 rounded-xl bg-slate-800 text-white font-extrabold tabular-nums">
                  {formatFloorLabel(room.floor)} · ({room.col}, {room.row})
                </span>
                <span className="px-2 py-1 rounded-xl bg-indigo-100 border border-slate-800/30 font-extrabold text-indigo-950 tabular-nums">
                  {heightFloors > 1
                    ? `${room.width}×${room.depth}×${heightFloors}`
                    : `${room.width}×${room.depth}`}
                </span>
                <span
                  className="px-2 py-1 rounded-xl bg-sky-100 border border-slate-800/30 font-bold text-sky-950 flex items-center gap-1"
                  title={t(language, "orientationLabel")}
                >
                  <Compass className="w-3 h-3 text-sky-700 shrink-0" />
                  <span>
                    {t(language, "orientationLabel")}: {formatDirectionLabel(language, room.facing)}
                  </span>
                </span>
                {showDoorOpening && (
                  <span
                    className="px-2 py-1 rounded-xl bg-emerald-100 border border-emerald-700/30 font-bold text-emerald-950 flex items-center gap-1"
                    title={t(language, "doorOpening")}
                  >
                    <DoorOpen className="w-3 h-3 text-emerald-700 shrink-0" />
                    <span>
                      {t(language, "doorOpening")}: {formatDirectionLabel(language, doorSide)}
                    </span>
                  </span>
                )}
                <span className="px-2 py-1 rounded-xl bg-amber-100 border border-slate-800/30 font-bold text-slate-900 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-600 shrink-0" />
                  <span>
                    {realisticStyle
                      ? realisticStyle
                      : `${t(language, "styleVariant")} #${room.variant + 1}`}
                  </span>
                </span>
              </div>
            );
          })()}

          {room.connected && !def.walkable && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 border border-emerald-400 text-[10px] font-extrabold text-emerald-800">
              <CheckCircle2 className="w-3 h-3" />
              <span>{t(language, "connectedOk")}</span>
            </div>
          )}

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

          {/* 2D Spatial Synergy Readout (Factorio Adjacency Modifiers) */}
          <div className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-slate-700 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                {t(language, "synergyBonus")}
              </span>
              <span
                className={`font-extrabold tabular-nums ${
                  (room.synergyBonus ?? 0) > 0
                    ? "text-emerald-700"
                    : (room.synergyBonus ?? 0) < 0
                      ? "text-rose-700"
                      : "text-slate-600"
                }`}
              >
                {(room.synergyBonus ?? 0) > 0 ? "+" : ""}
                {room.synergyBonus ?? 0}%
              </span>
            </div>
            {(room.synergyTags?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-1">
                {room.synergyTags!.map((tag) => (
                  <span
                    key={tag}
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border inline-flex items-center gap-0.5 ${
                      tag === "garden_zen" || tag === "family_fun"
                        ? "bg-emerald-100 text-emerald-950 border-emerald-500"
                        : tag === "medical_care"
                          ? "bg-red-100 text-red-900 border-red-500"
                          : tag === "security_calm"
                            ? "bg-blue-100 text-blue-900 border-blue-400"
                            : tag === "restroom_comfort"
                              ? "bg-cyan-100 text-cyan-900 border-cyan-400"
                              : tag === "window_view" || tag === "amenity_boost" || tag === "hotel_amenity"
                                ? "bg-emerald-100 text-emerald-900 border-emerald-400"
                                : "bg-rose-100 text-rose-900 border-rose-400"
                    }`}
                  >
                    {tag === "garden_zen" && <TreePine className="w-2.5 h-2.5 shrink-0 text-emerald-700" />}
                    {tag === "medical_care" && <HeartPulse className="w-2.5 h-2.5 shrink-0" />}
                    {getSynergyTagLabel(language, tag)}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Floor-Planning Attractiveness & Logistics Advisor Card (Gemini UX Feature) */}
          {!def.walkable && room.type !== "stairs" && (() => {
            const floorFootfall = Math.round(metrics.floorFootfall?.[room.floor] ?? 0);
            const advisor = evaluateFloorPlanningAdvisor(room, floorFootfall, language);
            return (
              <div
                className={`border-2 rounded-xl p-2.5 space-y-1.5 ${advisor.ratingMeta.boxCls}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-[11px] text-slate-900 flex items-center gap-1">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>{t(language, "advisorTitle")}</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-lg border text-[10px] font-black whitespace-nowrap ${advisor.ratingMeta.badgeCls}`}
                  >
                    {advisor.ratingMeta.label}
                  </span>
                </div>

                {advisor.isOptimal ? (
                  <p className="text-[11px] font-extrabold text-emerald-900 leading-snug flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{t(language, "advisorTipOptimal")}</span>
                  </p>
                ) : (
                  <ul className="space-y-1 text-[11px] font-bold text-slate-800 leading-snug">
                    {advisor.tips.map((tip, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="text-amber-700 font-black shrink-0">•</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })()}

          {/* Condo Sale, Ongoing Management Fee & Owner Buyback Card */}
          {room.type === "residential" && (() => {
            const saleVal = room.salePrice ?? CONDO_SALE_PRICE;
            const buybackVal = Math.round(saleVal * CONDO_BUYBACK_MULTIPLIER);
            return (
              <div className="bg-amber-50/90 border-2 border-amber-600 rounded-xl p-2.5 space-y-1 text-[11px]">
                <div className="font-black text-amber-950 flex items-center gap-1.5">
                  <Home className="w-3.5 h-3.5 text-amber-700" />
                  <span>{t(language, "condoOwnershipTitle")}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 font-bold">{t(language, "condoSaleLabel")}</span>
                  <span className="font-extrabold text-emerald-700 tabular-nums">
                    +{formatMoney(saleVal)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 font-bold">{t(language, "condoMgmtFeeLabel")}</span>
                  <span className="font-extrabold text-emerald-700 tabular-nums">
                    +{formatMoney(
                      Math.round(
                        ((ROOM_DEFS.residential.baseRentOrFee * room.satisfaction) / 100) *
                          (1 + (room.synergyBonus ?? 0) / 100),
                      ),
                    )}
                    {t(language, "perDay")}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-amber-200">
                  <span className="text-rose-800 font-extrabold">{t(language, "condoBuybackLabel")}</span>
                  <span className="font-black text-rose-700 tabular-nums">
                    -{formatMoney(buybackVal)}
                  </span>
                </div>
              </div>
            );
          })()}

          {/* SimTower Rent / Pricing Tier Selector */}
          {supportsRentTier(room.type) && (() => {
            const activeTier: RentTier = room.rentTier ?? "normal";
            const activeMeta = RENT_TIER_META[activeTier];
            return (
              <div className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-slate-800 flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>{t(language, "rentTierTitle")}</span>
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums border ${
                      activeTier === "low"
                        ? "bg-emerald-100 text-emerald-900 border-emerald-400"
                        : activeTier === "high"
                          ? "bg-amber-100 text-amber-950 border-amber-500"
                          : "bg-sky-100 text-sky-900 border-sky-400"
                    }`}
                  >
                    ×{activeMeta.rentMult.toFixed(2).replace(/\.00$/, "")}
                    {activeMeta.satDelta !== 0
                      ? ` · ${activeMeta.satDelta > 0 ? "+" : ""}${activeMeta.satDelta}☺`
                      : ""}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {RENT_TIERS.map((tier) => {
                    const isActive = activeTier === tier;
                    const meta = RENT_TIER_META[tier];
                    const activeCls =
                      tier === "low"
                        ? "bg-emerald-300 text-emerald-950"
                        : tier === "high"
                          ? "bg-amber-300 text-amber-950"
                          : "bg-sky-300 text-sky-950";
                    return (
                      <button
                        key={tier}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setRoomRentTier(room.id, tier)}
                        className={`toon-btn rounded-xl px-1.5 py-1.5 text-[10px] font-extrabold flex flex-col items-center justify-center leading-tight cursor-pointer ${
                          isActive
                            ? activeCls
                            : "bg-slate-50 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <span>{getRentTierLabel(language, tier)}</span>
                        <span
                          className={`text-[9px] font-bold mt-0.5 tabular-nums ${
                            meta.satDelta > 0
                              ? "text-emerald-800"
                              : meta.satDelta < 0
                                ? "text-rose-700"
                                : "text-slate-500"
                          }`}
                        >
                          {meta.satDelta > 0
                            ? `+${meta.satDelta}% ☺`
                            : meta.satDelta < 0
                              ? `${meta.satDelta}% ☺`
                              : "±0% ☺"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[10px] font-semibold text-slate-500 leading-snug">
                  {t(language, "rentTierHint")}
                </p>
              </div>
            );
          })()}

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
              demolishAt(room.floor, room.col, room.row);
              setSelected(null);
            }}
            className="toon-btn w-full rounded-xl py-2 bg-rose-400 hover:bg-rose-500 text-white font-extrabold flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            <span>
              {room.type === "residential" && !sandboxMode
                ? `${t(language, "demolishBuybackBtn")} (-${formatMoney(
                    Math.round((room.salePrice ?? CONDO_SALE_PRICE) * CONDO_BUYBACK_MULTIPLIER),
                  )})`
                : t(language, "demolishBtn")}
            </span>
          </button>
        </div>
      </aside>
    );
  }

  if (selected.kind === "person") {
    const person = people.find((p) => p.id === selected.id);
    if (!person) return null;

    const isVip = person.role === "vip" || Boolean(person.isVipInspector);
    const roleMeta = getPersonRoleMeta(language, person.role, isVip);
    const stateMeta = getPersonStateMeta(language, person.state);
    const stressRounded = Math.max(0, Math.min(100, Math.round(person.stress)));
    const destRoom = person.destinationRoomId
      ? rooms.find((r) => r.id === person.destinationRoomId) ?? null
      : null;
    const destDef = destRoom ? ROOM_DEFS[destRoom.type] : null;
    const currentFloor = Math.round(person.floor);
    const currentCol = Math.round(person.col);
    const currentRow = Math.round(person.row);

    // Compact consecutive identical walk steps for crisp step-by-step route chips
    const compactRoute: RouteStep[] = [];
    for (const step of person.route) {
      const prev = compactRoute[compactRoute.length - 1];
      if (prev && prev.kind === "walk" && step.kind === "walk" && prev.toFloor === step.toFloor) {
        compactRoute[compactRoute.length - 1] = step;
      } else {
        compactRoute.push(step);
      }
    }

    return (
      <aside className="fixed bottom-[4.25rem] left-2 right-2 md:top-[7.25rem] xl:top-[4.75rem] md:right-3 md:left-auto md:bottom-auto z-20 md:w-80 max-w-[calc(100vw-1rem)] max-h-[38dvh] md:max-h-[calc(100dvh-21rem)] xl:max-h-[calc(100dvh-18.5rem)] pointer-events-auto toon-panel bg-[#fffdf7] rounded-2xl flex flex-col overflow-hidden">
        {/* Commuter Card Header */}
        <div
          className="px-3.5 py-2.5 border-b-2 border-slate-800 flex items-center justify-between gap-2"
          style={{ backgroundColor: roleMeta.headerBg }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Cute Toon Commuter Avatar Swatch */}
            <div className="w-9 h-9 rounded-xl bg-white/95 border-2 border-slate-800 flex flex-col items-center justify-center shrink-0 overflow-hidden shadow-[0_2px_0_#1e293b]">
              <span
                className="w-3.5 h-3.5 rounded-full border border-slate-800"
                style={{ backgroundColor: person.skinColor }}
              />
              <span
                className="w-5 h-3 rounded-t-md border-x border-t border-slate-800 -mt-0.5"
                style={{ backgroundColor: person.shirtColor }}
              />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800/80 flex items-center gap-1">
                <User className="w-3 h-3" />
                <span>{t(language, "inspectorTitlePerson")}</span>
              </div>
              <h2 className="font-extrabold text-sm text-slate-950 truncate flex items-center gap-1">
                {roleMeta.icon}
                <span>{roleMeta.label}</span>
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelected(null)}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1 bg-white text-slate-800 hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Commuter Card Body */}
        <div className="p-3.5 space-y-3 overflow-y-auto text-xs text-slate-800">
          {/* VIP Inspector Highlight Note */}
          {isVip && (
            <div className="bg-gradient-to-r from-amber-200 via-yellow-100 to-amber-200 border-2 border-amber-700 rounded-xl p-2 flex items-start gap-2 text-amber-950">
              <Crown className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span className="text-[11px] font-extrabold leading-snug">
                {t(language, "vipBadgeNote")}
              </span>
            </div>
          )}

          {/* Staff Duty Note (Housekeeper, Firefighter, Security Guard, Cleaning Staff) */}
          {(person.role === "housekeeper" ||
            person.role === "firefighter" ||
            person.role === "security_guard" ||
            person.role === "cleaner") && (
            <div
              className={`border-2 rounded-xl p-2 flex items-start gap-2 ${
                person.role === "housekeeper"
                  ? "bg-fuchsia-50 border-fuchsia-500 text-fuchsia-950"
                  : person.role === "firefighter"
                    ? "bg-red-50 border-red-600 text-red-950"
                    : person.role === "security_guard"
                      ? "bg-blue-50 border-blue-600 text-blue-950"
                      : "bg-teal-50 border-teal-600 text-teal-950"
              }`}
            >
              {person.role === "housekeeper" ? (
                <Sparkles className="w-4 h-4 text-fuchsia-600 shrink-0 mt-0.5" />
              ) : person.role === "firefighter" ? (
                <Flame className="w-4 h-4 text-red-600 fill-amber-300 shrink-0 mt-0.5" />
              ) : person.role === "security_guard" ? (
                <Shield className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              ) : (
                <Sparkles className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <span className="inline-block px-1.5 py-0.5 rounded-md bg-slate-900 text-white text-[9px] font-black tracking-wide">
                  {t(language, "staffOnlyBadge")}
                </span>
                <p className="text-[11px] font-extrabold leading-snug">
                  {person.role === "housekeeper"
                    ? t(language, "housekeeperBadgeNote")
                    : person.role === "firefighter"
                      ? t(language, "firefighterBadgeNote")
                      : person.role === "security_guard"
                        ? t(language, "securityGuardBadgeNote")
                        : t(language, "cleanerBadgeNote")}
                </p>
              </div>
            </div>
          )}

          {/* Left Behind (Full) Frustration Alert */}
          {person.rejectedByFullTimer > 0 && (
            <div className="bg-rose-500 border-2 border-slate-900 rounded-xl px-2.5 py-2 flex items-center gap-2 text-white font-black animate-pulse shadow-[0_2px_0_#1e293b]">
              <Ban className="w-4 h-4 shrink-0" />
              <span>{t(language, "leftBehindAlert")}</span>
            </div>
          )}

          {/* Role, Current Floor/Coord & State Badges */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl border font-extrabold text-[11px] ${roleMeta.badgeCls}`}
            >
              {roleMeta.icon}
              <span>{roleMeta.label}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveFloor(currentFloor);
                setCutawayEnabled(true);
              }}
              title={t(language, "clickFloorToJump")}
              className="px-2 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-extrabold tabular-nums transition-colors cursor-pointer"
            >
              {formatFloorLabel(currentFloor)} · ({currentCol}, {currentRow})
            </button>
            <span
              className={`px-2 py-1 rounded-xl border font-extrabold text-[11px] ${stateMeta.cls}`}
            >
              {stateMeta.label}
            </span>
          </div>

          {/* Live Stress Bar (0..100%) */}
          <div className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-1.5">
            <div className="flex items-center justify-between font-extrabold">
              <span className="flex items-center gap-1 text-slate-700">
                <HeartPulse
                  className={`w-3.5 h-3.5 ${
                    stressRounded >= 70
                      ? "text-rose-600"
                      : stressRounded >= 40
                        ? "text-amber-600"
                        : "text-emerald-600"
                  }`}
                />
                {t(language, "stressLevel")}
              </span>
              <span
                className={`tabular-nums ${
                  stressRounded >= 70
                    ? "text-rose-700"
                    : stressRounded >= 40
                      ? "text-amber-700"
                      : "text-emerald-700"
                }`}
              >
                {stressRounded}%
              </span>
            </div>
            <div className="h-2.5 bg-slate-100 border border-slate-800/30 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  stressRounded >= 70
                    ? "bg-rose-500"
                    : stressRounded >= 40
                      ? "bg-amber-400"
                      : "bg-emerald-400"
                }`}
                style={{ width: `${stressRounded}%` }}
              />
            </div>
          </div>

          {/* Wait Timer & Queue Position Grid */}
          <div className="grid grid-cols-2 gap-1.5">
            <div
              className={`border-2 rounded-xl px-2.5 py-2 ${
                person.waitSeconds >= 18
                  ? "bg-rose-50 border-rose-500"
                  : person.waitSeconds >= 10
                    ? "bg-amber-50 border-amber-500"
                    : "bg-white border-slate-800"
              }`}
            >
              <div className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {t(language, "waitTimerLabel")}
              </div>
              <div
                className={`font-extrabold text-sm tabular-nums mt-0.5 ${
                  person.waitSeconds >= 18
                    ? "text-rose-700"
                    : person.waitSeconds >= 10
                      ? "text-amber-700"
                      : "text-slate-900"
                }`}
              >
                {person.waitSeconds.toFixed(1)}s
              </div>
            </div>

            <div className="bg-white border-2 border-slate-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                <Users className="w-3 h-3" />
                {t(language, "queuePositionLabel")}
              </div>
              <div className="font-extrabold text-sm tabular-nums text-indigo-800 mt-0.5">
                {person.queueIndex >= 0
                  ? `#${person.queueIndex + 1} ${t(language, "inLineSuffix")}`
                  : t(language, "notQueuing")}
              </div>
            </div>
          </div>

          {/* Clickable Destination Room Card */}
          <div className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-1.5">
            <div className="text-[10px] font-extrabold uppercase tracking-wide text-slate-500 flex items-center gap-1">
              <MapPin className="w-3 h-3 text-rose-500" />
              {t(language, "destinationRoom")}
            </div>
            {destRoom && destDef ? (
              <button
                type="button"
                onClick={() => {
                  setActiveFloor(destRoom.floor);
                  setCutawayEnabled(true);
                  setSelected({ kind: "room", id: destRoom.id });
                }}
                title={t(language, "clickToSelectRoom")}
                className="toon-btn w-full rounded-xl px-2.5 py-2 bg-sky-50 hover:bg-sky-100 text-left flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-4 h-4 rounded-md border border-slate-800 shrink-0"
                    style={{ backgroundColor: destDef.color }}
                  />
                  <div className="min-w-0">
                    <div className="font-extrabold text-xs text-slate-900 truncate">
                      {language === "zh" ? destDef.labelZh : destDef.labelEn}
                    </div>
                    <div className="text-[10px] font-bold text-slate-600 tabular-nums">
                      {formatFloorLabel(destRoom.floor)} · ({destRoom.col}, {destRoom.row})
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              </button>
            ) : (
              <div className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-600">
                {t(language, "noDestination")}
              </div>
            )}
          </div>

          {/* Step-by-Step Route Chips */}
          <div className="bg-indigo-50/70 border-2 border-slate-800 rounded-xl p-2.5 space-y-1.5">
            <div className="text-[10px] font-extrabold uppercase tracking-wide text-slate-600 flex items-center gap-1">
              <Route className="w-3.5 h-3.5 text-indigo-600" />
              {t(language, "routePlanTitle")}
            </div>
            {compactRoute.length === 0 ? (
              <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t(language, "routeArrived")}</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1">
                {compactRoute.map((step, idx) => {
                  const chipStyle =
                    step.kind === "lift"
                      ? "bg-amber-200 text-amber-950 border-amber-600"
                      : step.kind === "stairs"
                        ? "bg-violet-200 text-violet-950 border-violet-600"
                        : "bg-white text-slate-800 border-slate-400";
                  return (
                    <span key={`${step.kind}-${idx}`} className="inline-flex items-center gap-1">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border text-[10px] font-extrabold ${chipStyle}`}
                      >
                        {step.kind === "lift" ? (
                          <ArrowUpDown className="w-2.5 h-2.5" />
                        ) : step.kind === "stairs" ? (
                          <Footprints className="w-2.5 h-2.5" />
                        ) : null}
                        {formatRouteChipLabel(language, step)}
                      </span>
                      {idx < compactRoute.length - 1 && (
                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </aside>
    );
  }

  // Single-Car Lift Well Inspector
  const lift = lifts.find((l) => l.id === selected.id);
  if (!lift) return null;

  const liftDef = LIFT_DEFS[lift.type];
  const liftTitle = language === "zh" ? liftDef.labelZh : liftDef.labelEn;
  const maxUnlockedFloor = getMaxUnlockedFloor(stars, sandboxMode);
  const car = lift.car;
  const queues = new Map<number, number>();
  for (const person of people) {
    if (person.state === "waiting_lift" && person.waitingShaftId === lift.id) {
      const floor = Math.round(person.floor);
      queues.set(floor, (queues.get(floor) ?? 0) + 1);
    }
  }
  const loadRatio = car.capacity > 0 ? Math.min(1, car.passengerIds.length / car.capacity) : 0;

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

  const dirSymbol = car.direction > 0 ? "↑" : car.direction < 0 ? "↓" : "•";
  const stateBadge =
    car.state === "moving"
      ? { label: t(language, "stateMoving"), cls: "bg-sky-200 text-sky-900" }
      : car.state === "doors_open"
        ? { label: t(language, "stateDoorsOpen"), cls: "bg-emerald-200 text-emerald-900" }
        : { label: t(language, "stateIdle"), cls: "bg-slate-200 text-slate-700" };

  return (
    <aside className="fixed bottom-[4.25rem] left-2 right-2 md:top-[7.25rem] xl:top-[4.75rem] md:right-3 md:left-auto md:bottom-auto z-20 md:w-84 max-w-[calc(100vw-1rem)] max-h-[38dvh] md:max-h-[calc(100dvh-21rem)] xl:max-h-[calc(100dvh-18.5rem)] pointer-events-auto toon-panel bg-[#fffdf7] rounded-2xl flex flex-col overflow-hidden">
      {/* Header */}
      <div
        className="px-3.5 py-2.5 border-b-2 border-slate-800 flex items-center justify-between gap-2"
        style={{ backgroundColor: liftDef.color }}
      >
        <div className="min-w-0 flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-white/90 border-2 border-slate-800 flex items-center justify-center shrink-0">
            {lift.type === "express" ? (
              <Zap className="w-4 h-4 text-sky-600" />
            ) : lift.type === "service" ? (
              <Wrench className="w-4 h-4 text-amber-800" />
            ) : (
              <ArrowUpDown className="w-4 h-4 text-amber-600" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800/80 tabular-nums">
                ({lift.col}, {lift.row})
              </span>
              <span className="px-1.5 py-0 rounded-md bg-slate-900 text-amber-300 text-[9px] font-extrabold">
                {t(language, "singleCarPerWell")}
              </span>
            </div>
            <h2 className="font-extrabold text-sm text-slate-950 truncate">{liftTitle}</h2>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSelected(null)}
          aria-label={t(language, "close")}
          className="toon-btn rounded-xl p-1 bg-white text-slate-800 hover:bg-slate-100 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-3 space-y-3 overflow-y-auto text-xs text-slate-800">
        {/* Live Single Cabin Status Card */}
        <div className="bg-white border-2 border-slate-800 rounded-xl p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
              {t(language, "cabinStatus")}
            </span>
            <div className="flex items-center gap-1">
              {car.isFull && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[10px] font-black animate-pulse">
                  {t(language, "cabinFullBadge")}
                </span>
              )}
              <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${stateBadge.cls}`}>
                {stateBadge.label}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-amber-300 font-black text-xs tabular-nums">
                {formatFloorLabel(Math.round(car.currentFloor))} {dirSymbol}
              </span>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-sky-100 border border-sky-300 text-[10px] font-extrabold text-sky-900">
                <Compass className="w-3 h-3 text-sky-700" />
                {t(language, "doorFacing")}: {formatDirectionLabel(language, lift.doorFacing)}
              </span>
            </div>
          </div>

          {/* Live Cabin Load Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-extrabold">
              <span className="flex items-center gap-1 text-slate-700">
                <Users className="w-3.5 h-3.5 text-indigo-600" />
                {t(language, "cabinLoad")}
              </span>
              <span
                className={`tabular-nums ${car.isFull ? "text-rose-600 font-black" : "text-slate-900"}`}
              >
                {car.passengerIds.length} / {car.capacity}
              </span>
            </div>
            <div className="h-2.5 bg-slate-100 border border-slate-800/30 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  car.isFull
                    ? "bg-rose-500"
                    : loadRatio >= 0.7
                      ? "bg-amber-400"
                      : "bg-emerald-400"
                }`}
                style={{ width: `${Math.round(loadRatio * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Live Telemetry Grid */}
        <section className="bg-amber-50 border-2 border-slate-800 rounded-xl p-2.5 space-y-2">
          <h3 className="font-extrabold text-[11px]">{t(language, "liveQueuesTitle")}</h3>
          {queues.size === 0 ? (
            <p className="text-[11px] text-slate-600">{t(language, "noActiveQueues")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {[...queues].sort(([a], [b]) => b - a).map(([floor, count]) => (
                <button key={floor} type="button" onClick={() => { setActiveFloor(floor); setCutawayEnabled(true); }} title={t(language, "clickFloorToJump")} className="toon-btn rounded-lg px-2 py-1 bg-white font-bold">
                  {formatFloorLabel(floor)} · {count} {t(language, "waitingQueue")}
                </button>
              ))}
            </div>
          )}
        </section>

        <div className="grid grid-cols-2 gap-1.5">
          <div className="bg-white border-2 border-slate-800 rounded-xl px-2.5 py-1.5">
            <div className="text-[10px] font-bold text-slate-500">
              {t(language, "servedSpan")}
            </div>
            <div className="font-extrabold text-sm text-slate-900 tabular-nums">
              {formatFloorLabel(lift.minFloor)} → {formatFloorLabel(lift.maxFloor)}
            </div>
          </div>
          <div
            className={`border-2 rounded-xl px-2.5 py-1.5 ${
              lift.fullRejectionsToday > 0
                ? "bg-rose-50 border-rose-500"
                : "bg-white border-slate-800"
            }`}
          >
            <div className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
              <Ban
                className={`w-3 h-3 ${
                  lift.fullRejectionsToday > 0 ? "text-rose-600" : "text-slate-400"
                }`}
              />
              {t(language, "fullRejectionsToday")}
            </div>
            <div
              className={`font-extrabold text-sm tabular-nums ${
                lift.fullRejectionsToday > 0 ? "text-rose-700" : "text-slate-900"
              }`}
            >
              {lift.fullRejectionsToday}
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

        {lift.type === "service" && (
          <div className="bg-amber-100 border-2 border-amber-600 rounded-xl px-2.5 py-2 flex items-start gap-2 text-[11px] font-extrabold text-amber-950">
            <Wrench className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
            <span>
              <span className="inline-block mr-1 px-1.5 py-0.5 rounded-md bg-slate-900 text-white text-[9px] font-black tracking-wide align-middle">
                {t(language, "staffOnlyBadge")}
              </span>
              {t(language, "serviceLiftNote")}
            </span>
          </div>
        )}

        {/* Factorio-Style Programmable Lift Bank Schedule & Floor Zone Filter */}
        <div className="bg-indigo-50/70 border-2 border-slate-800 rounded-xl p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-extrabold">
                {lift.bankId ?? "Bank A"}
              </span>
              <span className="text-[10px] font-extrabold text-slate-600 tabular-nums">
                {t(language, "utilizationLabel")}: {lift.utilizationPct ?? 0}%
              </span>
            </div>
            <button
              type="button"
              onClick={() => applyLiftSettingsToBank(lift.id)}
              className="toon-btn rounded-lg px-2 py-0.5 bg-amber-300 hover:bg-amber-400 text-slate-950 text-[10px] font-extrabold"
            >
              {t(language, "syncBank")}
            </button>
          </div>

          {/* Auto Rush Schedule Toggle */}
          <button
            type="button"
            onClick={() => toggleLiftAutoSchedule(lift.id)}
            aria-pressed={!!lift.autoSchedule}
            className={`toon-btn w-full rounded-xl px-2.5 py-1.5 flex items-center justify-between text-left ${
              lift.autoSchedule
                ? "bg-emerald-300 text-slate-950"
                : "bg-white text-slate-700 hover:bg-emerald-50"
            }`}
          >
            <div>
              <div className="font-extrabold text-[11px]">{t(language, "autoSchedule")}</div>
              <div className="text-[9px] font-semibold opacity-80">
                {t(language, "autoScheduleHint")}
              </div>
            </div>
            <span className="px-1.5 py-0.5 rounded-md bg-slate-900 text-white text-[9px] font-extrabold uppercase shrink-0">
              {lift.autoSchedule ? "ON" : "OFF"}
            </span>
          </button>

          {/* Served Floor Zone Filter */}
          <div className="space-y-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wide text-slate-600">
              {t(language, "zoneFilter")}
            </div>
            <div className="grid grid-cols-5 gap-1">
              {LIFT_ZONES.map((z) => {
                const active = (lift.zoneMode ?? "all") === z;
                const info = LIFT_ZONE_INFO[z];
                return (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setLiftZoneMode(lift.id, z)}
                    title={language === "zh" ? info.hintZh : info.hintEn}
                    className={`toon-btn rounded-lg py-1 px-1 text-[10px] font-extrabold truncate ${
                      active
                        ? "bg-sky-400 text-slate-950"
                        : "bg-white text-slate-700 hover:bg-sky-50"
                    }`}
                  >
                    {language === "zh" ? info.labelZh : info.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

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
                  aria-pressed={isSelected}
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
                        {t(language, "enabled")}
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

        {/* Shaft Span Extension Actions */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
            {t(language, "upgrades")}
          </div>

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

          {/* Side-by-Side Lift Bank Tip Pill */}
          <div className="bg-amber-50 border border-amber-300 rounded-xl px-2.5 py-2 flex items-start gap-1.5 text-[11px] font-bold text-amber-950 leading-snug">
            <Lightbulb className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <span>{t(language, "capacityTip")}</span>
          </div>
        </div>

        {/* Demolish Shaft */}
        <button
          type="button"
          onClick={() => {
            demolishAt(lift.minFloor, lift.col, lift.row);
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
