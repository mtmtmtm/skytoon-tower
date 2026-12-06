"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Bath,
  BedDouble,
  BedSingle,
  BellRing,
  Briefcase,
  Building2,
  Camera,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CopyPlus,
  Crown,
  DoorOpen,
  Dumbbell,
  Eye,
  Film,
  Flame,
  Footprints,
  Gamepad2,
  Grid3X3,
  Heart,
  HeartPulse,
  Home,
  Layers,
  Lock,
  MousePointer2,
  MoveHorizontal,
  Plane,
  Presentation,
  RotateCw,
  Route,
  Shield,
  ShoppingBag,
  Smile,
  Snowflake,
  Sparkles,
  TrainFront,
  Trash2,
  TreePine,
  TrendingUp,
  Trophy,
  Undo2,
  Utensils,
  UtensilsCrossed,
  Waves,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import {
  formatFloorLabel,
  getMaxUnlockedFloor,
  INITIAL_PLOT_BOUNDS,
  LAND_EXPANSION_COST,
  LIFT_DEFS,
  MIN_FLOOR,
  PLOT_LIMITS,
  ROOM_DEFS,
} from "@/game/constants";
import { formatCompactMoney, formatMoney, t } from "@/game/i18n";
import type { BuildTool, CameraPreset, CardinalDir, OverlayMode } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

type BuildCategory = "paths" | "transit" | "commercial" | "leisure" | "hotel" | "services";

interface ToolItem {
  tool: BuildTool;
  group: "tools" | BuildCategory;
  labelKey: Parameters<typeof t>[1];
  shortcut?: string;
  swatch: string;
  icon: ReactNode;
  cost?: number;
  minStars?: number;
}

const BUILD_CATEGORIES: Array<{
  id: BuildCategory;
  labelKey: Parameters<typeof t>[1];
  icon: ReactNode;
}> = [
  { id: "paths", labelKey: "catPaths", icon: <Route className="w-3.5 h-3.5" /> },
  { id: "transit", labelKey: "catTransit", icon: <ArrowUpDown className="w-3.5 h-3.5" /> },
  { id: "commercial", labelKey: "catCommercial", icon: <ShoppingBag className="w-3.5 h-3.5" /> },
  { id: "leisure", labelKey: "catLeisure", icon: <Gamepad2 className="w-3.5 h-3.5" /> },
  { id: "hotel", labelKey: "catHotel", icon: <BedDouble className="w-3.5 h-3.5" /> },
  { id: "services", labelKey: "catServices", icon: <Shield className="w-3.5 h-3.5" /> },
];

