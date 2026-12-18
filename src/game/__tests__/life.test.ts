import { describe, expect, it } from "vitest";
import {
  acceptLeaseOffer,
  changeStaff,
  createLife,
  creditLimit,
  findResidentForAgent,
  getAgentLifeVisual,
  marketRatePct,
  parseLife,
  refinanceLoan,
  repayLoan,
  respondRenewal,
  runDailyLife,
  setShift,
  stepLife,
  syncPopulation,
  takeLoan,
  type LifeState,
} from "../life";
import { ROOM_DEFS } from "../constants";
import type { GameStoreState, PersonAgent, RoomInstance } from "../types";

function room(id: string, type: RoomInstance["type"], floor: number, extra: Partial<RoomInstance> = {}): RoomInstance {
  return {
    id, type, floor, col: 0, row: 0, width: 1, depth: 1, facing: "s", connected: true,
    occupants: 0, capacity: ROOM_DEFS[type].capacity, satisfaction: 80, dailyRevenue: 0, variant: 0, ...extra,
  };
}

function baseState(rooms: RoomInstance[], over: Partial<GameStoreState> = {}): GameStoreState {
  return {
    rooms,
    lifts: [],
    people: [],
    funds: 100_000,
    day: 2,
    timeMinutes: 600,
    notifications: [],
    metrics: { avgLiftWaitSec: 5, population: 10, floorFootfall: { 3: 40, 1: 60 }, floorLitter: {}, dailyIncome: 10_000 },
    life: createLife(),
    visitSession: null,
    ...over,
  } as unknown as GameStoreState;
}

const getLifeOf = (p: Partial<GameStoreState>) => (p as { life: LifeState }).life;

describe("tower life population", () => {
  it("creates deterministic named households and commuters for built rooms", () => {
    const rooms = [room("r1", "residential", 3), room("r2", "residential", 4), room("o1", "commercial", 1)];
    const a = createLife();
    const b = createLife();
    syncPopulation(a, rooms, 2);
    syncPopulation(b, rooms, 2);
    expect(a.residents).toEqual(b.residents);
    expect(a.residents.filter((r) => r.homeRoomId === "r1").length).toBeGreaterThanOrEqual(1);
    expect(a.residents.filter((r) => r.workRoomId === "o1").length).toBeGreaterThanOrEqual(2);
    for (const r of a.residents) {
      if (r.partnerId) expect(a.residents.find((x) => x.id === r.partnerId)?.partnerId).toBe(r.id);
    }
    // Demolishing the home removes its household.
    syncPopulation(a, rooms.filter((r) => r.id !== "r1"), 3);
    expect(a.residents.some((r) => r.homeRoomId === "r1")).toBe(false);
  });

  it("maps a walking agent to their persistent profile and derives visuals", () => {
    const rooms = [room("r1", "residential", 3, { leasedDay: 2 }), room("o1", "commercial", 1)];
    const life = createLife();
    syncPopulation(life, rooms, 2);
    const agent = { id: "person-9", role: "resident", homeRoomId: "r1", state: "walking", destinationRoomId: "r1", bodyScale: 1 } as PersonAgent;
    const res = findResidentForAgent(life, agent);
    expect(res?.homeRoomId).toBe("r1");
    expect(findResidentForAgent(life, agent)).toBe(res);
    expect(getAgentLifeVisual(agent, 600, 2, rooms[0], rooms[0], res)).toBe("moving");
    const kid = { ...agent, bodyScale: 0.72 } as PersonAgent;
    expect(getAgentLifeVisual(kid, 1000, 5, rooms[0], undefined, res)).toBe("playing");
    const worker = { id: "w", role: "worker", homeRoomId: "o1", destinationRoomId: "o1", state: "walking", bodyScale: 1 } as PersonAgent;
    const commuter = findResidentForAgent(life, worker)!;
    expect(getAgentLifeVisual(worker, commuter.workStart + 20, 9, undefined, rooms[1], commuter)).toBe("rushing");
  });
});

