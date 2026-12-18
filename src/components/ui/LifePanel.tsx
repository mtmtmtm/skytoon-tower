"use client";

import { useState, type ReactNode } from "react";
import { Banknote, Briefcase, HardHat, Heart, Home, Star, TrendingDown, TrendingUp, Users } from "lucide-react";
import {
  LOAN_AMOUNTS, REFINANCE_FEE_PCT, STAFF_HIRE_FEE, STAFF_MAX, TENANT_PROFILES,
  acceptLeaseOffer, averageReviewStars, changeStaff, creditLimit, displayName, isStaffOnDuty,
  loanDailyInterest, marketRatePct, refinanceLoan, repayLoan, respondRenewal, setShift, staffWagePerDay,
  takeLoan, totalDebt, type ComplaintKind, type ShiftPattern, type StaffRoleKey,
} from "@/game/life";
import {
  COMPLAINT_TEXT, PERSONALITY_TEXT, PHASE_TEXT, REQUIREMENT_TEXT, SHIFT_TEXT, STAFF_TEXT, TENANT_TEXT,
  lt, pick, type LifeTextKey,
} from "@/game/lifeText";
import { ROOM_DEFS, formatFloorLabel } from "@/game/constants";
import { formatMoney } from "@/game/i18n";
import { useGameStore } from "@/store/useGameStore";
import { runLifeAction, useLifeFollow } from "./lifeActions";

type Tab = "people" | "leasing" | "finance" | "staff";
const btn = "rounded-xl px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400";
const card = "rounded-2xl border border-slate-200 bg-white p-4";

