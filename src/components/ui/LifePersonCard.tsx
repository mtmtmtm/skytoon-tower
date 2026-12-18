"use client";

import { Eye, EyeOff, Heart, Home, Briefcase } from "lucide-react";
import { displayName, findResidentForAgent, getAgentLifeVisual, residentRentBurden, visitorName } from "@/game/life";
import { COMPLAINT_TEXT, PERSONALITY_TEXT, WEEKDAY_TEXT, lt, pick, type LifeTextKey } from "@/game/lifeText";
import { ROOM_DEFS, formatClock, formatFloorLabel } from "@/game/constants";
import type { PersonAgent } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { useLifeFollow } from "./lifeActions";
import { Meter } from "./LifePanel";

const VISUAL_KEY: Record<string, LifeTextKey> = {
  rushing: "lateRushing", moving: "movingIn", takeaway: "takeaway", date: "dateNight", playing: "playing",
};

/** Named-person profile + follow camera control, shown inside the person inspector. */
export function LifePersonCard({ person }: { person: PersonAgent }) {
  const language = useGameStore((s) => s.language);
  const life = useGameStore((s) => s.life);
  const time = useGameStore((s) => Math.floor(s.timeMinutes / 5) * 5);
  const day = useGameStore((s) => s.day);
  const followId = useLifeFollow((s) => s.followId);
  const setFollow = useLifeFollow((s) => s.setFollow);
  const L = (k: LifeTextKey) => lt(language, k);
  const rooms = useGameStore.getState().rooms;
  const resident = life ? findResidentForAgent(life, person) : null;
  const name = resident ? displayName(resident, language) : displayName(visitorName(person.id), language);
  const roomText = (id: string | null) => {
    const r = id ? rooms.find((x) => x.id === id) : undefined;
    return r ? `${language === "zh" ? ROOM_DEFS[r.type].labelZh : ROOM_DEFS[r.type].labelEn} · ${formatFloorLabel(r.floor)}` : null;
  };
  const visual = getAgentLifeVisual(person, time % 1440, day,
    person.homeRoomId ? rooms.find((r) => r.id === person.homeRoomId) : undefined,
    person.destinationRoomId ? rooms.find((r) => r.id === person.destinationRoomId) : undefined, resident);
  const partner = resident?.partnerId ? life.residents.find((r) => r.id === resident.partnerId) : null;
  const following = followId === person.id;

  return (
    <div className="rounded-2xl border border-sky-500/20 bg-sky-50/70 p-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[13px] font-black text-slate-900">{name}</div>
          <div className="text-[10px] font-bold text-slate-500">
            {resident ? pick(language, PERSONALITY_TEXT[resident.personality]) : L("visitor")}
          </div>
        </div>
        <button type="button" onClick={() => setFollow(following ? null : person.id)} aria-pressed={following}
          className={`toon-btn shrink-0 flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold ${following ? "bg-rose-500 text-white" : "bg-slate-900 text-white"}`}>
          {following ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          {following ? L("stopFollow") : L("follow")}
        </button>
      </div>
      {visual && <div className="rounded-xl bg-white/80 px-2 py-1 text-[11px] font-bold text-sky-800">{L(VISUAL_KEY[visual])}</div>}
      {resident && (
        <dl className="grid grid-cols-[auto,1fr] gap-x-2 gap-y-0.5 text-[11px]">
          <dt className="flex items-center gap-1 text-slate-500"><Home className="w-3 h-3" />{L("home")}</dt>
          <dd className="truncate text-right">{roomText(resident.homeRoomId) ?? L("commuter")}</dd>
          <dt className="flex items-center gap-1 text-slate-500"><Briefcase className="w-3 h-3" />{L("work")}</dt>
          <dd className="truncate text-right">{roomText(resident.workRoomId) ?? L("unemployed")}</dd>
          <dt className="flex items-center gap-1 text-slate-500"><Heart className="w-3 h-3" />{L("family")}</dt>
          <dd className="truncate text-right">
            {partner ? `${L("partner")}: ${displayName(partner, language)}` : L("single")}{resident.kids ? ` · ${L("kids")} ${resident.kids}` : ""}
          </dd>
          <dt className="text-slate-500">{L("routine")}</dt>
          <dd className="text-right tabular-nums">{formatClock(resident.workStart)}–{formatClock(resident.workEnd)} · {L("shopsOn")} {pick(language, WEEKDAY_TEXT[resident.shopDay])}</dd>
          {resident.homeRoomId && (<>
            <dt className="text-slate-500">{L("rentBurden")}</dt>
            <dd className="text-right tabular-nums">{Math.round(residentRentBurden(resident, life, rooms) * 100)}%</dd>
          </>)}
          <dt className="text-slate-500">{L("happiness")}</dt>
          <dd className="flex justify-end"><Meter value={resident.happiness} /></dd>
        </dl>
      )}
      {resident && resident.complaints.length > 0 && (
        <div className="text-[11px] font-bold text-rose-700">
          {L("complaints")}: {resident.complaints.map((c) => pick(language, COMPLAINT_TEXT[c])).join(" · ")}
        </div>
      )}
    </div>
  );
}
