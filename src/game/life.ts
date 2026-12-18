/**
 * Tower Life: persistent named people, tenant lease negotiations, macro-economy, construction
 * loans and contract staff. Everything here is deterministic (seeded hashes of day/ids), runs on
 * hour/day boundaries only, and feeds back into the base game through funds, room vacancy,
 * hotel cleanliness, reliability/breakdowns and walking speed.
 */
import { DAYS_PER_QUARTER, ROOM_DEFS, RENT_TIER_META, formatFloorLabel, isHotelRoomType } from "./constants";
import { createNotification, getPersonalWalkSpeed } from "./simulation";
import { startDailyTrips } from "./lifeTrips";
import { COMPLAINT_TEXT, TENANT_TEXT, formatLifeName, FIRST_NAMES_EN, LAST_NAMES_EN } from "./lifeText";
import type { GameNotification, GameStoreState, PersonAgent, RoomInstance } from "./types";

// ---------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------

export type Personality = "thrifty" | "social" | "quiet" | "ambitious" | "family";
export type ComplaintKind = "rent" | "commute" | "noise" | "dirty" | "safety" | "amenities" | "breakdowns";
export type TenantKind = "bank" | "tech" | "clinic" | "law" | "boutique" | "cafe";
export type LeaseRequirement = "none" | "security" | "fast_lifts" | "clean" | "technician" | "quiet" | "reception";
export type EconomyPhase = "recession" | "stable" | "boom";
export type StaffRoleKey = "cleaners" | "technicians" | "security" | "reception";
export type ShiftPattern = "day" | "night" | "round_the_clock";

export interface LifeResident {
  id: string;
  first: number;
  last: number;
  /** Residential room (null = commutes in from outside the tower). */
  homeRoomId: string | null;
  /** Office/shop room they work in (null = retired / homemaker). */
  workRoomId: string | null;
  partnerId: string | null;
  kids: number;
  personality: Personality;
  /** Minutes after midnight. */
  workStart: number;
  workEnd: number;
  /** 0=Mon..6=Sun weekly shopping day. */
  shopDay: number;
  /** Daily take-home pay before inflation. */
  income: number;
  happiness: number;
  lowDays: number;
  complaints: ComplaintKind[];
  movedInDay: number;
}

export interface TenantReview {
  id: string;
  day: number;
  first: number;
  last: number;
  stars: number;
  topic: ComplaintKind | "praise";
  /** Business tenant kind when the review came from a lease tenant. */
  tenant?: TenantKind;
}

export interface LeaseOffer {
  id: string;
  roomId: string;
  tenant: TenantKind;
  premium: number;
  termDays: number;
  minFootfall: number;
  requirement: LeaseRequirement;
  deposit: number;
  expiresDay: number;
}

export interface ActiveLease {
  id: string;
  roomId: string;
  tenant: TenantKind;
  premium: number;
  termDays: number;
  startDay: number;
  endDay: number;
  minFootfall: number;
  requirement: LeaseRequirement;
  strikes: number;
  missedPayments: number;
  metDays: number;
  renewalPremium: number | null;
  renewalDeadline: number | null;
}

export interface EconomyState {
  phase: EconomyPhase;
  phaseDaysLeft: number;
  demand: number;
  inflation: number;
}

export interface Loan {
  id: string;
  principal: number;
  balance: number;
  ratePct: number;
  takenDay: number;
}

export interface StaffState {
  cleaners: number;
  technicians: number;
  security: number;
  reception: number;
  shift: ShiftPattern;
}

export interface LifeLogEntry {
  id: string;
  day: number;
  tone: "good" | "bad" | "info";
  en: string;
  zh: string;
}

export interface LifeState {
  version: 1;
  seed: number;
  serial: number;
  lastDay: number;
  lastHour: number;
  lastSlot: number;
  residents: LifeResident[];
  reviews: TenantReview[];
  offers: LeaseOffer[];
  leases: ActiveLease[];
  economy: EconomyState;
  loans: Loan[];
  staff: StaffState;
  log: LifeLogEntry[];
}

// ---------------------------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------------------------

export const LIFE_MAX_RESIDENTS = 240;
const MAX_REVIEWS = 24;
const MAX_LOG = 30;
const MAX_OFFERS = 9;
export const DAYS_PER_YEAR = DAYS_PER_QUARTER * 4;
export const STAFF_MAX = 12;
export const STAFF_WAGE: Record<StaffRoleKey, number> = { cleaners: 110, technicians: 210, security: 170, reception: 140 };
export const STAFF_HIRE_FEE: Record<StaffRoleKey, number> = { cleaners: 400, technicians: 900, security: 700, reception: 500 };
export const LOAN_SPREAD_PCT = 2;
export const REFINANCE_FEE_PCT = 1;
export const LOAN_AMOUNTS = [20_000, 60_000, 150_000] as const;
const PHASE_BASE_RATE: Record<EconomyPhase, number> = { recession: 3, stable: 5, boom: 7.5 };
const PHASE_DEMAND: Record<EconomyPhase, number> = { recession: 0.72, stable: 1, boom: 1.28 };
const PHASE_INFLATION_PER_DAY: Record<EconomyPhase, number> = { recession: 0.0004, stable: 0.0012, boom: 0.0028 };
const PERSONALITIES: Personality[] = ["thrifty", "social", "quiet", "ambitious", "family"];
const INCOME_BY_PERSONALITY: Record<Personality, number> = { thrifty: 520, social: 640, quiet: 600, ambitious: 900, family: 700 };

interface TenantProfile {
  rooms: RoomInstance["type"][];
  premium: number; // base premium/day
  term: [number, number];
  risk: number; // 0..1 default propensity in recessions
  requirements: LeaseRequirement[];
}
export const TENANT_PROFILES: Record<TenantKind, TenantProfile> = {
  bank: { rooms: ["commercial"], premium: 520, term: [9, 15], risk: 0.08, requirements: ["security", "fast_lifts"] },
  tech: { rooms: ["commercial"], premium: 680, term: [4, 8], risk: 0.42, requirements: ["fast_lifts", "technician", "none"] },
  clinic: { rooms: ["commercial", "medical"], premium: 430, term: [8, 12], risk: 0.15, requirements: ["clean", "reception", "quiet"] },
  law: { rooms: ["commercial"], premium: 470, term: [6, 10], risk: 0.12, requirements: ["quiet", "reception", "none"] },
  boutique: { rooms: ["mall"], premium: 260, term: [4, 9], risk: 0.3, requirements: ["security", "clean", "none"] },
  cafe: { rooms: ["foodcourt"], premium: 190, term: [3, 7], risk: 0.35, requirements: ["clean", "none"] },
};
const LEASABLE_TYPES = new Set<RoomInstance["type"]>(["commercial", "mall", "foodcourt", "medical"]);

// ---------------------------------------------------------------------------------------------
// Deterministic helpers
// ---------------------------------------------------------------------------------------------

