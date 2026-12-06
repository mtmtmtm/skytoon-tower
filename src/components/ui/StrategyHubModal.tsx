"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpDown,
  Check,
  Clock,
  Coins,
  Compass,
  FlaskConical,
  Heart,
  Landmark,
  Megaphone,
  MessageSquare,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { playAwardFanfare, playRelicFanfare, playResearchUnlock } from "@/game/audio";
import { ROOM_DEFS } from "@/game/constants";
import {
  EXPEDITION_SITES,
  MARKETING_CAMPAIGNS,
  RELIC_CATALOG,
  TECH_TREE,
  type CampaignDef,
  type ExpeditionSiteDef,
  type RelicDef,
  type TechDef,
} from "@/game/engagement";
import { formatMoney } from "@/game/i18n";
import {
  computeGuestThoughts,
  computeTowerRating,
  TOWER_AWARDS,
} from "@/game/rctMechanics";
import type {
  ActiveCampaign,
  ActiveExpedition,
  RelicId,
  RelicRarity,
  RoomType,
  TechId,
} from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

type HubTab = "tech" | "museum" | "marketing" | "rating";

const TRACKS: Array<{
  branch: TechDef["branch"];
  titleEn: string;
  titleZh: string;
  hintEn: string;
  hintZh: string;
  icon: typeof ArrowUpDown;
  panel: string;
  iconClass: string;
}> = [
  {
    branch: "transit",
    titleEn: "Transit & Lifts",
    titleZh: "交通與電梯",
    hintEn: "Move more people, with less waiting.",
    hintZh: "讓更多人少等一會兒。",
    icon: ArrowUpDown,
    panel: "bg-sky-50/70 border-sky-500/20",
    iconClass: "text-sky-600",
  },
  {
    branch: "hospitality",
    titleEn: "Hospitality & Comfort",
    titleZh: "款待與舒適",
    hintEn: "Quieter rooms and a warmer welcome.",
    hintZh: "更安靜的客房，更貼心的招待。",
    icon: Heart,
    panel: "bg-rose-50/70 border-rose-500/18",
    iconClass: "text-rose-500",
  },
  {
    branch: "museum",
    titleEn: "Museum & Prestige",
    titleZh: "博物館與聲望",
    hintEn: "Find better relics, and show them off.",
    hintZh: "更快找到文物，也更會炫耀。",
    icon: Landmark,
    panel: "bg-amber-50/75 border-amber-500/20",
    iconClass: "text-amber-600",
  },
];

const RARITY_STYLE: Record<RelicRarity, { pill: string; en: string; zh: string }> = {
  common: { pill: "bg-slate-200 text-slate-700 border-slate-300", en: "Common", zh: "普通" },
  rare: { pill: "bg-sky-100 text-sky-800 border-sky-300", en: "Rare", zh: "稀有" },
  legendary: {
    pill: "bg-amber-100 text-amber-950 border-amber-300",
    en: "Legendary",
    zh: "傳說",
  },
};

const RARITY_RANK: Record<RelicRarity, number> = { legendary: 0, rare: 1, common: 2 };

