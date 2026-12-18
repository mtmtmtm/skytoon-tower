import { getDayOfWeek, isWeekendDay, MAX_ACTIVE_PEOPLE } from "./constants";
import type { LifeResident, LifeState } from "./life";
import { getMainEntranceLobby, getRoomCenterCol, getRoomCenterRow, makePerson, pairWalkers } from "./simulation";
import type { GameStoreState, PersonAgent, RoomInstance } from "./types";

/** Named households use the same routes and capacity as the ambient crowd. */
export function startDailyTrips(life: LifeState, s: GameStoreState, slot: number) {
  const trips: PersonAgent[] = [];
  const minute = slot * 15;
  if (!life.residents.length || s.people.length >= MAX_ACTIVE_PEOPLE ||
      !((minute >= 465 && minute <= 540) || minute === 960 || minute === 1140 || minute === 1230)) return trips;
  const open = s.rooms.filter(r => r.connected && !r.onFire && !r.brokenDown && !r.vacant);
  const byId = new Map(open.map(r => [r.id, r]));
  const door = getMainEntranceLobby(s.rooms);
  const present = new Set(s.people.map(p => p.profileId));
  const reserved = new Map<string, number>();
  for (const p of s.people) {
    if (p.destinationRoomId) reserved.set(p.destinationRoomId, (reserved.get(p.destinationRoomId) ?? 0) + 1);
  }
  const available = (room: RoomInstance, seats = 1) =>
    (reserved.get(room.id) ?? 0) + seats <= room.capacity && s.people.length + trips.length + seats <= MAX_ACTIVE_PEOPLE;
  function walk(r: LifeResident, start: RoomInstance, target: RoomInstance, job = false) {
    const person = makePerson(job ? "worker" : "resident",
      { floor: start.floor, col: getRoomCenterCol(start), row: getRoomCenterRow(start) },
      target, s.rooms, s.lifts, null, undefined, s.timeMinutes, undefined, s.transit?.lifts);
    if (!person) return null;
    person.profileId = r.id;
    person.bodyScale = 1;
    person.returnFlatId = r.homeRoomId ?? undefined;
    if (job) person.shiftEndsAt = s.day * 1440 + r.workEnd;
    else person.homeRoomId = r.homeRoomId;
    return person;
  }
  function add(p: PersonAgent) {
    trips.push(p);
    present.add(p.profileId);
    const id = p.destinationRoomId!;
    reserved.set(id, (reserved.get(id) ?? 0) + 1);
  }
  for (const resident of life.residents) {
    const home = resident.homeRoomId ? byId.get(resident.homeRoomId) : undefined;
    if (minute === 960 && home && resident.kids && resident.partnerId && resident.id < resident.partnerId &&
        s.metrics.weather !== "rainy") {
      const garden = open.find(r => r.type === "garden" && available(r));
      if (!garden) continue;
      const child = walk(resident, home, garden);
      if (child) add({ ...child, profileId: null, bodyScale: 0.72, carryProp: "none" });
      continue;
    }
    if (present.has(resident.id)) continue;
    if (minute === resident.workStart - 15 && resident.workRoomId && !isWeekendDay(s.day)) {
      const office = byId.get(resident.workRoomId);
      const start = home ?? door;
      if (!start || !office || !available(office) || (office.type === "commercial" && s.city?.event === "typhoon")) continue;
      const p = walk(resident, start, office, true);
      if (p) add(p);
    } else if (minute === 1140 && home && resident.partnerId && resident.id < resident.partnerId && !present.has(resident.partnerId)) {
      const partner = life.residents.find(r => r.id === resident.partnerId && r.homeRoomId === home.id);
      const dining = open.find(r => (r.type === "hotel_restaurant" || r.type === "foodcourt") && available(r, 2));
      if (!partner || !dining) continue;
      const a = walk(resident, home, dining), b = walk(partner, home, dining);
      if (!a || !b) continue;
      pairWalkers(a, b);
      a.socialBubble = b.socialBubble = "heart";
      add(a);
      add(b);
    } else if (minute === 1230 && home && resident.shopDay === getDayOfWeek(s.day)) {
      const mall = open.find(r => r.type === "mall" && available(r));
      if (!mall) continue;
      const p = walk(resident, home, mall);
      if (p) add(p);
    }
  }
  return trips;
}
