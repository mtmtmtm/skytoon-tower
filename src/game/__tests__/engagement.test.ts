import { beforeEach, describe, expect, it, vi } from "vitest";
import { useGameStore } from "../../store/useGameStore";
import { ROOM_DEFS } from "../constants";
import { computeRoomPrestige, EXPEDITION_SITES, MARKETING_CAMPAIGNS, pickTowerPaBroadcast, RELIC_CATALOG, TECH_TREE } from "../engagement";
import { makeLiftShaft } from "../presets";
import { getRoomCenterCol, getRoomCenterRow, makePerson, stepSimulation } from "../simulation";

const state = useGameStore.getState;

function placeMuseum() {
  state().setTool("museum");
  expect(state().placeAt(2, 0, 1)).toBe(true);
  const museum = state().rooms.find((room) => room.type === "museum")!;
  expect(museum.capacity).toBe(14);
  return museum;
}

function tickFor(seconds: number) {
  while (seconds > 0) {
    const chunk = Math.min(seconds, 8);
    state().tick(chunk);
    seconds -= chunk;
  }
}

beforeEach(() => {
  state().startFreshTower();
  expect(state().researchPoints).toBe(25);
  useGameStore.setState({ funds: 200_000, researchPoints: 120 });
});

describe("tower engagement", () => {
  it("charges for research once and changes lift speed and boarding capacity", () => {
    const shaft = makeLiftShaft("standard", 0, 0, 0, 5);
    shaft.car = { ...shaft.car, state: "moving", targetFloor: 5, direction: 1 };
    useGameStore.setState({ lifts: [shaft] });
    const normal = stepSimulation(state(), 0.1);
    const before = state();
    const tech = TECH_TREE.find(({ id }) => id === "maglev_drives")!;
    expect(state().unlockTech(tech.id)).toBe(true);
    expect(state().unlockTech(tech.id)).toBe(false);
    expect(state().funds).toBe(before.funds - tech.costFunds);
    expect(state().researchPoints).toBe(before.researchPoints - tech.costRp);
    const faster = stepSimulation(state(), 0.1);
    expect(faster.lifts[0].car.currentFloor).toBeCloseTo(normal.lifts[0].car.currentFloor * 1.25);
    expect(state().unlockTech("smart_dispatch")).toBe(true);
    expect(stepSimulation(state(), 0.1).lifts[0].car.capacity).toBe(12);
  });

  it("upgrades through level 3, increases prestige and capacity, and refunds an undone upgrade", () => {
    const museum = placeMuseum();
    const getRoom = () => state().rooms.find(({ id }) => id === museum.id)!;
    const prestige = () => computeRoomPrestige(getRoom(), state().rooms).stars;
    const originalStars = prestige();
    expect(state().upgradeRoom(museum.id)).toBe(true);
    expect(getRoom().upgradeLevel).toBe(2);
    expect(getRoom().capacity).toBe(18);
    expect(prestige()).toBeGreaterThan(originalStars);
    const levelTwoStars = prestige();
    const levelTwoState = state();
    expect(state().upgradeRoom(museum.id)).toBe(true);
    expect(getRoom().upgradeLevel).toBe(3);
    expect(prestige()).toBeGreaterThan(levelTwoStars);
    expect(state().upgradeRoom(museum.id)).toBe(false);
    expect(state().undo()).toBe(true);
    expect(getRoom().upgradeLevel).toBe(2);
    expect(state().funds).toBe(levelTwoState.funds);
    expect(state().researchPoints).toBe(levelTwoState.researchPoints);
  });

  it("recovers and exhibits a relic that increases visitor donations and research", () => {
    const museum = placeMuseum();
    const site = EXPEDITION_SITES[0];
    expect(state().launchExpedition(site.id)).toBe(true);
    expect(state().claimExpedition()).toBeNull();
    tickFor(site.durationSec);
    expect(state().activeExpedition?.ready).toBe(true);
    expect(state().notifications.some((notice) => notice.messageEn.includes("has returned"))).toBe(true);
    const relicId = state().claimExpedition()!;
    expect(site.pool).toContain(relicId);
    expect(state().claimExpedition()).toBeNull();
    expect(state().assignExhibit(museum.id, relicId)).toBe(true);
    const current = state();
    const room = current.rooms.find(({ id }) => id === museum.id)!;
    const exhibit = RELIC_CATALOG[relicId];
    expect(computeRoomPrestige(room, current.rooms).buzz).toBe(exhibit.buzz);
    const lobby = current.rooms.find((candidate) => candidate.type === "lobby" && candidate.floor === 0)!;
    const visitor = makePerson("shopper", {
      floor: lobby.floor,
      col: getRoomCenterCol(lobby),
      row: getRoomCenterRow(lobby),
    }, lobby, current.rooms, current.lifts)!;
    expect(visitor).toBeTruthy();
    const result = stepSimulation({
      ...current,
      rooms: [{ ...room, connected: true }],
      lifts: [],
      cars: [],
      people: [{
        ...visitor,
        floor: room.floor,
        col: getRoomCenterCol(room),
        row: getRoomCenterRow(room),
        state: "walking",
        route: [],
        destinationRoomId: room.id,
      }],
      timeMinutes: 700,
    }, 0.25);
    expect(result.rooms[0].dailyRevenue - room.dailyRevenue).toBe(ROOM_DEFS.museum.baseRentOrFee + exhibit.buzz * 5);
    expect(result.researchPoints!).toBeGreaterThan(current.researchPoints);
  });

  it("charges for a campaign, prevents duplicate launches, and expires it", () => {
    const campaign = MARKETING_CAMPAIGNS.find(({ id }) => id === "museum_gala")!;
    const funds = state().funds;
    expect(state().launchCampaign(campaign.id)).toBe(true);
    expect(state().funds).toBe(funds - campaign.costFunds);
    expect(state().launchCampaign(campaign.id)).toBe(false);
    expect(state().activeCampaign?.remainingSec).toBe(campaign.durationSec);
    tickFor(campaign.durationSec);
    expect(state().activeCampaign).toBeNull();
  });

  it("generates bilingual PA announcements and gives fires priority", () => {
    const { rooms, lifts, metrics, activeCampaign, relicInventory } = state();
    const ctx = { rooms, lifts, metrics, activeCampaign, relicInventory };
    const broadcast = pickTowerPaBroadcast(ctx, 12);
    expect(broadcast).toMatchObject({ id: 12, category: "whimsy" });
    expect(broadcast.textEn).toMatch(/[A-Za-z]/);
    expect(broadcast.textZh).toMatch(/\p{Script=Han}/u);
    expect(broadcast.textEn + broadcast.textZh).not.toMatch(/[?�]/);
    expect(pickTowerPaBroadcast({ ...ctx, rooms: [{ ...rooms[0], onFire: true }] }, 13).category).toBe("emergency");
    tickFor(26);
    expect(state().paBroadcast).toBeTruthy();
    state().dismissPaBroadcast();
    expect(state().paBroadcast).toBeNull();
    state().setSpeed(0);
    tickFor(30);
    expect(state().paBroadcast).toBeNull();
  });

  it("round-trips research, tech, relics, and an upgraded exhibit through the save format", () => {
    const room = placeMuseum();
    const site = EXPEDITION_SITES[0];
    const random = vi.spyOn(Math, "random").mockReturnValueOnce(0);
    try {
      expect(state().launchExpedition(site.id)).toBe(true);
    } finally {
      random.mockRestore();
    }
    tickFor(site.durationSec);
    const relic = state().claimExpedition();
    expect(relic).toBe("ammonite_shell");
    expect(state().assignExhibit(room.id, relic)).toBe(true);
    expect(state().upgradeRoom(room.id)).toBe(true);
    expect(state().unlockTech("smart_dispatch")).toBe(true);
    const before = state();
    const json = before.exportTowerJson();
    state().startFreshTower();
    expect(state().importTowerJson(json)).toBe(true);
    expect(state().researchPoints).toBe(before.researchPoints);
    expect(state().unlockedTechs).toEqual(["smart_dispatch"]);
    expect(state().relicInventory).toEqual(before.relicInventory);
    expect(state().rooms.find(({ id }) => id === room.id)).toMatchObject({ capacity: 18, upgradeLevel: 2, exhibitId: relic });
  });
});
