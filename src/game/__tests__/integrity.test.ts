import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAVE_STORAGE_KEY } from "../constants";
import { useGameStore } from "../../store/useGameStore";

function mockStorage() {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  return values;
}

describe("tower integrity", () => {
  beforeEach(() => useGameStore.getState().loadDemoTower());
  afterEach(() => vi.unstubAllGlobals());

  it("starts with non-overlapping room footprints and lift wells", () => {
    const { rooms, lifts, people, cars } = useGameStore.getState();
    expect(new Set(people.map((person) => person.id)).size).toBe(people.length);
    expect(new Set(cars.map((car) => car.id)).size).toBe(cars.length);
    const occupied = new Set<string>();
    const occupy = (floor: number, col: number, row: number) => {
      const cell = `${floor}:${col}:${row}`;
      expect(occupied.has(cell), `overlapping cell ${cell}`).toBe(false);
      occupied.add(cell);
    };
    for (const room of rooms) {
      for (let col = room.col; col < room.col + room.width; col++) {
        for (let row = room.row; row < room.row + room.depth; row++) {
          occupy(room.floor, col, row);
        }
      }
    }
    for (const lift of lifts) {
      for (let floor = lift.minFloor; floor <= lift.maxFloor; floor++) {
        occupy(floor, lift.col, lift.row);
      }
    }
  });

  it("rejects fractional and non-finite construction coordinates", () => {
    const { canPlaceAt } = useGameStore.getState();
    for (const value of [NaN, Infinity, -Infinity, 0.5]) {
      expect(canPlaceAt("corridor", value, 0, 0).ok).toBe(false);
      expect(canPlaceAt("corridor", 0, value, 0).ok).toBe(false);
      expect(canPlaceAt("corridor", 0, 0, value).ok).toBe(false);
    }
  });

  it("pauses world time and moving entities", () => {
    useGameStore.getState().setSpeed(0);
    const before = useGameStore.getState();
    const snapshot = JSON.stringify([
      before.timeMinutes,
      before.people,
      before.cars,
      before.lifts,
    ]);
    useGameStore.getState().tick(0.1);
    const after = useGameStore.getState();
    expect(
      JSON.stringify([
        after.timeMinutes,
        after.people,
        after.cars,
        after.lifts,
      ]),
    ).toBe(snapshot);
  });

  it("preserves in-flight riders and queue priority when building an unrelated corridor", () => {
    for (let tick = 0; tick < 80; tick++) {
      const people = useGameStore.getState().people;
      if (
        people.some((p) => p.state === "riding_lift") &&
        people.some((p) => p.state === "waiting_lift")
      )
        break;
      useGameStore.getState().tick(0.1);
    }
    useGameStore.getState().setSpeed(0);
    const before = useGameStore.getState();
    const riders = before.people.filter((p) => p.state === "riding_lift");
    const waiters = before.people.filter((p) => p.state === "waiting_lift");
    expect(riders.length).toBeGreaterThan(0);
    expect(waiters.length).toBeGreaterThan(0);
    before.setTool("corridor");
    expect(useGameStore.getState().placeAt(8, 0, 0)).toBe(true);
    const after = useGameStore.getState();
    for (const rider of riders) {
      expect(after.people.find((p) => p.id === rider.id)).toMatchObject({
        state: "riding_lift",
        ridingCarId: rider.ridingCarId,
        floor: rider.floor,
      });
      expect(
        after.lifts.find((l) => l.car.id === rider.ridingCarId)?.car
          .passengerIds,
      ).toContain(rider.id);
    }
    for (const waiter of waiters)
      expect(after.people.find((p) => p.id === waiter.id)).toMatchObject({
        state: "waiting_lift",
        queueTimestamp: waiter.queueTimestamp,
        waitingShaftId: waiter.waitingShaftId,
      });
  });

  it("clears references to a demolished lift while keeping people on valid routes", () => {
    const shaft = useGameStore.getState().lifts[0];
    for (let tick = 0; tick < 30; tick++) useGameStore.getState().tick(0.1);
    expect(useGameStore.getState().demolishAt(0, shaft.col, shaft.row)).toBe(
      true,
    );
    const after = useGameStore.getState();
    expect(after.lifts.some((lift) => lift.id === shaft.id)).toBe(false);
    for (const person of after.people) {
      expect(person.ridingCarId).not.toBe(shaft.car.id);
      expect(person.waitingShaftId).not.toBe(shaft.id);
      expect(person.route.some((step) => step.shaftId === shaft.id)).toBe(
        false,
      );
    }
  });

  it("rejects corrupt and incompatible saves without replacing the current tower", () => {
    const values = mockStorage();
    const beforeRooms = useGameStore.getState().rooms;
    for (const invalid of [
      "{",
      "null",
      "{}",
      JSON.stringify({ version: 1, rooms: [], lifts: [] }),
    ]) {
      values.set(SAVE_STORAGE_KEY, invalid);
      expect(useGameStore.getState().loadFromLocalStorage()).toBe(false);
      expect(useGameStore.getState().rooms).toEqual(beforeRooms);
    }
    useGameStore.getState().saveToLocalStorage();
    const save = JSON.parse(values.get(SAVE_STORAGE_KEY)!);
    save.rooms[0].row = 100;
    values.set(SAVE_STORAGE_KEY, JSON.stringify(save));
    expect(useGameStore.getState().loadFromLocalStorage()).toBe(false);
    expect(useGameStore.getState().rooms).toEqual(beforeRooms);
  });

  it("restores saved lifts without orphaned passengers or occupied parking bays", () => {
    mockStorage();
    useGameStore.getState().setSpeed(4);
    for (let tick = 0; tick < 120; tick++) useGameStore.getState().tick(0.1);
    expect(useGameStore.getState().saveToLocalStorage()).toBe(true);
    expect(useGameStore.getState().loadFromLocalStorage()).toBe(true);
    const state = useGameStore.getState();
    for (const lift of state.lifts) {
      expect(lift.car.passengerIds.length).toBeLessThanOrEqual(
        lift.car.capacity,
      );
      for (const passengerId of lift.car.passengerIds) {
        expect(
          state.people.some(
            (person) =>
              person.id === passengerId && person.ridingCarId === lift.car.id,
          ),
        ).toBe(true);
      }
    }
    for (const room of state.rooms.filter((room) => room.type === "carpark")) {
      expect(room.occupants).toBe(
        state.cars.filter(
          (car) => car.parkedRoomId === room.id && car.state === "parked",
        ).length,
      );
    }
  });
});