function formatCountdown(sec: number): string {
  const total = Math.max(0, Math.ceil(sec));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function formatBoost(mult: number): string {
  const pct = Math.round((mult - 1) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}%`;
}

function progressOf(remaining: number, total: number, ready = false): number {
  if (ready || total <= 0) return 1;
  return Math.min(1, Math.max(0, (total - remaining) / total));
}

function venueLabel(type: RoomType, zh: boolean): string {
  const raw = zh ? ROOM_DEFS[type].labelZh : ROOM_DEFS[type].labelEn;
  return raw.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

function ProgressMeter({
  value,
  tone,
  label,
}: {
  value: number;
  tone: "amber" | "rose";
  label: string;
}) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  const fill =
    tone === "amber"
      ? "bg-gradient-to-r from-amber-400 to-yellow-300"
      : "bg-gradient-to-r from-rose-400 to-orange-300";
  return (
    <div
      className="h-1.5 rounded-full bg-slate-200/90 overflow-hidden"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
    >
      <div
        className={`h-full rounded-full ${fill} transition-[width] duration-150 ease-linear`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function StrategyHubModal({
  open,
  onClose,
  initialTab = "tech",
}: {
  open: boolean;
  onClose: () => void;
  initialTab?: HubTab;
}) {
  if (!open) return null;
  return <StrategyHubOpen onClose={onClose} initialTab={initialTab} />;
}

function StrategyHubOpen({
  onClose,
  initialTab,
}: {
  onClose: () => void;
  initialTab: HubTab;
}) {
  const funds = useGameStore((s) => s.funds);
  const language = useGameStore((s) => s.language);
  const muted = useGameStore((s) => s.muted);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const researchPoints = useGameStore((s) => s.researchPoints);
  const unlockedTechs = useGameStore((s) => s.unlockedTechs);
  const relicInventory = useGameStore((s) => s.relicInventory);
  const activeExpedition = useGameStore((s) => s.activeExpedition);
  const activeCampaign = useGameStore((s) => s.activeCampaign);
  const unlockTech = useGameStore((s) => s.unlockTech);
  const launchExpedition = useGameStore((s) => s.launchExpedition);
  const claimExpedition = useGameStore((s) => s.claimExpedition);
  const launchCampaign = useGameStore((s) => s.launchCampaign);
  const earnedAwards = useGameStore((s) => s.earnedAwards);

  const [tab, setTab] = useState<HubTab>(initialTab);
  const [spotlight, setSpotlight] = useState<{ relicId: RelicId; nonce: number } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);
  const knownAwardsRef = useRef<Set<string> | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const zh = language === "zh";

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const next = new Set(earnedAwards ?? []);
    const known = knownAwardsRef.current;
    knownAwardsRef.current = next;
    if (!known) return;
    for (const id of next) {
      if (!known.has(id)) {
        playAwardFanfare(muted, masterVolume);
        return;
      }
    }
  }, [earnedAwards, muted, masterVolume]);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLButtonElement>("[data-active-tab]")?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const buttons = dialogRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
      if (!buttons?.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    if (!spotlight) return;
    spotlightRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const timer = window.setTimeout(() => setSpotlight(null), 7000);
    return () => window.clearTimeout(timer);
  }, [spotlight]);

  const ownedRelics = useMemo(() => {
    const counts = new Map<RelicId, number>();
    for (const item of relicInventory) {
      counts.set(item.relicId, (counts.get(item.relicId) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([relicId, count]) => ({ relic: RELIC_CATALOG[relicId], count }))
      .filter((entry): entry is { relic: RelicDef; count: number } => Boolean(entry.relic))
      .sort(
        (a, b) =>
          RARITY_RANK[a.relic.rarity] - RARITY_RANK[b.relic.rarity] ||
          a.relic.nameEn.localeCompare(b.relic.nameEn),
      );
  }, [relicInventory]);

  const rpShown = Math.floor(researchPoints);
  const tabs: Array<{ id: HubTab; en: string; zh: string; icon: typeof FlaskConical }> = [
    { id: "tech", en: "Tech Lab", zh: "科技", icon: FlaskConical },
    { id: "museum", en: "Museum", zh: "遠征", icon: Compass },
    { id: "marketing", en: "Marketing", zh: "行銷", icon: Megaphone },
    { id: "rating", en: "Rating & Guests", zh: "評價與心聲", icon: Trophy },
  ];

  const handleUnlock = (techId: TechId) => {
    if (unlockTech(techId)) playResearchUnlock(muted, masterVolume);
  };

  const handleClaim = () => {
    const found = claimExpedition();
    if (!found) return;
    setSpotlight({ relicId: found, nonce: Date.now() });
    playRelicFanfare(muted, masterVolume);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-end sm:items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="strategy-hub-title"
        className="animate-studio-in bg-white/92 backdrop-blur-2xl border border-slate-900/10 rounded-3xl shadow-2xl tabular-nums w-full max-w-3xl max-h-[min(92dvh,860px)] flex flex-col overflow-hidden text-slate-800"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 bg-gradient-to-r from-indigo-100/80 via-sky-50/80 to-amber-100/80 border-b border-slate-900/8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/90 border border-slate-900/10 flex items-center justify-center shadow-sm shrink-0">
              <FlaskConical className="w-5 h-5 text-indigo-600" />
            </div>
            <div className="min-w-0">
              <h2 id="strategy-hub-title" className="font-extrabold text-base sm:text-lg text-slate-900 leading-tight truncate">
                {zh ? "科技與博物館" : "Lab & Museum"}
              </h2>
              <p className="text-[11px] font-medium text-slate-600 truncate">
                {zh ? "研究、文物、宣傳，以及訪客的即時心聲。" : "Research, relics, publicity, and what the guests are thinking."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-500/20 px-2 py-1 text-[11px] font-black text-indigo-900">
              <Sparkles className="w-3 h-3" />
              {rpShown} RP
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-500/25 px-2 py-1 text-[11px] font-black text-amber-950">
              <Coins className="w-3 h-3" />
              {formatMoney(funds)}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={zh ? "關閉" : "Close"}
              className="toon-btn rounded-xl p-1.5 bg-white/80 hover:bg-white border border-slate-900/10 text-slate-600 hover:text-slate-950 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-3 sm:px-4 pt-3" role="tablist" aria-label={zh ? "策略分頁" : "Strategy sections"}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-100/80 border border-slate-900/5">
            {tabs.map((item) => {
              const selected = tab === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`strategy-tab-${item.id}`}
                  aria-selected={selected}
                  aria-controls={`strategy-panel-${item.id}`}
                  data-active-tab={selected ? "true" : undefined}
                  onClick={() => setTab(item.id)}
                  title={zh ? item.zh : item.en}
                  className={`rounded-xl px-2 py-1.5 text-[11px] sm:text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    selected
                      ? "bg-white text-slate-950 shadow-sm border border-slate-900/10"
                      : "text-slate-600 hover:text-slate-900 border border-transparent"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{zh ? item.zh : item.en}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-3">
          {tab === "tech" && (
            <div role="tabpanel" id="strategy-panel-tech" aria-labelledby="strategy-tab-tech" className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-[11px] font-bold text-slate-500">
                  {zh ? "研究點與資金" : "Research points & funds"}
                </p>
                <p className="text-[11px] font-black text-indigo-800 sm:hidden">
                  {rpShown} RP
                </p>
              </div>
              {TRACKS.map((track) => {
                const techs = TECH_TREE.filter((tech) => tech.branch === track.branch);
                const Icon = track.icon;
                return (
                  <section key={track.branch} className={`rounded-2xl border p-3 space-y-2 ${track.panel}`}>
                    <div className="flex items-start gap-2">
                      <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${track.iconClass}`} />
                      <div className="min-w-0">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          {zh ? track.titleZh : track.titleEn}
                        </h3>
                        <p className="text-[11px] font-medium text-slate-600">
                          {zh ? track.hintZh : track.hintEn}
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {techs.map((tech) => (
                        <TechCard
                          key={tech.id}
                          tech={tech}
                          zh={zh}
                          unlocked={unlockedTechs.includes(tech.id)}
                          canAfford={funds >= tech.costFunds && researchPoints >= tech.costRp}
                          onUnlock={handleUnlock}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {tab === "museum" && (
            <div role="tabpanel" id="strategy-panel-museum" aria-labelledby="strategy-tab-museum" className="space-y-3">
              <ExpeditionBanner
                expedition={activeExpedition}
                zh={zh}
                onClaim={handleClaim}
              />
              <div className="grid gap-2 sm:grid-cols-2">
                {EXPEDITION_SITES.map((site) => (
                  <SiteCard
                    key={site.id}
                    site={site}
                    zh={zh}
                    busy={activeExpedition !== null}
                    canAfford={funds >= site.costFunds}
                    active={activeExpedition?.siteId === site.id}
                    onLaunch={(siteId) => {
                      launchExpedition(siteId);
                    }}
                  />
                ))}
              </div>
              <section className="rounded-2xl border border-amber-500/20 bg-amber-50/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Landmark className="w-4 h-4 text-amber-600" />
                    {zh ? "館藏文物" : "Owned Relic Collection"}
                  </h3>
                  <span className="text-[10px] font-black text-amber-900">
                    {zh ? `${relicInventory.length} 件` : `${relicInventory.length} owned`}
                  </span>
                </div>
                {ownedRelics.length === 0 ? (
                  <p className="text-[11px] font-medium text-slate-600 rounded-xl border border-dashed border-amber-500/30 bg-white/60 px-3 py-4 text-center">
                    {zh
                      ? "展櫃擦得發亮，可惜裡面還沒有東西。"
                      : "The gallery cases are polished and, regrettably, empty."}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                    {ownedRelics.map(({ relic, count }) => {
                      const fresh = spotlight?.relicId === relic.id;
                      return (
                        <div
                          key={relic.id}
                          ref={fresh ? spotlightRef : undefined}
                          className={`rounded-2xl border bg-white/85 p-2.5 space-y-1.5 ${
                            fresh
                              ? "border-amber-400 ring-2 ring-amber-400 shadow-[0_0_22px_rgba(251,191,36,0.55)]"
                              : "border-slate-900/10"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span
                              className="mt-1 w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: relic.accentColor }}
                            />
                            <span className={`ml-auto rounded-full border px-1.5 py-0.5 text-[9px] font-black ${RARITY_STYLE[relic.rarity].pill}`}>
                              {zh ? RARITY_STYLE[relic.rarity].zh : RARITY_STYLE[relic.rarity].en}
                            </span>
                          </div>
                          <p className="text-xs font-extrabold text-slate-900 leading-tight">
                            {zh ? relic.nameZh : relic.nameEn}
                          </p>
                          <p className="text-[10px] font-medium text-slate-600 leading-snug line-clamp-2">
                            {zh ? relic.descZh : relic.descEn}
                          </p>
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="rounded-full bg-amber-100 text-amber-950 px-1.5 py-0.5 text-[9px] font-black">
                              {zh ? `話題 +${relic.buzz}` : `+${relic.buzz} Buzz`}
                            </span>
                            <span className="rounded-full bg-indigo-100 text-indigo-900 px-1.5 py-0.5 text-[9px] font-black">
                              {zh ? `研究 +${relic.knowledge}` : `+${relic.knowledge} RP`}
                            </span>
                            <span className="rounded-full bg-slate-100 text-slate-700 px-1.5 py-0.5 text-[9px] font-black">
                              ×{count}
                            </span>
                            {fresh && (
                              <span className="rounded-full bg-amber-400 text-slate-950 px-1.5 py-0.5 text-[9px] font-black">
                                {zh ? "新發現" : "New"}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === "marketing" && (
            <div role="tabpanel" id="strategy-panel-marketing" aria-labelledby="strategy-tab-marketing" className="space-y-3">
              <CampaignBanner campaign={activeCampaign} zh={zh} />
              <div className="grid gap-2 sm:grid-cols-2">
                {MARKETING_CAMPAIGNS.map((campaign) => (
                  <CampaignCard
                    key={campaign.id}
                    campaign={campaign}
                    zh={zh}
                    busy={activeCampaign !== null}
                    canAfford={funds >= campaign.costFunds}
                    active={activeCampaign?.id === campaign.id}
                    onLaunch={(campaignId) => {
                      launchCampaign(campaignId);
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {tab === "rating" && (
            <RatingPanel zh={zh} />
          )}
        </div>
      </div>
    </div>
  );
}

function TechCard({
  tech,
  zh,
  unlocked,
  canAfford,
  onUnlock,
}: {
  tech: TechDef;
  zh: boolean;
  unlocked: boolean;
  canAfford: boolean;
  onUnlock: (techId: TechId) => void;
}) {
  const reason = !canAfford
    ? zh
      ? `需要 ${formatMoney(tech.costFunds)} 與 ${tech.costRp} 研究點`
      : `Needs ${formatMoney(tech.costFunds)} and ${tech.costRp} RP`
    : undefined;
  return (
    <article className="rounded-2xl bg-white/85 border border-slate-900/10 p-2.5 flex flex-col gap-1.5 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
          {zh ? tech.nameZh : tech.nameEn}
        </h4>
        {unlocked && (
          <span className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 px-1.5 py-0.5 text-[9px] font-black">
            <Check className="w-3 h-3" />
            {zh ? "已解鎖" : "Unlocked"}
          </span>
        )}
      </div>
      <p className="text-[11px] font-medium text-slate-600 leading-snug">
        {zh ? tech.descZh : tech.descEn}
      </p>
      <span className="self-start rounded-full bg-indigo-50 text-indigo-800 border border-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold">
        {zh ? tech.bonusZh : tech.bonusEn}
      </span>
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <p className="text-[10px] font-black text-slate-700">
          {formatMoney(tech.costFunds)}
          <span className="text-slate-400"> · </span>
          {tech.costRp} RP
        </p>
        {unlocked ? null : (
          <button
            type="button"
            disabled={!canAfford}
            title={reason}
            onClick={() => onUnlock(tech.id)}
            className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-black border ${
              canAfford
                ? "toon-btn cursor-pointer bg-gradient-to-b from-indigo-500 to-indigo-600 text-white border-indigo-700/30"
                : "bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed"
            }`}
          >
            {zh ? "解鎖" : "Unlock"}
          </button>
        )}
      </div>
    </article>
  );
}

function ExpeditionBanner({
  expedition,
  zh,
  onClaim,
}: {
  expedition: ActiveExpedition | null;
  zh: boolean;
  onClaim: () => void;
}) {
  if (!expedition) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-900/15 bg-white/60 px-3 py-3 text-[11px] font-medium text-slate-600">
        {zh
          ? "遠征告示板空空如也。文物不會自己走回來。"
          : "The expedition board is empty. The relics will not dig themselves up."}
      </div>
    );
  }
  const site = EXPEDITION_SITES.find((entry) => entry.id === expedition.siteId);
  const name = site ? (zh ? site.nameZh : site.nameEn) : expedition.siteId;
  const progress = progressOf(expedition.remainingSec, expedition.totalSec, expedition.ready);
  return (
    <div
      className={`rounded-2xl border p-3 space-y-2 ${
        expedition.ready
          ? "bg-amber-50 border-amber-400/50 shadow-[0_0_24px_-8px_rgba(251,191,36,0.8)]"
          : "bg-white/80 border-slate-900/10"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-wide text-amber-800">
            {expedition.ready ? (zh ? "可以領取" : "Ready to claim") : zh ? "遠征進行中" : "Expedition underway"}
          </p>
          <h3 className="text-sm font-extrabold text-slate-900 truncate">{name}</h3>
        </div>
        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/90 border border-slate-900/10 px-2 py-1 text-[11px] font-black text-slate-800">
          <Clock className="w-3 h-3" />
          {expedition.ready ? (zh ? "抵達" : "Arrived") : formatCountdown(expedition.remainingSec)}
        </span>
      </div>
      <ProgressMeter
        value={progress}
        tone="amber"
        label={zh ? "遠征進度" : "Expedition progress"}
      />
      {expedition.ready ? (
        <button
          type="button"
          onClick={onClaim}
          className="toon-btn w-full rounded-2xl px-4 py-2 bg-gradient-to-b from-amber-300 via-yellow-200 to-amber-400 text-slate-950 text-sm font-black shadow-[0_0_22px_rgba(251,191,36,0.7)] cursor-pointer"
        >
          {zh ? "領取發現！" : "Claim Discovery!"}
        </button>
      ) : (
        <p className="text-[11px] font-medium text-slate-600">
          {zh ? "隊伍還在野外。回來時會帶著一只不肯開口的木箱。" : "The team is still out. They will return with a crate that refuses to comment."}
        </p>
      )}
    </div>
  );
}

function SiteCard({
  site,
  zh,
  busy,
  canAfford,
  active,
  onLaunch,
}: {
  site: ExpeditionSiteDef;
  zh: boolean;
  busy: boolean;
  canAfford: boolean;
  active: boolean;
  onLaunch: (siteId: ExpeditionSiteDef["id"]) => void;
}) {
  const enabled = !busy && canAfford;
  const reason = busy
    ? zh
      ? "已有遠征進行中"
      : "An expedition is already underway"
    : !canAfford
      ? zh
        ? "資金不足"
        : "Not enough funds"
      : undefined;
  return (
    <article
      className={`rounded-2xl border bg-white/85 p-3 flex flex-col gap-2 min-w-0 ${
        active ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-900/10"
      }`}
    >
      <div>
        <h3 className="text-sm font-extrabold text-slate-900">{zh ? site.nameZh : site.nameEn}</h3>
        <p className="text-[11px] font-medium text-slate-600 leading-snug">{zh ? site.descZh : site.descEn}</p>
      </div>
      <div className="flex flex-wrap gap-1">
        {site.pool.map((relicId) => {
          const relic = RELIC_CATALOG[relicId];
          return (
            <span
              key={relicId}
              className="inline-flex items-center gap-1 rounded-full bg-slate-50 border border-slate-900/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-700"
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: relic.accentColor }} />
              {zh ? relic.nameZh : relic.nameEn}
            </span>
          );
        })}
      </div>
      <div className="mt-auto flex items-center justify-between gap-2">
        <p className="text-[10px] font-black text-slate-700">
          {formatMoney(site.costFunds)}
          <span className="text-slate-400"> · </span>
          <Clock className="w-3 h-3 inline-block -mt-0.5" /> {formatCountdown(site.durationSec)}
        </p>
        <button
          type="button"
          disabled={!enabled}
          title={reason}
          onClick={() => onLaunch(site.id)}
          className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-black border ${
            enabled
              ? "toon-btn cursor-pointer bg-gradient-to-b from-amber-300 to-amber-400 text-slate-950 border-amber-600/30"
              : "bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed"
          }`}
        >
          {zh ? "出發" : "Launch"}
        </button>
      </div>
    </article>
  );
}

function CampaignBanner({ campaign, zh }: { campaign: ActiveCampaign | null; zh: boolean }) {
  if (!campaign) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-900/15 bg-white/60 px-3 py-3 text-[11px] font-medium text-slate-600">
        {zh
          ? "目前沒有宣傳活動。這棟大樓值得被熱鬧一下。"
          : "No campaign on air. The tower could use a little fuss."}
      </div>
    );
  }
  const def = MARKETING_CAMPAIGNS.find((entry) => entry.id === campaign.id);
  const name = def ? (zh ? def.nameZh : def.nameEn) : campaign.id;
  const progress = progressOf(campaign.remainingSec, campaign.totalSec);
  return (
    <div className="rounded-2xl border border-rose-400/30 bg-rose-50/70 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-wide text-rose-700">
            {zh ? "活動進行中" : "Campaign live"}
          </p>
          <h3 className="text-sm font-extrabold text-slate-900 truncate">{name}</h3>
        </div>
        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/90 border border-slate-900/10 px-2 py-1 text-[11px] font-black text-slate-800">
          <Clock className="w-3 h-3" />
          {formatCountdown(campaign.remainingSec)}
        </span>
      </div>
      <ProgressMeter value={progress} tone="rose" label={zh ? "活動進度" : "Campaign progress"} />
      {def && (
        <div className="flex flex-wrap gap-1">
          <BoostPill label={zh ? "人流" : "Footfall"} value={formatBoost(def.footfallMult)} tone="sky" />
          <BoostPill label={zh ? "營收" : "Revenue"} value={formatBoost(def.revenueMult)} tone="emerald" />
        </div>
      )}
    </div>
  );
}

function BoostPill({ label, value, tone }: { label: string; value: string; tone: "sky" | "emerald" }) {
  const cls =
    tone === "sky"
      ? "bg-sky-100 text-sky-900 border-sky-300"
      : "bg-emerald-100 text-emerald-900 border-emerald-300";
  return (
    <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-black ${cls}`}>
      {label} {value}
    </span>
  );
}

function CampaignCard({
  campaign,
  zh,
  busy,
  canAfford,
  active,
  onLaunch,
}: {
  campaign: CampaignDef;
  zh: boolean;
  busy: boolean;
  canAfford: boolean;
  active: boolean;
  onLaunch: (campaignId: CampaignDef["id"]) => void;
}) {
  const enabled = !busy && canAfford;
  const reason = busy
    ? zh
      ? "已有活動進行中"
      : "A campaign is already on air"
    : !canAfford
      ? zh
        ? "資金不足"
        : "Not enough funds"
      : undefined;
  return (
    <article
      className={`rounded-2xl border bg-white/85 p-3 flex flex-col gap-2 min-w-0 ${
        active ? "border-rose-400 ring-1 ring-rose-300" : "border-slate-900/10"
      }`}
    >
      <div>
        <h3 className="text-sm font-extrabold text-slate-900">{zh ? campaign.nameZh : campaign.nameEn}</h3>
        <p className="text-[11px] font-medium text-slate-600 leading-snug">
          {zh ? campaign.descZh : campaign.descEn}
        </p>
      </div>
      <div className="flex flex-wrap gap-1">
        {campaign.targetTypes.map((type) => (
          <span
            key={type}
            className="rounded-full bg-slate-50 border border-slate-900/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-700"
          >
            {venueLabel(type, zh)}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        <BoostPill label={zh ? "人流" : "Footfall"} value={formatBoost(campaign.footfallMult)} tone="sky" />
        <BoostPill label={zh ? "營收" : "Revenue"} value={formatBoost(campaign.revenueMult)} tone="emerald" />
      </div>
      <div className="mt-auto flex items-center justify-between gap-2">
        <p className="text-[10px] font-black text-slate-700">
          {formatMoney(campaign.costFunds)}
          <span className="text-slate-400"> · </span>
          <Clock className="w-3 h-3 inline-block -mt-0.5" /> {formatCountdown(campaign.durationSec)}
        </p>
        <button
          type="button"
          disabled={!enabled}
          title={reason}
          onClick={() => onLaunch(campaign.id)}
          className={`shrink-0 rounded-xl px-2.5 py-1 text-[11px] font-black border ${
            enabled
              ? "toon-btn cursor-pointer bg-gradient-to-b from-rose-400 to-rose-500 text-white border-rose-700/30"
              : "bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed"
          }`}
        >
          {zh ? "啟動活動" : "Launch Campaign"}
        </button>
      </div>
    </article>
  );
}

const RATING_FACTORS: Array<{
  key: "happiness" | "cleanliness" | "transit" | "scenery" | "reliability";
  en: string;
  zh: string;
  bar: string;
}> = [
  { key: "happiness", en: "Happiness", zh: "幸福", bar: "bg-rose-500" },
  { key: "cleanliness", en: "Cleanliness", zh: "整潔", bar: "bg-sky-500" },
  { key: "transit", en: "Transit", zh: "交通", bar: "bg-indigo-500" },
  { key: "scenery", en: "Scenery", zh: "景觀", bar: "bg-emerald-500" },
  { key: "reliability", en: "Reliability", zh: "可靠", bar: "bg-amber-500" },
];

const SENTIMENT_STYLE = {
  positive: {
    chip: "bg-emerald-100 text-emerald-900 border-emerald-300",
    en: "Positive",
    zh: "好評",
  },
  neutral: {
    chip: "bg-slate-100 text-slate-800 border-slate-300",
    en: "Neutral",
    zh: "平淡",
  },
  negative: {
    chip: "bg-rose-100 text-rose-900 border-rose-300",
    en: "Negative",
    zh: "抱怨",
  },
} as const;

function ratingBand(rating: number): { text: string; bar: string; shell: string; en: string; zh: string } {
  if (rating >= 700) {
    return {
      text: "text-emerald-800",
      bar: "bg-gradient-to-r from-emerald-500 to-emerald-300",
      shell: "border-emerald-400/45 bg-emerald-50/70",
      en: "Beloved",
      zh: "備受喜愛",
    };
  }
  if (rating >= 450) {
    return {
      text: "text-amber-800",
      bar: "bg-gradient-to-r from-amber-400 to-yellow-300",
      shell: "border-amber-400/50 bg-amber-50/70",
      en: "Fair",
      zh: "普通",
    };
  }
  return {
    text: "text-rose-800",
    bar: "bg-gradient-to-r from-rose-500 to-orange-300",
    shell: "border-rose-400/45 bg-rose-50/70",
    en: "Poor",
    zh: "不佳",
  };
}

function boundedPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function rewardBadge(amount: number): string {
  if (!Number.isFinite(amount)) return formatMoney(0);
  if (amount < 0) return formatMoney(amount);
  return `+${formatMoney(amount)}`;
}

function RatingPanel({ zh }: { zh: boolean }) {
  const rooms = useGameStore((s) => s.rooms);
  const lifts = useGameStore((s) => s.lifts);
  const people = useGameStore((s) => s.people);
  const metrics = useGameStore((s) => s.metrics);
  const earnedAwards = useGameStore((s) => s.earnedAwards);
  const storedRating = useGameStore((s) => s.towerRatingScore);

  const live = useMemo(
    () => ({
      rating: computeTowerRating(rooms, lifts, people, metrics),
      thoughts: computeGuestThoughts(rooms, lifts, people, metrics),
    }),
    [rooms, lifts, people, metrics],
  );

  const ratingRaw = Number.isFinite(live.rating.rating) ? live.rating.rating : storedRating;
  const rating = Math.min(999, Math.max(0, Number.isFinite(ratingRaw) ? ratingRaw : 0));
  const shownRating = Math.round(rating);
  const band = ratingBand(shownRating);
  const meterPct = Math.round((rating / 999) * 100);
  const earned = new Set(earnedAwards ?? []);
  const earnedCount = TOWER_AWARDS.filter((award) => earned.has(award.id)).length;
  const factorScores = RATING_FACTORS.map((factor) => live.rating.breakdown[factor.key]);

  return (
    <div role="tabpanel" id="strategy-panel-rating" aria-labelledby="strategy-tab-rating" className="space-y-3">
      <section className={`rounded-2xl border p-3 sm:p-4 space-y-3 ${band.shell}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-wide text-slate-600">
              {zh ? "大樓評價" : "Tower Rating"}
            </p>
            <p className={`font-black tabular-nums leading-none ${band.text}`}>
              <span className="text-4xl sm:text-5xl">{shownRating}</span>
              <span className="text-lg sm:text-xl text-slate-500"> / 999</span>
            </p>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <span className={`inline-flex items-center gap-1 rounded-full border border-slate-900/10 bg-white/90 px-2 py-1 text-[10px] font-black ${band.text}`}>
              <Trophy className="w-3.5 h-3.5" />
              {zh ? band.zh : band.en}
            </span>
            <span className="text-[10px] font-black text-slate-700 tabular-nums">
              {zh ? `大樓內 ${metrics.population}` : `${metrics.population} in the tower`}
            </span>
          </div>
        </div>
        <div
          className="h-2.5 rounded-full bg-white/80 border border-slate-900/10 overflow-hidden"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={999}
          aria-valuenow={shownRating}
          aria-label={zh ? "大樓評價" : "Tower rating"}
        >
          <div
            className={`h-full rounded-full ${band.bar} motion-reduce:transition-none transition-[width] duration-150 ease-linear`}
            style={{ width: `${meterPct}%` }}
          />
        </div>
        <ul className="space-y-1.5" aria-label={zh ? "評價細項" : "Rating factors"}>
          {RATING_FACTORS.map((factor, index) => {
            const value = factorScores[index] ?? 0;
            const pct = boundedPercent(value);
            const label = zh ? factor.zh : factor.en;
            return (
              <li key={factor.key} className="flex items-center gap-2">
                <span className="w-[4.5rem] shrink-0 text-[10px] font-black text-slate-700 truncate">{label}</span>
                <div
                  className="flex-1 h-1.5 rounded-full bg-white/80 border border-slate-900/10 overflow-hidden"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(pct)}
                  aria-label={label}
                >
                  <div
                    className={`h-full rounded-full ${factor.bar} motion-reduce:transition-none transition-[width] duration-150 ease-linear`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-8 text-right text-[10px] font-black tabular-nums text-slate-800">
                  {Math.round(value)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-2xl border border-slate-900/10 bg-white/75 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <MessageSquare className="w-4 h-4 text-sky-600" />
            {zh ? "訪客心聲" : "Live Guest Thoughts"}
          </h3>
          <span className="text-[10px] font-black text-slate-600 tabular-nums">
            {zh ? `${live.thoughts.length} 則` : `${live.thoughts.length} live`}
          </span>
        </div>
        {live.thoughts.length === 0 ? (
          <p className="text-[11px] font-medium text-slate-600 rounded-xl border border-dashed border-slate-900/15 bg-white/70 px-3 py-4 text-center">
            {zh
              ? "大廳暫時安靜。還沒有人形成意見——再給他們一分鐘，他們一向很有想法。"
              : "The lobby is quiet. Nobody has formed an opinion yet — give them a minute. They always do."}
          </p>
        ) : (
          <ol className="space-y-1.5">
            {live.thoughts.map((thought, index) => {
              const tone = SENTIMENT_STYLE[thought.sentiment] ?? SENTIMENT_STYLE.neutral;
              return (
                <li
                  key={`${thought.id}-${index}`}
                  className="flex items-start gap-2 rounded-xl border border-slate-900/8 bg-white/90 px-2.5 py-2"
                >
                  <span className="w-4 shrink-0 pt-0.5 text-[10px] font-black tabular-nums text-slate-400">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] sm:text-xs font-bold text-slate-900 leading-snug">
                      {zh ? thought.textZh : thought.textEn}
                    </p>
                    <span className={`inline-flex rounded-full border px-1.5 py-0.5 text-[9px] font-black ${tone.chip}`}>
                      {zh ? tone.zh : tone.en}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-slate-900 text-white px-1.5 py-0.5 text-[10px] font-black tabular-nums">
                    ×{thought.count}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="rounded-2xl border border-amber-500/25 bg-amber-50/40 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-600" />
            {zh ? "大樓獎盃" : "Tower Awards"}
          </h3>
          <span className="text-[10px] font-black text-amber-950 tabular-nums">
            {earnedCount}/{TOWER_AWARDS.length}
          </span>
        </div>
        {TOWER_AWARDS.length === 0 ? (
          <p className="text-[11px] font-medium text-slate-600 rounded-xl border border-dashed border-amber-500/30 bg-white/70 px-3 py-4 text-center">
            {zh ? "獎盃櫃擦得發亮，正等著第一座獎盃。" : "The trophy case is polished and waiting."}
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {TOWER_AWARDS.map((award) => {
              const lit = earned.has(award.id);
              return (
                <article
                  key={award.id}
                  className={`rounded-2xl border p-3 space-y-1.5 min-w-0 ${
                    lit
                      ? "bg-gradient-to-br from-amber-50 via-yellow-50 to-emerald-50 border-amber-400/80 ring-1 ring-emerald-400/70 shadow-[0_0_22px_-8px_rgba(251,191,36,0.95)]"
                      : "bg-white/60 border-dashed border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight flex items-start gap-1.5">
                      <Trophy className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${lit ? "text-amber-500" : "text-slate-300"}`} />
                      <span>{zh ? award.nameZh : award.nameEn}</span>
                    </h4>
                    {lit && (
                      <span className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-emerald-600 text-white px-1.5 py-0.5 text-[9px] font-black">
                        <Check className="w-3 h-3" />
                        {zh ? "已獲得" : "Earned"}
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                      lit
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-700 border border-slate-200"
                    }`}
                  >
                    {rewardBadge(award.reward)}
                  </span>
                  <p className="text-[11px] font-medium text-slate-700 leading-snug">
                    {!lit && (
                      <span className="block text-[10px] font-black uppercase tracking-wide text-slate-500 mb-0.5">
                        {zh ? "條件" : "Criteria"}
                      </span>
                    )}
                    {zh ? award.descZh : award.descEn}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
