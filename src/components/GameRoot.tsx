"use client";

import dynamic from "next/dynamic";
import { Component, type ErrorInfo, type ReactNode, useEffect, useRef, useState } from "react";
import {
  playAwardFanfare,
  playPaChime,
  playSound,
  preloadAmbienceSamples,
  setAmbientAudio,
  stopDiegeticSoundscape,
  unlockAudio,
  updateLiftMotorAudio,
} from "@/game/audio";
import type { BuildTool, Language, OverlayMode } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { BuildDock } from "@/components/ui/BuildDock";
import { HelpModal } from "@/components/ui/HelpModal";
import { InspectorPanel } from "@/components/ui/InspectorPanel";
import { PaRadioTicker } from "@/components/ui/PaRadioTicker";
import { QuarterlyReportModal } from "@/components/ui/QuarterlyReportModal";
import { SaveLoadModal } from "@/components/ui/SaveLoadModal";
import { BuyMeACoffeeModal } from "@/components/ui/BuyMeACoffeeModal";
import { EngagementPromptModal } from "@/components/ui/EngagementPromptModal";
import { ShareTowerModal } from "@/components/ui/ShareTowerModal";
import { VisitTowersModal } from "@/components/ui/VisitTowersModal";
import {
  ENGAGEMENT_PLAY_MS,
  LS_ENGAGEMENT_DISMISSED,
  LS_PLAY_MS,
  decideEngagementPrompt,
  readLocalHasTipped,
} from "@/lib/engagementPrompt";
import { useAuthStore } from "@/store/useAuthStore";
import { readGuestTower } from "@/lib/guestTower";
import { StrategyHubModal } from "@/components/ui/StrategyHubModal";
import { ManagementModal } from "@/components/ui/ManagementModal";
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
      <div className="glass-panel animate-studio-in flex flex-col items-center gap-4 rounded-3xl px-10 py-8 text-slate-800">
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-indigo-500 shadow-lg shadow-sky-500/30">
          <div className="h-7 w-7 animate-pulse rounded-lg border border-white/60 bg-white/40" />
        </div>
        <div className="text-center">
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
            Building SkyToon Tower...
          </h2>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">
            正在載入 3D 卡通大樓與智慧電梯系統
          </p>
        </div>
        <div className="h-1.5 w-48 overflow-hidden rounded-full bg-slate-200">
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
        <div className="glass-panel animate-studio-in flex max-w-md flex-col items-center gap-4 rounded-3xl px-8 py-7 text-center text-slate-800">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-orange-400 text-2xl font-black text-white shadow-lg shadow-orange-300/40">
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
              className="flex-1 cursor-pointer glass-btn rounded-2xl bg-sky-500 px-4 py-2.5 text-sm font-extrabold text-white transition-transform hover:bg-sky-300 active:translate-y-0.5"
            >
              {isZh ? "重新載入 3D 畫面" : "Reload 3D View"}
            </button>
            <button
              type="button"
              onClick={this.handleEmergencyDownload}
              className="flex-1 cursor-pointer glass-btn rounded-2xl bg-white px-4 py-2.5 text-sm font-extrabold text-slate-800 transition-transform hover:bg-amber-200 active:translate-y-0.5"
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
  const paBroadcast = useGameStore((s) => s.paBroadcast);
  const earnedAwards = useGameStore((s) => s.earnedAwards);
  const muted = useGameStore((s) => s.muted);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const ambientEnabled = useGameStore((s) => s.ambientEnabled);
  const speed = useGameStore((s) => s.speed);
  const language = useGameStore((s) => s.language);
  const cloudPaused = useAuthStore(s =>
    Boolean(s.user && s.storageBackend === "upstash_kv" && !s.cloudBusy &&
      !s.loading && s.autosaveRevision === undefined));
  const visiting = useGameStore(s => Boolean(s.visitSession));
  const lastPlayedSoundIdRef = useRef<number | null>(null);
  const lastPaIdRef = useRef<number | null>(null);
  const prevAwardCountRef = useRef<number>(earnedAwards?.length ?? 0);
  const [showShareModal, setShowShareModal] = useState(false);
  const [managementOpen, setManagementOpen] = useState(false);
  const managementRef = useRef(false);
  managementRef.current = managementOpen && !visiting;
  const showShareModalRef = useRef(false);
  showShareModalRef.current = showShareModal;
  const [showVisitModal, setShowVisitModal] = useState(false);
  const [strategyHubTab, setStrategyHubTab] = useState<
    "tech" | "museum" | "marketing" | "rating" | null
  >(null);
  const strategyHubTabRef = useRef<"tech" | "museum" | "marketing" | "rating" | null>(null);
  strategyHubTabRef.current = strategyHubTab;

  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-Hant" : "en";
  }, [language]);

  // Hydrate Google account session & handle OAuth / visit deep-link query params
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await useAuthStore.getState().fetchSession();
      if (cancelled) return;

      try {
        const url = new URL(window.location.href);
        const authStatus = url.searchParams.get("auth");
        const visitId = url.searchParams.get("visit");

        if (authStatus) {
          url.searchParams.delete("auth");
          window.history.replaceState({}, "", url.pathname + url.search + url.hash);
          const backup = readGuestTower();
          if (backup && !visitId) useGameStore.getState().importTowerJson(backup);
        }

        // Prefer visit deep-links over auto cloud restore
        if (visitId && /^g_[a-f0-9]{16}$/.test(visitId)) {
          try {
            const res = await fetch(`/api/gallery/${encodeURIComponent(visitId)}`, {
              cache: "no-store",
            });
            if (!res.ok || cancelled) return;
            const data = (await res.json()) as {
              tower?: {
                id: string;
                title: string;
                authorName: string;
                data: Parameters<ReturnType<typeof useGameStore.getState>["enterVisitTower"]>[0]["data"];
              };
            };
            if (!data.tower || cancelled) return;
            useGameStore.getState().enterVisitTower({
              towerId: data.tower.id,
              title: data.tower.title,
              authorName: data.tower.authorName,
              data: data.tower.data,
            });
            return;
          } catch {
            // fall through to cloud restore
          }
        }

        const auth = useAuthStore.getState();
        if (
          auth.user &&
          auth.storageBackend === "upstash_kv" &&
          auth.autosaveRevision === undefined &&
          !useGameStore.getState().visitSession
        ) {
          await auth.restoreLatestCloudTower();
        } else if (authStatus === "unconfigured") {
          auth.setPreferredSaveTab("cloud");
          useGameStore.getState().setShowSaveModal(true);
        }
      } catch {
        // ignore URL parsing errors in non-browser environments
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // After ~5 minutes of active play, nudge Google login + tip (tip skipped if already tipped).
  useEffect(() => {
    let playMs = 0;
    try {
      playMs = Number(window.localStorage.getItem(LS_PLAY_MS) || "0") || 0;
    } catch {
      playMs = 0;
    }

    let lastTick = performance.now();
    const TICK_MS = 1000;

    const maybePrompt = () => {
      const auth = useAuthStore.getState();
      const game = useGameStore.getState();
      if (auth.loading || !auth.supporterStatusKnown || auth.showEngagementPrompt || auth.showCoffeeModal) return;
      if (managementRef.current || game.showSaveModal || game.showHelp || game.quarterlyReport) return;

      let dismissed = false;
      try {
        dismissed = window.localStorage.getItem(LS_ENGAGEMENT_DISMISSED) === "1";
      } catch {
        dismissed = false;
      }

      const decision = decideEngagementPrompt({
        playMs,
        dismissed,
        signedIn: Boolean(auth.user),
        hasTipped: auth.hasTipped || readLocalHasTipped(),
      });
      if (decision.show) auth.setShowEngagementPrompt(true);
    };

    const onTick = () => {
      const now = performance.now();
      const dt = Math.min(now - lastTick, 2000);
      lastTick = now;

      const game = useGameStore.getState();
      const active =
        document.visibilityState === "visible" &&
        game.speed > 0 &&
        !game.visitSession;

      if (active) {
        playMs += dt;
        if (playMs >= ENGAGEMENT_PLAY_MS) {
          try {
            window.localStorage.setItem(LS_PLAY_MS, String(Math.floor(playMs)));
          } catch {
            // ignore
          }
          maybePrompt();
        } else if (Math.floor(playMs / 15_000) !== Math.floor((playMs - dt) / 15_000)) {
          try {
            window.localStorage.setItem(LS_PLAY_MS, String(Math.floor(playMs)));
          } catch {
            // ignore
          }
        }
      }
    };

    const intervalId = window.setInterval(onTick, TICK_MS);
    const onVis = () => {
      lastTick = performance.now();
      maybePrompt();
    };
    document.addEventListener("visibilitychange", onVis);
    // Catch up if playtime already over threshold from a prior visit.
    maybePrompt();

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVis);
      try {
        window.localStorage.setItem(LS_PLAY_MS, String(Math.floor(playMs)));
      } catch {
        // ignore
      }
    };
  }, []);

  // While signed in with durable KV, keep the Google account tower synced across devices
  useEffect(() => {
    const CLOUD_AUTOSAVE_MS = 45_000;
    const tick = () => {
      const auth = useAuthStore.getState();
      const game = useGameStore.getState();
      if (!auth.user || auth.storageBackend !== "upstash_kv") return;
      if (game.visitSession || auth.cloudBusy || auth.autosaveRevision === undefined) return;
      void auth.saveToCloud("autosave", game.exportTowerJson(), "Cloud Auto-Save");
    };

    const intervalId = window.setInterval(tick, CLOUD_AUTOSAVE_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") tick();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", tick);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", tick);
    };
  }, []);

  // Unlock Web Audio + preload Mixkit ambience samples on first user interaction
  useEffect(() => {
    const handleUnlock = () => {
      unlockAudio();
      preloadAmbienceSamples();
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

  // Play gentle PA radio chime whenever a new PA broadcast arrives while unpaused
  useEffect(() => {
    if (!paBroadcast) return;
    if (lastPaIdRef.current === paBroadcast.id) return;
    lastPaIdRef.current = paBroadcast.id;
    const state = useGameStore.getState();
    if (state.speed > 0) {
      playPaChime(state.muted, state.masterVolume);
    }
  }, [paBroadcast]);

  // Play triumphant fanfare whenever a new RCT Tower Award is earned during play
  useEffect(() => {
    const count = earnedAwards?.length ?? 0;
    if (count > prevAwardCountRef.current) {
      const state = useGameStore.getState();
      playAwardFanfare(state.muted, state.masterVolume);
    }
    prevAwardCountRef.current = count;
  }, [earnedAwards]);

  // Sync gentle procedural tower breeze ambient hum with audio & simulation state
  useEffect(() => {
    const playing = document.visibilityState !== "hidden" && speed > 0;
    setAmbientAudio(ambientEnabled && playing, muted, masterVolume);
    if (!playing || muted || !masterVolume) stopDiegeticSoundscape();
  }, [ambientEnabled, speed, muted, masterVolume]);

  useEffect(() => {
    return () => {
      setAmbientAudio(false, true, 0);
      stopDiegeticSoundscape();
      updateLiftMotorAudio(0, 0, true, 0);
    };
  }, []);

  // Periodic 60-second auto-save while simulation is running
  const isRunning = speed > 0;
  useEffect(() => {
    if (!isRunning) return;
    const intervalId = window.setInterval(() => {
      const store = useGameStore.getState();
      if (store.speed > 0 && !store.visitSession) {
        store.saveToLocalStorage("autosave", "Auto-Save");
      }
    }, AUTOSAVE_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isRunning]);

  // Main simulation requestAnimationFrame loop:
  // Fixed-cadence accumulator ticks simulation at 30 Hz (<=180 people) or 20 Hz (>180 people)
  // while R3F interpolates all 1,000 instanced agents & lift cars smoothly at 60 FPS!
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let simAccumulator = 0;
    let lastMotorSync = 0;
    let prevMovingCount = 0;

    const handleVisibilityChange = () => {
      lastTime = performance.now();
      simAccumulator = 0;
      if (document.visibilityState === "hidden") {
        stopDiegeticSoundscape();
        setAmbientAudio(false, true, 0);
        updateLiftMotorAudio(0, 0, true, 0);
        prevMovingCount = 0;
      } else {
        const state = useGameStore.getState();
        setAmbientAudio(state.ambientEnabled && state.speed > 0, state.muted, state.masterVolume);
        // The next visible scene frame restarts the music and floor recordings.
      }
    };

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      if (rawDt > 0 && document.visibilityState !== "hidden") {
        const clampedDt = Math.min(rawDt, 0.1);
        const preState = useGameStore.getState();
        if (preState.speed > 0) {
          const tickInterval = preState.people.length > 180 ? 1 / 20 : 1 / 30;
          simAccumulator = Math.min(simAccumulator + clampedDt, 0.15);
          if (simAccumulator >= tickInterval) {
            const stepDt = Math.min(simAccumulator, 0.1);
            simAccumulator -= stepDt;
            preState.tick(stepDt);
          }
        } else {
          simAccumulator = 0;
        }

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
      }

      rafId = window.requestAnimationFrame(frame);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    rafId = window.requestAnimationFrame(frame);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.cancelAnimationFrame(rafId);
      updateLiftMotorAudio(0, 0, true, 0);
    };
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (managementRef.current) return;
      if (isEditableElement(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        useGameStore.getState().undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        const hasTextSelection =
          typeof window !== "undefined" && Boolean(window.getSelection?.()?.toString());
        const st = useGameStore.getState();
        if (
          !hasTextSelection &&
          !showShareModalRef.current &&
          strategyHubTabRef.current === null &&
          !st.showSaveModal &&
          !st.showHelp &&
          !st.quarterlyReport
        ) {
          e.preventDefault();
          st.copyFloor(st.activeFloor);
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
        const st = useGameStore.getState();
        if (
          st.copiedFloor &&
          !showShareModalRef.current &&
          strategyHubTabRef.current === null &&
          !st.showSaveModal &&
          !st.showHelp &&
          !st.quarterlyReport
        ) {
          e.preventDefault();
          st.pasteFloor(st.activeFloor);
          return;
        }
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

      if (strategyHubTabRef.current !== null) {
        if (e.key === "Escape") setStrategyHubTab(null);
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

      if (useAuthStore.getState().showCoffeeModal) {
        if (e.key === "Escape") useAuthStore.getState().setShowCoffeeModal(false);
        return;
      }

      if (useAuthStore.getState().showEngagementPrompt) {
        if (e.key === "Escape") {
          try {
            window.localStorage.setItem(LS_ENGAGEMENT_DISMISSED, "1");
          } catch {
            // ignore
          }
          useAuthStore.getState().setShowEngagementPrompt(false);
        }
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
      if (lower === "m" && !store.visitSession) {
        e.preventDefault();
        setManagementOpen(true);
        return;
      }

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
      <TopBar
        onOpenManagement={() => setManagementOpen(true)}
        onOpenShare={() => setShowShareModal(true)}
        onOpenVisitGallery={() => setShowVisitModal(true)}
        onOpenStrategyHub={(tab = "tech") => setStrategyHubTab(tab)}
      />
      <TrafficDashboard />
      <InspectorPanel
        onOpenStrategyHub={(tab = "tech") => setStrategyHubTab(tab)}
      />
      <PaRadioTicker />
      <ToastFeed />
      {cloudPaused && !visiting && (
        <button
          type="button" aria-live="polite"
          className="absolute left-1/2 top-[24%] z-30 -translate-x-1/2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 shadow-md"
          onClick={() => {
            useAuthStore.getState().setPreferredSaveTab("cloud");
            useGameStore.getState().setShowSaveModal(true);
          }}
        >
          {language === "zh" ? "雲端自動儲存已暫停。查看存檔" : "Cloud autosave paused. Review saves"}
        </button>
      )}
      <BuildDock />
      <HelpModal />
      <SaveLoadModal />
      <BuyMeACoffeeModal />
      <EngagementPromptModal />
      <ShareTowerModal open={showShareModal} onClose={() => setShowShareModal(false)} />
      <VisitTowersModal open={showVisitModal} onClose={() => setShowVisitModal(false)} />
      <StrategyHubModal
        open={strategyHubTab !== null}
        initialTab={strategyHubTab ?? "tech"}
        onClose={() => setStrategyHubTab(null)}
      />
      <QuarterlyReportModal />
      {managementOpen && !visiting && <ManagementModal onClose={() => setManagementOpen(false)}/>}
    </div>
  );
}

export default GameRoot;
