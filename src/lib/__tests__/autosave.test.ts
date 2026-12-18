import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGameStore } from "@/store/useGameStore";
import { useAuthStore } from "@/store/useAuthStore";
import { readGuestTower, rememberGuestTower } from "@/lib/guestTower";

const auth = useAuthStore.getState;
const player = { sub: "test", email: "test@example.invalid", name: "Builder" };
const request = vi.fn<typeof fetch>();
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const slots = [{ slotId: "autosave", savedAt: 100 }, { slotId: "slot-2", savedAt: 200 }];

beforeEach(() => {
  vi.stubGlobal("fetch", request.mockReset());
  useGameStore.getState().loadDemoTower();
  useAuthStore.setState({
    ...useAuthStore.getInitialState(), user: player, loading: false, storageBackend: "upstash_kv",
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  useAuthStore.setState(useAuthStore.getInitialState());
});

describe("cloud restore and autosave", () => {
  it.each(["offline", "invalid list", "failed download", "corrupt payload"])(
    "protects existing progress after %s", async failure => {
      if (failure === "offline") request.mockRejectedValueOnce(new Error());
      else if (failure === "invalid list") request.mockResolvedValueOnce(response({}));
      else request.mockResolvedValueOnce(response({ slots }))
        .mockResolvedValueOnce(response({ data: {} }, failure === "corrupt payload" ? 200 : 503));
      expect(await auth().restoreLatestCloudTower()).toBe(false);
      expect(auth().autosaveRevision).toBeUndefined();
      expect(await auth().saveToCloud("autosave", "{}")).toBe(false);
      expect(request.mock.calls.some(([, opts]) => opts?.method === "PUT")).toBe(false);
    },
  );

  it("uses the newest manual slot and keeps the matching autosave revision until a write succeeds", async () => {
    const data = { ...JSON.parse(useGameStore.getState().exportTowerJson()), day: 9 };
    request.mockResolvedValueOnce(response({ slots }))
      .mockResolvedValueOnce(response({ data, meta: slots[1] }))
      .mockResolvedValueOnce(response({ slots: [{ ...slots[0], savedAt: 301 }] }))
      .mockResolvedValueOnce(response({ error: "Save changed" }, 409));
    expect(await auth().restoreLatestCloudTower()).toBe(true);
    expect(request.mock.calls[1][0]).toBe("/api/saves/slot-2");
    expect(useGameStore.getState().day).toBe(9);
    await auth().refreshCloudSlots();
    expect(auth().autosaveRevision).toBe(100);
    expect(await auth().saveToCloud("autosave", JSON.stringify(data))).toBe(false);
    expect(JSON.parse(String(request.mock.calls[3][1]?.body))).toMatchObject({
      expectedSavedAt: 100, account: "test",
    });
    expect(auth().autosaveRevision).toBeUndefined();
    expect(await auth().saveToCloud("autosave", "{}")).toBe(false);
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("enables first save only for a confirmed empty account and advances its revision", async () => {
    const json = useGameStore.getState().exportTowerJson();
    request.mockResolvedValueOnce(response({ slots: [] }))
      .mockResolvedValueOnce(response({ meta: slots[0] }));
    expect(await auth().saveToCloud("autosave", json)).toBe(false);
    expect(await auth().restoreLatestCloudTower()).toBe(true);
    expect(auth().autosaveRevision).toBeNull();
    expect(await auth().saveToCloud("autosave", json)).toBe(true);
    expect(auth().autosaveRevision).toBe(100);
  });

  it("keeps supporter prompts suppressed on unknown status", async () => {
    request.mockResolvedValueOnce(response({ user: player, hasTipped: null }));
    const pending = auth().fetchSession();
    expect(auth().loading).toBe(true);
    await pending;
    expect(auth().supporterStatusKnown).toBe(false);
    request.mockResolvedValueOnce(response({ user: player, hasTipped: true }));
    await auth().fetchSession();
    expect(auth().supporterStatusKnown && auth().hasTipped).toBe(true);
  });

  it("keeps guest progress in this tab across a Google redirect", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("window", { sessionStorage: {
      getItem: storage.get.bind(storage), setItem: storage.set.bind(storage),
    } });
    useGameStore.setState({ day: 17 });
    rememberGuestTower({ preventDefault: vi.fn() });
    useGameStore.getState().loadDemoTower();
    expect(useGameStore.getState().importTowerJson(readGuestTower()!)).toBe(true);
    expect(useGameStore.getState().day).toBe(17);
  });
});
