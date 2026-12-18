"use client";

import { create } from "zustand";
import type { SaveSlotMeta } from "@/game/types";
import { useGameStore } from "./useGameStore";
import { writeLocalHasTipped } from "@/lib/engagementPrompt";

function autosaveRevision(slots: SaveSlotMeta[]) {
  return slots.find((slot) => slot.slotId === "autosave")?.savedAt ?? null;
}

export interface ClientAuthUser {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

interface AuthStoreState {
  user: ClientAuthUser | null;
  authConfigured: boolean;
  storageBackend: "upstash_kv" | "local_fs";
  /** Server-side tip record for the signed-in Google account. */
  hasTipped: boolean;
  supporterStatusKnown: boolean;
  loading: boolean;
  cloudSlots: SaveSlotMeta[];
  cloudBusy: boolean;
  cloudError: string | null;
  showCoffeeModal: boolean;
  showEngagementPrompt: boolean;
  preferredSaveTab: "slots" | "cloud" | "share";

  fetchSession: () => Promise<void>;
  refreshCloudSlots: () => Promise<boolean>;
  saveToCloud: (slotId: string, json: string, name?: string) => Promise<boolean>;
  loadFromCloud: (slotId: string) => Promise<boolean>;
  deleteFromCloud: (slotId: string) => Promise<boolean>;
  /** Load the newest cloud slot for this Google account (cross-device sync). */
  restoreLatestCloudTower: () => Promise<boolean>;
  logout: () => Promise<void>;
  setShowCoffeeModal: (open: boolean) => void;
  setShowEngagementPrompt: (open: boolean) => void;
  setHasTipped: (value: boolean) => void;
  setPreferredSaveTab: (tab: "slots" | "cloud" | "share") => void;
  /** Undefined blocks autosave. Null means the slot was confirmed empty. */
  autosaveRevision: number | null | undefined;
}

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  user: null,
  authConfigured: false,
  storageBackend: "local_fs",
  hasTipped: false,
  supporterStatusKnown: false,
  loading: true,
  cloudSlots: [],
  cloudBusy: false,
  cloudError: null,
  showCoffeeModal: false,
  showEngagementPrompt: false,
  preferredSaveTab: "slots",
  autosaveRevision: undefined,

