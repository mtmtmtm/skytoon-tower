"use client";

import { create } from "zustand";
import { getLife, type LifeActionResult, type LifeState } from "@/game/life";
import type { GameStoreState } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import type { LifeTextKey } from "@/game/lifeText";

/** Camera follow target (transient UI state, never saved). */
export const useLifeFollow = create<{ followId: string | null; setFollow: (id: string | null) => void }>((set) => ({
  followId: null,
  setFollow: (followId) => set({ followId }),
}));

/**
 * Run a validated Tower Life transaction against the live store. All paid/irreversible actions go
 * through applyManagementChange, which clears construction undo and refuses during gallery visits.
 */
export function runLifeAction(fn: (state: GameStoreState, life: LifeState) => LifeActionResult): LifeTextKey | null {
  const state = useGameStore.getState();
  if (state.visitSession) return "visitBlocked";
  const res = fn(state, getLife(state));
  if (!res.ok) return res.error;
  return state.applyManagementChange(res.patch) ? null : "visitBlocked";
}
