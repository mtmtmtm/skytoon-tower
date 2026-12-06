"use client";

import dynamic from "next/dynamic";
import { Component, type ErrorInfo, type ReactNode, useEffect, useRef, useState } from "react";
import {
  playSound,
  setAmbientAudio,
  unlockAudio,
  updateCrowdAudio,
  updateLiftMotorAudio,
} from "@/game/audio";
import { getRushPhase } from "@/game/constants";
import type { BuildTool, Language, OverlayMode } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { BuildDock } from "@/components/ui/BuildDock";
import { HelpModal } from "@/components/ui/HelpModal";
import { InspectorPanel } from "@/components/ui/InspectorPanel";
import { QuarterlyReportModal } from "@/components/ui/QuarterlyReportModal";
import { SaveLoadModal } from "@/components/ui/SaveLoadModal";
import { ShareTowerModal } from "@/components/ui/ShareTowerModal";
import { ToastFeed } from "@/components/ui/ToastFeed";
import { TopBar } from "@/components/ui/TopBar";
import { TrafficDashboard } from "@/components/ui/TrafficDashboard";

const OVERLAY_CYCLE: OverlayMode[] = ["none", "traffic", "satisfaction", "zones"];
const AUTOSAVE_INTERVAL_MS = 60_000;

const KEY_TOOL_MAP: Record<string, BuildTool> = {
  "1": "select",
  "2": "corridor",
  "3": "corridor",
  "4": "carpark",
  "5": "mall",
  "6": "foodcourt",
  "7": "commercial",
  "8": "residential",
  "9": "stairs",
  "0": "lift_standard",
  "-": "lift_express",
  x: "demolish",
};

function TowerLoadingCard() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-[#7cc9fd] via-[#a7e0ff] to-[#dff5ff]">
      <div className="toon-panel flex flex-col items-center gap-3 rounded-3xl bg-white/95 px-8 py-6 text-slate-800">
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-slate-800 bg-amber-300 shadow-[0_3px_0_#1e293b]">
          <div className="h-7 w-7 animate-bounce rounded-lg border-2 border-slate-800 bg-sky-400" />
        </div>
        <div className="text-center">
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
            Building SkyToon Tower...
          </h2>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">
            正在載入 3D 卡通大樓與智慧電梯系統
          </p>
        </div>
        <div className="h-2.5 w-48 overflow-hidden rounded-full border-2 border-slate-800 bg-slate-100">
          <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-amber-400 via-pink-400 to-sky-400" />
        </div>
      </div>
    </div>
  );
}

const TowerScene = dynamic(
  () => import("@/components/scene/TowerScene").then((mod) => mod.default ?? mod.TowerScene),
  {
    ssr: false,
    loading: () => <TowerLoadingCard />,
  },
);

interface SceneErrorBoundaryProps {
  language: Language;
  children: (resetNonce: number) => ReactNode;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  resetNonce: number;
}

class SceneErrorBoundary extends Component<
  SceneErrorBoundaryProps,
  SceneErrorBoundaryState
