import { createCity, parseCity, stepCity } from "./city";
import { createLife, parseLife, stepLife } from "./life";
import { createTransit, parseTransit, stepTransit } from "./transit";
import { createChallenges, parseChallenges, stepChallenges } from "./challenges";
import type { GameStoreState, ManagementState, SerializedTowerState } from "./types";
import type { SimulationStepResult } from "./simulation";

export function createManagement(calendarSeed = 0): ManagementState {
  return { city: createCity(calendarSeed), life: createLife(), transit: createTransit(), challenges: createChallenges() };
}

export function readManagement(save: SerializedTowerState): ManagementState {
  return {
    city: save.city ? parseCity(save.city) : { ...createCity(), lastRentDay: save.day },
    life: save.life ? parseLife(save.life) : createLife(),
    transit: save.transit ? parseTransit(save.transit) : createTransit(),
    challenges: save.challenges ? parseChallenges(save.challenges) : createChallenges(),
  };
}

export function managementSnapshot(s: Partial<ManagementState>): Partial<ManagementState> {
  return { city: s.city, life: s.life, transit: s.transit, challenges: s.challenges };
}

// Each system sees the preceding system's results. Publish only one Zustand
// update per tick, with challenges scoring the final state of the tower.
export function advanceManagement(
  previous: GameStoreState, next: SimulationStepResult, elapsed: number,
): Partial<GameStoreState> {
  if (previous.visitSession) return next;
  const frame = { ...previous, ...next };
  const changes: Partial<GameStoreState> = next;
  const newDay = previous.day !== next.day;
  let income = newDay ? 0 : previous.city.incomeToday;
  let expenses = newDay ? 0 : previous.city.expensesToday;
  for (const step of [stepCity, stepTransit, stepLife]) {
    const delta = step(frame, elapsed);
    const posted = (delta.funds ?? frame.funds) - frame.funds;
    if (posted > 0) income += posted;
    if (posted < 0) expenses -= posted;
    Object.assign(frame, delta);
    Object.assign(changes, delta);
  }
  // Base metrics are recomputed from rooms on each tick. Include posted
  // operating adjustments exactly once. Loans and manual purchases are excluded.
  if (income !== frame.city.incomeToday || expenses !== frame.city.expensesToday) {
    changes.city = frame.city = { ...frame.city, incomeToday: income, expensesToday: expenses };
  }
  if (income || expenses) {
    const m = frame.metrics;
    changes.metrics = frame.metrics = { ...m, dailyIncome: m.dailyIncome + income,
      dailyExpenses: m.dailyExpenses + expenses, netCashflow: m.netCashflow + income - expenses };
  }
  Object.assign(changes, stepChallenges(frame, elapsed));
  return changes;
}