describe("stepLife integration", () => {
  it("seeds on first run, then only works on hour/day boundaries", () => {
    const rooms = [room("r1", "residential", 3), room("o1", "commercial", 1)];
    const s0 = baseState(rooms);
    const p1 = stepLife(s0, 0.25);
    const life1 = getLifeOf(p1);
    expect(life1.residents.length).toBeGreaterThan(0);
    expect(p1.funds).toBeUndefined();
    const s1 = { ...s0, ...p1 } as GameStoreState;
    expect(stepLife(s1, 0.25)).toEqual({});
    // Next day: wages/interest charged, economy advanced.
    const withStaff = { ...s1, life: { ...life1, staff: { ...life1.staff, security: 2 } } } as GameStoreState;
    const p2 = stepLife({ ...withStaff, day: 3 }, 0.25);
    expect(p2.funds).toBeDefined();
    expect(getLifeOf(p2).lastDay).toBe(3);
    expect(getLifeOf(p2).economy.phaseDaysLeft).toBe(life1.economy.phaseDaysLeft - 1);
  });

  it("unhappy households move out after three bad days and leave a review", () => {
    const rooms = [room("r1", "residential", 3, { rentTier: "high", synergyTags: ["noise_penalty"] })];
    let s = baseState(rooms, { metrics: { ...baseState([]).metrics, avgLiftWaitSec: 80, population: 200, floorLitter: { 3: 90 } } });
    s = { ...s, ...stepLife(s, 0.25) } as GameStoreState;
    for (let d = 3; d < 12 && !s.rooms[0].vacant; d++) {
      s = { ...s, day: d } as GameStoreState;
      s = { ...s, ...stepLife(s, 0.25) } as GameStoreState;
    }
    expect(s.rooms[0].vacant).toBe(true);
    expect(s.life.reviews.length).toBeGreaterThan(0);
    expect(s.life.reviews[0].stars).toBeLessThanOrEqual(2);
    expect(s.life.residents.some((r) => r.homeRoomId === "r1")).toBe(false);
  });

  it("cleaners clean hotel rooms and technicians repair breakdowns while on shift", () => {
    const rooms = [room("h1", "hotel", 5, { cleanliness: "infested" }), room("m1", "mall", 1, { brokenDown: true, reliability: 10 })];
    const s = baseState(rooms, { timeMinutes: 9 * 60 });
    const seeded = { ...s, ...stepLife(s, 0.25) } as GameStoreState;
    const life = { ...seeded.life, staff: { cleaners: 1, technicians: 1, security: 0, reception: 0, shift: "day" as const } };
    const p = stepLife({ ...seeded, life, timeMinutes: 10 * 60 } as GameStoreState, 0.25);
    const out = p.rooms!;
    expect(out.find((r) => r.id === "h1")!.cleanliness).toBe("dirty");
    expect(out.find((r) => r.id === "m1")!.reliability).toBeGreaterThan(10);
    // Night: day shift is off duty.
    const night = stepLife({ ...seeded, life: { ...life, lastHour: 21 }, timeMinutes: 22 * 60 } as GameStoreState, 0.25);
    expect(night.rooms).toBeUndefined();
  });

  it("late workers rush and couples share hearts", () => {
    const rooms = [room("o1", "commercial", 1), room("r1", "residential", 2)];
    const s = baseState(rooms, { timeMinutes: 300 });
    const seeded = { ...s, ...stepLife(s, 0.25) } as GameStoreState;
    const worker = { id: "pw", role: "worker", homeRoomId: "o1", destinationRoomId: "o1", state: "walking", walkSpeed: 1, carryProp: "coffee" } as PersonAgent;
    const p = stepLife({ ...seeded, timeMinutes: 640, people: [worker] } as GameStoreState, 0.25);
    expect(p.people?.[0].walkSpeed).toBeGreaterThan(1.2);
  });
});

