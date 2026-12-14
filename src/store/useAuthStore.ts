"use client";

import { create } from "zustand";
import type { SaveSlotMeta } from "@/game/types";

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
  loading: boolean;
  cloudSlots: SaveSlotMeta[];
  cloudBusy: boolean;
  cloudError: string | null;
  showCoffeeModal: boolean;
  showEngagementPrompt: boolean;
  preferredSaveTab: "slots" | "cloud" | "share";

  fetchSession: () => Promise<void>;
  refreshCloudSlots: () => Promise<void>;
  saveToCloud: (slotId: string, json: string, name?: string) => Promise<boolean>;
  loadFromCloud: (slotId: string) => Promise<string | null>;
  deleteFromCloud: (slotId: string) => Promise<boolean>;
  /** Load the newest cloud slot for this Google account (cross-device sync). */
  restoreLatestCloudTower: () => Promise<boolean>;
  logout: () => Promise<void>;
  setShowCoffeeModal: (open: boolean) => void;
  setShowEngagementPrompt: (open: boolean) => void;
  setHasTipped: (value: boolean) => void;
  setPreferredSaveTab: (tab: "slots" | "cloud" | "share") => void;
  /** True after a successful auto-restore this session (avoids reload loops). */
  didAutoRestore: boolean;
  setDidAutoRestore: (value: boolean) => void;
}

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  user: null,
  authConfigured: false,
  storageBackend: "local_fs",
  hasTipped: false,
  loading: true,
  cloudSlots: [],
  cloudBusy: false,
  cloudError: null,
  showCoffeeModal: false,
  showEngagementPrompt: false,
  preferredSaveTab: "slots",
  didAutoRestore: false,
  setDidAutoRestore: (value) => set({ didAutoRestore: value }),

  fetchSession: async () => {
    set({ loading: true });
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
        hasTipped?: boolean;
      };
      const tipped = Boolean(data.hasTipped);
      set({
        user: data.user ?? null,
        authConfigured: Boolean(data.authConfigured),
        storageBackend: data.storageBackend ?? "local_fs",
        hasTipped: tipped,
        loading: false,
      });
      if (tipped && typeof window !== "undefined") {
        try {
          window.localStorage.setItem("skytoon:hasTipped", "1");
        } catch {
          // ignore
        }
      }
      if (data.user) {
        void get().refreshCloudSlots();
      } else {
        set({ cloudSlots: [] });
      }
    } catch {
      set({ user: null, hasTipped: false, loading: false });
    }
  },

  refreshCloudSlots: async () => {
    if (!get().user) {
      set({ cloudSlots: [] });
      return;
    }
    set({ cloudBusy: true, cloudError: null });
    try {
      const res = await fetch("/api/saves", { cache: "no-store" });
      if (!res.ok) {
        set({ cloudBusy: false, cloudError: "Unable to load cloud saves." });
        return;
      }
      const data = (await res.json()) as { slots?: SaveSlotMeta[] };
      set({ cloudSlots: data.slots ?? [], cloudBusy: false });
    } catch {
      set({ cloudBusy: false, cloudError: "Network error loading cloud saves." });
    }
  },

  saveToCloud: async (slotId, json, name) => {
    if (!get().user) return false;
    set({ cloudBusy: true, cloudError: null });
    try {
      const res = await fetch(`/api/saves/${encodeURIComponent(slotId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, json }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        set({ cloudBusy: false, cloudError: err.error || "Cloud save failed." });
        return false;
      }
      await get().refreshCloudSlots();
      return true;
    } catch {
      set({ cloudBusy: false, cloudError: "Network error saving to cloud." });
      return false;
    }
  },

  loadFromCloud: async (slotId) => {
    if (!get().user) return null;
    set({ cloudBusy: true, cloudError: null });
    try {
      const res = await fetch(`/api/saves/${encodeURIComponent(slotId)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        set({ cloudBusy: false, cloudError: "Failed to download cloud save." });
        return null;
      }
      const record = (await res.json()) as { data?: unknown };
      set({ cloudBusy: false });
      return record?.data ? JSON.stringify(record.data) : null;
    } catch {
      set({ cloudBusy: false, cloudError: "Network error downloading cloud save." });
      return null;
    }
  },

  deleteFromCloud: async (slotId) => {
    if (!get().user) return false;
    set({ cloudBusy: true, cloudError: null });
    try {
      const res = await fetch(`/api/saves/${encodeURIComponent(slotId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        set({ cloudBusy: false, cloudError: "Failed to delete cloud save." });
        return false;
      }
      await get().refreshCloudSlots();
      return true;
    } catch {
      set({ cloudBusy: false, cloudError: "Network error deleting cloud save." });
      return false;
    }
  },

  restoreLatestCloudTower: async () => {
    const state = get();
    if (!state.user) return false;
    if (state.storageBackend !== "upstash_kv") return false;

    await get().refreshCloudSlots();
    const slots = get().cloudSlots;
    if (!slots.length) return false;

    const preferred =
      slots.find((s) => s.slotId === "autosave") ??
      [...slots].sort((a, b) => b.savedAt - a.savedAt)[0];
    if (!preferred) return false;

    const json = await get().loadFromCloud(preferred.slotId);
    if (!json) return false;

    const { useGameStore } = await import("@/store/useGameStore");
    const game = useGameStore.getState();
    if (game.visitSession) return false;
    const ok = game.importTowerJson(json);
    if (ok) set({ didAutoRestore: true });
    return ok;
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
      didAutoRestore: false,
    });
  },

  setShowCoffeeModal: (open) => set({ showCoffeeModal: open }),
  setShowEngagementPrompt: (open) => set({ showEngagementPrompt: open }),
  setHasTipped: (value) => set({ hasTipped: value }),
  setPreferredSaveTab: (tab) => set({ preferredSaveTab: tab }),
}));
