"use client";

import { useState } from "react";
import { CalendarDays, Coffee, Landmark, Newspaper, Radio, ShieldCheck, Ticket } from "lucide-react";
import { CITY_COST, cityCopy, cityPurchase, harbourFlats, scheduledEvent, type CityAction } from "@/game/city";
import { formatClock, formatFloorLabel } from "@/game/constants";
import { formatMoney } from "@/game/i18n";
import { useGameStore } from "@/store/useGameStore";

export function CityPanel() {
  const zh = useGameStore(s => s.language === "zh");
  const city = useGameStore(s => s.city);
  const day = useGameStore(s => s.day);
  const funds = useGameStore(s => Math.floor(s.funds));
  const sandbox = useGameStore(s => s.sandboxMode);
  const flats = useGameStore(s => harbourFlats(s.rooms).length);
  const candidates = useGameStore(s => JSON.stringify(s.rooms.filter(r =>
    (r.type === "foodcourt" || r.type === "stage" || r.type === "mall") &&
    r.connected && !r.vacant && !r.onFire && !r.brokenDown
  ).map(r => [r.type, r.id, r.floor])));
  const venues: [string, string, number][] = JSON.parse(candidates);
  const cafes = venues.filter(([type]) => type === "foodcourt");
  const [choice, choose] = useState("");
  const chosen = cafes.find(([, id]) => id === choice)?.[1] ?? cafes[0]?.[1];
  const [message, setMessage] = useState("");
  const alert = city.event && cityCopy(city.event);
  const nextDay = Array.from({ length: 4 }, (_, i) => Math.max(day, city.nextEventDay) + i)
    .find(d => scheduledEvent(d, city.calendarSeed));
  const next = nextDay && scheduledEvent(nextDay, city.calendarSeed);
  const text = (en: string, cn: string) => zh ? cn : en;

  function buy(action: CityAction, label: string, disabled?: string) {
    const price = sandbox ? 0 : CITY_COST[action];
    return (
      <button type="button" disabled={!!disabled || price > funds}
        className="mt-2 flex w-full items-center justify-between gap-2 rounded-xl bg-slate-900 px-3 py-2 text-left text-xs font-bold text-white hover:bg-indigo-800 disabled:bg-slate-100 disabled:text-slate-500"
        onClick={() => {
          const game = useGameStore.getState();
          const change = cityPurchase(game, action, action === "cafe" ? chosen : undefined);
          setMessage(change && game.applyManagementChange(change)
            ? label + " · " + text("Confirmed", "已確認") : text("Check funds and venue availability.", "請檢查資金和場地。"));
        }}>
        <span>{label}</span>
        <span className="text-right tabular-nums">{disabled || formatMoney(price)}</span>
      </button>
    );
  }
  const booked = city.event ? text("Event in progress", "活動進行中") :
    city.lastBookingDay === day ? text("Booked today", "今日已預訂") : "";
  return (
    <div className="space-y-4 text-sm text-slate-800">
      <section className="overflow-hidden rounded-2xl bg-slate-900 px-5 py-4 text-white">
        <div className="flex items-center gap-2 text-xs font-bold text-cyan-200">
          <Radio size={16}/>{text("Victoria Harbour", "維多利亞港")} · {text("Day ", "第 ")}{day}{zh && " 天"}
        </div>
        <h3 className="mt-2 text-xl font-black">{alert ? alert[zh ? 1 : 0] : text("Business as usual", "市面運作正常")}</h3>
        <p className="mt-1 text-sm text-slate-200">
          {alert ? alert[zh ? 3 : 2] + " · " + text("Ends ", "結束時間 ") + formatClock(city.until) :
            text("Book an event to bring visitors in, or prepare for the next storm.", "舉辦活動吸引顧客，或為下一場風暴做好準備。")}
        </p>
        {next && <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-amber-200">
          <CalendarDays size={14}/>{text("Coming up on day ", "即將到來 · 第 ")}{nextDay}{zh && " 天"} · {cityCopy(next)[zh ? 1 : 0]}
        </div>}
      </section>
      <div className="grid gap-3 sm:grid-cols-2 [&>section]:rounded-2xl [&>section]:border [&>section]:border-slate-200 [&>section]:bg-white [&>section]:p-4 [&_h4]:flex [&_h4]:items-center [&_h4]:gap-2 [&_h4]:font-extrabold [&_p]:mt-1.5 [&_p]:text-xs [&_p]:leading-relaxed [&_p]:text-slate-600">
        <section>
          <h4><Ticket size={17} className="text-pink-600"/>{text("Event bookings", "活動預訂")}</h4>
          <p>{text("One booking a day. Prepare the lifts for three game hours of extra demand.", "每天可預約一次。為三個遊戲小時的客流高峰準備升降機。")}</p>
          {buy("concert", text("Host concert", "舉辦演唱會"), booked || (!venues.some(r => r[0] === "stage") ? text("Needs a stage", "需要舞台") : ""))}
          {buy("celebrity", text("Invite celebrity", "邀請明星"), booked || (!venues.some(r => r[0] === "mall") ? text("Needs a shop", "需要商店") : ""))}
        </section>
        <section>
          <h4><ShieldCheck size={17} className="text-indigo-600"/>{text("Storm response", "風暴應對")}</h4>
          <p>{text("Flood gates protect basement parking from $200 per space in damage. A shuttle runs for one disruption.", "防水閘可避免每個地庫車位 $200 的損失。接駁巴士服務至本次事件結束。")}</p>
          {buy("gates", text("Flood gates", "防水閘"), city.gates ? text("Installed", "已安裝") : "")}
          {buy("shuttle", text("Relief shuttle", "接駁巴士"), city.shuttle ? text("Running", "運作中") :
            city.event === "typhoon" || city.event === "strike" ? "" : text("Typhoon or strike only", "風球或罷工時可用"))}
        </section>
        <section>
          <h4><Coffee size={17} className="text-orange-600"/>{text("Cha chaan teng", "茶餐廳")}</h4>
          <p>{text("Convert one open café. Serve breakfast from 07–10 and afternoon tea from 14–17 for a 25% sales premium.", "選擇一間營業中的餐廳。早上 7 至 10 時及下午 2 至 5 時的收入增加 25%。")}</p>
          {cafes.length > 0 && <select className="mt-2 w-full rounded-lg border border-slate-200 p-1.5 text-xs"
            aria-label={text("Café", "餐廳")} value={chosen} onChange={e => choose(e.target.value)}>
            {cafes.map(([, id, floor], i) => <option value={id} key={id}>{formatFloorLabel(+floor)} · {text("Café ", "餐廳 ")}{i + 1}</option>)}
          </select>}
          {buy("cafe", text("Tea service", "茶餐廳服務"), !chosen ? text("Needs a café", "需要餐廳") :
            chosen === city.cafeId ? text("Serving", "營業中") : "")}
        </section>
        <section>
          <h4><Landmark size={17} className="text-emerald-600"/>{text("Harbour frontage", "海景物業")}</h4>
          <p>{text("Keep the north view clear. Each eligible apartment earns an extra $120 at midnight.", "保持北面景觀開揚。每間合資格住宅於午夜可額外收取 $120。")}</p>
          <div className="mt-2 font-extrabold text-emerald-700">{flats} {text("flats", "間住宅")} · +{formatMoney(120 * flats)}{text("/day", "/日")}</div>
          {buy("decor", text("Holiday decorations", "節日裝飾"), city.decor ? text("Installed", "已安裝") : "")}
          <p>{text("Adds visitors for Lunar New Year and Christmas.", "新春及聖誕期間吸引更多顧客。")}</p>
        </section>
      </div>
      <div role="status" className="text-xs font-semibold text-indigo-800">{message}</div>
      <h4 className="flex items-center gap-2 border-b border-slate-300 pb-2 font-black"><Newspaper size={18}/>{text("The Harbour Post", "海港日報")}</h4>
      {city.news.length ? city.news.map((n, i) => <div key={i} className="flex items-baseline gap-3">
        <span className="shrink-0 text-xs font-bold text-slate-500">{text("Day ", "第 ")}{n.day}{zh && " 天"}</span>
        <span>{zh ? n.zh : n.en}</span></div>) :
        <p className="text-xs text-slate-500">{text("Your first edition arrives at midnight or when you host an event.", "首份報章於午夜或舉辦活動時出版。")}</p>}
    </div>
  );
}
