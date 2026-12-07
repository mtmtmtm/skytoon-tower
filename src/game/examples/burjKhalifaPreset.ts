import { createInitialContracts, createInitialVipInspection, ROOM_DEFS } from "../constants";
import { assignLiftBanks, cellKey, computeCarRoadPath, updateRoomConnectivity } from "../pathfinding";
import { makeLiftShaft, makeRoom, type PresetTowerState } from "../presets";
import {
  computeMetrics,
  createNotification,
  getCarParkingSlotPos,
  makePerson,
  nextEntityId,
  RAMP_X,
  STREET_IN_Z,
  STREET_START_X,
} from "../simulation";
import type { CarAgent, PersonAgent, PersonRole, RoomInstance, RoomType } from "../types";

export function createBurjKhalifaTowerState(): PresetTowerState {
  const plotBounds = { minCol: 0, maxCol: 13, minRow: 0, maxRow: 9 };
  const bottom = -2;
  const top = 21;
  const lifts = assignLiftBanks([
    makeLiftShaft("standard", 5, 3, bottom, top),
    makeLiftShaft("express", 6, 3, bottom, top),
    makeLiftShaft("service", 7, 3, bottom, 18),
  ]);
  const occupied = new Set<string>();
  for (const shaft of lifts) {
    for (let floor = shaft.minFloor; floor <= shaft.maxFloor; floor++) {
      occupied.add(cellKey(floor, shaft.col, shaft.row));
    }
  }

  const rooms: RoomInstance[] = [];
  const place = (type: RoomType, floor: number, col: number, row: number, rotation: 0 | 1 | 2 | 3 = 0) => {
    const room = makeRoom(type, floor, col, row, rotation);
    const def = ROOM_DEFS[type];
    const needsOpening = room.heightFloors === 2 || type === "stairs" || type === "car_ramp";
    const lastFloor = needsOpening ? floor + 1 : floor;
    if (
      floor < Math.max(bottom, def.minFloor) || floor > def.maxFloor || lastFloor > top ||
      col < plotBounds.minCol || col + room.width - 1 > plotBounds.maxCol ||
      row < plotBounds.minRow || row + room.depth - 1 > plotBounds.maxRow
    ) {
      throw new Error(`Burj Khalifa: ${type} at ${cellKey(floor, col, row)} is out of bounds`);
    }

    // Reserve upper openings in the same grid as shafts so either placement order is checked.
    for (let level = floor; level <= lastFloor; level++) {
      for (let x = col; x < col + room.width; x++) {
        for (let z = row; z < row + room.depth; z++) {
          const tile = cellKey(level, x, z);
          if (occupied.has(tile)) throw new Error(`Burj Khalifa: ${type} conflicts at ${tile}`);
          occupied.add(tile);
        }
      }
    }
    rooms.push(room);
  };

  const horizontal = (type: RoomType, floor: number, row: number, start: number, end: number) => {
    for (let col = start; col <= end; col++) place(type, floor, col, row);
  };

  // Metro concourse to the east, with a west-climbing ramp linking the garage loops.
  place("metro", -2, 10, 0);
  place("car_ramp", -2, 6, 6, 2);
  for (const floor of [-2, -1]) {
    horizontal("corridor", floor, 4, 0, 9);
    horizontal("road", floor, 5, 0, 8);
    horizontal("road", floor, 6, 0, 5);
    place("road", floor, 8, 6);
    for (const col of [1, 3, 5, 8]) place("carpark", floor, col, 7, 2);
  }
  place("security", -1, 2, 2);

  // Dubai Mall. Two promenades loop around the fountain and its three open upper levels.
  place("cinema", 1, 0, 2);
  place("stage", 0, 2, 6, 2);
  for (let floor = 0; floor <= 3; floor++) {
    const walk = floor === 0 ? "lobby" : "corridor";
    for (const row of [0, 1, 4, 5, 8, 9]) horizontal(walk, floor, row, 0, 13);
    horizontal(walk, floor, 2, 4, 7);
    place(walk, floor, 4, 3);
    if (floor === 0 || floor === 3) {
      place("mall", floor, 0, 2);
      place("mall", floor, 2, 2);
    }
    if (floor === 0) {
      place("hotel_counter", floor, 8, 3);
      horizontal("garden", floor, 2, 8, 9);
    } else {
      place("mall", floor, 8, 2);
      for (const row of [6, 7]) horizontal("atrium", floor, row, 2, 7);
    }
    place("mall", floor, 10, 2);
    place("foodcourt", floor, 12, 2);
    for (const row of [6, 7]) {
      place(walk, floor, 0, row);
      place("garden", floor, 1, row);
      place("garden", floor, 12, row);
      place(walk, floor, 13, row);
    }
    place("mall", floor, 8, 6, 2);
    place("mall", floor, 10, 6, 2);
  }

  // The hotel has a north and south stem around a crossbar that steps from west to east.
  for (let floor = 4; floor <= 8; floor++) {
    const walk = floor === 5 ? "lobby" : "corridor";
    const west = floor <= 6;
    horizontal(walk, floor, 4, west ? 2 : 4, floor === 4 || !west ? 11 : 9);
    place(walk, floor, 8, 3);
    place(walk, floor, 8, 2);
    place(walk, floor, 8, 1);
    place(walk, floor, 6, 5);
    place(walk, floor, 6, 6);
    if (west) place("hotel", floor, 3, 2);
    if (floor > 4) {
      place(walk, floor, 7, 2);
      place("hotel_single", floor, 5, 2);
    }
    place("hotel", floor, 9, 2);
    place("hotel", floor, west ? 3 : 9, 5, 2);
    place("hotel_single", floor, 7, 5, 2);
    if (floor === 4) {
      place("pool", floor, 5, 1);
      place("housekeeping", floor, 9, 5, 2);
      place("garden", floor, 2, 5);
      place("garden", floor, 11, 5);
      place("garden", floor, 11, 6);
    }
    if (floor === 4 || floor === 5) {
      place("hotel_restaurant", floor, 5, 7, 2);
    } else {
      place("hotel", floor, west ? 5 : 6, 7, 2);
      place("garden", floor, 5, 6);
    }
    if (floor === 8) place("housekeeping", floor, 4, 5, 2);
  }

  // Residences keep the central stem as the balcony moves around the setbacks.
  for (let floor = 9; floor <= 14; floor++) {
    const walk = floor === 10 ? "lobby" : "corridor";
    const west = floor <= 11;
    horizontal(walk, floor, 4, west ? 3 : 4, west ? 9 : 10);
    place(walk, floor, 8, 3);
    place(walk, floor, 8, 2);
    place("residential", floor, 4, 5, 2);
    place("residential", floor, 7, 5, 2);
    place("garden", floor, west ? 3 : 10, 5);
    if (west) {
      place("gym", floor, 3, 2);
      place("toilet", floor, 6, 2);
      place("garden", floor, 3, 6);
      place("garden", floor, 3, 7);
    } else {
      place("gym", floor, 9, 2);
      place("toilet", floor, 3, 3);
      place("garden", floor, 3, 4);
    }
  }

  // The corporate floors step in again before the service shaft terminates at 18F.
  for (let floor = 15; floor <= 18; floor++) {
    const walk = floor === 15 ? "lobby" : "corridor";
    horizontal(walk, floor, 4, floor <= 16 ? 4 : 5, floor <= 16 ? 10 : 9);
    place("commercial", floor, 5, 5, 2);
    if (floor <= 16) {
      place(floor === 15 ? "commercial" : "conference", floor, 8, 2);
      place("conference", floor, 8, 5, 2);
      place("garden", floor, 4, 5);
    } else {
      place(floor === 17 ? "security" : "medical", floor, 8, 2);
      place("garden", floor, 9, 5);
      place("garden", floor, 9, 6);
    }
  }

  // At the Top. The 5×4 crown wraps the two passenger lifts and a rooftop helipad.
  for (const floor of [19, 20]) {
    horizontal("corridor", floor, 4, 5, 9);
    horizontal("corridor", floor, 3, 7, 9);
    place(floor === 19 ? "museum" : "hotel_restaurant", floor, 6, 5, 2);
    place("garden", floor, 5, 5);
    place("garden", floor, 5, 6);
    place("garden", floor, 9, 5);
  }
  horizontal("corridor", 21, 4, 5, 6);
  horizontal("corridor", 21, 5, 5, 6);
  horizontal("garden", 21, 6, 6, 9);
  place("garden", 21, 5, 6);
  place("helipad", 21, 7, 3, 3);

  const connectedRooms = updateRoomConnectivity(rooms, lifts, plotBounds);
  const southEntrance = { floor: 0, col: 8, row: 9 };
  const metroConcourse = { floor: -1, col: 9, row: 4 };
  const people: PersonAgent[] = [];
  const commuters = connectedRooms.filter(({ type }) =>
    type === "commercial" || type === "residential" || type === "mall" || type === "foodcourt",
  );
  const admit = (role: PersonRole, start: typeof southEntrance, destination: RoomInstance) => {
    const person = makePerson(role, start, destination, connectedRooms, lifts);
    if (person) people.push(person);
  };
  for (let i = 0; i < 36; i++) {
    const destination = commuters[(i * 7) % commuters.length];
    const role = destination.type === "commercial" ? "worker" :
      destination.type === "residential" ? "resident" : "shopper";
    admit(role, i % 3 === 0 ? metroConcourse : southEntrance, destination);
  }
  for (const room of connectedRooms.filter(({ type }) => type === "security" || type === "housekeeping")) {
    admit(room.type === "security" ? "security_guard" : "cleaner", southEntrance, room);
  }

  const cars: CarAgent[] = [];
  const arrivalBays = connectedRooms.filter(({ type, col }) => type === "carpark" && (col === 1 || col === 3)).slice(0, 3);
  for (const bay of arrivalBays) {
    const roadPath = computeCarRoadPath(bay, connectedRooms, plotBounds);
    if (!roadPath) continue;
    const slot = getCarParkingSlotPos(bay, 0);
    const progress = 0.04 + cars.length * 0.2;
    cars.push({
      id: nextEntityId("car"),
      color: ["#38bdf8", "#f8fafc", "#f59e0b"][cars.length],
      style: "sedan",
      state: "arriving",
      x: STREET_START_X + (RAMP_X - STREET_START_X) * progress,
      y: 0,
      z: STREET_IN_Z,
      rotationY: Math.PI,
      parkedRoomId: bay.id,
      parkedFloor: bay.floor,
      parkedCol: slot.col,
      parkedRow: slot.row,
      slotIndex: 0,
      ownerPersonId: null,
      progress,
      roadPath,
    });
  }

  const timeMinutes = 9 * 60;
  const day = 1;
  const stars = 5;
  return {
    funds: 260000,
    day,
    timeMinutes,
    stars,
    sandboxMode: false,
    plotBounds,
    rooms: connectedRooms,
    lifts,
    people,
    cars,
    metrics: computeMetrics(connectedRooms, lifts, people, cars, undefined, timeMinutes, day, stars),
    telemetryHistory: [],
    contracts: createInitialContracts(),
    vipInspection: createInitialVipInspection(),
    visualEffects: [],
    notifications: [createNotification(
      "info",
      "Welcome to Burj Khalifa! Ride the express lift from the Dubai Metro to At the Top.",
      "歡迎來到哈里發塔！從杜拜地鐵搭乘高速電梯直達高空觀景台。",
    )],
  };
}
