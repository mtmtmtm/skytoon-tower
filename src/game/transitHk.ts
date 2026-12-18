import { MAX_FLOOR_CAP } from "./constants";
import { isBridgeLanding, type SkybridgeLink } from "./transitDistrict";
import type { RoomInstance } from "./types";

export interface PedBridge {
  id: string;
  nameEn: string;
  nameZh: string;
  floor: number;
  open: boolean;
}

export interface HkBoarded {
  bus: number;
  minibus: number;
  mtr: number;
  taxi: number;
  bridge: number;
}

export interface HkDesk {
  bus: boolean;
  minibus: boolean;
  mtr: boolean;
  mtrHeadwayMin: number;
  taxi: boolean;
  bridges: PedBridge[];
  boarded: HkBoarded;
  spawnCredit: number;
}

export interface HkSite {
  hasLobby: boolean;
  offices: number;
  malls: number;
  residences: number;
  hasMetro: boolean;
  bridgeFloors: number[];
}

export function emptyHkDesk(): HkDesk {
  return {
    bus: false,
    minibus: false,
    mtr: true,
    mtrHeadwayMin: 4,
    taxi: false,
    bridges: [],
    boarded: { bus: 0, minibus: 0, mtr: 0, taxi: 0, bridge: 0 },
    spawnCredit: 0,
  };
}

function finite(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function parseHkDesk(raw: unknown): HkDesk {
  const desk = emptyHkDesk();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return desk;
  const input = raw as Partial<HkDesk>;
  desk.bus = input.bus === true;
  desk.minibus = input.minibus === true;
  desk.mtr = input.mtr !== false;
  desk.mtrHeadwayMin = finite(input.mtrHeadwayMin, 2, 15, 4);
  desk.taxi = input.taxi === true;
  desk.spawnCredit = finite(input.spawnCredit, 0, 8, 0);
  if (input.boarded && typeof input.boarded === "object") {
    for (const key of ["bus", "minibus", "mtr", "taxi", "bridge"] as const) {
      desk.boarded[key] = finite(input.boarded[key], 0, 1_000_000, 0);
    }
  }
  if (Array.isArray(input.bridges)) {
    desk.bridges = input.bridges.slice(0, 4).flatMap((bridge) => {
      if (!bridge || typeof bridge !== "object") return [];
      if (typeof bridge.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(bridge.id)) return [];
      const nameEn = typeof bridge.nameEn === "string" ? bridge.nameEn.slice(0, 32) : "Footbridge";
      const nameZh = typeof bridge.nameZh === "string" ? bridge.nameZh.slice(0, 32) : "行人天橋";
      return [{
        id: bridge.id,
        nameEn,
        nameZh,
        floor: Math.round(finite(bridge.floor, 1, MAX_FLOOR_CAP, 2)),
        open: bridge.open === true,
      }];
    });
  }
  return desk;
}

export function demandShape(minute: number) {
  const hour = ((minute % 1440) + 1440) % 1440 / 60;
  const commute = hour >= 7.5 && hour < 10 ? 1 : hour >= 17 && hour < 19.5 ? 0.85 : hour >= 12 && hour < 14 ? 0.35 : 0.15;
  const retail = hour >= 11.5 && hour < 20.5 ? 0.8 : hour >= 10 && hour < 22 ? 0.35 : 0.08;
  const night = hour >= 22 || hour < 6 ? 0.7 : 0.05;
  return { commute, retail, night };
}

export function hkSiteFromRooms(rooms: RoomInstance[], bridges: PedBridge[], links: SkybridgeLink[] = []): HkSite {
  const live = rooms.filter((room) => room.connected !== false);
  const bridgeFloors = [
    ...bridges.filter(b => b.open).map(b => b.floor),
    ...links.filter(b => b.built).map(b => b.floor),
  ].filter(floor => live.some(r => r.floor === floor && isBridgeLanding(r)));
  return {
    hasLobby: live.some((room) => room.floor === 0 && (room.type === "lobby" || room.type === "door")),
    offices: live.filter((room) => room.type === "commercial").length,
    malls: live.filter((room) => room.type === "mall" || room.type === "foodcourt").length,
    residences: live.filter((room) => room.type === "residential").length,
    hasMetro: live.some((room) => room.type === "metro"),
    bridgeFloors,
  };
}

/** People per game-minute. Street modes stay quiet until the player opens them. */
export function hkRates(desk: HkDesk, minute: number, site: HkSite, event?: string | null) {
  const shape = demandShape(minute);
  const draw = 0.04 + Math.min(6, site.offices) * 0.03 + Math.min(6, site.malls) * 0.025 + Math.min(4, site.residences) * 0.01;
  const street = site.hasLobby ? draw * (0.4 + shape.commute + shape.retail * 0.5) : 0;
  let bus = desk.bus ? street : 0;
  let minibus = desk.minibus ? street * 0.72 : 0;
  let taxi = desk.taxi && site.hasLobby ? draw * (0.25 + shape.night * 1.4 + shape.commute * 0.3) : 0;
  let bridge = site.bridgeFloors.length * draw * (0.5 + shape.retail);
  let mtr = desk.mtr && site.hasMetro ? draw * (0.6 + shape.commute * 1.4) : 0;
  if (event === "strike") {
    bus *= 0.35;
    minibus *= 0.35;
    mtr *= 0.35;
    taxi *= 1.6;
  } else if (event === "typhoon") {
    bus *= 0.25;
    minibus *= 0.25;
    taxi *= 0.4;
    bridge *= 0.2;
  } else if (event === "rain") {
    bus *= 1.15;
    minibus *= 1.1;
    taxi *= 1.25;
  }
  return { bus, minibus, taxi, bridge, mtr };
}

export const HK_FARES = { bus: 6, minibus: 9, taxi: 32, bridge: 5 } as const;

/** 4 minutes is the station's normal clock, so an untouched desk does not change the sim. */
export function mtrHeadwayMultiplier(desk: HkDesk | undefined) {
  if (!desk) return 1;
  if (!desk.mtr) return 0;
  return 4 / desk.mtrHeadwayMin;
}
