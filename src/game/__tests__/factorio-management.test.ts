import { beforeEach, describe, expect, it } from "vitest";
import { LIFT_DEFS, ROOM_DEFS } from "../constants";
import { assignLiftBanks, doesLiftServeFloor } from "../pathfinding";
import { makeLiftShaft } from "../presets";
import { useGameStore } from "../../store/useGameStore";

describe("SkyToon Tower v2 — 10-pax lifts & Factorio-style management", () => {
  beforeEach(() => {
    useGameStore.getState().loadDemoTower();
  });

  it("enforces 10-person lift capacity for both standard and express lifts (1 car per well)", () => {
    expect(LIFT_DEFS.standard.carCapacity).toBe(10);
    expect(LIFT_DEFS.express.carCapacity).toBe(10);

    const { lifts } = useGameStore.getState();
    expect(lifts.length).toBeGreaterThanOrEqual(2);
    for (const shaft of lifts) {
      expect(shaft.car.capacity).toBe(10);
      expect("cars" in shaft).toBe(false);
    }
  });

  it("auto-groups adjacent same-type lift wells into coordinated Lift Banks and syncs settings", () => {
    const a = makeLiftShaft("standard", 4, 3, -2, 6);
    const b = makeLiftShaft("standard", 5, 3, -2, 6);
    const c = makeLiftShaft("express", 6, 3, -2, 6);
    const grouped = assignLiftBanks([a, b, c]);

    expect(grouped[0].bankId).toBe(grouped[1].bankId);
    expect(grouped[2].bankId).not.toBe(grouped[0].bankId);

    const state = useGameStore.getState();
    const bankLift = state.lifts.find((l) => l.type === "standard")!;
    state.setLiftPolicy(bankLift.id, "down_peak");
    state.setLiftZoneMode(bankLift.id, "high");
    state.applyLiftSettingsToBank(bankLift.id);

    const updated = useGameStore.getState().lifts;
    const bankPeers = updated.filter((l) => l.bankId === bankLift.bankId);
    expect(bankPeers.length).toBeGreaterThanOrEqual(2);
    for (const peer of bankPeers) {
      expect(peer.policy).toBe("down_peak");
      expect(peer.zoneMode).toBe("high");
    }
  });

  it("supports programmable Lift Zone Filters (low / high / odd / even)", () => {
    const shaft = makeLiftShaft("standard", 4, 3, -2, 6);

    const lowShaft = { ...shaft, zoneMode: "low" as const };
    expect(doesLiftServeFloor(lowShaft, 0)).toBe(true);
    expect(doesLiftServeFloor(lowShaft, 2)).toBe(true);
    expect(doesLiftServeFloor(lowShaft, 5)).toBe(false);

    const highShaft = { ...shaft, zoneMode: "high" as const };
    expect(doesLiftServeFloor(highShaft, 0)).toBe(true);
    expect(doesLiftServeFloor(highShaft, 1)).toBe(false);
    expect(doesLiftServeFloor(highShaft, 5)).toBe(true);

    const oddShaft = { ...shaft, zoneMode: "odd" as const };
    expect(doesLiftServeFloor(oddShaft, 1)).toBe(true);
    expect(doesLiftServeFloor(oddShaft, 2)).toBe(false);
    expect(doesLiftServeFloor(oddShaft, 3)).toBe(true);
  });

  it("computes Factorio-style Power Grid, 2D Spatial Synergies, and Efficiency Grade", () => {
    const { metrics, rooms } = useGameStore.getState();
    expect(metrics.powerSupplyKw).toBeGreaterThanOrEqual(metrics.powerDemandKw);
    expect(metrics.powerSatisfaction).toBe(100);
    expect(metrics.efficiencyScore).toBeGreaterThan(0);
    expect(metrics.efficiencyScore).toBeLessThanOrEqual(100);
    expect(["S", "A", "B", "C", "D"]).toContain(metrics.efficiencyGrade);

    // Outer perimeter commercial offices in demo tower should receive Window View + Amenity Synergy
    const perimeterOffice = rooms.find(
      (r) => r.type === "commercial" && r.col === 0 && r.connected,
    );
    expect(perimeterOffice).toBeDefined();
    expect(perimeterOffice!.synergyTags).toContain("window_view");
    expect(perimeterOffice!.synergyTags).toContain("amenity_boost");
    expect((perimeterOffice!.synergyBonus ?? 0)).toBeGreaterThanOrEqual(20);
  });

  it("supports Room Rotation (3x2 <-> 2x3), Blueprint Floor Cloning, and Undo", () => {
    const store = useGameStore.getState();
    store.startFreshTower();
    useGameStore.setState({ funds: 100000, activeFloor: 2 });

    // Place a rotated (2x3) commercial office on 2F
    useGameStore.getState().toggleBuildRotation();
    expect(useGameStore.getState().buildRotation).toBe(1);
    useGameStore.getState().setTool("commercial");
    expect(useGameStore.getState().placeAt(2, 0, 1)).toBe(true);

    const placed = useGameStore
      .getState()
      .rooms.find((r) => r.floor === 2 && r.type === "commercial");
    expect(placed).toBeDefined();
    expect(placed!.width).toBe(ROOM_DEFS.commercial.depth);
    expect(placed!.depth).toBe(ROOM_DEFS.commercial.width);
    expect(useGameStore.getState().canUndo).toBe(true);

    // Clone 2F blueprint up onto 3F
    const beforeCloneCount = useGameStore
      .getState()
      .rooms.filter((r) => r.floor === 3 && r.type === "commercial").length;
    expect(beforeCloneCount).toBe(0);

    expect(useGameStore.getState().cloneFloorUp()).toBe(true);
    expect(useGameStore.getState().activeFloor).toBe(3);
    const afterCloneCount = useGameStore
      .getState()
      .rooms.filter((r) => r.floor === 3 && r.type === "commercial").length;
    expect(afterCloneCount).toBe(1);

    // Undo restores before-clone state cleanly
    expect(useGameStore.getState().undo()).toBe(true);
    const afterUndoCount = useGameStore
      .getState()
      .rooms.filter((r) => r.floor === 3 && r.type === "commercial").length;
    expect(afterUndoCount).toBe(0);
  });
});
