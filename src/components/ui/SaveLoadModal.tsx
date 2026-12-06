"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  Clock,
  Coins,
  Copy,
  Download,
  FolderOpen,
  HardDrive,
  Save,
  Share2,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { formatMoney, t } from "@/game/i18n";
import { deleteTowerSlot, listSaveSlots, SAVE_SLOTS } from "@/game/storage";
import type { Language, SaveSlotMeta } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

function getDefaultSlotLabel(lang: Language, slotId: string): string {
  switch (slotId) {
    case "slot-1":
      return t(lang, "slot1Name");
    case "slot-2":
      return t(lang, "slot2Name");
    case "slot-3":
      return t(lang, "slot3Name");
    case "autosave":
      return t(lang, "slotAutosaveName");
    default:
      return slotId;
  }
}

function formatSavedTimestamp(lang: Language, savedAt: number): string {
  try {
    return new Date(savedAt).toLocaleString(lang === "zh" ? "zh-TW" : "en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function SaveLoadModal() {
  const showSaveModal = useGameStore((s) => s.showSaveModal);
  if (!showSaveModal) return null;
  return <SaveLoadModalBody />;
}

function SaveLoadModalBody() {
  const language = useGameStore((s) => s.language);
  const day = useGameStore((s) => s.day);
  const setShowSaveModal = useGameStore((s) => s.setShowSaveModal);
  const saveToLocalStorage = useGameStore((s) => s.saveToLocalStorage);
  const loadFromLocalStorage = useGameStore((s) => s.loadFromLocalStorage);
  const exportTowerJson = useGameStore((s) => s.exportTowerJson);
  const importTowerJson = useGameStore((s) => s.importTowerJson);

  const [activeTab, setActiveTab] = useState<"slots" | "share">("slots");
  const [slots, setSlots] = useState<SaveSlotMeta[]>([]);
  const [slotNames, setSlotNames] = useState<Record<string, string>>({});
  const [statusBanner, setStatusBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  const refreshSlots = useCallback(() => {
    try {
      const metas = listSaveSlots();
      setSlots(metas);
      setSlotNames((prev) => {
        const next = { ...prev };
        for (const meta of metas) {
          if (meta.name && !next[meta.slotId]) {
            next[meta.slotId] = meta.name;
          }
        }
        return next;
      });
    } catch {
      setSlots([]);
    }
  }, []);

  useEffect(() => {
    refreshSlots();
  }, [refreshSlots]);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowSaveModal(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [setShowSaveModal]);

  const handleSaveSlot = (slotId: string) => {
    const customName = slotNames[slotId]?.trim();
    const label = customName || getDefaultSlotLabel(language, slotId);
    const ok = saveToLocalStorage(slotId, label);
    refreshSlots();
    setStatusBanner(
      ok
        ? { kind: "success", text: `${t(language, "saveSuccessToast")} (${label})` }
        : { kind: "error", text: t(language, "importError") },
    );
  };

  const handleLoadSlot = (slotId: string) => {
    const ok = loadFromLocalStorage(slotId);
    if (ok) {
      setShowSaveModal(false);
    } else {
      setStatusBanner({ kind: "error", text: t(language, "importError") });
    }
  };

  const handleDeleteSlot = (slotId: string) => {
    deleteTowerSlot(slotId);
    setSlotNames((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    refreshSlots();
    setStatusBanner({ kind: "success", text: t(language, "deleteSuccessToast") });
  };

  const handleCopyShareCode = async () => {
    const json = exportTowerJson();
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      setStatusBanner({ kind: "success", text: t(language, "copiedShareCode") });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setImportText(json);
      setStatusBanner({ kind: "success", text: t(language, "copiedShareCode") });
    }
  };

  const handleDownloadJson = () => {
    const json = exportTowerJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `skytoon-tower-day-${day}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = () => {
    const trimmed = importText.trim();
    if (!trimmed) {
      setStatusBanner({ kind: "error", text: t(language, "importError") });
      return;
    }
    const ok = importTowerJson(trimmed);
    if (ok) {
      setImportText("");
      setStatusBanner({ kind: "success", text: t(language, "importSuccess") });
      setShowSaveModal(false);
    } else {
      setStatusBanner({ kind: "error", text: t(language, "importError") });
    }
  };

  const metaBySlot = new Map(slots.map((m) => [m.slotId, m]));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4"
      onClick={() => setShowSaveModal(false)}
    >
      <div
        role="dialog"
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="save-modal-title"
        className="toon-panel animate-studio-in bg-white/88 backdrop-blur-2xl border border-white/60 ring-1 ring-slate-900/10 rounded-3xl w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-100/75 via-sky-50/80 to-indigo-100/75 border-b border-slate-900/8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/90 border border-slate-900/10 flex items-center justify-center shadow-sm">
              <HardDrive className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h2
                id="save-modal-title"
                className="font-extrabold text-lg text-slate-900 leading-tight"
              >
                {t(language, "saveModalTitle")}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSaveModal(false)}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white/80 hover:bg-white border border-slate-900/10 text-slate-600 hover:text-slate-950 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="px-5 py-2.5 bg-slate-900/[0.025] border-b border-slate-900/8 flex items-center">
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-900/6 border border-slate-900/6">
            <button
              type="button"
              onClick={() => {
                setActiveTab("slots");
                setStatusBanner(null);
              }}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === "slots"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-transparent text-slate-600 hover:bg-white/75 hover:text-slate-900"
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{t(language, "saveTabSlots")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("share");
                setStatusBanner(null);
              }}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === "share"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-transparent text-slate-600 hover:bg-white/75 hover:text-slate-900"
              }`}
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t(language, "saveTabShare")}</span>
            </button>
          </div>
        </div>

        {/* Status Toast Banner */}
        {statusBanner && (
          <div className="px-5 pt-3">
            <div
              className={`rounded-2xl border px-3.5 py-2 text-xs font-bold flex items-center gap-2 ${
                statusBanner.kind === "success"
                  ? "bg-emerald-50/90 border-emerald-500/25 text-emerald-900"
                  : "bg-rose-50/90 border-rose-500/25 text-rose-900"
              }`}
            >
              {statusBanner.kind === "success" ? (
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{statusBanner.text}</span>
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-3 text-xs text-slate-800">
          {activeTab === "slots" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SAVE_SLOTS.map((slotId) => {
                const meta = metaBySlot.get(slotId);
                const isAutosave = slotId === "autosave";
                const defaultLabel = getDefaultSlotLabel(language, slotId);
                const inputVal = slotNames[slotId] ?? meta?.name ?? defaultLabel;

                return (
                  <div
                    key={slotId}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-shadow hover:shadow-md ${
                      isAutosave
                        ? "bg-indigo-50/60 border-indigo-500/20"
                        : meta
                          ? "bg-white/80 border-slate-900/10"
                          : "bg-slate-900/[0.03] border-slate-900/8"
                    }`}
                  >
                    <div className="space-y-2.5">
                      {/* Slot Header & Timestamp */}
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            isAutosave
                              ? "bg-indigo-600 text-white"
                              : "bg-amber-500/15 border border-amber-500/30 text-amber-950"
                          }`}
                        >
                          {defaultLabel}
                        </span>
                        {meta ? (
                          <span className="text-[10px] font-semibold text-slate-500 flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" />
                            {formatSavedTimestamp(language, meta.savedAt)}
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-400">
                            {t(language, "slotEmpty")}
                          </span>
                        )}
                      </div>

                      {!isAutosave && (
                        <input
                          type="text"
                          value={inputVal}
                          onChange={(e) =>
                            setSlotNames((prev) => ({ ...prev, [slotId]: e.target.value }))
                          }
                          placeholder={t(language, "slotNamePlaceholder")}
                          maxLength={32}
                          className="w-full rounded-xl border border-slate-900/12 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-900 outline-none select-text transition-all"
                        />
                      )}

                      {/* Slot Metadata */}
                      {meta ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white font-bold text-[10.5px] tabular-nums">
                              {language === "zh"
                                ? `${t(language, "dayPrefix")}${meta.day}日`
                                : `${t(language, "dayPrefix")} ${meta.day}`}
                            </span>
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/25 text-amber-900 font-bold text-[10.5px] tabular-nums">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                              {meta.stars}★
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-emerald-900 font-bold text-[10.5px] tabular-nums">
                              <Coins className="w-3 h-3 text-amber-500" />
                              {formatMoney(meta.funds)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 bg-slate-900/[0.04] rounded-xl px-2.5 py-1.5">
                            <span className="flex items-center gap-1.5">
                              <Building2 className="w-3 h-3 text-indigo-500" />
                              {t(language, "slotRoomsLifts")}
                            </span>
                            <span className="font-extrabold text-slate-900 tabular-nums">
                              {meta.roomCount} / {meta.liftCount}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-slate-900/15 bg-white/50 px-3 py-4 text-center text-[11px] font-medium text-slate-500">
                          {t(language, "slotEmptyHint")}
                        </div>
                      )}
                    </div>

                    {/* Slot Action Buttons */}
                    <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-slate-900/8">
                      <button
                        type="button"
                        onClick={() => handleSaveSlot(slotId)}
                        className="toon-btn rounded-xl py-1.5 px-2 bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-white font-bold text-[11px] flex items-center justify-center gap-1 shadow-xs cursor-pointer"
                      >
                        <Save className="w-3 h-3" />
                        <span>{t(language, "saveHere")}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!meta}
                        onClick={() => handleLoadSlot(slotId)}
                        className={`toon-btn rounded-xl py-1.5 px-2 font-bold text-[11px] flex items-center justify-center gap-1 ${
                          meta
                            ? "bg-gradient-to-b from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white shadow-xs cursor-pointer"
                            : "bg-slate-900/6 text-slate-400 cursor-not-allowed opacity-65"
                        }`}
                      >
                        <FolderOpen className="w-3 h-3" />
                        <span>{t(language, "loadSlot")}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!meta}
                        onClick={() => handleDeleteSlot(slotId)}
                        className={`toon-btn rounded-xl py-1.5 px-2 font-bold text-[11px] flex items-center justify-center gap-1 ${
                          meta
                            ? "bg-rose-500/12 hover:bg-rose-500 hover:text-white border border-rose-500/25 text-rose-700 cursor-pointer"
                            : "bg-slate-900/6 text-slate-400 cursor-not-allowed opacity-65"
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{t(language, "deleteSlot")}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Export Share Code & .json Download */}
              <section className="bg-sky-50/60 border border-sky-500/20 rounded-2xl p-4 space-y-3">
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                    <Share2 className="w-4 h-4 text-sky-600" />
                    {t(language, "shareExportTitle")}
                  </h3>
                  <p className="text-[11px] font-medium text-slate-600 mt-0.5">
                    {t(language, "shareExportDesc")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleCopyShareCode}
                    className="toon-btn rounded-xl px-4 py-2 bg-gradient-to-b from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>
                      {copied ? t(language, "copiedShareCode") : t(language, "copyShareCode")}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="toon-btn rounded-xl px-4 py-2 bg-white/85 hover:bg-white border border-slate-900/10 text-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-indigo-600" />
                    <span>{t(language, "downloadJson")}</span>
                  </button>
                </div>
              </section>

              {/* Import Share Code */}
              <section className="bg-emerald-50/55 border border-emerald-500/20 rounded-2xl p-4 space-y-3">
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                    <Upload className="w-4 h-4 text-emerald-600" />
                    {t(language, "shareImportTitle")}
                  </h3>
                  <p className="text-[11px] font-medium text-slate-600 mt-0.5">
                    {t(language, "shareImportDesc")}
                  </p>
                </div>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={5}
                  placeholder={t(language, "importPlaceholder")}
                  className="w-full rounded-2xl border border-slate-900/12 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 bg-white/90 p-3 text-[11px] font-mono text-slate-800 outline-none select-text resize-y transition-all"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleImportJson}
                    className="toon-btn rounded-xl px-4 py-2 bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{t(language, "importTowerBtn")}</span>
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-900/8 bg-white/60 flex justify-end">
          <button
            type="button"
            onClick={() => setShowSaveModal(false)}
            className="toon-btn rounded-xl px-4 py-1.5 bg-white/85 hover:bg-white border border-slate-900/10 text-slate-800 font-bold text-xs cursor-pointer"
          >
            {t(language, "close")}
          </button>
        </div>
      </div>
    </div>
  );
}
