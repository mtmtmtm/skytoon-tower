import { createInitialContracts, createInitialVipInspection } from "../constants";
import { assignLiftBanks, computeCarRoadPath, updateRoomConnectivity } from "../pathfinding";
import { makeLiftShaft, makeRoom, type PresetTowerState } from "../presets";
import { computeMetrics, createNotification, getCarParkingSlotPos, makePerson, nextEntityId, RAMP_X, STREET_IN_Z, STREET_START_X } from "../simulation";
import type { CarAgent, PersonAgent, RoomInstance, RoomType } from "../types";

/** Hong Kong IFC and the Four Seasons, arranged around a continuous concourse. */
export function createHkIfcTowerState(): PresetTowerState {
  const plotBounds = { minCol: 0, maxCol: 13, minRow: 0, maxRow: 9 };
  const lifts = assignLiftBanks([
    makeLiftShaft("standard", 3, 3, -2, 9),
    makeLiftShaft("express", 5, 3, -2, 9),
    makeLiftShaft("standard", 10, 3, 0, 9),
    makeLiftShaft("service", 12, 3, 0, 9),
  ]);
  const rooms: RoomInstance[] = [];
  const occupied = new Set<string>();
  const key = (f: number, c: number, r: number) => `${f},${c},${r}`;
  for (const lift of lifts) for (let f = lift.minFloor; f <= lift.maxFloor; f++) occupied.add(key(f, lift.col, lift.row));
  const add = (type: RoomType, f: number, c: number, r: number, variant = 0) => {
    const room = makeRoom(type, f, c, r);
    for (let x = c; x < c + room.width; x++) for (let z = r; z < r + room.depth; z++) {
      if (x > 13 || z > 9 || occupied.has(key(f, x, z))) throw new Error(`IFC overlap: ${type} ${f}/${x}/${z}`);
      if ((room.heightFloors === 2 || type === "stairs" || type === "car_ramp") && occupied.has(key(f + 1, x, z))) throw new Error(`IFC opening blocked: ${type}`);
    }
    for (let x = c; x < c + room.width; x++) for (let z = r; z < r + room.depth; z++) {
      occupied.add(key(f, x, z));
      if (room.heightFloors === 2 || type === "stairs" || type === "car_ramp") occupied.add(key(f + 1, x, z));
    }
    room.variant = variant;
    rooms.push(room);
  };
  // Reserve the 2-level 4×10×2 Airport Express Subway Station (B2–B1 East wing), cinema, and car ramp first.
  add("metro", -2, 10, 0);
  add("cinema", 1, 0, 1);
  add("car_ramp", -2, 6, 5);
  // Each floor has a continuous east-west pedestrian spine in front of the lift doors (meeting B2–B1 Subway at col 10).
  for (let f = -2; f <= 9; f++) {
    const maxCol = f < 0 ? 10 : 14;
    for (let c = 0; c < maxCol; c++) add(f < 0 ? "corridor" : f === 0 || f === 5 ? "lobby" : "corridor", f, c, 4);
  }
  add("corridor", 1, 0, 3);
  for (let f = 0; f <= 8; f++) { add(f === 0 || f === 5 ? "lobby" : "corridor", f, 13, 2); add(f === 0 || f === 5 ? "lobby" : "corridor", f, 13, 3); }
  for (let c = 0; c < 10; c++) {
    if (c !== 6 && c !== 7) add("road", -1, c, 5);
    if (c !== 6 && c !== 7) add("road", -2, c, 5);
  }
  for (let c = 0; c < 10; c++) {
    add("road", -1, c, 6);
    add("road", -2, c, 6);
  }
  for (const f of [-2, -1]) for (const c of [0, 2, 4, 6, 8]) add("carpark", f, c, 7);
  add("security", -2, 0, 2); add("security", -2, 7, 2);
  add("security", -1, 0, 2); add("security", -1, 7, 2);
  add("mall", 0, 0, 2, 0); add("mall", 0, 7, 2, 1); add("hotel_counter", 0, 11, 2);
  add("stairs", 0, 6, 5); add("stairs", 0, 11, 5);
  for (const c of [3,4,5,7,8,9,10]) add("garden", 0, c, 5);
  for (const f of [1, 2]) {
    add("mall", f, 7, 2, f); add("foodcourt", f, 11, 1, f + 1);
    add("foodcourt", f, 0, 5, f - 1); add("mall", f, 3, 5, f + 1);
    add("toilet", f, 7, 5); add("garden", f, 10, 5);
  }
  for (const f of [3, 4]) {
    add("commercial", f, 0, 2, f - 3); add("commercial", f, 7, 2, f - 2);
    add(f === 3 ? "security" : "medical", f, 11, 1);
    add("commercial", f, 0, 5, f - 2); add("toilet", f, 4, 5); add("housekeeping", f, 8, 5);
  }
  add("conference", 5, 0, 2); add("gym", 5, 7, 2); add("pool", 5, 10, 1);
  for (const c of [3,4,5,6,7,8,9,10]) add("garden", 5, c, 5);
  for (const f of [6, 7, 8]) {
    add("commercial", f, 0, 2, f - 6); add("commercial", f, 0, 5, f - 5);
    add("hotel", f, 7, 2, f - 6); add("hotel_single", f, 11, 2, f - 5);
    add("residential", f, 7, 5, f - 6); add("hotel", f, 11, 5, f - 5);
  }
  add("hotel_restaurant", 9, 0, 2); add("helipad", 9, 10, 5);
  for (const c of [3,4,5,6,7,8,9]) add("garden", 9, c, 5);
  for (const ramp of rooms) {
    if (ramp.type === "car_ramp" && ramp.width >= ramp.depth && ramp.facing !== "w") ramp.facing = "e";
  }
  const connectedRooms = updateRoomConnectivity(rooms, lifts);
  const lobby = connectedRooms.find((r) => r.floor === 0 && r.type === "lobby")!;
  const destinations = connectedRooms.filter((r) => r.connected && ["commercial", "mall", "foodcourt", "residential"].includes(r.type));
  const people: PersonAgent[] = [];
  for (let i = 0; i < 32 && destinations.length; i++) {
    const dest = destinations[i % destinations.length];
    const role = i < 28 ? (dest.type === "commercial" ? "worker" : dest.type === "residential" ? "resident" : "shopper") : i < 30 ? "security_guard" : "cleaner";
    const person = makePerson(role, lobby, dest, connectedRooms, lifts);
    if (person) people.push(person);
  }
  const cars: CarAgent[] = [];
  for (const bay of connectedRooms.filter((r) => r.type === "carpark" && r.floor === -1).slice(0, 3)) {
    const path = computeCarRoadPath(bay, connectedRooms, plotBounds);
    if (!path) continue;
    const pos = getCarParkingSlotPos(bay, 0);
    const progress = 0.04 + cars.length * 0.2;
    cars.push({ id: nextEntityId("car"), color: "#38bdf8", style: "sedan", state: "arriving", x: STREET_START_X + (RAMP_X - STREET_START_X) * progress, y: 0, z: STREET_IN_Z, rotationY: Math.PI, parkedRoomId: bay.id, parkedFloor: bay.floor, parkedCol: pos.col, parkedRow: pos.row, slotIndex: 0, ownerPersonId: null, progress, roadPath: path });
  }
  const metrics = computeMetrics(connectedRooms, lifts, people, cars, undefined, 480, 1, 4);
  return { funds: 185000, day: 1, timeMinutes: 480, stars: 4, sandboxMode: false, plotBounds, rooms: connectedRooms, lifts, people, cars, metrics, telemetryHistory: [], contracts: createInitialContracts(), vipInspection: createInitialVipInspection(), visualEffects: [], notifications: [createNotification("info", "Welcome to Hong Kong IFC and the Four Seasons! Connect finance, shopping and hospitality across the harbourfront.", "歡迎來到香港國際金融中心及四季酒店！連接金融、購物與酒店，打造繁盛的海濱地標。") ] };
}


