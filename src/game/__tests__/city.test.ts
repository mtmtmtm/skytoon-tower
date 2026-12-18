import { describe, expect, it } from "vitest";
import {
  CITY_COST, cityDemand, cityPurchase, createCity, harbourFlats, parseCity,
  parkingDemand, scheduledEvent, startTyphoon, stepCity,
} from "../city";
import { createFreshTowerState, makeRoom } from "../presets";
import { stepSimulation } from "../simulation";
import type { GameStoreState } from "../types";

function game() {
  return { ...createFreshTowerState(), city: createCity(), speed: 1, lastSoundEvent: null } as GameStoreState;
}

describe("Hong Kong city events", () => {
  it("preserves the random calendar across saves with one of each event every year", () => {
    for (let seed = 0; seed < 20; seed++) {
      const saved = parseCity(JSON.parse(JSON.stringify(createCity(seed))));
      expect(saved.calendarSeed).toBe(seed);
      const events = Array.from({ length: 12 }, (_, i) => scheduledEvent(i + 2, saved.calendarSeed));
      expect(new Set(events.filter(Boolean)).size).toBe(7);
    }
  });

  it("bills only unprotected basement parking, once per rainstorm", () => {
    const s = game();
    const basement = makeRoom("carpark", -1, 0, 0);
    s.rooms = [basement, makeRoom("carpark", 0, 0, 0)];
    s.day = 4;
    expect(scheduledEvent(s.day)).toBe("rain");
    Object.assign(s, stepCity(s));
    expect(parkingDemand(s.city)).toBe(0);
    const before = s.funds;
    const protectedTower = { ...s, ...cityPurchase(s, "gates") };
    expect(parkingDemand(protectedTower.city)).toBeGreaterThan(0);
    s.timeMinutes = protectedTower.timeMinutes = 900;
    Object.assign(s, stepCity(s));
    expect(s.funds).toBe(before - 200 * basement.capacity);
    expect(stepCity(s)).toEqual({});
    expect(stepCity(protectedTower).funds).toBe(before - CITY_COST.gates);
  });

  it("closes offices, routes workers out and retires the relief shuttle", () => {
    const s = game();
    s.city = startTyphoon(s.city, 1, 480);
    expect(cityDemand(s.city, "commercial", 480)).toBe(0);
    const worker = s.people.find(p => p.role === "worker")!;
    Object.assign(worker, { state: "inside_room", floor: worker.targetFloor, col: worker.targetCol, row: worker.targetRow });
    const result = stepSimulation(s, 0.1);
    const leaving = result.people.find(p => p.id === worker.id)!;
    expect(leaving.destinationRoomId).toBeNull();
    expect(leaving.state).not.toBe("inside_room");
    expect(result.metrics.weather).toBe("rainy");
    const before = s.funds;
    Object.assign(s, cityPurchase(s, "shuttle"));
    expect(cityPurchase(s, "shuttle")).toBeNull();
    s.timeMinutes = 960;
    Object.assign(s, stepCity(s));
    expect(s.city.shuttle).toBe(false);
    expect(s.funds).toBe(before - CITY_COST.shuttle - 500);
  });

  it("requires an open venue and prevents overlapping bookings or same-day repeats", () => {
    const s = game();
    s.rooms = [makeRoom("mall", 0, 0, 0)];
    expect(cityPurchase(s, "celebrity")).toBeNull();
    s.rooms[0].connected = true;
    Object.assign(s, cityPurchase(s, "celebrity"));
    expect(cityDemand(s.city, "mall", 480)).toBe(3);
    expect(cityPurchase(s, "celebrity")).toBeNull();
    s.timeMinutes += 180;
    Object.assign(s, stepCity(s));
    expect(s.city.event).toBeNull();
    expect(cityPurchase(s, "celebrity")).toBeNull();
    s.day++;
    expect(cityPurchase(s, "celebrity")).toBeTruthy();
  });

  it("honours tea times, demolition and both holiday markets", () => {
    const s = game();
    s.rooms = [{ ...makeRoom("foodcourt", 0, 0, 0), connected: true }];
    Object.assign(s, cityPurchase(s, "cafe", s.rooms[0].id));
    expect(cityDemand(s.city, "foodcourt", 599)).toBe(1.8);
    expect(cityDemand(s.city, "foodcourt", 600)).toBe(1);
    expect(cityDemand(s.city, "foodcourt", 840)).toBe(1.8);
    s.rooms = [];
    Object.assign(s, stepCity(s));
    expect(s.city.cafeId).toBeNull();
    for (const day of [12, 13]) {
      s.day = day;
      Object.assign(s, stepCity(s));
      expect(s.city.event).toBe(day === 12 ? "christmas" : "lunar");
      expect(cityDemand({ ...s.city, decor: true }, "mall", 540)).toBeGreaterThan(cityDemand(s.city, "mall", 540));
    }
  });

  it("awards rent once per day only while a flat has a clear north view", () => {
    const s = game();
    const flat = { ...makeRoom("residential", 2, 0, 3), connected: true };
    const blocker = { ...flat, id: "blocker", type: "commercial" as const, row: 0 };
    expect(harbourFlats([flat, blocker])).toEqual([]);
    expect(harbourFlats([flat, { ...blocker, col: 1 }])).toEqual([flat]);
    s.rooms = [flat];
    s.day = 2;
    const before = s.funds;
    Object.assign(s, stepCity(s));
    expect(s.funds).toBe(before + 120);
    expect(stepCity(s)).toEqual({});
  });

  it("rejects malformed saved headlines and flags", () => {
    expect(parseCity({ event: ["rain"], gates: "true", nextEventDay: 0.5, shuttle: true,
      news: [null, { day: 1, en: "empty" }] })).toEqual(createCity());
    expect(parseCity(startTyphoon(createCity(), 1, 500))).toEqual(startTyphoon(createCity(), 1, 500));
  });
});
