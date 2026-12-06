import { isHotelRoomType, isStaffRole, supportsRentTier } from "./constants";
import { RELIC_CATALOG } from "./engagement";
import type { GameMetrics, InspectionInterval, LiftShaft, PersonAgent, RoomInstance, RoomType, TowerAwardId } from "./types";

export interface GuestNeeds {
  happiness: number;
  hunger: number;
  restroom: number;
  energy: number;
}

type Sentiment = "positive" | "neutral" | "negative";

export interface PersonThoughtResult {
  needs: GuestNeeds;
  thoughtEn: string;
  thoughtZh: string;
  sentiment: Sentiment;
}

export interface GuestThoughtSummary {
  id: string;
  sentiment: Sentiment;
  count: number;
  textEn: string;
  textZh: string;
}

export interface TowerRatingResult {
  rating: number;
  breakdown: { happiness: number; cleanliness: number; transit: number; scenery: number; reliability: number };
}

export interface TowerAwardDef {
  id: TowerAwardId;
  reward: number;
  nameEn: string;
  nameZh: string;
  descEn: string;
  descZh: string;
}

const maintainableRooms = new Set<RoomType>(["cinema", "ski", "arcade", "sport_center", "gym", "pool", "metro"]);

export function isMaintainableRoomType(type: RoomType): boolean {
  return maintainableRooms.has(type);
}

export const INSPECTION_INTERVALS: ReadonlyArray<{
  id: InspectionInterval; labelEn: string; labelZh: string; costPerDay: number; wearMult: number;
}> = [
  { id: "frequent", labelEn: "30m", labelZh: "每三十分鐘", costPerDay: 140, wearMult: 0.22 },
  { id: "standard", labelEn: "60m", labelZh: "每六十分鐘", costPerDay: 60, wearMult: 0.55 },
  { id: "manual", labelEn: "Manual", labelZh: "手動檢查", costPerDay: 0, wearMult: 1.35 },
];

const VALUE_FEEDBACK = {
  low: { labelEn: "Great Value", labelZh: "超值優惠", sentiment: "positive" },
  normal: { labelEn: "Fair Value", labelZh: "價格合理", sentiment: "neutral" },
  high: { labelEn: "Pricey", labelZh: "定價偏高", sentiment: "negative" },
} as const;

export function getVenueValueFeedback(room: RoomInstance): { labelEn: string; labelZh: string; sentiment: Sentiment } {
  return VALUE_FEEDBACK[room.rentTier ?? "normal"];
}

const clamp = (value: number) => Math.max(0, Math.min(100, value));
const average = (values: number[], fallback: number) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback;

function thought(id: string, sentiment: Sentiment, textEn: string, textZh: string) {
  return { id, sentiment, textEn, textZh };
}

function buildGuestContext(rooms: RoomInstance[], lifts: LiftShaft[]) {
  const facilities = new Map<number, Set<RoomType>>();
  const roomsById = new Map<string, RoomInstance>();
  for (const room of rooms) {
    roomsById.set(room.id, room);
    if (!room.connected || room.brokenDown || room.vacant) continue;
    const types = facilities.get(room.floor) ?? new Set<RoomType>();
    types.add(room.type);
    facilities.set(room.floor, types);
  }
  return { facilities, roomsById, liftsById: new Map(lifts.map((lift) => [lift.id, lift])) };
}

