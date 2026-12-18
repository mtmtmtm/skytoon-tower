import { getLiftUpgradedStats, MAINTENANCE_REPAIR_COST, POWER_UTILITY_COST_PER_KW } from "./constants";
import {
  compareWaitingPassengers,
  emptyLiftDesk,
  escalatorDirection,
  parseLiftDesk,
  replayLiftSetup,
  scheduledLiftPolicy,
  zonesForDispatch,
  type EscalatorDirection,
  type LiftDesk,
  type LiftScheduleWindow,
  type LiftSetupSnapshot,
  type TrafficPulse,
} from "./transitLifts";
import {
  activePassCount,
  emptyParkingDesk,
  parkingRevenue,
  parseParkingDesk,
  reservedPassCount,
  tickPasses,
  type ParkingDesk,
} from "./transitParking";
import {
  emptyHkDesk,
  HK_FARES,
  hkRates,
  hkSiteFromRooms,
  parseHkDesk,
  type HkDesk,
  type PedBridge,
} from "./transitHk";
import {
  connectedTowerCount,
  districtIncome,
  isBridgeLanding,
  emptyDistrict,
  parseDistrict,
  softenNegotiations,
  type DistrictDesk,
  type SharedFacility,
} from "./transitDistrict";
import type { GameNotification, GameStoreState, LiftPolicy, LiftShaft, LiftZoneMode } from "./types";

export type { EscalatorDirection, LiftDesk, ParkingDesk, HkDesk, DistrictDesk, PedBridge, SharedFacility };
export { connectedTowerCount, compareWaitingPassengers, escalatorDirection, scheduledLiftPolicy };

export interface TransitState {
  version: 1;
  clockDay: number;
  unbanked: number;
  lifts: LiftDesk;
  parking: ParkingDesk;
  hk: HkDesk;
  district: DistrictDesk;
}

