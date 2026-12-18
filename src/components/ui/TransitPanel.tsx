"use client";

import { useState } from "react";
import { Building2, Bus, Car, Clock, Footprints, Moon, ShieldCheck, TrainFront, Zap } from "lucide-react";
import { formatClock, formatFloorLabel, MAINTENANCE_REPAIR_COST } from "@/game/constants";
import { isBridgeLanding } from "@/game/transitDistrict";
import { formatMoney } from "@/game/i18n";
import { districtIncome } from "@/game/transitDistrict";
import { demandShape } from "@/game/transitHk";
import {
  addEscalatorWindow,
  addLiftSchedule,
  addPedestrianBridge,
  buildSkybridge,
  buyParkingPass,
  captureTraffic,
  compareLiftSetups,
  connectedTowerCount,
  escalatorDirection,
  focusManagedTower,
  offerOnPlot,
  openPodiumMall,
  removeEscalatorWindow,
  removeLiftSchedule,
  reopenPlot,
  saveLiftSetup,
  scheduledLiftPolicy,
  setBreakdownRescue,
  setDestinationDispatch,
  setEvCharging,
  setHkMode,
  setHourlyParkingPrice,
  setMtrHeadway,
  setPassengerPriority,
  setPowerSave,
  setReservedBays,
  setTrafficRecording,
  setWalkBias,
  togglePedestrianBridge,
  toggleShaftRole,
  toggleSharedFacility,
} from "@/game/transit";
import type { EscalatorDirection, SharedFacility } from "@/game/transit";
import type { GameStoreState, LiftPolicy } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";

const POLICIES: { id: LiftPolicy; en: string; zh: string }[] = [
  { id: "balanced", en: "Balanced", zh: "均衡" },
  { id: "up_peak", en: "Up peak", zh: "上行高峰" },
  { id: "down_peak", en: "Down peak", zh: "下行高峰" },
  { id: "express_mall", en: "Mall express", zh: "商場特快" },
];
const DIRECTIONS: { id: EscalatorDirection; en: string; zh: string }[] = [
  { id: "up", en: "Up", zh: "上行" },
  { id: "down", en: "Down", zh: "下行" },
  { id: "both", en: "Both", zh: "雙向" },
  { id: "off", en: "Stopped", zh: "停運" },
];
const FACILITIES: { id: SharedFacility; en: string; zh: string }[] = [
  { id: "lobby", en: "Lobby", zh: "大堂" },
  { id: "gym", en: "Gym", zh: "健身室" },
  { id: "food", en: "Dining", zh: "餐飲" },
  { id: "parking", en: "Parking", zh: "停車場" },
];
const ROLES = [
  { id: "vip" as const, en: "VIP", zh: "貴賓" },
  { id: "residential" as const, en: "Residents", zh: "住戶" },
  { id: "freight" as const, en: "Freight", zh: "貨運" },
];
const PRESETS = [
  { en: "Morning", zh: "早上", start: 450, end: 600, policy: "up_peak" as const, direction: "up" as const },
  { en: "Lunch", zh: "午市", start: 720, end: 840, policy: "express_mall" as const, direction: "both" as const },
  { en: "Evening", zh: "黃昏", start: 1020, end: 1170, policy: "down_peak" as const, direction: "down" as const },
  { en: "Night", zh: "深夜", start: 1320, end: 360, policy: "balanced" as const, direction: "off" as const },
];

interface ShaftRow { id: string; type: string; min: number; max: number; policy: LiftPolicy; zone: string; down: boolean }
interface View {
  minute: number;
  funds: number;
  sandbox: boolean;
  zh: boolean;
  visiting: boolean;
  event: string;
  floors: number[];
  shafts: ShaftRow[];
  schedules: GameStoreState["transit"]["lifts"]["schedules"];
  escalators: GameStoreState["transit"]["lifts"]["escalators"];
  destinationDispatch: boolean;
  priorityVip: boolean;
  priorityResidential: boolean;
  priorityFreight: boolean;
  walkBias: number;
  residentialShaftIds: string[];
  vipShaftIds: string[];
  freightShaftIds: string[];
  powerSaveStandby: boolean;
  breakdownRescue: boolean;
  recording: boolean;
  pulses: GameStoreState["transit"]["lifts"]["pulses"];
  setups: GameStoreState["transit"]["lifts"]["setups"];
  comparison: GameStoreState["transit"]["lifts"]["comparison"];
  hourlyPrice: number;
  passes: { id: string; hoursRemaining: number; reserved: boolean }[];
  reservedBays: number;
  evChargers: number;
  evTariff: number;
  revenueToday: number;
  bus: boolean;
  minibus: boolean;
  mtr: boolean;
  mtrHeadwayMin: number;
  taxi: boolean;
  bridges: GameStoreState["transit"]["hk"]["bridges"];
  boarded: GameStoreState["transit"]["hk"]["boarded"];
  waitingRiders: number;
  plots: GameStoreState["transit"]["district"]["plots"];
  skybridges: GameStoreState["transit"]["district"]["skybridges"];
  podiumOpen: boolean;
  activeTowerId: string;
}

