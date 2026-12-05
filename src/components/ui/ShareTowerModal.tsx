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

function ShareTowerModalBody({ onClose }: { onClose: () => void }) {
  const language = useGameStore((s) => s.language);
  const stars = useGameStore((s) => s.stars);
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);
  const metrics = useGameStore((s) => s.metrics);
  const plotBounds = useGameStore((s) => s.plotBounds ?? INITIAL_PLOT_BOUNDS);
  const muted = useGameStore((s) => s.muted);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const setCutawayEnabled = useGameStore((s) => s.setCutawayEnabled);
  const setCameraPreset = useGameStore((s) => s.setCameraPreset);

  const [towerName, setTowerName] = useState(() =>
    language === "zh" ? "我的天空卡通大樓" : "My SkyToon Tower",
  );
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

  // Derived tower metrics for postcard & caption
  const towerStats = useMemo(() => {
    const builtFloors = new Set<number>();
    let maxFloor = 0;
    for (const r of rooms) {
      builtFloors.add(r.floor);
      if (r.floor > maxFloor) maxFloor = r.floor;
    }
    for (const l of lifts) {
      for (let f = l.minFloor; f <= l.maxFloor; f++) {
        builtFloors.add(f);
      }
      if (l.maxFloor > maxFloor) maxFloor = l.maxFloor;
    }
    const aboveGroundFloors = Array.from(builtFloors).filter((f) => f >= 0).length;
    const floorsBuilt = Math.max(1, aboveGroundFloors);
    const plotCols = plotBounds.maxCol - plotBounds.minCol + 1;
    const plotRows = plotBounds.maxRow - plotBounds.minRow + 1;
    return {
      floorsBuilt,
      highestFloorLabel: formatFloorLabel(maxFloor),
      plotCols,
      plotRows,
    };
  }, [rooms, lifts, plotBounds]);

  // Grab an initial snapshot right after opening
  const captureNow = useCallback(() => {
    setIsCapturing(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const snap = captureTowerCanvasDataUrl();
        setRawSnapshot(snap);
        setIsCapturing(false);
      });
    });
  }, []);

  useEffect(() => {
    captureNow();
  }, [captureNow]);

  // Full Building Outlook button: disables cutaway, frames iso_right, waits for smooth frame & recaptures
  const handleFullBuildingOutlook = () => {
    setIsCapturing(true);
    setCutawayEnabled(false);
    setCameraPreset("iso_right");
    window.setTimeout(() => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const snap = captureTowerCanvasDataUrl();
          setRawSnapshot(snap);
          setIsCapturing(false);
          playSound("camera_shutter", muted, masterVolume);
        });
      });
    }, 480);
  };

  // Re-compose 1200×675 cartoon postcard whenever snapshot or tower name changes
  useEffect(() => {
    let cancelled = false;
    setIsComposing(true);
    const timer = window.setTimeout(() => {
      void composeSocialPostcardDataUrl({
        snapshotDataUrl: rawSnapshot,
        towerName,
        language,
        stars,
        towerRating: metrics.towerRating,
        floorsBuilt: towerStats.floorsBuilt,
        highestFloorLabel: towerStats.highestFloorLabel,
        plotCols: towerStats.plotCols,
        plotRows: towerStats.plotRows,
        population: metrics.population,
        efficiencyGrade: metrics.efficiencyGrade,
        efficiencyScore: metrics.efficiencyScore,
        netCashflow: metrics.netCashflow,
        year: metrics.year,
        quarter: metrics.quarter,
        season: metrics.season,
      }).then((url) => {
        if (!cancelled) {
          setPostcardUrl(url || null);
          setIsComposing(false);
        }
      });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    rawSnapshot,
    towerName,
    language,
    stars,
    metrics.towerRating,
    metrics.population,
    metrics.efficiencyGrade,
    metrics.efficiencyScore,
    metrics.netCashflow,
    metrics.year,
    metrics.quarter,
    metrics.season,
    towerStats,
  ]);

  const caption = useMemo(
    () =>
      buildSocialShareText({
        towerName,
        language,
        stars,
        towerRating: metrics.towerRating,
        floorsBuilt: towerStats.floorsBuilt,
        plotCols: towerStats.plotCols,
        plotRows: towerStats.plotRows,
        population: metrics.population,
        efficiencyGrade: metrics.efficiencyGrade,
        netCashflow: metrics.netCashflow,
      }),
    [
      towerName,
      language,
      stars,
      metrics.towerRating,
      metrics.population,
      metrics.efficiencyGrade,
      metrics.netCashflow,
      towerStats,
    ],
  );

  // Close on Escape & restore focus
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
      // Fallback textarea copy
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-3 sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t(language, "shareModalTitle")}
        className="toon-panel bg-[#fffdf7] rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden text-slate-800"
      >
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-sky-300 via-indigo-200 to-amber-200 border-b-2 border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white border-2 border-slate-900 flex items-center justify-center shadow-[0_2px_0_#1e293b] shrink-0">
              <Camera className="w-5 h-5 text-indigo-700" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-base sm:text-lg text-slate-950 truncate">
                {t(language, "shareModalTitle")}
              </h2>
              <p className="text-[11px] font-bold text-slate-700 truncate">
                {t(language, "shareModalSubtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white hover:bg-slate-100 text-slate-900 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto">
          {/* Controls Row: Editable Tower Name + Full Building Outlook & Retake */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
            <label className="flex-1 flex flex-col gap-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                {t(language, "shareTowerNameLabel")}
              </span>
              <input
                type="text"
                maxLength={42}
                value={towerName}
                onChange={(e) => setTowerName(e.target.value)}
                placeholder={t(language, "shareTowerNamePlaceholder")}
                className="rounded-xl border-2 border-slate-800 bg-white px-3 py-1.5 text-sm font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
            </label>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleFullBuildingOutlook}
                disabled={isCapturing}
                title={t(language, "shareFullOutlookHint")}
                className="toon-btn rounded-xl px-3 py-2 bg-gradient-to-r from-amber-300 to-yellow-300 hover:brightness-95 text-slate-950 text-xs font-black flex items-center gap-1.5 whitespace-nowrap"
              >
                <Building2 className="w-4 h-4 text-amber-900" />
                <span>{t(language, "shareFullOutlookBtn")}</span>
              </button>
              <button
                type="button"
                onClick={captureNow}
                disabled={isCapturing}
                title={t(language, "shareRecaptureBtn")}
                className="toon-btn rounded-xl px-2.5 py-2 bg-sky-100 hover:bg-sky-200 text-slate-900 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isCapturing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">{t(language, "shareRecaptureBtn")}</span>
              </button>
            </div>
          </div>

          {/* 1200×675 Live Postcard PNG Preview */}
          <div className="relative w-full aspect-video rounded-2xl border-[3px] border-slate-900 bg-sky-100 overflow-hidden shadow-[0_4px_0_#1e293b]">
            {postcardUrl ? (
              <img
                src={postcardUrl}
                alt={towerName || t(language, "gameTitle")}
                className="w-full h-full object-contain bg-sky-200"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-600 font-extrabold text-xs">
                <Sparkles className="w-6 h-6 text-indigo-500 animate-spin" />
                <span>{t(language, "shareRendering")}</span>
              </div>
            )}
            {(isCapturing || isComposing) && postcardUrl && (
              <div className="absolute top-2 right-2 px-2.5 py-1 rounded-xl bg-slate-900/85 text-amber-300 text-[11px] font-extrabold flex items-center gap-1.5">
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span>{t(language, "shareRendering")}</span>
              </div>
            )}
          </div>

          {/* Toast Feedback Banner */}
          {toast && (
            <div
              role="status"
              className={`rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold flex items-center gap-2 ${
                toast.kind === "success"
                  ? "bg-emerald-100 border-emerald-600 text-emerald-950"
                  : "bg-amber-100 border-amber-600 text-amber-950"
              }`}
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>{toast.text}</span>
            </div>
          )}

          {/* Primary Export Buttons: Download PNG, Copy Image, Native Share */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              disabled={!postcardUrl}
              onClick={handleDownloadPng}
              className="toon-btn rounded-xl py-2 px-3 bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>{t(language, "shareDownloadPng")}</span>
            </button>

            <button
              type="button"
              disabled={!postcardUrl}
              onClick={() => void handleCopyImage()}
              className="toon-btn rounded-xl py-2 px-3 bg-sky-300 hover:bg-sky-200 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5"
            >
              <ImageIcon className="w-4 h-4" />
              <span>{t(language, "shareCopyImage")}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyCaption()}
              className="toon-btn rounded-xl py-2 px-3 bg-amber-200 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5"
            >
              <Copy className="w-4 h-4" />
              <span>{t(language, "shareCopyCaption")}</span>
            </button>

            {canNativeShare ? (
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="toon-btn rounded-xl py-2 px-3 bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-black flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-4 h-4" />
                <span>{t(language, "shareNativeBtn")}</span>
              </button>
            ) : (
              <a
                href={xShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="toon-btn rounded-xl py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center justify-center gap-1.5"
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
              className="toon-btn rounded-xl px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold flex items-center gap-1.5"
            >
              <span>𝕏</span>
              <span>{t(language, "shareToX")}</span>
            </a>
            <a
              href={threadsShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="toon-btn rounded-xl px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-extrabold flex items-center gap-1.5"
            >
              <span>@</span>
              <span>{t(language, "shareToThreads")}</span>
            </a>
            <a
              href={fbShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="toon-btn rounded-xl px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold flex items-center gap-1.5"
            >
              <span>f</span>
              <span>{t(language, "shareToFacebook")}</span>
            </a>
          </div>

          {/* Social Caption Preview Box */}
          <div className="bg-slate-50 border-2 border-slate-800/30 rounded-2xl p-2.5 space-y-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wide text-slate-500">
              {t(language, "shareCaptionPreview")}
            </div>
            <p className="text-xs font-bold text-slate-700 whitespace-pre-line leading-relaxed select-text">
              {caption}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