function assessGuest(person: PersonAgent, context: ReturnType<typeof buildGuestContext>, metrics: GameMetrics) {
  const floor = Math.round(person.floor);
  const destination = person.destinationRoomId ? context.roomsById.get(person.destinationRoomId) : undefined;
  const lift = person.waitingShaftId ? context.liftsById.get(person.waitingShaftId) : undefined;
  const incident = destination?.brokenDown || lift?.brokenDown;
  const wait = person.waitSeconds;
  const stress = person.stress;
  const litter = metrics.floorLitter?.[floor] ?? 0;
  const nearby = (type: RoomType) => context.facilities.get(floor)?.has(type);
  const food = nearby("foodcourt") || nearby("hotel_restaurant");
  const toilet = nearby("toilet");
  const garden = nearby("garden");
  const museum = destination?.type === "museum" && destination.connected && destination.exhibitId;
  const price = destination && (supportsRentTier(destination.type) || destination.rentTier !== undefined)
    ? getVenueValueFeedback(destination) : undefined;
  const needs: GuestNeeds = {
    happiness: clamp((destination?.satisfaction ?? 82) - stress * 0.48 - wait * 0.65 - litter * 0.3
      + (garden ? 10 : 0) + (museum ? 8 : 0) + (price?.sentiment === "positive" ? 7 : 0)
      - (price?.sentiment === "negative" ? 12 : 0) - (incident ? 22 : 0)),
    hunger: clamp((food ? 95 : 67) - wait * 0.65 - stress * 0.32),
    restroom: clamp((toilet ? 97 : 71) - wait * 0.9 - stress * 0.35),
    energy: clamp(92 - stress * 0.52 - wait * 0.9 + (garden ? 8 : 0)),
  };
  const thoughts: Omit<GuestThoughtSummary, "count">[] = [];
  if (incident) thoughts.push(thought("breakdown", "negative", "This equipment is out of order. It needs a repair.", "設備故障了，請安排維修。"));
  if (wait >= 12) thoughts.push(thought("lift_wait", "negative", "I've been waiting too long for a lift.", "我等升降機等得太久了。"));
  if (litter >= 35) thoughts.push(thought("litter", "negative", "This floor needs someone to sweep up the litter.", "這一層垃圾太多了，需要有人打掃。"));
  if (needs.hunger < 55) thoughts.push(thought("hunger", "negative", "I could use a bite to eat at a nearby food court.", "我肚子餓了，希望附近有美食廣場。"));
  if (needs.restroom < 55) thoughts.push(thought("restroom", "negative", "I need a restroom closer to this floor.", "我想上洗手間，希望這一層附近就有。"));
  if (price?.sentiment === "negative") thoughts.push(thought("pricey", "negative", "The admission price is too high.", "這裡的入場費太高了。"));
  if (garden) thoughts.push(thought("garden", "positive", "The Sky Garden is lovely.", "空中花園的景色真漂亮。"));
  if (museum) thoughts.push(thought("museum", "positive", "The museum exhibit is worth visiting.", "博物館的展品值得一看。"));
  if (price?.sentiment === "positive") thoughts.push(thought("great_value", "positive", "That visit was great value.", "這次參觀物超所值。"));
  if (litter <= 10) thoughts.push(thought("clean", "positive", "This floor is spotless.", "這一層打掃得很乾淨。"));
  if (price?.sentiment === "neutral") thoughts.push(thought("fair_value", "neutral", "The price seems fair.", "這裡的收費很合理。"));
  return { needs, thoughts };
}

export function computePersonNeedsAndThought(person: PersonAgent, rooms: RoomInstance[], lifts: LiftShaft[], metrics: GameMetrics): PersonThoughtResult {
  const { needs, thoughts } = assessGuest(person, buildGuestContext(rooms, lifts), metrics);
  const primary = thoughts[0] ?? thought("neutral", "neutral", "I'm on my way.", "我正在前往目的地。");
  return { needs, thoughtEn: primary.textEn, thoughtZh: primary.textZh, sentiment: primary.sentiment };
}

export function computeGuestThoughts(rooms: RoomInstance[], lifts: LiftShaft[], people: PersonAgent[], metrics: GameMetrics): GuestThoughtSummary[] {
  const context = buildGuestContext(rooms, lifts);
  const summary = new Map<string, GuestThoughtSummary>();
  const add = (entry: Omit<GuestThoughtSummary, "count">, count = 1) => {
    const previous = summary.get(entry.id);
    summary.set(entry.id, { ...entry, count: (previous?.count ?? 0) + count });
  };
  for (const person of people) {
    if (isStaffRole(person.role)) continue;
    for (const entry of assessGuest(person, context, metrics).thoughts) add(entry);
  }
  const faults = [...rooms, ...lifts].filter((equipment) => equipment.brokenDown).length;
  if (faults && !summary.has("breakdown")) {
    add(thought("breakdown", "negative", "Equipment is out of order. Schedule a repair.", "有設備故障，請安排維修。"), faults);
  }
  return [...summary.values()].sort((a, b) => b.count - a.count);
}

