"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Building2, Landmark, TrainFront, Trophy, Users, X } from "lucide-react";
import { useGameStore } from "@/store/useGameStore";
import { formatClock } from "@/game/constants";
import { formatMoney } from "@/game/i18n";
import { CityPanel } from "./CityPanel";

function Pending() {
  return <div role="progressbar" className="my-8 h-1 animate-pulse rounded bg-sky-400"/>;
}
const LifePanel = dynamic(() => import("./LifePanel").then(m => m.LifePanel), { loading: Pending });
const TransitPanel = dynamic(() => import("./TransitPanel").then(m => m.TransitPanel), { loading: Pending });
const ChallengesPanel = dynamic(() => import("./ChallengesPanel").then(m => m.ChallengesPanel), { loading: Pending });
const tabs = [
  { id: "life", en: "People & leases", zh: "住戶及租約", Icon: Users },
  { id: "transit", en: "Transport", zh: "交通運輸", Icon: TrainFront },
  { id: "city", en: "Hong Kong", zh: "香港", Icon: Landmark },
  { id: "challenges", en: "Challenges", zh: "挑戰", Icon: Trophy },
] as const;
type Tab = typeof tabs[number]["id"];

function Ledger() {
  const clock = useGameStore(s => formatClock(s.timeMinutes));
  const funds = useGameStore(s => formatMoney(s.funds));
  const speed = useGameStore(s => s.speed);
  const zh = useGameStore(s => s.language === "zh");
  return <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
    <span className="hidden sm:inline">{clock}</span>
    <span className="text-emerald-800">{funds}</span>
    <button type="button" onClick={() => useGameStore.getState().setSpeed(speed ? 0 : 1)}
      className="rounded-lg bg-slate-200 px-2 py-1.5 hover:bg-slate-300">
      {speed ? zh ? "暫停" : "Pause" : zh ? "繼續" : "Play"}
    </button>
  </div>;
}

export function ManagementModal({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const zh = useGameStore(s => s.language === "zh");
  const [tab, setTab] = useState<Tab>(() => useGameStore.getState().challenges.activeRun ? "challenges" : "life");
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="management-title" onCancel={onClose}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      className="m-auto w-[min(960px,96vw)] max-w-none rounded-3xl border border-white/80 bg-slate-50 p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm">
      <div className="flex h-[min(760px,92dvh)] flex-col">
        <div className="flex items-center justify-between gap-1 bg-white px-3 py-3 sm:px-5">
          <h2 id="management-title" className="flex items-center gap-2 text-sm font-black sm:text-lg">
            <Building2 className="hidden text-sky-600 sm:block" size={22}/>
            {zh ? "大樓管理" : "Tower Management"}
          </h2>
          <div className="flex items-center gap-2">
            <Ledger/>
            <button type="button" onClick={onClose} aria-label={zh ? "關閉" : "Close"}
              className="rounded-full p-1.5 hover:bg-slate-100"><X size={19}/></button>
          </div>
        </div>
        <nav className="grid grid-cols-4 gap-1 border-b border-slate-200 bg-white px-2 pb-2 sm:px-5">
          {tabs.map(({ id, en, zh: label, Icon }) =>
            <button type="button" key={id} onClick={() => setTab(id)} aria-pressed={id === tab}
              className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[11px] font-extrabold sm:flex-row sm:gap-2 sm:text-sm ${id === tab ? "bg-sky-700 text-white" : "text-slate-600 hover:bg-sky-50"}`}>
              <Icon size={16}/>{zh ? label : en}
            </button>)}
        </nav>
        <div key={tab} className="min-h-0 flex-1 overflow-auto overscroll-contain p-3 sm:p-5">
          {tab === "life" && <LifePanel onClose={onClose}/>}
          {tab === "transit" && <TransitPanel onClose={onClose}/>}
          {tab === "city" && <CityPanel/>}
          {tab === "challenges" && <ChallengesPanel onClose={onClose}/>}
        </div>
      </div>
    </dialog>
  );
}
