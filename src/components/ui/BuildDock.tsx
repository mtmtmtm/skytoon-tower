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
  ClipboardPaste,
  Copy,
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
  Landmark,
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
  ROOM_TRADEOFFS,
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
    swatch: "#fecdd3",
    icon: <Trash2 className="w-4 h-4 text-rose-800" />,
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
    tool: "museum",
    group: "leisure",
    labelKey: "toolMuseum",
    swatch: ROOM_DEFS.museum.color,
    icon: <Landmark className="w-4 h-4 text-amber-950" />,
    cost: ROOM_DEFS.museum.cost,
    minStars: ROOM_DEFS.museum.minStars,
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
    tool: "stage",
    group: "leisure",
    labelKey: "toolStage",
    swatch: ROOM_DEFS.stage.color,
    icon: <Sparkles className="w-4 h-4 text-purple-950" />,
    cost: ROOM_DEFS.stage.cost,
    minStars: ROOM_DEFS.stage.minStars,
  },
  {
    tool: "atrium",
    group: "transit",
    labelKey: "toolAtrium",
    swatch: ROOM_DEFS.atrium.color,
    icon: <Grid3X3 className="w-4 h-4 text-sky-900" />,
    cost: ROOM_DEFS.atrium.cost,
    minStars: ROOM_DEFS.atrium.minStars,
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
    tool: "escalator",
    group: "transit",
    labelKey: "toolEscalator",
    swatch: ROOM_DEFS.escalator.color,
    icon: <ArrowUpDown className="w-4 h-4 text-sky-950" />,
    cost: ROOM_DEFS.escalator.cost,
    minStars: ROOM_DEFS.escalator.minStars,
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
  const copiedFloor = useGameStore((s) => s.copiedFloor);
  const showDashboard = useGameStore((s) => s.showDashboard);

  const setTool = useGameStore((s) => s.setTool);
  const setOverlayMode = useGameStore((s) => s.setOverlayMode);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);
  const setActiveFloor = useGameStore((s) => s.setActiveFloor);
  const stepActiveFloor = useGameStore((s) => s.stepActiveFloor);
  const toggleCutaway = useGameStore((s) => s.toggleCutaway);
  const toggleBuildRotation = useGameStore((s) => s.toggleBuildRotation);
  const cloneFloorUp = useGameStore((s) => s.cloneFloorUp);
  const copyFloor = useGameStore((s) => s.copyFloor);
  const pasteFloor = useGameStore((s) => s.pasteFloor);
  const clearCopiedFloor = useGameStore((s) => s.clearCopiedFloor);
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
  const [buildOpen, setBuildOpen] = useState(true);
  const [mobilePanel, setMobilePanel] = useState<"none" | "build" | "floor" | "view">("none");
  const [activeCategory, setActiveCategory] = useState<BuildCategory>("paths");
  const selected = useGameStore((s) => s.selected);
  const activeToolMeta = TOOL_ITEMS.find((i) => i.tool === activeTool) ?? null;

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
          hoveredCell.row < r.row + r.depth,
      );
      const hitLift = lifts.find(
        (l) =>
          l.col === hoveredCell.col &&
          l.row === hoveredCell.row &&
          hoveredCell.floor >= l.minFloor &&
          hoveredCell.floor <= l.maxFloor,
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
          className={`pointer-events-none toon-panel backdrop-blur-xl rounded-full px-3.5 py-1.5 text-xs font-bold flex items-center gap-2 border shadow-lg ${
            hasTarget
              ? "bg-rose-50/92 border-rose-500/30 text-rose-900"
              : "bg-white/85 border-slate-900/10 text-slate-600"
          }`}
        >
          <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold tabular-nums">
            {floorText} · {coordText}
          </span>
          <Trash2 className="w-3.5 h-3.5 shrink-0" />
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
          className={`pointer-events-none toon-panel backdrop-blur-xl rounded-full px-3.5 py-1.5 text-xs font-bold flex items-center gap-2 border shadow-lg ${
            check.ok
              ? "bg-emerald-50/92 border-emerald-500/30 text-emerald-950"
              : "bg-rose-50/92 border-rose-500/30 text-rose-950"
          }`}
        >
          <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold tabular-nums">
            {floorText} · {coordText}
          </span>
          {check.ok ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {t(language, "readyToBuild")} {costText ? `· ${costText}` : ""}
              </span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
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
    const tradeoff = ROOM_TRADEOFFS[item.tool];
    const tradeoffText = tradeoff
      ? ` · ${language === "zh" ? tradeoff.zh : tradeoff.en}`
      : def.tradeoffEn
        ? ` · ${language === "zh" ? def.tradeoffZh : def.tradeoffEn}`
        : "";
    return {
      title: language === "zh" ? def.labelZh : def.labelEn,
      desc: `${language === "zh" ? def.descZh : def.descEn}${extraHint}${tradeoffText}`,
      meta: `${t(language, "footprintLabel")} ${footprint} · ${range}`,
      lockNote,
    };
  };

  const renderGroup = (titleKey: Parameters<typeof t>[1], items: ToolItem[]) => (
    <div className="flex flex-col gap-1">
      <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400 px-1">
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
              className={`toon-btn rounded-2xl px-2 py-1.5 min-w-[60px] flex flex-col items-center gap-0.5 relative transition-all duration-150 ${
                isStarLocked
                  ? "bg-slate-100/75 border border-slate-900/8 opacity-65 saturate-75 hover:opacity-85 cursor-not-allowed"
                  : isActive
                    ? "bg-gradient-to-b from-indigo-600 to-sky-600 text-white -translate-y-0.5 ring-2 ring-indigo-500/35 shadow-md shadow-indigo-600/25 cursor-pointer"
                    : "bg-white/80 hover:bg-white border border-slate-900/8 hover:border-indigo-500/30 hover:-translate-y-0.5 cursor-pointer"
              }`}
            >
              {isStarLocked ? (
                <span className="absolute -top-1.5 -right-1 z-10 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-300 to-amber-400 border border-amber-600/30 text-slate-950 text-[8.5px] font-black leading-none flex items-center gap-0.5 shadow-xs">
                  <Lock className="w-2.5 h-2.5" />
                  <span>{reqStars}★</span>
                </span>
              ) : (
                item.shortcut && (
                  <span
                    className={`absolute -top-1.5 -right-1 px-1.5 py-0.5 rounded-full text-[8.5px] font-bold leading-none ${
                      isActive
                        ? "bg-white text-indigo-700 shadow-xs"
                        : "bg-slate-900/85 text-white"
                    }`}
                  >
                    {item.shortcut}
                  </span>
                )
              )}
              <div
                className={`w-7 h-7 rounded-xl border flex items-center justify-center shadow-inner ${
                  isActive ? "border-white/40 ring-1 ring-white/30" : "border-slate-900/12"
                }`}
                style={{ backgroundColor: item.swatch }}
              >
                {item.icon}
              </div>
              <span
                className={`text-[10.5px] font-bold leading-tight whitespace-nowrap ${
                  isActive ? "text-white" : "text-slate-800"
                }`}
              >
                {t(language, item.labelKey)}
              </span>
              {item.cost !== undefined ? (
                <span
                  className={`text-[9.5px] font-semibold tabular-nums leading-tight ${
                    isActive
                      ? "text-white/90"
                      : isStarLocked
                        ? "text-amber-700"
                        : unaffordable
                          ? "text-rose-600"
                          : "text-slate-500"
                  }`}
                >
                  {sandboxMode ? t(language, "free") : formatCompactMoney(item.cost)}
                </span>
              ) : (
                <span className="text-[9.5px] font-semibold text-transparent select-none leading-tight">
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
      {/* === DESKTOP ONLY (md+): Sleek Dark-Glass Architectural Elevator Floor Rail === */}
      <aside
        className={`hidden md:flex fixed top-1/2 -translate-y-1/2 z-20 pointer-events-auto transition-all duration-200 ${
          showDashboard ? "left-[22.25rem]" : "left-3"
        }`}
      >
        <div className="bg-slate-900/84 backdrop-blur-xl border border-white/14 rounded-3xl p-2 w-[84px] flex flex-col items-center gap-1.5 max-h-[calc(100dvh-17.5rem)] overflow-y-auto mobile-scroll shadow-[0_20px_44px_-12px_rgba(15,23,42,0.5)] text-white">
          {/* Slice Cutaway vs Full Tower Toggle */}
          <button
            type="button"
            onClick={toggleCutaway}
            aria-pressed={cutawayEnabled}
            title={t(language, "cutawayToggleHint")}
            className={`w-full rounded-2xl px-1.5 py-2 flex flex-col items-center gap-1 text-[10px] font-bold leading-tight transition-all cursor-pointer border ${
              cutawayEnabled
                ? "bg-gradient-to-b from-sky-400 to-sky-500 border-sky-300/50 text-slate-950 shadow-sm shadow-sky-500/25"
                : "bg-gradient-to-b from-indigo-500 to-indigo-600 border-indigo-400/40 text-white shadow-sm shadow-indigo-500/25"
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
            className={`w-full rounded-xl py-1 flex items-center justify-center gap-1 text-[10px] font-bold border transition-colors ${
              activeFloor >= maxUnlockedFloor
                ? "bg-white/5 border-white/5 text-slate-500 cursor-not-allowed"
                : "bg-white/10 hover:bg-white/20 border-white/12 text-white cursor-pointer"
            }`}
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span className="px-1 rounded bg-white/15 text-slate-200 text-[9px] leading-tight">
              E
            </span>
          </button>

          {/* Glowing Active Floor Indicator */}
          <div className="w-full rounded-2xl bg-gradient-to-b from-amber-400/20 via-amber-500/12 to-slate-950/60 border border-amber-400/40 py-2 px-1 text-center shadow-[0_0_20px_-4px_rgba(251,191,36,0.4)]">
            <div className="text-[8.5px] font-bold uppercase tracking-widest text-amber-200/80 leading-none">
              {t(language, "floorControlTitle")}
            </div>
            <div className="text-lg font-black text-amber-300 tabular-nums leading-tight mt-0.5 drop-shadow-[0_0_8px_rgba(251,191,36,0.5)]">
              {formatFloorLabel(activeFloor)}
            </div>
          </div>

          {/* Down (-1F / Q) Button */}
          <button
            type="button"
            disabled={activeFloor <= MIN_FLOOR}
            onClick={() => stepActiveFloor(-1)}
            title={t(language, "floorDownHint")}
            className={`w-full rounded-xl py-1 flex items-center justify-center gap-1 text-[10px] font-bold border transition-colors ${
              activeFloor <= MIN_FLOOR
                ? "bg-white/5 border-white/5 text-slate-500 cursor-not-allowed"
                : "bg-white/10 hover:bg-white/20 border-white/12 text-white cursor-pointer"
            }`}
          >
            <ChevronDown className="w-3.5 h-3.5" />
            <span className="px-1 rounded bg-white/15 text-slate-200 text-[9px] leading-tight">
              Q
            </span>
          </button>

          {/* Copy Floor / Paste Floor Blueprint Controls */}
          <div className="w-full flex flex-col gap-1">
            <div className="w-full grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => copyFloor(activeFloor)}
                title={t(language, "copyFloorHint")}
                className={`rounded-xl px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 text-[9px] font-bold border transition-all cursor-pointer ${
                  copiedFloor?.sourceFloor === activeFloor
                    ? "bg-sky-500/30 border-sky-300/60 text-sky-100 shadow-sm shadow-sky-500/20"
                    : "bg-sky-500/18 hover:bg-sky-500/32 border-sky-400/30 text-sky-200"
                }`}
              >
                <Copy className="w-3 h-3" />
                <span className="leading-none">{t(language, "copyFloor")}</span>
              </button>
              <button
                type="button"
                disabled={!copiedFloor}
                onClick={() => pasteFloor(activeFloor)}
                title={
                  copiedFloor
                    ? `${t(language, "pasteFloorHint")} (${formatFloorLabel(copiedFloor.sourceFloor)} → ${formatFloorLabel(activeFloor)})`
                    : t(language, "pasteFloorHint")
                }
                className={`rounded-xl px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 text-[9px] font-bold border transition-all ${
                  !copiedFloor
                    ? "bg-white/5 border-white/5 text-slate-500 cursor-not-allowed"
                    : "bg-emerald-500/28 hover:bg-emerald-500/42 border-emerald-300/50 text-emerald-100 cursor-pointer shadow-sm shadow-emerald-500/20"
                }`}
              >
                <ClipboardPaste className="w-3 h-3" />
                <span className="leading-none">{t(language, "pasteFloor")}</span>
              </button>
            </div>
            {copiedFloor && (
              <div className="w-full flex items-center justify-between gap-1 rounded-lg bg-sky-500/20 border border-sky-400/35 px-1.5 py-0.5 text-[9px] font-bold text-sky-100">
                <span className="truncate tabular-nums">
                  {formatFloorLabel(copiedFloor.sourceFloor)} ({copiedFloor.items.length})
                </span>
                <button
                  type="button"
                  onClick={clearCopiedFloor}
                  title={t(language, "clearCopiedFloorHint")}
                  className="text-sky-200/80 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
          </div>

          {/* Clone Floor ↑ Button */}
          <button
            type="button"
            disabled={activeFloor >= maxUnlockedFloor}
            onClick={cloneFloorUp}
            title={t(language, "cloneFloorHint")}
            className={`w-full rounded-xl px-1.5 py-1 flex items-center justify-center gap-1 text-[9.5px] font-bold border transition-all ${
              activeFloor >= maxUnlockedFloor
                ? "bg-white/5 border-white/5 text-slate-500 cursor-not-allowed"
                : "bg-emerald-500/18 hover:bg-emerald-500/30 border-emerald-400/30 text-emerald-200 cursor-pointer"
            }`}
          >
            <CopyPlus className="w-3 h-3" />
            <span className="leading-none">{t(language, "cloneFloorUp")}</span>
          </button>

          {/* Scrollable Quick Floor Strip with Live Queue & Fire Dots */}
          <div className="w-full max-h-36 overflow-y-auto mobile-scroll flex flex-col gap-1 pt-1.5 border-t border-white/10">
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
                  className={`w-full rounded-xl px-2 py-1 text-[10.5px] font-bold tabular-nums flex items-center justify-between border transition-all cursor-pointer ${
                    isBurningFloor
                      ? "bg-rose-500 border-rose-300/60 text-white animate-pulse shadow-sm shadow-rose-500/30"
                      : isCurrent
                        ? "bg-amber-300 border-amber-200 text-slate-950 shadow-sm shadow-amber-400/30"
                        : "bg-white/7 border-white/8 text-slate-200 hover:bg-white/15 hover:text-white"
                  }`}
                >
                  <span>{formatFloorLabel(f)}</span>
                  {isBurningFloor ? (
                    <Flame className="w-3 h-3 text-amber-200 fill-amber-200 shrink-0" />
                  ) : waiting > 0 ? (
                    <span
                      className={`inline-flex items-center justify-center min-w-[16px] text-[9px] font-extrabold px-1 rounded-full ${
                        isHeavy
                          ? "bg-rose-500 text-white animate-pulse"
                          : isCurrent
                            ? "bg-slate-900 text-amber-300"
                            : "bg-amber-400 text-slate-950"
                      }`}
                    >
                      {waiting}
                    </span>
                  ) : (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isCurrent ? "bg-slate-900/50" : "bg-white/20"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Compact Expand Plot (+N / +S / +W / +E) Grid */}
          <div className="w-full pt-1.5 border-t border-white/10 flex flex-col items-center gap-1">
            <div className="w-full flex items-center justify-between px-0.5">
              <span className="text-[8.5px] font-bold uppercase tracking-wider text-slate-400">
                {t(language, "expandPlotTitle")}
              </span>
              <span className="text-[9.5px] font-extrabold text-sky-300 tabular-nums">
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
                    className={`rounded-lg py-0.5 text-[9px] font-bold tabular-nums border transition-colors ${
                      disabled
                        ? "bg-white/5 border-white/5 text-slate-500 cursor-not-allowed"
                        : "bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/30 text-emerald-200 cursor-pointer"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="text-[9px] font-semibold text-slate-400 tabular-nums leading-none">
              {sandboxMode ? t(language, "free") : formatCompactMoney(LAND_EXPANSION_COST)}
            </div>
          </div>
        </div>
      </aside>

      {/* === COMPACT IPHONE / MOBILE BOTTOM BAR & GLASS DRAWERS (< md) — Zero Overlap! === */}
      <div className="md:hidden fixed bottom-1.5 left-1.5 right-1.5 z-30 pointer-events-none flex flex-col items-center gap-1.5 safe-bottom safe-x">
        {/* Active Build Tool Compact Banner */}
        {mobilePanel === "none" && activeTool !== "select" && !selected && activeToolMeta && (
          <div className="pointer-events-auto toon-panel bg-white/88 backdrop-blur-xl border border-slate-900/10 rounded-full px-3 py-1 flex items-center gap-2 text-[11px] font-bold text-slate-900 shadow-lg">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-900/15"
              style={{ backgroundColor: activeToolMeta.swatch }}
            />
            <span className="truncate max-w-[140px]">{t(language, activeToolMeta.labelKey)}</span>
            {activeTool !== "demolish" && (
              <button
                type="button"
                onClick={toggleBuildRotation}
                className="rounded-full px-2 py-0.5 bg-slate-900/8 text-[10px] font-bold flex items-center gap-0.5 text-slate-800"
              >
                <RotateCw className="w-3 h-3" />
                <span>{buildRotation * 90}°</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTool("select")}
              aria-label={t(language, "close")}
              className="rounded-full p-0.5 bg-rose-500 text-white"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Mobile Floor / Slice / Expand Plot Glass Drawer */}
        {mobilePanel === "floor" && (
          <div className="pointer-events-auto w-full toon-panel animate-studio-in bg-white/88 backdrop-blur-xl border border-slate-900/10 rounded-3xl p-3 space-y-2.5 text-xs shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleCutaway}
                  className={`toon-btn rounded-xl px-2.5 py-1.5 text-[11px] font-bold flex items-center gap-1 ${
                    cutawayEnabled
                      ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white"
                      : "bg-gradient-to-b from-indigo-500 to-indigo-600 text-white"
                  }`}
                >
                  {cutawayEnabled ? <Layers className="w-3.5 h-3.5" /> : <Building2 className="w-3.5 h-3.5" />}
                  <span>{cutawayEnabled ? t(language, "cutawayOn") : t(language, "cutawayOff")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyFloor(activeFloor)}
                  className={`toon-btn rounded-xl px-2.5 py-1.5 text-[11px] font-bold flex items-center gap-1 ${
                    copiedFloor?.sourceFloor === activeFloor
                      ? "bg-sky-500 text-white border border-sky-400"
                      : "bg-sky-500/15 border border-sky-500/25 text-sky-900"
                  }`}
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t(language, "copyFloor")}</span>
                </button>
                <button
                  type="button"
                  disabled={!copiedFloor}
                  onClick={() => pasteFloor(activeFloor)}
                  className={`toon-btn rounded-xl px-2.5 py-1.5 text-[11px] font-bold flex items-center gap-1 ${
                    !copiedFloor
                      ? "bg-slate-900/6 text-slate-400 cursor-not-allowed"
                      : "bg-emerald-500 text-white border border-emerald-400"
                  }`}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>
                    {copiedFloor
                      ? `${t(language, "pasteFloor")} (${formatFloorLabel(copiedFloor.sourceFloor)})`
                      : t(language, "pasteFloor")}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={activeFloor >= maxUnlockedFloor}
                  onClick={() => cloneFloorUp()}
                  className={`toon-btn rounded-xl px-2.5 py-1.5 text-[11px] font-bold flex items-center gap-1 ${
                    activeFloor >= maxUnlockedFloor
                      ? "bg-slate-900/6 text-slate-400 cursor-not-allowed"
                      : "bg-emerald-500/15 border border-emerald-500/25 text-emerald-900"
                  }`}
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>{t(language, "cloneFloorUp")}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setMobilePanel("none")}
                className="rounded-xl p-1.5 bg-slate-900/6 text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Horizontal Swipeable Floor Selector */}
            <div className="flex items-center gap-1.5 overflow-x-auto mobile-scroll py-0.5">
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
                    className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-bold tabular-nums border ${
                      hasFire
                        ? "bg-rose-600 border-rose-400 text-white"
                        : isActive
                          ? "bg-slate-900 border-slate-900 text-amber-300 shadow-sm"
                          : "bg-white/80 border-slate-900/10 text-slate-700"
                    }`}
                  >
                    {formatFloorLabel(f)}
                  </button>
                );
              })}
            </div>

            {/* Expand Land Complex Row */}
            <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-900/8">
              <span className="text-[10px] font-bold text-slate-600 tabular-nums whitespace-nowrap">
                {t(language, "expandPlotTitle")} {plotCols}×{plotRows} (
                {sandboxMode ? t(language, "free") : formatCompactMoney(LAND_EXPANSION_COST)})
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
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-bold border ${
                        ok
                          ? "bg-emerald-500/15 border-emerald-500/25 text-emerald-900"
                          : "bg-slate-900/5 border-transparent text-slate-400 opacity-60"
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

        {/* Mobile Camera & Overlay View Glass Drawer */}
        {mobilePanel === "view" && (
          <div className="pointer-events-auto w-full toon-panel animate-studio-in bg-white/88 backdrop-blur-xl border border-slate-900/10 rounded-3xl p-3 space-y-2.5 text-xs shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {language === "zh" ? "圖層與視角" : "Overlays & camera"}
              </span>
              <button
                type="button"
                onClick={() => setMobilePanel("none")}
                className="rounded-xl p-1.5 bg-slate-900/6 text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-900/5">
              {OVERLAY_OPTIONS.map((opt) => (
                <button
                  key={`mov-${opt.mode}`}
                  type="button"
                  onClick={() => setOverlayMode(opt.mode)}
                  className={`rounded-xl py-1.5 px-1 text-[10px] font-bold flex flex-col items-center gap-0.5 transition-all ${
                    overlayMode === opt.mode
                      ? "bg-gradient-to-b from-indigo-500 to-indigo-600 text-white shadow-sm"
                      : "bg-transparent text-slate-600"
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
                  className={`rounded-xl py-1.5 px-1.5 text-[10px] font-bold border transition-all ${
                    cameraPreset === cam.preset
                      ? "bg-gradient-to-b from-sky-500 to-sky-600 border-sky-500 text-white shadow-sm"
                      : "bg-white/80 border-slate-900/8 text-slate-700"
                  }`}
                >
                  {t(language, cam.labelKey)}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mobile Collapsible Categorized Build Glass Drawer */}
        {mobilePanel === "build" && (
          <div className="pointer-events-auto w-full toon-panel animate-studio-in bg-white/88 backdrop-blur-xl border border-slate-900/10 rounded-3xl p-2.5 space-y-2 shadow-xl">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1 overflow-x-auto mobile-scroll">
                {BUILD_CATEGORIES.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveCategory(tab.id)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold whitespace-nowrap flex items-center gap-1 transition-all ${
                      activeCategory === tab.id
                        ? "bg-slate-900 text-white shadow-xs"
                        : "bg-slate-900/6 text-slate-600"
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
                className="rounded-xl p-1.5 bg-slate-900/6 text-slate-700 shrink-0"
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
                    className={`shrink-0 rounded-2xl px-2 py-1.5 min-w-[56px] flex flex-col items-center gap-0.5 relative border transition-all ${
                      isStarLocked
                        ? "bg-slate-100/70 border-slate-900/8 opacity-60"
                        : isActive
                          ? "bg-gradient-to-b from-indigo-600 to-sky-600 border-indigo-500 text-white shadow-sm"
                          : "bg-white/85 border-slate-900/10 text-slate-800"
                    }`}
                  >
                    {isStarLocked && (
                      <span className="absolute -top-1.5 -right-1 px-1 rounded-full bg-amber-300 text-slate-950 text-[8px] font-black">
                        {reqStars}★
                      </span>
                    )}
                    <div
                      className="w-6 h-6 rounded-lg border border-slate-900/12 flex items-center justify-center"
                      style={{ backgroundColor: item.swatch }}
                    >
                      {item.icon}
                    </div>
                    <span className="text-[10px] font-bold whitespace-nowrap">
                      {t(language, item.labelKey)}
                    </span>
                    {item.cost !== undefined && (
                      <span
                        className={`text-[9px] font-semibold tabular-nums ${
                          isActive ? "text-white/85" : "text-slate-500"
                        }`}
                      >
                        {sandboxMode ? t(language, "free") : formatCompactMoney(item.cost)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Always-Visible Slim 46px Mobile Glass Action Bar */}
        <div className="pointer-events-auto w-full toon-panel bg-white/86 backdrop-blur-xl border border-slate-900/10 rounded-2xl px-2 py-1 flex items-center justify-between gap-1 shadow-lg">
          {/* Compact Floor Stepper + Floor/Plot Drawer Trigger */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={activeFloor <= MIN_FLOOR}
              onClick={() => stepActiveFloor(-1)}
              className="rounded-lg p-1 bg-slate-900/6 text-slate-700 disabled:opacity-35"
              aria-label="Floor down"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel((p) => (p === "floor" ? "none" : "floor"))}
              className={`rounded-xl px-2.5 py-1 text-[11px] font-extrabold tabular-nums transition-colors ${
                mobilePanel === "floor"
                  ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white"
                  : "bg-slate-900 text-amber-300"
              }`}
            >
              {formatFloorLabel(activeFloor)}
            </button>
            <button
              type="button"
              disabled={activeFloor >= maxUnlockedFloor}
              onClick={() => stepActiveFloor(1)}
              className="rounded-lg p-1 bg-slate-900/6 text-slate-700 disabled:opacity-35"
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
              className={`rounded-xl p-1.5 transition-colors ${
                activeTool === "select"
                  ? "bg-slate-900 text-white shadow-xs"
                  : "bg-slate-900/6 text-slate-700"
              }`}
            >
              <MousePointer2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel((p) => (p === "build" ? "none" : "build"))}
              className={`rounded-xl px-2.5 py-1.5 text-[11px] font-bold flex items-center gap-1 transition-all ${
                mobilePanel === "build" || (activeTool !== "select" && activeTool !== "demolish")
                  ? "bg-gradient-to-b from-indigo-600 to-sky-600 text-white shadow-xs"
                  : "bg-emerald-500/15 text-emerald-900 border border-emerald-500/25"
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
              className={`rounded-xl p-1.5 transition-colors ${
                activeTool === "demolish"
                  ? "bg-rose-500 text-white shadow-xs"
                  : "bg-rose-500/10 text-rose-700"
              }`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canUndo}
              onClick={() => undo()}
              aria-label={t(language, "undoBtn")}
              className="rounded-xl p-1.5 bg-slate-900/6 text-slate-700 disabled:opacity-35"
            >
              <Undo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Camera & Overlay View Popover Trigger */}
          <button
            type="button"
            onClick={() => setMobilePanel((p) => (p === "view" ? "none" : "view"))}
            aria-label="Camera and overlays"
            className={`rounded-xl px-2 py-1.5 text-[11px] font-bold flex items-center gap-1 transition-colors ${
              mobilePanel === "view" || overlayMode !== "none"
                ? "bg-indigo-600 text-white shadow-xs"
                : "bg-sky-500/12 text-sky-900"
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* === DESKTOP ONLY (md+): Floating Frosted-Glass Build Studio === */}
      <div className="hidden md:flex fixed bottom-2.5 left-2.5 right-2.5 z-30 pointer-events-none flex-col items-center gap-2 safe-bottom safe-x">
        {/* Tooltips float above the controls without shrinking or moving their hit areas. */}
        <div className="relative max-w-full">
          <div className="absolute bottom-full mb-2 inset-x-0 flex justify-center">
            {hoveredTip ? (
              <div className="pointer-events-none toon-panel bg-white/88 backdrop-blur-xl border border-slate-900/10 rounded-2xl px-4 py-2.5 max-w-md text-left shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-xs text-slate-900">{hoveredTip.title}</span>
                  <div className="flex items-center gap-1">
                    {hoveredTip.lockNote && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-900 whitespace-nowrap">
                        <Lock className="w-2.5 h-2.5" />
                        {hoveredTip.lockNote}
                      </span>
                    )}
                    {hoveredTip.meta && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-800 whitespace-nowrap">
                        {hoveredTip.meta}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-snug mt-1">{hoveredTip.desc}</p>
              </div>
            ) : (
              hoverPill
            )}
          </div>

          <div className="flex items-center justify-center gap-2 flex-wrap">
            {/* Overlay Mode Segmented Pill */}
            <div role="group" aria-label={t(language, "overlayLabel")} className="pointer-events-auto toon-panel rounded-2xl p-1 flex items-center gap-0.5">
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 pl-2 pr-1 hidden lg:inline">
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
                    title={t(language, opt.labelKey)}
                    aria-pressed={active}
                    className={`rounded-xl h-7 px-2 text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                      active
                        ? "bg-gradient-to-b from-indigo-500 to-indigo-600 text-white shadow-xs"
                        : "bg-transparent text-slate-600 hover:bg-slate-900/6 hover:text-slate-900"
                    }`}
                  >
                    {opt.icon}
                    <span className="hidden lg:inline">{t(language, opt.labelKey)}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-expanded={buildOpen}
              aria-controls="desktop-build-tools"
              onClick={() => {
                if (buildOpen) {
                  setHoveredTool(null);
                  setTool("select");
                }
                setBuildOpen(!buildOpen);
              }}
              className="pointer-events-auto rounded-2xl px-4 h-9 flex items-center gap-1.5 text-xs font-extrabold shadow-md cursor-pointer bg-slate-900 text-white hover:bg-indigo-700"
            >
              <Building2 className="w-4 h-4" />
              {language === "zh" ? "建造" : "Build"}
              {buildOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
            {/* Camera Presets Segmented Pill */}
            <div role="group" aria-label={language === "zh" ? "視角" : "Camera"} className="pointer-events-auto toon-panel rounded-2xl p-1 flex items-center gap-0.5">
              <Camera className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5 hidden sm:block" />
              {CAMERA_OPTIONS.map((cam) => {
                const active = cameraPreset === cam.preset;
                return (
                  <button
                    key={cam.preset}
                    type="button"
                    onClick={() => setCameraPreset(cam.preset)}
                    aria-pressed={active}
                    className={`rounded-xl px-2 h-7 text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                      active
                        ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-xs"
                        : "bg-transparent text-slate-600 hover:bg-slate-900/6 hover:text-slate-900"
                    }`}
                  >
                    {t(language, cam.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Main Frosted-Glass Architectural Build Studio Dock */}
        <div id="desktop-build-tools" className={`pointer-events-auto toon-panel rounded-3xl px-3 py-2 max-w-full flex-col gap-2 ${buildOpen ? "flex" : "hidden"}`}>
          {/* Sleek Pill Category Tabs */}
          <div className="flex items-center justify-center">
            <div className="inline-flex items-center justify-center gap-1 flex-wrap p-1 rounded-2xl bg-slate-900/5 border border-slate-900/6">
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
                    className={`rounded-xl px-2.5 py-1 text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                      isCatActive
                        ? "bg-slate-900 text-white shadow-sm"
                        : hasActiveToolInCat
                          ? "bg-sky-500/15 text-sky-900 border border-sky-500/25"
                          : "bg-transparent text-slate-600 hover:bg-white/80 hover:text-slate-900"
                    }`}
                  >
                    {cat.icon}
                    <span>{t(language, cat.labelKey)}</span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full tabular-nums ${
                        isCatActive
                          ? "bg-white/20 text-white"
                          : "bg-slate-900/8 text-slate-500"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Group Tiles + Pinned Core Actions (Select / Demolish / Rotate / Undo) */}
          <div className="max-w-full overflow-x-auto">
            <div className="flex items-end gap-2.5 w-max mx-auto px-0.5">
              {renderGroup("catTools", toolsGroup)}

              {/* Quick Authoring Controls: Rotate (R) & Undo (Ctrl+Z) */}
              <div className="flex flex-col gap-1">
                <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400 px-1 tabular-nums">
                  {buildRotation * 90}°
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleBuildRotation}
                    title={`${t(language, "rotateBtn")} (R)`}
                    className={`toon-btn rounded-2xl px-2 py-2 flex flex-col items-center justify-center min-w-[50px] text-[10px] font-bold transition-all cursor-pointer ${
                      buildRotation !== 0
                        ? "bg-gradient-to-b from-indigo-500 to-indigo-600 text-white shadow-sm"
                        : "bg-white/80 hover:bg-white border border-slate-900/8 text-slate-700 hover:text-slate-950"
                    }`}
                  >
                    <RotateCw className="w-4 h-4" />
                    <span className="mt-1 leading-none">{t(language, "rotateBtn")}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canUndo}
                    onClick={() => undo()}
                    title={`${t(language, "undoBtn")} (Ctrl+Z)`}
                    className={`toon-btn rounded-2xl px-2 py-2 flex flex-col items-center justify-center min-w-[50px] text-[10px] font-bold transition-all ${
                      canUndo
                        ? "bg-white/80 hover:bg-white border border-slate-900/8 text-slate-700 hover:text-slate-950 cursor-pointer"
                        : "bg-slate-900/5 border border-transparent text-slate-400 cursor-not-allowed opacity-65"
                    }`}
                  >
                    <Undo2 className="w-4 h-4" />
                    <span className="mt-1 leading-none">{t(language, "undoBtn")}</span>
                  </button>
                </div>
              </div>

              <div className="w-px self-stretch bg-slate-900/10 my-1.5" />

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
