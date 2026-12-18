import {
  createLeaderboardPrefsPatch,
  createManualTimelapsePatch,
  createRestorePriorGamePatch,
  createRetryChallengePatch,
  createStartScenarioPatch,
  createStartWeeklyPatch,
  type ScenarioId,
} from "@/game/challenges";
import { useGameStore } from "@/store/useGameStore";

export function startScenarioRun(scenarioId: ScenarioId): boolean {
  const state = useGameStore.getState();
  const patch = createStartScenarioPatch(state, scenarioId);
  if (!patch) return false;
  return state.applyManagementChange(patch);
}

export function startWeeklyChallengeRun(now?: Date): boolean {
  const state = useGameStore.getState();
  const patch = createStartWeeklyPatch(state, now);
  if (!patch) return false;
  return state.applyManagementChange(patch);
}

export function retryActiveChallenge(now?: Date): boolean {
  const state = useGameStore.getState();
  const patch = createRetryChallengePatch(state, now);
  if (!patch) return false;
  return state.applyManagementChange(patch);
}

export function abandonChallengeAndRestorePriorGame(): boolean {
  const state = useGameStore.getState();
  const patch = createRestorePriorGamePatch(state);
  if (!patch) return false;
  return state.applyManagementChange(patch);
}

export function captureManualTimelapseFrame(): boolean {
  const state = useGameStore.getState();
  const patch = createManualTimelapsePatch(state);
  if (!patch) return false;
  useGameStore.setState(patch);
  return true;
}

export function setLeaderboardPreferences(opts: {
  optIn?: boolean;
  displayName?: string;
}): boolean {
  const state = useGameStore.getState();
  const patch = createLeaderboardPrefsPatch(state, opts);
  if (!patch) return false;
  useGameStore.setState(patch);
  return true;
}
