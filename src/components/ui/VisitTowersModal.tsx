"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Copy,
  Globe2,
  Loader2,
  LogIn,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { formatCompactMoney, t } from "@/game/i18n";
import type { PublicTowerSummary } from "@/lib/publicGallery";
import { useAuthStore } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";

interface VisitTowersModalProps {
  open: boolean;
  onClose: () => void;
}

export function VisitTowersModal({ open, onClose }: VisitTowersModalProps) {
  if (!open) return null;
  return <VisitTowersModalBody onClose={onClose} />;
}

function VisitTowersModalBody({ onClose }: { onClose: () => void }) {
  const language = useGameStore((s) => s.language);
  const exportTowerJson = useGameStore((s) => s.exportTowerJson);
  const enterVisitTower = useGameStore((s) => s.enterVisitTower);
  const visitSession = useGameStore((s) => s.visitSession);
  const user = useAuthStore((s) => s.user);
  const authConfigured = useAuthStore((s) => s.authConfigured);

  const [towers, setTowers] = useState<PublicTowerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [title, setTitle] = useState(() =>
    language === "zh" ? "我的天空卡通大樓" : "My SkyToon Tower",
  );
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/gallery", { cache: "no-store" });
      const data = (await res.json()) as { towers?: PublicTowerSummary[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to load gallery");
      setTowers(data.towers ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load gallery");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleVisit = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/gallery/${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = (await res.json()) as {
        tower?: {
          id: string;
          title: string;
          authorName: string;
          data: Parameters<typeof enterVisitTower>[0]["data"];
        };
        error?: string;
      };
      if (!res.ok || !data.tower) throw new Error(data.error || "Tower not found");
      const ok = enterVisitTower({
        towerId: data.tower.id,
        title: data.tower.title,
        authorName: data.tower.authorName,
        data: data.tower.data,
      });
      if (!ok) throw new Error("Could not load tower");
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("visit", data.tower.id);
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      } catch {
        // ignore
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Visit failed");
    } finally {
      setBusyId(null);
    }
  };

  const handlePublish = async () => {
    if (!user) return;
    setPublishing(true);
    setError(null);
    try {
      const res = await fetch("/api/gallery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ json: exportTowerJson(), title }),
      });
      const data = (await res.json()) as { tower?: PublicTowerSummary; error?: string };
      if (!res.ok || !data.tower) throw new Error(data.error || "Publish failed");
      setToast(t(language, "galleryPublishedToast"));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish failed");
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/gallery/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || "Unpublish failed");
      }
      setToast(t(language, "galleryUnpublishedToast"));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unpublish failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyLink = async (id: string) => {
    try {
      const url = `${window.location.origin}/?visit=${encodeURIComponent(id)}`;
      await navigator.clipboard.writeText(url);
      setToast(t(language, "galleryLinkCopiedToast"));
    } catch {
      setError(t(language, "galleryLinkCopyError"));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gallery-modal-title"
        className="toon-panel animate-studio-in bg-white/94 backdrop-blur-2xl border border-white/70 ring-1 ring-sky-900/10 rounded-3xl w-full max-w-xl max-h-[min(88vh,720px)] overflow-hidden shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-sky-200 via-cyan-100 to-indigo-100 border-b border-slate-900/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/95 border-2 border-slate-900/15 flex items-center justify-center shadow-sm text-sky-700">
              <Globe2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 id="gallery-modal-title" className="font-black text-lg text-slate-950 leading-tight">
                {t(language, "galleryModalTitle")}
              </h2>
              <p className="text-[11px] font-bold text-slate-700/90 truncate">
                {t(language, "galleryModalSubtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, "close")}
            className="toon-btn rounded-xl p-1.5 bg-white/85 hover:bg-white border border-slate-900/10 text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {/* Publish panel */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3 space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              {t(language, "galleryPublishHeader")}
            </div>
            {visitSession ? (
              <p className="text-[12px] font-semibold text-amber-800">
                {t(language, "galleryPublishWhileVisiting")}
              </p>
            ) : user ? (
              <>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value.slice(0, 48))}
                  maxLength={48}
                  placeholder={t(language, "galleryTitlePlaceholder")}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => void handlePublish()}
                  disabled={publishing || !title.trim()}
                  className="toon-btn w-full rounded-xl py-2 px-3 bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {t(language, "galleryPublishBtn")}
                </button>
              </>
            ) : (
              <a
                href={authConfigured ? "/api/auth/google" : undefined}
                aria-disabled={!authConfigured}
                className={`toon-btn w-full rounded-xl py-2 px-3 bg-white border border-slate-300 text-slate-900 text-xs font-black flex items-center justify-center gap-1.5 ${
                  authConfigured ? "" : "opacity-60 pointer-events-none"
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                {t(language, "gallerySignInToPublish")}
              </a>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-300/50 px-3 py-2 text-[12px] font-bold text-rose-900">
              {error}
            </div>
          )}
          {toast && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-300/50 px-3 py-2 text-[12px] font-bold text-emerald-900">
              {toast}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-black uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              {t(language, "galleryBrowseHeader")}
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              className="text-[11px] font-extrabold text-sky-700 hover:underline"
            >
              {t(language, "galleryRefresh")}
            </button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-slate-600 text-xs font-bold">
              <Loader2 className="w-4 h-4 animate-spin" />
              {t(language, "galleryLoading")}
            </div>
          ) : towers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center space-y-1">
              <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-black text-slate-800">{t(language, "galleryEmptyTitle")}</div>
              <div className="text-[12px] font-semibold text-slate-500">
                {t(language, "galleryEmptyHint")}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {towers.map((tower) => {
                const busy = busyId === tower.id;
                return (
                  <div
                    key={tower.id}
                    className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 flex items-center gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-black text-[13px] text-slate-950 truncate">{tower.title}</div>
                      <div className="text-[11px] font-bold text-slate-500 truncate">
                        {tower.authorName} · {t(language, "dayPrefix")} {tower.day} ·{" "}
                        <Star className="w-3 h-3 inline text-amber-500 fill-amber-400" /> {tower.stars} ·{" "}
                        {formatCompactMoney(tower.funds)} · {tower.roomCount} rooms
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title={t(language, "galleryCopyLink")}
                        onClick={() => void handleCopyLink(tower.id)}
                        className="toon-btn rounded-lg p-1.5 bg-slate-100 text-slate-700"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {user?.sub === tower.authorSub && (
                        <button
                          type="button"
                          title={t(language, "galleryUnpublish")}
                          onClick={() => void handleUnpublish(tower.id)}
                          disabled={busy}
                          className="toon-btn rounded-lg p-1.5 bg-rose-50 text-rose-700 disabled:opacity-50"
                        >
                          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleVisit(tower.id)}
                        disabled={busy}
                        className="toon-btn rounded-xl px-2.5 py-1.5 bg-amber-300 hover:bg-amber-200 text-slate-950 text-[11px] font-black disabled:opacity-60"
                      >
                        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : t(language, "galleryVisitBtn")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