function viewKey(state: GameStoreState) {
  const transit = state.transit;
  if (!transit) return "";
  const floors = [...new Set(state.rooms.filter(isBridgeLanding).map(room => room.floor))].sort((a, b) => a - b);
  const view: View = {
    minute: Math.floor(state.timeMinutes),
    funds: Math.floor(state.funds),
    sandbox: state.sandboxMode,
    zh: state.language === "zh",
    visiting: !!state.visitSession,
    event: state.city?.event ?? "",
    floors,
    shafts: state.lifts.map((lift) => ({
      id: lift.id,
      type: lift.type,
      min: lift.minFloor,
      max: lift.maxFloor,
      policy: lift.policy,
      zone: lift.zoneMode ?? "all",
      down: !!lift.brokenDown,
    })),
    schedules: transit.lifts.schedules,
    escalators: transit.lifts.escalators,
    destinationDispatch: transit.lifts.destinationDispatch,
    priorityVip: transit.lifts.priorityVip,
    priorityResidential: transit.lifts.priorityResidential,
    priorityFreight: transit.lifts.priorityFreight,
    walkBias: Math.round(transit.lifts.walkBias * 20) / 20,
    residentialShaftIds: transit.lifts.residentialShaftIds,
    vipShaftIds: transit.lifts.vipShaftIds,
    freightShaftIds: transit.lifts.freightShaftIds,
    powerSaveStandby: transit.lifts.powerSaveStandby,
    breakdownRescue: transit.lifts.breakdownRescue,
    recording: transit.lifts.recording,
    pulses: transit.lifts.pulses.slice(-24),
    setups: transit.lifts.setups,
    comparison: transit.lifts.comparison,
    hourlyPrice: transit.parking.hourlyPrice,
    passes: transit.parking.passes.map((pass) => ({ ...pass, hoursRemaining: Math.floor(pass.hoursRemaining) })),
    reservedBays: transit.parking.reservedBays,
    evChargers: transit.parking.evChargers,
    evTariff: transit.parking.evTariff,
    revenueToday: Math.floor(transit.parking.revenueToday),
    bus: transit.hk.bus,
    minibus: transit.hk.minibus,
    mtr: transit.hk.mtr,
    mtrHeadwayMin: transit.hk.mtrHeadwayMin,
    taxi: transit.hk.taxi,
    bridges: transit.hk.bridges,
    boarded: {
      bus: Math.floor(transit.hk.boarded.bus),
      minibus: Math.floor(transit.hk.boarded.minibus),
      mtr: Math.floor(transit.hk.boarded.mtr),
      taxi: Math.floor(transit.hk.boarded.taxi),
      bridge: Math.floor(transit.hk.boarded.bridge),
    },
    waitingRiders: Math.floor(transit.hk.spawnCredit),
    plots: transit.district.plots.map((plot) => ({ ...plot, askPrice: Math.round(plot.askPrice), relation: Math.round(plot.relation), offer: Math.round(plot.offer) })),
    skybridges: transit.district.skybridges,
    podiumOpen: transit.district.podiumOpen,
    activeTowerId: transit.district.activeTowerId,
  };
  return JSON.stringify(view);
}

const btn = "mt-2 flex w-full items-center justify-between gap-2 rounded-xl bg-slate-900 px-3 py-2 text-left text-xs font-bold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500";
const chip = "rounded-lg border px-2 py-1 text-[11px] font-bold";
const field = "min-w-0 max-w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs";

function priceOf(amount: number, sandbox: boolean) {
  return sandbox ? 0 : amount;
}