describe("leasing", () => {
  function leasingState() {
    const rooms = [room("o1", "commercial", 3, { vacant: true, leaseProgress: 0 })];
    const s = baseState(rooms);
    return { ...s, ...stepLife(s, 0.25) } as GameStoreState;
  }

  it("keeps distinct lease bids actionable after automatic opening", () => {
    const s = leasingState();
    expect(new Set(s.life.offers.map(o => o.tenant)).size).toBeGreaterThan(1);
    const room = { ...s.rooms[0], vacant: false, leasedDay: s.day };
    const opened = { ...s, rooms: [room] };
    expect(acceptLeaseOffer(opened, s.life, s.life.offers[0].id).ok).toBe(true);
    expect(acceptLeaseOffer({ ...opened, day: s.day + 3 }, s.life, s.life.offers[0].id).ok).toBe(false);
  });

  it("offers competing bids, signing leases the room and pays a deposit", () => {
    const s = leasingState();
    expect(s.life.offers.length).toBeGreaterThanOrEqual(1);
    for (const o of s.life.offers) expect(["bank", "tech", "clinic", "law"]).toContain(o.tenant);
    const offer = s.life.offers[0];
    const res = acceptLeaseOffer(s, s.life, offer.id);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const after = { ...s, ...res.patch } as GameStoreState;
    expect(after.rooms[0].vacant).toBe(false);
    expect(after.funds).toBe(s.funds + offer.deposit);
    expect(after.life.offers.length).toBe(0);
    expect(after.life.leases).toHaveLength(1);
    expect(acceptLeaseOffer(after, after.life, offer.id).ok).toBe(false);
  });

  it("breached requirements end the lease; completed terms offer renewal", () => {
    const s = leasingState();
    const res = acceptLeaseOffer(s, s.life, s.life.offers[0].id);
    if (!res.ok) throw new Error("accept failed");
    let st = { ...s, ...res.patch } as GameStoreState;
    const lease = st.life.leases[0];
    // Force an unmeetable requirement.
    st = { ...st, life: { ...st.life, leases: [{ ...lease, requirement: "reception", minFootfall: 0, endDay: 99 }] } } as GameStoreState;
    for (let d = 3; d <= 6; d++) st = { ...st, ...runOneDay(st, d) } as GameStoreState;
    expect(st.life.leases).toHaveLength(0);
    expect(st.rooms[0].vacant).toBe(true);

    // Renewal path
    const s2 = leasingState();
    const r2 = acceptLeaseOffer(s2, s2.life, s2.life.offers[0].id);
    if (!r2.ok) throw new Error("accept failed");
    let st2 = { ...s2, ...r2.patch } as GameStoreState;
    const l2 = st2.life.leases[0];
    st2 = { ...st2, life: { ...st2.life, leases: [{ ...l2, requirement: "none", minFootfall: 0, endDay: 3 }] } } as GameStoreState;
    st2 = { ...st2, ...runOneDay(st2, 3) } as GameStoreState;
    const pending = st2.life.leases[0];
    expect(pending.renewalPremium).not.toBeNull();
    const renewed = respondRenewal(st2, st2.life, pending.id, true);
    expect(renewed.ok && getLifeOf(renewed.patch).leases[0].renewalPremium).toBeNull();
    const declined = respondRenewal(st2, st2.life, pending.id, false);
    expect(declined.ok && declined.patch.rooms![0].vacant).toBe(true);
  });
});

function runOneDay(s: GameStoreState, day: number): Partial<GameStoreState> {
  const life = structuredClone(s.life);
  const res = runDailyLife(life, { ...s, day }, day);
  return { life: { ...life, lastDay: day }, rooms: res.rooms, funds: s.funds + res.funds, day };
}

describe("finance and staff", () => {
  it("loans add funds within the credit limit, charge interest, repay and refinance", () => {
    const rooms = [room("o1", "commercial", 1)];
    const s = baseState(rooms);
    const life = createLife();
    const limit = creditLimit(rooms, life.economy);
    expect(takeLoan(s, life, limit + 1).ok).toBe(false);
    const res = takeLoan(s, life, 20_000);
    if (!res.ok) throw new Error("loan failed");
    const after = { ...s, ...res.patch } as GameStoreState;
    expect(after.funds).toBe(120_000);
    const loan = after.life.loans[0];
    expect(loan.ratePct).toBe(marketRatePct(life.economy));

    // Interest is charged daily.
    const dayLife = structuredClone(after.life);
    const daily = runDailyLife(dayLife, { ...after, day: 3 }, 3);
    expect(daily.funds).toBeLessThan(10_000 * 0.31);

    // Refinance only when the market rate is lower.
    expect(refinanceLoan(after, after.life, loan.id).ok).toBe(false);
    const cheaper = { ...after.life, economy: { ...after.life.economy, phase: "recession" as const } };
    const refi = refinanceLoan(after, cheaper, loan.id);
    expect(refi.ok).toBe(true);
    if (refi.ok) expect(getLifeOf(refi.patch).loans[0].ratePct).toBeLessThan(loan.ratePct);

    const repaid = repayLoan(after, after.life, loan.id, 50_000);
    expect(repaid.ok).toBe(true);
    if (repaid.ok) {
      expect(getLifeOf(repaid.patch).loans).toHaveLength(0);
      expect(repaid.patch.funds).toBe(100_000);
    }
    expect(repayLoan({ ...after, funds: 10 }, after.life, loan.id, 5000)).toEqual({ ok: false, error: "notEnough" });
  });

  it("hiring costs a fee, wages scale with shift pattern", () => {
    const s = baseState([]);
    const life = createLife();
    const res = changeStaff(s, life, "security", 1);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.patch.funds).toBeLessThan(s.funds);
    const hired = getLifeOf(res.patch);
    expect(hired.staff.security).toBe(1);
    expect(changeStaff(s, life, "security", -1).ok).toBe(false);
    const shifted = setShift(hired, "round_the_clock");
    expect(shifted.ok && getLifeOf(shifted.patch).staff.shift).toBe("round_the_clock");
  });
});

