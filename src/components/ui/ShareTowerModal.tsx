"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  RefreshCw,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { playSound } from "@/game/audio";
import { formatFloorLabel, INITIAL_PLOT_BOUNDS } from "@/game/constants";
import { t } from "@/game/i18n";
import {
  buildSocialShareText,
  captureTowerCanvasDataUrl,
  composeSocialPostcardDataUrl,
  dataUrlToBlob,
  SHARE_SITE_URL,
} from "@/game/shareCard";
import { useGameStore } from "@/store/useGameStore";

interface ShareTowerModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShareTowerModal({ open, onClose }: ShareTowerModalProps) {
  if (!open) return null;
  return <ShareTowerModalBody onClose={onClose} />;
}

function readFrozenSnapshotStats() {
  const s = useGameStore.getState();
  const plotBounds = s.plotBounds ?? INITIAL_PLOT_BOUNDS;
  const builtFloors = new Set<number>();
  let maxFloor = 0;
  for (const r of s.rooms) {
    builtFloors.add(r.floor);
    if (r.floor > maxFloor) maxFloor = r.floor;
  }
  for (const l of s.lifts) {
    for (let f = l.minFloor; f <= l.maxFloor; f++) {
      builtFloors.add(f);
    }
    if (l.maxFloor > maxFloor) maxFloor = l.maxFloor;
  }
  const aboveGroundFloors = Array.from(builtFloors).filter((f) => f >= 0).length;
  return {
    stars: s.stars,
    towerRating: s.metrics.towerRating,
    floorsBuilt: Math.max(1, aboveGroundFloors),
    highestFloorLabel: formatFloorLabel(maxFloor),
    plotCols: plotBounds.maxCol - plotBounds.minCol + 1,
    plotRows: plotBounds.maxRow - plotBounds.minRow + 1,
    population: s.metrics.population,
    efficiencyGrade: s.metrics.efficiencyGrade,
    efficiencyScore: s.metrics.efficiencyScore,
    netCashflow: s.metrics.netCashflow,
    year: s.metrics.year,
    quarter: s.metrics.quarter,
    season: s.metrics.season,
  };
}

