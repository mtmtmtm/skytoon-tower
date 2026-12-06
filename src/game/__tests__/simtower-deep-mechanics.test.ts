import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DAYS_PER_QUARTER,
  getSeasonForQuarter,
  getYearAndQuarter,
  RENT_TIER_META,
  ROOM_DEFS,
  supportsRentTier,
  TREASURE_REWARD,
} from "../constants";
import {
  parseAndMigrateTowerJson,
  serializeTowerToJson,
} from "../storage";
import type { RentTier, RoomInstance, Season, SerializedTowerState } from "../types";
import { useGameStore } from "../../store/useGameStore";

const GRADES = ["S", "A", "B", "C", "D"] as const;

const CALENDAR: Array<{
  day: number;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  season: Season;
}> = [
  { day: 1, year: 1, quarter: 1, season: "spring" },
  { day: 2, year: 1, quarter: 1, season: "spring" },
  { day: 3, year: 1, quarter: 1, season: "spring" },
  { day: 4, year: 1, quarter: 2, season: "summer" },
  { day: 5, year: 1, quarter: 2, season: "summer" },
  { day: 6, year: 1, quarter: 2, season: "summer" },
  { day: 7, year: 1, quarter: 3, season: "autumn" },
  { day: 8, year: 1, quarter: 3, season: "autumn" },
  { day: 9, year: 1, quarter: 3, season: "autumn" },
  { day: 10, year: 1, quarter: 4, season: "winter" },
  { day: 11, year: 1, quarter: 4, season: "winter" },
  { day: 12, year: 1, quarter: 4, season: "winter" },
  { day: 13, year: 2, quarter: 1, season: "spring" },
  { day: 14, year: 2, quarter: 1, season: "spring" },
  { day: 15, year: 2, quarter: 1, season: "spring" },
];

function advance(seconds: number): void {
  const steps = Math.round(seconds / 0.25);
  for (let i = 0; i < steps; i++) {
    useGameStore.getState().tick(0.25);
  }
}

function patchRoom(roomId: string, patch: Partial<RoomInstance>): void {
  useGameStore.setState({
    rooms: useGameStore.getState().rooms.map((room) =>
      room.id === roomId ? { ...room, ...patch } : room,
    ),
  });
}