const TOOL_ITEMS: ToolItem[] = [
  {
    tool: "select",
    group: "tools",
    labelKey: "toolSelect",
    shortcut: "Esc",
    swatch: "#e2e8f0",
    icon: <MousePointer2 className="w-4 h-4 text-slate-800" />,
  },
  {
    tool: "demolish",
    group: "tools",
    labelKey: "toolDemolish",
    shortcut: "X",
    swatch: "#fda4af",
    icon: <Trash2 className="w-4 h-4 text-rose-900" />,
  },
  {
    tool: "corridor",
    group: "paths",
    labelKey: "toolCorridor",
    shortcut: "2",
    swatch: ROOM_DEFS.corridor.color,
    icon: <Route className="w-4 h-4 text-slate-900" />,
    cost: ROOM_DEFS.corridor.cost,
  },
  {
    tool: "door",
    group: "paths",
    labelKey: "toolDoor",
    swatch: ROOM_DEFS.door.color,
    icon: <DoorOpen className="w-4 h-4 text-amber-950" />,
    cost: ROOM_DEFS.door.cost,
  },
  {
    tool: "garden",
    group: "paths",
    labelKey: "toolGarden",
    swatch: ROOM_DEFS.garden.color,
    icon: <TreePine className="w-4 h-4 text-emerald-950" />,
    cost: ROOM_DEFS.garden.cost,
  },
  {
    tool: "road",
    group: "paths",
    labelKey: "toolRoad",
    swatch: ROOM_DEFS.road.color,
    icon: <MoveHorizontal className="w-4 h-4 text-amber-300" />,
    cost: ROOM_DEFS.road.cost,
  },
  {
    tool: "car_ramp",
    group: "paths",
    labelKey: "toolCarRamp",
    swatch: ROOM_DEFS.car_ramp.color,
    icon: <TrendingUp className="w-4 h-4 text-amber-200" />,
    cost: ROOM_DEFS.car_ramp.cost,
  },
  {
    tool: "carpark",
    group: "paths",
    labelKey: "toolCarpark",
    shortcut: "4",
    swatch: ROOM_DEFS.carpark.color,
    icon: <Car className="w-4 h-4 text-slate-900" />,
    cost: ROOM_DEFS.carpark.cost,
  },
  {
    tool: "mall",
    group: "commercial",
    labelKey: "toolMall",
    shortcut: "5",
    swatch: ROOM_DEFS.mall.color,
    icon: <ShoppingBag className="w-4 h-4 text-pink-950" />,
    cost: ROOM_DEFS.mall.cost,
  },
  {
    tool: "foodcourt",
    group: "commercial",
    labelKey: "toolFoodcourt",
    shortcut: "6",
    swatch: ROOM_DEFS.foodcourt.color,
    icon: <Utensils className="w-4 h-4 text-orange-950" />,
    cost: ROOM_DEFS.foodcourt.cost,
  },
  {
    tool: "commercial",
    group: "commercial",
    labelKey: "toolCommercial",
    shortcut: "7",
    swatch: ROOM_DEFS.commercial.color,
    icon: <Briefcase className="w-4 h-4 text-sky-950" />,
    cost: ROOM_DEFS.commercial.cost,
  },
  {
    tool: "residential",
    group: "commercial",
    labelKey: "toolResidential",
    shortcut: "8",
    swatch: ROOM_DEFS.residential.color,
    icon: <Home className="w-4 h-4 text-emerald-950" />,
    cost: ROOM_DEFS.residential.cost,
  },
  {
    tool: "toilet",
    group: "services",
    labelKey: "toolToilet",
    swatch: ROOM_DEFS.toilet.color,
    icon: <Bath className="w-4 h-4 text-cyan-950" />,
    cost: ROOM_DEFS.toilet.cost,
    minStars: ROOM_DEFS.toilet.minStars,
  },
  {
    tool: "utility",
    group: "services",
    labelKey: "toolUtility",
    shortcut: "U",
    swatch: ROOM_DEFS.utility.color,
    icon: <Zap className="w-4 h-4 text-emerald-950" />,
    cost: ROOM_DEFS.utility.cost,
    minStars: ROOM_DEFS.utility.minStars,
  },
  {
    tool: "housekeeping",
    group: "services",
    labelKey: "toolHousekeeping",
    swatch: ROOM_DEFS.housekeeping.color,
    icon: <Sparkles className="w-4 h-4 text-fuchsia-950" />,
    cost: ROOM_DEFS.housekeeping.cost,
    minStars: ROOM_DEFS.housekeeping.minStars,
  },
  {
    tool: "security",
    group: "services",
    labelKey: "toolSecurity",
    swatch: ROOM_DEFS.security.color,
    icon: <Shield className="w-4 h-4 text-blue-950" />,
    cost: ROOM_DEFS.security.cost,
    minStars: ROOM_DEFS.security.minStars,
  },
  {
    tool: "hotel_counter",
    group: "hotel",
    labelKey: "toolHotelCounter",
    swatch: ROOM_DEFS.hotel_counter.color,
    icon: <BellRing className="w-4 h-4 text-amber-950" />,
    cost: ROOM_DEFS.hotel_counter.cost,
    minStars: ROOM_DEFS.hotel_counter.minStars,
  },
  {
    tool: "hotel_single",
    group: "hotel",
    labelKey: "toolHotelSingle",
    swatch: ROOM_DEFS.hotel_single.color,
    icon: <BedSingle className="w-4 h-4 text-purple-950" />,
    cost: ROOM_DEFS.hotel_single.cost,
    minStars: ROOM_DEFS.hotel_single.minStars,
  },
  {
    tool: "hotel",
    group: "hotel",
    labelKey: "toolHotel",
    swatch: ROOM_DEFS.hotel.color,
    icon: <BedDouble className="w-4 h-4 text-purple-950" />,
    cost: ROOM_DEFS.hotel.cost,
    minStars: ROOM_DEFS.hotel.minStars,
  },
  {
    tool: "gym",
    group: "hotel",
    labelKey: "toolGym",
    swatch: ROOM_DEFS.gym.color,
    icon: <Dumbbell className="w-4 h-4 text-emerald-950" />,
    cost: ROOM_DEFS.gym.cost,
    minStars: ROOM_DEFS.gym.minStars,
  },
  {
    tool: "pool",
    group: "hotel",
    labelKey: "toolPool",
    swatch: ROOM_DEFS.pool.color,
    icon: <Waves className="w-4 h-4 text-sky-950" />,
    cost: ROOM_DEFS.pool.cost,
    minStars: ROOM_DEFS.pool.minStars,
  },
  {
    tool: "conference",
    group: "hotel",
    labelKey: "toolConference",
    swatch: ROOM_DEFS.conference.color,
    icon: <Presentation className="w-4 h-4 text-indigo-950" />,
    cost: ROOM_DEFS.conference.cost,
    minStars: ROOM_DEFS.conference.minStars,
  },
  {
    tool: "hotel_restaurant",
    group: "hotel",
    labelKey: "toolHotelRestaurant",
    swatch: ROOM_DEFS.hotel_restaurant.color,
    icon: <UtensilsCrossed className="w-4 h-4 text-amber-950" />,
    cost: ROOM_DEFS.hotel_restaurant.cost,
    minStars: ROOM_DEFS.hotel_restaurant.minStars,
  },
  {
    tool: "medical",
    group: "services",
    labelKey: "toolMedical",
    swatch: ROOM_DEFS.medical.color,
    icon: <HeartPulse className="w-4 h-4 text-rose-950" />,
    cost: ROOM_DEFS.medical.cost,
    minStars: ROOM_DEFS.medical.minStars,
  },
  {
    tool: "cinema",
    group: "leisure",
    labelKey: "toolCinema",
    swatch: ROOM_DEFS.cinema.color,
    icon: <Film className="w-4 h-4 text-rose-950" />,
    cost: ROOM_DEFS.cinema.cost,
    minStars: ROOM_DEFS.cinema.minStars,
  },
  {
    tool: "ski",
    group: "leisure",
    labelKey: "toolSki",
    swatch: ROOM_DEFS.ski.color,
    icon: <Snowflake className="w-4 h-4 text-sky-950" />,
    cost: ROOM_DEFS.ski.cost,
    minStars: ROOM_DEFS.ski.minStars,
  },
  {
    tool: "arcade",
    group: "leisure",
    labelKey: "toolArcade",
    swatch: ROOM_DEFS.arcade.color,
    icon: <Gamepad2 className="w-4 h-4 text-fuchsia-950" />,
    cost: ROOM_DEFS.arcade.cost,
    minStars: ROOM_DEFS.arcade.minStars,
  },
  {
    tool: "sport_center",
    group: "leisure",
    labelKey: "toolSportCenter",
    swatch: ROOM_DEFS.sport_center.color,
    icon: <Trophy className="w-4 h-4 text-orange-950" />,
    cost: ROOM_DEFS.sport_center.cost,
    minStars: ROOM_DEFS.sport_center.minStars,
  },
  {
    tool: "kid_center",
    group: "leisure",
    labelKey: "toolKidCenter",
    swatch: ROOM_DEFS.kid_center.color,
    icon: <Smile className="w-4 h-4 text-amber-950" />,
    cost: ROOM_DEFS.kid_center.cost,
    minStars: ROOM_DEFS.kid_center.minStars,
  },
  {
    tool: "helipad",
    group: "services",
    labelKey: "toolHelipad",
    swatch: ROOM_DEFS.helipad.color,
    icon: <Plane className="w-4 h-4 text-amber-950" />,
    cost: ROOM_DEFS.helipad.cost,
    minStars: ROOM_DEFS.helipad.minStars,
  },
  {
    tool: "metro",
    group: "services",
    labelKey: "toolMetro",
    swatch: ROOM_DEFS.metro.color,
    icon: <TrainFront className="w-4 h-4 text-blue-950" />,
    cost: ROOM_DEFS.metro.cost,
    minStars: ROOM_DEFS.metro.minStars,
  },
  {
    tool: "cathedral",
    group: "services",
    labelKey: "toolCathedral",
    swatch: ROOM_DEFS.cathedral.color,
    icon: <Crown className="w-4 h-4 text-amber-950" />,
    cost: ROOM_DEFS.cathedral.cost,
    minStars: ROOM_DEFS.cathedral.minStars,
  },
  {
    tool: "stairs",
    group: "transit",
    labelKey: "toolStairs",
    shortcut: "9",
    swatch: ROOM_DEFS.stairs.color,
    icon: <Footprints className="w-4 h-4 text-indigo-950" />,
    cost: ROOM_DEFS.stairs.cost,
  },
  {
    tool: "lift_standard",
    group: "transit",
    labelKey: "toolLiftStd",
    shortcut: "0",
    swatch: LIFT_DEFS.standard.color,
    icon: <ArrowUpDown className="w-4 h-4 text-amber-950" />,
    cost: LIFT_DEFS.standard.baseCost,
  },
  {
    tool: "lift_express",
    group: "transit",
    labelKey: "toolLiftExp",
    shortcut: "-",
    swatch: LIFT_DEFS.express.color,
    icon: <Zap className="w-4 h-4 text-sky-950" />,
    cost: LIFT_DEFS.express.baseCost,
  },
  {
    tool: "lift_service",
    group: "transit",
    labelKey: "toolLiftService",
    swatch: LIFT_DEFS.service.color,
    icon: <Wrench className="w-4 h-4 text-amber-950" />,
    cost: LIFT_DEFS.service.baseCost,
    minStars: LIFT_DEFS.service.minStars,
  },
];

