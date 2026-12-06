import { expect, it } from "vitest";
import { LIFT_DEFS, ROOM_DEFS } from "../constants";
import type { LiftShaft, PersonAgent, RoomInstance } from "../types";
import { useGameStore } from "../../store/useGameStore";

it("leaves an intermediate queue waiting when the arriving car is already full, then returns", () => {
  useGameStore.getState().startFreshTower();
  const rooms: RoomInstance[] = [0, 1, 3].map((floor) => ({
    id: `landing-${floor}`,
    type: "lobby",
    floor,
    col: 4,
    row: 4,
    width: 1,
    depth: 1,
    facing: "s",
    connected: true,
    occupants: 0,
    capacity: 16,
    satisfaction: 90,
    dailyRevenue: 0,
    variant: 0,
  }));
  rooms.push({
    id: "office",
    type: "commercial",
    floor: 3,
    col: 3,
    row: 5,
    width: 3,
    depth: 2,
    facing: "n",
    connected: true,
    occupants: 0,
    capacity: ROOM_DEFS.commercial.capacity,
    satisfaction: 90,
    dailyRevenue: 0,
    variant: 0,
  });
  const capacity = LIFT_DEFS.standard.carCapacity;
  const people: PersonAgent[] = Array.from(
    { length: capacity + 1 },
    (_, i) => ({
      id: `person-${i}`,
      role: "worker",
      floor: i < capacity ? 0.9 : 1,
      col: 4,
      row: i < capacity ? 3 : 4,
      targetFloor: 3,
      targetCol: 4,
      targetRow: 5,
      homeRoomId: "office",
      destinationRoomId: "office",
      carId: null,
      state: i < capacity ? "riding_lift" : "waiting_lift",
      stress: 0,
      waitSeconds: 0,
      staySeconds: 0,
      shirtColor: "#38bdf8",
      pantsColor: "#334155",
      skinColor: "#fde6c4",
      ridingCarId: i < capacity ? "car" : null,
      waitingShaftId: i < capacity ? null : "shaft",
      queueIndex: i < capacity ? -1 : 0,
      queueTimestamp: i,
      rejectedByFullTimer: 0,
      route: [
        {
          kind: "lift",
          fromFloor: i < capacity ? 0 : 1,
          toFloor: 3,
          col: 4,
          row: 4,
          shaftId: "shaft",
        },
        { kind: "walk", fromFloor: 3, toFloor: 3, col: 4, row: 5 },
      ],
    }),
  );
  const shaft: LiftShaft = {
    id: "shaft",
    type: "standard",
    col: 4,
    row: 3,
    doorFacing: "s",
    minFloor: 0,
    maxFloor: 3,
    policy: "balanced",
    speedFloorsPerSec: LIFT_DEFS.standard.speedFloorsPerSec,
    tripsToday: 0,
    fullRejectionsToday: 0,
    totalWaitSamples: 0,
    totalWaitTimeSec: 0,
    avgWaitSec: 0,
    car: {
      id: "car",
      shaftId: "shaft",
      currentFloor: 0.9,
      targetFloor: 1,
      direction: 1,
      doorTimer: 0,
      passengerIds: people.slice(0, capacity).map((p) => p.id),
      capacity,
      state: "moving",
      isFull: true,
    },
  };
  useGameStore.setState({
    rooms,
    lifts: [shaft],
    people,
    cars: [],
    timeMinutes: 120,
    speed: 1,
  });
  useGameStore.getState().tick(0.1);
  const arrived = useGameStore.getState();
  const waiter = arrived.people.find((p) => p.id === `person-${capacity}`);
  expect(arrived.lifts[0].car.passengerIds).toHaveLength(capacity);
  expect(waiter?.state).toBe("waiting_lift");
  expect(waiter?.rejectedByFullTimer).toBeGreaterThan(0);
  let pickedUp = false;
  for (let tick = 0; tick < 300 && !pickedUp; tick++) {
    useGameStore.getState().tick(0.1);
    const state = useGameStore.getState();
    expect(state.lifts[0].car.passengerIds.length).toBeLessThanOrEqual(
      capacity,
    );
    pickedUp =
      state.people.find((p) => p.id === `person-${capacity}`)?.state ===
      "riding_lift";
  }
  expect(pickedUp).toBe(true);
});
