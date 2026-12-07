import { describe, expect, it } from "vitest";
import { computeRoomActivityPose, getRoomActivityLabel } from "../roomActivityLayout";
import { TILE_SIZE, colToWorldX, rowToWorldZ } from "../constants";
import type { RoomInstance, RoomType } from "../types";

const types: RoomType[] = [
  "corridor", "lobby", "door", "garden", "road", "car_ramp", "carpark",
  "mall", "foodcourt", "commercial", "residential", "stairs", "toilet",
  "housekeeping", "security", "hotel_counter", "hotel_single", "hotel",
  "gym", "pool", "conference", "hotel_restaurant", "medical", "cinema",
  "ski", "arcade", "sport_center", "kid_center", "helipad", "metro", "cathedral",
  "museum", "stage",
];

const room = (type: RoomType): RoomInstance => ({
  id: type,
  type,
  floor: 1,
  col: 2,
  row: 3,
  width: 3,
  depth: 2,
  facing: "s",
  connected: true,
  occupants: 3,
  capacity: 12,
  satisfaction: 100,
  dailyRevenue: 0,
  variant: 0,
});

const pose = (type: RoomType, slot = 0, t = 0, time = 720) =>
  computeRoomActivityPose(room(type), slot, 3, t, 0.3, time);

describe("room activities", () => {
  it("produces finite poses within rotated room bounds", () => {
    for (const type of types) {
      for (const facing of ["s", "e", "n", "w"] as const) {
        for (const t of [0, 1.5, 4.2]) {
          for (let slot = 0; slot < 3; slot++) {
            const r = { ...room(type), facing };
            const p = computeRoomActivityPose(r, slot, 3, t, 0.3, 720);
            for (const value of Object.values(p)) {
              if (typeof value === "number") expect(Number.isFinite(value)).toBe(true);
            }
            const a =
              facing === "e"
                ? Math.PI / 2
                : facing === "n"
                  ? Math.PI
                  : facing === "w"
                    ? -Math.PI / 2
                    : 0;
            const dx = p.wx - colToWorldX(r.col + (r.width - 1) / 2);
            const dz = p.wz - rowToWorldZ(r.row + (r.depth - 1) / 2);
            expect(Math.abs(dx * Math.cos(a) - dz * Math.sin(a))).toBeLessThanOrEqual(
              (facing === "e" || facing === "w" ? r.depth : r.width) * TILE_SIZE * 0.4 + 1e-9,
            );
            expect(Math.abs(dx * Math.sin(a) + dz * Math.cos(a))).toBeLessThanOrEqual(
              (facing === "e" || facing === "w" ? r.width : r.depth) * TILE_SIZE * 0.4 + 1e-9,
            );
          }
        }
      }
    }
  });

  it("assigns the first three occupants different stations", () => {
    for (const type of types) {
      const positions = [0, 1, 2].map((i) => {
        const p = pose(type, i);
        return `${p.wx.toFixed(5)},${p.wz.toFixed(5)}`;
      });
      expect(new Set(positions).size, type).toBe(3);
    }
  });

  it("moves genuinely along real paths in dynamic rooms", () => {
    for (const type of ["mall", "pool", "sport_center", "ski", "garden"] as const) {
      const a = pose(type, 0, 0);
      const b = pose(type, 0, 1.2);
      expect(Math.hypot(a.wx - b.wx, a.wy - b.wy, a.wz - b.wz), type).toBeGreaterThan(0.05);
    }
  });

  it("keeps stationary standing stations planted without dancing or body swaying", () => {
    const standingStations: Array<[RoomType, number]> = [
      ["arcade", 0],
      ["gym", 1], // dumbbell curl station
      ["conference", 0], // podium presenter
      ["medical", 1], // doctor beside bed
      ["hotel_counter", 0], // reception queue
      ["toilet", 0], // washbasin sink
    ];
    for (const [type, slot] of standingStations) {
      for (const t of [0, 0.7, 1.9, 3.3]) {
        const p = pose(type, slot, t);
        expect(p.leftLegX, `${type}@${t}`).toBe(0);
        expect(p.rightLegX, `${type}@${t}`).toBe(0);
        expect(p.bodyRoll, `${type}@${t}`).toBe(0);
      }
    }
    // Seated rooms should never sway side-to-side like dancing
    for (const type of ["commercial", "cinema", "foodcourt", "hotel_restaurant", "cathedral", "security"] as const) {
      for (const t of [0.2, 1.4, 2.8]) {
        expect(pose(type, 0, t).bodyRoll, `${type}@${t}`).toBe(0);
      }
    }
  });

  it("sets horizontal and seated poses accurately", () => {
    expect(Math.abs(pose("pool").bodyPitch)).toBeGreaterThan(1.4);
    expect(Math.abs(pose("hotel", 0, 0, 60).bodyPitch)).toBeGreaterThan(1.4);
    expect(Math.abs(pose("medical", 0, 0, 720).bodyPitch)).toBeGreaterThan(1.4);
    for (const type of ["cinema", "foodcourt", "commercial", "cathedral"] as const) {
      expect(pose(type).seated, type).toBe(true);
    }
  });

  it("provides clean non-corrupted bilingual labels in EN and ZH", () => {
    for (const type of types) {
      const en = getRoomActivityLabel(type, 0, 720, "en");
      const zh = getRoomActivityLabel(type, 0, 720, "zh");
      expect(en.length, `${type} en`).toBeGreaterThan(0);
      expect(zh.length, `${type} zh`).toBeGreaterThan(0);
      expect(zh.includes("?"), `${type} zh corrupted: ${zh}`).toBe(false);
    }
  });

  it("keeps housekeepers, cleaners, firefighters, and guards on duty instead of sleeping or shopping", () => {
    for (const hotelType of ["hotel", "hotel_single"] as const) {
      for (const role of ["housekeeper", "cleaner"] as const) {
        // At 01:00 AM (sleep time), staff cleaning a hotel room must stay upright cleaning, never lie in bed!
        const p = computeRoomActivityPose(room(hotelType), 0, 1, 1.0, 0.2, 60, role);
        expect(p.kind).toBe("housekeeping_work");
        expect(p.seated).toBe(false);
        expect(Math.abs(p.bodyPitch)).toBeLessThan(0.2);
        expect(getRoomActivityLabel(hotelType, 0, 60, "en", role)).toBe("Cleaning room");
        expect(getRoomActivityLabel(hotelType, 0, 60, "zh", role)).toBe("清潔打掃中");
      }
      const ff = computeRoomActivityPose(room(hotelType), 0, 1, 1.0, 0.2, 60, "firefighter");
      expect(ff.kind).toBe("firefighting");
      expect(Math.abs(ff.bodyPitch)).toBeLessThan(0.2);
    }
    const guardMall = computeRoomActivityPose(room("mall"), 0, 1, 1.0, 0.2, 720, "security_guard");
    expect(guardMall.kind).toBe("security_patrol");
    const guardHub = computeRoomActivityPose(room("security"), 0, 1, 1.0, 0.2, 720, "security_guard");
    expect(guardHub.kind).toBe("security_monitor");
  });
});