const OVERLAY_OPTIONS: { mode: OverlayMode; labelKey: Parameters<typeof t>[1]; icon: ReactNode }[] =
  [
    { mode: "none", labelKey: "overlayNone", icon: <Eye className="w-3.5 h-3.5" /> },
    { mode: "traffic", labelKey: "overlayTraffic", icon: <Flame className="w-3.5 h-3.5" /> },
    { mode: "satisfaction", labelKey: "overlaySatisfaction", icon: <Heart className="w-3.5 h-3.5" /> },
    { mode: "zones", labelKey: "overlayZones", icon: <Grid3X3 className="w-3.5 h-3.5" /> },
  ];

const CAMERA_OPTIONS: { preset: CameraPreset; labelKey: Parameters<typeof t>[1] }[] = [
  { preset: "iso_right", labelKey: "camIsoRight" },
  { preset: "iso_left", labelKey: "camIsoLeft" },
  { preset: "front", labelKey: "camFront" },
  { preset: "birds_eye", labelKey: "camBirdsEye" },
  { preset: "top_2d", labelKey: "camTop2D" },
  { preset: "front_2d", labelKey: "camFront2D" },
];

export function BuildDock() {
  const activeTool = useGameStore((s) => s.activeTool);
  const overlayMode = useGameStore((s) => s.overlayMode);
  const cameraPreset = useGameStore((s) => s.cameraPreset);
  const hoveredCell = useGameStore((s) => s.hoveredCell);
  const funds = useGameStore((s) => s.funds);
  const stars = useGameStore((s) => s.stars);
  const sandboxMode = useGameStore((s) => s.sandboxMode);
  const language = useGameStore((s) => s.language);
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);
  const metrics = useGameStore((s) => s.metrics);
  const plotBounds = useGameStore((s) => s.plotBounds ?? INITIAL_PLOT_BOUNDS);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);
  const buildRotation = useGameStore((s) => s.buildRotation);
  const canUndo = useGameStore((s) => s.canUndo);
  const showDashboard = useGameStore((s) => s.showDashboard);

  const setTool = useGameStore((s) => s.setTool);
  const setOverlayMode = useGameStore((s) => s.setOverlayMode);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);
  const setActiveFloor = useGameStore((s) => s.setActiveFloor);
  const stepActiveFloor = useGameStore((s) => s.stepActiveFloor);
  const toggleCutaway = useGameStore((s) => s.toggleCutaway);
  const toggleBuildRotation = useGameStore((s) => s.toggleBuildRotation);
  const cloneFloorUp = useGameStore((s) => s.cloneFloorUp);
  const expandPlot = useGameStore((s) => s.expandPlot);
  const undo = useGameStore((s) => s.undo);
  const canPlaceAt = useGameStore((s) => s.canPlaceAt);

  const plotCols = plotBounds.maxCol - plotBounds.minCol + 1;
  const plotRows = plotBounds.maxRow - plotBounds.minRow + 1;
  const canAffordExpand = sandboxMode || funds >= LAND_EXPANSION_COST;
  const canExpandDir = (dir: CardinalDir): boolean => {
    if (dir === "n") return plotBounds.minRow > PLOT_LIMITS.minRow;
    if (dir === "s") return plotBounds.maxRow < PLOT_LIMITS.maxRow;
    if (dir === "w") return plotBounds.minCol > PLOT_LIMITS.minCol;
    return plotBounds.maxCol < PLOT_LIMITS.maxCol;
  };

  const [hoveredTool, setHoveredTool] = useState<ToolItem | null>(null);
  const [mobilePanel, setMobilePanel] = useState<"none" | "build" | "floor" | "view">("none");
  const [activeCategory, setActiveCategory] = useState<BuildCategory>("paths");
  const selected = useGameStore((s) => s.selected);
  const activeToolMeta = TOOL_ITEMS.find((i) => i.tool === activeTool) ?? null;

  // Auto-switch the visible build category tab whenever a tool is activated (e.g. via shortcut key)
  useEffect(() => {
    if (activeToolMeta && activeToolMeta.group !== "tools") {
      setActiveCategory(activeToolMeta.group);
    }
  }, [activeToolMeta]);

  const maxUnlockedFloor = getMaxUnlockedFloor(stars, sandboxMode);
  const builtFloorsSet = new Set<number>();
  for (const r of rooms) {
    builtFloorsSet.add(r.floor);
  }
  for (const l of lifts) {
    for (let f = l.minFloor; f <= l.maxFloor; f++) {
      builtFloorsSet.add(f);
    }
  }
  // Only show built floors in the left-hand floor selector (plus activeFloor if stepped onto a new floor to build)
  builtFloorsSet.add(activeFloor);
  const floorList: number[] = Array.from(builtFloorsSet)
    .filter((f) => f >= MIN_FLOOR && f <= maxUnlockedFloor)
    .sort((a, b) => b - a);

  // Hovered cell status evaluation (2D floorplate: floor, col, row)
  let hoverPill: ReactNode = null;
  if (hoveredCell && activeTool !== "select") {
    const floorText = formatFloorLabel(hoveredCell.floor);
    const coordText = `(${hoveredCell.col}, ${hoveredCell.row})`;

    if (activeTool === "demolish") {
      const hitRoom = rooms.find(
        (r) =>
          r.floor === hoveredCell.floor &&
          hoveredCell.col >= r.col &&
          hoveredCell.col < r.col + r.width &&
          hoveredCell.row >= r.row &&
          hoveredCell.row < r.row + r.depth
      );
      const hitLift = lifts.find(
        (l) =>
          l.col === hoveredCell.col &&
          l.row === hoveredCell.row &&
          hoveredCell.floor >= l.minFloor &&
          hoveredCell.floor <= l.maxFloor
      );
      const hasTarget = Boolean(hitRoom || hitLift);
      const targetName = hitRoom
        ? language === "zh"
          ? ROOM_DEFS[hitRoom.type].labelZh
          : ROOM_DEFS[hitRoom.type].labelEn
        : hitLift
          ? language === "zh"
            ? LIFT_DEFS[hitLift.type].labelZh
            : LIFT_DEFS[hitLift.type].labelEn
          : t(language, "emptyCell");

      hoverPill = (
        <div
          className={`pointer-events-none toon-panel rounded-2xl px-3 py-1.5 text-xs font-extrabold flex items-center gap-2 ${
            hasTarget ? "bg-rose-100 text-rose-900" : "bg-[#fffdf7] text-slate-600"
          }`}
        >
          <span className="px-1.5 py-0.5 rounded-lg bg-slate-800 text-white text-[11px] tabular-nums">
            {floorText} · {coordText}
          </span>
          <Trash2 className="w-3.5 h-3.5" />
          <span>
            {hasTarget ? `${t(language, "clickToDemolish")}: ${targetName}` : targetName}
          </span>
        </div>
      );
    } else {
      const check = canPlaceAt(activeTool, hoveredCell.floor, hoveredCell.col, hoveredCell.row);
      const reason = language === "zh" ? check.reasonZh : check.reasonEn;
      const costText = sandboxMode
        ? t(language, "free")
        : check.cost !== undefined
          ? formatMoney(check.cost)
          : "";

      hoverPill = (
        <div
          className={`pointer-events-none toon-panel rounded-2xl px-3 py-1.5 text-xs font-extrabold flex items-center gap-2 ${
            check.ok ? "bg-emerald-100 text-emerald-950" : "bg-rose-100 text-rose-950"
          }`}
        >
          <span className="px-1.5 py-0.5 rounded-lg bg-slate-800 text-white text-[11px] tabular-nums">
            {floorText} · {coordText}
          </span>
          {check.ok ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                {t(language, "readyToBuild")} {costText ? `· ${costText}` : ""}
              </span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
              <span>{reason ?? t(language, "blocked")}</span>
            </>
          )}
        </div>
      );
    }
  }

  const toolsGroup = TOOL_ITEMS.filter((i) => i.group === "tools");
  const activeCategoryItems = TOOL_ITEMS.filter((i) => i.group === activeCategory);
  const burningFloors = new Set(rooms.filter((r) => r.onFire).map((r) => r.floor));
  if (metrics.activeFireFloor !== null) burningFloors.add(metrics.activeFireFloor);

  const getTooltipMeta = (item: ToolItem) => {
    const reqStars = item.minStars ?? 1;
    const isLocked = !sandboxMode && stars < reqStars;
    const lockNote = isLocked
      ? `${t(language, "requiresStar")} ${reqStars}★ (${t(language, "orSandbox")})`
      : null;

    if (item.tool === "select") {
      return {
        title: t(language, "toolSelect"),
        desc: t(language, "toolSelectDesc"),
        meta: null as string | null,
        lockNote: null as string | null,
      };
    }
    if (item.tool === "demolish") {
      return {
        title: t(language, "toolDemolish"),
        desc: t(language, "toolDemolishDesc"),
        meta: null as string | null,
        lockNote: null as string | null,
      };
    }
    if (
      item.tool === "lift_standard" ||
      item.tool === "lift_express" ||
      item.tool === "lift_service"
    ) {
      const def =
        item.tool === "lift_standard"
          ? LIFT_DEFS.standard
          : item.tool === "lift_express"
            ? LIFT_DEFS.express
            : LIFT_DEFS.service;
      return {
        title: language === "zh" ? def.labelZh : def.labelEn,
        desc: language === "zh" ? def.descZh : def.descEn,
        meta: `1×1 · ${t(language, "singleCarWellShort")} · ${t(language, "upkeepLabel")} ${formatMoney(def.dailyUpkeep)}${t(language, "perDay")}`,
        lockNote,
      };
    }
    const def = ROOM_DEFS[item.tool];
    const footprint =
      def.heightFloors && def.heightFloors > 1
        ? `${def.width}×${def.depth}×${def.heightFloors}`
        : `${def.width}×${def.depth}`;
    const range =
      def.minFloor === def.maxFloor
        ? `${t(language, "floorOnly")} ${formatFloorLabel(def.minFloor)}`
        : `${t(language, "floorRange")} ${formatFloorLabel(def.minFloor)}–${formatFloorLabel(def.maxFloor)}`;
    const extraHint = !def.walkable ? ` · ${t(language, "corridorConnectHint")}` : "";
    return {
      title: language === "zh" ? def.labelZh : def.labelEn,
      desc: `${language === "zh" ? def.descZh : def.descEn}${extraHint}`,
      meta: `${t(language, "footprintLabel")} ${footprint} · ${range}`,
      lockNote,
    };
  };

  const renderGroup = (titleKey: Parameters<typeof t>[1], items: ToolItem[]) => (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 px-1">
        {t(language, titleKey)}
      </span>
      <div className="flex items-center gap-1.5">
        {items.map((item) => {
          const isActive = activeTool === item.tool;
          const reqStars = item.minStars ?? 1;
          const isStarLocked = !sandboxMode && stars < reqStars;
          const unaffordable = !sandboxMode && item.cost !== undefined && funds < item.cost;

          return (
            <button
              key={item.tool}
              type="button"
              onClick={() => {
                if (!isStarLocked) setTool(item.tool);
              }}
              aria-pressed={isActive}
              aria-disabled={isStarLocked}
              onFocus={() => setHoveredTool(item)}
              onBlur={() => setHoveredTool(null)}
              onMouseEnter={() => setHoveredTool(item)}
              onMouseLeave={() =>
                setHoveredTool((curr) => (curr?.tool === item.tool ? null : curr))
              }
              className={`toon-btn rounded-xl px-2 py-1.5 min-w-[58px] flex flex-col items-center gap-0.5 relative ${
                isStarLocked
                  ? "bg-slate-100/90 opacity-65 saturate-75 hover:opacity-85 cursor-not-allowed"
                  : isActive
                    ? "bg-amber-300 -translate-y-1 ring-2 ring-slate-900"
                    : "bg-white hover:bg-amber-50"
              }`}
            >
              {isStarLocked ? (
                <span className="absolute -top-2 -right-1.5 z-10 px-1.5 py-0.5 rounded-lg bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 border border-slate-900 text-slate-950 text-[9px] font-black leading-none flex items-center gap-0.5 shadow-[0_1px_0_#1e293b]">
                  <Lock className="w-2.5 h-2.5" />
                  <span>{reqStars}★</span>
                </span>
              ) : (
                item.shortcut && (
                  <span className="absolute -top-1.5 -right-1 px-1 py-0 rounded-md bg-slate-800 text-white text-[9px] font-bold leading-tight">
                    {item.shortcut}
                  </span>
                )
              )}
              <div
                className="w-7 h-7 rounded-lg border-2 border-slate-800 flex items-center justify-center"
                style={{ backgroundColor: item.swatch }}
              >
                {item.icon}
              </div>
              <span className="text-[11px] font-extrabold text-slate-900 leading-tight whitespace-nowrap">
                {t(language, item.labelKey)}
              </span>
              {item.cost !== undefined ? (
                <span
                  className={`text-[10px] font-bold tabular-nums leading-tight ${
                    isStarLocked
                      ? "text-amber-700"
                      : unaffordable
                        ? "text-rose-600"
                        : "text-slate-600"
                  }`}
                >
                  {sandboxMode ? t(language, "free") : formatCompactMoney(item.cost)}
                </span>
              ) : (
                <span className="text-[10px] font-bold text-transparent select-none leading-tight">
                  -
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  const hoveredTip = hoveredTool ? getTooltipMeta(hoveredTool) : null;

  return (
    <>
      {/* === DESKTOP ONLY (md+): Floating Vertical Elevator Floor Control Pod === */}
      <aside
        className={`hidden md:flex fixed top-1/2 -translate-y-1/2 z-20 pointer-events-auto transition-all duration-200 ${
          showDashboard ? "left-[22.25rem]" : "left-3"
        }`}
      >
        <div className="toon-panel bg-[#fffdf7] rounded-2xl p-2 w-[82px] flex flex-col items-center gap-1.5 max-h-[calc(100dvh-17.5rem)] overflow-y-auto mobile-scroll">
          {/* Slice Cutaway vs Full Tower Toggle */}
          <button
            type="button"
            onClick={toggleCutaway}
            aria-pressed={cutawayEnabled}
            title={t(language, "cutawayToggleHint")}
            className={`toon-btn w-full rounded-xl px-1.5 py-1.5 flex flex-col items-center gap-0.5 text-[10px] font-extrabold leading-tight ${
              cutawayEnabled
                ? "bg-sky-300 text-slate-950 hover:bg-sky-400"
                : "bg-indigo-500 text-white hover:bg-indigo-600"
            }`}
          >
            {cutawayEnabled ? (
              <Layers className="w-3.5 h-3.5" />
            ) : (
              <Building2 className="w-3.5 h-3.5" />
            )}
            <span className="text-center">
              {cutawayEnabled ? t(language, "cutawayOn") : t(language, "cutawayOff")}
            </span>
          </button>

          {/* Up (+1F / E) Button */}
          <button
            type="button"
            disabled={activeFloor >= maxUnlockedFloor}
            onClick={() => stepActiveFloor(1)}
            title={t(language, "floorUpHint")}
            className={`toon-btn w-full rounded-xl py-1 flex items-center justify-center gap-0.5 text-[10px] font-extrabold ${
              activeFloor >= maxUnlockedFloor
                ? "bg-slate-200 text-slate-400 cursor-not-allowed opacity-70"
                : "bg-amber-200 hover:bg-amber-300 text-slate-900"
            }`}
          >
            <ChevronUp className="w-4 h-4" />
            <span className="px-1 rounded bg-slate-800/85 text-white text-[9px] leading-tight">
              E
            </span>
          </button>

          {/* Bold Elevator Floor Readout */}
          <div className="w-full rounded-xl bg-slate-900 border-2 border-slate-800 py-1.5 px-1 text-center shadow-inner">
            <div className="text-[9px] font-bold uppercase tracking-wider text-sky-300/80 leading-none">
              {t(language, "floorControlTitle")}
            </div>
            <div className="text-lg font-black text-amber-300 tabular-nums leading-tight mt-0.5">
              {formatFloorLabel(activeFloor)}
            </div>
          </div>

          {/* Down (-1F / Q) Button */}
          <button
            type="button"
            disabled={activeFloor <= MIN_FLOOR}
            onClick={() => stepActiveFloor(-1)}
            title={t(language, "floorDownHint")}
            className={`toon-btn w-full rounded-xl py-1 flex items-center justify-center gap-0.5 text-[10px] font-extrabold ${
              activeFloor <= MIN_FLOOR
                ? "bg-slate-200 text-slate-400 cursor-not-allowed opacity-70"
                : "bg-amber-200 hover:bg-amber-300 text-slate-900"
            }`}
          >
            <ChevronDown className="w-4 h-4" />
            <span className="px-1 rounded bg-slate-800/85 text-white text-[9px] leading-tight">
              Q
            </span>
          </button>

          {/* Factorio-style Blueprint Clone Floor ↑ Button */}
          <button
            type="button"
            disabled={activeFloor >= maxUnlockedFloor}
            onClick={cloneFloorUp}
            title={t(language, "cloneFloorHint")}
            className={`toon-btn w-full rounded-xl px-1.5 py-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-extrabold ${
              activeFloor >= maxUnlockedFloor
                ? "bg-slate-200 text-slate-400 cursor-not-allowed opacity-70"
                : "bg-emerald-300 hover:bg-emerald-400 text-slate-950"
            }`}
          >
            <CopyPlus className="w-3.5 h-3.5" />
            <span className="leading-none text-[9px]">{t(language, "cloneFloorUp")}</span>
          </button>

          {/* Scrollable Quick Floor Strip with Live Queue Dots */}
          <div className="w-full max-h-36 overflow-y-auto flex flex-col gap-1 pr-0.5 pt-0.5 border-t border-slate-200">
            {floorList.map((f) => {
              const isCurrent = f === activeFloor;
              const isBurningFloor = burningFloors.has(f);
              const stats = metrics.floorStats[f];
              const waiting = stats?.waitingCount ?? 0;
              const maxQ = stats?.maxQueueLength ?? 0;
              const isHeavy = waiting >= 4 || maxQ >= 4;

              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setActiveFloor(f)}
                  aria-pressed={isCurrent}
                  title={
                    isBurningFloor
                      ? `${formatFloorLabel(f)} · ${t(language, "fireAlertTitle")}`
                      : waiting > 0
                        ? `${formatFloorLabel(f)} · ${waiting} ${t(language, "queueWaitingShort")}`
                        : formatFloorLabel(f)
                  }
                  className={`w-full rounded-lg px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums flex items-center justify-between border transition-colors ${
                    isBurningFloor
                      ? "bg-rose-500 border-slate-900 text-white animate-pulse shadow-[0_1px_0_#1e293b]"
                      : isCurrent
                        ? "bg-amber-300 border-slate-900 text-slate-950 shadow-[0_1px_0_#1e293b]"
                        : "bg-white border-slate-300 text-slate-700 hover:bg-sky-50 hover:border-slate-700"
                  }`}
                >
                  <span>{formatFloorLabel(f)}</span>
                  {isBurningFloor ? (
                    <Flame className="w-3 h-3 text-amber-200 fill-amber-200 shrink-0" />
                  ) : waiting > 0 ? (
                    <span
                      className={`inline-flex items-center gap-0.5 text-[9px] font-black px-1 rounded-full ${
                        isHeavy
                          ? "bg-rose-500 text-white animate-pulse"
                          : "bg-amber-400 text-slate-950"
                      }`}
                    >
                      {waiting}
                    </span>
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-200" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Expandable Complex Land Plot Mini-Control (+N / +S / +E / +W) */}
          <div className="w-full pt-1.5 border-t border-slate-200 flex flex-col items-center gap-1">
            <div className="w-full flex items-center justify-between px-0.5">
              <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                {t(language, "expandPlotTitle")}
              </span>
              <span className="text-[10px] font-black text-indigo-800 tabular-nums">
                {plotCols}×{plotRows}
              </span>
            </div>
            <div className="w-full grid grid-cols-2 gap-1">
              {(
                [
                  { dir: "n", label: "+N" },
                  { dir: "s", label: "+S" },
                  { dir: "w", label: "+W" },
                  { dir: "e", label: "+E" },
                ] as const
              ).map(({ dir, label }) => {
                const withinLimit = canExpandDir(dir);
                const disabled = !withinLimit || !canAffordExpand;
                return (
                  <button
                    key={dir}
                    type="button"
                    disabled={disabled}
                    onClick={() => expandPlot(dir)}
                    title={
                      !withinLimit
                        ? t(language, "expandMaxed")
                        : `${t(language, "expandPlotHint")} (${label}) · ${
                            sandboxMode
                              ? t(language, "free")
                              : formatMoney(LAND_EXPANSION_COST)
                          }`
                    }
                    className={`toon-btn rounded-lg py-0.5 text-[9px] font-black tabular-nums ${
                      disabled
                        ? "bg-slate-100 text-slate-400 cursor-not-allowed opacity-65"
                        : "bg-emerald-200 hover:bg-emerald-300 text-emerald-950"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="text-[9px] font-bold text-slate-500 tabular-nums leading-none">
              {sandboxMode ? t(language, "free") : formatCompactMoney(LAND_EXPANSION_COST)}
            </div>
          </div>
        </div>
      </aside>

      {/* === COMPACT IPHONE / MOBILE BOTTOM BAR & POPOVERS (< md) — Zero Overlap! === */}
      <div className="md:hidden fixed bottom-1.5 left-1.5 right-1.5 z-30 pointer-events-none flex flex-col items-center gap-1.5 safe-bottom safe-x">
        {/* Active Build Tool Compact Banner (only when placing a room/lift & build tray is closed) */}
        {mobilePanel === "none" && activeTool !== "select" && !selected && activeToolMeta && (
          <div className="pointer-events-auto toon-panel bg-amber-100 rounded-2xl px-2.5 py-1 flex items-center gap-2 text-[11px] font-extrabold text-slate-900">
            <span className="truncate max-w-[140px]">{t(language, activeToolMeta.labelKey)}</span>
            {activeTool !== "demolish" && (
              <button
                type="button"
                onClick={toggleBuildRotation}
                className="toon-btn rounded-lg px-1.5 py-0.5 bg-white text-[10px] font-black flex items-center gap-0.5"
              >
                <RotateCw className="w-3 h-3" />
                <span>{buildRotation * 90}°</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTool("select")}
              aria-label={t(language, "close")}
              className="toon-btn rounded-lg p-0.5 bg-rose-400 text-white"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Mobile Floor / Slice / Expand Plot Popover */}
        {mobilePanel === "floor" && (
          <div className="pointer-events-auto w-full toon-panel bg-[#fffdf7] rounded-2xl p-2.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleCutaway}
                  className={`toon-btn rounded-xl px-2.5 py-1 text-[11px] font-extrabold flex items-center gap-1 ${
                    cutawayEnabled ? "bg-sky-300 text-slate-950" : "bg-indigo-500 text-white"
                  }`}
                >
                  {cutawayEnabled ? <Layers className="w-3.5 h-3.5" /> : <Building2 className="w-3.5 h-3.5" />}
                  <span>{cutawayEnabled ? t(language, "cutawayOn") : t(language, "cutawayOff")}</span>
                </button>
                <button
                  type="button"
                  disabled={activeFloor >= maxUnlockedFloor}
                  onClick={() => cloneFloorUp()}
                  className={`toon-btn rounded-xl px-2 py-1 text-[11px] font-extrabold flex items-center gap-1 ${
                    activeFloor >= maxUnlockedFloor
                      ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                      : "bg-emerald-300 text-slate-950"
                  }`}
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>{t(language, "cloneFloorUp")}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setMobilePanel("none")}
                className="toon-btn rounded-lg p-1 bg-white text-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Horizontal Swipeable Floor Selector */}
            <div className="flex items-center gap-1 overflow-x-auto mobile-scroll py-0.5">
              {floorList.map((f) => {
                const isActive = f === activeFloor;
                const hasFire = burningFloors.has(f);
                return (
                  <button
                    key={`mfloor-${f}`}
                    type="button"
                    onClick={() => {
                      setActiveFloor(f);
                    }}
                    className={`toon-btn shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-black tabular-nums ${
                      hasFire
                        ? "bg-rose-600 text-white"
                        : isActive
                          ? "bg-amber-300 text-slate-950 ring-2 ring-slate-900"
                          : "bg-white text-slate-800"
                    }`}
                  >
                    {formatFloorLabel(f)}
                  </button>
                );
              })}
            </div>

            {/* Expand Land Complex Row */}
            <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-200">
              <span className="text-[10px] font-black text-slate-600 tabular-nums whitespace-nowrap">
                {t(language, "expandPlotTitle")} {plotCols}×{plotRows} ({sandboxMode ? t(language, "free") : formatCompactMoney(LAND_EXPANSION_COST)})
              </span>
              <div className="flex items-center gap-1">
                {(["n", "s", "w", "e"] as const).map((dir) => {
                  const ok = canExpandDir(dir) && canAffordExpand;
                  return (
                    <button
                      key={`mexp-${dir}`}
                      type="button"
                      disabled={!ok}
                      onClick={() => expandPlot(dir)}
                      className={`toon-btn rounded-lg px-2 py-0.5 text-[10px] font-black ${
                        ok ? "bg-emerald-200 text-emerald-950" : "bg-slate-200 text-slate-400 opacity-60"
                      }`}
                    >
                      +{dir.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Mobile Camera & Overlay View Popover */}
        {mobilePanel === "view" && (
          <div className="pointer-events-auto w-full toon-panel bg-[#fffdf7] rounded-2xl p-2.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                {t(language, "overlayLabel")} &amp; Camera
              </span>
              <button
                type="button"
                onClick={() => setMobilePanel("none")}
                className="toon-btn rounded-lg p-1 bg-white text-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {OVERLAY_OPTIONS.map((opt) => (
                <button
                  key={`mov-${opt.mode}`}
                  type="button"
                  onClick={() => setOverlayMode(opt.mode)}
                  className={`toon-btn rounded-xl py-1.5 px-1 text-[10px] font-extrabold flex flex-col items-center gap-0.5 ${
                    overlayMode === opt.mode ? "bg-indigo-500 text-white" : "bg-white text-slate-700"
                  }`}
                >
                  {opt.icon}
                  <span className="truncate max-w-full">{t(language, opt.labelKey)}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {CAMERA_OPTIONS.map((cam) => (
                <button
                  key={`mcam-${cam.preset}`}
                  type="button"
                  onClick={() => {
                    setCameraPreset(cam.preset);
                    setMobilePanel("none");
                  }}
                  className={`toon-btn rounded-xl py-1 px-1.5 text-[10px] font-extrabold ${
                    cameraPreset === cam.preset ? "bg-sky-400 text-slate-950" : "bg-white text-slate-700"
                  }`}
                >
                  {t(language, cam.labelKey)}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mobile Collapsible Categorized Build Tray */}
        {mobilePanel === "build" && (
          <div className="pointer-events-auto w-full toon-panel bg-[#fffdf7] rounded-2xl p-2 space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1 overflow-x-auto mobile-scroll">
                {BUILD_CATEGORIES.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveCategory(tab.id)}
                    className={`rounded-xl px-2 py-1 text-[10px] font-black border whitespace-nowrap flex items-center gap-1 ${
                      activeCategory === tab.id
                        ? "bg-amber-300 border-slate-900 text-slate-950"
                        : "bg-white border-slate-300 text-slate-600"
                    }`}
                  >
                    {tab.icon}
                    <span>{t(language, tab.labelKey)}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setMobilePanel("none")}
                className="toon-btn rounded-lg p-1 bg-white text-slate-800 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto mobile-scroll pb-0.5">
              {activeCategoryItems.map((item) => {
                const isActive = activeTool === item.tool;
                const reqStars = item.minStars ?? 1;
                const isStarLocked = !sandboxMode && stars < reqStars;
                return (
                  <button
                    key={`mtool-${item.tool}`}
                    type="button"
                    onClick={() => {
                      if (!isStarLocked) {
                        setTool(item.tool);
                        setMobilePanel("none");
                      }
                    }}
                    className={`toon-btn shrink-0 rounded-xl px-2 py-1 min-w-[54px] flex flex-col items-center gap-0.5 relative ${
                      isStarLocked
                        ? "bg-slate-100 opacity-60"
                        : isActive
                          ? "bg-amber-300 ring-2 ring-slate-900"
                          : "bg-white"
                    }`}
                  >
                    {isStarLocked && (
                      <span className="absolute -top-1.5 -right-1 px-1 rounded bg-amber-300 border border-slate-900 text-[8px] font-black">
                        {reqStars}★
                      </span>
                    )}
                    <div
                      className="w-6 h-6 rounded-lg border-2 border-slate-800 flex items-center justify-center"
                      style={{ backgroundColor: item.swatch }}
                    >
                      {item.icon}
                    </div>
                    <span className="text-[10px] font-extrabold text-slate-900 whitespace-nowrap">
                      {t(language, item.labelKey)}
                    </span>
                    {item.cost !== undefined && (
                      <span className="text-[9px] font-bold text-slate-600 tabular-nums">
                        {sandboxMode ? t(language, "free") : formatCompactMoney(item.cost)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Always-Visible Slim 46px Mobile Action Dock */}
        <div className="pointer-events-auto w-full toon-panel bg-[#fffdf7] rounded-2xl px-2 py-1 flex items-center justify-between gap-1">
          {/* Compact Floor Stepper + Floor/Plot Drawer Trigger */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={activeFloor <= MIN_FLOOR}
              onClick={() => stepActiveFloor(-1)}
              className="toon-btn rounded-lg p-1 bg-amber-100 text-slate-900 disabled:opacity-40"
              aria-label="Floor down"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel((p) => (p === "floor" ? "none" : "floor"))}
              className={`toon-btn rounded-xl px-2 py-1 text-[11px] font-black tabular-nums ${
                mobilePanel === "floor" ? "bg-sky-400 text-slate-950" : "bg-slate-900 text-white"
              }`}
            >
              {formatFloorLabel(activeFloor)}
            </button>
            <button
              type="button"
              disabled={activeFloor >= maxUnlockedFloor}
              onClick={() => stepActiveFloor(1)}
              className="toon-btn rounded-lg p-1 bg-amber-100 text-slate-900 disabled:opacity-40"
              aria-label="Floor up"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Core Mobile Tools: Select | Build Drawer | Demolish | Undo */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setTool("select");
                setMobilePanel("none");
              }}
              aria-label={t(language, "toolSelect")}
              className={`toon-btn rounded-xl p-1.5 ${
                activeTool === "select" ? "bg-amber-300 text-slate-950" : "bg-white text-slate-800"
              }`}
            >
              <MousePointer2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel((p) => (p === "build" ? "none" : "build"))}
              className={`toon-btn rounded-xl px-2.5 py-1.5 text-[11px] font-black flex items-center gap-1 ${
                mobilePanel === "build" || (activeTool !== "select" && activeTool !== "demolish")
                  ? "bg-amber-300 text-slate-950"
                  : "bg-emerald-200 text-emerald-950"
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>{language === "zh" ? "建造" : "Build"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTool(activeTool === "demolish" ? "select" : "demolish");
                setMobilePanel("none");
              }}
              aria-label={t(language, "toolDemolish")}
              className={`toon-btn rounded-xl p-1.5 ${
                activeTool === "demolish" ? "bg-rose-400 text-white" : "bg-rose-100 text-rose-900"
              }`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canUndo}
              onClick={() => undo()}
              aria-label={t(language, "undoBtn")}
              className="toon-btn rounded-xl p-1.5 bg-white text-slate-800 disabled:opacity-40"
            >
              <Undo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Camera & Overlay View Popover Trigger */}
          <button
            type="button"
            onClick={() => setMobilePanel((p) => (p === "view" ? "none" : "view"))}
            aria-label="Camera and overlays"
            className={`toon-btn rounded-xl px-2 py-1.5 text-[11px] font-black flex items-center gap-1 ${
              mobilePanel === "view" || overlayMode !== "none"
                ? "bg-indigo-500 text-white"
                : "bg-sky-100 text-sky-950"
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* === DESKTOP ONLY (md+): Full Bottom Dock Container === */}
      <div className="hidden md:flex fixed bottom-2.5 left-2.5 right-2.5 z-30 pointer-events-none flex-col items-center gap-2 safe-bottom safe-x">
        {/* Row above dock: Tool Tooltip / Hovered Cell Pill (center) + Overlay & Camera Controls (right) */}
        <div className="w-full flex flex-wrap items-end justify-between gap-1.5 sm:gap-2 px-0.5">
          {/* Left spacer on wide screens to keep hover pill nicely centered */}
          <div className="hidden lg:block lg:flex-1" />

          {/* Center Info Pill: Dock Hover Card takes priority over Canvas Hover Cell (hidden on tiny phones unless cell hovered) */}
          <div className="hidden sm:flex justify-center flex-1 min-w-[200px]">
            {hoveredTip ? (
              <div className="pointer-events-none toon-panel bg-[#fffdf7] rounded-2xl px-3.5 py-2 max-w-md text-left">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-xs text-slate-900">{hoveredTip.title}</span>
                  <div className="flex items-center gap-1">
                    {hoveredTip.lockNote && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-amber-300 border border-slate-900 text-slate-950 whitespace-nowrap">
                        <Lock className="w-2.5 h-2.5" />
                        {hoveredTip.lockNote}
                      </span>
                    )}
                    {hoveredTip.meta && (
                      <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-lg bg-indigo-100 text-indigo-800 whitespace-nowrap">
                        {hoveredTip.meta}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-snug mt-0.5">{hoveredTip.desc}</p>
              </div>
            ) : (
              hoverPill
            )}
          </div>

          {/* Right Floating Cluster: Overlay Mode + Camera Presets (horizontally swipeable on iPhone/mobile!) */}
          <div className="pointer-events-auto flex items-center justify-end gap-1.5 lg:flex-1 max-w-full overflow-x-auto mobile-scroll">
            {/* Overlay Mode Switcher */}
            <div className="toon-panel bg-[#fffdf7] rounded-2xl p-1 flex items-center gap-1">
              <span className="text-[10px] font-extrabold uppercase text-slate-500 pl-1.5 pr-0.5 hidden sm:inline">
                {t(language, "overlayLabel")}
              </span>
              {OVERLAY_OPTIONS.map((opt) => {
                const active = overlayMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => setOverlayMode(opt.mode)}
                    aria-label={t(language, opt.labelKey)}
                    aria-pressed={active}
                    className={`toon-btn rounded-xl px-2 py-1 text-[11px] font-extrabold flex items-center gap-1 ${
                      active
                        ? "bg-indigo-500 text-white"
                        : "bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {opt.icon}
                    <span className="hidden md:inline">{t(language, opt.labelKey)}</span>
                  </button>
                );
              })}
            </div>

            {/* Camera Angle Presets */}
            <div className="toon-panel bg-[#fffdf7] rounded-2xl p-1 flex items-center gap-1">
              <Camera className="w-3.5 h-3.5 text-slate-600 ml-1 hidden sm:block" />
              {CAMERA_OPTIONS.map((cam) => {
                const active = cameraPreset === cam.preset;
                return (
                  <button
                    key={cam.preset}
                    type="button"
                    onClick={() => setCameraPreset(cam.preset)}
                    className={`toon-btn rounded-xl px-2 py-1 text-[11px] font-extrabold whitespace-nowrap ${
                      active
                        ? "bg-sky-400 text-slate-950"
                        : "bg-white text-slate-700 hover:bg-sky-50"
                    }`}
                  >
                    {t(language, cam.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Main Cartoon Grouped Build Dock — compact categorized tabs (never overflows screen!) */}
        <div className="pointer-events-auto toon-panel bg-[#fffdf7] rounded-2xl px-2.5 py-1.5 max-w-full flex flex-col gap-1.5">
          {/* Category Folder Tabs */}
          <div className="flex items-center justify-center gap-1 flex-wrap">
            {BUILD_CATEGORIES.map((cat) => {
              const isCatActive = activeCategory === cat.id;
              const hasActiveToolInCat = activeToolMeta?.group === cat.id;
              const count = TOOL_ITEMS.filter((i) => i.group === cat.id).length;
              return (
                <button
                  key={`dcat-${cat.id}`}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  aria-pressed={isCatActive}
                  className={`toon-btn rounded-xl px-2.5 py-1 text-[11px] font-black flex items-center gap-1.5 whitespace-nowrap ${
                    isCatActive
                      ? "bg-amber-300 text-slate-950 ring-2 ring-slate-900"
                      : hasActiveToolInCat
                        ? "bg-sky-200 text-slate-950"
                        : "bg-white text-slate-700 hover:bg-amber-50"
                  }`}
                >
                  {cat.icon}
                  <span>{t(language, cat.labelKey)}</span>
                  <span className="text-[9px] font-extrabold px-1 rounded-md bg-slate-900/10 text-slate-700 tabular-nums">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Group Tiles + Pinned Core Actions (Select / Demolish / Rotate / Undo) */}
          <div className="max-w-full overflow-x-auto mobile-scroll">
            <div className="flex items-end gap-2.5 w-max mx-auto">
              {renderGroup("catTools", toolsGroup)}
              {/* Quick Factorio Authoring Controls: Rotate (R) & Undo (Ctrl+Z) */}
              <div className="flex flex-col gap-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 px-1 tabular-nums">
                  {buildRotation * 90}°
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleBuildRotation}
                    title={`${t(language, "rotateBtn")} (R)`}
                    className={`toon-btn rounded-xl px-2 py-1.5 flex flex-col items-center justify-center min-w-[48px] text-[10px] font-extrabold ${
                      buildRotation !== 0
                        ? "bg-indigo-400 text-white"
                        : "bg-white text-slate-800 hover:bg-indigo-50"
                    }`}
                  >
                    <RotateCw className="w-4 h-4" />
                    <span className="mt-0.5 leading-none">{t(language, "rotateBtn")}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canUndo}
                    onClick={() => undo()}
                    title={`${t(language, "undoBtn")} (Ctrl+Z)`}
                    className={`toon-btn rounded-xl px-2 py-1.5 flex flex-col items-center justify-center min-w-[48px] text-[10px] font-extrabold ${
                      canUndo
                        ? "bg-white text-slate-800 hover:bg-amber-50"
                        : "bg-slate-100 text-slate-400 cursor-not-allowed opacity-70"
                    }`}
                  >
                    <Undo2 className="w-4 h-4" />
                    <span className="mt-0.5 leading-none">{t(language, "undoBtn")}</span>
                  </button>
                </div>
              </div>
              <div className="w-0.5 self-stretch bg-slate-200 rounded-full my-1" />
              {renderGroup(
                BUILD_CATEGORIES.find((c) => c.id === activeCategory)?.labelKey ?? "catPaths",
                activeCategoryItems,
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