> {
  constructor(props: SceneErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: "",
      resetNonce: 0,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<SceneErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || "WebGL scene interrupted",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (typeof console !== "undefined") {
      console.error("[SkyToon Tower] 3D Scene Error:", error, info.componentStack);
    }
  }

  private handleReloadView = (): void => {
    this.setState((prev) => ({
      hasError: false,
      errorMessage: "",
      resetNonce: prev.resetNonce + 1,
    }));
  };

  private handleEmergencyDownload = (): void => {
    try {
      const json = useGameStore.getState().exportTowerJson();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `skytoon-tower-emergency-save-${Date.now()}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore browser download restrictions
    }
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children(this.state.resetNonce);
    }

    const isZh = this.props.language === "zh";

    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-[#7cc9fd] via-[#b4e3ff] to-[#e4f6ff] p-6">
        <div className="toon-panel flex max-w-md flex-col items-center gap-4 rounded-3xl border-[3px] border-slate-900 bg-white/95 px-7 py-6 text-center text-slate-800 shadow-[0_6px_0_#0f172a]">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-slate-900 bg-amber-300 text-2xl font-black text-slate-900 shadow-[0_3px_0_#0f172a]">
            !
          </div>
          <div>
            <h2 className="text-xl font-black tracking-tight text-slate-900">
              {isZh ? "3D 場景暫時中斷" : "3D Tower View Hit a Snag"}
            </h2>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              {isZh
                ? "別擔心！你的大樓進度仍完整保留，可以立即重新載入 3D 畫面或下載緊急存檔。"
                : "Don't worry! Your tower simulation is still intact. Reload the 3D canvas or download an emergency backup save."}
            </p>
            {this.state.errorMessage && (
              <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-500 break-words">
                {this.state.errorMessage}
              </p>
            )}
          </div>
          <div className="flex w-full flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={this.handleReloadView}
              className="flex-1 cursor-pointer rounded-2xl border-2 border-slate-900 bg-sky-400 px-4 py-2.5 text-sm font-extrabold text-slate-950 shadow-[0_3px_0_#0f172a] transition-transform hover:bg-sky-300 active:translate-y-0.5"
            >
              {isZh ? "重新載入 3D 畫面" : "Reload 3D View"}
            </button>
            <button
              type="button"
              onClick={this.handleEmergencyDownload}
              className="flex-1 cursor-pointer rounded-2xl border-2 border-slate-900 bg-amber-300 px-4 py-2.5 text-sm font-extrabold text-slate-950 shadow-[0_3px_0_#0f172a] transition-transform hover:bg-amber-200 active:translate-y-0.5"
            >
              {isZh ? "下載緊急存檔" : "Emergency Download Save"}
            </button>
          </div>
        </div>
      </div>
    );
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

export function GameRoot() {
  const lastSoundEvent = useGameStore((s) => s.lastSoundEvent);
  const muted = useGameStore((s) => s.muted);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const ambientEnabled = useGameStore((s) => s.ambientEnabled);
  const speed = useGameStore((s) => s.speed);
  const language = useGameStore((s) => s.language);
  const lastPlayedSoundIdRef = useRef<number | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const showShareModalRef = useRef(false);
  showShareModalRef.current = showShareModal;

  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-Hant" : "en";
  }, [language]);

  // Unlock Web Audio on first user interaction
  useEffect(() => {
    const handleUnlock = () => {
      unlockAudio();
    };
    window.addEventListener("pointerdown", handleUnlock, { passive: true });
    window.addEventListener("keydown", handleUnlock, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", handleUnlock);
      window.removeEventListener("keydown", handleUnlock);
    };
  }, []);

  // Play procedural Web Audio SFX whenever a new SoundEvent fires
  useEffect(() => {
    if (!lastSoundEvent) return;
    if (lastPlayedSoundIdRef.current === lastSoundEvent.id) return;
    lastPlayedSoundIdRef.current = lastSoundEvent.id;
    playSound(lastSoundEvent.type, muted, masterVolume);
  }, [lastSoundEvent, muted, masterVolume]);

  // Sync gentle procedural tower breeze ambient hum with audio & simulation state
  useEffect(() => {
    setAmbientAudio(ambientEnabled && speed > 0, muted, masterVolume);
  }, [ambientEnabled, speed, muted, masterVolume]);

  useEffect(() => {
    return () => {
      setAmbientAudio(false, true, 0);
      updateLiftMotorAudio(0, 0, true, 0);
      updateCrowdAudio(0, 1, true, 0);
    };
  }, []);

  // Periodic 60-second auto-save while simulation is running
  const isRunning = speed > 0;
  useEffect(() => {
    if (!isRunning) return;
    const intervalId = window.setInterval(() => {
      const store = useGameStore.getState();
      if (store.speed > 0) {
        store.saveToLocalStorage("autosave", "Auto-Save");
      }
    }, AUTOSAVE_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isRunning]);

  // Main simulation requestAnimationFrame loop (clamped dt <= 0.1s + visibilitychange reset)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastMotorSync = 0;
    let lastCrowdSync = 0;
    let prevMovingCount = 0;

    const handleVisibilityChange = () => {
      lastTime = performance.now();
      if (document.visibilityState === "hidden") {
        updateLiftMotorAudio(0, 0, true, 0);
        updateCrowdAudio(0, 1, true, 0);
        prevMovingCount = 0;
      }
    };

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      if (rawDt > 0 && document.visibilityState !== "hidden") {
        const clampedDt = Math.min(rawDt, 0.1);
        useGameStore.getState().tick(clampedDt);

        const state = useGameStore.getState();
        let movingCount = 0;
        let speedRatioSum = 0;
        if (state.speed > 0 && !state.muted) {
          for (const lift of state.lifts) {
            if (lift.car.state === "moving") {
              movingCount++;
              const maxSpd = Math.max(0.5, lift.speedFloorsPerSec);
              const vel = Math.abs(lift.car.velocity ?? maxSpd);
              speedRatioSum += Math.min(1, vel / maxSpd);
            }
          }
        }
        if (movingCount !== prevMovingCount || now - lastMotorSync >= 60) {
          prevMovingCount = movingCount;
          lastMotorSync = now;
          const avgNorm = movingCount > 0 ? speedRatioSum / movingCount : 0;
          updateLiftMotorAudio(
            movingCount,
            avgNorm,
            state.muted || state.speed === 0,
            state.masterVolume,
          );
        }
        // Sync classic SimTower ambient crowd chatter scaled by active tower population & rush hour
        if (now - lastCrowdSync >= 240) {
          lastCrowdSync = now;
          const rush = getRushPhase(state.timeMinutes);
          const busyFactor =
            rush === "morning_rush" || rush === "lunch_rush" || rush === "evening_rush"
              ? 1.25
              : rush === "late_night"
                ? 0.45
                : 0.95;
          const crowdCount = state.speed > 0 ? Math.max(state.people.length, Math.round(state.metrics.population * 0.65)) : 0;
          updateCrowdAudio(
            crowdCount,
            busyFactor,
            state.muted || state.speed === 0,
            state.masterVolume,
          );
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    rafId = window.requestAnimationFrame(frame);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.cancelAnimationFrame(rafId);
      updateLiftMotorAudio(0, 0, true, 0);
      updateCrowdAudio(0, 1, true, 0);
    };
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        useGameStore.getState().undo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.repeat) return;
      // Let focused controls keep their normal keyboard activation.
      if (
        e.code === "Space" &&
        e.target instanceof Element &&
        e.target.closest("button, a, [role='button']")
      )
        return;

      const store = useGameStore.getState();

      if (showShareModalRef.current) {
        if (e.key === "Escape") setShowShareModal(false);
        return;
      }

      if (store.quarterlyReport) {
        if (e.key === "Escape") store.dismissQuarterlyReport();
        return;
      }

      if (store.showSaveModal) {
        if (e.key === "Escape") store.setShowSaveModal(false);
        return;
      }

      if (store.showHelp) {
        if (e.key === "Escape") store.setShowHelp(false);
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        store.setSpeed(store.speed === 0 ? 1 : 0);
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        store.setTool("select");
        store.setSelected(null);
        if (store.showHelp) {
          store.setShowHelp(false);
        }
        return;
      }

      if (e.key === "Delete") {
        e.preventDefault();
        store.setTool("demolish");
        return;
      }

      if (e.key === "PageUp" || e.key === "ArrowUp") {
        e.preventDefault();
        store.stepActiveFloor(1);
        return;
      }

      if (e.key === "PageDown" || e.key === "ArrowDown") {
        e.preventDefault();
        store.stepActiveFloor(-1);
        return;
      }

      const lower = e.key.toLowerCase();

      if (lower === "e") {
        e.preventDefault();
        store.stepActiveFloor(1);
        return;
      }

      if (lower === "q") {
        e.preventDefault();
        store.stepActiveFloor(-1);
        return;
      }

      if (lower === "c") {
        e.preventDefault();
        store.toggleCutaway();
        return;
      }

      if (lower in KEY_TOOL_MAP) {
        e.preventDefault();
        store.setTool(KEY_TOOL_MAP[lower]);
        return;
      }

      if (lower === "h") {
        e.preventDefault();
        const idx = OVERLAY_CYCLE.indexOf(store.overlayMode);
        const nextMode = OVERLAY_CYCLE[(idx + 1) % OVERLAY_CYCLE.length];
        store.setOverlayMode(nextMode);
        return;
      }

      if (lower === "r") {
        e.preventDefault();
        if (store.activeTool === "select" || store.activeTool === "demolish") {
          store.setCameraPreset("iso_right");
        } else {
          store.toggleBuildRotation();
        }
        return;
      }

      if (lower === "u") {
        e.preventDefault();
        store.setTool("utility");
        return;
      }

      if (lower === "b") {
        e.preventDefault();
        store.jumpToBottleneck();
        return;
      }

      if (lower === "t") {
        e.preventDefault();
        store.toggleDashboard();
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <div className="relative h-dvh w-screen overflow-hidden select-none bg-[#8fd3fe]">
      {/* 3D Isometric Cartoon Tower Canvas */}
      <div className="absolute inset-0 z-0">
        <SceneErrorBoundary language={language}>
          {(resetNonce) => <TowerScene key={resetNonce} />}
        </SceneErrorBoundary>
      </div>

      {/* HUD Overlays */}
      <TopBar onOpenShare={() => setShowShareModal(true)} />
      <TrafficDashboard />
      <InspectorPanel />
      <ToastFeed />
      <BuildDock />
      <HelpModal />
      <SaveLoadModal />
      <ShareTowerModal open={showShareModal} onClose={() => setShowShareModal(false)} />
      <QuarterlyReportModal />
    </div>
  );
}

export default GameRoot;