  fetchSession: async () => {
    set({
      loading: true, supporterStatusKnown: false, autosaveRevision: undefined,
      cloudBusy: false, cloudSlots: [], cloudError: null, showEngagementPrompt: false,
    });
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        set({ user: null, hasTipped: false, loading: false });
        return;
      }
      const data = (await res.json()) as {
        user: ClientAuthUser | null;
        authConfigured?: boolean;
        storageBackend?: "upstash_kv" | "local_fs";
        hasTipped?: boolean | null;
      };
      const tipped = Boolean(data.hasTipped);
      set({
        user: data.user ?? null,
        authConfigured: Boolean(data.authConfigured),
        storageBackend: data.storageBackend ?? "local_fs",
        hasTipped: tipped,
        supporterStatusKnown: !data.user || typeof data.hasTipped === "boolean",
        loading: false,
      });
      if (tipped) writeLocalHasTipped();
    } catch {
      set({ user: null, hasTipped: false, loading: false });
    }
  },

  refreshCloudSlots: async () => {
    const { user, cloudBusy } = get();
    if (!user || cloudBusy) return false;
    set({ cloudBusy: true, cloudError: null });
    try {
      const res = await fetch("/api/saves", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const { slots } = (await res.json()) as { slots?: SaveSlotMeta[] };
      if (get().user !== user) return false;
      if (!Array.isArray(slots) || slots.some(s => !s?.slotId || !Number.isSafeInteger(s.savedAt))) {
        throw new Error();
      }
      // Browsing the slot list must never advance this tab's write revision.
      set({ cloudSlots: slots, cloudBusy: false });
      return true;
    } catch {
      if (get().user === user) set({ cloudBusy: false, cloudError: "Unable to load cloud saves." });
      return false;
    }
  },

  saveToCloud: async (slotId, json, name) => {
    const { user, cloudBusy, cloudSlots, storageBackend, autosaveRevision } = get();
    if (!user || cloudBusy || useGameStore.getState().visitSession) return false;
    const expectedSavedAt = slotId === "autosave" && storageBackend === "upstash_kv"
      ? autosaveRevision
      : cloudSlots.find(slot => slot.slotId === slotId)?.savedAt ?? null;
    if (expectedSavedAt === undefined) return false;
    set({ cloudBusy: true, cloudError: null });
    try {
      const res = await fetch(`/api/saves/${encodeURIComponent(slotId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, json, expectedSavedAt, account: user.sub }),
      });
      const result = await res.json().catch(() => ({})) as { meta?: SaveSlotMeta; error?: string };
      if (get().user !== user) return false;
      const meta = result.meta;
      if (!res.ok || meta?.slotId !== slotId || !Number.isSafeInteger(meta.savedAt)) {
        set({ cloudBusy: false, cloudError: result.error || "Cloud save failed.",
          ...(res.status === 409 && slotId === "autosave" ? { autosaveRevision: undefined } : {}) });
        return false;
      }
      set({
        cloudBusy: false,
        cloudSlots: [meta, ...cloudSlots.filter(s => s.slotId !== slotId)],
        ...(slotId === "autosave" ? { autosaveRevision: meta.savedAt } : {}),
      });
      return true;
    } catch {
      if (get().user === user) set({ cloudBusy: false, cloudError: "Network error saving to cloud." });
      return false;
    }
  },

  loadFromCloud: async (slotId) => {
    const { user, cloudBusy, cloudSlots } = get();
    if (!user || cloudBusy || useGameStore.getState().visitSession) return false;
    set({ cloudBusy: true, cloudError: null });
    try {
      const res = await fetch(`/api/saves/${encodeURIComponent(slotId)}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error();
      const record = (await res.json()) as { data?: unknown; meta?: SaveSlotMeta };
      if (get().user !== user) return false;
      const game = useGameStore.getState();
      if (!record.data || game.visitSession || !game.importTowerJson(JSON.stringify(record.data))) {
        throw new Error();
      }
      set({ cloudBusy: false, autosaveRevision: slotId === "autosave"
        ? record.meta?.savedAt ?? autosaveRevision(cloudSlots)
        : autosaveRevision(cloudSlots) });
      return true;
    } catch {
      if (get().user === user) set({ cloudBusy: false, cloudError: "Failed to load cloud save." });
      return false;
    }
  },

  deleteFromCloud: async (slotId) => {
    const { user, cloudBusy } = get();
    if (!user || cloudBusy) return false;
    set({ cloudBusy: true, cloudError: null });
    try {
      const res = await fetch(`/api/saves/${encodeURIComponent(slotId)}`, {
        method: "DELETE",
      });
      if (get().user !== user) return false;
      if (!res.ok) {
        set({ cloudBusy: false, cloudError: "Failed to delete cloud save." });
        return false;
      }
      set({ cloudBusy: false, cloudSlots: get().cloudSlots.filter(s => s.slotId !== slotId),
        ...(slotId === "autosave" ? { autosaveRevision: undefined } : {}) });
      return true;
    } catch {
      if (get().user === user) set({ cloudBusy: false, cloudError: "Network error deleting cloud save." });
      return false;
    }
  },

  restoreLatestCloudTower: async () => {
    const state = get();
    if (!state.user) return false;
    if (state.storageBackend !== "upstash_kv") return false;

    if (state.cloudBusy || useGameStore.getState().visitSession) return false;
    set({ autosaveRevision: undefined });
    if (!(await get().refreshCloudSlots()) || get().user !== state.user) return false;
    const slots = get().cloudSlots;
    if (!slots.length) {
      set({ autosaveRevision: null });
      return true;
    }
    const latest = slots.reduce((a, b) => a.savedAt >= b.savedAt ? a : b);
    return get().loadFromCloud(latest.slotId);
  },

  logout: async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    set({
      user: null,
      hasTipped: false,
      cloudSlots: [],
      cloudError: null,
      autosaveRevision: undefined,
      cloudBusy: false,
    });
  },

  setShowCoffeeModal: (open) => set({ showCoffeeModal: open }),
  setShowEngagementPrompt: (open) => set({ showEngagementPrompt: open }),
  setHasTipped: (value) => set({ hasTipped: value, ...(value ? { showEngagementPrompt: false } : {}) }),
  setPreferredSaveTab: (tab) => set({ preferredSaveTab: tab }),
}));
