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
  loading: boolean;
  cloudSlots: SaveSlotMeta[];
  cloudBusy: boolean;
  cloudError: string | null;
  showCoffeeModal: boolean;
  preferredSaveTab: "slots" | "cloud" | "share";

  fetchSession: () => Promise<void>;
  refreshCloudSlots: () => Promise<void>;
  saveToCloud: (slotId: string, json: string, name?: string) => Promise<boolean>;
  loadFromCloud: (slotId: string) => Promise<string | null>;
  deleteFromCloud: (slotId: string) => Promise<boolean>;
  logout: () => Promise<void>;
  setShowCoffeeModal: (open: boolean) => void;
  setPreferredSaveTab: (tab: "slots" | "cloud" | "share") => void;
}

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  user: null,
  authConfigured: false,
  storageBackend: "local_fs",
  loading: true,
  cloudSlots: [],
  cloudBusy: false,
  cloudError: null,
  showCoffeeModal: false,
  preferredSaveTab: "slots",

  fetchSession: async () => {
    set({ loading: true });
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        set({ user: null, loading: false });
        return;
      }
      const data = (await res.json()) as {
        user: ClientAuthUser | null;
        authConfigured?: boolean;
        storageBackend?: "upstash_kv" | "local_fs";
      };
      set({
        user: data.user ?? null,
        authConfigured: Boolean(data.authConfigured),
        storageBackend: data.storageBackend ?? "local_fs",
        loading: false,
      });
      if (data.user) {
        void get().refreshCloudSlots();
      } else {
        set({ cloudSlots: [] });
      }
    } catch {
      set({ user: null, loading: false });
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

  logout: async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    set({ user: null, cloudSlots: [], cloudError: null });
  },

  setShowCoffeeModal: (open) => set({ showCoffeeModal: open }),
  setPreferredSaveTab: (tab) => set({ preferredSaveTab: tab }),
}));