let sequence = 0;
function nextId(prefix: string) {
  sequence += 1;
  return `${prefix}-${sequence.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createTransit(): TransitState {
  return {
    version: 1,
    clockDay: 1,
    unbanked: 0,
    lifts: emptyLiftDesk(),
    parking: emptyParkingDesk(),
    hk: emptyHkDesk(),
    district: emptyDistrict(),
  };
}

export function parseTransit(raw: unknown): TransitState {
  const transit = createTransit();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return transit;
  const input = raw as Partial<TransitState>;
  if (typeof input.clockDay === "number" && Number.isFinite(input.clockDay) && input.clockDay >= 0) {
    transit.clockDay = Math.min(100000, Math.floor(input.clockDay));
  }
  if (typeof input.unbanked === "number" && Number.isFinite(input.unbanked)) {
    transit.unbanked = Math.min(0.999, Math.max(0, input.unbanked));
  }
  transit.lifts = parseLiftDesk(input.lifts);
  transit.parking = parseParkingDesk(input.parking);
  transit.hk = parseHkDesk(input.hk);
  transit.district = parseDistrict(input.district);
  return transit;
}

function note(kind: GameNotification["kind"], messageEn: string, messageZh: string): GameNotification {
  return { id: nextId("notice"), kind, messageEn, messageZh, timestamp: Date.now() };
}

function spanFloors(lifts: LiftShaft[]) {
  return lifts.reduce((max, lift) => Math.max(max, lift.maxFloor - lift.minFloor), 4);
}

function capturePulse(state: GameStoreState): TrafficPulse {
  const metrics = state.metrics;
  return {
    minute: Math.floor(state.timeMinutes) % 1440,
    arrivals: Math.max(1, Math.round(metrics?.throughputPaxPerMin || metrics?.maxQueueLength || 4)),
    avgTravelFloors: Math.max(2, Math.round(spanFloors(state.lifts ?? []) / 3)),
    waiting: metrics?.maxQueueLength ?? 0,
  };
}

function snapshotSetup(state: GameStoreState, name: string): LiftSetupSnapshot {
  const lifts = state.lifts ?? [];
  const capacity = lifts.reduce((sum, lift) => sum + lift.car.capacity, 0) || 10;
  const speed = lifts.length ? lifts.reduce((sum, lift) => sum + lift.speedFloorsPerSec, 0) / lifts.length : 3;
  const tally = new Map<LiftPolicy, number>();
  for (const lift of lifts) tally.set(lift.policy, (tally.get(lift.policy) ?? 0) + 1);
  const policy = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "balanced";
  return {
    id: nextId("desk"),
    name: name.slice(0, 24),
    carCount: Math.max(1, lifts.length),
    capacity: Math.max(1, Math.round(capacity / Math.max(1, lifts.length))),
    speed,
    policy,
    destinationDispatch: state.transit.lifts.destinationDispatch,
    walkBias: state.transit.lifts.walkBias,
    standby: state.transit.lifts.powerSaveStandby,
  };
}

function applySchedule(lifts: LiftShaft[], desk: LiftDesk, minute: number) {
  let changed = false;
  const next = lifts.map((lift) => {
    const policy = scheduledLiftPolicy(desk, lift.id, minute);
    if (!policy || lift.policy === policy) return lift;
    changed = true;
    return { ...lift, policy };
  });
  return changed ? next : lifts;
}

function metroIsLive(state: GameStoreState) {
  return (state.rooms ?? []).some((room) => room.type === "metro" && room.connected !== false);
}

function deskIsQuiet(transit: TransitState, day: number, metro: boolean) {
  const lifts = transit.lifts;
  const parking = transit.parking;
  const hk = transit.hk;
  const district = transit.district;
  if (transit.clockDay !== day) return false;
  if (lifts.destinationDispatch || lifts.schedules.length || lifts.escalators.length || lifts.recording || lifts.breakdownRescue || lifts.powerSaveStandby) return false;
  if (parking.hourlyPrice > 0 || parking.passes.length || parking.evChargers > 0) return false;
  if (hk.bus || hk.minibus || hk.taxi || (hk.mtr && metro) || hk.bridges.some((bridge) => bridge.open) || hk.spawnCredit > 0) return false;
  if (district.podiumOpen || district.skybridges.some((bridge) => bridge.built) || district.plots.some((plot) => plot.status === "negotiating")) return false;
  return true;
}

export function stepTransit(state: GameStoreState, dtSeconds: number): Partial<GameStoreState> {
  if (state.visitSession || !(dtSeconds > 0) || !Number.isFinite(dtSeconds)) return {};
  const current = state.transit ?? createTransit();
  if (deskIsQuiet(current, state.day, metroIsLive(state))) return {};

  const gameMinutes = dtSeconds * 4;
  const transit: TransitState = {
    ...current,
    unbanked: current.unbanked,
    lifts: { ...current.lifts, pulses: current.lifts.pulses, setups: current.lifts.setups },
    parking: { ...current.parking, passes: current.parking.passes },
    hk: { ...current.hk, boarded: { ...current.hk.boarded }, bridges: current.hk.bridges },
    district: { ...current.district, plots: current.district.plots, skybridges: current.district.skybridges },
  };
  if (transit.clockDay !== state.day) {
    transit.clockDay = state.day;
    transit.parking = { ...transit.parking, revenueToday: 0 };
    transit.hk = { ...transit.hk, boarded: { bus: 0, minibus: 0, mtr: 0, taxi: 0, bridge: 0 } };
  }

  let earned = 0;
  const parked = state.cars?.filter((car) => car.state === "parked").length ?? state.metrics?.parkedCars ?? 0;
  if (transit.parking.hourlyPrice > 0 || transit.parking.evChargers > 0 || transit.parking.passes.length) {
    const revenue = parkingRevenue(transit.parking, parked, gameMinutes);
    earned += revenue;
    transit.parking = {
      ...transit.parking,
      revenueToday: transit.parking.revenueToday + revenue,
      passes: tickPasses(transit.parking.passes, gameMinutes / 60),
    };
  }

  const site = hkSiteFromRooms(state.rooms ?? [], transit.hk.bridges, transit.district.skybridges);
  const rates = hkRates(transit.hk, state.timeMinutes, site, state.city?.event);
  const streetRiders = (rates.bus + rates.minibus + rates.taxi + rates.bridge) * gameMinutes;
  if (streetRiders > 0 || rates.mtr > 0) {
    earned += rates.bus * gameMinutes * HK_FARES.bus
      + rates.minibus * gameMinutes * HK_FARES.minibus
      + rates.taxi * gameMinutes * HK_FARES.taxi
      + rates.bridge * gameMinutes * HK_FARES.bridge;
    transit.hk = {
      ...transit.hk,
      spawnCredit: Math.min(8, transit.hk.spawnCredit + streetRiders),
      boarded: {
        bus: transit.hk.boarded.bus + rates.bus * gameMinutes,
        minibus: transit.hk.boarded.minibus + rates.minibus * gameMinutes,
        mtr: transit.hk.boarded.mtr + rates.mtr * gameMinutes,
        taxi: transit.hk.boarded.taxi + rates.taxi * gameMinutes,
        bridge: transit.hk.boarded.bridge + rates.bridge * gameMinutes,
      },
    };
  }

  const districtEarned = districtIncome(transit.district, gameMinutes, state.rooms);
  earned += districtEarned;
  const softened = softenNegotiations(transit.district.plots, gameMinutes);
  if (softened.some((plot, index) => plot !== transit.district.plots[index])) {
    transit.district = { ...transit.district, plots: softened };
  }

  const minute = Math.floor(state.timeMinutes);
  if (transit.lifts.recording && transit.lifts.lastMinute !== minute % 1440) {
    transit.lifts = {
      ...transit.lifts,
      lastMinute: minute % 1440,
      pulses: [...transit.lifts.pulses, capturePulse(state)].slice(-96),
    };
  }

  transit.unbanked += earned;
  const whole = Math.trunc(transit.unbanked);
  transit.unbanked -= whole;

  const patch: Partial<GameStoreState> = { transit };
  if (whole !== 0) patch.funds = Math.round(state.funds + whole);

  let lifts = applySchedule(state.lifts ?? [], transit.lifts, state.timeMinutes);
  if (transit.lifts.destinationDispatch) {
    const zoned = zonesForDispatch(lifts);
    if (zoned.some((lift, index) => lift !== lifts[index])) lifts = zoned;
  }
  if (transit.lifts.breakdownRescue) {
    const broken = lifts.find((lift) => lift.brokenDown);
    const cost = state.sandboxMode ? 0 : MAINTENANCE_REPAIR_COST;
    if (broken && state.funds + (patch.funds != null ? patch.funds - state.funds : 0) >= cost) {
      lifts = lifts.map((lift) => lift.id === broken.id ? { ...lift, brokenDown: false, reliability: 100 } : lift);
      patch.funds = Math.round((patch.funds ?? state.funds) - cost);
      patch.notifications = [note("success", `Rescue crew restored ${broken.id}.`, `救援隊已修復 ${broken.id}。`), ...(state.notifications ?? [])].slice(0, 12);
    }
  }
  if (lifts.some((lift, index) => lift !== state.lifts?.[index])) patch.lifts = lifts;

  if (transit.lifts.powerSaveStandby || transit.parking.evChargers > 0) {
    const metrics = state.metrics;
    if (metrics) {
      const standbyCut = transit.lifts.powerSaveStandby && (minute >= 1320 || minute < 360)
        ? lifts.reduce((kw, lift) => kw + (lift.car.state === "idle" && !lift.car.passengerIds.length
          ? getLiftUpgradedStats(lift.type, lift.upgradeLevel ?? 1).powerDrawKw * .35 : 0), 0) : 0;
      const evLoad = Math.min(transit.parking.evChargers, parked) * 2;
      const powerDemandKw = Math.max(0, metrics.powerDemandKw - standbyCut + evLoad);
      if (Math.abs(powerDemandKw - metrics.powerDemandKw) > 0.05) {
        const powerUtilityCost = Math.round(powerDemandKw * POWER_UTILITY_COST_PER_KW);
        const difference = powerUtilityCost - (metrics.powerUtilityCost ?? Math.round(metrics.powerDemandKw * POWER_UTILITY_COST_PER_KW));
        patch.metrics = {
          ...metrics,
          powerDemandKw,
          powerUtilityCost,
          dailyExpenses: metrics.dailyExpenses + difference,
          netCashflow: metrics.netCashflow - difference,
          powerSatisfaction: Math.max(0, Math.min(100, (metrics.powerSupplyKw / Math.max(0.001, powerDemandKw)) * 100)),
        };
      }
    }
  }
  return patch;
}

function refuse(state: GameStoreState) {
  return !!state.visitSession;
}

function withTransit(state: GameStoreState, transit: TransitState, extra: Partial<GameStoreState> = {}): Partial<GameStoreState> {
  return { transit, ...extra };
}

export function addLiftSchedule(
  state: GameStoreState,
  window: { startMinute: number; endMinute: number; policy: LiftPolicy; shaftId?: string | null },
): Partial<GameStoreState> | null {
  if (refuse(state)) return null;
  const policies: LiftPolicy[] = ["balanced", "up_peak", "down_peak", "express_mall"];
  if (!policies.includes(window.policy)) return null;
  const startMinute = Math.round(window.startMinute);
  const endMinute = Math.round(window.endMinute);
  if (!Number.isFinite(startMinute) || !Number.isFinite(endMinute) || startMinute < 0 || endMinute < 0 ||
      endMinute > 1440 || startMinute >= 1440 || startMinute === endMinute) return null;
  if (state.transit.lifts.schedules.length >= 16) return null;
  const shaftId = window.shaftId ? window.shaftId : null;
  if (shaftId && !state.lifts.some((lift) => lift.id === shaftId)) return null;
  const schedules: LiftScheduleWindow[] = [{ id: nextId("sch"), startMinute, endMinute, policy: window.policy, shaftId }, ...state.transit.lifts.schedules];
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, schedules } });
}

export function removeLiftSchedule(state: GameStoreState, id: string): Partial<GameStoreState> | null {
  if (refuse(state) || !state.transit.lifts.schedules.some((window) => window.id === id)) return null;
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, schedules: state.transit.lifts.schedules.filter((window) => window.id !== id) } });
}

export function setDestinationDispatch(state: GameStoreState, enabled: boolean): Partial<GameStoreState> | null {
  if (refuse(state) || state.transit.lifts.destinationDispatch === enabled) return null;
  if (!enabled) {
    const saved = state.transit.lifts.savedZones;
    const lifts = state.lifts.map((lift) => ({ ...lift, zoneMode: saved[lift.id] ?? "all" as LiftZoneMode }));
    return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, destinationDispatch: false, savedZones: {} } }, { lifts });
  }
  const savedZones: Record<string, LiftZoneMode> = {};
  for (const lift of state.lifts) savedZones[lift.id] = lift.zoneMode ?? "all";
  return withTransit(
    state,
    { ...state.transit, lifts: { ...state.transit.lifts, destinationDispatch: true, savedZones } },
    { lifts: zonesForDispatch(state.lifts) },
  );
}

export function setPassengerPriority(state: GameStoreState, flag: "vip" | "residential" | "freight", enabled: boolean): Partial<GameStoreState> | null {
  if (refuse(state)) return null;
  const key = flag === "vip" ? "priorityVip" : flag === "residential" ? "priorityResidential" : "priorityFreight";
  if (state.transit.lifts[key] === enabled) return null;
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, [key]: enabled } });
}

export function setWalkBias(state: GameStoreState, bias: number): Partial<GameStoreState> | null {
  if (refuse(state) || !Number.isFinite(bias)) return null;
  const walkBias = Math.min(1, Math.max(0, bias));
  if (walkBias === state.transit.lifts.walkBias) return null;
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, walkBias } });
}

export function toggleShaftRole(state: GameStoreState, shaftId: string, role: "vip" | "residential" | "freight"): Partial<GameStoreState> | null {
  if (refuse(state) || !state.lifts.some((lift) => lift.id === shaftId)) return null;
  const key = role === "vip" ? "vipShaftIds" : role === "residential" ? "residentialShaftIds" : "freightShaftIds";
  const current = state.transit.lifts[key];
  const next = current.includes(shaftId) ? current.filter((id) => id !== shaftId) : [...current, shaftId].slice(0, 24);
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, [key]: next } });
}

export function setPowerSave(state: GameStoreState, enabled: boolean): Partial<GameStoreState> | null {
  if (refuse(state) || state.transit.lifts.powerSaveStandby === enabled) return null;
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, powerSaveStandby: enabled } });
}

export function setBreakdownRescue(state: GameStoreState, enabled: boolean): Partial<GameStoreState> | null {
  if (refuse(state) || state.transit.lifts.breakdownRescue === enabled) return null;
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, breakdownRescue: enabled } });
}

export function addEscalatorWindow(
  state: GameStoreState,
  window: { startMinute: number; endMinute: number; direction: EscalatorDirection },
): Partial<GameStoreState> | null {
  if (refuse(state)) return null;
  const directions: EscalatorDirection[] = ["up", "down", "both", "off"];
  const startMinute = Math.round(window.startMinute);
  const endMinute = Math.round(window.endMinute);
  if (!Number.isFinite(startMinute) || !Number.isFinite(endMinute) || !directions.includes(window.direction) ||
      startMinute < 0 || startMinute >= 1440 || endMinute < 0 || endMinute > 1440 || startMinute === endMinute || state.transit.lifts.escalators.length >= 12) return null;
  const escalators = [{ id: nextId("esc"), startMinute, endMinute, direction: window.direction }, ...state.transit.lifts.escalators];
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, escalators } });
}

export function removeEscalatorWindow(state: GameStoreState, id: string): Partial<GameStoreState> | null {
  if (refuse(state) || !state.transit.lifts.escalators.some((window) => window.id === id)) return null;
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, escalators: state.transit.lifts.escalators.filter((window) => window.id !== id) } });
}

export function setTrafficRecording(state: GameStoreState, enabled: boolean): Partial<GameStoreState> | null {
  if (refuse(state) || state.transit.lifts.recording === enabled) return null;
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, recording: enabled } });
}

export function captureTraffic(state: GameStoreState): Partial<GameStoreState> | null {
  if (refuse(state)) return null;
  const pulses = [...state.transit.lifts.pulses, capturePulse(state)].slice(-96);
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, pulses } });
}

export function saveLiftSetup(state: GameStoreState, name: string): Partial<GameStoreState> | null {
  if (refuse(state) || !name.trim() || state.transit.lifts.setups.length >= 6) return null;
  const setups = [...state.transit.lifts.setups, snapshotSetup(state, name.trim())];
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, setups } });
}

export function compareLiftSetups(state: GameStoreState, leftId: string, rightId: string): Partial<GameStoreState> | null {
  if (refuse(state) || leftId === rightId) return null;
  const left = state.transit.lifts.setups.find((setup) => setup.id === leftId);
  const right = state.transit.lifts.setups.find((setup) => setup.id === rightId);
  if (!left || !right || state.transit.lifts.pulses.length === 0) return null;
  const comparison = { leftId, rightId, left: replayLiftSetup(state.transit.lifts.pulses, left), right: replayLiftSetup(state.transit.lifts.pulses, right) };
  return withTransit(state, { ...state.transit, lifts: { ...state.transit.lifts, comparison } });
}

export function setHourlyParkingPrice(state: GameStoreState, hourlyPrice: number): Partial<GameStoreState> | null {
  if (refuse(state) || !Number.isFinite(hourlyPrice)) return null;
  const price = Math.min(80, Math.max(0, Math.round(hourlyPrice)));
  if (price === state.transit.parking.hourlyPrice) return null;
  return withTransit(state, { ...state.transit, parking: { ...state.transit.parking, hourlyPrice: price } });
}

export function buyParkingPass(state: GameStoreState, hours: number, reserved: boolean): Partial<GameStoreState> | null {
  if (refuse(state) || state.transit.parking.passes.length >= 8) return null;
  const span = Math.round(hours);
  if (!Number.isFinite(span) || span < 1 || span > 24) return null;
  const hourly = state.transit.parking.hourlyPrice > 0 ? state.transit.parking.hourlyPrice : 12;
  const cost = state.sandboxMode ? 0 : Math.round(hourly * span * (reserved ? 1.15 : 0.75));
  if (state.funds < cost) return null;
  const parking = {
    ...state.transit.parking,
    hourlyPrice: state.transit.parking.hourlyPrice > 0 ? state.transit.parking.hourlyPrice : hourly,
    passes: [...state.transit.parking.passes, { id: nextId("pass"), hoursRemaining: span, reserved }],
  };
  return withTransit(state, { ...state.transit, parking }, { funds: state.funds - cost });
}

export function setReservedBays(state: GameStoreState, count: number): Partial<GameStoreState> | null {
  if (refuse(state) || !Number.isFinite(count)) return null;
  const reservedBays = Math.min(80, Math.max(0, Math.round(count)));
  if (reservedBays === state.transit.parking.reservedBays) return null;
  return withTransit(state, { ...state.transit, parking: { ...state.transit.parking, reservedBays } });
}

export function setEvCharging(state: GameStoreState, chargers: number, tariff?: number): Partial<GameStoreState> | null {
  if (refuse(state) || !Number.isFinite(chargers) || (tariff != null && !Number.isFinite(tariff))) return null;
  const evChargers = Math.min(40, Math.max(0, Math.round(chargers)));
  const evTariff = tariff == null ? state.transit.parking.evTariff : Math.min(40, Math.max(0, tariff));
  if (evChargers === state.transit.parking.evChargers && evTariff === state.transit.parking.evTariff) return null;
  return withTransit(state, { ...state.transit, parking: { ...state.transit.parking, evChargers, evTariff } });
}

export function setHkMode(state: GameStoreState, mode: "bus" | "minibus" | "mtr" | "taxi", enabled: boolean): Partial<GameStoreState> | null {
  if (refuse(state) || state.transit.hk[mode] === enabled) return null;
  return withTransit(state, { ...state.transit, hk: { ...state.transit.hk, [mode]: enabled } });
}

export function setMtrHeadway(state: GameStoreState, minutes: number): Partial<GameStoreState> | null {
  if (refuse(state) || !Number.isFinite(minutes)) return null;
  const mtrHeadwayMin = Math.min(15, Math.max(2, Math.round(minutes)));
  if (mtrHeadwayMin === state.transit.hk.mtrHeadwayMin) return null;
  return withTransit(state, { ...state.transit, hk: { ...state.transit.hk, mtr: true, mtrHeadwayMin } });
}

export function addPedestrianBridge(state: GameStoreState, floor: number, nameEn: string, nameZh: string): Partial<GameStoreState> | null {
  if (refuse(state) || state.transit.hk.bridges.length >= 4 || !Number.isInteger(floor) ||
      state.transit.hk.bridges.some(b => b.floor === floor) ||
      !state.rooms.some(r => r.floor === floor && isBridgeLanding(r))) return null;
  const bridge: PedBridge = {
    id: nextId("bridge"),
    floor,
    open: true,
    nameEn: (nameEn || `Footbridge L${floor}`).slice(0, 32),
    nameZh: (nameZh || `${floor}樓行人天橋`).slice(0, 32),
  };
  return withTransit(state, { ...state.transit, hk: { ...state.transit.hk, bridges: [...state.transit.hk.bridges, bridge] } });
}

export function togglePedestrianBridge(state: GameStoreState, id: string): Partial<GameStoreState> | null {
  if (refuse(state) || !state.transit.hk.bridges.some((bridge) => bridge.id === id)) return null;
  const bridges = state.transit.hk.bridges.map((bridge) => bridge.id === id ? { ...bridge, open: !bridge.open } : bridge);
  return withTransit(state, { ...state.transit, hk: { ...state.transit.hk, bridges } });
}

export function offerOnPlot(state: GameStoreState, plotId: string, offer: number): Partial<GameStoreState> | null {
  if (refuse(state) || !Number.isFinite(offer) || offer <= 0) return null;
  const plot = state.transit.district.plots.find((item) => item.id === plotId);
  if (!plot || plot.status === "owned" || plot.status === "walked") return null;
  const amount = Math.round(offer);
  const plots = state.transit.district.plots.map((item) => {
    if (item.id !== plotId) return item;
    if (amount >= item.askPrice * 0.9) return { ...item, offer: amount, status: "owned" as const, relation: 100 };
    const relation = Math.max(0, item.relation - 12);
    const askPrice = Math.min(item.listPrice * 2, Math.round(item.askPrice * 1.04));
    return { ...item, offer: amount, relation, askPrice, status: relation < 15 ? "walked" as const : "negotiating" as const };
  });
  const bought = plots.find((item) => item.id === plotId)?.status === "owned";
  if (bought && !state.sandboxMode && state.funds < amount) return null;
  const district = { ...state.transit.district, plots };
  return withTransit(state, { ...state.transit, district }, bought ? { funds: state.funds - (state.sandboxMode ? 0 : amount) } : {});
}

export function reopenPlot(state: GameStoreState, plotId: string): Partial<GameStoreState> | null {
  if (refuse(state)) return null;
  const plot = state.transit.district.plots.find((item) => item.id === plotId);
  if (!plot || plot.status !== "walked") return null;
  const cost = state.sandboxMode ? 0 : 2000;
  if (state.funds < cost) return null;
  const plots = state.transit.district.plots.map((item) => item.id === plotId ? { ...item, status: "listed" as const, relation: 30, askPrice: item.listPrice } : item);
  return withTransit(state, { ...state.transit, district: { ...state.transit.district, plots } }, { funds: state.funds - cost });
}

export function buildSkybridge(state: GameStoreState, plotId: string, floor: number): Partial<GameStoreState> | null {
  if (refuse(state) || !Number.isInteger(floor) || floor < 2 ||
      !state.rooms.some(r => r.floor === floor && isBridgeLanding(r))) return null;
  const plot = state.transit.district.plots.find((item) => item.id === plotId);
  if (!plot || plot.status !== "owned") return null;
  if (state.transit.district.skybridges.some((bridge) => bridge.plotId === plotId)) return null;
  const cost = state.sandboxMode ? 0 : 12000;
  if (state.funds < cost) return null;
  const skybridges = [...state.transit.district.skybridges, { id: nextId("sky"), plotId, floor, built: true, shared: ["lobby" as const] }];
  return withTransit(state, { ...state.transit, district: { ...state.transit.district, skybridges } }, { funds: state.funds - cost });
}

export function toggleSharedFacility(state: GameStoreState, bridgeId: string, facility: SharedFacility): Partial<GameStoreState> | null {
  if (refuse(state)) return null;
  const bridge = state.transit.district.skybridges.find((item) => item.id === bridgeId && item.built);
  if (!bridge) return null;
  const shared = bridge.shared.includes(facility)
    ? bridge.shared.filter((item) => item !== facility)
    : [...bridge.shared, facility].slice(0, 4);
  if (shared.length === 0) return null;
  const skybridges = state.transit.district.skybridges.map((item) => item.id === bridgeId ? { ...item, shared } : item);
  return withTransit(state, { ...state.transit, district: { ...state.transit.district, skybridges } });
}

export function openPodiumMall(state: GameStoreState): Partial<GameStoreState> | null {
  if (refuse(state) || state.transit.district.podiumOpen) return null;
  const cost = state.sandboxMode ? 0 : 18000;
  if (state.funds < cost) return null;
  return withTransit(state, { ...state.transit, district: { ...state.transit.district, podiumOpen: true } }, { funds: state.funds - cost });
}

export function focusManagedTower(state: GameStoreState, towerId: string): Partial<GameStoreState> | null {
  if (refuse(state) || state.transit.district.activeTowerId === towerId) return null;
  const owned = towerId === "home" || state.transit.district.plots.some((plot) => plot.id === towerId && plot.status === "owned");
  if (!owned) return null;
  return withTransit(state, { ...state.transit, district: { ...state.transit.district, activeTowerId: towerId } });
}

export function passHolders(transit: TransitState) {
  return { any: activePassCount(transit.parking.passes), reserved: reservedPassCount(transit.parking.passes) };
}

/** Whole riders waiting at the kerb or a footbridge. The fraction stays banked. */
export function takeStreetRiders(transit: TransitState): { transit: TransitState; count: number } {
  const count = Math.floor(transit.hk.spawnCredit);
  if (count <= 0) return { transit, count: 0 };
  return {
    count,
    transit: { ...transit, hk: { ...transit.hk, spawnCredit: transit.hk.spawnCredit - count } },
  };
}
