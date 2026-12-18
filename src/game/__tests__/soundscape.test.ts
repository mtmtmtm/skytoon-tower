import { describe, expect, it } from "vitest";
import { roomLevels, sampleTower } from "../soundscape";
import { musicPeriod } from "../towerMusic";
import type { CarAgent, PersonAgent, RoomInstance } from "../types";

function floor() {
  return {
    activeFloor: 4, cutawayEnabled: true, timeMinutes: 9 * 60,
    metrics: { floorFootfall: { 4: 400 }, weather: "sunny" as const },
    cars: [], rooms: [] as RoomInstance[], people: [] as PersonAgent[],
  };
}

describe("Tower soundscape", () => {
  it("does not turn historical traffic, queues or paused pedestrians into steps", () => {
    const state = floor();
    expect(roomLevels(sampleTower(state, 40))).toMatchObject({ lobby: 0, mall: 0, steps: 0, typing: 0 });
    state.people = [
      { state: "waiting_lift", floor: 4 }, { state: "walking", floor: 3 },
      { state: "walking", floor: 4, microPauseTimer: 1 },
    ] as PersonAgent[];
    expect(roomLevels(sampleTower(state, 40)).steps).toBe(0);
    state.people[2].microPauseTimer = 0;
    expect(roomLevels(sampleTower(state, 40)).steps).toBeGreaterThan(0);
  });

  it("only mixes occupied office desks into their own floor", () => {
    const state = floor();
    const room = { type: "commercial", floor: 4, connected: true, occupants: 0 } as RoomInstance;
    state.rooms = [room];
    expect(roomLevels(sampleTower(state, 50)).typing).toBe(0);
    room.occupants = 4;
    const occupied = roomLevels(sampleTower(state, 50));
    expect(occupied.typing).toBeGreaterThan(0);
    expect(occupied.office).toBeGreaterThan(0);
    state.activeFloor = 5;
    expect(roomLevels(sampleTower(state, 50)).typing).toBe(0);
    state.cutawayEnabled = false;
    room.floor = 0;
    expect(roomLevels(sampleTower(state, 50))).toMatchObject({ indoors: false, typing: 0, office: 0 });
  });

  it("fades crowds outdoors and at night and leaves car parks quiet when parked", () => {
    const state = floor();
    state.people = Array.from({ length: 12 }, () => ({ state: "walking", floor: 4 } as PersonAgent));
    const sc = sampleTower(state, 35);
    expect(roomLevels({ ...sc, cutawayEnabled: false, camDist: 130 }).lobby).toBeLessThan(roomLevels(sc).lobby);
    expect(roomLevels({ ...sc, hour: 0 }).lobby).toBeLessThan(roomLevels(sc).lobby);
    const garage = sampleTower({
      ...state, activeFloor: -1,
      cars: [{ state: "parked", y: -2.6 }, { state: "arriving", y: 0 }] as CarAgent[],
    }, 60);
    expect(garage.vehicles).toBe(0);
  });

  it("muffles voices in occupied flats and tracks sales only on the selected floor", () => {
    const state = floor();
    state.rooms = [
      { type: "residential", floor: 4, occupants: 3, connected: true },
      { type: "mall", floor: 3, occupants: 5, dailyRevenue: 200, connected: true },
    ] as RoomInstance[];
    const home = sampleTower(state, 32);
    expect(home.shopRevenue).toBeUndefined();
    expect(roomLevels(home).lobby).toBeGreaterThan(0);
    state.activeFloor = 3;
    const mall = sampleTower(state, 32);
    expect(mall.shopRevenue).toBe(200);
    expect(roomLevels(home).voiceCutoff).toBeLessThan(roomLevels(mall).voiceCutoff);
  });

  it("uses separate morning, day and evening music", () => {
    expect([5, 6, 10, 11, 17, 18, 23].map(musicPeriod))
      .toEqual(["evening", "morning", "morning", "day", "day", "evening", "evening"]);
  });
});