export function TransitPanel({ onClose }: { onClose: () => void }) {
  const raw = useGameStore(viewKey);
  const [section, setSection] = useState<"lifts" | "parking" | "streets" | "district">("lifts");
  const [note, setNote] = useState("");
  const [start, setStart] = useState("07:30");
  const [end, setEnd] = useState("10:00");
  const [policy, setPolicy] = useState<LiftPolicy>("up_peak");
  const [shaftId, setShaftId] = useState("");
  const [direction, setDirection] = useState<EscalatorDirection>("up");
  const [bridgeFloor, setBridgeFloor] = useState(2);
  const [setupName, setSetupName] = useState("Morning bank");
  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  const [passHours, setPassHours] = useState(8);
  const [reservedPass, setReservedPass] = useState(false);
  const [offers, setOffers] = useState<Record<string, string>>({});
  const [linkFloor, setLinkFloor] = useState(3);
  if (!raw) return null;
  const view = JSON.parse(raw) as View;
  const text = (en: string, zh: string) => view.zh ? zh : en;
  const policyName = (id: LiftPolicy) => POLICIES.find((item) => item.id === id)?.[view.zh ? "zh" : "en"] ?? id;
  const roleIds = { vip: view.vipShaftIds, residential: view.residentialShaftIds, freight: view.freightShaftIds };

  function commit(change: (state: GameStoreState) => Partial<GameStoreState> | null, success?: string) {
    const state = useGameStore.getState();
    const patch = change(state);
    if (!patch || !state.applyManagementChange(patch)) {
      setNote(text("Check the price, the time window, or whether you are visiting.", "請檢查價錢、時段，或是否正在參觀他人大樓。"));
      return;
    }
    if (success) setNote(success);
  }

  function minutes(value: string) {
    const [hour, minute] = value.split(":").map(Number);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return 0;
    return Math.min(1439, Math.max(0, hour * 60 + minute));
  }

  const sections = [
    { id: "lifts" as const, en: "Lifts", zh: "升降機" },
    { id: "parking" as const, en: "Parking", zh: "停車場" },
    { id: "streets" as const, en: "Streets", zh: "路面" },
    { id: "district" as const, en: "District", zh: "地皮" },
  ];
  const wave = demandShape(view.minute);
  const shaftName = (id: string) => {
    const index = view.shafts.findIndex(s => s.id === id);
    return index < 0 ? text("Removed lift", "已拆除") : text("Lift ", "升降機 ") + (index + 1);
  };
  const floorChoices = view.floors.filter(f => !view.bridges.some(b => b.floor === f));
  const linkFloors = view.floors.filter(f => f >= 2);
  const selectedLinkFloor = linkFloors.includes(linkFloor) ? linkFloor : linkFloors[0];
  const towers = connectedTowerCount({ district: { plots: view.plots, skybridges: view.skybridges.filter(b => linkFloors.includes(b.floor)), podiumOpen: view.podiumOpen, activeTowerId: view.activeTowerId } });
  const passCost = priceOf(Math.round((view.hourlyPrice > 0 ? view.hourlyPrice : 12) * passHours * (reservedPass ? 1.15 : 0.75)), view.sandbox);
  const waitMax = view.comparison ? Math.max(view.comparison.left.avgWaitSec, view.comparison.right.avgWaitSec, 1) : 1;

  return (
    <div className="space-y-4 text-sm text-slate-800 [&_section]:min-w-0">
      <section className="rounded-2xl bg-slate-900 px-5 py-4 text-white">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-sky-200">
          <TrainFront size={16}/>{text("Transport desk", "交通控制台")} · {formatClock(view.minute)}
        </div>
        <h3 className="mt-2 text-xl font-black">{text("Lifts, parking and city connections", "升降機、停車場與城市交通")}</h3>
        <p className="mt-1 text-sm text-slate-200">
          {towers} {text(towers === 1 ? "tower" : "linked towers", "座大樓")} · {text("Parking today", "今日泊車")} {formatMoney(view.revenueToday)} · {view.waitingRiders} {text("waiting outside", "名乘客等候")}
        </p>
      </section>
      {view.visiting && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">{text("Visiting a tower. Controls unlock when you return home.", "正在參觀大樓，返回自己的大樓後才可調校。")}</p>}
      <div role="tablist" className="grid grid-cols-4 gap-1">
        {sections.map((item) => (
          <button type="button" key={item.id} role="tab" aria-selected={section === item.id} onClick={() => setSection(item.id)}
            className={`rounded-xl px-1 py-2 text-[11px] font-extrabold sm:text-xs ${section === item.id ? "bg-sky-700 text-white" : "bg-white text-slate-600 hover:bg-sky-50"}`}>
            {view.zh ? item.zh : item.en}
          </button>
        ))}
      </div>

      {section === "lifts" && <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:col-span-2">
          <h4 className="flex items-center gap-2 font-extrabold"><Clock size={16} className="text-sky-700"/>{text("Custom schedule", "自訂時間表")}</h4>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">{text("The first matching window drives the cars. A later start than end runs through midnight. Cars set to auto-schedule follow the rush outside a window.", "首個吻合時段會控制轎廂。開始時間遲於結束時間即跨過午夜。設為自動調度的轎廂在時段以外會跟隨繁忙時間。")}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {PRESETS.map((preset) => (
              <button type="button" key={preset.en} className={`${chip} border-slate-200 hover:bg-slate-50`}
                onClick={() => { setStart(fromMinutes(preset.start)); setEnd(fromMinutes(preset.end === 360 ? 360 : preset.end)); setPolicy(preset.policy); setDirection(preset.direction); }}>
                {view.zh ? preset.zh : preset.en}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input className={field} aria-label={text("Start", "開始")} type="time" value={start} onChange={(event) => setStart(event.target.value)}/>
            <input className={field} aria-label={text("End", "結束")} type="time" value={end} onChange={(event) => setEnd(event.target.value)}/>
            <select className={field} aria-label={text("Policy", "策略")} value={policy} onChange={(event) => setPolicy(event.target.value as LiftPolicy)}>
              {POLICIES.map((item) => <option key={item.id} value={item.id}>{view.zh ? item.zh : item.en}</option>)}
            </select>
            <select className={field} aria-label={text("Cars", "轎廂")} value={shaftId} onChange={(event) => setShaftId(event.target.value)}>
              <option value="">{text("All cars", "全部轎廂")}</option>
              {view.shafts.map((shaft) => <option key={shaft.id} value={shaft.id}>{shaftName(shaft.id)} · {formatFloorLabel(shaft.min)}–{formatFloorLabel(shaft.max)}</option>)}
            </select>
          </div>
          <button type="button" className={btn} disabled={view.visiting || view.schedules.length >= 16}
            onClick={() => commit((state) => addLiftSchedule(state, { startMinute: minutes(start), endMinute: end === "00:00" ? 1440 : minutes(end), policy, shaftId: shaftId || null }), text("Schedule saved.", "時間表已儲存。"))}>
            <span>{text("Add lift window", "新增升降機時段")}</span><span>{view.schedules.length}/16</span>
          </button>
          <ul className="mt-2 space-y-1">
            {view.schedules.map((window) => (
              <li key={window.id} className="flex items-center justify-between gap-2 text-xs">
                <span>{formatClock(window.startMinute)}–{formatClock(window.endMinute)} · {policyName(window.policy)} · {window.shaftId ? shaftName(window.shaftId) : text("All", "全部")}</span>
                <button type="button" className="font-bold text-rose-700" onClick={() => commit((state) => removeLiftSchedule(state, window.id))}>{text("Remove", "移除")}</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h4 className="font-extrabold">{text("Priority and access", "優先與權限")}</h4>
          <div className="mt-2 flex flex-wrap gap-1">
            <Toggle on={view.destinationDispatch} label={text("Destination dispatch", "目的層派車")} disabled={view.visiting}
              onClick={() => commit((state) => setDestinationDispatch(state, !view.destinationDispatch), text("Dispatch updated.", "派車已更新。"))}/>
            <Toggle on={view.priorityVip} label={text("VIP first", "貴賓優先")} disabled={view.visiting}
              onClick={() => commit((state) => setPassengerPriority(state, "vip", !view.priorityVip), text("Queue updated.", "輪候已更新。"))}/>
            <Toggle on={view.priorityResidential} label={text("Residents first", "住戶優先")} disabled={view.visiting}
              onClick={() => commit((state) => setPassengerPriority(state, "residential", !view.priorityResidential), text("Queue updated.", "輪候已更新。"))}/>
            <Toggle on={view.priorityFreight} label={text("Freight first", "貨運優先")} disabled={view.visiting}
              onClick={() => commit((state) => setPassengerPriority(state, "freight", !view.priorityFreight), text("Queue updated.", "輪候已更新。"))}/>
          </div>
          <p className="mt-2 text-xs text-slate-600">{text("Tagged cars prefer their own riders. Destination dispatch splits the bank into low, high, odd, and even zones.", "指定轎廂會優先服務對應乘客。目的層派車會把梯群分成低層、高層、單數及雙數層。")}</p>
          {view.shafts.map((shaft) => (
            <div key={shaft.id} className="mt-2 rounded-xl bg-slate-50 p-2">
              <div className="text-xs font-extrabold">
                {shaftName(shaft.id)} · {formatFloorLabel(shaft.min)}–{formatFloorLabel(shaft.max)} · {policyName(scheduledLiftPolicy({ schedules: view.schedules } as GameStoreState["transit"]["lifts"], shaft.id, view.minute) ?? shaft.policy)}
                {view.destinationDispatch ? ` · ${shaft.zone}` : ""}{shaft.down ? ` · ${text("stopped", "停用")}` : ""}
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {ROLES.map((role) => (
                  <button type="button" key={role.id} aria-pressed={roleIds[role.id].includes(shaft.id)} disabled={view.visiting}
                    className={`${chip} ${roleIds[role.id].includes(shaft.id) ? "border-sky-700 bg-sky-700 text-white" : "border-slate-200 bg-white"}`}
                    onClick={() => commit((state) => toggleShaftRole(state, shaft.id, role.id))}>
                    {view.zh ? role.zh : role.en}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h4 className="flex items-center gap-2 font-extrabold"><Footprints size={16} className="text-emerald-700"/>{text("Stairs when the hall is busy", "大堂擠迫時改行樓梯")}</h4>
          <p className="mt-1 text-xs text-slate-600">{text("Short rides of one to three floors cost more, so queues spill onto stairs and escalators.", "一至三層的短程搭乘成本上升，輪候人流會改用樓梯及扶手電梯。")}</p>
          <label className="mt-2 block text-xs font-bold">{text("Walk preference", "步行偏好")} {Math.round(view.walkBias * 100)}%
            <input className="mt-1 w-full" type="range" min={0} max={100} step={5} value={Math.round(view.walkBias * 100)}
              onChange={(event) => commit((state) => setWalkBias(state, Number(event.target.value) / 100))}/>
          </label>
          <div className="mt-3 flex flex-wrap gap-1">
            <Toggle on={view.powerSaveStandby} label={text("Night standby", "夜間備用")} disabled={view.visiting}
              onClick={() => commit((state) => setPowerSave(state, !view.powerSaveStandby), text("Standby updated.", "備用狀態已更新。"))}/>
            <Toggle on={view.breakdownRescue} label={text("Breakdown rescue", "故障救援")} disabled={view.visiting}
              onClick={() => commit((state) => setBreakdownRescue(state, !view.breakdownRescue), text("Rescue crew updated.", "救援隊已更新。"))}/>
          </div>
          <p className="mt-2 text-xs text-slate-600">
            <Moon className="mr-1 inline" size={12}/>{text("Idle cars draw less power. From 22:00 to 06:00 they stay on standby.", "閒置轎廂用電較少，並於 22:00 至 06:00 停留備用。")}
            {" "}<ShieldCheck className="mr-1 inline" size={12}/>{text("Rescue spends", "救援費用")} {formatMoney(priceOf(MAINTENANCE_REPAIR_COST, view.sandbox))} {text("per stopped car.", "每部停用轎廂。")}
          </p>
          <h4 className="mt-4 font-extrabold">{text("Escalator direction", "扶手電梯方向")}</h4>
          <div className="mt-2 flex flex-wrap gap-2">
            <select className={field} aria-label={text("Escalator direction", "扶手電梯方向")} value={direction} onChange={(event) => setDirection(event.target.value as EscalatorDirection)}>
              {DIRECTIONS.map((item) => <option key={item.id} value={item.id}>{view.zh ? item.zh : item.en}</option>)}
            </select>
            <span className="self-center text-xs font-bold text-slate-500">{text("Now", "現時")} {DIRECTIONS.find((item) => item.id === escalatorDirection({ escalators: view.escalators } as GameStoreState["transit"]["lifts"], view.minute))?.[view.zh ? "zh" : "en"]}</span>
          </div>
          <button type="button" className={btn} disabled={view.visiting || view.escalators.length >= 12}
            onClick={() => commit((state) => addEscalatorWindow(state, { startMinute: minutes(start), endMinute: end === "00:00" ? 1440 : minutes(end), direction }), text("Escalator window saved.", "扶手電梯時段已儲存。"))}>
            <span>{text("Add escalator window", "新增扶手電梯時段")}</span><span>{view.escalators.length}/12</span>
          </button>
          <ul className="mt-2 space-y-1">
            {view.escalators.map((window) => (
              <li key={window.id} className="flex items-center justify-between gap-2 text-xs">
                <span>{formatClock(window.startMinute)}–{formatClock(window.endMinute)} · {DIRECTIONS.find((item) => item.id === window.direction)?.[view.zh ? "zh" : "en"]}</span>
                <button type="button" className="font-bold text-rose-700" onClick={() => commit((state) => removeEscalatorWindow(state, window.id))}>{text("Remove", "移除")}</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:col-span-2">
          <h4 className="font-extrabold">{text("Traffic comparison", "人流比較")}</h4>
          <p className="mt-1 text-xs text-slate-600">{text("Record the same arrivals, save two desk setups, then replay both against that trace.", "錄下同一批到站人流，儲存兩套調度，再重播比較。")}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            <Toggle on={view.recording} label={text("Record", "錄製")} disabled={view.visiting}
              onClick={() => commit((state) => setTrafficRecording(state, !view.recording), text("Recorder updated.", "錄製已更新。"))}/>
            <button type="button" className={`${chip} border-slate-200`} disabled={view.visiting} onClick={() => commit((state) => captureTraffic(state), text("Sample stored.", "樣本已儲存。"))}>{text("Sample now", "立即取樣")}</button>
          </div>
          <div className="mt-2 flex h-14 items-end gap-0.5" aria-hidden>
            {view.pulses.map((pulse, index) => <div key={`${pulse.minute}-${index}`} className="min-w-0 flex-1 rounded-t bg-sky-500" style={{ height: `${Math.max(8, Math.min(100, pulse.waiting * 6))}%` }}/>)}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <input className={field} aria-label={text("Setup name", "方案名稱")} value={setupName} maxLength={24} onChange={(event) => setSetupName(event.target.value)}/>
            <button type="button" className={`${chip} border-slate-900 bg-slate-900 text-white`} disabled={view.visiting || view.setups.length >= 6}
              onClick={() => commit((state) => saveLiftSetup(state, setupName), text("Setup saved.", "方案已儲存。"))}>{text("Save current cars", "儲存現有轎廂")}</button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <select className={field} aria-label={text("Left setup", "左方案")} value={leftId} onChange={(event) => setLeftId(event.target.value)}>
              <option value="">{text("Left", "左")}</option>
              {view.setups.map((setup) => <option key={setup.id} value={setup.id}>{setup.name}</option>)}
            </select>
            <select className={field} aria-label={text("Right setup", "右方案")} value={rightId} onChange={(event) => setRightId(event.target.value)}>
              <option value="">{text("Right", "右")}</option>
              {view.setups.map((setup) => <option key={setup.id} value={setup.id}>{setup.name}</option>)}
            </select>
            <button type="button" className={`${chip} border-sky-700 text-sky-800`} disabled={view.visiting || !leftId || !rightId || view.pulses.length === 0}
              onClick={() => commit((state) => compareLiftSetups(state, leftId, rightId), text("Replay ready.", "重播已完成。"))}>{text("Replay", "重播")}</button>
          </div>
          {view.comparison && <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <WaitBar label={view.setups.find((setup) => setup.id === view.comparison?.leftId)?.name ?? text("Left", "左")} wait={view.comparison.left.avgWaitSec} served={view.comparison.left.served} max={waitMax}/>
            <WaitBar label={view.setups.find((setup) => setup.id === view.comparison?.rightId)?.name ?? text("Right", "右")} wait={view.comparison.right.avgWaitSec} served={view.comparison.right.served} max={waitMax}/>
          </div>}
        </section>
      </div>}

      {section === "parking" && <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h4 className="flex items-center gap-2 font-extrabold"><Car size={16} className="text-sky-700"/>{text("Bays, passes, and charging", "車位、月票與充電")}</h4>
        <p className="mt-1 text-xs text-slate-600">{text("Hourly drivers pay the meter. Pass holders skip it. Reserved bays stay free for reserved passes, and a higher price thins arriving traffic.", "時租司機按鐘收費。泊車證免時租。預留車位只給預留證，較高收費會減少來車。")}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-bold">{text("Hourly price", "時租")}
            <input className={`${field} mt-1 w-full`} type="number" min={0} max={80} value={view.hourlyPrice}
              onChange={(event) => commit((state) => setHourlyParkingPrice(state, Number(event.target.value)), text("Price updated.", "收費已更新。"))}/>
          </label>
          <label className="text-xs font-bold">{text("Reserved bays", "預留車位")}
            <input className={`${field} mt-1 w-full`} type="number" min={0} max={80} value={view.reservedBays}
              onChange={(event) => commit((state) => setReservedBays(state, Number(event.target.value)), text("Bays updated.", "車位已更新。"))}/>
          </label>
          <label className="text-xs font-bold">{text("EV chargers", "充電樁")}
            <input className={`${field} mt-1 w-full`} type="number" min={0} max={40} value={view.evChargers}
              onChange={(event) => commit((state) => setEvCharging(state, Number(event.target.value)), text("Chargers updated.", "充電樁已更新。"))}/>
          </label>
          <label className="text-xs font-bold">{text("EV tariff / hour", "充電時租")}
            <input className={`${field} mt-1 w-full`} type="number" min={0} max={40} value={view.evTariff}
              onChange={(event) => commit((state) => setEvCharging(state, view.evChargers, Number(event.target.value)), text("Tariff updated.", "電費已更新。"))}/>
          </label>
        </div>
        <p className="mt-2 text-xs font-bold text-emerald-800"><Zap className="mr-1 inline" size={12}/>{text("Today", "今日")} {formatMoney(view.revenueToday)}</p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-xs font-bold">{text("Pass hours", "泊車證時數")}
            <input className={`${field} mt-1 w-24`} type="number" min={1} max={24} value={passHours} onChange={(event) => setPassHours(Number(event.target.value))}/>
          </label>
          <label className="flex items-center gap-1 text-xs font-bold">
            <input type="checkbox" checked={reservedPass} onChange={(event) => setReservedPass(event.target.checked)}/>{text("Reserved", "預留")}
          </label>
        </div>
        <button type="button" className={btn} disabled={view.visiting || view.passes.length >= 8 || passCost > view.funds}
          onClick={() => commit((state) => buyParkingPass(state, passHours, reservedPass), text("Pass issued.", "泊車證已發出。"))}>
          <span>{text("Sell pass", "發售泊車證")}</span><span>{formatMoney(passCost)}</span>
        </button>
        <ul className="mt-2 space-y-1 text-xs">
          {view.passes.map((pass) => <li key={pass.id}>{pass.reserved ? text("Reserved", "預留") : text("Standard", "普通")} · {pass.hoursRemaining}{text("h left", " 小時剩餘")}</li>)}
        </ul>
      </section>}

      {section === "streets" && <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h4 className="flex items-center gap-2 font-extrabold"><Bus size={16} className="text-rose-600"/>{text("Street and MTR", "路面與港鐵")}</h4>
          <p className="mt-1 text-xs text-slate-600">{text("Demand rises on the commute, through the shops, and again for taxis after dark. A strike or typhoon cuts the buses.", "上班、購物及入夜後的士需求會上升。罷工或颱風會削減巴士。")}</p>
          <Wave label={text("Commute", "通勤")} value={wave.commute}/>
          <Wave label={text("Shops", "商店")} value={wave.retail}/>
          <Wave label={text("Night taxis", "夜間的士")} value={wave.night}/>
          {view.event && <p className="mt-2 text-xs font-bold text-amber-800">{text("City event", "城市事件")} · {view.event}</p>}
          <div className="mt-3 flex flex-wrap gap-1">
            <Toggle on={view.bus} label={text("Bus", "巴士")} disabled={view.visiting} onClick={() => commit((state) => setHkMode(state, "bus", !view.bus))}/>
            <Toggle on={view.minibus} label={text("Minibus", "小巴")} disabled={view.visiting} onClick={() => commit((state) => setHkMode(state, "minibus", !view.minibus))}/>
            <Toggle on={view.mtr} label={text("MTR", "港鐵")} disabled={view.visiting} onClick={() => commit((state) => setHkMode(state, "mtr", !view.mtr))}/>
            <Toggle on={view.taxi} label={text("Taxi", "的士")} disabled={view.visiting} onClick={() => commit((state) => setHkMode(state, "taxi", !view.taxi))}/>
          </div>
          <label className="mt-3 block text-xs font-bold">{text("MTR headway", "港鐵班距")} {view.mtrHeadwayMin} {text("min", "分鐘")}
            <input className="mt-1 w-full" type="range" min={2} max={15} step={1} value={view.mtrHeadwayMin}
              onChange={(event) => commit((state) => setMtrHeadway(state, Number(event.target.value)))}/>
          </label>
          <p className="mt-2 text-xs text-slate-600">{text("Four minutes is the normal clock. A shorter gap releases the B2 platform faster.", "四分鐘是正常班距。縮短班距會加快地庫二層月台放客。")}</p>
          <p className="mt-2 text-xs font-bold tabular-nums">
            {text("Today", "今日")} · {text("Bus", "巴士")} {view.boarded.bus} · {text("Minibus", "小巴")} {view.boarded.minibus} · {text("MTR", "港鐵")} {view.boarded.mtr} · {text("Taxi", "的士")} {view.boarded.taxi} · {text("Bridge", "天橋")} {view.boarded.bridge}
          </p>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h4 className="font-extrabold">{text("Covered upper entrances", "有蓋高層入口")}</h4>
          <p className="mt-1 text-xs text-slate-600">{text("A footbridge delivers riders onto a connected lobby, corridor, shop, or mall on that floor.", "行人天橋把乘客送到該層已連接的大堂、走廊、商店或商場。")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <select className={field} aria-label={text("Bridge floor", "天橋樓層")} value={floorChoices.includes(bridgeFloor) ? bridgeFloor : floorChoices[0] ?? ""} onChange={(event) => setBridgeFloor(Number(event.target.value))}>
              {!floorChoices.length && <option value="">{text("Connect another upper floor", "請先連接其他樓層")}</option>}
              {floorChoices.map((floor) => <option key={floor} value={floor}>{formatFloorLabel(floor)}</option>)}
            </select>
          </div>
          <button type="button" className={btn} disabled={view.visiting || view.bridges.length >= 4 || !floorChoices.length}
            onClick={() => {
              const floor = floorChoices.includes(bridgeFloor) ? bridgeFloor : floorChoices[0];
              commit((state) => addPedestrianBridge(state, floor, `Footbridge ${formatFloorLabel(floor)}`, `${formatFloorLabel(floor)}行人天橋`), text("Footbridge opened.", "行人天橋已啟用。"));
            }}>
            <span>{text("Open covered bridge", "啟用有蓋天橋")}</span><span>{view.bridges.length}/4</span>
          </button>
          <ul className="mt-2 space-y-1">
            {view.bridges.map((bridge) => (
              <li key={bridge.id} className="flex items-center justify-between gap-2 text-xs">
                <span>{view.zh ? bridge.nameZh : bridge.nameEn} · {formatFloorLabel(bridge.floor)}</span>
                <button type="button" className="font-bold text-sky-800" onClick={() => commit((state) => togglePedestrianBridge(state, bridge.id))}>{bridge.open ? text("Open", "開放") : text("Shut", "關閉")}</button>
              </li>
            ))}
          </ul>
        </section>
      </div>}

      {section === "district" && <div className="space-y-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h4 className="flex items-center gap-2 font-extrabold"><Building2 size={16} className="text-emerald-700"/>{text("Neighbour plots", "鄰近地皮")}</h4>
          <p className="mt-1 text-xs text-slate-600">{text("An offer at 90% of the asking price buys the lot. A low offer cools the seller. Time softens a live negotiation. Link an owned tower with a skybridge to count it.", "出價達叫價九成即可成交。出價過低會令賣家卻步。談判中的叫價會隨時間回落。已購大樓要以空中走廊連接才會計入。")}</p>
          <p className="mt-2 text-xs font-extrabold">{text("Linked towers", "已連接大樓")} {towers} · {text("District income", "地區收入")} {formatMoney(districtIncome({ plots: view.plots, skybridges: view.skybridges, podiumOpen: view.podiumOpen, activeTowerId: view.activeTowerId }, 60))}{text("/game hour", "/遊戲小時")}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            <Toggle on={view.activeTowerId === "home"} label={text("Home tower", "主樓")} disabled={view.visiting}
              onClick={() => commit((state) => focusManagedTower(state, "home"), text("Managing the home tower.", "正在管理主樓。"))}/>
            {view.plots.filter((plot) => plot.status === "owned").map((plot) => (
              <Toggle key={plot.id} on={view.activeTowerId === plot.id} label={view.zh ? plot.nameZh : plot.nameEn} disabled={view.visiting}
                onClick={() => commit((state) => focusManagedTower(state, plot.id), text("Focus moved.", "管理焦點已轉移。"))}/>
            ))}
          </div>
          <button type="button" className={btn} disabled={view.visiting || view.podiumOpen || priceOf(18000, view.sandbox) > view.funds}
            onClick={() => commit((state) => openPodiumMall(state), text("Podium opened.", "平台商場已開幕。"))}>
            <span>{text("Open shared podium", "開設共享平台")}</span><span>{view.podiumOpen ? text("Open", "已開幕") : formatMoney(priceOf(18000, view.sandbox))}</span>
          </button>
        </section>
        {view.plots.map((plot) => {
          const link = view.skybridges.find((bridge) => bridge.plotId === plot.id);
          const name = view.zh ? plot.nameZh : plot.nameEn;
          return (
            <section key={plot.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-extrabold">{name}</h4>
                <span className="text-xs font-bold text-slate-500">{plot.status}</span>
              </div>
              <p className="mt-1 text-xs text-slate-600">{text("Asking", "叫價")} {formatMoney(plot.askPrice)} · {text("Rapport", "關係")} {plot.relation}</p>
              {plot.status !== "owned" && plot.status !== "walked" && <div className="mt-2 flex flex-wrap gap-2">
                <input className={field} aria-label={text("Offer", "出價")} inputMode="numeric" placeholder={String(plot.askPrice)} value={offers[plot.id] ?? ""}
                  onChange={(event) => setOffers((prev) => ({ ...prev, [plot.id]: event.target.value }))}/>
                <button type="button" className={`${chip} border-slate-900 bg-slate-900 text-white`} disabled={view.visiting}
                  onClick={() => commit((state) => offerOnPlot(state, plot.id, Number(offers[plot.id]) || plot.askPrice), text("Offer sent.", "出價已送出。"))}>
                  {text("Offer", "出價")}
                </button>
              </div>}
              {plot.status === "walked" && <button type="button" className={btn} disabled={view.visiting || priceOf(2000, view.sandbox) > view.funds}
                onClick={() => commit((state) => reopenPlot(state, plot.id), text("The seller is listening again.", "賣家重新願意洽談。"))}>
                <span>{text("Reopen talks", "重開談判")}</span><span>{formatMoney(priceOf(2000, view.sandbox))}</span>
              </button>}
              {plot.status === "owned" && !link && <div className="mt-2 flex flex-wrap items-center gap-2">
                <select className={field} aria-label={text("Skybridge floor", "空中走廊樓層")} value={selectedLinkFloor ?? ""} onChange={(event) => setLinkFloor(Number(event.target.value))}>
                  {!linkFloors.length && <option value="">{text("Connect a corridor on 2F or above", "請先連接二樓或以上的走廊")}</option>}
                  {linkFloors.map(f => <option key={f} value={f}>{formatFloorLabel(f)}</option>)}
                </select>
                <button type="button" className={`${chip} border-slate-900 bg-slate-900 text-white`} disabled={view.visiting || !selectedLinkFloor || priceOf(12000, view.sandbox) > view.funds}
                  onClick={() => commit((state) => buildSkybridge(state, plot.id, selectedLinkFloor), text("Skybridge built.", "空中走廊已建成。"))}>
                  {text("Build skybridge", "興建空中走廊")} {formatMoney(priceOf(12000, view.sandbox))}
                </button>
              </div>}
              {link?.built && <div className="mt-2 flex flex-wrap gap-1">
                <span className="self-center text-xs font-bold">{formatFloorLabel(link.floor)}</span>
                {FACILITIES.map((facility) => (
                  <button type="button" key={facility.id} aria-pressed={link.shared.includes(facility.id)} disabled={view.visiting}
                    className={`${chip} ${link.shared.includes(facility.id) ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200"}`}
                    onClick={() => commit((state) => toggleSharedFacility(state, link.id, facility.id))}>
                    {view.zh ? facility.zh : facility.en}
                  </button>
                ))}
              </div>}
            </section>
          );
        })}
      </div>}

      <div role="status" className="text-xs font-semibold text-sky-800">{note}</div>
      <button type="button" onClick={onClose} className="text-xs font-bold text-slate-500 hover:text-slate-800">{text("Back to the tower", "返回大樓")}</button>
    </div>
  );
}

function fromMinutes(mins: number) {
  const hour = Math.floor(mins / 60) % 24;
  const minute = mins % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function Toggle({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick}
      className={`${chip} ${on ? "border-sky-700 bg-sky-700 text-white" : "border-slate-200 bg-white text-slate-700"} disabled:opacity-50`}>
      {label}
    </button>
  );
}

function Wave({ label, value }: { label: string; value: number }) {
  return (
    <div className="mt-2">
      <div className="flex justify-between text-[11px] font-bold"><span>{label}</span><span>{Math.round(value * 100)}%</span></div>
      <div className="h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-rose-500" style={{ width: `${Math.round(value * 100)}%` }}/></div>
    </div>
  );
}

function WaitBar({ label, wait, served, max }: { label: string; wait: number; served: number; max: number }) {
  return (
    <div>
      <div className="flex justify-between text-[11px] font-bold"><span>{label}</span><span>{wait.toFixed(1)}s · {Math.round(served)}</span></div>
      <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-sky-600" style={{ width: `${Math.max(4, (wait / max) * 100)}%` }}/></div>
    </div>
  );
}
