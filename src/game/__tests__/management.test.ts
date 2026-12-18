import { beforeEach, describe, expect, it } from "vitest";
import { useGameStore } from "../../store/useGameStore";
import { cityPurchase } from "../city";
import { abandonChallengeAndRestorePriorGame, startScenarioRun } from "../../components/ui/ChallengeActions";
import { getMaxUnlockedFloor } from "../constants";
import { stepSimulation } from "../simulation";
import { managementSnapshot } from "../management";
import { parseAndMigrateTowerJson } from "../storage";

const game = useGameStore.getState;

describe("tower management across sessions", () => {
  beforeEach(() => game().startFreshTower());

  it("saves active management systems and clears them for a fresh tower", () => {
    game().loadDemoTower();
    game().tick(0.25);
    expect(game().applyManagementChange(cityPurchase(game(), "gates")!)).toBe(true);
    const before = game();
    expect(before.life.lastDay).toBe(before.day);
    const raw = game().exportTowerJson();
    game().startFreshTower();
    expect(game().city.gates).toBe(false);
    expect(game().life.lastDay).toBe(0);
    expect(game().importTowerJson(raw)).toBe(true);
    expect(game().funds).toBe(before.funds);
    expect(game().city.gates).toBe(true);
    expect(game().life.residents.map(r => r.id)).toEqual(before.life.residents.map(r => r.id));
    expect(game().life.lastDay).toBe(before.day);
    expect(game().transit).toBeDefined();
    expect(game().challenges).toBeDefined();
  });

  it("upgrades a pre-management save without a retroactive rent payment", () => {
    const legacy = JSON.parse(game().exportTowerJson());
    for (const key of Object.keys(managementSnapshot(game()))) delete legacy[key];
    legacy.day = 29;
    expect(game().importTowerJson(JSON.stringify(legacy))).toBe(true);
    expect(game().city.lastRentDay).toBe(29);
    expect(game().city.news).toEqual([]);
    game().setSpeed(1);
    game().tick(0.1);
    expect(game().life.lastDay).toBe(29);
  });

  it("isolates a gallery visit and restores the player's own purchases", () => {
    const tower = parseAndMigrateTowerJson(game().exportTowerJson())!;
    game().applyManagementChange(cityPurchase(game(), "decor")!);
    const balance = game().funds;
    expect(game().enterVisitTower({ towerId: "guest", title: "Mall", authorName: "Visitor", data: tower })).toBe(true);
    expect(game().city.decor).toBe(false);
    expect(game().applyManagementChange({ funds: 42 })).toBe(false);
    const snapshot = managementSnapshot(game());
    game().tick(1);
    expect(managementSnapshot(game())).toEqual(snapshot);
    expect(game().exitVisitTower()).toBe(true);
    expect(game().city.decor).toBe(true);
    expect(game().funds).toBe(balance);
  });

  it("isolates challenge settings, enforces build limits while paused and restores the original management data", () => {
    game().applyManagementChange(cityPurchase(game(), "gates")!);
    game().tick(.25);
    const before = game();
    expect(startScenarioRun("parking_nightmare")).toBe(true);
    expect(game().city.gates).toBe(false);
    game().setSpeed(0);
    const balance = game().funds;
    expect(game().expandPlot("e")).toBe(false);
    expect(game().funds).toBe(balance);
    game().toggleSandbox();
    expect(game().sandboxMode).toBe(false);
    expect(startScenarioRun("monday_morning")).toBe(true);
    expect(game().canPlaceAt("lift_standard", 0, 2, 1).ok).toBe(false);
    expect(abandonChallengeAndRestorePriorGame()).toBe(true);
    expect(game().city).toEqual(before.city);
    expect(game().funds).toBe(before.funds);
    expect(game().life.residents).toEqual(before.life.residents);
    expect(game().challenges.timelapse).toEqual(before.challenges.timelapse);
  });

  it("accounts for a storm once in cash and carries the expense in today's dashboard", () => {
    const s = game();
    useGameStore.setState({ city: { ...s.city, event: "typhoon", until: s.day * 1440 + s.timeMinutes + 1 } });
    game().tick(.25);
    expect(game().city.expensesToday).toBe(1000);
    const afterStorm = game().funds;
    game().tick(.1);
    const base = stepSimulation(game(), .001);
    expect(game().funds).toBeGreaterThanOrEqual(afterStorm);
    expect(game().metrics.dailyExpenses).toBe(base.metrics.dailyExpenses + 1000);
    expect(game().metrics.netCashflow).toBe(game().metrics.dailyIncome - game().metrics.dailyExpenses);
  });

  it("keeps the whole management simulation paused", () => {
    game().setSpeed(0);
    const before = game();
    game().tick(5);
    expect(game()).toBe(before);
  });

  it("allows floor 50 for five-star towers and sandbox builds", () => {
    expect(getMaxUnlockedFloor(5, false)).toBe(50);
    expect(getMaxUnlockedFloor(1, true)).toBe(50);
    expect(getMaxUnlockedFloor(4, false)).toBeLessThan(50);
  });
});