function ShareTowerModalBody({ onClose }: { onClose: () => void }) {
  const language = useGameStore((s) => s.language);
  const muted = useGameStore((s) => s.muted);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const setCutawayEnabled = useGameStore((s) => s.setCutawayEnabled);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);

  const [towerName, setTowerName] = useState(() =>
    language === "zh" ? "我的天空卡通大樓" : "My SkyToon Tower",
  );
  const [snapStats, setSnapStats] = useState(() => readFrozenSnapshotStats());
  const [rawSnapshot, setRawSnapshot] = useState<string | null>(null);
  const [postcardUrl, setPostcardUrl] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isComposing, setIsComposing] = useState(true);
  const [toast, setToast] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((kind: "success" | "error", text: string) => {
    setToast({ kind, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2800);
  }, []);

  useEffect(() => {
    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function",
    );
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const captureNow = useCallback(() => {
    setIsCapturing(true);
    window.requestAnimationFrame(() => {
      const snap = captureTowerCanvasDataUrl();
      setSnapStats(readFrozenSnapshotStats());
      setRawSnapshot(snap);
      setIsCapturing(false);
    });
  }, []);

  useEffect(() => {
    captureNow();
  }, [captureNow]);

  const handleFullBuildingOutlook = () => {
    setIsCapturing(true);
    setCutawayEnabled(false);
    setCameraPreset("iso_right");
    window.setTimeout(() => {
      window.requestAnimationFrame(() => {
        const snap = captureTowerCanvasDataUrl();
        setSnapStats(readFrozenSnapshotStats());
        setRawSnapshot(snap);
        setIsCapturing(false);
        playSound("camera_shutter", muted, masterVolume);
      });
    }, 260);
  };

  useEffect(() => {
    let cancelled = false;
    setIsComposing(true);
    const timer = window.setTimeout(() => {
      void composeSocialPostcardDataUrl({
        snapshotDataUrl: rawSnapshot,
        towerName,
        language,
        ...snapStats,
      }).then((url) => {
        if (!cancelled) {
          setPostcardUrl(url || null);
          setIsComposing(false);
        }
      });
    }, 35);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [rawSnapshot, towerName, language, snapStats]);

  const caption = useMemo(
    () =>
      buildSocialShareText({
        towerName,
        language,
        stars: snapStats.stars,
        towerRating: snapStats.towerRating,
        floorsBuilt: snapStats.floorsBuilt,
        plotCols: snapStats.plotCols,
        plotRows: snapStats.plotRows,
        population: snapStats.population,
        efficiencyGrade: snapStats.efficiencyGrade,
        netCashflow: snapStats.netCashflow,
      }),
    [towerName, language, snapStats],
  );

  useEffect(() => {
    const prevFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prevFocus?.focus();
    };
  }, [onClose]);

  const handleDownloadPng = () => {
    if (!postcardUrl) return;
    playSound("camera_shutter", muted, masterVolume);
    const slug = (towerName.trim() || "skytoon-tower")
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 36);
    const link = document.createElement("a");
    link.href = postcardUrl;
    link.download = `skytoon-postcard-${slug || "tower"}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("success", t(language, "shareDownloadedToast"));
  };

  const handleCopyImage = async () => {
    if (!postcardUrl) return;
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.clipboard ||
        typeof ClipboardItem === "undefined"
      ) {
        showToast("error", t(language, "shareCopyImageError"));
        return;
      }
      const blob = await dataUrlToBlob(postcardUrl);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      playSound("camera_shutter", muted, masterVolume);
      showToast("success", t(language, "shareCopiedImageToast"));
    } catch {
      showToast("error", t(language, "shareCopyImageError"));
    }
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(caption);
      showToast("success", t(language, "shareCopiedCaptionToast"));
    } catch {
      const ta = document.createElement("textarea");
      ta.value = caption;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast("success", t(language, "shareCopiedCaptionToast"));
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function") return;
    try {
      if (postcardUrl) {
        const blob = await dataUrlToBlob(postcardUrl);
        const file = new File([blob], "skytoon-tower-postcard.png", {
          type: "image/png",
        });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: towerName.trim() || t(language, "gameTitle"),
            text: caption,
            files: [file],
          });
          return;
        }
      }
      await navigator.share({
        title: towerName.trim() || t(language, "gameTitle"),
        text: caption,
        url: SHARE_SITE_URL,
      });
    } catch {
      // User cancelled native share sheet
    }
  };

  const encodedCaption = encodeURIComponent(caption);
  const encodedUrl = encodeURIComponent(SHARE_SITE_URL);
  const xShareHref = `https://twitter.com/intent/tweet?text=${encodedCaption}`;
  const threadsShareHref = `https://www.threads.net/intent/post?text=${encodedCaption}`;
  const fbShareHref = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedCaption}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t(language, "shareModalTitle")}
        className="toon-panel animate-studio-in bg-white/88 backdrop-blur-2xl border border-white/60 ring-1 ring-slate-900/10 rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden text-slate-800 shadow-2xl"
      >
        {/* Subtle Frosted Gradient Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-sky-100/80 via-indigo-50/80 to-amber-100/75 border-b border-slate-900/8 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/90 border border-slate-900/10 flex items-center justify-center shadow-sm shrink-0">
              <Camera className="w-5 h-5 text-indigo-600" />
            </div>
            <div className="min-w-0">
              <h2 className="font-extrabold text-base sm:text-lg text-slate-900 truncate">
                {t(language, "shareModalTitle")}
              </h2>
              <p className="text-[11px] font-medium text-slate-600 truncate">
                {t(language, "shareModalSubtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white/80 hover:bg-white border border-slate-900/10 text-slate-600 hover:text-slate-950 shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-3.5 overflow-y-auto">
          {/* Controls Row: Editable Tower Name + Full Building Outlook & Retake */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
            <label className="flex-1 flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {t(language, "shareTowerNameLabel")}
              </span>
              <input
                type="text"
                maxLength={42}
                value={towerName}
                onChange={(e) => setTowerName(e.target.value)}
                placeholder={t(language, "shareTowerNamePlaceholder")}
                className="rounded-xl border border-slate-900/12 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 bg-white/90 px-3 py-2 text-sm font-bold text-slate-900 outline-none select-text transition-all"
              />
            </label>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleFullBuildingOutlook}
                disabled={isCapturing}
                title={t(language, "shareFullOutlookHint")}
                className="toon-btn rounded-xl px-3.5 py-2 bg-gradient-to-b from-amber-300 to-amber-400 hover:brightness-105 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shadow-xs cursor-pointer"
              >
                <Building2 className="w-4 h-4 text-amber-900" />
                <span>{t(language, "shareFullOutlookBtn")}</span>
              </button>
              <button
                type="button"
                onClick={captureNow}
                disabled={isCapturing}
                title={t(language, "shareRecaptureBtn")}
                className="toon-btn rounded-xl px-3 py-2 bg-white/85 hover:bg-white border border-slate-900/10 text-slate-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isCapturing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">{t(language, "shareRecaptureBtn")}</span>
              </button>
            </div>
          </div>

          {/* 1200×675 Live Postcard PNG Preview */}
          <div className="relative w-full aspect-video rounded-2xl border border-slate-900/12 bg-slate-900/5 overflow-hidden shadow-lg">
            {postcardUrl ? (
              <img
                src={postcardUrl}
                alt={towerName || t(language, "gameTitle")}
                className="w-full h-full object-contain bg-sky-100/60"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-500 font-bold text-xs">
                <Sparkles className="w-6 h-6 text-indigo-500 animate-spin" />
                <span>{t(language, "shareRendering")}</span>
              </div>
            )}
            {(isCapturing || isComposing) && postcardUrl && (
              <div className="absolute top-2.5 right-2.5 px-3 py-1 rounded-full bg-slate-900/80 backdrop-blur-md text-amber-300 text-[11px] font-bold flex items-center gap-1.5 border border-white/15">
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span>{t(language, "shareRendering")}</span>
              </div>
            )}
          </div>

          {/* Toast Feedback Banner */}
          {toast && (
            <div
              role="status"
              className={`rounded-2xl border px-3.5 py-2 text-xs font-bold flex items-center gap-2 ${
                toast.kind === "success"
                  ? "bg-emerald-50/90 border-emerald-500/25 text-emerald-900"
                  : "bg-amber-50/90 border-amber-500/25 text-amber-900"
              }`}
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>{toast.text}</span>
            </div>
          )}

          {/* Primary Export Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              disabled={!postcardUrl}
              onClick={handleDownloadPng}
              className="toon-btn rounded-xl py-2 px-3 bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{t(language, "shareDownloadPng")}</span>
            </button>

            <button
              type="button"
              disabled={!postcardUrl}
              onClick={() => void handleCopyImage()}
              className="toon-btn rounded-xl py-2 px-3 bg-gradient-to-b from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <ImageIcon className="w-4 h-4" />
              <span>{t(language, "shareCopyImage")}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyCaption()}
              className="toon-btn rounded-xl py-2 px-3 bg-white/85 hover:bg-white border border-slate-900/10 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-4 h-4 text-slate-600" />
              <span>{t(language, "shareCopyCaption")}</span>
            </button>

            {canNativeShare ? (
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="toon-btn rounded-xl py-2 px-3 bg-gradient-to-b from-indigo-500 to-indigo-600 hover:from-indigo-400 hover:to-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>{t(language, "shareNativeBtn")}</span>
              </button>
            ) : (
              <a
                href={xShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="toon-btn rounded-xl py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t(language, "shareToX")}</span>
              </a>
            )}
          </div>

          {/* Social Platform Quick Links: X, Threads, Facebook */}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={xShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="toon-btn rounded-full px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <span>𝕏</span>
              <span>{t(language, "shareToX")}</span>
            </a>
            <a
              href={threadsShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="toon-btn rounded-full px-3.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <span>@</span>
              <span>{t(language, "shareToThreads")}</span>
            </a>
            <a
              href={fbShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="toon-btn rounded-full px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <span>f</span>
              <span>{t(language, "shareToFacebook")}</span>
            </a>
          </div>

          {/* Social Caption Preview Box */}
          <div className="bg-slate-900/[0.03] border border-slate-900/8 rounded-2xl p-3 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {t(language, "shareCaptionPreview")}
            </div>
            <p className="text-xs font-medium text-slate-700 whitespace-pre-line leading-relaxed select-text">
              {caption}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
