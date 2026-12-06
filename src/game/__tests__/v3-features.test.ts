import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isExpressStopFloor,
  LIFT_DEFS,
  ROOM_DEFS,
  SAVE_STORAGE_KEY,
} from "../constants";
import { computeRoute } from "../pathfinding";
import { makeLiftShaft, makeRoom } from "../presets";
import {
  deleteTowerSlot,
  listSaveSlots,
  loadTowerSlot,
  parseAndMigrateTowerJson,
  SAVE_SLOTS,
  saveTowerSlot,
  serializeTowerToJson,
} from "../storage";
import type { SerializedTowerState } from "../types";
import { useGameStore } from "../../store/useGameStore";

function createMockLocalStorage() {
  const map = new Map<string, string>();
  const mock = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
  };
  vi.stubGlobal("localStorage", mock);
  return { map, mock };
}

function makeSnapshotFromStore(name?: string): SerializedTowerState {
  const s = useGameStore.getState();
  return {
    version: 4,
    name,
    savedAt: Date.now(),
    funds: s.funds,
    day: s.day,
    timeMinutes: s.timeMinutes,
    stars: s.stars,
    sandboxMode: s.sandboxMode,
    rooms: s.rooms,
    lifts: s.lifts,
    contracts: s.contracts,
  };
}

