import { describe, expect, it } from "vitest";
import { computeRoomActivityPose, getRoomActivityLabel } from "../roomActivityLayout";
import { TILE_SIZE, colToWorldX, rowToWorldZ } from "../constants";
import type { RoomInstance, RoomType } from "../types";

const types: RoomType[] = ["corridor", "lobby", "door", "garden", "road", "car_ramp", "carpark", "mall", "foodcourt", "commercial", "residential", "stairs", "toilet", "housekeeping", "security", "hotel_counter", "hotel_single", "hotel", "gym", "pool", "conference", "hotel_restaurant", "medical", "cinema", "ski", "arcade", "sport_center", "kid_center", "helipad", "metro", "cathedral"];
const room = (type: RoomType): RoomInstance => ({ id: type, type, floor: 1, col: 2, row: 3, width: 3, depth: 2, facing: "s", connected: true, occupants: 3, capacity: 12, satisfaction: 100, dailyRevenue: 0, variant: 0 });
const pose = (type: RoomType, slot = 0, t = 0, time = 720) => computeRoomActivityPose(room(type), slot, 3, t, 0.3, time);
describe("room activities", () => {
  it("produces finite poses within rotated room bounds", () => {
    for (const type of types) for (const facing of ["s", "e", "n", "w"] as const) for (const t of [0, 1.5, 4.2]) for (let slot = 0; slot < 3; slot++) {
      const r = { ...room(type), facing }; const p = computeRoomActivityPose(r, slot, 3, t, 0.3, 720);
      for (const value of Object.values(p)) if (typeof value === "number") expect(Number.isFinite(value)).toBe(true);
      const a = facing === "e" ? Math.PI / 2 : facing === "n" ? Math.PI : facing === "w" ? -Math.PI / 2 : 0;
      const dx = p.wx - colToWorldX(r.col + (r.width - 1) / 2), dz = p.wz - rowToWorldZ(r.row + (r.depth - 1) / 2);
      expect(Math.abs(dx * Math.cos(a) - dz * Math.sin(a))).toBeLessThanOrEqual((facing === "e" || facing === "w" ? r.depth : r.width) * TILE_SIZE * 0.4 + 1e-9);
      expect(Math.abs(dx * Math.sin(a) + dz * Math.cos(a))).toBeLessThanOrEqual((facing === "e" || facing === "w" ? r.width : r.depth) * TILE_SIZE * 0.4 + 1e-9);
    }
  });
  it("assigns the first three occupants different stations", () => {
    for (const type of types) {
      const positions = [0, 1, 2].map(i => { const p = pose(type, i); return `${p.wx.toFixed(5)},${p.wz.toFixed(5)}`; });
      expect(new Set(positions).size, type).toBe(3);
    }
  });
  it("moves in dynamic rooms", () => {
    for (const type of ["mall", "pool", "sport_center", "ski", "garden"] as const) {
      const a = pose(type), b = pose(type, 0, 1.5);
      expect(Math.hypot(a.wx - b.wx, a.wy - b.wy, a.wz - b.wz), type).toBeGreaterThan(0.001);
    }
  });
  it("sets horizontal and seated poses", () => {
    expect(Math.abs(pose("pool").bodyPitch)).toBeGreaterThan(1.4);
    expect(Math.abs(pose("hotel", 0, 0, 60).bodyPitch)).toBeGreaterThan(1.4);
    for (const type of ["cinema", "foodcourt", "commercial"] as const) expect(pose(type).seated).toBe(true);
  });
  it("provides labels in both languages", () => {
    for (const type of types) for (const lang of ["en", "zh"] as const) expect(getRoomActivityLabel(type, 0, 720, lang).length).toBeGreaterThan(0);
  });
});
