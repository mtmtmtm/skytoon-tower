"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpCircle,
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
  Landmark,
  Lightbulb,
  MapPin,
  MessageSquare,
  Route,
  Shield,
  ShoppingBag,
  Smile,
  Sparkles,
  Star,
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
  INITIAL_PLOT_BOUNDS,
  isFootfallLeasedRoom,
  isHotelRoomType,
  LIFT_DEFS,
  LIFT_POLICY_INFO,
  LIFT_UPGRADE_TIERS,
  getLiftUpgradedStats,
  ROOM_TRADEOFFS,
  LIFT_ZONE_INFO,
  MAINTENANCE_REPAIR_COST,
  MIN_FLOOR,
  RENT_TIER_META,
  RESIDENTIAL_STYLES,
  ROOM_DEFS,
  supportsRentTier,
} from "@/game/constants";
import {
  computeRoomPrestige,
  getRoomUpgradeCost,
  getRoomUpgradeMultiplier,
  RELIC_CATALOG,
} from "@/game/engagement";
import { formatDirectionLabel, formatMoney, t } from "@/game/i18n";
import { diagnoseCarParkConnection } from "@/game/pathfinding";
import {
  computePersonNeedsAndThought,
  getVenueValueFeedback,
  INSPECTION_INTERVALS,
  isMaintainableRoomType,
} from "@/game/rctMechanics";
import { getRoomActivityLabel } from "@/game/roomActivityLayout";
import type {
  Language,
  LiftPolicy,
  LiftShaft,
  LiftZoneMode,
  PersonRole,
  PersonState,
  PlotBounds,
  RelicId,
  RentTier,
  RoomInstance,
  RoomType,
  RouteStep,
  SynergyTag,
} from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { LifePersonCard } from "./LifePersonCard";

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
  "museum",
  "ski",
  "gym",
  "pool",
  "conference",
  "hotel_restaurant",
]);

function getDisconnectedWarningMessage(
  room: RoomInstance,
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  plotBounds: PlotBounds,
  lang: Language,
): string {
  if (room.type === "carpark") {
    const diag = diagnoseCarParkConnection(room, rooms, lifts, plotBounds);
    switch (diag) {
      case "no_road":
        return t(lang, "carparkWarnNoRoad");
      case "no_entrance":
        return t(lang, "carparkWarnNoEntrance");
      case "no_exit":
        return t(lang, "carparkWarnNoExit");
      case "no_pedestrian_link":
        return t(lang, "carparkWarnNoPedestrian");
      default:
        return t(lang, "roadWarnDisconnected");
    }
  }
  if (room.type === "road") {
    return t(lang, "roadWarnDisconnected");
  }
  if (room.type === "car_ramp") {
    return t(lang, "rampWarnDisconnected");
  }
  return t(lang, "disconnectedWarn");
}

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
  rooms: RoomInstance[],
  lifts: LiftShaft[],
  plotBounds: PlotBounds,
  floorFootfall: number,
  lang: Language,
) {
  const tags = new Set<SynergyTag>(room.synergyTags ?? []);
  const bonus = room.synergyBonus ?? 0;
  const isTenant = ADVISOR_TENANT_TYPES.has(room.type);
  const isLeased = isFootfallLeasedRoom(room.type);
  const tips: string[] = [];

  if (!room.connected) {
    if (room.type === "carpark" || room.type === "road" || room.type === "car_ramp") {
      tips.push(getDisconnectedWarningMessage(room, rooms, lifts, plotBounds, lang));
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
          badgeCls: "bg-emerald-500/15 text-emerald-800 border-emerald-500/30",
          boxCls: "bg-emerald-50/65 border-emerald-500/20",
        }
      : rating === "good"
        ? {
            label: t(lang, "advisorRatingGood"),
            badgeCls: "bg-sky-500/15 text-sky-800 border-sky-500/30",
            boxCls: "bg-sky-50/65 border-sky-500/20",
          }
        : rating === "fair"
          ? {
              label: t(lang, "advisorRatingFair"),
              badgeCls: "bg-amber-500/15 text-amber-800 border-amber-500/30",
              boxCls: "bg-amber-50/65 border-amber-500/20",
            }
          : {
              label: t(lang, "advisorRatingUnattractive"),
              badgeCls: "bg-rose-500/15 text-rose-800 border-rose-500/30",
              boxCls: "bg-rose-50/65 border-rose-500/20",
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
    case "escalator_flow":
      return lang === "zh" ? "手扶梯動線 +8%" : "Escalator Flow +8%";
    case "no_hotel_counter":
      return t(lang, "tagNoHotelCounter");
    case "no_hotel_facility":
      return lang === "zh" ? "缺飯店設施 -10%" : "Needs Hotel Facility -10%";
    case "no_dining":
      return lang === "zh" ? "缺鄰近餐飲 -8%" : "Needs Nearby Dining -8%";
    case "low_footfall":
      return lang === "zh" ? "人潮不足 -12%" : "Low Footfall -12%";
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
      accent: "#f59e0b",
      badgeCls: "bg-amber-500/15 text-amber-900 border-amber-500/30",
      icon: <Crown className="w-3.5 h-3.5 text-amber-600" />,
    };
  }
  switch (role) {
    case "worker":
      return {
        label: t(lang, "roleWorker"),
        accent: "#0ea5e9",
        badgeCls: "bg-sky-500/15 text-sky-900 border-sky-500/25",
        icon: <Briefcase className="w-3.5 h-3.5 text-sky-600" />,
      };
    case "shopper":
      return {
        label: t(lang, "roleShopper"),
        accent: "#ec4899",
        badgeCls: "bg-pink-500/15 text-pink-900 border-pink-500/25",
        icon: <ShoppingBag className="w-3.5 h-3.5 text-pink-600" />,
      };
    case "resident":
      return {
        label: t(lang, "roleResident"),
        accent: "#10b981",
        badgeCls: "bg-emerald-500/15 text-emerald-900 border-emerald-500/25",
        icon: <Home className="w-3.5 h-3.5 text-emerald-600" />,
      };
    case "housekeeper":
      return {
        label: t(lang, "roleHousekeeper"),
        accent: "#d946ef",
        badgeCls: "bg-fuchsia-500/15 text-fuchsia-900 border-fuchsia-500/25",
        icon: <Sparkles className="w-3.5 h-3.5 text-fuchsia-600" />,
      };
    case "firefighter":
      return {
        label: t(lang, "roleFirefighter"),
        accent: "#ef4444",
        badgeCls: "bg-rose-500/15 text-rose-900 border-rose-500/25",
        icon: <Shield className="w-3.5 h-3.5 text-rose-600" />,
      };
    case "security_guard":
      return {
        label: t(lang, "roleSecurityGuard"),
        accent: "#2563eb",
        badgeCls: "bg-blue-500/15 text-blue-900 border-blue-500/25",
        icon: <Shield className="w-3.5 h-3.5 text-blue-600" />,
      };
    case "cleaner":
      return {
        label: t(lang, "roleCleaner"),
        accent: "#14b8a6",
        badgeCls: "bg-teal-500/15 text-teal-900 border-teal-500/25",
        icon: <Sparkles className="w-3.5 h-3.5 text-teal-600" />,
      };
  }
}

