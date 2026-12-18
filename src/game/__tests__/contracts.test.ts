import { describe, expect, it } from "vitest";
import { createInitialContracts } from "../constants";
import { contractProgress } from "../contracts";
import { TOWER_AWARDS } from "../rctMechanics";
import { parseAndMigrateTowerJson } from "../storage";
import { useGameStore } from "@/store/useGameStore";

const metrics = {
  population: 20, disconnectedRooms: 0, efficiencyScore: 82, avgSynergyBonus: 10,
  servedToday: 35, avgLiftWaitSec: 12,
};

describe("management contracts", () => {
  it("accumulates fractional minutes and resets broken streaks", () => {
    const [connected, efficient, trips, synergy] = createInitialContracts();
    for (const goal of [connected, efficient, synergy]) {
      goal.progress = goal.target - 0.25;
      expect(contractProgress(goal, metrics, 8, 0.25)).toBe(goal.target);
    }
    expect(contractProgress(connected, { ...metrics, disconnectedRooms: 1 }, 8, 1)).toBe(0);
    expect(contractProgress(efficient, { ...metrics, population: 14 }, 8, 1)).toBe(0);
    expect(contractProgress(efficient, { ...metrics, servedToday: 14 }, 8, 1)).toBe(0);
    expect(contractProgress(synergy, metrics, 7, 1)).toBe(0);
    expect(contractProgress(trips, metrics, 8, 1)).toBe(35);
    expect(contractProgress(trips, { ...metrics, avgLiftWaitSec: 13 }, 8, 1)).toBe(0);
  });

  it.each(["startFreshTower", "loadDemoTower"] as const)("prevents instant bonuses in %s", preset => {
    useGameStore.getState()[preset]();
    useGameStore.setState({ speed: 1 });
    for (let i = 0; i < 60; i++) useGameStore.getState().tick(0.25);
    const [connected, efficient] = useGameStore.getState().contracts;
    expect(connected.completed || efficient.completed).toBe(false);
  });

  it("keeps a paid contract earned and funded after undoing construction", () => {
    const game = useGameStore.getState;
    game().loadDemoTower();
    game().setTool("corridor");
    const { funds } = game();
    expect(game().placeAt(8, 0, 0)).toBe(true);
    // Isolate contract income from the demo tower's first-tick awards.
    useGameStore.setState({
      speed: 1, earnedAwards: TOWER_AWARDS.map(award => award.id),
      metrics: { ...game().metrics, servedToday: 35 },
    });
    game().tick(0.05);
    const goal = game().contracts.find(c => c.id === "throughput_master")!;
    expect(goal.completed).toBe(true);
    expect(game().undo()).toBe(true);
    expect(game().funds).toBe(funds + goal.reward);
    expect(game().contracts.find(c => c.id === goal.id)?.completed).toBe(true);
  });

  it("migrates old count goals without replaying earned contracts or losing current timers", () => {
    const snapshot = JSON.parse(useGameStore.getState().exportTowerJson());
    const contracts = createInitialContracts();
    Object.assign(contracts[0], { target: 20, progress: 20, completed: true });
    Object.assign(contracts[1], { target: 82, progress: 81 });
    contracts[3].progress = 17.5;
    const result = parseAndMigrateTowerJson(JSON.stringify({ ...snapshot, contracts }))!.contracts!;
    expect(result[0].completed).toBe(true);
    expect(result[1]).toMatchObject({ target: 90, progress: 0 });
    expect(result[3].progress).toBe(17.5);
  });
});