export function computeTowerRating(rooms: RoomInstance[], lifts: LiftShaft[], people: PersonAgent[], metrics: GameMetrics): TowerRatingResult {
  const context = buildGuestContext(rooms, lifts);
  const guests = people.filter((person) => !isStaffRole(person.role));
  const happiness = average(guests.map((person) => assessGuest(person, context, metrics).needs.happiness), metrics.avgSatisfaction);
  const litter = Object.values(metrics.floorLitter ?? {});
  const cleanliness = 100 - average(litter, 0) * 0.45 - Math.max(0, ...litter) * 0.35
    - metrics.dirtyHotelCount * 6 - metrics.infestedHotelCount * 14;
  const liveWait = average(guests.filter((person) => person.state === "waiting_lift").map((person) => person.waitSeconds), 0);
  const transit = 100 - Math.max(metrics.avgLiftWaitSec, liveWait) * 2.2 - metrics.maxQueueLength * 3
    - lifts.filter((lift) => lift.brokenDown).length * 20;
  const scenery = 35 + rooms.reduce((score, room) => {
    if (!room.connected || room.vacant) return score;
    if (room.type === "garden") return score + 24;
    if (room.type === "museum" && room.exhibitId) return score + RELIC_CATALOG[room.exhibitId].buzz * 6;
    return score;
  }, 0);
  const equipment = [...lifts, ...rooms.filter((room) => isMaintainableRoomType(room.type))];
  const reliability = average(equipment.map((item) => item.brokenDown ? 0 : item.reliability ?? 100), 100)
    - equipment.filter((item) => item.brokenDown).length * 18;
  const breakdown = {
    happiness: clamp(happiness), cleanliness: clamp(cleanliness), transit: clamp(transit),
    scenery: clamp(scenery), reliability: clamp(reliability),
  };
  const rating = Math.round(9.99 * (breakdown.happiness * 0.30 + breakdown.cleanliness * 0.20
    + breakdown.transit * 0.22 + breakdown.scenery * 0.10 + breakdown.reliability * 0.18));
  return { rating, breakdown };
}

export const TOWER_AWARDS: ReadonlyArray<TowerAwardDef> = [
  { id: "tidiest_tower", reward: 2500, nameEn: "Tidiest Tower", nameZh: "最整潔大樓", descEn: "Keep a busy tower clean with active cleaning staff.", descZh: "安排清潔人員，讓繁忙的大樓保持整潔。" },
  { id: "best_value", reward: 2500, nameEn: "Best Value", nameZh: "最超值大樓", descEn: "Welcome guests to at least two connected venues with low prices.", descZh: "讓訪客光顧至少兩個已連通且收費優惠的場所。" },
  { id: "fastest_transit", reward: 2500, nameEn: "Fastest Transit", nameZh: "最快垂直交通", descEn: "Keep queues short and lift waits low after serving regular traffic.", descZh: "在客流穩定時維持短隊伍和低升降機等候時間。" },
  { id: "best_scenery", reward: 2500, nameEn: "Best Scenery", nameZh: "最佳景觀", descEn: "Create standout scenery with connected gardens and museum exhibits.", descZh: "以已連通的花園和博物館展品營造出色景觀。" },
  { id: "five_star_hospitality", reward: 2500, nameEn: "Five-Star Hospitality", nameZh: "五星級款待", descEn: "Delight hotel guests in clean, well-rated accommodations.", descZh: "以整潔且評價優良的客房款待酒店旅客。" },
];

export function evaluateTowerAwards(
  rooms: RoomInstance[], lifts: LiftShaft[], people: PersonAgent[], metrics: GameMetrics, existingAwards: TowerAwardId[],
  rating = computeTowerRating(rooms, lifts, people, metrics),
): TowerAwardId[] {
  const { breakdown } = rating;
  const openRooms = rooms.filter((room) => room.connected && !room.vacant && !room.brokenDown);
  const hotels = openRooms.filter((room) => isHotelRoomType(room.type));
  const qualified: Record<TowerAwardId, boolean> = {
    tidiest_tower: metrics.servedToday >= 30 && people.some((person) => person.role === "cleaner") && breakdown.cleanliness >= 96,
    best_value: openRooms.filter((room) => supportsRentTier(room.type) && room.rentTier === "low").length >= 2
      && metrics.servedToday >= 20 && breakdown.happiness >= 65,
    fastest_transit: lifts.some((lift) => lift.totalWaitSamples >= 15) && lifts.every((lift) => !lift.brokenDown)
      && metrics.avgLiftWaitSec <= 6 && metrics.maxQueueLength <= 3 && breakdown.transit >= 82,
    best_scenery: breakdown.scenery >= 83 && metrics.servedToday >= 12,
    five_star_hospitality: hotels.some((room) => room.occupants > 0) && hotels.length >= 2
      && openRooms.some((room) => room.type === "hotel_counter")
      && hotels.every((room) => room.cleanliness === "clean" && room.satisfaction >= 90),
  };
  return TOWER_AWARDS.filter(({ id }) => qualified[id] && !existingAwards.includes(id)).map(({ id }) => id);
}
