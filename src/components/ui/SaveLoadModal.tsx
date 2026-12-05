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
        : { kind: "error", text: t(language, "importError") }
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
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => setShowSaveModal(false)}
    >
      <div
        role="dialog"
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="save-modal-title"
        className="toon-panel bg-[#fffdf7] rounded-3xl w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-300 via-sky-300 to-indigo-300 border-b-2 border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-white border-2 border-slate-800 flex items-center justify-center shadow-[0_2px_0_#1e293b]">
              <HardDrive className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h2
                id="save-modal-title"
                className="font-extrabold text-lg text-slate-950 leading-tight"
              >
                {t(language, "saveModalTitle")}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSaveModal(false)}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white text-slate-900 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-5 pt-3 pb-2 bg-slate-50 border-b-2 border-slate-200 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab("slots");
              setStatusBanner(null);
            }}
            className={`toon-btn rounded-xl px-3.5 py-1.5 text-xs font-extrabold flex items-center gap-1.5 ${
              activeTab === "slots"
                ? "bg-amber-300 text-slate-950"
                : "bg-white text-slate-700 hover:bg-amber-50"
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
            className={`toon-btn rounded-xl px-3.5 py-1.5 text-xs font-extrabold flex items-center gap-1.5 ${
              activeTab === "share"
                ? "bg-sky-300 text-slate-950"
                : "bg-white text-slate-700 hover:bg-sky-50"
            }`}
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{t(language, "saveTabShare")}</span>
          </button>
        </div>

        {/* Status Toast Banner */}
        {statusBanner && (
          <div className="px-5 pt-3">
            <div
              className={`rounded-xl border-2 px-3 py-2 text-xs font-extrabold flex items-center gap-2 ${
                statusBanner.kind === "success"
                  ? "bg-emerald-100 border-emerald-600 text-emerald-950"
                  : "bg-rose-100 border-rose-600 text-rose-950"
              }`}
            >
              {statusBanner.kind === "success" ? (
                <Check className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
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
                    className={`rounded-2xl border-2 border-slate-800 p-3 flex flex-col justify-between gap-2.5 shadow-[0_3px_0_#1e293b] ${
                      isAutosave
                        ? "bg-indigo-50/80"
                        : meta
                          ? "bg-white"
                          : "bg-slate-50/90"
                    }`}
                  >
                    <div className="space-y-2">
                      {/* Slot Header & Editable Name */}
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border border-slate-800 ${
                            isAutosave
                              ? "bg-indigo-500 text-white"
                              : "bg-amber-300 text-slate-950"
                          }`}
                        >
                          {defaultLabel}
                        </span>
                        {meta ? (
                          <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" />
                            {formatSavedTimestamp(language, meta.savedAt)}
                          </span>
                        ) : (
                          <span className="text-[10px] font-extrabold text-slate-400">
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
                          className="w-full rounded-xl border-2 border-slate-300 focus:border-slate-800 bg-white px-2.5 py-1 text-xs font-extrabold text-slate-900 outline-none select-text"
                        />
                      )}

                      {/* Slot Metadata */}
                      {meta ? (
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-white font-extrabold text-[11px] tabular-nums">
                              {language === "zh"
                                ? `${t(language, "dayPrefix")}${meta.day}日`
                                : `${t(language, "dayPrefix")} ${meta.day}`}
                            </span>
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-950 font-extrabold text-[11px] tabular-nums">
                              <Star className="w-3 h-3 fill-amber-400 text-slate-800" />
                              {meta.stars}★
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 border border-emerald-400 text-emerald-950 font-extrabold text-[11px] tabular-nums">
                              <Coins className="w-3 h-3 text-amber-600" />
                              {formatMoney(meta.funds)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 bg-slate-100/80 rounded-lg px-2 py-1">
                            <span className="flex items-center gap-1">
                              <Building2 className="w-3 h-3 text-indigo-600" />
                              {t(language, "slotRoomsLifts")}
                            </span>
                            <span className="font-extrabold text-slate-900 tabular-nums">
                              {meta.roomCount} / {meta.liftCount}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 px-3 py-4 text-center text-[11px] font-bold text-slate-500">
                          {t(language, "slotEmptyHint")}
                        </div>
                      )}
                    </div>

                    {/* Slot Buttons */}
                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() => handleSaveSlot(slotId)}
                        className="toon-btn rounded-xl py-1.5 px-2 bg-emerald-300 hover:bg-emerald-400 text-slate-950 font-extrabold text-[11px] flex items-center justify-center gap-1"
                      >
                        <Save className="w-3 h-3" />
                        <span>{t(language, "saveHere")}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!meta}
                        onClick={() => handleLoadSlot(slotId)}
                        className={`toon-btn rounded-xl py-1.5 px-2 font-extrabold text-[11px] flex items-center justify-center gap-1 ${
                          meta
                            ? "bg-sky-300 hover:bg-sky-400 text-slate-950"
                            : "bg-slate-200 text-slate-400 cursor-not-allowed opacity-70"
                        }`}
                      >
                        <FolderOpen className="w-3 h-3" />
                        <span>{t(language, "loadSlot")}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!meta}
                        onClick={() => handleDeleteSlot(slotId)}
                        className={`toon-btn rounded-xl py-1.5 px-2 font-extrabold text-[11px] flex items-center justify-center gap-1 ${
                          meta
                            ? "bg-rose-400 hover:bg-rose-500 text-white"
                            : "bg-slate-200 text-slate-400 cursor-not-allowed opacity-70"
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
              <section className="bg-sky-50 border-2 border-slate-800 rounded-2xl p-4 space-y-2.5">
                <div>
                  <h3 className="font-extrabold text-sm text-slate-950 flex items-center gap-1.5">
                    <Share2 className="w-4 h-4 text-sky-600" />
                    {t(language, "shareExportTitle")}
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
                    {t(language, "shareExportDesc")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleCopyShareCode}
                    className="toon-btn rounded-xl px-4 py-2 bg-amber-300 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>
                      {copied ? t(language, "copiedShareCode") : t(language, "copyShareCode")}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="toon-btn rounded-xl px-4 py-2 bg-white hover:bg-sky-100 text-slate-900 font-extrabold text-xs flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4 text-indigo-600" />
                    <span>{t(language, "downloadJson")}</span>
                  </button>
                </div>
              </section>

              {/* Import Share Code */}
              <section className="bg-emerald-50 border-2 border-slate-800 rounded-2xl p-4 space-y-2.5">
                <div>
                  <h3 className="font-extrabold text-sm text-slate-950 flex items-center gap-1.5">
                    <Upload className="w-4 h-4 text-emerald-600" />
                    {t(language, "shareImportTitle")}
                  </h3>
                  <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
                    {t(language, "shareImportDesc")}
                  </p>
                </div>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={5}
                  placeholder={t(language, "importPlaceholder")}
                  className="w-full rounded-xl border-2 border-slate-800 bg-white p-2.5 text-[11px] font-mono text-slate-800 outline-none focus:ring-2 focus:ring-emerald-400 select-text resize-y"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleImportJson}
                    className="toon-btn rounded-xl px-4 py-2 bg-emerald-400 hover:bg-emerald-500 text-slate-950 font-extrabold text-xs flex items-center gap-1.5"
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
        <div className="px-5 py-3 border-t-2 border-slate-800 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={() => setShowSaveModal(false)}
            className="toon-btn rounded-xl px-4 py-1.5 bg-white hover:bg-slate-100 text-slate-900 font-extrabold text-xs"
          >
            {t(language, "close")}
          </button>
        </div>
      </div>
    </div>
  );
}