describe("SkyToon Tower v3.0 features", () => {
  beforeEach(() => {
    useGameStore.getState().loadDemoTower();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("enforces Star-gating for Security (2★), Hotel (2★), Cinema (3★), and Helipad (4★), with Sandbox bypass", () => {
    expect(ROOM_DEFS.security.minStars).toBe(2);
    expect(ROOM_DEFS.hotel.minStars).toBe(2);
    expect(ROOM_DEFS.cinema.minStars).toBe(3);
    expect(ROOM_DEFS.helipad.minStars).toBe(4);

    useGameStore.getState().startFreshTower();
    useGameStore.setState({ funds: 250000, stars: 1, sandboxMode: false });

    // At 1★ (non-sandbox), all four advanced rooms are rejected
    expect(useGameStore.getState().canPlaceAt("security", 1, 0, 0).ok).toBe(
      false,
    );
    expect(useGameStore.getState().canPlaceAt("hotel", 2, 0, 0).ok).toBe(false);
    expect(useGameStore.getState().canPlaceAt("cinema", 2, 0, 0).ok).toBe(
      false,
    );
    expect(useGameStore.getState().canPlaceAt("helipad", 4, 0, 0).ok).toBe(
      false,
    );

    // At 2★, Security & Hotel unlock while Cinema & Helipad remain locked
    useGameStore.setState({ stars: 2 });
    expect(useGameStore.getState().canPlaceAt("security", 1, 0, 0).ok).toBe(
      true,
    );
    expect(useGameStore.getState().canPlaceAt("hotel", 2, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("cinema", 2, 0, 0).ok).toBe(
      false,
    );
    expect(useGameStore.getState().canPlaceAt("helipad", 4, 0, 0).ok).toBe(
      false,
    );

    // At 3★, Cinema unlocks while Helipad remains locked
    useGameStore.setState({ stars: 3 });
    expect(useGameStore.getState().canPlaceAt("cinema", 2, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("helipad", 4, 0, 0).ok).toBe(
      false,
    );

    // At 4★, Helipad unlocks
    useGameStore.setState({ stars: 4 });
    expect(useGameStore.getState().canPlaceAt("helipad", 4, 0, 0).ok).toBe(
      true,
    );

    // In Sandbox mode, all four are allowed even at 1★
    useGameStore.setState({ stars: 1, sandboxMode: true, funds: 0 });
    expect(useGameStore.getState().canPlaceAt("security", 1, 0, 0).ok).toBe(
      true,
    );
    expect(useGameStore.getState().canPlaceAt("hotel", 2, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("cinema", 2, 0, 0).ok).toBe(true);
    expect(useGameStore.getState().canPlaceAt("helipad", 4, 0, 0).ok).toBe(
      true,
    );
  });

  it("applies Security Hub calming synergy (security_calm) and Express lift Sky Lobby stops", () => {
    // 1) Security calming synergy on nearby connected rooms
    useGameStore.getState().startFreshTower();
    useGameStore.setState({ funds: 250000, stars: 2, sandboxMode: false });

    // Extend starter 2-floor lift to 2F and build 2F corridor spine
    const starterLift = useGameStore.getState().lifts[0];
    expect(useGameStore.getState().extendLiftShaft(starterLift.id, "up")).toBe(true);
    useGameStore.getState().setTool("corridor");
    for (let c = 0; c < 10; c++) {
      useGameStore.getState().placeAt(2, c, 4);
    }

    useGameStore.getState().setTool("commercial");
    expect(useGameStore.getState().placeAt(2, 0, 2)).toBe(true);

    const officeBefore = useGameStore
      .getState()
      .rooms.find((r) => r.floor === 2 && r.type === "commercial");
    expect(officeBefore).toBeDefined();
    expect(officeBefore!.connected).toBe(true);
    expect(officeBefore!.synergyTags ?? []).not.toContain("security_calm");

    useGameStore.getState().setTool("security");
    expect(useGameStore.getState().placeAt(2, 7, 2)).toBe(true);

    const officeAfter = useGameStore
      .getState()
      .rooms.find((r) => r.floor === 2 && r.type === "commercial");
    expect(officeAfter).toBeDefined();
    expect(officeAfter!.synergyTags ?? []).toContain("security_calm");
    expect(officeAfter!.synergyBonus ?? 0).toBeGreaterThan(
      officeBefore!.synergyBonus ?? 0,
    );

    // 2) Express lift stops at player-built Sky Lobbies
    const expressShaft = makeLiftShaft("express", 4, 3, 0, 8);
    expect(isExpressStopFloor(expressShaft, 3)).toBe(false);
    expect(isExpressStopFloor(expressShaft, 3, new Set([3]))).toBe(true);
    expect(isExpressStopFloor(expressShaft, 5)).toBe(true);

    const groundLobby = makeRoom("lobby", 0, 4, 4);
    const floor3Corridor = makeRoom("corridor", 3, 4, 4);
    const floor3SkyLobby = makeRoom("lobby", 3, 4, 4);

    // Without a Sky Lobby on 3F, an express lift cannot stop at 3F
    const routeWithoutSkyLobby = computeRoute(
      0,
      4,
      4,
      3,
      4,
      4,
      [groundLobby, floor3Corridor],
      [expressShaft],
    );
    expect(routeWithoutSkyLobby).toBeNull();

    // With a player-built Sky Lobby on 3F, the express lift serves 3F directly
    const routeWithSkyLobby = computeRoute(
      0,
      4,
      4,
      3,
      4,
      4,
      [groundLobby, floor3SkyLobby],
      [expressShaft],
    );
    expect(routeWithSkyLobby).not.toBeNull();
    expect(
      routeWithSkyLobby!.some(
        (step) => step.kind === "lift" && step.toFloor === 3,
      ),
    ).toBe(true);
  });

  it("spawns a VIP Inspector and activates vipInspection when triggerVipInspection() is called", () => {
    const before = useGameStore.getState();
    expect(before.vipInspection.active).toBe(false);

    const triggered = before.triggerVipInspection();
    expect(triggered).toBe(true);

    const after = useGameStore.getState();
    expect(after.vipInspection.active).toBe(true);
    expect(after.vipInspection.status).toBe("inspecting");
    expect(after.vipInspection.inspectorId).toBeTruthy();

    const inspector = after.people.find((p) => p.isVipInspector === true);
    expect(inspector).toBeDefined();
    expect(inspector!.role).toBe("vip");
    expect(inspector!.id).toBe(after.vipInspection.inspectorId);
  });

  it("supports multi-slot persistence, v2 migration, quota safety, and JSON share-code roundtrip", () => {
    const { map } = createMockLocalStorage();
    expect(SAVE_SLOTS).toEqual(["slot-1", "slot-2", "slot-3", "autosave"]);

    const demoSnap = makeSnapshotFromStore("Sunshine Plaza");
    expect(saveTowerSlot("slot-1", demoSnap)).toBe(true);
    // Slot-1 stays backward-compatible with SAVE_STORAGE_KEY
    expect(map.has(SAVE_STORAGE_KEY)).toBe(true);

    useGameStore.getState().startFreshTower();
    useGameStore.setState({ funds: 43210, day: 3, stars: 2 });
    const slot2Snap = makeSnapshotFromStore("Midtown Spire");
    expect(saveTowerSlot("slot-2", slot2Snap)).toBe(true);
    expect(
      saveTowerSlot("autosave", {
        ...slot2Snap,
        name: "Auto-Save",
        day: 4,
      }),
    ).toBe(true);

    const slots = listSaveSlots();
    expect(slots.map((s) => s.slotId)).toEqual([
      "slot-1",
      "slot-2",
      "autosave",
    ]);
    const meta2 = slots.find((s) => s.slotId === "slot-2")!;
    expect(meta2.name).toBe("Midtown Spire");
    expect(meta2.day).toBe(3);
    expect(meta2.stars).toBe(2);
    expect(meta2.funds).toBe(43210);
    expect(meta2.roomCount).toBe(slot2Snap.rooms.length);
    expect(meta2.liftCount).toBe(slot2Snap.lifts.length);

    const loaded2 = loadTowerSlot("slot-2");
    expect(loaded2).not.toBeNull();
    expect(loaded2!.funds).toBe(43210);
    expect(loaded2!.day).toBe(3);
    expect(loaded2!.rooms.length).toBe(slot2Snap.rooms.length);

    deleteTowerSlot("slot-2");
    expect(loadTowerSlot("slot-2")).toBeNull();
    expect(listSaveSlots().map((s) => s.slotId)).toEqual([
      "slot-1",
      "autosave",
    ]);

    // Legacy v2 migration upgrades old lift capacities to LIFT_DEFS[type].carCapacity
    const legacyV2: SerializedTowerState = {
      ...demoSnap,
      version: 2,
      lifts: demoSnap.lifts.map((l) => ({
        ...l,
        car: { ...l.car, capacity: 6 },
      })),
    };
    const migrated = parseAndMigrateTowerJson(JSON.stringify(legacyV2));
    expect(migrated).not.toBeNull();
    expect(migrated!.version).toBe(4);
    for (const lift of migrated!.lifts) {
      expect(lift.car.capacity).toBe(LIFT_DEFS[lift.type].carCapacity);
    }

    // Export / Import JSON roundtrip via store
    useGameStore.getState().loadDemoTower();
    useGameStore.setState({ funds: 99887, day: 7, stars: 3 });
    const exportedJson = useGameStore.getState().exportTowerJson();
    expect(exportedJson).toContain('"version":4');
    expect(parseAndMigrateTowerJson(exportedJson)).not.toBeNull();

    // Also test serializeTowerToJson directly
    expect(
      parseAndMigrateTowerJson(serializeTowerToJson(demoSnap)),
    ).not.toBeNull();

    useGameStore.getState().startFreshTower();
    expect(useGameStore.getState().day).toBe(1);

    expect(useGameStore.getState().importTowerJson(exportedJson)).toBe(true);
    const restored = useGameStore.getState();
    expect(restored.funds).toBe(99887);
    expect(restored.day).toBe(7);
    expect(restored.stars).toBe(3);

    // Invalid JSON import leaves state untouched
    expect(useGameStore.getState().importTowerJson("{bad json")).toBe(false);
    expect(useGameStore.getState().day).toBe(7);

    // QuotaExceededError handled safely without throwing
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        const err = new Error("QuotaExceededError");
        err.name = "QuotaExceededError";
        throw err;
      },
      removeItem: () => {},
    });
    expect(saveTowerSlot("slot-3", demoSnap)).toBe(false);
  });

  it("5. starts a fresh/initial tower as a clean two-floor building (G and 1F) and supports 2D camera presets", () => {
    useGameStore.getState().startFreshTower();
    const state = useGameStore.getState();

    const builtFloors = new Set(state.rooms.map((r) => r.floor));
    expect([...builtFloors].sort((a, b) => a - b)).toEqual([0, 1]);
    expect(state.lifts.length).toBe(1);
    expect(state.lifts[0].minFloor).toBe(0);
    expect(state.lifts[0].maxFloor).toBe(1);

    // 2D absolute camera presets update state cleanly
    state.setCameraPreset("top_2d");
    expect(useGameStore.getState().cameraPreset).toBe("top_2d");
    state.setCameraPreset("front_2d");
    expect(useGameStore.getState().cameraPreset).toBe("front_2d");

    // 4-way rotation cycles 0 -> 1 -> 2 -> 3 -> 0 and rotates placed lift doorFacing
    expect(useGameStore.getState().buildRotation).toBe(0);
    useGameStore.getState().toggleBuildRotation();
    expect(useGameStore.getState().buildRotation).toBe(1);
    useGameStore.getState().toggleBuildRotation();
    expect(useGameStore.getState().buildRotation).toBe(2);
    useGameStore.getState().toggleBuildRotation();
    expect(useGameStore.getState().buildRotation).toBe(3);
    useGameStore.getState().toggleBuildRotation();
    expect(useGameStore.getState().buildRotation).toBe(0);

    // Stairs must be built next to a walkable corridor/lobby (not isolated, not on top of a corridor)
    useGameStore.setState({ funds: 100000 });
    expect(useGameStore.getState().canPlaceAt("stairs", 0, 0, 0).ok).toBe(false); // isolated
    expect(useGameStore.getState().canPlaceAt("stairs", 0, 2, 4).ok).toBe(false); // on existing lobby
    expect(useGameStore.getState().canPlaceAt("stairs", 0, 5, 3).ok).toBe(true); // next to lobby (5,4)
  });

  it("6. applies realistic acceleration & braking inertia to moving lift cars", () => {
    useGameStore.getState().loadDemoTower();
    const state = useGameStore.getState();
    const shaft = {
      ...state.lifts[0],
      car: {
        ...state.lifts[0].car,
        currentFloor: 0,
        targetFloor: 6,
        direction: 1 as const,
        velocity: 0,
        state: "moving" as const,
        passengerIds: [],
      },
    };
    useGameStore.setState({ lifts: [shaft], speed: 1 });

    // Early acceleration tick should ramp up smoothly below full cruise speed
    useGameStore.getState().tick(0.1);
    const v1 = useGameStore.getState().lifts[0].car.velocity ?? 0;
    expect(v1).toBeGreaterThan(0);
    expect(v1).toBeLessThan(shaft.speedFloorsPerSec);

    // Mid-flight should accelerate further toward cruise speed
    for (let i = 0; i < 6; i++) useGameStore.getState().tick(0.1);
    const vMid = useGameStore.getState().lifts[0].car.velocity ?? 0;
    expect(vMid).toBeGreaterThan(v1);

    // Brake smoothly into floor 6 and settle to velocity 0
    for (let i = 0; i < 40; i++) {
      useGameStore.getState().tick(0.1);
      if (useGameStore.getState().lifts[0].car.state === "doors_open") break;
    }
    const arrived = useGameStore.getState().lifts[0].car;
    expect(arrived.currentFloor).toBe(6);
    expect(arrived.velocity).toBe(0);
  });

  it("7. keeps stairwell opening tile empty on the floor above and connects same-side (U-shaped) walkable landings", () => {
    useGameStore.getState().startFreshTower();
    useGameStore.setState({ funds: 100000 });

    // Starter tower has 0F stair at (5, 5) facing West (enters from 0F (4, 5), switchbacks to same-side West at 1F (4, 5))
    // -> 1F (5, 5) MUST remain empty!
    const starterStair = useGameStore
      .getState()
      .rooms.find((r) => r.type === "stairs");
    expect(starterStair).toBeDefined();
    expect(starterStair!.connected).toBe(true);
    expect(useGameStore.getState().canPlaceAt("corridor", 1, 5, 5).ok).toBe(
      false,
    );
    // Stairs CAN be stacked vertically in the exact same (col, row) stairwell column!
    expect(useGameStore.getState().canPlaceAt("stairs", 1, 5, 5).ok).toBe(
      true,
    );
    expect(useGameStore.getState().canPlaceAt("mall", 1, 5, 5).ok).toBe(false);

    // Cannot place a stair on 0F directly under an existing 1F room (1F commercial is at 0..2, 2..3)
    expect(useGameStore.getState().canPlaceAt("stairs", 0, 0, 3).ok).toBe(
      false,
    );

    // Placing a stair at (0, 5, 3) succeeds because (0, 5, 4) is lobby and (1, 5, 3) is empty
    useGameStore.getState().setTool("stairs");
    expect(useGameStore.getState().placeAt(0, 5, 3)).toBe(true);
    // Now (1, 5, 3) is reserved as an open stairwell and cannot be covered
    expect(useGameStore.getState().canPlaceAt("corridor", 1, 5, 3).ok).toBe(
      false,
    );

    // Every Demo Tower stair has an unobstructed upper opening and is connected on its entry side
    useGameStore.getState().loadDemoTower();
    const demoState = useGameStore.getState();
    const demoStairs = demoState.rooms.filter((r) => r.type === "stairs");
    expect(demoStairs.length).toBeGreaterThan(0);
    for (const st of demoStairs) {
      expect(st.connected).toBe(true);
      const blockedAbove = demoState.rooms.some(
        (r) =>
          r.floor === st.floor + 1 &&
          st.col >= r.col &&
          st.col < r.col + r.width &&
          st.row >= r.row &&
          st.row < r.row + r.depth,
      );
      expect(blockedAbove).toBe(false);
    }
  });

  it("8. supports Toilet / Restroom placement, +8% restroom_comfort synergy, and angry long-wait escalation", () => {
    useGameStore.getState().startFreshTower();
    useGameStore.setState({ funds: 100000, stars: 1, sandboxMode: false });

    // 1) Toilet is unlocked at 1★ (2×1) and grants +8% restroom_comfort synergy within 1 floor
    expect(ROOM_DEFS.toilet.minStars).toBe(1);
    expect(ROOM_DEFS.toilet.width).toBe(2);
    expect(ROOM_DEFS.toilet.depth).toBe(1);

    const officeBefore = useGameStore
      .getState()
      .rooms.find((r) => r.floor === 1 && r.type === "commercial")!;
    expect(officeBefore.synergyTags ?? []).not.toContain("restroom_comfort");

    useGameStore.getState().setTool("toilet");
    expect(useGameStore.getState().placeAt(1, 0, 5)).toBe(true);

    const officeAfter = useGameStore
      .getState()
      .rooms.find((r) => r.id === officeBefore.id)!;
    expect(officeAfter.synergyTags ?? []).toContain("restroom_comfort");
    expect(officeAfter.synergyBonus ?? 0).toBe(
      (officeBefore.synergyBonus ?? 0) + 8,
    );

    // 2) Waiting too long for a lift makes commuters angry (stress >= 60) and eventually storm out angry
    const state = useGameStore.getState();
    const shaft = state.lifts[0];
    const stuckPerson = {
      id: "angry-waiter-1",
      role: "worker" as const,
      floor: 1,
      col: 4,
      row: 4,
      targetFloor: 0,
      targetCol: 4,
      targetRow: 9,
      homeRoomId: officeAfter.id,
      destinationRoomId: null,
      carId: null,
      state: "waiting_lift" as const,
      stress: 0,
      waitSeconds: 0,
      staySeconds: 0,
      shirtColor: "#38bdf8",
      pantsColor: "#1e293b",
      skinColor: "#fde6c4",
      ridingCarId: null,
      waitingShaftId: shaft.id,
      queueIndex: 0,
      queueTimestamp: 1,
      rejectedByFullTimer: 0,
      route: [
        {
          kind: "lift" as const,
          fromFloor: 1,
          toFloor: 0,
          col: 4,
          row: 4,
          shaftId: shaft.id,
        },
      ],
    };
    // Remove lift capacity temporarily by holding car full so waiter must wait
    const fullShaft = {
      ...shaft,
      car: {
        ...shaft.car,
        currentFloor: 0,
        targetFloor: null,
        state: "doors_open" as const,
        doorTimer: 999,
      },
    };
    useGameStore.setState({
      lifts: [fullShaft],
      people: [stuckPerson],
      speed: 1,
    });

    // After ~30s waiting, stress crosses angry threshold (>= 60)
    for (let i = 0; i < 160; i++) useGameStore.getState().tick(0.2);
    const angryMid = useGameStore
      .getState()
      .people.find((p) => p.id === "angry-waiter-1");
    expect(angryMid).toBeDefined();
    expect(angryMid!.stress).toBeGreaterThanOrEqual(60);

    // After waiting >= 45s total, commuter storms out angry and increments angryLeaversToday
    for (let i = 0; i < 120; i++) useGameStore.getState().tick(0.2);
    const afterStormOut = useGameStore.getState();
    expect(afterStormOut.metrics.angryLeaversToday).toBeGreaterThanOrEqual(1);
    const leavingPerson = afterStormOut.people.find(
      (p) => p.id === "angry-waiter-1",
    );
    if (leavingPerson) {
      expect(leavingPerson.state).toBe("leaving");
      expect(leavingPerson.stress).toBe(100);
    }
  });
});
