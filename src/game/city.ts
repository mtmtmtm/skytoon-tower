import { ROOM_DEFS } from "./constants";
import type { GameStoreState, RoomInstance, RoomType } from "./types";

const events = {
  typhoon: ["Typhoon Signal No. 8", "八號風球", "Offices close and staff leave early. A relief shuttle halves the cost of stranded commuters.", "辦公室提早關閉。安排接駁巴士可減半滯留乘客開支。"],
  rain: ["Black rainstorm", "黑色暴雨", "Fewer cars arrive. Unprotected basement spaces flood and incur a clean-up bill.", "車流減少。未設防水閘的地庫車位會水浸，需支付清理費。"],
  concert: ["Harbour concert", "海濱演唱會", "The evening audience is heading for the stage and food court.", "觀眾湧向舞台及美食廣場。"],
  celebrity: ["Celebrity appearance", "明星見面會", "A celebrity visit draws shoppers to the mall. Expect long queues.", "明星到訪商場，留意升降機人龍。"],
  strike: ["Transit strike", "公共交通罷工", "Fewer commuters arrive on foot. Demand for parking triples.", "步行到達的上班族減少，泊車需求增至三倍。"],
  lunar: ["Lunar New Year fair", "農曆新年市集", "Festive stalls draw shoppers and diners. Dress the entrance for the holiday.", "年宵吸引更多顧客。為入口掛上節日裝飾。"],
  christmas: ["Christmas market", "聖誕市集", "Holiday shopping peaks today. Decorations bring an extra wave of visitors.", "聖誕購物高峰，節日裝飾可吸引更多人流。"],
} as const;
export type CityEvent = keyof typeof events;
export type CityBooking = "concert" | "celebrity";
export type CityAction = CityBooking | "gates" | "shuttle" | "decor" | "cafe";
export const CITY_COST = { gates: 3600, shuttle: 450, decor: 850, cafe: 1200, concert: 1800, celebrity: 1300 };

export interface CityState {
  calendarSeed: number;
  incomeToday: number;
  expensesToday: number;
  event: CityEvent | null;
  until: number;
  gates: boolean;
  shuttle: boolean;
  decor: boolean;
  cafeId: string | null;
  nextEventDay: number;
  lastBookingDay: number;
  lastRentDay: number;
  news: { day: number; en: string; zh: string }[];
}

export function createCity(calendarSeed = 0): CityState {
  return { calendarSeed, incomeToday: 0, expensesToday: 0, event: null, until: 0, gates: false, shuttle: false, decor: false,
    cafeId: null, nextEventDay: 2, lastBookingDay: 0, lastRentDay: 1, news: [] };
}

export function parseCity(raw: unknown): CityState {
  const state = createCity();
  if (!raw || typeof raw !== "object") return state;
  const input = raw as Partial<CityState>;
  if (Number.isSafeInteger(input.calendarSeed)) state.calendarSeed = (input.calendarSeed! >>> 0) % 20;
  for (const key of ["incomeToday", "expensesToday"] as const) {
    const n = input[key];
    if (typeof n === "number" && Number.isFinite(n) && n >= 0) state[key] = Math.min(n, 1e8);
  }
  if (typeof input.event === "string" && Object.hasOwn(events, input.event)) state.event = input.event;
  for (const key of ["until", "nextEventDay", "lastRentDay", "lastBookingDay"] as const) {
    const value = input[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0 &&
        (key === "until" || Number.isSafeInteger(value))) state[key] = value;
  }
  state.gates = input.gates === true;
  state.shuttle = input.shuttle === true && (state.event === "typhoon" || state.event === "strike");
  state.decor = input.decor === true;
  if (typeof input.cafeId === "string") state.cafeId = input.cafeId.slice(0, 128);
  if (Array.isArray(input.news)) state.news = input.news.slice(0, 8)
    .filter(n => Number.isSafeInteger(n?.day) && typeof n.en === "string" && typeof n.zh === "string")
    .map(n => ({ day: n.day, en: n.en.slice(0, 180), zh: n.zh.slice(0, 180) }));
  return state;
}

export function cityCopy(event: CityEvent) {
  return events[event];
}

function report(city: CityState, day: number, en: string, zh: string): CityState {
  return { ...city, news: [{ day, en, zh }, ...city.news].slice(0, 8) };
}

function openEvent(city: CityState, event: CityEvent, day: number, minute: number, duration: number) {
  const [en, zh] = events[event];
  return report({ ...city, event, until: day * 1440 + minute + duration, shuttle: false }, day, en, zh);
}

export function startTyphoon(city: CityState, day: number, minute: number) {
  return openEvent(city, "typhoon", day, minute, 480);
}

// In the compressed calendar, a year lasts 12 days and winter ends on day 12.
export function scheduledEvent(day: number, seed = 0): CityEvent | null {
  if (day < 2 || !Number.isSafeInteger(day)) return null;
  if (day > 1 && day % 12 === 1) return "lunar";
  if (day % 12 === 0) return "christmas";
  if (day % 2 === 1) return null;
  const choices = ["concert", "rain", "celebrity", "typhoon", "strike"] as const;
  const index = day / 2 - 1;
  // Seeded permutations keep forecasts stable across reloads. Each event
  // occurs once per year and competitive starts use an identical calendar.
  const stride = 1 + Math.floor(seed / choices.length);
  return choices[((index % 6) * stride + seed + Math.floor(index / 6) * 3) % choices.length];
}

