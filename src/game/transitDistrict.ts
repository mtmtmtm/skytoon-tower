import { MAX_FLOOR_CAP } from "./constants";
import type { RoomInstance } from "./types";

export function isBridgeLanding(room: RoomInstance) {
  return room.floor >= 1 && room.floor <= MAX_FLOOR_CAP && room.connected && !room.onFire &&
    !room.brokenDown && !room.vacant && (room.type === "corridor" || room.type === "lobby" ||
      room.type === "mall" || room.type === "commercial");
}

export type PlotStatus = "listed" | "negotiating" | "owned" | "walked";
export type SharedFacility = "lobby" | "gym" | "food" | "parking";

export interface NeighbourPlot {
  id: string;
  nameEn: string;
  nameZh: string;
  listPrice: number;
  askPrice: number;
  offer: number;
  relation: number;
  status: PlotStatus;
}

export interface SkybridgeLink {
  id: string;
  plotId: string;
  floor: number;
  built: boolean;
  shared: SharedFacility[];
}

export interface DistrictDesk {
  plots: NeighbourPlot[];
  skybridges: SkybridgeLink[];
  podiumOpen: boolean;
  activeTowerId: string;
}

const FACILITIES: readonly SharedFacility[] = ["lobby", "gym", "food", "parking"];
const STATUSES: readonly PlotStatus[] = ["listed", "negotiating", "owned", "walked"];

const PLOT_SEEDS = [
  ["admiralty", "Admiralty gap site", "金鐘空置地皮", 24000],
  ["wanchai", "Wan Chai corner", "灣仔街角", 42000],
  ["tst", "TST harbour lot", "尖沙咀海旁", 68000],
] as const;

export function emptyDistrict(): DistrictDesk {
  const plots: NeighbourPlot[] = PLOT_SEEDS.map(([id, nameEn, nameZh, price]) => ({
    id,
    nameEn,
    nameZh,
    listPrice: price,
    askPrice: price,
    offer: 0,
    relation: 40,
    status: "listed" as const,
  }));
  return { plots, skybridges: [], podiumOpen: false, activeTowerId: "home" };
}

function finite(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function parseDistrict(raw: unknown): DistrictDesk {
  const desk = emptyDistrict();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return desk;
  const input = raw as Partial<DistrictDesk>;
  if (Array.isArray(input.plots)) {
    desk.plots = desk.plots.map((plot) => {
      const found = input.plots?.find((item) => item && typeof item === "object" && item.id === plot.id);
      if (!found) return plot;
      const status = STATUSES.includes(found.status) ? found.status : plot.status;
      const listPrice = plot.listPrice;
      const askPrice = finite(found.askPrice, Math.round(listPrice * 0.72), listPrice * 2, listPrice);
      return {
        ...plot,
        askPrice,
        offer: finite(found.offer, 0, askPrice, 0),
        relation: finite(found.relation, 0, 100, 40),
        status,
      };
    });
  }
  const owned = new Set(desk.plots.filter((plot) => plot.status === "owned").map((plot) => plot.id));
  if (Array.isArray(input.skybridges)) {
    desk.skybridges = input.skybridges.slice(0, 3).flatMap((bridge) => {
      if (!bridge || typeof bridge !== "object") return [];
      if (typeof bridge.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(bridge.id)) return [];
      if (!desk.plots.some((plot) => plot.id === bridge.plotId)) return [];
      const shared = Array.isArray(bridge.shared)
        ? bridge.shared.filter((item): item is SharedFacility => FACILITIES.includes(item as SharedFacility)).slice(0, 4)
        : ["lobby" as const];
      return [{
        id: bridge.id,
        plotId: bridge.plotId,
        floor: Math.round(finite(bridge.floor, 2, MAX_FLOOR_CAP, 3)),
        built: bridge.built === true && owned.has(bridge.plotId),
        shared: Array.from(new Set<SharedFacility>(["lobby", ...shared])),
      }];
    });
  }
  desk.podiumOpen = input.podiumOpen === true;
  desk.activeTowerId = input.activeTowerId === "home" || owned.has(input.activeTowerId ?? "")
    ? (input.activeTowerId as string)
    : "home";
  return desk;
}

/** Original tower plus each owned neighbour that has a built skybridge. */
export function connectedTowerCount(transit: { district: DistrictDesk }, rooms?: RoomInstance[]) {
  const linked = new Set<string>();
  for (const bridge of transit.district.skybridges) {
    if (!bridge.built || (rooms && !rooms.some(r => r.floor === bridge.floor && isBridgeLanding(r)))) continue;
    const plot = transit.district.plots.find((item) => item.id === bridge.plotId);
    if (plot?.status === "owned") linked.add(plot.id);
  }
  return 1 + linked.size;
}

export function districtIncome(desk: DistrictDesk, gameMinutes: number, rooms?: RoomInstance[]) {
  let earned = 0;
  for (const bridge of desk.skybridges) {
    if (!bridge.built || (rooms && !rooms.some(r => r.floor === bridge.floor && isBridgeLanding(r)))) continue;
    const focus = desk.activeTowerId === bridge.plotId ? 1.5 : 1;
    earned += bridge.shared.length * 0.8 * gameMinutes * focus;
  }
  if (desk.podiumOpen) earned += 1.5 * connectedTowerCount({ district: desk }, rooms) * gameMinutes;
  return earned;
}

export function softenNegotiations(plots: NeighbourPlot[], gameMinutes: number) {
  return plots.map((plot) => {
    if (plot.status !== "negotiating") return plot;
    const relation = Math.min(100, plot.relation + gameMinutes * 0.15);
    const askPrice = Math.max(Math.round(plot.listPrice * 0.72), Math.round(plot.askPrice * (1 - gameMinutes * 0.0008)));
    return askPrice === plot.askPrice && relation === plot.relation ? plot : { ...plot, relation, askPrice };
  });
}