export function lifeHash(...parts: Array<string | number>): number {
  let h = 2166136261 >>> 0;
  for (const part of parts) {
    const s = String(part);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 0x9e;
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

export function createLife(): LifeState {
  return {
    version: 1,
    seed: 20261218,
    serial: 0,
    lastDay: 0,
    lastHour: -1,
    lastSlot: -1,
    residents: [],
    reviews: [],
    offers: [],
    leases: [],
    economy: { phase: "stable", phaseDaysLeft: 6, demand: 1, inflation: 1 },
    loans: [],
    staff: { cleaners: 0, technicians: 0, security: 0, reception: 0, shift: "day" },
    log: [],
  };
}

export function getLife(state: unknown): LifeState {
  const life = (state as { life?: LifeState } | null)?.life;
  return life && life.version === 1 ? life : createLife();
}

// ---------------------------------------------------------------------------------------------
// Validation for untrusted saves/imports
// ---------------------------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : d;
const int = (v: unknown, lo: number, hi: number, d: number) => Math.round(num(v, lo, hi, d));
const str = (v: unknown, max = 64): string | null =>
  typeof v === "string" && v.length > 0 && v.length <= max ? v : null;
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : d;
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

const COMPLAINTS: ComplaintKind[] = ["rent", "commute", "noise", "dirty", "safety", "amenities", "breakdowns"];
const TENANTS = Object.keys(TENANT_PROFILES) as TenantKind[];
const REQUIREMENTS: LeaseRequirement[] = ["none", "security", "fast_lifts", "clean", "technician", "quiet", "reception"];
const BIG_DAY = 1_000_000;

export function parseLife(raw: unknown): LifeState {
  const base = createLife();
  if (!isObj(raw) || raw.version !== 1) return base;
  const residents: LifeResident[] = [];
  const seen = new Set<string>();
  for (const r of arr(raw.residents, LIFE_MAX_RESIDENTS)) {
    if (!isObj(r)) continue;
    const id = str(r.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const complaints = arr(r.complaints, COMPLAINTS.length).filter((c): c is ComplaintKind =>
      typeof c === "string" && (COMPLAINTS as string[]).includes(c));
    residents.push({
      id,
      first: int(r.first, 0, FIRST_NAMES_EN.length - 1, 0),
      last: int(r.last, 0, LAST_NAMES_EN.length - 1, 0),
      homeRoomId: str(r.homeRoomId),
      workRoomId: str(r.workRoomId),
      partnerId: str(r.partnerId),
      kids: int(r.kids, 0, 3, 0),
      personality: oneOf(r.personality, PERSONALITIES, "quiet"),
      workStart: int(r.workStart, 0, 1439, 540),
      workEnd: int(r.workEnd, 0, 1439, 1050),
      shopDay: int(r.shopDay, 0, 6, 5),
      income: num(r.income, 100, 5000, 600),
      happiness: num(r.happiness, 0, 100, 70),
      lowDays: int(r.lowDays, 0, 99, 0),
      complaints: [...new Set(complaints)],
      movedInDay: int(r.movedInDay, 0, BIG_DAY, 1),
    });
  }
  for (const r of residents) if (r.partnerId && !seen.has(r.partnerId)) r.partnerId = null;

  const reviews: TenantReview[] = [];
  for (const v of arr(raw.reviews, MAX_REVIEWS)) {
    if (!isObj(v) || !str(v.id)) continue;
    reviews.push({
      id: str(v.id)!,
      day: int(v.day, 0, BIG_DAY, 1),
      first: int(v.first, 0, FIRST_NAMES_EN.length - 1, 0),
      last: int(v.last, 0, LAST_NAMES_EN.length - 1, 0),
      stars: int(v.stars, 1, 5, 3),
      topic: oneOf(v.topic, [...COMPLAINTS, "praise"] as const, "praise"),
      ...(typeof v.tenant === "string" && (TENANTS as string[]).includes(v.tenant) ? { tenant: v.tenant as TenantKind } : {}),
    });
  }

  const offers: LeaseOffer[] = [];
  for (const o of arr(raw.offers, MAX_OFFERS)) {
    if (!isObj(o) || !str(o.id) || !str(o.roomId)) continue;
    offers.push({
      id: str(o.id)!,
      roomId: str(o.roomId)!,
      tenant: oneOf(o.tenant, TENANTS, "tech"),
      premium: num(o.premium, 0, 20_000, 0),
      termDays: int(o.termDays, 1, 60, 6),
      minFootfall: int(o.minFootfall, 0, 100, 0),
      requirement: oneOf(o.requirement, REQUIREMENTS, "none"),
      deposit: num(o.deposit, 0, 100_000, 0),
      expiresDay: int(o.expiresDay, 0, BIG_DAY, 0),
    });
  }

  const leases: ActiveLease[] = [];
  const leasedRooms = new Set<string>();
  for (const l of arr(raw.leases, 200)) {
    if (!isObj(l) || !str(l.id) || !str(l.roomId) || leasedRooms.has(l.roomId as string)) continue;
    leasedRooms.add(l.roomId as string);
    const startDay = int(l.startDay, 0, BIG_DAY, 1);
    const termDays = int(l.termDays, 1, 60, 6);
    leases.push({
      id: str(l.id)!,
      roomId: str(l.roomId)!,
      tenant: oneOf(l.tenant, TENANTS, "tech"),
      premium: num(l.premium, 0, 20_000, 0),
      termDays,
      startDay,
      endDay: int(l.endDay, startDay, BIG_DAY, startDay + termDays),
      minFootfall: int(l.minFootfall, 0, 100, 0),
      requirement: oneOf(l.requirement, REQUIREMENTS, "none"),
      strikes: int(l.strikes, 0, 9, 0),
      missedPayments: int(l.missedPayments, 0, 9, 0),
      metDays: int(l.metDays, 0, BIG_DAY, 0),
      renewalPremium: typeof l.renewalPremium === "number" && Number.isFinite(l.renewalPremium) ? clamp(l.renewalPremium, 0, 20_000) : null,
      renewalDeadline: typeof l.renewalDeadline === "number" && Number.isFinite(l.renewalDeadline) ? int(l.renewalDeadline, 0, BIG_DAY, 0) : null,
    });
  }

  const e = isObj(raw.economy) ? raw.economy : {};
  const s = isObj(raw.staff) ? raw.staff : {};
  const loans: Loan[] = [];
  for (const l of arr(raw.loans, 8)) {
    if (!isObj(l) || !str(l.id)) continue;
    const principal = num(l.principal, 0, 10_000_000, 0);
    const balance = num(l.balance, 0, principal, 0);
    if (balance <= 0) continue;
    loans.push({ id: str(l.id)!, principal, balance, ratePct: num(l.ratePct, 0, 40, 5), takenDay: int(l.takenDay, 0, BIG_DAY, 1) });
  }
  const log: LifeLogEntry[] = [];
  for (const g of arr(raw.log, MAX_LOG)) {
    if (!isObj(g) || !str(g.id) || typeof g.en !== "string" || typeof g.zh !== "string") continue;
    log.push({ id: str(g.id)!, day: int(g.day, 0, BIG_DAY, 1), tone: oneOf(g.tone, ["good", "bad", "info"] as const, "info"), en: g.en.slice(0, 200), zh: g.zh.slice(0, 200) });
  }

  return {
    version: 1,
    seed: int(raw.seed, 0, 2 ** 31 - 1, base.seed),
    serial: int(raw.serial, 0, 2 ** 31 - 1, 0),
    lastDay: int(raw.lastDay, 0, BIG_DAY, 0),
    lastHour: int(raw.lastHour, -1, 23, -1),
    lastSlot: int(raw.lastSlot, -1, 96, -1),
    residents,
    reviews,
    offers,
    leases,
    economy: {
      phase: oneOf(e.phase, ["recession", "stable", "boom"] as const, "stable"),
      phaseDaysLeft: int(e.phaseDaysLeft, 0, 60, 6),
      demand: num(e.demand, 0.5, 1.5, 1),
      inflation: num(e.inflation, 0.5, 20, 1),
    },
    loans,
    staff: {
      cleaners: int(s.cleaners, 0, STAFF_MAX, 0),
      technicians: int(s.technicians, 0, STAFF_MAX, 0),
      security: int(s.security, 0, STAFF_MAX, 0),
      reception: int(s.reception, 0, STAFF_MAX, 0),
      shift: oneOf(s.shift, ["day", "night", "round_the_clock"] as const, "day"),
    },
    log,
  };
}

// ---------------------------------------------------------------------------------------------
// Derived helpers (UI + simulation)
// ---------------------------------------------------------------------------------------------

export function marketRatePct(economy: EconomyState): number {
  return round2(PHASE_BASE_RATE[economy.phase] + LOAN_SPREAD_PCT + (economy.inflation - 1) * 4);
}

export function loanDailyInterest(loan: Loan): number {
  return Math.round((loan.balance * loan.ratePct) / 100 / DAYS_PER_YEAR);
}

export function totalDebt(life: LifeState): number {
  return life.loans.reduce((s, l) => s + l.balance, 0);
}

export function creditLimit(rooms: RoomInstance[], economy: EconomyState): number {
  const assetValue = rooms.reduce((s, r) => s + ROOM_DEFS[r.type].cost, 0);
  const factor = economy.phase === "recession" ? 0.35 : economy.phase === "boom" ? 0.7 : 0.55;
  return Math.round((20_000 + assetValue * factor) / 1000) * 1000;
}

export function staffWagePerDay(staff: StaffState, inflation: number): number {
  const heads = (Object.keys(STAFF_WAGE) as StaffRoleKey[]).reduce((s, k) => s + staff[k] * STAFF_WAGE[k], 0);
  return Math.round(heads * (staff.shift === "round_the_clock" ? 1.5 : 1) * inflation);
}

export function isStaffOnDuty(shift: ShiftPattern, hour: number): boolean {
  if (shift === "round_the_clock") return true;
  const day = hour >= 7 && hour < 19;
  return shift === "day" ? day : !day;
}

/** Fraction of the 24h day each shift pattern covers; night shifts help residents more. */
function coverage(staff: StaffState, key: StaffRoleKey, nightWeight = 0.5): number {
  if (staff[key] <= 0) return 0;
  const shiftCover = staff.shift === "round_the_clock" ? 1 : staff.shift === "day" ? 1 - nightWeight : nightWeight;
  return Math.min(1, staff[key] * 0.35) * (0.4 + 0.6 * shiftCover);
}

export function displayName(r: { first: number; last: number }, lang: "en" | "zh"): string {
  return formatLifeName(r.first, r.last, lang);
}

export function residentRentBurden(resident: LifeResident, life: LifeState, rooms: RoomInstance[]): number {
  if (!resident.homeRoomId) return 0;
  const room = rooms.find((r) => r.id === resident.homeRoomId);
  if (!room) return 0;
  const rent = ROOM_DEFS.residential.baseRentOrFee * RENT_TIER_META[room.rentTier ?? "normal"].rentMult;
  const household = householdIncome(resident, life);
  return round2(rent / Math.max(1, household));
}

function householdIncome(resident: LifeResident, life: LifeState): number {
  const wageIndex = 1 + (life.economy.inflation - 1) * 0.55;
  const cycle = life.economy.phase === "recession" ? 0.88 : life.economy.phase === "boom" ? 1.08 : 1;
  let total = resident.income;
  if (resident.partnerId) {
    const p = life.residents.find((r) => r.id === resident.partnerId);
    if (p) total += p.income;
  }
  const kidCost = resident.kids * 70 * life.economy.inflation;
  // Living costs inflate fully while wages lag behind.
  const living = 240 * life.economy.inflation;
  return Math.max(50, total * wageIndex * cycle - kidCost - living * 0.5);
}

// Memoised lookup for agents -> named resident (inspector + renderer).
const indexCache = new WeakMap<LifeState, Map<string, LifeResident[]>>();
function residentsByRoom(life: LifeState): Map<string, LifeResident[]> {
  let map = indexCache.get(life);
  if (map) return map;
  map = new Map();
  for (const r of life.residents) {
    for (const key of [r.homeRoomId ? `h:${r.homeRoomId}` : null, r.workRoomId ? `w:${r.workRoomId}` : null]) {
      if (!key) continue;
      const list = map.get(key);
      if (list) list.push(r);
      else map.set(key, [r]);
    }
  }
  indexCache.set(life, map);
  return map;
}

/** Map a transient walking agent to their persistent named profile, if one exists. */
export function findResidentForAgent(life: LifeState, person: Pick<PersonAgent, "id" | "role" | "homeRoomId" | "profileId">): LifeResident | null {
  if (person.profileId === null) return null;
  if (person.profileId) return life.residents.find(r => r.id === person.profileId) ?? null;
  if (!person.homeRoomId) return null;
  const key = person.role === "resident" ? `h:${person.homeRoomId}` : person.role === "worker" ? `w:${person.homeRoomId}` : null;
  if (!key) return null;
  const list = residentsByRoom(life).get(key);
  if (!list || list.length === 0) return null;
  return list[Math.floor(lifeHash(person.id) * list.length)] ?? null;
}

export function visitorName(personId: string): { first: number; last: number } {
  return {
    first: Math.floor(lifeHash(personId, "f") * FIRST_NAMES_EN.length),
    last: Math.floor(lifeHash(personId, "l") * LAST_NAMES_EN.length),
  };
}

export type AgentLifeVisual = "rushing" | "moving" | "takeaway" | "date" | "playing" | null;

/** Cheap per-agent visual cue used by the renderer and inspector. Deterministic, no allocation. */
export function getAgentLifeVisual(
  person: PersonAgent,
  timeMinutes: number,
  day: number,
  homeRoom: RoomInstance | undefined,
  destRoom: RoomInstance | undefined,
  resident: LifeResident | null,
): AgentLifeVisual {
  const moving = person.state !== "inside_room";
  if (person.bodyScale === 0.72) {
    if (destRoom && (destRoom.type === "kid_center" || destRoom.type === "garden" || destRoom.type === "pool" || destRoom.type === "atrium")) return "playing";
    if (moving && timeMinutes >= 900 && timeMinutes <= 1140) return "playing";
  }
  if (person.role === "resident" && moving && homeRoom && homeRoom.leasedDay !== undefined && day - homeRoom.leasedDay <= 1) {
    return "moving";
  }
  if (person.role === "worker" && moving && resident && person.destinationRoomId === person.homeRoomId &&
    timeMinutes >= resident.workStart - 5 && timeMinutes <= resident.workStart + 90) {
    return "rushing";
  }
  if ((person.role === "resident" || person.role === "shopper") && person.pairId && resident?.partnerId &&
    timeMinutes >= 1080 && timeMinutes <= 1290) return "date";
  if (moving && person.hasTakeaway) return "takeaway";
  return null;
}

// ---------------------------------------------------------------------------------------------
// Population sync
// ---------------------------------------------------------------------------------------------

function nextId(life: LifeState, prefix: string): string {
  life.serial += 1;
  return `${prefix}${life.serial}`;
}

function makeResident(life: LifeState, salt: string, day: number, home: string | null, work: string | null): LifeResident {
  const u = (k: string) => lifeHash(life.seed, salt, k);
  const personality = PERSONALITIES[Math.floor(u("p") * PERSONALITIES.length)];
  const workStart = 480 + Math.floor(u("ws") * 6) * 15; // 08:00..09:15
  return {
    id: nextId(life, "lr"),
    first: Math.floor(u("f") * FIRST_NAMES_EN.length),
    last: Math.floor(u("l") * LAST_NAMES_EN.length),
    homeRoomId: home,
    workRoomId: work,
    partnerId: null,
    kids: 0,
    personality,
    workStart,
    workEnd: workStart + 510 + Math.floor(u("we") * 4) * 15,
    shopDay: Math.floor(u("sd") * 7),
    income: Math.round(INCOME_BY_PERSONALITY[personality] * (0.8 + u("i") * 0.45)),
    happiness: 72,
    lowDays: 0,
    complaints: [],
    movedInDay: day,
  };
}

function isLiveRoom(r: RoomInstance): boolean {
  return r.connected && !r.vacant && !r.onFire;
}

/** Keeps the named population aligned with built rooms. Mutates the (already copied) life. */
export function syncPopulation(life: LifeState, rooms: RoomInstance[], day: number): void {
  const byId = new Map(rooms.map((r) => [r.id, r]));
  // Drop people whose home or job vanished (demolished / vacated).
  const kept: LifeResident[] = [];
  for (const r of life.residents) {
    const home = r.homeRoomId ? byId.get(r.homeRoomId) : undefined;
    if (r.homeRoomId && (!home || home.vacant)) continue;
    const work = r.workRoomId ? byId.get(r.workRoomId) : undefined;
    if (r.workRoomId && (!work || work.vacant)) {
      if (!r.homeRoomId) continue; // commuter lost their job here
      r.workRoomId = null;
    }
    kept.push(r);
  }
  const keptIds = new Set(kept.map((r) => r.id));
  for (const r of kept) if (r.partnerId && !keptIds.has(r.partnerId)) r.partnerId = null;
  life.residents = kept;

  const homes = new Set<string>();
  const workers = new Map<string, number>();
  for (const r of kept) {
    if (r.homeRoomId) homes.add(r.homeRoomId);
    if (r.workRoomId) workers.set(r.workRoomId, (workers.get(r.workRoomId) ?? 0) + 1);
  }
  const offices = rooms.filter((r) => isLiveRoom(r) && (r.type === "commercial" || r.type === "mall" || r.type === "foodcourt" || r.type === "medical"));

  for (const room of rooms) {
    if (life.residents.length >= LIFE_MAX_RESIDENTS - 2) break;
    if (room.type !== "residential" || !isLiveRoom(room) || homes.has(room.id)) continue;
    const salt = `${room.id}:${day}`;
    const jobFor = (k: string) => {
      if (offices.length === 0 || lifeHash(life.seed, salt, k, "job") < 0.45) return null;
      return offices[Math.floor(lifeHash(life.seed, salt, k, "o") * offices.length)].id;
    };
    const head = makeResident(life, `${salt}:a`, day, room.id, jobFor("a"));
    life.residents.push(head);
    if (head.workRoomId) workers.set(head.workRoomId, (workers.get(head.workRoomId) ?? 0) + 1);
    if (lifeHash(life.seed, salt, "couple") < 0.55) {
      const partner = makeResident(life, `${salt}:b`, day, room.id, jobFor("b"));
      partner.last = head.last;
      partner.partnerId = head.id;
      head.partnerId = partner.id;
      if (head.personality === "family" || lifeHash(life.seed, salt, "kids") < 0.4) {
        head.kids = 1 + Math.floor(lifeHash(life.seed, salt, "kc") * 2);
        partner.kids = head.kids;
      }
      life.residents.push(partner);
      if (partner.workRoomId) workers.set(partner.workRoomId, (workers.get(partner.workRoomId) ?? 0) + 1);
    }
    homes.add(room.id);
  }
  // Two named commuters per staffed workplace.
  for (const room of offices) {
    let have = workers.get(room.id) ?? 0;
    while (have < 2 && life.residents.length < LIFE_MAX_RESIDENTS) {
      life.residents.push(makeResident(life, `${room.id}:${day}:c${have}`, day, null, room.id));
      have++;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Daily evaluation
// ---------------------------------------------------------------------------------------------

interface TowerFacts {
  avgWait: number;
  hasShopping: boolean;
  hasKidsPlace: boolean;
  hasSecurityRoom: boolean;
  dirtyHotels: number;
  brokenCount: number;
  litterByFloor: Record<number, number>;
  footfall: Record<number, number>;
  population: number;
  hotelOccupied: number;
}

function towerFacts(state: GameStoreState): TowerFacts {
  let hasShopping = false, hasKidsPlace = false, hasSecurityRoom = false, dirtyHotels = 0, brokenCount = 0, hotelOccupied = 0;
  for (const r of state.rooms) {
    if (!r.connected) continue;
    if (!r.vacant && (r.type === "mall" || r.type === "foodcourt")) hasShopping = true;
    if (r.type === "kid_center" || r.type === "garden" || r.type === "pool") hasKidsPlace = true;
    if (r.type === "security") hasSecurityRoom = true;
    if (isHotelRoomType(r.type)) {
      if (r.cleanliness && r.cleanliness !== "clean") dirtyHotels++;
      if (r.occupants > 0) hotelOccupied++;
    }
    if (r.brokenDown) brokenCount++;
  }
  for (const l of state.lifts) if (l.brokenDown) brokenCount++;
  return {
    avgWait: state.metrics?.avgLiftWaitSec ?? 0,
    hasShopping,
    hasKidsPlace,
    hasSecurityRoom,
    dirtyHotels,
    brokenCount,
    litterByFloor: state.metrics?.floorLitter ?? {},
    footfall: state.metrics?.floorFootfall ?? {},
    population: state.metrics?.population ?? state.people.length,
    hotelOccupied,
  };
}

function pushLog(life: LifeState, day: number, tone: LifeLogEntry["tone"], en: string, zh: string) {
  life.log = [{ id: nextId(life, "lg"), day, tone, en, zh }, ...life.log].slice(0, MAX_LOG);
}

function pushReview(life: LifeState, review: Omit<TenantReview, "id">) {
  life.reviews = [{ id: nextId(life, "rv"), ...review }, ...life.reviews].slice(0, MAX_REVIEWS);
}

export function averageReviewStars(life: LifeState): number {
  if (life.reviews.length === 0) return 3.5;
  return round2(life.reviews.reduce((s, r) => s + r.stars, 0) / life.reviews.length);
}

/** Evaluate resident needs, complaints, arrears and move-outs. Returns funds delta + vacated rooms. */
function evaluateResidents(life: LifeState, state: GameStoreState, facts: TowerFacts, day: number) {
  const roomById = new Map(state.rooms.map((r) => [r.id, r]));
  let fundsDelta = 0;
  const vacate = new Set<string>();
  const securityCover = Math.max(coverage(life.staff, "security", 0.7), facts.hasSecurityRoom ? 0.5 : 0);
  const cleanCover = coverage(life.staff, "cleaners", 0.4);
  const techCover = coverage(life.staff, "technicians", 0.5);
  const reception = coverage(life.staff, "reception", 0.3);
  const householdsDone = new Set<string>();

  for (const r of life.residents) {
    const complaints: ComplaintKind[] = [];
    let score = 78;
    const p = r.personality;
    const home = r.homeRoomId ? roomById.get(r.homeRoomId) : undefined;
    if (home) {
      const burden = residentRentBurden(r, life, state.rooms);
      const limit = p === "thrifty" ? 0.42 : p === "ambitious" ? 0.6 : 0.5;
      if (burden > limit) { complaints.push("rent"); score -= 14 + (burden - limit) * 40; }
      if (home.synergyTags?.includes("noise_penalty")) { complaints.push("noise"); score -= p === "quiet" ? 18 : 9; }
      const litter = facts.litterByFloor[home.floor] ?? 0;
      if (litter * (1 - cleanCover) > 25) { complaints.push("dirty"); score -= 10; }
      if (facts.population > 50 && securityCover < 0.3) { complaints.push("safety"); score -= p === "family" ? 14 : 7; }
      if (!facts.hasShopping || (r.kids > 0 && !facts.hasKidsPlace)) { complaints.push("amenities"); score -= p === "social" || p === "family" ? 12 : 6; }
    }
    const waitLimit = p === "ambitious" ? 18 : 28;
    if (r.workRoomId && facts.avgWait > waitLimit) { complaints.push("commute"); score -= Math.min(20, (facts.avgWait - waitLimit) * 0.8); }
    if (r.homeRoomId && r.workRoomId) score += 6; // in-tower job: zero commute
    if (facts.brokenCount * (1 - techCover) >= 2) { complaints.push("breakdowns"); score -= 8; }
    if (p === "social" && facts.hasShopping) score += 4;
    score += reception * 4;
    r.happiness = round2(clamp(r.happiness + (clamp(score, 0, 100) - r.happiness) * 0.45, 0, 100));
    r.complaints = complaints;
    r.lowDays = r.happiness < 38 ? r.lowDays + 1 : Math.max(0, r.lowDays - 1);

    if (home && !householdsDone.has(home.id)) {
      householdsDone.add(home.id);
      const burden = residentRentBurden(r, life, state.rooms);
      if (burden > 0.75 && day > r.movedInDay + 1) {
        // Household can't cover the rent the base simulation booked: arrears.
        const rent = ROOM_DEFS.residential.baseRentOrFee * RENT_TIER_META[home.rentTier ?? "normal"].rentMult;
        fundsDelta -= Math.round(rent * clamp(burden - 0.75, 0.1, 0.6));
      }
    }
    if (home && r.lowDays >= 3 && !vacate.has(home.id)) {
      vacate.add(home.id);
      const topic = complaints[0] ?? "rent";
      pushReview(life, { day, first: r.first, last: r.last, stars: 1 + Math.floor(lifeHash(r.id, day) * 2), topic });
      pushLog(life, day, "bad",
        `${displayName(r, "en")} moved out of ${formatFloorLabel(home.floor)}: "${COMPLAINT_TEXT[topic].en}"`,
        `${displayName(r, "zh")} 已遷出 ${formatFloorLabel(home.floor)}：「${COMPLAINT_TEXT[topic].zh}」`);
    } else if (r.happiness >= 82 && lifeHash(life.seed, r.id, day, "praise") < 0.06) {
      pushReview(life, { day, first: r.first, last: r.last, stars: r.happiness >= 90 ? 5 : 4, topic: "praise" });
    }
  }
  return { fundsDelta, vacate };
}

/** New households move into vacant flats when demand, reviews and conditions allow. */
function residentialMoveIns(life: LifeState, rooms: RoomInstance[], day: number): string[] {
  const reviews = averageReviewStars(life);
  const chance = clamp(0.25 * life.economy.demand + (reviews - 3) * 0.12, 0.05, 0.75);
  const filled: string[] = [];
  for (const r of rooms) {
    if (r.type !== "residential" || !r.vacant || !r.connected || r.onFire) continue;
    if (lifeHash(life.seed, r.id, day, "movein") < chance) filled.push(r.id);
  }
  return filled;
}

// ---------------------------------------------------------------------------------------------
// Leasing
// ---------------------------------------------------------------------------------------------

export function requirementMet(req: LeaseRequirement, life: LifeState, facts: TowerFacts, room: RoomInstance): boolean {
  switch (req) {
    case "none": return true;
    case "security": return life.staff.security > 0 || facts.hasSecurityRoom;
    case "fast_lifts": return facts.avgWait < 20;
    case "clean": return life.staff.cleaners > 0 && facts.dirtyHotels === 0;
    case "technician": return life.staff.technicians > 0 && !room.brokenDown;
    case "quiet": return !room.synergyTags?.includes("noise_penalty");
    case "reception": return life.staff.reception > 0;
  }
}

function requirementTopic(req: LeaseRequirement): ComplaintKind {
  const map: Record<LeaseRequirement, ComplaintKind> = {
    none: "amenities", security: "safety", fast_lifts: "commute", clean: "dirty",
    technician: "breakdowns", quiet: "noise", reception: "amenities",
  };
  return map[req];
}

// The base simulation can open a shop between hourly bidding rounds. Allow
// a new operator to sign a longer lease while that opening offer is current.
function openForBids(room: RoomInstance, day: number) {
  return LEASABLE_TYPES.has(room.type) && room.connected && !room.onFire && !room.brokenDown &&
    (room.vacant || (room.leasedDay !== undefined && room.leasedDay <= day && day - room.leasedDay <= 2));
}

function generateOffers(life: LifeState, rooms: RoomInstance[], facts: TowerFacts, day: number) {
  const leased = new Set(life.leases.map((l) => l.roomId));
  life.offers = life.offers.filter((o) => o.expiresDay >= day && rooms.some((r) => r.id === o.roomId && openForBids(r, day)));
  const offered = new Set(life.offers.map((o) => o.roomId));
  const candidates = rooms.filter((r) => openForBids(r, day) && !leased.has(r.id) && !offered.has(r.id));
  for (const room of candidates) {
    if (life.offers.length >= MAX_OFFERS) break;
    const kinds = TENANTS.filter((k) => TENANT_PROFILES[k].rooms.includes(room.type));
    if (kinds.length === 0) continue;
    const bidders = Math.min(kinds.length, clamp(Math.round(1 + life.economy.demand * 1.6 * lifeHash(life.seed, room.id, day, "n") + 0.4), 2, 3));
    for (let i = 0; i < bidders && life.offers.length < MAX_OFFERS; i++) {
      const u = (k: string) => lifeHash(life.seed, room.id, day, i, k);
      const [tenant] = kinds.splice(Math.floor(u("k") * kinds.length), 1);
      const prof = TENANT_PROFILES[tenant];
      const requirement = prof.requirements[Math.floor(u("r") * prof.requirements.length)];
      const footfall = facts.footfall[room.floor] ?? 0;
      const strict = requirement === "none" ? 0.85 : 1.15;
      const premium = Math.round((prof.premium * life.economy.demand * life.economy.inflation * strict * (0.75 + u("p") * 0.6) + footfall * 2) / 10) * 10;
      const termDays = prof.term[0] + Math.floor(u("t") * (prof.term[1] - prof.term[0] + 1));
      life.offers.push({
        id: nextId(life, "of"),
        roomId: room.id,
        tenant,
        premium,
        termDays,
        minFootfall: Math.round(clamp(footfall * (0.5 + u("f") * 0.6), 0, 90)),
        requirement,
        deposit: Math.round(premium * (1 + Math.floor(u("d") * 3))),
        expiresDay: room.vacant ? day + 2 : (room.leasedDay ?? day) + 2,
      });
    }
  }
}

function evaluateLeases(life: LifeState, rooms: RoomInstance[], facts: TowerFacts, day: number) {
  let fundsDelta = 0;
  const vacate = new Set<string>();
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const next: ActiveLease[] = [];
  for (const lease of life.leases) {
    const room = byId.get(lease.roomId);
    if (!room) continue; // demolished: lease void
    const name = TENANT_TEXT[lease.tenant];
    if (room.vacant && lease.renewalPremium === null) {
      continue; // baseline simulation evicted the tenant (low satisfaction)
    }
    if (lease.renewalDeadline !== null) {
      if (day > lease.renewalDeadline) {
        vacate.add(room.id);
        pushLog(life, day, "info", `${name.en} left ${formatFloorLabel(room.floor)} when the lease expired.`, `${name.zh} 租約期滿，已遷離 ${formatFloorLabel(room.floor)}。`);
        continue;
      }
      next.push(lease);
      continue;
    }
    const footfall = facts.footfall[room.floor] ?? 0;
    const met = requirementMet(lease.requirement, life, facts, room) && footfall >= lease.minFootfall;
    const defaultChance = TENANT_PROFILES[lease.tenant].risk * (life.economy.phase === "recession" ? 0.45 : life.economy.phase === "boom" ? 0.03 : 0.1);
    const defaults = lifeHash(life.seed, lease.id, day, "default") < defaultChance;
    const l = { ...lease };
    if (defaults) {
      l.missedPayments++;
    } else {
      fundsDelta += met ? l.premium : Math.round(l.premium * 0.5);
    }
    if (met) l.metDays++;
    else l.strikes++;
    if (l.strikes >= 3) {
      vacate.add(room.id);
      pushReview(life, { day, ...visitorName(l.id), stars: 1, topic: requirementTopic(l.requirement), tenant: l.tenant });
      pushLog(life, day, "bad", `${name.en} broke its lease on ${formatFloorLabel(room.floor)} — terms not met.`, `${name.zh} 因條款未獲履行，解除 ${formatFloorLabel(room.floor)} 租約。`);
      continue;
    }
    if (l.missedPayments >= 3) {
      vacate.add(room.id);
      pushLog(life, day, "bad", `${name.en} defaulted on ${formatFloorLabel(room.floor)}. Deposit kept.`, `${name.zh} 拖欠租金違約（${formatFloorLabel(room.floor)}），按金已沒收。`);
      continue;
    }
    if (day >= l.endDay) {
      const loyalty = l.strikes === 0 ? 1.08 : 0.95;
      l.renewalPremium = Math.round((l.premium * life.economy.demand * loyalty * (1 + (life.economy.inflation - 1) * 0.5)) / 10) * 10;
      l.renewalDeadline = day + 2;
      pushReview(life, { day, ...visitorName(l.id), stars: clamp(5 - l.strikes - l.missedPayments, 1, 5), topic: l.strikes === 0 ? "praise" : requirementTopic(l.requirement), tenant: l.tenant });
      pushLog(life, day, "info", `${name.en} wants to renew at $${l.renewalPremium}/day.`, `${name.zh} 希望以每日 $${l.renewalPremium} 續約。`);
    }
    next.push(l);
  }
  life.leases = next;
  return { fundsDelta, vacate };
}

// ---------------------------------------------------------------------------------------------
// Economy
// ---------------------------------------------------------------------------------------------

function advanceEconomy(life: LifeState, day: number): EconomyPhase | null {
  const e = { ...life.economy };
  let changed: EconomyPhase | null = null;
  e.phaseDaysLeft -= 1;
  if (e.phaseDaysLeft <= 0) {
    const u = lifeHash(life.seed, day, "phase");
    const nextPhase: EconomyPhase = e.phase === "stable"
      ? (u < 0.45 ? "boom" : u < 0.8 ? "recession" : "stable")
      : e.phase === "boom" ? (u < 0.55 ? "stable" : u < 0.85 ? "recession" : "boom")
      : (u < 0.7 ? "stable" : u < 0.85 ? "boom" : "recession");
    if (nextPhase !== e.phase) changed = nextPhase;
    e.phase = nextPhase;
    e.phaseDaysLeft = 4 + Math.floor(lifeHash(life.seed, day, "len") * 7);
  }
  e.demand = round2(e.demand + (PHASE_DEMAND[e.phase] - e.demand) * 0.35);
  e.inflation = Math.round(e.inflation * (1 + PHASE_INFLATION_PER_DAY[e.phase]) * 10000) / 10000;
  life.economy = e;
  return changed;
}

// ---------------------------------------------------------------------------------------------
// Hourly staff effects
// ---------------------------------------------------------------------------------------------

function staffHour(life: LifeState, rooms: RoomInstance[], hour: number, day: number): RoomInstance[] | null {
  const s = life.staff;
  if (!isStaffOnDuty(s.shift, hour) || (s.cleaners === 0 && s.technicians === 0)) return null;
  let out: RoomInstance[] | null = null;
  let cleanBudget = s.cleaners;
  let techBudget = s.technicians;
  for (let i = 0; i < rooms.length && (cleanBudget > 0 || techBudget > 0); i++) {
    const r = rooms[i];
    let patch: Partial<RoomInstance> | null = null;
    if (cleanBudget > 0 && isHotelRoomType(r.type) && r.cleanliness && r.cleanliness !== "clean" && r.occupants === 0) {
      patch = { cleanliness: r.cleanliness === "infested" ? "dirty" : "clean", dirtySeconds: 0 };
      cleanBudget--;
    }
    if (techBudget > 0 && (r.brokenDown || (r.reliability !== undefined && r.reliability < 70))) {
      const fix = r.brokenDown && lifeHash(life.seed, r.id, day, hour) < 0.6;
      patch = { ...(patch ?? {}), reliability: Math.min(100, (r.reliability ?? 100) + 18), ...(fix ? { brokenDown: false } : {}) };
      techBudget--;
    }
    if (patch) {
      out ??= rooms.slice();
      out[i] = { ...r, ...patch };
    }
  }
  return out;
}

function techLifts(life: LifeState, state: GameStoreState, hour: number, day: number) {
  const s = life.staff;
  if (s.technicians === 0 || !isStaffOnDuty(s.shift, hour)) return null;
  let budget = s.technicians;
  let out: GameStoreState["lifts"] | null = null;
  for (let i = 0; i < state.lifts.length && budget > 0; i++) {
    const l = state.lifts[i];
    if (!l.brokenDown && (l.reliability ?? 100) >= 70) continue;
    const fix = l.brokenDown && lifeHash(life.seed, l.id, day, hour) < 0.5;
    out ??= state.lifts.slice();
    out[i] = { ...l, reliability: Math.min(100, (l.reliability ?? 100) + 15), ...(fix ? { brokenDown: false } : {}) };
    budget--;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Quarter-hour crowd behaviour (late commuters rushing, couples meeting)
// ---------------------------------------------------------------------------------------------

function crowdSlot(life: LifeState, state: GameStoreState): PersonAgent[] | null {
  const t = state.timeMinutes % 1440;
  const evening = t >= 1080 && t <= 1290;
  const morning = t >= 450 && t <= 660;
  if (!evening && !morning) {
    // Reset any rush boost once the morning is over.
    let out: PersonAgent[] | null = null;
    for (let i = 0; i < state.people.length; i++) {
      const p = state.people[i];
      if (p.role !== "worker" || p.walkSpeed === undefined) continue;
      const base = getPersonalWalkSpeed(p.role, p.id);
      if (p.walkSpeed > base * 1.3) {
        out ??= state.people.slice();
        out[i] = { ...p, walkSpeed: base };
      }
    }
    return out;
  }
  let out: PersonAgent[] | null = null;
  const homeById = new Map<string, RoomInstance>();
  for (const r of state.rooms) homeById.set(r.id, r);
  for (let i = 0; i < state.people.length; i++) {
    const p = state.people[i];
    if (morning && p.role === "worker" && p.state !== "inside_room" && p.destinationRoomId === p.homeRoomId) {
      const res = findResidentForAgent(life, p);
      const late = res ? t > res.workStart : t > 540;
      const base = getPersonalWalkSpeed(p.role, p.id);
      if (late && (p.walkSpeed ?? base) < base * 1.3) {
        out ??= state.people.slice();
        out[i] = { ...p, walkSpeed: base * 1.42, carryProp: p.carryProp === "coffee" ? "briefcase" : p.carryProp };
      }
    } else if (evening && p.role === "resident" && p.pairId && !p.socialBubble && p.state === "walking") {
      const res = findResidentForAgent(life, p);
      if (res?.partnerId) {
        out ??= state.people.slice();
        out[i] = { ...p, socialBubble: "heart", socialBubbleTimer: 6 };
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Main step
// ---------------------------------------------------------------------------------------------

function cloneLife(life: LifeState): LifeState {
  return {
    ...life,
    residents: life.residents.map((r) => ({ ...r })),
    reviews: life.reviews.slice(),
    offers: life.offers.slice(),
    leases: life.leases.slice(),
    economy: { ...life.economy },
    loans: life.loans.map((l) => ({ ...l })),
    staff: { ...life.staff },
    log: life.log.slice(),
  };
}

function vacateRooms(rooms: RoomInstance[], ids: Set<string>, refill: Set<string>, day: number): RoomInstance[] {
  if (ids.size === 0 && refill.size === 0) return rooms;
  return rooms.map((r) => {
    if (ids.has(r.id) && !r.vacant) {
      return { ...r, vacant: true, lowSatSeconds: 0, leaseProgress: r.type === "residential" ? undefined : 0, thrivingDays: 0 };
    }
    if (refill.has(r.id) && r.vacant) {
      return { ...r, vacant: false, leasedDay: day, thrivingDays: 0, lowSatSeconds: 0, satisfaction: Math.max(r.satisfaction, 65) };
    }
    return r;
  });
}

export function runDailyLife(life: LifeState, state: GameStoreState, day: number) {
  let funds = 0;
  const notes: GameNotification[] = [];
  const changed = advanceEconomy(life, day);
  if (changed) {
    const en = changed === "boom" ? "Economic boom! Tenant demand and loan rates are rising." : changed === "recession" ? "Recession hits: demand falls, risky tenants may default." : "The economy has stabilised.";
    const zh = changed === "boom" ? "經濟繁榮！租務需求與貸款利率上升。" : changed === "recession" ? "經濟衰退：需求下降，高風險租戶或會違約。" : "經濟回穩。";
    notes.push(createNotification(changed === "recession" ? "warning" : "info", en, zh));
    pushLog(life, day, changed === "recession" ? "bad" : changed === "boom" ? "good" : "info", en, zh);
  }
  const facts = towerFacts(state);
  syncPopulation(life, state.rooms, day);
  const residents = evaluateResidents(life, state, facts, day);
  funds += residents.fundsDelta;
  const leases = evaluateLeases(life, state.rooms, facts, day);
  funds += leases.fundsDelta;
  const vacate = new Set([...residents.vacate, ...leases.vacate]);
  const moveIns = new Set(residentialMoveIns(life, state.rooms, day).filter((id) => !vacate.has(id)));
  generateOffers(life, state.rooms, facts, day);

  // Loans: interest only.
  const interest = life.loans.reduce((s, l) => s + loanDailyInterest(l), 0);
  funds -= interest;
  // Contract staff wages, reception hotel tips.
  funds -= staffWagePerDay(life.staff, life.economy.inflation);
  funds += Math.round(Math.min(facts.hotelOccupied, life.staff.reception * 6) * 35 * life.economy.inflation);
  // Macro market adjustment on spending in the tower.
  const income = state.metrics?.dailyIncome ?? 0;
  funds += Math.round(Math.max(0, income) * (life.economy.demand - 1) * 0.3);

  if (vacate.size > 0) {
    notes.push(createNotification("warning", `${vacate.size} tenant(s) moved out today. Check Tower Life.`, `今天有 ${vacate.size} 個租戶遷出，請查看大廈生活。`));
  }
  if (moveIns.size > 0) {
    pushLog(life, day, "good", `${moveIns.size} new household(s) moved in.`, `${moveIns.size} 戶新住戶已搬入。`);
  }
  const rooms = vacateRooms(state.rooms, vacate, moveIns, day);
  if (moveIns.size > 0 || vacate.size > 0) syncPopulation(life, rooms, day);
  return { funds: Math.round(funds), rooms, notes };
}

export function stepLife(state: GameStoreState, dtSeconds: number): Partial<GameStoreState> {
  if (!(dtSeconds > 0) || !Number.isFinite(dtSeconds)) return {};
  const prev = getLife(state);
  const t = ((state.timeMinutes % 1440) + 1440) % 1440;
  const hour = Math.floor(t / 60);
  const slot = Math.floor(t / 15);
  const day = state.day;
  if (prev.lastDay === day && prev.lastHour === hour && prev.lastSlot === slot) return {};

  // Deep copy only on day boundaries; hourly/quarter-hour passes never mutate nested data.
  const life = prev.lastDay !== day ? cloneLife(prev) : { ...prev };
  const out: Partial<GameStoreState> & { life?: LifeState } = {};
  let rooms = state.rooms;
  let funds = state.funds;
  let notifications = state.notifications;

  if (prev.lastDay === 0) {
    // First run / migrated save: seed the population without charging anything.
    syncPopulation(life, rooms, day);
    generateOffers(life, rooms, towerFacts(state), day);
  } else if (prev.lastDay !== day) {
    const res = runDailyLife(life, { ...state, rooms }, day);
    funds += res.funds;
    rooms = res.rooms;
    if (res.notes.length) notifications = [...res.notes, ...notifications].slice(0, 12);
  }
  if (prev.lastHour !== hour) {
    // Newly built or vacated spaces attract bids within the hour (generateOffers copies arrays).
    if (prev.lastDay !== 0) generateOffers(life, rooms, towerFacts({ ...state, rooms }), day);
    const fixed = staffHour(life, rooms, hour, day);
    if (fixed) rooms = fixed;
    const lifts = techLifts(life, state, hour, day);
    if (lifts) out.lifts = lifts;
  }
  if (prev.lastSlot !== slot) {
    const current = { ...state, rooms };
    const trips = startDailyTrips(life, current, slot);
    if (trips.length) current.people = current.people.concat(trips);
    const people = crowdSlot(life, current);
    if (people || trips.length) out.people = people ?? current.people;
  }

  life.lastDay = day;
  life.lastHour = hour;
  life.lastSlot = slot;
  out.life = life;
  if (rooms !== state.rooms) out.rooms = rooms;
  if (funds !== state.funds) out.funds = funds;
  if (notifications !== state.notifications) out.notifications = notifications;
  return out as Partial<GameStoreState>;
}

// ---------------------------------------------------------------------------------------------
// Player actions (pure: return a patch or an error key)
// ---------------------------------------------------------------------------------------------

export type LifeActionResult = { ok: true; patch: Partial<GameStoreState> } | { ok: false; error: "notEnough" | "actionFailed" };
type ActionState = Pick<GameStoreState, "funds" | "rooms" | "day">;

const ok = (life: LifeState, extra: Partial<GameStoreState> = {}): LifeActionResult =>
  ({ ok: true, patch: { ...extra, life } as Partial<GameStoreState> });
const fail = (error: "notEnough" | "actionFailed"): LifeActionResult => ({ ok: false, error });

export function acceptLeaseOffer(state: ActionState, lifeIn: LifeState, offerId: string): LifeActionResult {
  const offer = lifeIn.offers.find((o) => o.id === offerId);
  if (!offer || offer.expiresDay < state.day) return fail("actionFailed");
  const room = state.rooms.find((r) => r.id === offer.roomId);
  if (!room || !openForBids(room, state.day) || !TENANT_PROFILES[offer.tenant].rooms.includes(room.type) ||
      lifeIn.leases.some((l) => l.roomId === room.id)) return fail("actionFailed");
  const life = cloneLife(lifeIn);
  life.offers = life.offers.filter((o) => o.roomId !== room.id);
  life.leases = [...life.leases, {
    id: nextId(life, "ls"),
    roomId: room.id,
    tenant: offer.tenant,
    premium: offer.premium,
    termDays: offer.termDays,
    startDay: state.day,
    endDay: state.day + offer.termDays,
    minFootfall: offer.minFootfall,
    requirement: offer.requirement,
    strikes: 0,
    missedPayments: 0,
    metDays: 0,
    renewalPremium: null,
    renewalDeadline: null,
  }];
  const name = TENANT_TEXT[offer.tenant];
  pushLog(life, state.day, "good", `Signed ${name.en} on ${formatFloorLabel(room.floor)} for ${offer.termDays} days.`, `已與${name.zh}簽訂 ${formatFloorLabel(room.floor)} ${offer.termDays} 日租約。`);
  const rooms = state.rooms.map((r) => r.id === room.id
    ? { ...r, vacant: false, leaseProgress: undefined, leasedDay: state.day, thrivingDays: 0, lowSatSeconds: 0, satisfaction: Math.max(r.satisfaction, 72) }
    : r);
  return ok(life, { rooms, funds: state.funds + offer.deposit });
}

export function respondRenewal(state: ActionState, lifeIn: LifeState, leaseId: string, accept: boolean): LifeActionResult {
  const lease = lifeIn.leases.find((l) => l.id === leaseId);
  if (!lease || lease.renewalPremium === null) return fail("actionFailed");
  const life = cloneLife(lifeIn);
  const room = state.rooms.find((r) => r.id === lease.roomId);
  if (!accept || !room) {
    life.leases = life.leases.filter((l) => l.id !== leaseId);
    const rooms = room ? state.rooms.map((r) => r.id === room.id ? { ...r, vacant: true, leaseProgress: 0, thrivingDays: 0 } : r) : state.rooms;
    return ok(life, { rooms });
  }
  life.leases = life.leases.map((l) => l.id === leaseId
    ? { ...l, premium: lease.renewalPremium!, startDay: state.day, endDay: state.day + l.termDays, strikes: 0, missedPayments: 0, renewalPremium: null, renewalDeadline: null }
    : l);
  return ok(life);
}

export function takeLoan(state: ActionState, lifeIn: LifeState, amount: number): LifeActionResult {
  if (!Number.isFinite(amount) || amount <= 0 || lifeIn.loans.length >= 6) return fail("actionFailed");
  if (totalDebt(lifeIn) + amount > creditLimit(state.rooms, lifeIn.economy)) return fail("actionFailed");
  const life = cloneLife(lifeIn);
  life.loans.push({ id: nextId(life, "ln"), principal: amount, balance: amount, ratePct: marketRatePct(life.economy), takenDay: state.day });
  return ok(life, { funds: state.funds + amount });
}

export function repayLoan(state: ActionState, lifeIn: LifeState, loanId: string, amount: number): LifeActionResult {
  const loan = lifeIn.loans.find((l) => l.id === loanId);
  if (!loan || !Number.isFinite(amount) || amount <= 0) return fail("actionFailed");
  const pay = Math.min(amount, loan.balance);
  if (state.funds < pay) return fail("notEnough");
  const life = cloneLife(lifeIn);
  life.loans = life.loans
    .map((l) => (l.id === loanId ? { ...l, balance: l.balance - pay } : l))
    .filter((l) => l.balance > 0.5);
  return ok(life, { funds: state.funds - pay });
}

export function refinanceLoan(state: ActionState, lifeIn: LifeState, loanId: string): LifeActionResult {
  const loan = lifeIn.loans.find((l) => l.id === loanId);
  const rate = marketRatePct(lifeIn.economy);
  if (!loan || rate >= loan.ratePct) return fail("actionFailed");
  const fee = Math.round((loan.balance * REFINANCE_FEE_PCT) / 100);
  if (state.funds < fee) return fail("notEnough");
  const life = cloneLife(lifeIn);
  life.loans = life.loans.map((l) => (l.id === loanId ? { ...l, ratePct: rate } : l));
  return ok(life, { funds: state.funds - fee });
}

export function changeStaff(state: ActionState, lifeIn: LifeState, role: StaffRoleKey, delta: 1 | -1): LifeActionResult {
  const current = lifeIn.staff[role];
  const next = current + delta;
  if (next < 0 || next > STAFF_MAX) return fail("actionFailed");
  const fee = delta > 0 ? Math.round(STAFF_HIRE_FEE[role] * lifeIn.economy.inflation) : 0;
  if (state.funds < fee) return fail("notEnough");
  const life = cloneLife(lifeIn);
  life.staff[role] = next;
  return ok(life, fee ? { funds: state.funds - fee } : {});
}

export function setShift(lifeIn: LifeState, shift: ShiftPattern): LifeActionResult {
  if (lifeIn.staff.shift === shift) return fail("actionFailed");
  const life = cloneLife(lifeIn);
  life.staff.shift = shift;
  return ok(life);
}
