"use client";

import { useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Briefcase,
  Camera,
  Car,
  CheckCircle2,
  DoorOpen,
  Eye,
  Flame,
  Footprints,
  Grid3X3,
  Heart,
  Home,
  MousePointer2,
  ShoppingBag,
  Trash2,
  Utensils,
  Zap,
} from "lucide-react";
import { formatFloorLabel, LIFT_DEFS, ROOM_DEFS } from "@/game/constants";
import { formatCompactMoney, formatMoney, t } from "@/game/i18n";
import type { BuildTool, CameraPreset, OverlayMode } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

interface ToolItem {
  tool: BuildTool;
  group: "tools" | "zones" | "transit";
  labelKey: Parameters<typeof t>[1];
  shortcut?: string;
  swatch: string;
  icon: ReactNode;
  cost?: number;
}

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
    swatch: "#fda4af",
    icon: <Trash2 className="w-4 h-4 text-rose-900" />,
  },
  {
    tool: "lobby",
    group: "zones",
    labelKey: "toolLobby",
    shortcut: "1",
    swatch: ROOM_DEFS.lobby.color,
    icon: <DoorOpen className="w-4 h-4 text-amber-900" />,
    cost: ROOM_DEFS.lobby.cost,
  },
  {
    tool: "carpark",
    group: "zones",
    labelKey: "toolCarpark",
    shortcut: "2",
    swatch: ROOM_DEFS.carpark.color,
    icon: <Car className="w-4 h-4 text-slate-900" />,
    cost: ROOM_DEFS.carpark.cost,
  },
  {
    tool: "mall",
    group: "zones",
    labelKey: "toolMall",
    shortcut: "3",
    swatch: ROOM_DEFS.mall.color,
    icon: <ShoppingBag className="w-4 h-4 text-pink-950" />,
    cost: ROOM_DEFS.mall.cost,
  },
  {
    tool: "foodcourt",
    group: "zones",
    labelKey: "toolFoodcourt",
    shortcut: "4",
    swatch: ROOM_DEFS.foodcourt.color,
    icon: <Utensils className="w-4 h-4 text-orange-950" />,
    cost: ROOM_DEFS.foodcourt.cost,
  },
  {
    tool: "commercial",
    group: "zones",
    labelKey: "toolCommercial",
    shortcut: "5",
    swatch: ROOM_DEFS.commercial.color,
    icon: <Briefcase className="w-4 h-4 text-sky-950" />,
    cost: ROOM_DEFS.commercial.cost,
  },
  {
    tool: "residential",
    group: "zones",
    labelKey: "toolResidential",
    shortcut: "6",
    swatch: ROOM_DEFS.residential.color,
    icon: <Home className="w-4 h-4 text-emerald-950" />,
    cost: ROOM_DEFS.residential.cost,
  },
  {
    tool: "stairs",
    group: "transit",
    labelKey: "toolStairs",
    shortcut: "7",
    swatch: ROOM_DEFS.stairs.color,
    icon: <Footprints className="w-4 h-4 text-indigo-950" />,
    cost: ROOM_DEFS.stairs.cost,
  },
  {
    tool: "lift_standard",
    group: "transit",
    labelKey: "toolLiftStd",
    shortcut: "8",
    swatch: LIFT_DEFS.standard.color,
    icon: <ArrowUpDown className="w-4 h-4 text-amber-950" />,
    cost: LIFT_DEFS.standard.baseCost,
  },
  {
    tool: "lift_express",
    group: "transit",
    labelKey: "toolLiftExp",
    shortcut: "9",
    swatch: LIFT_DEFS.express.color,
    icon: <Zap className="w-4 h-4 text-sky-950" />,
    cost: LIFT_DEFS.express.baseCost,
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
];