export function cityDemand(city: CityState | undefined, type: RoomType, minutes: number) {
  if (!city) return 1;
  const shopping = type === "foodcourt" || type === "mall";
  let multiplier = 1;
  switch (city.event) {
    case "typhoon": return type === "commercial" ? 0 : 0.35;
    case "rain": multiplier = shopping ? 1.2 : 0.45; break;
    case "strike": multiplier = city.shuttle ? 0.85 : 0.42; break;
    case "concert": if (type === "foodcourt" || type === "stage") multiplier = 2.5; break;
    case "celebrity": if (type === "mall") multiplier = 3; break;
    case "lunar": case "christmas": if (shopping) multiplier = city.decor ? 2.6 : 1.8; break;
  }
  if (type === "foodcourt" && city.cafeId && isTeaTime(minutes)) multiplier *= 1.8;
  return multiplier;
}

export function isTeaTime(minutes: number) {
  return (minutes >= 420 && minutes < 600) || (minutes >= 840 && minutes < 1020);
}

export function parkingDemand(city?: CityState) {
  switch (city?.event) {
    case "strike": return 3;
    case "typhoon": return 0.12;
    case "rain": return city.gates ? 0.55 : 0;
    default: return 1;
  }
}

/** Harbour lies north of the plot. Even one clear window earns a premium. */
export function harbourFlats(rooms: RoomInstance[]) {
  const front = new Map<string, number>();
  for (const r of rooms) {
    if (r.type === "garden" || ROOM_DEFS[r.type].walkable) continue;
    for (let f = r.floor; f < r.floor + (r.heightFloors ?? 1); f++) {
      for (let x = r.col; x < r.col + r.width; x++) {
        const key = f + "/" + x;
        front.set(key, Math.min(front.get(key) ?? Infinity, r.row));
      }
    }
  }
  return rooms.filter(r => {
    if (r.type !== "residential" || !r.connected || r.vacant || r.brokenDown || r.onFire) return false;
    for (let x = r.col; x < r.col + r.width; x++) {
      if (front.get(r.floor + "/" + x) === r.row) return true;
    }
    return false;
  });
}

export function cityPurchase(s: GameStoreState, action: CityAction, roomId?: string): Partial<GameStoreState> | null {
  if (!Object.hasOwn(CITY_COST, action)) return null;
  const cost = s.sandboxMode ? 0 : CITY_COST[action];
  if (s.visitSession || s.funds < cost) return null;
  let city = s.city;
  const venue = (type: RoomType) => s.rooms.find(r => r.type === type && r.connected && !r.vacant &&
    !r.brokenDown && !r.onFire && (!roomId || roomId === r.id));
  switch (action) {
    case "concert": case "celebrity":
      if (city.event || city.lastBookingDay === s.day || !venue(action === "concert" ? "stage" : "mall")) return null;
      city = openEvent({ ...city, lastBookingDay: s.day }, action, s.day, s.timeMinutes, 180);
      break;
    case "cafe": {
      const cafe = venue("foodcourt");
      if (!cafe || city.cafeId === cafe.id) return null;
      city = report({ ...city, cafeId: cafe.id }, s.day, "Cha chaan teng opens for breakfast and afternoon tea", "茶餐廳開業，供應早餐及下午茶");
      break;
    }
    case "shuttle":
      if (city.shuttle || (city.event !== "strike" && city.event !== "typhoon")) return null;
      city = { ...city, shuttle: true };
      break;
    default:
      if (city[action]) return null;
      city = { ...city, [action]: true };
  }
  return { city, funds: s.funds - cost };
}

export function stepCity(s: GameStoreState): Partial<GameStoreState> {
  let city = s.city;
  let funds = s.funds;
  const now = s.day * 1440 + s.timeMinutes;
  if (city.event && now >= city.until) {
    const loss = city.event === "rain" && !city.gates ? s.rooms.reduce((sum, room) =>
      room.type === "carpark" && room.floor < 0 ? sum + room.capacity * 200 : sum, 0) :
      city.event === "typhoon" ? (city.shuttle ? 500 : 1000) : 0;
    if (loss) {
      funds -= loss;
      city = report(city, s.day, "Storm recovery costs $" + loss, "風暴善後費用 $" + loss);
    }
    city = { ...city, event: null, until: 0, shuttle: false };
  }
  if (city.lastRentDay < s.day) {
    const premium = harbourFlats(s.rooms).length * 120;
    funds += premium;
    city = report({ ...city, lastRentDay: s.day }, s.day,
      `Tower serves ${s.metrics.population} people · Harbour rent +$${premium}`,
      `大樓人數 ${s.metrics.population} · 海景租金 +$${premium}`);
  }
  if (s.day >= city.nextEventDay) {
    const event = scheduledEvent(s.day, city.calendarSeed);
    const start = event === "concert" ? 1020 : event === "celebrity" ? 780 : 420;
    if (!event || s.timeMinutes >= start) {
      city = { ...city, nextEventDay: s.day + 1 };
      const duration = event === "lunar" || event === "christmas" ? 900 : 480;
      if (event && !city.event && s.timeMinutes < start + duration)
        city = openEvent(city, event, s.day, start, duration);
    }
  }
  if (city.cafeId && !s.rooms.some(r => r.id === city.cafeId && r.type === "foodcourt")) {
    city = { ...city, cafeId: null };
  }
  if (city === s.city) return {};
  if (city.news === s.city.news) return { city, funds };
  const first = city.news[0];
  return {
    city, funds,
    notifications: [{
      kind: city.event === "typhoon" || city.event === "rain" ? "warning" as const : "info" as const,
      messageEn: first.en, messageZh: first.zh, timestamp: Date.now(), id: "city-" + now,
    }, ...s.notifications].slice(0, 12),
  };
}