export function LifePanel({ onClose }: { onClose: () => void }) {
  const language = useGameStore((s) => s.language);
  const life = useGameStore((s) => s.life);
  const funds = useGameStore((s) => Math.floor(s.funds));
  const hour = useGameStore((s) => Math.floor((s.timeMinutes % 1440) / 60));
  const [tab, setTab] = useState<Tab>("people");
  const [message, setMessage] = useState<{ key: LifeTextKey; ok: boolean } | null>(null);
  const L = (k: LifeTextKey) => lt(language, k);
  const rooms = useGameStore.getState().rooms;
  const roomLabel = (id: string | null) => {
    const r = id ? rooms.find((x) => x.id === id) : undefined;
    return r ? `${language === "zh" ? ROOM_DEFS[r.type].labelZh : ROOM_DEFS[r.type].labelEn} · ${formatFloorLabel(r.floor)}` : "—";
  };
  const act = (fn: Parameters<typeof runLifeAction>[0]) => {
    const err = runLifeAction(fn);
    setMessage(err ? { key: err, ok: false } : null);
  };

  const tabs: Array<{ id: Tab; label: string; badge?: number }> = [
    { id: "people", label: L("tabPeople") },
    { id: "leasing", label: L("tabLeasing"), badge: life.offers.length + life.leases.filter((l) => l.renewalPremium !== null).length },
    { id: "finance", label: L("tabFinance") },
    { id: "staff", label: L("tabStaff") },
  ];

  return (
    <div className="space-y-4 text-sm text-slate-800">
      <EconomyBanner language={language} />
      <div role="tablist" className="flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`${btn} ${tab === t.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
            {t.label}{t.badge ? <span className="ml-1.5 rounded-full bg-amber-400 px-1.5 text-[10px] text-slate-900">{t.badge}</span> : null}
          </button>
        ))}
      </div>
      {message && (
        <div role="status" className={`rounded-xl px-3 py-2 text-xs font-bold ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>
          {L(message.key)}
        </div>
      )}

      {tab === "people" && <PeopleTab language={language} roomLabel={roomLabel} onClose={onClose} />}

      {tab === "leasing" && (
        <div className="space-y-3">
          <section className={card}>
            <h4 className="flex items-center gap-2 font-extrabold"><Briefcase size={17} className="text-indigo-600" />{L("offers")}</h4>
            {life.offers.length === 0 ? <p className="mt-1.5 text-xs text-slate-500">{L("noOffers")}</p> : (
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {life.offers.map((o) => (
                  <div key={o.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div className="font-extrabold text-slate-900">{pick(language, TENANT_TEXT[o.tenant])}</div>
                    <div className="text-[11px] text-slate-500">{roomLabel(o.roomId)}</div>
                    <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-0.5">
                      <dt className="text-slate-500">{L("premium")}</dt><dd className="text-right font-bold tabular-nums">{formatMoney(o.premium)}{L("perDay")}</dd>
                      <dt className="text-slate-500">{L("term")}</dt><dd className="text-right tabular-nums">{o.termDays} {L("days")}</dd>
                      <dt className="text-slate-500">{L("minTraffic")}</dt><dd className="text-right tabular-nums">{o.minFootfall}</dd>
                      <dt className="text-slate-500">{L("deposit")}</dt><dd className="text-right tabular-nums">{formatMoney(o.deposit)}</dd>
                      <dt className="text-slate-500">{L("requirement")}</dt><dd className="text-right">{pick(language, REQUIREMENT_TEXT[o.requirement])}</dd>
                      <dt className="text-slate-500">{L("defaultRisk")}</dt><dd className="text-right">{Math.round(TENANT_PROFILES[o.tenant].risk * 100)}%</dd>
                    </dl>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-400">{L("expires")} {o.expiresDay}</span>
                      <button type="button" className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}
                        onClick={() => act((s, l) => acceptLeaseOffer(s, l, o.id))}>{L("accept")}</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className={card}>
            <h4 className="font-extrabold">{L("activeLeases")}</h4>
            {life.leases.length === 0 ? <p className="mt-1.5 text-xs text-slate-500">{L("noLeases")}</p> : (
              <ul className="mt-2 divide-y divide-slate-100">
                {life.leases.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold">{pick(language, TENANT_TEXT[l.tenant])} · {roomLabel(l.roomId)}</div>
                      <div className="text-slate-500">
                        {formatMoney(l.premium)}{L("perDay")} · {pick(language, REQUIREMENT_TEXT[l.requirement])} · {L("endsDay")} {l.endDay}
                        {" · "}{L("strikes")} {l.strikes}/3 · {L("missed")} {l.missedPayments}/3
                      </div>
                    </div>
                    {l.renewalPremium !== null && (
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-amber-700">{L("renewalDue")}: {formatMoney(l.renewalPremium)}{L("perDay")}</span>
                        <button type="button" className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`} onClick={() => act((s, lf) => respondRenewal(s, lf, l.id, true))}>{L("renew")}</button>
                        <button type="button" className={`${btn} bg-slate-200 hover:bg-slate-300`} onClick={() => act((s, lf) => respondRenewal(s, lf, l.id, false))}>{L("decline")}</button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {tab === "finance" && (() => {
        const rate = marketRatePct(life.economy);
        const limit = creditLimit(rooms, life.economy);
        const debt = totalDebt(life);
        return (
          <div className="space-y-3">
            <section className={card}>
              <h4 className="flex items-center gap-2 font-extrabold"><Banknote size={17} className="text-emerald-600" />{L("loans")}</h4>
              <p className="mt-1 text-xs text-slate-500">{L("marketRate")}: <b>{rate}%</b> · {L("creditLimit")}: <b>{formatMoney(limit)}</b> · {formatMoney(debt)}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {LOAN_AMOUNTS.map((amt) => (
                  <button key={amt} type="button" disabled={debt + amt > limit || life.loans.length >= 6}
                    className={`${btn} bg-slate-900 text-white hover:bg-indigo-800`} onClick={() => act((s, l) => takeLoan(s, l, amt))}>
                    {L("borrow")} {formatMoney(amt)}
                  </button>
                ))}
              </div>
              {life.loans.length === 0 ? <p className="mt-2 text-xs text-slate-500">{L("noLoans")}</p> : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {life.loans.map((loan) => {
                    const fee = Math.round((loan.balance * REFINANCE_FEE_PCT) / 100);
                    const part = Math.min(loan.balance, 10_000);
                    return (
                      <li key={loan.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                        <span className="tabular-nums"><b>{formatMoney(loan.balance)}</b> · {L("rate")} {loan.ratePct}% · {L("interestPerDay")} {formatMoney(loanDailyInterest(loan))}</span>
                        <span className="flex gap-1.5">
                          <button type="button" disabled={funds < part} className={`${btn} bg-slate-200 hover:bg-slate-300`} onClick={() => act((s, l) => repayLoan(s, l, loan.id, part))}>{L("repay")} {formatMoney(part)}</button>
                          <button type="button" disabled={funds < loan.balance} className={`${btn} bg-slate-200 hover:bg-slate-300`} onClick={() => act((s, l) => repayLoan(s, l, loan.id, loan.balance))}>{L("repay")} 100%</button>
                          <button type="button" disabled={rate >= loan.ratePct || funds < fee} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`} onClick={() => act((s, l) => refinanceLoan(s, l, loan.id))}>
                            {L("refinance")} → {rate}% ({L("refiFee")} {formatMoney(fee)})
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            <EventLog language={language} />
          </div>
        );
      })()}

      {tab === "staff" && (
        <div className="space-y-3">
          <section className={card}>
            <h4 className="flex items-center gap-2 font-extrabold"><HardHat size={17} className="text-amber-600" />{L("staffTitle")}</h4>
            <p className="mt-1 text-xs text-slate-500">
              {L("wagesPerDay")}: <b>{formatMoney(staffWagePerDay(life.staff, life.economy.inflation))}</b> ·{" "}
              {isStaffOnDuty(life.staff.shift, hour) ? <span className="font-bold text-emerald-700">{L("onDuty")}</span> : <span className="text-slate-500">{L("offDuty")}</span>}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-bold">{L("shift")}:</span>
              {(["day", "night", "round_the_clock"] as ShiftPattern[]).map((sh) => (
                <button key={sh} type="button" aria-pressed={life.staff.shift === sh}
                  className={`${btn} ${life.staff.shift === sh ? "bg-amber-500 text-slate-950" : "bg-slate-100 hover:bg-slate-200"}`}
                  onClick={() => life.staff.shift !== sh && act((_, l) => setShift(l, sh))}>{pick(language, SHIFT_TEXT[sh])}</button>
              ))}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {(["cleaners", "technicians", "security", "reception"] as StaffRoleKey[]).map((role) => {
                const fee = Math.round(STAFF_HIRE_FEE[role] * life.economy.inflation);
                return (
                  <div key={role} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold">{pick(language, STAFF_TEXT[role])}</span>
                      <span className="text-lg font-black tabular-nums">{life.staff[role]}</span>
                    </div>
                    <p className="mt-1 text-slate-600">{language === "zh" ? STAFF_TEXT[role].effectZh : STAFF_TEXT[role].effectEn}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-slate-500">{L("hireFee")} {formatMoney(fee)}</span>
                      <span className="flex gap-1.5">
                        <button type="button" disabled={life.staff[role] <= 0} className={`${btn} bg-slate-200 hover:bg-slate-300`} onClick={() => act((s, l) => changeStaff(s, l, role, -1))}>{L("fire")}</button>
                        <button type="button" disabled={life.staff[role] >= STAFF_MAX || funds < fee} className={`${btn} bg-slate-900 text-white hover:bg-indigo-800`} onClick={() => act((s, l) => changeStaff(s, l, role, 1))}>{L("hire")}</button>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      <div className="flex justify-end">
        <button type="button" onClick={onClose} className={`${btn} bg-slate-100 hover:bg-slate-200`}>{L("close")}</button>
      </div>
    </div>
  );
}

function EconomyBanner({ language }: { language: "en" | "zh" }) {
  const economy = useGameStore((s) => s.life.economy);
  const L = (k: LifeTextKey) => lt(language, k);
  const tone = economy.phase === "boom" ? "from-emerald-700 to-teal-600" : economy.phase === "recession" ? "from-rose-800 to-slate-800" : "from-slate-900 to-indigo-900";
  return (
    <section className={`rounded-2xl bg-gradient-to-r ${tone} px-5 py-4 text-white`}>
      <div className="flex items-center gap-2 text-xs font-bold text-cyan-100">
        {economy.phase === "recession" ? <TrendingDown size={15} /> : <TrendingUp size={15} />}{L("economy")}
      </div>
      <h3 className="mt-1 text-xl font-black">{pick(language, PHASE_TEXT[economy.phase])}</h3>
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <Stat label={L("demand")} value={`${Math.round(economy.demand * 100)}%`} />
        <Stat label={L("inflation")} value={economy.inflation.toFixed(3)} />
        <Stat label={L("marketRate")} value={`${marketRatePct(economy)}%`} />
        <Stat label={L("phaseDaysLeft")} value={String(economy.phaseDaysLeft)} />
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/10 px-2.5 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-white/70">{label}</div>
      <div className="font-black tabular-nums">{value}</div>
    </div>
  );
}

function PeopleTab({ language, roomLabel, onClose }: { language: "en" | "zh"; roomLabel: (id: string | null) => string; onClose: () => void }) {
  const life = useGameStore((s) => s.life);
  const active = useGameStore(s => s.people.filter(p => p.profileId).map(p => p.profileId).join(","));
  const profiles = new Set(active.split(","));
  function follow(profileId: string) {
    const game = useGameStore.getState();
    const person = game.people.find(p => p.profileId === profileId);
    if (!person) return;
    game.setTool("select");
    game.setSelected({ kind: "person", id: person.id });
    useLifeFollow.getState().setFollow(person.id);
    onClose();
  }
  const [showAll, setShowAll] = useState(false);
  const L = (k: LifeTextKey) => lt(language, k);
  const residents = life.residents;
  if (residents.length === 0) return <p className={`${card} text-xs text-slate-500`}>{L("noResidents")}</p>;
  const living = residents.filter((r) => r.homeRoomId).length;
  const avg = Math.round(residents.reduce((s, r) => s + r.happiness, 0) / residents.length);
  const atRisk = residents.filter((r) => r.lowDays > 0 || r.happiness < 40);
  const counts = new Map<ComplaintKind, number>();
  for (const r of residents) for (const c of r.complaints) counts.set(c, (counts.get(c) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sorted = [...residents].sort((a, b) => a.happiness - b.happiness);
  const list = showAll ? sorted : sorted.slice(0, 12);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile icon={<Home size={15} />} label={L("residents")} value={String(living)} />
        <Tile icon={<Briefcase size={15} />} label={L("commuters")} value={String(residents.length - living)} />
        <Tile icon={<Heart size={15} />} label={L("avgHappiness")} value={`${avg}%`} />
        <Tile icon={<Star size={15} />} label={L("reviews")} value={`${averageReviewStars(life).toFixed(1)}★`} />
      </div>
      {top.length > 0 && (
        <section className={card}>
          <h4 className="font-extrabold">{L("topComplaints")}</h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {top.map(([k, n]) => (
              <span key={k} className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700">{pick(language, COMPLAINT_TEXT[k])} · {n}</span>
            ))}
          </div>
          {atRisk.length > 0 && <p className="mt-2 text-xs text-slate-600">{L("atRisk")}: <b>{atRisk.length}</b></p>}
        </section>
      )}
      <section className={card}>
        <h4 className="flex items-center gap-2 font-extrabold"><Users size={17} className="text-sky-600" />{L("tabPeople")}</h4>
        <ul className="mt-2 divide-y divide-slate-100">
          {list.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs">
              <div className="min-w-0">
                <div className="font-bold">{displayName(r, language)} <span className="font-normal text-slate-500">· {pick(language, PERSONALITY_TEXT[r.personality])}{r.kids ? ` · ${L("kids")} ${r.kids}` : ""}</span></div>
                <div className="truncate text-slate-500">
                  {L("home")}: {r.homeRoomId ? roomLabel(r.homeRoomId) : L("commuter")} · {L("work")}: {r.workRoomId ? roomLabel(r.workRoomId) : L("unemployed")}
                </div>
                {r.complaints.length > 0 && <div className="text-rose-600">{r.complaints.map((c) => pick(language, COMPLAINT_TEXT[c])).join(" · ")}</div>}
              </div>
              {profiles.has(r.id) && <button type="button" className={`${btn} bg-sky-100 text-sky-800 hover:bg-sky-200`}
                onClick={() => follow(r.id)}>{L("follow")}</button>}
              <Meter value={r.happiness} />
            </li>
          ))}
        </ul>
        {sorted.length > 12 && (
          <button type="button" className={`${btn} mt-2 bg-slate-100 hover:bg-slate-200`} onClick={() => setShowAll((v) => !v)}>
            {showAll ? "−" : `+${sorted.length - 12}`}
          </button>
        )}
      </section>
      <section className={card}>
        <h4 className="flex items-center gap-2 font-extrabold"><Star size={17} className="text-amber-500" />{L("reviews")}</h4>
        {life.reviews.length === 0 ? <p className="mt-1.5 text-xs text-slate-500">{L("noReviews")}</p> : (
          <ul className="mt-2 space-y-1.5">
            {life.reviews.slice(0, 8).map((v) => (
              <li key={v.id} className="text-xs">
                <span className="text-amber-500">{"★".repeat(v.stars)}<span className="text-slate-300">{"★".repeat(5 - v.stars)}</span></span>{" "}
                <b>{v.tenant ? pick(language, TENANT_TEXT[v.tenant]) : displayName(v, language)}</b>: “{pick(language, COMPLAINT_TEXT[v.topic])}” <span className="text-slate-400">D{v.day}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <EventLog language={language} />
    </div>
  );
}

function EventLog({ language }: { language: "en" | "zh" }) {
  const log = useGameStore((s) => s.life.log);
  if (log.length === 0) return null;
  return (
    <section className={card}>
      <h4 className="font-extrabold">{lt(language, "events")}</h4>
      <ul className="mt-2 space-y-1 text-xs">
        {log.slice(0, 10).map((g) => (
          <li key={g.id} className={g.tone === "bad" ? "text-rose-700" : g.tone === "good" ? "text-emerald-700" : "text-slate-600"}>
            <span className="text-slate-400">D{g.day} · </span>{language === "zh" ? g.zh : g.en}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Tile({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2">
      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">{icon}{label}</div>
      <div className="text-lg font-black tabular-nums">{value}</div>
    </div>
  );
}

export function Meter({ value }: { value: number }) {
  const v = Math.round(Math.max(0, Math.min(100, value)));
  const color = v >= 70 ? "bg-emerald-500" : v >= 40 ? "bg-amber-400" : "bg-rose-500";
  return (
    <div className="flex items-center gap-1.5" aria-label={`${v}%`}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${color}`} style={{ width: `${v}%` }} /></div>
      <span className="w-8 text-right text-[11px] font-bold tabular-nums">{v}%</span>
    </div>
  );
}