describe("Deep SimTower mechanics QA", () => {
  beforeEach(() => {
    useGameStore.getState().startFreshTower();
  });

  it("maps Day 1..15 onto Year / Quarter / Season and publishes the calendar in metrics", () => {
    for (const entry of CALENDAR) {
      const calendar = getYearAndQuarter(entry.day);
      expect(calendar).toEqual({ year: entry.year, quarter: entry.quarter });
      expect(getSeasonForQuarter(calendar.quarter)).toBe(entry.season);
    }

    expect(getSeasonForQuarter(1)).toBe("spring");
    expect(getSeasonForQuarter(2)).toBe("summer");
    expect(getSeasonForQuarter(3)).toBe("autumn");
    expect(getSeasonForQuarter(4)).toBe("winter");

    useGameStore.setState({ day: 1, timeMinutes: 10 * 60, speed: 1, people: [], cars: [] });
    useGameStore.getState().tick(0.1);
    expect(useGameStore.getState().metrics).toMatchObject({
      year: 1,
      quarter: 1,
      season: "spring",
    });

    useGameStore.setState({ day: 15, timeMinutes: 10 * 60, speed: 1, people: [], cars: [] });
    useGameStore.getState().tick(0.1);
    expect(useGameStore.getState().metrics).toMatchObject({
      year: 2,
      quarter: 1,
      season: "spring",
    });
  });

  it("files a quarterly evaluation when Day 3 rolls into Day 4 and dismisses it", () => {
    useGameStore.setState({
      day: 2,
      timeMinutes: 1439,
      speed: 1,
      people: [],
      cars: [],
      quarterlyReport: null,
    });
    useGameStore.getState().tick(0.25);
    expect(useGameStore.getState().day).toBe(3);
    expect(useGameStore.getState().quarterlyReport).toBeNull();
    expect(useGameStore.getState().lastSoundEvent?.type).toBe("cash");

    useGameStore.setState({ timeMinutes: 1439, people: [], cars: [] });
    const before = useGameStore.getState().metrics;
    useGameStore.getState().tick(0.25);

    const state = useGameStore.getState();
    expect(state.day).toBe(4);
    expect(state.metrics).toMatchObject({ year: 1, quarter: 2, season: "summer" });
    expect(state.quarterlyReport).not.toBeNull();

    const report = state.quarterlyReport!;
    expect(report.year).toBe(1);
    expect(report.quarter).toBe(1);
    expect(report.season).toBe("spring");
    expect(report.income).toBe(before.dailyIncome * DAYS_PER_QUARTER);
    expect(report.upkeep).toBe(before.dailyExpenses * DAYS_PER_QUARTER);
    expect(report.netProfit).toBe(report.income - report.upkeep);
    expect(report.population).toBe(before.population);
    expect(report.avgSatisfaction).toBe(before.avgSatisfaction);
    expect(report.vacantCount).toBe(before.vacantRoomCount);
    expect(Number.isFinite(report.income)).toBe(true);
    expect(Number.isFinite(report.upkeep)).toBe(true);
    expect(Number.isFinite(report.netProfit)).toBe(true);
    expect(GRADES).toContain(report.grade);
    expect(state.lastSoundEvent?.type).toBe("quarter_report");

    state.dismissQuarterlyReport();
    expect(useGameStore.getState().quarterlyReport).toBeNull();
    expect(useGameStore.getState().day).toBe(4);
  });

  it("prices tenant rent tiers and aims satisfaction higher at low rent than high rent", () => {
    expect(supportsRentTier("commercial")).toBe(true);
    expect(supportsRentTier("mall")).toBe(true);
    expect(supportsRentTier("foodcourt")).toBe(true);
    expect(supportsRentTier("hotel")).toBe(true);
    expect(supportsRentTier("hotel_single")).toBe(true);
    expect(supportsRentTier("corridor")).toBe(false);
    expect(supportsRentTier("lobby")).toBe(false);
    expect(supportsRentTier("residential")).toBe(false);
    expect(RENT_TIER_META.low.rentMult).toBeLessThan(RENT_TIER_META.normal.rentMult);
    expect(RENT_TIER_META.normal.rentMult).toBeLessThan(RENT_TIER_META.high.rentMult);
    expect(RENT_TIER_META.low.satDelta).toBeGreaterThan(RENT_TIER_META.high.satDelta);

    const office = useGameStore.getState().rooms.find((room) => room.type === "commercial");
    expect(office).toBeDefined();
    const officeId = office!.id;
    expect(office!.connected).toBe(true);

    const corridor = useGameStore.getState().rooms.find((room) => room.type === "corridor")!;
    useGameStore.getState().setRoomRentTier(corridor.id, "high");
    expect(useGameStore.getState().rooms.find((room) => room.id === corridor.id)!.rentTier).toBeUndefined();

    const incomeFor = (tier: RentTier) => {
      useGameStore.getState().setRoomRentTier(officeId, tier);
      expect(useGameStore.getState().rooms.find((room) => room.id === officeId)!.rentTier).toBe(tier);
      return useGameStore.getState().metrics.dailyIncome;
    };

    const lowIncome = incomeFor("low");
    const normalIncome = incomeFor("normal");
    const highIncome = incomeFor("high");
    expect(highIncome).toBeGreaterThan(normalIncome);
    expect(normalIncome).toBeGreaterThan(lowIncome);
    expect(lowIncome).toBeGreaterThan(0);

    const baseline = useGameStore.getState().rooms.map((room) => ({ ...room }));
    const runSatisfaction = (tier: RentTier) => {
      useGameStore.setState({
        people: [],
        cars: [],
        speed: 1,
        timeMinutes: 3 * 60,
        rooms: baseline.map((room) =>
          room.id === officeId
            ? {
                ...room,
                rentTier: tier,
                satisfaction: 89,
                synergyBonus: 0,
                synergyTags: [],
                vacant: false,
                lowSatSeconds: 0,
                onFire: false,
              }
            : room,
        ),
      });
      useGameStore.getState().tick(1);
      return useGameStore.getState().rooms.find((room) => room.id === officeId)!.satisfaction;
    };

    const highSat = runSatisfaction("high");
    const lowSat = runSatisfaction("low");
    expect(highSat).toBeCloseTo(88.2, 5);
    expect(lowSat).toBeCloseTo(89.8, 5);
    expect(lowSat).toBeGreaterThan(highSat);
  });

  it("vacates a connected tenant stuck under 35% satisfaction and refills it after the target recovers", () => {
    const randSpy = vi.spyOn(Math, "random").mockReturnValue(0.99);
    try {
    const office = useGameStore.getState().rooms.find((room) => room.type === "commercial")!;
    expect(office.connected).toBe(true);
    const occupiedIncome = useGameStore.getState().metrics.dailyIncome;
    expect(occupiedIncome).toBeGreaterThan(0);

    useGameStore.setState({
      people: [],
      cars: [],
      speed: 1,
      timeMinutes: 2 * 60,
      day: 2,
    });
    patchRoom(office.id, {
      satisfaction: 10,
      synergyBonus: -200,
      synergyTags: [],
      rentTier: "normal",
      vacant: false,
      lowSatSeconds: 0,
      onFire: false,
    });

    advance(44.75);
    let room = useGameStore.getState().rooms.find((entry) => entry.id === office.id)!;
    expect(room.satisfaction).toBeLessThan(35);
    expect(room.vacant).toBeFalsy();
    expect(useGameStore.getState().metrics.vacantRoomCount).toBe(0);

    advance(0.25);
    room = useGameStore.getState().rooms.find((entry) => entry.id === office.id)!;
    expect(room.vacant).toBe(true);
    expect(room.lowSatSeconds).toBe(0);
    expect(useGameStore.getState().metrics.dailyIncome).toBe(0);
    expect(useGameStore.getState().metrics.vacantRoomCount).toBe(1);

    patchRoom(office.id, { synergyBonus: 0, synergyTags: [], rentTier: "normal" });
    advance(14);
    room = useGameStore.getState().rooms.find((entry) => entry.id === office.id)!;
    expect(room.vacant).toBe(true);
    expect(useGameStore.getState().metrics.vacantRoomCount).toBe(1);
    expect(useGameStore.getState().metrics.dailyIncome).toBe(0);

    advance(1);
    room = useGameStore.getState().rooms.find((entry) => entry.id === office.id)!;
    expect(room.vacant).toBe(false);
    expect(room.satisfaction).toBeGreaterThanOrEqual(58);
    expect(useGameStore.getState().metrics.vacantRoomCount).toBe(0);
    expect(useGameStore.getState().metrics.dailyIncome).toBeGreaterThan(0);
    } finally {
      randSpy.mockRestore();
    }
  });

  it("awards the B2 golden treasure once and never a second time", () => {
    expect(useGameStore.getState().treasureFound).toBe(false);
    expect(TREASURE_REWARD).toBe(25000);

    const fundsBefore = useGameStore.getState().funds;
    useGameStore.getState().setTool("corridor");
    expect(useGameStore.getState().placeAt(-2, 0, 0)).toBe(true);

    const found = useGameStore.getState();
    expect(found.treasureFound).toBe(true);
    expect(found.funds).toBe(fundsBefore - ROOM_DEFS.corridor.cost + TREASURE_REWARD);
    expect(found.lastSoundEvent?.type).toBe("treasure");
    const treasures = found.visualEffects.filter((effect) => effect.kind === "treasure");
    expect(treasures).toHaveLength(1);
    expect(treasures[0]).toMatchObject({
      floor: -2,
      label: "+$25,000 TREASURE!",
    });

    const fundsAfterFirst = found.funds;
    expect(useGameStore.getState().placeAt(-2, 1, 0)).toBe(true);
    const second = useGameStore.getState();
    expect(second.treasureFound).toBe(true);
    expect(second.funds).toBe(fundsAfterFirst - ROOM_DEFS.corridor.cost);
    expect(second.lastSoundEvent?.type).toBe("build");
    expect(second.visualEffects.filter((effect) => effect.kind === "treasure")).toHaveLength(1);
  });

  it("flies Santa over the tower on Winter Q4 nights and boosts connected rooms", () => {
    useGameStore.setState({ people: [], cars: [], speed: 1 });

    const quietTick = (day: number, timeMinutes: number) => {
      useGameStore.setState({ day, timeMinutes, people: [], cars: [], speed: 1 });
      useGameStore.getState().tick(0.25);
      return useGameStore.getState();
    };

    expect(quietTick(9, 22 * 60).metrics.santaActive).toBe(false);
    expect(useGameStore.getState().metrics.quarter).toBe(3);
    expect(useGameStore.getState().metrics.season).toBe("autumn");

    expect(quietTick(10, 10 * 60).metrics.santaActive).toBe(false);
    expect(useGameStore.getState().metrics).toMatchObject({ quarter: 4, season: "winter" });
    expect(quietTick(10, 20 * 60).metrics.santaActive).toBe(false);
    expect(quietTick(13, 22 * 60).metrics.santaActive).toBe(false);
    expect(useGameStore.getState().metrics).toMatchObject({ year: 2, quarter: 1, season: "spring" });

    const beforeBells = quietTick(10, 21 * 60 - 2);
    expect(beforeBells.timeMinutes).toBe(21 * 60 - 1);
    expect(beforeBells.metrics.santaActive).toBe(false);

    useGameStore.getState().tick(0.25);
    const activated = useGameStore.getState();
    expect(activated.timeMinutes).toBe(21 * 60);
    expect(activated.metrics.santaActive).toBe(true);
    expect(activated.lastSoundEvent?.type).toBe("santa_bells");

    const corridor = useGameStore.getState().rooms.find(
      (room) => room.type === "corridor" && room.connected,
    )!;
    const measureDrift = (day: number, timeMinutes: number) => {
      useGameStore.setState({ day, timeMinutes, people: [], cars: [], speed: 1 });
      patchRoom(corridor.id, { satisfaction: 70, synergyBonus: 0, synergyTags: [] });
      useGameStore.getState().tick(1);
      return useGameStore.getState().rooms.find((room) => room.id === corridor.id)!.satisfaction;
    };

    const nightSat = measureDrift(10, 22 * 60);
    expect(useGameStore.getState().metrics.santaActive).toBe(true);
    const daySat = measureDrift(10, 10 * 60);
    expect(useGameStore.getState().metrics.santaActive).toBe(false);
    expect(nightSat).toBeGreaterThan(daySat);
    expect(nightSat - daySat).toBeCloseTo(0.35, 5);

    expect(quietTick(11, 23 * 60).metrics.santaActive).toBe(true);
    expect(quietTick(12, 23 * 60 + 50).metrics.santaActive).toBe(true);
    expect(quietTick(10, 0).metrics.santaActive).toBe(false);
  });

  it("round-trips rent tiers, vacancy, and treasureFound through v4 saves without breaking older saves", () => {
    const live = useGameStore.getState();
    const rooms = live.rooms.map((room) => {
      if (room.type === "commercial") {
        return { ...room, rentTier: "high" as const, vacant: true };
      }
      if (room.type === "mall" && room.floor === 0) {
        return { ...room, rentTier: "low" as const, vacant: false };
      }
      return room;
    });

    const payload: SerializedTowerState = {
      version: 4,
      name: "Deep Mechanics Save",
      savedAt: 1_700_000_000_000,
      funds: 424242,
      day: 11,
      timeMinutes: 22 * 60,
      stars: live.stars,
      sandboxMode: false,
      treasureFound: true,
      rooms,
      lifts: live.lifts,
    };

    const json = serializeTowerToJson(payload);
    expect(json).toContain('"version":4');
    expect(json).toContain('"treasureFound":true');
    expect(json).toContain('"rentTier":"high"');
    expect(json).toContain('"rentTier":"low"');
    expect(json).toContain('"vacant":true');
    expect(json).toContain('"vacant":false');

    const parsed = parseAndMigrateTowerJson(json);
    expect(parsed).not.toBeNull();
    expect(parsed!.treasureFound).toBe(true);
    expect(parsed!.rooms.find((room) => room.type === "commercial")).toMatchObject({
      rentTier: "high",
      vacant: true,
    });
    expect(parsed!.rooms.find((room) => room.type === "mall" && room.floor === 0)).toMatchObject({
      rentTier: "low",
      vacant: false,
    });

    useGameStore.getState().startFreshTower();
    expect(useGameStore.getState().treasureFound).toBe(false);
    expect(useGameStore.getState().importTowerJson(json)).toBe(true);

    const restored = useGameStore.getState();
    expect(restored.treasureFound).toBe(true);
    expect(restored.funds).toBe(424242);
    expect(restored.day).toBe(11);
    expect(restored.rooms.find((room) => room.type === "commercial")).toMatchObject({
      rentTier: "high",
      vacant: true,
    });
    expect(restored.rooms.find((room) => room.type === "mall" && room.floor === 0)).toMatchObject({
      rentTier: "low",
      vacant: false,
    });
    expect(restored.metrics.vacantRoomCount).toBeGreaterThanOrEqual(1);

    const legacy = JSON.parse(json) as SerializedTowerState & { version: number };
    legacy.version = 3;
    delete legacy.treasureFound;
    for (const room of legacy.rooms) {
      delete room.rentTier;
      delete room.vacant;
      delete room.lowSatSeconds;
    }
    const legacyJson = JSON.stringify(legacy);
    const migrated = parseAndMigrateTowerJson(legacyJson);
    expect(migrated).not.toBeNull();
    expect(migrated!.version).toBe(4);
    expect(migrated!.treasureFound).toBe(false);
    expect(migrated!.rooms.every((room) => room.rentTier === undefined && room.vacant === undefined)).toBe(true);

    expect(useGameStore.getState().importTowerJson(legacyJson)).toBe(true);
    const legacyState = useGameStore.getState();
    expect(legacyState.treasureFound).toBe(false);
    expect(legacyState.funds).toBe(424242);
    expect(legacyState.rooms.find((room) => room.type === "commercial")!.rentTier).toBeUndefined();
    expect(legacyState.rooms.find((room) => room.type === "commercial")!.vacant).toBeUndefined();
    expect(legacyState.day).toBe(11);
  });
});
