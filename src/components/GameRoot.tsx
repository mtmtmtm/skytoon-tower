"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { playSound, unlockAudio } from "@/game/audio";
import type { BuildTool, OverlayMode } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { BuildDock } from "@/components/ui/BuildDock";
import { HelpModal } from "@/components/ui/HelpModal";
import { InspectorPanel } from "@/components/ui/InspectorPanel";
import { ToastFeed } from "@/components/ui/ToastFeed";
import { TopBar } from "@/components/ui/TopBar";
import { TrafficDashboard } from "@/components/ui/TrafficDashboard";

const OVERLAY_CYCLE: OverlayMode[] = ["none", "traffic", "satisfaction", "zones"];

const KEY_TOOL_MAP: Record<string, BuildTool> = {
  "1": "select",
  "2": "corridor",
  "3": "lobby",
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
  }
);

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
  const language = useGameStore((s) => s.language);
  const lastPlayedSoundIdRef = useRef<number | null>(null);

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

  // Main simulation requestAnimationFrame loop (clamped dt <= 0.1s)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      if (rawDt > 0) {
        const clampedDt = Math.min(rawDt, 0.1);
        useGameStore.getState().tick(clampedDt);
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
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
      if (e.code === "Space" && e.target instanceof Element && e.target.closest("button, a, [role='button']")) return;

      const store = useGameStore.getState();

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
        <TowerScene />
      </div>

      {/* HUD Overlays */}
      <TopBar />
      <TrafficDashboard />
      <InspectorPanel />
      <ToastFeed />
      <BuildDock />
      <HelpModal />
    </div>
  );
}

export default GameRoot;
