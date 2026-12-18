"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { formatClock, formatFloorLabel } from "@/game/constants";
import {
  decodeElevationRle,
  ZONE_COLORS,
  type ElevationZoneCode,
  type TimelapseFrame,
} from "@/game/challenges";
import { captureManualTimelapseFrame } from "./ChallengeActions";
import { formatMoney } from "@/game/i18n";
import { useGameStore } from "@/store/useGameStore";

function getSkyPalette(timeMinutes: number): { top: string; bottom: string; night: number } {
  const hour = (timeMinutes % 1440) / 60;
  if (hour >= 6 && hour < 8.5) {
    return { top: "#3b82f6", bottom: "#fed7aa", night: 0.15 };
  }
  if (hour >= 8.5 && hour < 16.5) {
    return { top: "#0ea5e9", bottom: "#e0f2fe", night: 0 };
  }
  if (hour >= 16.5 && hour < 19.5) {
    return { top: "#312e81", bottom: "#fb923c", night: 0.45 };
  }
  return { top: "#020617", bottom: "#1e293b", night: 0.9 };
}

function drawTimelapseCanvas(
  canvas: HTMLCanvasElement,
  frame: TimelapseFrame,
  animPhase: number,
  zh: boolean,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);

  // 1. Dynamic time-of-day sky backdrop
  const sky = getSkyPalette(frame.timeMinutes);
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, sky.top);
  grad.addColorStop(1, sky.bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Twinkling stars at dusk/night
  if (sky.night > 0.35) {
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.85, sky.night)})`;
    for (let i = 0; i < 36; i++) {
      const sx = ((i * 197 + 43) % (width - 20)) + 10;
      const sy = ((i * 89 + 19) % Math.floor(height * 0.55)) + 10;
      const twinkle = 0.5 + 0.5 * Math.sin(animPhase * 3 + i);
      ctx.globalAlpha = twinkle * sky.night;
      ctx.fillRect(sx, sy, i % 3 === 0 ? 2.2 : 1.5, i % 3 === 0 ? 2.2 : 1.5);
    }
    ctx.globalAlpha = 1;
  } else {
    // Soft sun & clouds during day
    ctx.fillStyle = "rgba(254, 240, 138, 0.85)";
    ctx.beginPath();
    ctx.arc(width - 70, 56, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    const drift = (animPhase * 18) % (width + 120);
    for (let i = 0; i < 3; i++) {
      const cx = ((drift + i * 240) % (width + 120)) - 60;
      const cy = 48 + i * 26;
      ctx.beginPath();
      ctx.roundRect(cx, cy, 74, 18, 9);
      ctx.fill();
    }
  }

  // 2. Compute architectural elevation layout
  const cols = Math.max(1, frame.maxCol - frame.minCol + 1);
  const floors = Math.max(1, frame.maxFloor - frame.minFloor + 1);
  const padTop = 50;
  const padBottom = 42;
  const padSide = 54;

  const availW = width - padSide * 2;
  const availH = height - padTop - padBottom;
  const cellW = Math.max(10, Math.min(34, Math.floor(availW / cols)));
  const cellH = Math.max(5, Math.min(20, Math.floor(availH / Math.max(8, floors))));

  const towerW = cellW * cols;
  const originX = Math.round((width - towerW) / 2);
  const groundOffsetFloors = Math.max(0, 0 - frame.minFloor);
  const baseY = height - padBottom - groundOffsetFloors * cellH;

  // Subterranean earth band below Ground (G)
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, baseY, width, height - baseY);
  // Street asphalt line at Ground level
  ctx.fillStyle = "#334155";
  ctx.fillRect(0, baseY - 3, width, 5);
  ctx.fillStyle = "#facc15";
  for (let x = 12; x < width; x += 32) {
    ctx.fillRect(x, baseY - 1, 14, 1.5);
  }

  // 3. Draw decoded architectural cross-section grid
  const cells = decodeElevationRle(frame.elevationRle, floors * cols);
  for (let fIdx = 0; fIdx < floors; fIdx++) {
    const floor = frame.minFloor + fIdx;
    const y = baseY - (floor + 1) * cellH;

    // Subtle floor slab line
    let floorHasBuilt = false;
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      const code: ElevationZoneCode = cells[fIdx * cols + cIdx] ?? ".";
      if (code === ".") continue;
      floorHasBuilt = true;
      const x = originX + cIdx * cellW;
      const palette = ZONE_COLORS[code];

      ctx.fillStyle = palette.fill;
      ctx.fillRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);

      // Architectural window bands (warm glow at night!)
      if (cellH >= 7 && cellW >= 12) {
        ctx.fillStyle =
          sky.night > 0.4 && code !== "P" && code !== "C"
            ? "#fef08a"
            : palette.window;
        ctx.globalAlpha = sky.night > 0.4 ? 0.85 : 0.6;
        const winH = Math.max(2, Math.floor(cellH * 0.42));
        const winY = y + Math.floor((cellH - winH) / 2);
        ctx.fillRect(x + 2, winY, Math.max(2, cellW - 4), winH);
        ctx.globalAlpha = 1;
      }
    }

    // Floor label on left margin for Ground, Basement, top floor, and every 5th floor
    if (floorHasBuilt && (floor === 0 || floor === frame.minFloor || floor === frame.maxFloor || floor % 5 === 0)) {
      ctx.fillStyle = sky.night > 0.4 || floor < 0 ? "rgba(226,232,240,0.85)" : "rgba(15,23,42,0.75)";
      ctx.font = "700 10px ui-monospace, SFMono-Regular, monospace";
      ctx.textAlign = "right";
      ctx.fillText(formatFloorLabel(floor), originX - 8, y + cellH - 2);
    }
  }

  // 4. Draw lift shafts + animated moving cars
  for (let i = 0; i < frame.lifts.length; i++) {
    const lift = frame.lifts[i];
    const cIdx = lift.col - frame.minCol;
    if (cIdx < 0 || cIdx >= cols) continue;
    const x = originX + cIdx * cellW + Math.floor(cellW * 0.25);
    const w = Math.max(4, Math.floor(cellW * 0.5));
    const yTop = baseY - (lift.maxFloor + 1) * cellH;
    const yBot = baseY - lift.minFloor * cellH;

    ctx.fillStyle = "rgba(15, 23, 42, 0.65)";
    ctx.fillRect(x, yTop, w, yBot - yTop);

    ctx.strokeStyle = lift.type === "express" ? "#38bdf8" : lift.type === "service" ? "#f59e0b" : "#fbbf24";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, yTop + 0.5, w - 1, yBot - yTop - 1);

    // Animated car dot gliding along shaft
    const span = Math.max(1, lift.maxFloor - lift.minFloor);
    const t = 0.5 + 0.5 * Math.sin(animPhase * (lift.type === "express" ? 2.4 : 1.5) + i * 1.7);
    const carFloor = lift.minFloor + t * span;
    const carY = baseY - (carFloor + 0.7) * cellH;
    ctx.fillStyle = lift.type === "express" ? "#7dd3fc" : "#fde047";
    ctx.fillRect(x + 1, carY, Math.max(2, w - 2), Math.max(3, cellH * 0.65));
  }

  // 5. Cinematic top-left header stamp
  ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
  ctx.beginPath();
  ctx.roundRect(12, 10, 240, 32, 10);
  ctx.fill();

  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 12px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(
    zh
      ? `第 ${frame.day} 天 · ${formatClock(frame.timeMinutes)} · ${frame.stars}★ · ${formatFloorLabel(frame.maxFloor)}`
      : `Day ${frame.day} · ${formatClock(frame.timeMinutes)} · ${frame.stars}★ · ${formatFloorLabel(frame.maxFloor)}`,
    22,
    30,
  );
}

export function ChallengeTimelapsePlayer({ zh }: { zh: boolean }) {
  const frames = useGameStore((s) => s.challenges?.timelapse ?? []);
  const visitSession = useGameStore((s) => s.visitSession);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 2 | 4>(1);
  const [animPhase, setAnimPhase] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const safeIndex = Math.min(index, Math.max(0, frames.length - 1));
  const currentFrame = frames[safeIndex] ?? null;

  // Keep index clamped if frames shrink or reset
  useEffect(() => {
    if (index >= frames.length && frames.length > 0) {
      setIndex(frames.length - 1);
    }
  }, [frames.length, index]);

  // Playback timer
  useEffect(() => {
    if (!playing || frames.length <= 1) return;
    const intervalMs = Math.round(900 / playbackSpeed);
    const id = window.setInterval(() => {
      setIndex((prev) => {
        if (prev >= frames.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, playbackSpeed, frames.length]);

  // Smooth subtle lift/sky animation while viewing
  useEffect(() => {
    const id = window.setInterval(() => {
      setAnimPhase((p) => p + 0.12);
    }, 80);
    return () => window.clearInterval(id);
  }, []);

  // Redraw canvas whenever frame or animation phase updates
  useEffect(() => {
    if (!canvasRef.current || !currentFrame) return;
    drawTimelapseCanvas(canvasRef.current, currentFrame, animPhase, zh);
  }, [currentFrame, animPhase, zh]);

  const maxPop = useMemo(
    () => Math.max(10, ...frames.map((f) => f.population)),
    [frames],
  );

  const handleDownloadPoster = () => {
    if (!canvasRef.current || !currentFrame) return;
    const url = canvasRef.current.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = url;
    link.download = `skytoon-timelapse-day-${currentFrame.day}.png`;
    link.click();
  };

  const handleCaptureNow = () => {
    if (captureManualTimelapseFrame()) {
      setIndex(frames.length);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-900/10 bg-white/85 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-indigo-600 shrink-0" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                {zh ? "摩天大樓成長縮時影片" : "Tower Growth Time-Lapse"}
              </h3>
              <p className="text-[11px] font-medium text-slate-600">
                {zh
                  ? "系統會隨每日進度與重大擴建自動擷取立面剖面，隨時重溫大樓長高的每一刻。"
                  : "Automatically records architectural elevation snapshots as your tower grows day by day."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={Boolean(visitSession)}
              onClick={handleCaptureNow}
              className="toon-btn inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-black bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-500/20 cursor-pointer disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" />
              {zh ? "立即擷取" : "Snap Now"}
            </button>
            <button
              type="button"
              disabled={!currentFrame}
              onClick={handleDownloadPoster}
              className="toon-btn inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-black bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-900/10 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              PNG
            </button>
          </div>
        </div>

        {!currentFrame ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-10 text-center space-y-2">
            <p className="text-xs font-bold text-slate-700">
              {zh ? "尚無縮時影格" : "No time-lapse frames recorded yet."}
            </p>
            <p className="text-[11px] text-slate-500">
              {zh
                ? "開始經營或點擊上方「立即擷取」即可記錄第一張大樓成長畫面。"
                : "Play the simulation or click Snap Now to capture your first growth frame."}
            </p>
          </div>
        ) : (
          <>
            <div className="relative rounded-2xl overflow-hidden border border-slate-900/15 bg-slate-950 shadow-inner">
              <canvas
                ref={canvasRef}
                width={760}
                height={320}
                className="w-full h-auto block"
              />
              <div className="absolute top-2.5 right-2.5 rounded-full bg-slate-950/75 text-white px-2.5 py-0.5 text-[10px] font-black border border-white/15">
                {safeIndex + 1} / {frames.length}
              </div>
            </div>

            {/* Playback controls & timeline scrubber */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (safeIndex >= frames.length - 1) setIndex(0);
                  setPlaying((p) => !p);
                }}
                disabled={frames.length <= 1}
                className="toon-btn inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-black bg-gradient-to-b from-indigo-500 to-indigo-600 text-white border border-indigo-700/30 cursor-pointer disabled:opacity-50"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? (zh ? "暫停" : "Pause") : (zh ? "播放" : "Play")}
              </button>

              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setIndex(0);
                }}
                aria-label={zh ? "重頭播放" : "Restart"}
                className="rounded-xl p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-900/10 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                disabled={safeIndex <= 0}
                onClick={() => {
                  setPlaying(false);
                  setIndex((i) => Math.max(0, i - 1));
                }}
                aria-label={zh ? "上一格" : "Previous frame"}
                className="rounded-xl p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-900/10 cursor-pointer disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <input
                type="range"
                min={0}
                max={Math.max(0, frames.length - 1)}
                value={safeIndex}
                onChange={(e) => {
                  setPlaying(false);
                  setIndex(Number(e.target.value));
                }}
                aria-label={zh ? "縮時時間軸" : "Time-lapse timeline"}
                className="flex-1 min-w-[120px] accent-indigo-600 cursor-pointer"
              />

              <button
                type="button"
                disabled={safeIndex >= frames.length - 1}
                onClick={() => {
                  setPlaying(false);
                  setIndex((i) => Math.min(frames.length - 1, i + 1));
                }}
                aria-label={zh ? "下一格" : "Next frame"}
                className="rounded-xl p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-900/10 cursor-pointer disabled:opacity-40"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-900/10">
                {([1, 2, 4] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaybackSpeed(spd)}
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-black cursor-pointer ${
                      playbackSpeed === spd
                        ? "bg-white text-indigo-700 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {spd}×
                  </button>
                ))}
              </div>
            </div>

            {/* Frame KPI strip */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              <KpiTile label={zh ? "資金" : "Funds"} value={formatMoney(currentFrame.funds)} />
              <KpiTile
                label={zh ? "日淨利" : "Net/Day"}
                value={`${currentFrame.netCashflow >= 0 ? "+" : ""}${formatMoney(currentFrame.netCashflow)}`}
                tone={currentFrame.netCashflow >= 0 ? "emerald" : "rose"}
              />
              <KpiTile label={zh ? "人口" : "People"} value={`${currentFrame.population}`} />
              <KpiTile label={zh ? "效率" : "Efficiency"} value={`${currentFrame.efficiency}%`} />
              <KpiTile label={zh ? "房間" : "Rooms"} value={`${currentFrame.roomCount}`} />
              <KpiTile label={zh ? "最高層" : "Top Floor"} value={formatFloorLabel(currentFrame.maxFloor)} />
            </div>

            {/* Population & height sparkline */}
            {frames.length >= 2 && (
              <div className="rounded-xl bg-slate-50 border border-slate-900/8 p-2 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                  <span>{zh ? "人口成長曲線" : "Population Growth Curve"}</span>
                  <span>
                    {zh
                      ? `共 ${frames.length} 幀歷史記錄`
                      : `${frames.length} captured milestones`}
                  </span>
                </div>
                <div className="flex items-end gap-0.5 h-10">
                  {frames.map((f, i) => {
                    const pct = Math.max(8, Math.round((f.population / maxPop) * 100));
                    const active = i === safeIndex;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setIndex(i);
                        }}
                        title={`Day ${f.day} · Pop ${f.population} · ${formatFloorLabel(f.maxFloor)}`}
                        className={`flex-1 rounded-t cursor-pointer transition-colors ${
                          active ? "bg-indigo-600" : "bg-sky-300/80 hover:bg-sky-400"
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {/* Color legend */}
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {(["L", "M", "F", "O", "R", "H", "P", "S", "E", "G"] as ElevationZoneCode[]).map((code) => (
                <span
                  key={code}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-50 border border-slate-900/10 px-2 py-0.5 text-[10px] font-bold text-slate-700"
                >
                  <span
                    className="w-2 h-2 rounded-sm shrink-0"
                    style={{ backgroundColor: ZONE_COLORS[code].fill }}
                  />
                  {zh ? ZONE_COLORS[code].labelZh : ZONE_COLORS[code].labelEn}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function KpiTile({
  label,
  value,
  tone = "slate",
}: {
  label: string;
  value: string;
  tone?: "slate" | "emerald" | "rose";
}) {
  const valueCls =
    tone === "emerald"
      ? "text-emerald-700"
      : tone === "rose"
        ? "text-rose-600"
        : "text-slate-900";
  return (
    <div className="rounded-xl bg-slate-50/90 border border-slate-900/8 px-2 py-1.5">
      <p className="text-[9px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`text-xs font-black truncate ${valueCls}`}>{value}</p>
    </div>
  );
}
