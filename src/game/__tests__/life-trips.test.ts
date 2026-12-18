import { describe, expect, it } from "vitest";
import { createLife, findResidentForAgent, getAgentLifeVisual, syncPopulation } from "../life";
import { startDailyTrips } from "../lifeTrips";
import { createDemoTowerState } from "../presets";
import { getRoomCenterCol, getRoomCenterRow, stepSimulation } from "../simulation";
import { createCity, startTyphoon } from "../city";
import type { GameStoreState } from "../types";

function tower() {
  const game = { ...createDemoTowerState(), life: createLife(), city: createCity(),
    people: [], speed: 1, lastSoundEvent: null } as unknown as GameStoreState;
  syncPopulation(game.life, game.rooms, game.day);
  const office = game.rooms.find(r => r.type === "commercial" && r.connected)!;
  const flat = game.rooms.find(r => r.type === "residential" && r.connected)!;
  const employee = { ...game.life.residents[0], homeRoomId: flat.id, workRoomId: office.id, workStart: 495 };
  game.life.residents = [employee];
  return { game, employee, office, flat };
}

describe("daily trips", () => {
  it("sends a named worker to the right office once and back to their own flat after work", () => {
    const { game, employee, office, flat } = tower();
    const trips = startDailyTrips(game.life, game, 32);
    expect(trips).toHaveLength(1);
    game.people = trips;
    expect(findResidentForAgent(game.life, trips[0])).toBe(employee);
    expect(trips[0].destinationRoomId).toBe(office.id);
    expect(startDailyTrips(game.life, game, 32)).toHaveLength(0);
    game.timeMinutes = employee.workEnd;
    Object.assign(trips[0], { state: "inside_room", floor: office.floor,
      col: getRoomCenterCol(office), row: getRoomCenterRow(office) });
    const after = stepSimulation(game, .1);
    expect(after.people.find(p => p.id === trips[0].id)?.destinationRoomId).toBe(flat.id);
  });

  it("does not dispatch closed-office commuters, even with a vacant lift", () => {
    const { game } = tower();
    game.city = startTyphoon(game.city, 1, 480);
    expect(startDailyTrips(game.life, game, 32)).toHaveLength(0);
  });

  it("routes partners to the same dinner and ties takeaway bags to a completed meal", () => {
    const { game, employee, flat } = tower();
    employee.id = "a";
    employee.partnerId = "b";
    game.life.residents.push({ ...employee, id: "b", partnerId: "a" });
    game.timeMinutes = 1140;
    game.people = startDailyTrips(game.life, game, 76);
    expect(game.people).toHaveLength(2);
    const [a, b] = game.people;
    expect(a.pairId).toBe(b.id);
    expect(a.destinationRoomId).toBe(b.destinationRoomId);
    const diner = game.rooms.find(r => r.id === a.destinationRoomId)!;
    expect(getAgentLifeVisual(a, 1140, 1, flat, diner, employee)).toBe("date");
    Object.assign(a, { state: "inside_room", staySeconds: 0, floor: diner.floor,
      col: getRoomCenterCol(diner), row: getRoomCenterRow(diner) });
    const after = stepSimulation(game, .1).people.find(p => p.id === a.id)!;
    expect(after.destinationRoomId).toBe(flat.id);
    expect(after.hasTakeaway).toBe(diner.type === "foodcourt");
  });
});