export function BuildDock() {
  const activeTool = useGameStore((s) => s.activeTool);
  const overlayMode = useGameStore((s) => s.overlayMode);
  const cameraPreset = useGameStore((s) => s.cameraPreset);
  const hoveredCell = useGameStore((s) => s.hoveredCell);
  const funds = useGameStore((s) => s.funds);
  const sandboxMode = useGameStore((s) => s.sandboxMode);
  const language = useGameStore((s) => s.language);
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);

  const setTool = useGameStore((s) => s.setTool);
  const setOverlayMode = useGameStore((s) => s.setOverlayMode);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);
  const canPlaceAt = useGameStore((s) => s.canPlaceAt);

  const [hoveredTool, setHoveredTool] = useState<ToolItem | null>(null);

  // Hovered cell status evaluation
  let hoverPill: ReactNode = null;
  if (hoveredCell && activeTool !== "select") {
    const floorText = formatFloorLabel(hoveredCell.floor);
    const colText = `C${hoveredCell.col + 1}`;

    if (activeTool === "demolish") {
      const hitRoom = rooms.find(
        (r) =>
          r.floor === hoveredCell.floor &&
          hoveredCell.col >= r.col &&
          hoveredCell.col < r.col + r.width
      );
      const hitLift = lifts.find(
        (l) =>
          l.col === hoveredCell.col &&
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
            {floorText} · {colText}
          </span>
          <Trash2 className="w-3.5 h-3.5" />
          <span>
            {hasTarget ? `${t(language, "clickToDemolish")}: ${targetName}` : targetName}
          </span>
        </div>
      );
    } else {
      const check = canPlaceAt(activeTool, hoveredCell.floor, hoveredCell.col);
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
            {floorText} · {colText}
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
              <span>{reason ?? "Blocked"}</span>
            </>
          )}
        </div>
      );
    }
  }

  const toolsGroup = TOOL_ITEMS.filter((i) => i.group === "tools");
  const zonesGroup = TOOL_ITEMS.filter((i) => i.group === "zones");
  const transitGroup = TOOL_ITEMS.filter((i) => i.group === "transit");

  const getTooltipMeta = (item: ToolItem) => {
    if (item.tool === "select") {
      return {
        title: t(language, "toolSelect"),
        desc: t(language, "toolSelectDesc"),
        meta: null as string | null,
      };
    }
    if (item.tool === "demolish") {
      return {
        title: t(language, "toolDemolish"),
        desc: t(language, "toolDemolishDesc"),
        meta: null as string | null,
      };
    }
    if (item.tool === "lift_standard" || item.tool === "lift_express") {
      const def = item.tool === "lift_standard" ? LIFT_DEFS.standard : LIFT_DEFS.express;
      return {
        title: language === "zh" ? def.labelZh : def.labelEn,
        desc: language === "zh" ? def.descZh : def.descEn,
        meta: `${t(language, "upkeepLabel")} ${formatMoney(def.dailyUpkeepPerCar)}${t(language, "perDay")}`,
      };
    }
    const def = ROOM_DEFS[item.tool];
    return {
      title: language === "zh" ? def.labelZh : def.labelEn,
      desc: language === "zh" ? def.descZh : def.descEn,
      meta: `${t(language, "floorRange")} ${formatFloorLabel(def.minFloor)}–${formatFloorLabel(def.maxFloor)} · ${t(language, "widthCols")} ${def.width}`,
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
          const unaffordable = !sandboxMode && item.cost !== undefined && funds < item.cost;

          return (
            <button
              key={item.tool}
              type="button"
              onClick={() => setTool(item.tool)}
              onMouseEnter={() => setHoveredTool(item)}
              onMouseLeave={() =>
                setHoveredTool((curr) => (curr?.tool === item.tool ? null : curr))
              }
              className={`toon-btn rounded-xl px-2 py-1.5 min-w-[60px] flex flex-col items-center gap-0.5 relative ${
                isActive
                  ? "bg-amber-300 -translate-y-1 ring-2 ring-slate-900"
                  : "bg-white hover:bg-amber-50"
              }`}
            >
              {item.shortcut && (
                <span className="absolute -top-1.5 -right-1 px-1 py-0 rounded-md bg-slate-800 text-white text-[9px] font-bold leading-tight">
                  {item.shortcut}
                </span>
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
                    unaffordable ? "text-rose-600" : "text-slate-600"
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
    <div className="fixed bottom-2.5 left-2.5 right-2.5 z-30 pointer-events-none flex flex-col items-center gap-2">
      {/* Row above dock: Tool Tooltip / Hovered Cell Pill (center) + Overlay & Camera Controls (right) */}
      <div className="w-full flex flex-wrap items-end justify-between gap-2 px-0.5">
        {/* Left spacer on wide screens to keep hover pill nicely centered */}
        <div className="hidden lg:block lg:flex-1" />

        {/* Center Info Pill: Dock Hover Card takes priority over Canvas Hover Cell */}
        <div className="flex justify-center flex-1 min-w-[200px]">
          {hoveredTip ? (
            <div className="pointer-events-none toon-panel bg-[#fffdf7] rounded-2xl px-3.5 py-2 max-w-sm text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-xs text-slate-900">{hoveredTip.title}</span>
                {hoveredTip.meta && (
                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-lg bg-indigo-100 text-indigo-800 whitespace-nowrap">
                    {hoveredTip.meta}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 leading-snug mt-0.5">{hoveredTip.desc}</p>
            </div>
          ) : (
            hoverPill
          )}
        </div>

        {/* Right Floating Cluster: Overlay Mode + Camera Presets */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 lg:flex-1">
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

      {/* Main Cartoon Build Dock */}
      <div className="pointer-events-auto toon-panel bg-[#fffdf7] rounded-2xl px-3 py-2 max-w-full overflow-x-auto">
        <div className="flex items-end gap-3 w-max">
          {renderGroup("catTools", toolsGroup)}
          <div className="w-0.5 self-stretch bg-slate-200 rounded-full my-1" />
          {renderGroup("catZones", zonesGroup)}
          <div className="w-0.5 self-stretch bg-slate-200 rounded-full my-1" />
          {renderGroup("catTransit", transitGroup)}
        </div>
      </div>
    </div>
  );
}