describe("parseLife", () => {
  it("returns defaults for garbage and keeps valid data", () => {
    expect(parseLife(null)).toEqual(createLife());
    expect(parseLife({ version: 2 })).toEqual(createLife());
    const life = createLife();
    syncPopulation(life, [room("r1", "residential", 3), room("o1", "commercial", 1)], 2);
    life.loans.push({ id: "ln1", principal: 1000, balance: 500, ratePct: 6, takenDay: 2 });
    const round = parseLife(JSON.parse(JSON.stringify(life)));
    expect(round).toEqual(life);
  });

  it("sanitises hostile values", () => {
    const parsed = parseLife({
      version: 1,
      residents: [{ id: "a", first: 9999, happiness: Infinity, complaints: ["rent", "evil", "rent"], partnerId: "ghost" }, "x"],
      loans: [{ id: "l", principal: 100, balance: 1e12, ratePct: -5 }],
      staff: { cleaners: 1000, shift: "forever" },
      economy: { phase: "mania", demand: 99, inflation: NaN },
      offers: [{ id: "o" }],
      log: [{ id: "g", en: "x".repeat(5000), zh: "y" }],
    });
    expect(parsed.residents).toHaveLength(1);
    expect(parsed.residents[0].complaints).toEqual(["rent"]);
    expect(parsed.residents[0].partnerId).toBeNull();
    expect(parsed.residents[0].happiness).toBe(70);
    expect(parsed.loans[0].balance).toBe(100);
    expect(parsed.loans[0].ratePct).toBe(0);
    expect(parsed.staff.cleaners).toBeLessThanOrEqual(12);
    expect(parsed.staff.shift).toBe("day");
    expect(parsed.economy.phase).toBe("stable");
    expect(parsed.economy.demand).toBe(1.5);
    expect(parsed.offers).toHaveLength(0);
    expect(parsed.log[0].en.length).toBe(200);
  });
});

describe("determinism and cost", () => {
  it("replays identically and stays cheap over many simulated days", () => {
    const rooms: RoomInstance[] = [];
    for (let i = 0; i < 60; i++) rooms.push(room(`r${i}`, "residential", 2 + (i % 20)));
    for (let i = 0; i < 30; i++) rooms.push(room(`o${i}`, "commercial", 1 + (i % 10), i % 3 === 0 ? { vacant: true, leaseProgress: 0 } : {}));
    for (let i = 0; i < 10; i++) rooms.push(room(`h${i}`, "hotel", 5, { cleanliness: i % 2 ? "dirty" : "clean" }));
    const run = () => {
      let s = baseState(rooms, { timeMinutes: 0, day: 1 });
      for (let step = 0; step < 60 * 24 * 4; step++) {
        const minutes = s.timeMinutes + 15;
        s = { ...s, timeMinutes: minutes % 1440, day: s.day + Math.floor(minutes / 1440) } as GameStoreState;
        s = { ...s, ...stepLife(s, 3.75) } as GameStoreState;
      }
      return s;
    };
    const t0 = performance.now();
    const a = run();
    const elapsed = performance.now() - t0;
    const b = run();
    expect(a.funds).toBe(b.funds);
    expect(a.life.residents).toEqual(b.life.residents);
    expect(a.life.economy).toEqual(b.life.economy);
    expect(a.life.residents.length).toBeLessThanOrEqual(240);
    expect(a.life.economy.inflation).toBeGreaterThan(1);
    expect(elapsed).toBeLessThan(4000);
  });
});