function getPersonStateMeta(lang: Language, state: PersonState) {
  switch (state) {
    case "walking":
      return { label: t(lang, "personStateWalking"), cls: "bg-sky-500/12 text-sky-800 border-sky-500/25" };
    case "waiting_lift":
      return { label: t(lang, "personStateWaitingLift"), cls: "bg-amber-500/15 text-amber-900 border-amber-500/30" };
    case "riding_lift":
      return { label: t(lang, "personStateRidingLift"), cls: "bg-indigo-500/12 text-indigo-800 border-indigo-500/25" };
    case "inside_room":
      return { label: t(lang, "personStateInsideRoom"), cls: "bg-emerald-500/12 text-emerald-800 border-emerald-500/25" };
    case "using_stairs":
      return { label: t(lang, "personStateUsingStairs"), cls: "bg-violet-500/12 text-violet-800 border-violet-500/25" };
    case "leaving":
      return { label: t(lang, "personStateLeaving"), cls: "bg-rose-500/12 text-rose-800 border-rose-500/25" };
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

export interface InspectorPanelProps {
  onOpenStrategyHub?: (tab: "tech" | "museum" | "marketing" | "rating") => void;
}

const NON_UPGRADEABLE_TYPES: ReadonlySet<RoomType> = new Set([
  "corridor",
  "lobby",
  "road",
  "car_ramp",
  "stairs",
  "door",
  "carpark",
]);

export function InspectorPanel({ onOpenStrategyHub }: InspectorPanelProps = {}) {
  const hasSelection = useGameStore((s) => s.selected !== null);
  if (!hasSelection) return null;
  return <InspectorPanelBody onOpenStrategyHub={onOpenStrategyHub} />;
}

function InspectorPanelBody({ onOpenStrategyHub }: InspectorPanelProps) {
  const selected = useGameStore((s) => s.selected);
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);
  const people = useGameStore((s) => s.people);
  const metrics = useGameStore((s) => s.metrics);
  const plotBounds = useGameStore((s) => s.plotBounds ?? INITIAL_PLOT_BOUNDS);
  const funds = useGameStore((s) => s.funds);
  const stars = useGameStore((s) => s.stars);
  const sandboxMode = useGameStore((s) => s.sandboxMode);
  const timeMinutes = useGameStore((s) => s.timeMinutes);
  const language = useGameStore((s) => s.language);
  const researchPoints = useGameStore((s) => s.researchPoints);
  const unlockedTechs = useGameStore((s) => s.unlockedTechs);
  const relicInventory = useGameStore((s) => s.relicInventory);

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
  const upgradeRoom = useGameStore((s) => s.upgradeRoom);
  const assignExhibit = useGameStore((s) => s.assignExhibit);
  const repairRoom = useGameStore((s) => s.repairRoom);
  const repairLift = useGameStore((s) => s.repairLift);
  const upgradeLift = useGameStore((s) => s.upgradeLift);
  const setLiftInspection = useGameStore((s) => s.setLiftInspection);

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
    const disconnectedMessage = !room.connected
      ? getDisconnectedWarningMessage(room, rooms, lifts, plotBounds, language)
      : null;

    return (
      <aside className="fixed bottom-[4.25rem] left-2 right-2 md:top-[7.25rem] xl:top-[4.75rem] md:right-3 md:left-auto md:bottom-auto z-20 md:w-80 max-w-[calc(100vw-1rem)] max-h-[38dvh] md:max-h-[calc(100dvh-21rem)] xl:max-h-[calc(100dvh-18.5rem)] pointer-events-auto toon-panel animate-studio-in bg-white/84 backdrop-blur-xl border border-slate-900/10 rounded-3xl flex flex-col overflow-hidden shadow-[0_18px_40px_-14px_rgba(15,23,42,0.22)]">
        {/* Color-Accented Frosted Studio Header */}
        <div
          className="relative px-4 py-3 border-b border-slate-900/8 flex items-center justify-between gap-2.5 overflow-hidden"
          style={{
            background: `linear-gradient(135deg, ${def.color}38 0%, rgba(255,255,255,0.82) 70%)`,
          }}
        >
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[3px]"
            style={{ backgroundColor: def.color }}
          />
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-xl border border-slate-900/12 shadow-sm shrink-0 flex items-center justify-center"
              style={{ backgroundColor: def.color }}
            >
              {room.type === "carpark" ? (
                <Car className="w-4 h-4 text-slate-900" />
              ) : room.type === "museum" ? (
                <Landmark className="w-4 h-4 text-amber-950" />
              ) : (
                <Home className="w-4 h-4 text-slate-900/85" />
              )}
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {t(language, "inspectorTitleRoom")}
              </div>
              <h2 className="font-extrabold text-[15px] text-slate-900 truncate leading-tight">
                {roomLabel}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelected(null)}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white/75 hover:bg-white border border-slate-900/10 text-slate-600 hover:text-slate-950 shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 space-y-2.5 overflow-y-auto text-xs text-slate-800">
          {/* Sleek Crimson ON FIRE Alert Card */}
          {room.onFire && (
            <div className="bg-gradient-to-br from-rose-600 via-red-600 to-rose-700 border border-rose-300/30 rounded-2xl p-3 space-y-2 text-white shadow-lg shadow-rose-600/25">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-xs flex items-center gap-1.5 animate-pulse">
                  <Flame className="w-4 h-4 text-amber-300 fill-amber-300 shrink-0" />
                  <span>{t(language, "onFireCardTitle")}</span>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-950/45 text-amber-200 text-[10px] font-bold tabular-nums border border-white/15">
                  {t(language, "fireIntensityLabel")}:{" "}
                  {Math.max(0, Math.min(100, Math.round(room.fireProgress ?? 0)))}%
                </span>
              </div>
              <div className="h-2 bg-rose-950/55 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-300 via-orange-400 to-yellow-200 rounded-full transition-all duration-200"
                  style={{
                    width: `${Math.max(4, Math.min(100, Math.round(room.fireProgress ?? 0)))}%`,
                  }}
                />
              </div>
              <button
                type="button"
                disabled={!sandboxMode && funds < FIRE_HELICOPTER_COST}
                onClick={() => callFireHelicopter()}
                className={`toon-btn w-full rounded-xl py-1.5 px-3 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                  sandboxMode || funds >= FIRE_HELICOPTER_COST
                    ? "bg-amber-300 hover:bg-amber-200 text-slate-950 shadow-sm cursor-pointer"
                    : "bg-rose-950/50 text-rose-200 cursor-not-allowed opacity-70"
                }`}
              >
                <span>
                  🚁 {t(language, "callFireCopter")} (
                  {sandboxMode ? t(language, "free") : formatMoney(FIRE_HELICOPTER_COST)})
                </span>
              </button>
            </div>
          )}

          {/* Exact Disconnected Warning (Car Park / Car Road / Car Ramp / Corridor) */}
          {disconnectedMessage && (
            <div
              role="alert"
              className="bg-amber-50/90 border border-amber-500/35 rounded-2xl p-2.5 flex items-start gap-2 text-amber-950 shadow-xs"
            >
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span className="text-[11px] font-bold leading-snug">{disconnectedMessage}</span>
            </div>
          )}

          {/* Footfall Leasing Card for newly built vacant rooms OR Vacancy Banner */}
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
                  className="bg-gradient-to-br from-indigo-50/85 via-sky-50/75 to-white/80 border border-indigo-500/20 rounded-2xl p-3 space-y-2 text-slate-900 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-xs text-indigo-950 flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>{t(language, "footfallLeasingTitle")}</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold tabular-nums">
                      {leaseProgress}%
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="bg-white/80 border border-indigo-500/15 rounded-xl px-2.5 py-1.5">
                      <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500">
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
                    <div className="bg-white/80 border border-indigo-500/15 rounded-xl px-2.5 py-1.5">
                      <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500">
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
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                      <span>{t(language, "tenantOpeningProgress")}</span>
                      <span className="tabular-nums text-slate-900">{leaseProgress}%</span>
                    </div>
                    <div className="h-2 bg-slate-900/8 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isLowTraffic
                            ? "bg-gradient-to-r from-amber-400 to-orange-400"
                            : "bg-gradient-to-r from-sky-500 to-emerald-500"
                        }`}
                        style={{ width: `${Math.max(3, leaseProgress)}%` }}
                      />
                    </div>
                  </div>

                  <p
                    className={`text-[10px] font-semibold leading-snug ${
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
                className="bg-gradient-to-br from-rose-50/90 via-amber-50/75 to-white/80 border border-rose-500/25 rounded-2xl p-2.5 space-y-1 text-rose-950"
              >
                <div className="flex items-center gap-1.5 font-extrabold text-xs text-rose-800">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{t(language, "vacantBannerTitle")}</span>
                </div>
                <p className="text-[11px] font-semibold leading-snug text-rose-900/85">
                  {t(language, "vacantBannerHint")}
                </p>
              </div>
            )
          )}

          {/* Missing Hotel Counter Warning */}
          {isHotelRoomType(room.type) &&
            !rooms.some((r) => r.type === "hotel_counter" && r.connected) && (
              <div className="bg-amber-50/90 border border-amber-500/30 rounded-2xl p-2.5 flex items-start gap-2 text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span className="text-[11px] font-bold leading-snug">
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
                    boxCls: "bg-gradient-to-r from-rose-600 to-red-600 border-rose-400/40 text-white animate-pulse shadow-md shadow-rose-500/20",
                    badgeCls: "bg-slate-950/60 text-rose-100",
                    icon: <AlertTriangle className="w-4 h-4 text-amber-200 shrink-0" />,
                    label: t(language, "cleanStatusInfested"),
                  }
                : cleanliness === "dirty"
                  ? {
                      boxCls: "bg-amber-50/85 border-amber-500/30 text-amber-950",
                      badgeCls: "bg-amber-500/20 text-amber-900 border border-amber-500/30",
                      icon: <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />,
                      label: t(language, "cleanStatusDirty"),
                    }
                  : {
                      boxCls: "bg-emerald-50/75 border-emerald-500/25 text-emerald-950",
                      badgeCls: "bg-emerald-500/15 text-emerald-800 border border-emerald-500/25",
                      icon: <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />,
                      label: t(language, "cleanStatusClean"),
                    };
            const pestSecondsLeft = Math.max(0, Math.ceil(60 - (room.dirtySeconds ?? 0)));
            return (
              <div className={`border rounded-2xl p-2.5 space-y-1.5 ${cleanMeta.boxCls}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-extrabold text-[11px]">
                    {cleanMeta.icon}
                    <span>{t(language, "hotelCleanliness")}</span>
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${cleanMeta.badgeCls}`}>
                    {cleanMeta.label}
                  </span>
                </div>
                {cleanliness === "dirty" && (
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
                    <span className="leading-snug">{t(language, "hotelDirtyHint")}</span>
                    <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-900 text-amber-100 font-bold tabular-nums">
                      {t(language, "pestRiskIn")} {pestSecondsLeft}s
                    </span>
                  </div>
                )}
                {cleanliness === "infested" && (
                  <div className="text-[10px] font-semibold leading-snug">
                    {t(language, "hotelInfestedHint")}
                  </div>
                )}
              </div>
            );
          })()}

          {/* B2 Metro Station Train Status */}
          {room.type === "metro" && (
            <div
              className={`border rounded-2xl px-3 py-2 flex items-center gap-2 text-[11px] font-bold ${
                (room.metroTrainTimer ?? 0) > 0
                  ? "bg-gradient-to-r from-blue-600 to-indigo-600 border-blue-400/30 text-white shadow-sm"
                  : "bg-blue-50/75 border-blue-500/20 text-blue-950"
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

          {/* Crisp Pill Metadata Tags: Location, Footprint, Orientation, Door Opening & Style */}
          {(() => {
            const realisticStyle = getRealisticRoomStyleName(room, language);
            const heightFloors = room.heightFloors ?? def.heightFloors ?? 1;
            const doorSide = room.doorSide ?? room.facing;
            const showDoorOpening = !def.walkable || room.doorSide !== undefined;
            return (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white font-bold text-[11px] tabular-nums">
                  {formatFloorLabel(room.floor)} · ({room.col}, {room.row})
                </span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 font-bold text-[11px] text-indigo-900 tabular-nums">
                  {heightFloors > 1
                    ? `${room.width}×${room.depth}×${heightFloors}`
                    : `${room.width}×${room.depth}`}
                </span>
                <span
                  className="px-2 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/20 font-semibold text-[11px] text-sky-900 flex items-center gap-1"
                  title={t(language, "orientationLabel")}
                >
                  <Compass className="w-3 h-3 text-sky-600 shrink-0" />
                  <span>
                    {t(language, "orientationLabel")}: {formatDirectionLabel(language, room.facing)}
                  </span>
                </span>
                {showDoorOpening && (
                  <span
                    className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 font-semibold text-[11px] text-emerald-900 flex items-center gap-1"
                    title={t(language, "doorOpening")}
                  >
                    <DoorOpen className="w-3 h-3 text-emerald-600 shrink-0" />
                    <span>
                      {t(language, "doorOpening")}: {formatDirectionLabel(language, doorSide)}
                    </span>
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full bg-amber-500/12 border border-amber-500/25 font-semibold text-[11px] text-amber-950 flex items-center gap-1">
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

          {room.connected && (!def.walkable || room.type === "carpark") && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-[10px] font-bold text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {room.type === "carpark"
                  ? t(language, "carRoadConnectedOk")
                  : t(language, "connectedOk")}
              </span>
            </div>
          )}

          <p className="text-[11px] text-slate-600 leading-relaxed">{roomDesc}</p>

          {/* Room Prestige & Module Upgrade Card (non-walkable / upgradeable rooms) */}
          {!def.walkable && !NON_UPGRADEABLE_TYPES.has(room.type) && (() => {
            const prestige = computeRoomPrestige(room, rooms, unlockedTechs);
            const level = room.upgradeLevel ?? 1;
            const upgradeMult = getRoomUpgradeMultiplier(level);
            const upgradeCost = getRoomUpgradeCost(room);
            const canAffordUpgrade =
              upgradeCost !== null &&
              (sandboxMode || (funds >= upgradeCost.funds && researchPoints >= upgradeCost.rp));

            return (
              <div className="bg-gradient-to-br from-amber-50/85 via-white/85 to-indigo-50/65 border border-amber-500/25 rounded-2xl p-3 space-y-2 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[11px] text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>{t(language, "roomPrestigeTitle")}</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="px-2 py-0.5 rounded-full bg-slate-900 text-amber-300 text-[10px] font-black tabular-nums">
                      Lv.{level}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-500/12 border border-indigo-500/25 text-indigo-900 text-[10px] font-extrabold tabular-nums">
                      ×{upgradeMult.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div
                    className="flex items-center gap-0.5"
                    aria-label={`${prestige.stars} / 5`}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`w-4 h-4 ${
                          n <= prestige.stars
                            ? "fill-amber-400 text-amber-600"
                            : "fill-slate-200/80 text-slate-300"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] font-bold text-slate-500 tabular-nums">
                    {prestige.score}/100
                  </span>
                </div>

                {upgradeCost !== null ? (
                  <button
                    type="button"
                    disabled={!canAffordUpgrade}
                    onClick={() => upgradeRoom(room.id)}
                    className={`toon-btn w-full rounded-xl py-1.5 px-2.5 text-[11px] font-extrabold flex items-center justify-between gap-2 transition-all ${
                      canAffordUpgrade
                        ? "bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-600 hover:brightness-105 text-white shadow-sm cursor-pointer"
                        : "bg-slate-200/80 text-slate-500 cursor-not-allowed opacity-75"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {t(language, "upgradeRoomBtn")} → Lv.{upgradeCost.nextLevel}
                      </span>
                    </span>
                    <span className="tabular-nums text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-slate-950/25">
                      {formatMoney(upgradeCost.funds)} · {upgradeCost.rp} RP
                    </span>
                  </button>
                ) : (
                  <div className="w-full rounded-xl py-1.5 px-2.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 text-[11px] font-black flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{t(language, "maxLevelBadge")}</span>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Museum Curator Card */}
          {room.type === "museum" && (() => {
            const currentRelic = room.exhibitId ? RELIC_CATALOG[room.exhibitId] : null;
            const ownedCounts = new Map<RelicId, number>();
            for (const owned of relicInventory) {
              ownedCounts.set(owned.relicId, (ownedCounts.get(owned.relicId) ?? 0) + 1);
            }
            const uniqueRelicIds = Array.from(ownedCounts.keys());

            return (
              <div className="bg-gradient-to-br from-amber-50/90 via-yellow-50/75 to-white/85 border border-amber-500/30 rounded-2xl p-3 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[11px] text-amber-950 flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>{t(language, "museumExhibitTitle")}</span>
                  </span>
                  {currentRelic && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wide border ${
                        currentRelic.rarity === "legendary"
                          ? "bg-amber-300/60 text-amber-950 border-amber-600/30"
                          : currentRelic.rarity === "rare"
                            ? "bg-sky-200/70 text-sky-950 border-sky-500/30"
                            : "bg-slate-200/80 text-slate-700 border-slate-400/30"
                      }`}
                    >
                      {currentRelic.rarity}
                    </span>
                  )}
                </div>

                {currentRelic ? (
                  <div className="bg-white/85 border border-amber-500/20 rounded-xl p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-extrabold text-xs text-slate-900 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-900/15"
                          style={{ backgroundColor: currentRelic.accentColor }}
                        />
                        <span className="truncate">
                          {language === "zh" ? currentRelic.nameZh : currentRelic.nameEn}
                        </span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold tabular-nums">
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-500/25">
                        ✨ {language === "zh" ? "熱度" : "Buzz"} +{currentRelic.buzz}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/12 text-indigo-900 border border-indigo-500/25">
                        🧪 {language === "zh" ? "知識" : "Knowledge"} +{currentRelic.knowledge} RP
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-amber-950/5 border border-dashed border-amber-500/30 px-2.5 py-2 text-[11px] font-semibold text-amber-900/80 text-center">
                    {t(language, "noExhibitLabel")}
                  </div>
                )}

                {/* Selectable Owned Relics + Clear Pill */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => assignExhibit(room.id, null)}
                    aria-pressed={!room.exhibitId}
                    className={`rounded-full px-2 py-1 text-[10px] font-bold border transition-all cursor-pointer ${
                      !room.exhibitId
                        ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                        : "bg-white/80 hover:bg-white text-slate-600 border-slate-900/12"
                    }`}
                  >
                    {language === "zh" ? "撤展" : "Clear"}
                  </button>
                  {uniqueRelicIds.map((relicId) => {
                    const relic = RELIC_CATALOG[relicId];
                    const count = ownedCounts.get(relicId) ?? 1;
                    const isSelected = room.exhibitId === relicId;
                    return (
                      <button
                        key={relicId}
                        type="button"
                        onClick={() => assignExhibit(room.id, relicId)}
                        aria-pressed={isSelected}
                        className={`rounded-full px-2 py-1 text-[10px] font-bold border inline-flex items-center gap-1 transition-all cursor-pointer ${
                          isSelected
                            ? "bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 border-amber-600/40 shadow-xs"
                            : "bg-white/85 hover:bg-amber-50 text-slate-800 border-amber-500/25"
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: relic.accentColor }}
                        />
                        <span>{language === "zh" ? relic.nameZh : relic.nameEn}</span>
                        {count > 1 && (
                          <span className="text-[9px] font-black opacity-75 tabular-nums">
                            ×{count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Quick Run Expeditions Button */}
                <button
                  type="button"
                  onClick={() => onOpenStrategyHub?.("museum")}
                  className="toon-btn w-full rounded-xl py-1.5 px-2.5 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 hover:brightness-105 text-slate-950 text-[11px] font-black flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-amber-950 shrink-0" />
                  <span>{t(language, "openExpeditionsBtn")}</span>
                </button>
              </div>
            );
          })()}

          {/* RCT Reliability & Maintenance Card for Maintainable Venues */}
          {isMaintainableRoomType(room.type) && (() => {
            const rawReliability = room.reliability ?? 100;
            const reliabilityPct = Math.max(
              0,
              Math.min(100, Math.round(room.brokenDown ? 0 : rawReliability)),
            );
            const needsRepair = Boolean(room.brokenDown) || rawReliability < 85;
            const canAffordRepair = sandboxMode || funds >= MAINTENANCE_REPAIR_COST;
            return (
              <div
                className={`border rounded-2xl p-3 space-y-2 ${
                  room.brokenDown
                    ? "bg-rose-50/90 border-rose-500/40 shadow-xs"
                    : reliabilityPct < 85
                      ? "bg-amber-50/80 border-amber-500/30"
                      : "bg-white/75 border-slate-900/8"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[11px] text-slate-900 flex items-center gap-1.5">
                    <Wrench
                      className={`w-3.5 h-3.5 shrink-0 ${
                        room.brokenDown
                          ? "text-rose-600"
                          : reliabilityPct < 85
                            ? "text-amber-600"
                            : "text-emerald-600"
                      }`}
                    />
                    <span>{t(language, "maintenanceTitle")}</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums border ${
                      room.brokenDown || reliabilityPct < 55
                        ? "bg-rose-500/15 text-rose-800 border-rose-500/30"
                        : reliabilityPct < 85
                          ? "bg-amber-500/15 text-amber-900 border-amber-500/30"
                          : "bg-emerald-500/12 text-emerald-800 border-emerald-500/25"
                    }`}
                  >
                    {reliabilityPct}%
                  </span>
                </div>

                {room.brokenDown && (
                  <div
                    role="alert"
                    className="bg-gradient-to-r from-rose-600 to-red-600 text-white rounded-xl px-2.5 py-2 flex items-center gap-2 text-[11px] font-extrabold animate-pulse shadow-sm"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-200 shrink-0" />
                    <span className="leading-snug">{t(language, "brokenDownAlert")}</span>
                  </div>
                )}

                <div className="h-2 bg-slate-900/8 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      room.brokenDown || reliabilityPct < 55
                        ? "bg-gradient-to-r from-rose-500 to-red-500"
                        : reliabilityPct < 85
                          ? "bg-gradient-to-r from-amber-400 to-orange-400"
                          : "bg-gradient-to-r from-emerald-400 to-teal-500"
                    }`}
                    style={{ width: `${Math.max(room.brokenDown ? 4 : 0, reliabilityPct)}%` }}
                  />
                </div>

                {needsRepair && (
                  <button
                    type="button"
                    disabled={!canAffordRepair}
                    onClick={() => repairRoom(room.id)}
                    className={`toon-btn w-full rounded-xl py-1.5 px-2.5 text-[11px] font-extrabold flex items-center justify-between gap-2 transition-all ${
                      canAffordRepair
                        ? room.brokenDown
                          ? "bg-gradient-to-r from-rose-600 to-amber-500 hover:brightness-105 text-white shadow-sm cursor-pointer"
                          : "bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-105 text-slate-950 shadow-xs cursor-pointer"
                        : "bg-slate-200/80 text-slate-500 cursor-not-allowed opacity-75"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 shrink-0" />
                      <span>{t(language, "repairNowBtn")}</span>
                    </span>
                    <span className="tabular-nums text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-slate-950/15">
                      {sandboxMode ? t(language, "free") : formatMoney(MAINTENANCE_REPAIR_COST)}
                    </span>
                  </button>
                )}
              </div>
            );
          })()}

          {/* Occupancy & Satisfaction Metrics Glass Card */}
          <div className="bg-white/70 border border-slate-900/8 rounded-2xl p-3 space-y-2.5">
            {/* Occupancy Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-bold">
                <span className="flex items-center gap-1.5 text-slate-600">
                  {room.type === "carpark" ? (
                    <Car className="w-3.5 h-3.5 text-sky-600" />
                  ) : (
                    <Users className="w-3.5 h-3.5 text-sky-600" />
                  )}
                  {room.type === "carpark" ? t(language, "parkedSlots") : t(language, "occupancy")}
                </span>
                <span className="tabular-nums font-extrabold text-slate-900">
                  {room.occupants} / {room.capacity}
                </span>
              </div>
              <div className="h-2 bg-slate-900/8 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-500 transition-all duration-300"
                  style={{ width: `${Math.round(occRatio * 100)}%` }}
                />
              </div>
            </div>

            <div className="h-px bg-slate-900/6" />

            {/* Satisfaction Gauge */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-bold">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <Smile className="w-3.5 h-3.5 text-emerald-600" />
                  {t(language, "satisfaction")}
                </span>
                <span
                  className={`tabular-nums font-extrabold ${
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
              <div className="h-2 bg-slate-900/8 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    satRounded >= 72
                      ? "bg-gradient-to-r from-emerald-400 to-teal-500"
                      : satRounded >= 50
                        ? "bg-gradient-to-r from-amber-400 to-orange-400"
                        : "bg-gradient-to-r from-rose-500 to-red-500"
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, satRounded))}%` }}
                />
              </div>
            </div>
          </div>

          {/* 2D Spatial Synergy Readout */}
          <div className="bg-white/70 border border-slate-900/8 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                {t(language, "synergyBonus")}
              </span>
              <span
                className={`font-extrabold tabular-nums px-2 py-0.5 rounded-full text-[11px] ${
                  (room.synergyBonus ?? 0) > 0
                    ? "bg-emerald-500/12 text-emerald-700"
                    : (room.synergyBonus ?? 0) < 0
                      ? "bg-rose-500/12 text-rose-700"
                      : "bg-slate-900/6 text-slate-600"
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
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${
                      tag === "garden_zen" || tag === "family_fun"
                        ? "bg-emerald-500/12 text-emerald-900 border-emerald-500/25"
                        : tag === "medical_care"
                          ? "bg-rose-500/12 text-rose-900 border-rose-500/25"
                          : tag === "security_calm"
                            ? "bg-blue-500/12 text-blue-900 border-blue-500/25"
                            : tag === "restroom_comfort"
                              ? "bg-cyan-500/12 text-cyan-900 border-cyan-500/25"
                              : tag === "window_view" || tag === "amenity_boost" || tag === "hotel_amenity"
                                ? "bg-emerald-500/10 text-emerald-900 border-emerald-500/20"
                                : "bg-rose-500/12 text-rose-900 border-rose-500/25"
                    }`}
                  >
                    {tag === "garden_zen" && <TreePine className="w-2.5 h-2.5 shrink-0 text-emerald-600" />}
                    {tag === "medical_care" && <HeartPulse className="w-2.5 h-2.5 shrink-0" />}
                    {getSynergyTagLabel(language, tag)}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Floor-Planning Attractiveness & Logistics Advisor Card */}
          {!def.walkable && room.type !== "stairs" && (() => {
            const floorFootfall = Math.round(metrics.floorFootfall?.[room.floor] ?? 0);
            const advisor = evaluateFloorPlanningAdvisor(
              room,
              rooms,
              lifts,
              plotBounds,
              floorFootfall,
              language,
            );
            return (
              <div className={`border rounded-2xl p-3 space-y-1.5 ${advisor.ratingMeta.boxCls}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[11px] text-slate-900 flex items-center gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>{t(language, "advisorTitle")}</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${advisor.ratingMeta.badgeCls}`}
                  >
                    {advisor.ratingMeta.label}
                  </span>
                </div>

                {advisor.isOptimal ? (
                  <p className="text-[11px] font-semibold text-emerald-800 leading-snug flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{t(language, "advisorTipOptimal")}</span>
                  </p>
                ) : (
                  <ul className="space-y-1 text-[11px] font-semibold text-slate-700 leading-snug">
                    {advisor.tips.map((tip, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="text-amber-600 font-black shrink-0">•</span>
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
              <div className="bg-amber-50/70 border border-amber-500/25 rounded-2xl p-3 space-y-1.5 text-[11px]">
                <div className="font-extrabold text-amber-950 flex items-center gap-1.5">
                  <Home className="w-3.5 h-3.5 text-amber-600" />
                  <span>{t(language, "condoOwnershipTitle")}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">{t(language, "condoSaleLabel")}</span>
                  <span className="font-bold text-emerald-700 tabular-nums">
                    +{formatMoney(saleVal)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">{t(language, "condoMgmtFeeLabel")}</span>
                  <span className="font-bold text-emerald-700 tabular-nums">
                    +{formatMoney(
                      Math.round(
                        ((ROOM_DEFS.residential.baseRentOrFee * room.satisfaction) / 100) *
                          (1 + (room.synergyBonus ?? 0) / 100),
                      ),
                    )}
                    {t(language, "perDay")}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-amber-500/20">
                  <span className="text-rose-800 font-bold">{t(language, "condoBuybackLabel")}</span>
                  <span className="font-extrabold text-rose-700 tabular-nums">
                    -{formatMoney(buybackVal)}
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Segmented Rent / Pricing Tier Selector */}
          {supportsRentTier(room.type) && (() => {
            const activeTier: RentTier = room.rentTier ?? "normal";
            const activeMeta = RENT_TIER_META[activeTier];
            const valueFeedback = getVenueValueFeedback(room);
            const valueBadgeCls =
              valueFeedback.sentiment === "positive"
                ? "bg-emerald-500/15 text-emerald-800 border-emerald-500/30"
                : valueFeedback.sentiment === "negative"
                  ? "bg-rose-500/15 text-rose-800 border-rose-500/30"
                  : "bg-sky-500/12 text-sky-800 border-sky-500/25";
            return (
              <div className="bg-white/70 border border-slate-900/8 rounded-2xl p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>{t(language, "rentTierTitle")}</span>
                  </span>
                  <div className="flex items-center gap-1 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${valueBadgeCls}`}
                    >
                      {language === "zh" ? valueFeedback.labelZh : valueFeedback.labelEn}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums border ${
                        activeTier === "low"
                          ? "bg-emerald-500/12 text-emerald-800 border-emerald-500/25"
                          : activeTier === "high"
                            ? "bg-amber-500/15 text-amber-900 border-amber-500/30"
                            : "bg-sky-500/12 text-sky-800 border-sky-500/25"
                      }`}
                    >
                      ×{activeMeta.rentMult.toFixed(2).replace(/\.00$/, "")}
                      {activeMeta.satDelta !== 0
                        ? ` · ${activeMeta.satDelta > 0 ? "+" : ""}${activeMeta.satDelta}☺`
                        : ""}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/5 border border-slate-900/6">
                  {RENT_TIERS.map((tier) => {
                    const isActive = activeTier === tier;
                    const meta = RENT_TIER_META[tier];
                    const activeCls =
                      tier === "low"
                        ? "bg-gradient-to-b from-emerald-500 to-emerald-600 text-white shadow-sm"
                        : tier === "high"
                          ? "bg-gradient-to-b from-amber-400 to-amber-500 text-slate-950 shadow-sm"
                          : "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-sm";
                    return (
                      <button
                        key={tier}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setRoomRentTier(room.id, tier)}
                        className={`rounded-lg px-1.5 py-1.5 text-[10px] font-bold flex flex-col items-center justify-center leading-tight transition-all cursor-pointer ${
                          isActive
                            ? activeCls
                            : "bg-transparent text-slate-600 hover:bg-white/80 hover:text-slate-900"
                        }`}
                      >
                        <span>{getRentTierLabel(language, tier)}</span>
                        <span
                          className={`text-[9px] font-semibold mt-0.5 tabular-nums ${
                            isActive
                              ? tier === "high"
                                ? "text-slate-900/80"
                                : "text-white/90"
                              : meta.satDelta > 0
                                ? "text-emerald-700"
                                : meta.satDelta < 0
                                  ? "text-rose-600"
                                  : "text-slate-400"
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

                <p className="text-[10px] font-medium text-slate-500 leading-snug">
                  {t(language, "rentTierHint")}
                </p>
              </div>
            );
          })()}

          {/* Financials */}
          <div className="bg-emerald-50/55 border border-emerald-500/20 rounded-2xl p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-semibold flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-amber-500" />
                {t(language, "dailyRevenue")}
              </span>
              <span className="font-bold text-emerald-700 tabular-nums">
                +{formatMoney(room.dailyRevenue)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 font-semibold">{t(language, "dailyUpkeep")}</span>
              <span className="font-bold text-rose-600 tabular-nums">
                -{formatMoney(def.dailyUpkeep)}
              </span>
            </div>
            <div className="pt-1.5 border-t border-emerald-500/20 flex items-center justify-between font-extrabold">
              <span className="text-slate-800">{t(language, "netDaily")}</span>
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
            className="toon-btn w-full rounded-xl py-2 bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-600 hover:to-rose-700 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm shadow-rose-500/20 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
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

    let liveActivityLabel: string | null = null;
    if (person.state === "inside_room" && destRoom) {
      let slotIndex = 0;
      for (let i = 0; i < people.length; i++) {
        const other = people[i];
        if (other.id === person.id) break;
        if (other.state === "inside_room" && other.destinationRoomId === destRoom.id) {
          slotIndex++;
        }
      }
      liveActivityLabel = getRoomActivityLabel(destRoom.type, slotIndex, timeMinutes, language, person.role);
    }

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
      <aside className="fixed bottom-[4.25rem] left-2 right-2 md:top-[7.25rem] xl:top-[4.75rem] md:right-3 md:left-auto md:bottom-auto z-20 md:w-80 max-w-[calc(100vw-1rem)] max-h-[38dvh] md:max-h-[calc(100dvh-21rem)] xl:max-h-[calc(100dvh-18.5rem)] pointer-events-auto toon-panel animate-studio-in bg-white/84 backdrop-blur-xl border border-slate-900/10 rounded-3xl flex flex-col overflow-hidden shadow-[0_18px_40px_-14px_rgba(15,23,42,0.22)]">
        {/* Commuter Card Header */}
        <div
          className="relative px-4 py-3 border-b border-slate-900/8 flex items-center justify-between gap-2.5 overflow-hidden"
          style={{
            background: `linear-gradient(135deg, ${roleMeta.accent}24 0%, rgba(255,255,255,0.84) 70%)`,
          }}
        >
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[3px]"
            style={{ backgroundColor: roleMeta.accent }}
          />
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Avatar Swatch */}
            <div className="w-9 h-9 rounded-2xl bg-white/95 border border-slate-900/12 flex flex-col items-center justify-center shrink-0 overflow-hidden shadow-xs">
              <span
                className="w-3.5 h-3.5 rounded-full border border-slate-900/20"
                style={{ backgroundColor: person.skinColor }}
              />
              <span
                className="w-5 h-3 rounded-t-md border-x border-t border-slate-900/20 -mt-0.5"
                style={{ backgroundColor: person.shirtColor }}
              />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <User className="w-3 h-3" />
                <span>{t(language, "inspectorTitlePerson")}</span>
              </div>
              <h2 className="font-extrabold text-[15px] text-slate-900 truncate flex items-center gap-1.5 leading-tight">
                {roleMeta.icon}
                <span>{roleMeta.label}</span>
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelected(null)}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white/75 hover:bg-white border border-slate-900/10 text-slate-600 hover:text-slate-950 shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Commuter Card Body */}
        <div className="p-3.5 space-y-2.5 overflow-y-auto text-xs text-slate-800">
          {/* Tower Life: persistent named profile + pedestrian follow camera */}
          {!isVip && person.role !== "housekeeper" && person.role !== "firefighter" &&
            person.role !== "security_guard" && person.role !== "cleaner" && (
            <LifePersonCard person={person} />
          )}
          {/* VIP Inspector Highlight Note */}
          {isVip && (
            <div className="bg-gradient-to-r from-amber-50/95 via-yellow-50/90 to-amber-50/95 border border-amber-500/30 rounded-2xl p-2.5 flex items-start gap-2 text-amber-950">
              <Crown className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span className="text-[11px] font-bold leading-snug">
                {t(language, "vipBadgeNote")}
              </span>
            </div>
          )}

          {/* Staff Duty Note */}
          {(person.role === "housekeeper" ||
            person.role === "firefighter" ||
            person.role === "security_guard" ||
            person.role === "cleaner") && (
            <div
              className={`border rounded-2xl p-2.5 flex items-start gap-2 ${
                person.role === "housekeeper"
                  ? "bg-fuchsia-50/80 border-fuchsia-500/25 text-fuchsia-950"
                  : person.role === "firefighter"
                    ? "bg-rose-50/80 border-rose-500/25 text-rose-950"
                    : person.role === "security_guard"
                      ? "bg-blue-50/80 border-blue-500/25 text-blue-950"
                      : "bg-teal-50/80 border-teal-500/25 text-teal-950"
              }`}
            >
              {person.role === "housekeeper" ? (
                <Sparkles className="w-4 h-4 text-fuchsia-600 shrink-0 mt-0.5" />
              ) : person.role === "firefighter" ? (
                <Flame className="w-4 h-4 text-rose-600 fill-amber-300 shrink-0 mt-0.5" />
              ) : person.role === "security_guard" ? (
                <Shield className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              ) : (
                <Sparkles className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <span className="inline-block px-2 py-0.5 rounded-full bg-slate-900 text-white text-[9px] font-bold tracking-wide">
                  {t(language, "staffOnlyBadge")}
                </span>
                <p className="text-[11px] font-semibold leading-snug">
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
            <div className="bg-gradient-to-r from-rose-500 to-red-600 border border-rose-300/30 rounded-2xl px-3 py-2 flex items-center gap-2 text-white font-bold animate-pulse shadow-sm">
              <Ban className="w-4 h-4 shrink-0" />
              <span>{t(language, "leftBehindAlert")}</span>
            </div>
          )}

          {/* Role, Current Floor/Coord & State Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-bold text-[11px] ${roleMeta.badgeCls}`}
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
              className="px-2.5 py-0.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] tabular-nums transition-colors cursor-pointer"
            >
              {formatFloorLabel(currentFloor)} · ({currentCol}, {currentRow})
            </button>
            <span
              className={`px-2.5 py-0.5 rounded-full border font-bold text-[11px] ${stateMeta.cls}`}
            >
              {stateMeta.label}
            </span>
          </div>

          {/* Live Room Activity Pill */}
          {liveActivityLabel && (
            <div className="bg-gradient-to-r from-emerald-50/90 via-sky-50/85 to-teal-50/90 backdrop-blur-md border border-emerald-500/25 rounded-2xl px-3 py-2 flex items-center gap-2 text-emerald-950 shadow-xs">
              <span className="w-5 h-5 rounded-lg bg-gradient-to-br from-emerald-500 to-sky-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Sparkles className="w-3 h-3" />
              </span>
              <span className="text-[11px] font-extrabold leading-snug truncate">
                {liveActivityLabel}
              </span>
            </div>
          )}

          {/* RCT Guest Needs & Thought Card */}
          {(() => {
            const thoughtResult = computePersonNeedsAndThought(person, rooms, lifts, metrics);
            const needRows = [
              { label: t(language, "needHappiness"), value: Math.round(thoughtResult.needs.happiness) },
              { label: t(language, "needHunger"), value: Math.round(thoughtResult.needs.hunger) },
              { label: t(language, "needRestroom"), value: Math.round(thoughtResult.needs.restroom) },
              { label: t(language, "needEnergy"), value: Math.round(thoughtResult.needs.energy) },
            ];
            const bubbleCls =
              thoughtResult.sentiment === "positive"
                ? "bg-emerald-50/90 border-emerald-500/30 text-emerald-950"
                : thoughtResult.sentiment === "negative"
                  ? "bg-rose-50/90 border-rose-500/30 text-rose-950"
                  : "bg-sky-50/80 border-sky-500/25 text-slate-800";
            return (
              <div className="bg-white/75 border border-slate-900/8 rounded-2xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[11px] text-slate-900 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>{t(language, "guestNeedsTitle")}</span>
                  </span>
                </div>

                {/* 4 Mini Need Progress Bars */}
                <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
                  {needRows.map((item) => {
                    const val = Math.max(0, Math.min(100, item.value));
                    const barCls =
                      val >= 65
                        ? "bg-gradient-to-r from-emerald-400 to-teal-500"
                        : val >= 40
                          ? "bg-gradient-to-r from-amber-400 to-orange-400"
                          : "bg-gradient-to-r from-rose-500 to-red-500";
                    const valTextCls =
                      val >= 65
                        ? "text-emerald-700"
                        : val >= 40
                          ? "text-amber-700"
                          : "text-rose-700";
                    return (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span className="text-slate-600 truncate">{item.label}</span>
                          <span className={`tabular-nums font-extrabold ${valTextCls}`}>
                            {val}%
                          </span>
                        </div>
                        <div className="h-1.5 bg-slate-900/8 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-200 ${barCls}`}
                            style={{ width: `${val}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Quoted Speech-Bubble Card */}
                <div className={`border rounded-xl px-2.5 py-2 text-[11px] font-semibold italic leading-snug ${bubbleCls}`}>
                  “{language === "zh" ? thoughtResult.thoughtZh : thoughtResult.thoughtEn}”
                </div>
              </div>
            );
          })()}

          {/* Live Stress Bar */}
          <div className="bg-white/70 border border-slate-900/8 rounded-2xl p-3 space-y-1.5">
            <div className="flex items-center justify-between font-bold">
              <span className="flex items-center gap-1.5 text-slate-600">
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
                className={`tabular-nums font-extrabold ${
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
            <div className="h-2 bg-slate-900/8 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  stressRounded >= 70
                    ? "bg-gradient-to-r from-rose-500 to-red-500"
                    : stressRounded >= 40
                      ? "bg-gradient-to-r from-amber-400 to-orange-400"
                      : "bg-gradient-to-r from-emerald-400 to-teal-500"
                }`}
                style={{ width: `${stressRounded}%` }}
              />
            </div>
          </div>

          {/* Wait Timer & Queue Position Grid */}
          <div className="grid grid-cols-2 gap-2">
            <div
              className={`border rounded-2xl px-3 py-2 ${
                person.waitSeconds >= 18
                  ? "bg-rose-50/80 border-rose-500/30"
                  : person.waitSeconds >= 10
                    ? "bg-amber-50/80 border-amber-500/30"
                    : "bg-white/70 border-slate-900/8"
              }`}
            >
              <div className="text-[10px] font-semibold text-slate-500 flex items-center gap-1">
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

            <div className="bg-white/70 border border-slate-900/8 rounded-2xl px-3 py-2">
              <div className="text-[10px] font-semibold text-slate-500 flex items-center gap-1">
                <Users className="w-3 h-3" />
                {t(language, "queuePositionLabel")}
              </div>
              <div className="font-extrabold text-sm tabular-nums text-indigo-700 mt-0.5">
                {person.queueIndex >= 0
                  ? `#${person.queueIndex + 1} ${t(language, "inLineSuffix")}`
                  : t(language, "notQueuing")}
              </div>
            </div>
          </div>

          {/* Clickable Destination Room Card */}
          <div className="bg-white/70 border border-slate-900/8 rounded-2xl p-3 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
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
                className="toon-btn w-full rounded-xl px-2.5 py-2 bg-sky-50/75 hover:bg-sky-100/80 border border-sky-500/20 text-left flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-4 h-4 rounded-md border border-slate-900/15 shrink-0"
                    style={{ backgroundColor: destDef.color }}
                  />
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-slate-900 truncate">
                      {language === "zh" ? destDef.labelZh : destDef.labelEn}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500 tabular-nums">
                      {formatFloorLabel(destRoom.floor)} · ({destRoom.col}, {destRoom.row})
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              </button>
            ) : (
              <div className="rounded-xl bg-slate-900/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600">
                {t(language, "noDestination")}
              </div>
            )}
          </div>

          {/* Step-by-Step Route Chips */}
          <div className="bg-indigo-50/60 border border-indigo-500/18 rounded-2xl p-3 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-900/70 flex items-center gap-1">
              <Route className="w-3.5 h-3.5 text-indigo-600" />
              {t(language, "routePlanTitle")}
            </div>
            {compactRoute.length === 0 ? (
              <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t(language, "routeArrived")}</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1">
                {compactRoute.map((step, idx) => {
                  const chipStyle =
                    step.kind === "lift"
                      ? "bg-amber-500/15 text-amber-950 border-amber-500/30"
                      : step.kind === "stairs"
                        ? "bg-violet-500/15 text-violet-950 border-violet-500/30"
                        : "bg-white/85 text-slate-700 border-slate-900/10";
                  return (
                    <span key={`${step.kind}-${idx}`} className="inline-flex items-center gap-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${chipStyle}`}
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
      ? { label: t(language, "stateMoving"), cls: "bg-sky-500/15 text-sky-800 border-sky-500/25" }
      : car.state === "doors_open"
        ? { label: t(language, "stateDoorsOpen"), cls: "bg-emerald-500/15 text-emerald-800 border-emerald-500/25" }
        : { label: t(language, "stateIdle"), cls: "bg-slate-900/8 text-slate-600 border-slate-900/10" };

  return (
    <aside className="fixed bottom-[4.25rem] left-2 right-2 md:top-[7.25rem] xl:top-[4.75rem] md:right-3 md:left-auto md:bottom-auto z-20 md:w-84 max-w-[calc(100vw-1rem)] max-h-[38dvh] md:max-h-[calc(100dvh-21rem)] xl:max-h-[calc(100dvh-18.5rem)] pointer-events-auto toon-panel animate-studio-in bg-white/84 backdrop-blur-xl border border-slate-900/10 rounded-3xl flex flex-col overflow-hidden shadow-[0_18px_40px_-14px_rgba(15,23,42,0.22)]">
      {/* Header */}
      <div
        className="relative px-4 py-3 border-b border-slate-900/8 flex items-center justify-between gap-2.5 overflow-hidden"
        style={{
          background: `linear-gradient(135deg, ${liftDef.color}38 0%, rgba(255,255,255,0.84) 70%)`,
        }}
      >
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[3px]"
          style={{ backgroundColor: liftDef.color }}
        />
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-white/90 border border-slate-900/10 shadow-xs flex items-center justify-center shrink-0">
            {lift.type === "express" ? (
              <Zap className="w-4 h-4 text-sky-600" />
            ) : lift.type === "service" ? (
              <Wrench className="w-4 h-4 text-amber-700" />
            ) : (
              <ArrowUpDown className="w-4 h-4 text-amber-600" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 tabular-nums">
                ({lift.col}, {lift.row})
              </span>
              <span className="px-1.5 py-0.5 rounded-full bg-slate-900 text-amber-300 text-[9px] font-bold leading-none">
                {t(language, "singleCarPerWell")}
              </span>
            </div>
            <h2 className="font-extrabold text-[15px] text-slate-900 truncate leading-tight">
              {liftTitle}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSelected(null)}
          aria-label={t(language, "close")}
          className="toon-btn rounded-xl p-1.5 bg-white/75 hover:bg-white border border-slate-900/10 text-slate-600 hover:text-slate-950 shrink-0 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-3.5 space-y-2.5 overflow-y-auto text-xs text-slate-800">
        {/* Live Single Cabin Status Card */}
        <div className="bg-white/75 border border-slate-900/8 rounded-2xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {t(language, "cabinStatus")}
            </span>
            <div className="flex items-center gap-1">
              {car.isFull && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold animate-pulse">
                  {t(language, "cabinFullBadge")}
                </span>
              )}
              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${stateBadge.cls}`}>
                {stateBadge.label}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-amber-300 font-black text-xs tabular-nums">
                {formatFloorLabel(Math.round(car.currentFloor))} {dirSymbol}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/20 text-[10px] font-bold text-sky-900">
                <Compass className="w-3 h-3 text-sky-600" />
                {t(language, "doorFacing")}: {formatDirectionLabel(language, lift.doorFacing)}
              </span>
            </div>
          </div>

          {/* Live Cabin Load Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="flex items-center gap-1.5 text-slate-600">
                <Users className="w-3.5 h-3.5 text-indigo-500" />
                {t(language, "cabinLoad")}
              </span>
              <span
                className={`tabular-nums font-extrabold ${car.isFull ? "text-rose-600" : "text-slate-900"}`}
              >
                {car.passengerIds.length} / {car.capacity}
              </span>
            </div>
            <div className="h-2 bg-slate-900/8 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  car.isFull
                    ? "bg-gradient-to-r from-rose-500 to-red-500"
                    : loadRatio >= 0.7
                      ? "bg-gradient-to-r from-amber-400 to-orange-400"
                      : "bg-gradient-to-r from-emerald-400 to-teal-500"
                }`}
                style={{ width: `${Math.round(loadRatio * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Lift Drive Upgrade Card (Speed & Capacity Tiers with Power/Upkeep Trade-off) */}
        {(() => {
          const curLevel = (lift.upgradeLevel ?? 1) as 1 | 2 | 3;
          const curStats = getLiftUpgradedStats(lift.type, curLevel);
          const nextLevel = curLevel < 3 ? ((curLevel + 1) as 2 | 3) : null;
          const nextStats = nextLevel ? getLiftUpgradedStats(lift.type, nextLevel) : null;
          const nextTier = nextLevel ? LIFT_UPGRADE_TIERS[nextLevel] : null;
          const canAfford = !nextTier || sandboxMode || funds >= nextTier.cost;
          return (
            <div className="bg-gradient-to-br from-sky-50/90 to-indigo-50/70 border border-sky-500/25 rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-[11px] text-slate-900 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span>{t(language, "liftUpgradeTitle")}</span>
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-sky-600 text-white tabular-nums">
                  Lv.{curLevel} / 3
                </span>
              </div>
              <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-700">
                <span>{language === "zh" ? curStats.tier.nameZh : curStats.tier.nameEn}</span>
                <span className="tabular-nums text-sky-800">
                  {lift.speedFloorsPerSec.toFixed(1)} fl/s · {car.capacity} pax
                </span>
              </div>
              {nextStats && nextTier ? (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold text-slate-600 flex items-center justify-between gap-1">
                    <span className="text-emerald-700 font-bold">
                      → {nextStats.speedFloorsPerSec.toFixed(1)} fl/s · {car.capacity + (nextStats.capacity - curStats.capacity)} pax
                    </span>
                    <span className="text-rose-700 font-bold tabular-nums">
                      +{formatMoney(nextStats.dailyUpkeep - curStats.dailyUpkeep)}/d · +{nextStats.powerDrawKw - curStats.powerDrawKw}kW
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => upgradeLift(lift.id)}
                    className={`toon-btn w-full rounded-xl py-1.5 px-2.5 text-[11px] font-extrabold flex items-center justify-between gap-2 transition-all ${
                      canAfford
                        ? "bg-gradient-to-r from-sky-600 to-indigo-600 hover:brightness-105 text-white shadow-sm cursor-pointer"
                        : "bg-slate-200/80 text-slate-500 cursor-not-allowed opacity-75"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {t(language, "liftUpgradeBtn")} → Lv.{nextLevel}
                      </span>
                    </span>
                    <span className="tabular-nums text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-slate-950/20">
                      {sandboxMode ? t(language, "free") : formatMoney(nextTier.cost)}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="text-[10.5px] font-extrabold text-emerald-700 bg-emerald-100/70 border border-emerald-400/30 rounded-xl px-2.5 py-1.5 text-center">
                  ✨ {t(language, "liftMaxTier")}
                </div>
              )}
            </div>
          );
        })()}

        {/* RCT Reliability & Inspection Card */}
        {(() => {
          const rawReliability = lift.reliability ?? 100;
          const reliabilityPct = Math.max(
            0,
            Math.min(100, Math.round(lift.brokenDown ? 0 : rawReliability)),
          );
          const activeInterval = lift.inspectionInterval ?? "standard";
          const needsRepair = Boolean(lift.brokenDown) || rawReliability < 85;
          const canAffordRepair = sandboxMode || funds >= MAINTENANCE_REPAIR_COST;
          return (
            <div
              className={`border rounded-2xl p-3 space-y-2.5 ${
                lift.brokenDown
                  ? "bg-rose-50/90 border-rose-500/40 shadow-xs"
                  : reliabilityPct < 85
                    ? "bg-amber-50/80 border-amber-500/30"
                    : "bg-white/75 border-slate-900/8"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-[11px] text-slate-900 flex items-center gap-1.5">
                  <Wrench
                    className={`w-3.5 h-3.5 shrink-0 ${
                      lift.brokenDown
                        ? "text-rose-600"
                        : reliabilityPct < 85
                          ? "text-amber-600"
                          : "text-emerald-600"
                    }`}
                  />
                  <span>{t(language, "maintenanceTitle")}</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums border ${
                    lift.brokenDown || reliabilityPct < 55
                      ? "bg-rose-500/15 text-rose-800 border-rose-500/30"
                      : reliabilityPct < 85
                        ? "bg-amber-500/15 text-amber-900 border-amber-500/30"
                        : "bg-emerald-500/12 text-emerald-800 border-emerald-500/25"
                  }`}
                >
                  {reliabilityPct}%
                </span>
              </div>

              {lift.brokenDown && (
                <div
                  role="alert"
                  className="bg-gradient-to-r from-rose-600 to-red-600 text-white rounded-xl px-2.5 py-2 flex items-center gap-2 text-[11px] font-extrabold animate-pulse shadow-sm"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-200 shrink-0" />
                  <span className="leading-snug">{t(language, "brokenDownAlert")}</span>
                </div>
              )}

              <div className="h-2 bg-slate-900/8 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    lift.brokenDown || reliabilityPct < 55
                      ? "bg-gradient-to-r from-rose-500 to-red-500"
                      : reliabilityPct < 85
                        ? "bg-gradient-to-r from-amber-400 to-orange-400"
                        : "bg-gradient-to-r from-emerald-400 to-teal-500"
                  }`}
                  style={{ width: `${Math.max(lift.brokenDown ? 4 : 0, reliabilityPct)}%` }}
                />
              </div>

              {/* 3 Compact Inspection Interval Pills */}
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {t(language, "inspectionIntervalLabel")}
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/5 border border-slate-900/6">
                  {INSPECTION_INTERVALS.map((opt) => {
                    const isSelected = activeInterval === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setLiftInspection(lift.id, opt.id)}
                        className={`rounded-lg px-1 py-1.5 text-[10px] font-bold flex flex-col items-center justify-center leading-tight transition-all cursor-pointer ${
                          isSelected
                            ? "bg-gradient-to-b from-indigo-500 to-indigo-600 text-white shadow-sm"
                            : "bg-transparent text-slate-600 hover:bg-white/80 hover:text-slate-900"
                        }`}
                      >
                        <span className="truncate max-w-full">
                          {language === "zh" ? opt.labelZh : opt.labelEn}
                        </span>
                        <span
                          className={`text-[9px] font-semibold mt-0.5 tabular-nums ${
                            isSelected ? "text-white/85" : "text-slate-400"
                          }`}
                        >
                          {opt.costPerDay > 0
                            ? `${formatMoney(opt.costPerDay)}${t(language, "perDay")}`
                            : t(language, "free")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {needsRepair && (
                <button
                  type="button"
                  disabled={!canAffordRepair}
                  onClick={() => repairLift(lift.id)}
                  className={`toon-btn w-full rounded-xl py-1.5 px-2.5 text-[11px] font-extrabold flex items-center justify-between gap-2 transition-all ${
                    canAffordRepair
                      ? lift.brokenDown
                        ? "bg-gradient-to-r from-rose-600 to-amber-500 hover:brightness-105 text-white shadow-sm cursor-pointer"
                        : "bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-105 text-slate-950 shadow-xs cursor-pointer"
                      : "bg-slate-200/80 text-slate-500 cursor-not-allowed opacity-75"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 shrink-0" />
                    <span>{t(language, "repairNowBtn")}</span>
                  </span>
                  <span className="tabular-nums text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-slate-950/15">
                    {sandboxMode ? t(language, "free") : formatMoney(MAINTENANCE_REPAIR_COST)}
                  </span>
                </button>
              )}
            </div>
          );
        })()}

        {/* Live Queues Card */}
        <section className="bg-amber-50/70 border border-amber-500/25 rounded-2xl p-3 space-y-2">
          <h3 className="font-bold text-[10px] uppercase tracking-wider text-amber-900/80">
            {t(language, "liveQueuesTitle")}
          </h3>
          {queues.size === 0 ? (
            <p className="text-[11px] text-slate-600 font-medium">{t(language, "noActiveQueues")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {[...queues]
                .sort(([a], [b]) => b - a)
                .map(([floor, count]) => (
                  <button
                    key={floor}
                    type="button"
                    onClick={() => {
                      setActiveFloor(floor);
                      setCutawayEnabled(true);
                    }}
                    title={t(language, "clickFloorToJump")}
                    className="toon-btn rounded-xl px-2.5 py-1 bg-white/90 hover:bg-white border border-amber-500/25 font-bold text-[11px] text-slate-800 cursor-pointer"
                  >
                    {formatFloorLabel(floor)} · {count} {t(language, "waitingQueue")}
                  </button>
                ))}
            </div>
          )}
        </section>

        {/* Telemetry Stat Tiles */}
        <div className="grid grid-cols-2 gap-1.5">
          <div className="bg-white/70 border border-slate-900/8 rounded-2xl px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">
              {t(language, "servedSpan")}
            </div>
            <div className="font-extrabold text-sm text-slate-900 tabular-nums mt-0.5">
              {formatFloorLabel(lift.minFloor)} → {formatFloorLabel(lift.maxFloor)}
            </div>
          </div>
          <div
            className={`border rounded-2xl px-3 py-2 ${
              lift.fullRejectionsToday > 0
                ? "bg-rose-50/80 border-rose-500/25"
                : "bg-white/70 border-slate-900/8"
            }`}
          >
            <div className="text-[10px] font-semibold text-slate-500 flex items-center gap-1">
              <Ban
                className={`w-3 h-3 ${
                  lift.fullRejectionsToday > 0 ? "text-rose-600" : "text-slate-400"
                }`}
              />
              {t(language, "fullRejectionsToday")}
            </div>
            <div
              className={`font-extrabold text-sm tabular-nums mt-0.5 ${
                lift.fullRejectionsToday > 0 ? "text-rose-700" : "text-slate-900"
              }`}
            >
              {lift.fullRejectionsToday}
            </div>
          </div>
          <div className="bg-white/70 border border-slate-900/8 rounded-2xl px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {t(language, "avgWait")}
            </div>
            <div className={`font-extrabold text-sm tabular-nums mt-0.5 ${waitColor}`}>
              {lift.avgWaitSec.toFixed(1)}s
            </div>
          </div>
          <div className="bg-white/70 border border-slate-900/8 rounded-2xl px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-500">
              {t(language, "tripsToday")}
            </div>
            <div className="font-extrabold text-sm text-indigo-700 tabular-nums mt-0.5">
              {lift.tripsToday}
            </div>
          </div>
        </div>

        {lift.type === "express" && (
          <div className="bg-sky-50/75 border border-sky-500/20 rounded-2xl px-3 py-2 text-[11px] font-semibold text-sky-900">
            {t(language, "expressStopsNote")}
          </div>
        )}

        {lift.type === "service" && (
          <div className="bg-amber-50/85 border border-amber-500/25 rounded-2xl px-3 py-2 flex items-start gap-2 text-[11px] font-bold text-amber-950">
            <Wrench className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <span className="inline-block mr-1.5 px-2 py-0.5 rounded-full bg-slate-900 text-white text-[9px] font-bold tracking-wide align-middle">
                {t(language, "staffOnlyBadge")}
              </span>
              {t(language, "serviceLiftNote")}
            </span>
          </div>
        )}

        {/* Programmable Lift Bank Schedule & Segmented Floor Zone Filter */}
        <div className="bg-indigo-50/60 border border-indigo-500/18 rounded-2xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                {lift.bankId ?? "Bank A"}
              </span>
              <span className="text-[10px] font-bold text-slate-600 tabular-nums">
                {t(language, "utilizationLabel")}: {lift.utilizationPct ?? 0}%
              </span>
            </div>
            <button
              type="button"
              onClick={() => applyLiftSettingsToBank(lift.id)}
              className="toon-btn rounded-lg px-2 py-1 bg-amber-300 hover:bg-amber-400 text-slate-950 text-[10px] font-bold cursor-pointer"
            >
              {t(language, "syncBank")}
            </button>
          </div>

          {/* Auto Rush Schedule Toggle */}
          <button
            type="button"
            onClick={() => toggleLiftAutoSchedule(lift.id)}
            aria-pressed={!!lift.autoSchedule}
            className={`toon-btn w-full rounded-xl px-2.5 py-2 flex items-center justify-between text-left transition-all cursor-pointer ${
              lift.autoSchedule
                ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-sm"
                : "bg-white/85 hover:bg-white text-slate-700 border border-slate-900/8"
            }`}
          >
            <div>
              <div className="font-bold text-[11px]">{t(language, "autoSchedule")}</div>
              <div className="text-[9px] font-medium opacity-85">
                {t(language, "autoScheduleHint")}
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase shrink-0 ${
                lift.autoSchedule
                  ? "bg-white/25 text-white"
                  : "bg-slate-900/10 text-slate-600"
              }`}
            >
              {lift.autoSchedule ? "ON" : "OFF"}
            </span>
          </button>

          {/* Segmented Served Floor Zone Filter */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {t(language, "zoneFilter")}
            </div>
            <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-white/60 border border-slate-900/8">
              {LIFT_ZONES.map((z) => {
                const active = (lift.zoneMode ?? "all") === z;
                const info = LIFT_ZONE_INFO[z];
                return (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setLiftZoneMode(lift.id, z)}
                    title={language === "zh" ? info.hintZh : info.hintEn}
                    className={`rounded-lg py-1 px-1 text-[10px] font-bold truncate transition-all cursor-pointer ${
                      active
                        ? "bg-gradient-to-b from-sky-500 to-indigo-600 text-white shadow-sm"
                        : "bg-transparent text-slate-600 hover:bg-white/80 hover:text-slate-900"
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
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-0.5">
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
                  className={`toon-btn rounded-2xl px-3 py-2 text-left transition-all cursor-pointer ${
                    isSelected
                      ? "bg-gradient-to-r from-indigo-600 to-sky-600 text-white shadow-sm shadow-indigo-500/20"
                      : "bg-white/75 hover:bg-white text-slate-800 border border-slate-900/8"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-xs">
                      {language === "zh" ? info.labelZh : info.labelEn}
                    </span>
                    {isSelected && (
                      <span className="px-2 py-0.5 rounded-full bg-white/20 text-white text-[9px] font-extrabold uppercase">
                        {t(language, "enabled")}
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-[10px] mt-0.5 leading-snug ${
                      isSelected ? "text-white/85" : "text-slate-500"
                    }`}
                  >
                    {language === "zh" ? info.hintZh : info.hintEn}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Shaft Span Extension Actions */}
        <div className="space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-0.5">
            {t(language, "upgrades")}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!canExtendUp}
              onClick={() => extendLiftShaft(lift.id, "up")}
              className={`toon-btn rounded-xl px-2 py-2 font-bold flex flex-col items-center transition-all ${
                canExtendUp
                  ? "bg-sky-500/12 hover:bg-sky-500/20 border border-sky-500/25 text-sky-950 cursor-pointer"
                  : "bg-slate-900/5 text-slate-400 cursor-not-allowed opacity-65"
              }`}
            >
              <span className="flex items-center gap-1 text-[11px]">
                <ArrowUp className="w-3.5 h-3.5" />
                {t(language, "extendUp")}
              </span>
              <span className="text-[10px] tabular-nums opacity-75 mt-0.5">
                {sandboxMode ? t(language, "free") : formatMoney(liftDef.extendCost)}
              </span>
            </button>

            <button
              type="button"
              disabled={!canExtendDown}
              onClick={() => extendLiftShaft(lift.id, "down")}
              className={`toon-btn rounded-xl px-2 py-2 font-bold flex flex-col items-center transition-all ${
                canExtendDown
                  ? "bg-sky-500/12 hover:bg-sky-500/20 border border-sky-500/25 text-sky-950 cursor-pointer"
                  : "bg-slate-900/5 text-slate-400 cursor-not-allowed opacity-65"
              }`}
            >
              <span className="flex items-center gap-1 text-[11px]">
                <ArrowDown className="w-3.5 h-3.5" />
                {t(language, "extendDown")}
              </span>
              <span className="text-[10px] tabular-nums opacity-75 mt-0.5">
                {sandboxMode ? t(language, "free") : formatMoney(liftDef.extendCost)}
              </span>
            </button>
          </div>

          {/* Side-by-Side Lift Bank Tip */}
          <div className="bg-amber-50/75 border border-amber-500/25 rounded-2xl px-3 py-2 flex items-start gap-2 text-[11px] font-semibold text-amber-950 leading-snug">
            <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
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
          className="toon-btn w-full rounded-xl py-2 bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-600 hover:to-rose-700 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm shadow-rose-500/20 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{t(language, "demolishBtn")}</span>
        </button>
      </div>
    </aside>
  );
}
