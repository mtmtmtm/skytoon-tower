import { beforeEach, expect, it } from "vitest";
import { useGameStore } from "../../store/useGameStore";
import { TILE_SIZE } from "../constants";
import { getNextQueueStep } from "../pathfinding";
import { makeLiftShaft, makeRoom } from "../presets";
import { makePerson, sampleGarageLane } from "../simulation";
import { parseAndMigrateTowerJson } from "../storage";

const game = useGameStore.getState;
beforeEach(() => {
  game().startFreshTower();
  useGameStore.setState({ speed: 1, timeMinutes: 120, funds: 200_000, researchPoints: 120 });
});

it.each([true, false])("preserves both drive and dispatch capacity, research first = %s", (researchFirst) => {
  const id = game().lifts[0].id;
  if (researchFirst) expect(game().unlockTech("smart_dispatch")).toBe(true);
  expect(game().upgradeLift(id)).toBe(true);
  expect(game().upgradeLift(id)).toBe(true);
  if (!researchFirst) expect(game().unlockTech("smart_dispatch")).toBe(true);
  game().tick(0.05);
  expect(game().lifts[0].car.capacity).toBe(20);
  const json = game().exportTowerJson();
  expect(parseAndMigrateTowerJson(json)?.lifts[0].car.capacity).toBe(20);
  expect(game().importTowerJson(json)).toBe(true);
  game().tick(0.05);
  expect(game().lifts[0].car.capacity).toBe(20);
});

function setupBank(extraFloors: number[]) {
  const origin = makeLiftShaft("standard", 4, 3, 0, 3);
  const sibling = makeLiftShaft("standard", 5, 3, 0, 3);
  origin.car.currentFloor = 3;
  const exit = makeRoom("corridor", 3, 4, 4);
  const rooms = [makeRoom("lobby", 0, 4, 4), exit, ...extraFloors.map(f => makeRoom("corridor", f, 5, 4))];
  const p = makePerson("worker", { floor: 0, col: 4, row: 4 }, exit, rooms, [origin])!;
  p.state = "waiting_lift";
  p.waitingShaftId = origin.id;
  p.walkSpeed = 1;
  useGameStore.setState({ rooms, lifts: [sibling, origin], people: [p], cars: [] });
  return p;
}

it.each([[0], [3]])("prevents a sibling with only a floor %i landing from accepting the trip", floor => {
  const p = setupBank([floor]);
  game().tick(0.05);
  expect(game().lifts[0].car.state).toBe("idle");
  expect(game().people[0].waitingShaftId).toBe(p.waitingShaftId);
});

it("walks to the sibling door before boarding and rejoins the original corridor after the ride", () => {
  const p = setupBank([0, 3]);
  game().tick(0.05);
  const helper = () => game().lifts[0].car;
  expect(helper().boardingIds).toEqual([p.id]);
  expect(helper().passengerIds).toEqual([]);
  expect(game().people[0].route.slice(0, 2)).toMatchObject([
    { kind: "lift", shaftId: helper().shaftId, col: 5, row: 4 },
    { kind: "walk", toFloor: 3, col: 4, row: 4 },
  ]);
  for (let i = 0; i < 7; i++) game().tick(0.05);
  expect(game().people[0].col).toBeGreaterThan(4);
  expect(game().people[0].col).toBeLessThan(5);
  expect(helper().passengerIds).toEqual([]);
  for (let i = 0; i < 20 && !helper().passengerIds.length; i++) game().tick(0.05);
  expect(helper().passengerIds).toEqual([p.id]);
  expect(game().people[0].col).toBeGreaterThan(4.5);
  expect(helper().state).toBe("doors_open");
});

it("does not route queues through a missing corridor tile", () => {
  const rooms = [makeRoom("corridor", 0, 4, 4), makeRoom("corridor", 0, 6, 4)];
  expect(getNextQueueStep(0, 4, 4, 6, 4, rooms)).toBeNull();
  expect(getNextQueueStep(0, 4, 4, 5, 4, rooms)).toBeNull();
});

it("holds a fast follower behind a slower walker in the same lane", () => {
  const rooms = [1, 2, 3].map(c => makeRoom("corridor", 0, c, 4));
  const walkers = [1, 1.25].map((col, i) => {
    const p = makePerson("worker", { floor: 0, col: 1, row: 4 }, rooms[2], rooms, [])!;
    return { ...p, col, walkSpeed: i ? 0.75 : 1.3, laneOffset: 0 };
  });
  useGameStore.setState({ rooms, people: walkers, cars: [], lifts: [] });
  game().tick(0.1);
  const [back, front] = game().people;
  expect(front.col).toBeGreaterThan(1.25);
  expect(front.col - back.col).toBeGreaterThan(0.22);
});

it("brakes through a garage corner and eases into the final bay", () => {
  const lane = [[0, 5], [1, 5], [2, 5], [2, 6], [2, 7]].map(([col, row]) => ({ col, row, floor: -1 }));
  const sample = (t: number) => sampleGarageLane(lane, t, true, 0);
  const travel = (t: number) => {
    const a = sample(t - 0.01), b = sample(t);
    return Math.hypot(a.x - b.x, a.z - b.z);
  };
  expect(travel(0.2)).toBeCloseTo(TILE_SIZE * 0.04);
  expect(travel(0.5)).toBeLessThan(travel(0.2) * 0.6);
  expect(sample(0.5).rotY).toBeCloseTo(-Math.PI / 4);
  expect(travel(1)).toBeLessThan(travel(0.2) * 0.1);
});
