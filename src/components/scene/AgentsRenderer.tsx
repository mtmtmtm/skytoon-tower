"use client";

import React, { useCallback, useMemo, useRef } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  TILE_SIZE,
  colToWorldX,
  floorToWorldY,
  rowToWorldZ,
} from "@/game/constants";
import type { CarAgent, LiftShaft, PersonAgent } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import {
  HAIR_PALETTE,
  dirToRotationY,
  getCartoonFaceTexture,
  getCommercialWorkstations,
  getSkyPalette,
  getSpeechBubbleTexture,
  getToonMaterial,
  oppositeDir,
} from "./CartoonMaterials";

// Shared geometries for high-FPS cartoon agents
const HEAD_GEOM = new THREE.SphereGeometry(0.158, 12, 12);
const FACE_DECAL_GEOM = new THREE.PlaneGeometry(0.23, 0.23);
const HAIR_CAP_GEOM = new THREE.SphereGeometry(0.162, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48);
const HAIR_FRINGE_GEOM = new THREE.BoxGeometry(0.16, 0.04, 0.055);
const HAIR_BAND_GEOM = new THREE.TorusGeometry(0.132, 0.014, 5, 14);
const COLLAR_GEOM = new THREE.TorusGeometry(0.082, 0.018, 6, 12);
const SHOULDER_GEOM = new THREE.SphereGeometry(0.15, 8, 6);
const CONTACT_SHADOW_GEOM = new THREE.CircleGeometry(0.24, 12);
const CONTACT_SHADOW_MAT = new THREE.MeshBasicMaterial({
  color: "#1e293b",
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
});
const SHOE_TIP_GEOM = new THREE.BoxGeometry(0.07, 0.026, 0.04);
const LATCH_GEOM = new THREE.BoxGeometry(0.042, 0.026, 0.016);
const CASE_HANDLE_GEOM = new THREE.TorusGeometry(0.042, 0.009, 4, 8);
const BAG_STRAP_GEOM = new THREE.BoxGeometry(0.026, 0.2, 0.028);
const TORSO_GEOM = new THREE.CylinderGeometry(0.14, 0.17, 0.4, 8);
const LEG_GEOM = new THREE.BoxGeometry(0.105, 0.3, 0.105);
const SHOE_GEOM = new THREE.BoxGeometry(0.115, 0.065, 0.165);
const WALK_ARM_GEOM = new THREE.BoxGeometry(0.08, 0.23, 0.08);
const HAND_GEOM = new THREE.SphereGeometry(0.052, 8, 8);
const SEATED_THIGH_GEOM = new THREE.BoxGeometry(0.1, 0.24, 0.1);
const SEATED_SHIN_GEOM = new THREE.BoxGeometry(0.095, 0.22, 0.095);
const SEATED_ARM_GEOM = new THREE.BoxGeometry(0.08, 0.08, 0.22);
const CAP_CROWN_GEOM = new THREE.CylinderGeometry(0.155, 0.17, 0.095, 10);
const CAP_BRIM_GEOM = new THREE.BoxGeometry(0.18, 0.025, 0.14);
const GUARD_BADGE_GEOM = new THREE.BoxGeometry(0.055, 0.055, 0.02);
const RADIO_GEOM = new THREE.BoxGeometry(0.05, 0.12, 0.04);
const BROOM_HEAD_GEOM = new THREE.BoxGeometry(0.24, 0.06, 0.07);
const BRIEFCASE_GEOM = new THREE.BoxGeometry(0.18, 0.14, 0.07);
const BAG_GEOM = new THREE.BoxGeometry(0.16, 0.18, 0.12);
const STEAM_PUFF_GEOM = new THREE.SphereGeometry(0.065, 7, 7);
const CROWN_GEOM = new THREE.ConeGeometry(0.14, 0.19, 5);
const CROWN_BAND_GEOM = new THREE.TorusGeometry(0.11, 0.028, 6, 12);
const HIT_CYL_GEOM = new THREE.CylinderGeometry(0.32, 0.32, 1.12, 8);
const SELECT_RING_GEOM = new THREE.TorusGeometry(0.42, 0.045, 8, 24);
const SELECT_PIP_GEOM = new THREE.BoxGeometry(0.1, 0.06, 0.1);
const VIP_AURA_GEOM = new THREE.RingGeometry(0.24, 0.34, 18);

// Shared geometries for staff outfits & props (Housekeeper / Firefighter)
const APRON_GEOM = new THREE.BoxGeometry(0.22, 0.3, 0.03);
const APRON_POCKET_GEOM = new THREE.BoxGeometry(0.12, 0.06, 0.02);
const APRON_STRAP_GEOM = new THREE.BoxGeometry(0.035, 0.14, 0.02);
const KERCHIEF_GEOM = new THREE.SphereGeometry(0.165, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const MINI_CART_BODY_GEOM = new THREE.BoxGeometry(0.2, 0.16, 0.16);
const MINI_CART_WHEEL_GEOM = new THREE.CylinderGeometry(0.035, 0.035, 0.03, 8);
const MOP_HANDLE_GEOM = new THREE.CylinderGeometry(0.014, 0.014, 0.6, 6);
const MOP_HEAD_GEOM = new THREE.CylinderGeometry(0.05, 0.07, 0.07, 8);
const TOWEL_STACK_GEOM = new THREE.BoxGeometry(0.14, 0.05, 0.11);
const HELMET_DOME_GEOM = new THREE.SphereGeometry(0.18, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const HELMET_BRIM_GEOM = new THREE.CylinderGeometry(0.24, 0.24, 0.025, 14);
const HELMET_CREST_GEOM = new THREE.BoxGeometry(0.035, 0.07, 0.24);
const HELMET_VISOR_GEOM = new THREE.BoxGeometry(0.2, 0.07, 0.025);
const REFLECTIVE_BAND_GEOM = new THREE.CylinderGeometry(0.158, 0.163, 0.045, 10);
const EXTINGUISHER_GEOM = new THREE.CylinderGeometry(0.055, 0.055, 0.24, 10);
const EXTINGUISHER_CAP_GEOM = new THREE.SphereGeometry(0.055, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const EXTINGUISHER_NOZZLE_GEOM = new THREE.BoxGeometry(0.03, 0.03, 0.1);

const WHEEL_GEOM = new THREE.CylinderGeometry(0.2, 0.2, 0.12, 12);
const HUB_GEOM = new THREE.CylinderGeometry(0.085, 0.085, 0.028, 10);
const HEADLIGHT_GEOM = new THREE.BoxGeometry(0.1, 0.08, 0.07);
const CAR_UNIT = new THREE.BoxGeometry(1, 1, 1);
const CAR_SHADOW_GEOM = new THREE.PlaneGeometry(1, 1);
const BEAM_GEOM = new THREE.ConeGeometry(0.18, 0.86, 7, 1, true);
const CAR_SHADOW_MAT = new THREE.MeshBasicMaterial({
  color: "#0f172a",
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
});
const CABIN_GLASS = new THREE.MeshStandardMaterial({
  color: "#0f172a",
  transparent: true,
  opacity: 0.72,
  metalness: 0.55,
  roughness: 0.12,
  depthWrite: false,
});
const BUMPER_MAT = new THREE.MeshStandardMaterial({
  color: "#e2e8f0",
  metalness: 0.72,
  roughness: 0.28,
});
const GRILLE_MAT = new THREE.MeshStandardMaterial({
  color: "#0f172a",
  metalness: 0.4,
  roughness: 0.45,
});
const HUB_MAT = new THREE.MeshStandardMaterial({
  color: "#f8fafc",
  metalness: 0.8,
  roughness: 0.22,
});
const TIRE_MAT = new THREE.MeshStandardMaterial({
  color: "#0f172a",
  roughness: 0.85,
  metalness: 0.05,
});
const TAIL_MAT = new THREE.MeshStandardMaterial({
  color: "#fb7185",
  emissive: "#e11d48",
  emissiveIntensity: 1.45,
  toneMapped: false,
});
const HEADLIGHT_MAT = new THREE.MeshStandardMaterial({
  color: "#fef9c3",
  emissive: "#fef08a",
  emissiveIntensity: 1.1,
  toneMapped: false,
});
const BEAM_MAT = new THREE.MeshBasicMaterial({
  color: "#fff7d6",
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  toneMapped: false,
});

interface OfficeSeatTarget {
  wx: number;
  wz: number;
  rotY: number;
}

interface PersonMeshProps {
  person: PersonAgent;
  peopleByIdRef: React.MutableRefObject<Map<string, PersonAgent>>;
  isSelected: boolean;
  shaftFacingMap: Record<string, LiftShaft["doorFacing"]>;
  seatOffset?: { col: number; row: number };
  officeSeat?: OfficeSeatTarget;
  onSelect: (id: string) => void;
}

const PersonMesh = React.memo(function PersonMesh({
  person,
  peopleByIdRef,
  isSelected,
  shaftFacingMap,
  seatOffset,
  officeSeat,
  onSelect,
}: PersonMeshProps) {
  const fullBubbleTex = useMemo(
    () => getSpeechBubbleTexture("FULL!", "#ef4444", "#ffffff", "#fef2f2"),
    [],
  );
  const angryBubbleTex = useMemo(
    () => getSpeechBubbleTexture("ANGRY!", "#dc2626", "#fef08a", "#ffffff"),
    [],
  );
  const waitBubbleTex = useMemo(
    () => getSpeechBubbleTexture("...", "#f59e0b", "#1e293b", "#ffffff"),
    [],
  );

  const rootRef = useRef<THREE.Group | null>(null);
  const leftLegRef = useRef<THREE.Group | null>(null);
  const rightLegRef = useRef<THREE.Group | null>(null);
  const leftWalkArmRef = useRef<THREE.Group | null>(null);
  const rightWalkArmRef = useRef<THREE.Group | null>(null);
  const leftArmRef = useRef<THREE.Group | null>(null);
  const rightArmRef = useRef<THREE.Group | null>(null);
  const steamGroupRef = useRef<THREE.Group | null>(null);
  const selectRingRef = useRef<THREE.Group | null>(null);
  const vipCrownRef = useRef<THREE.Group | null>(null);
  const vipSuitMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const downPosRef = useRef<{ x: number; y: number } | null>(null);

  const prevPosRef = useRef<{ x: number; z: number; rotY: number }>({
    x: colToWorldX(person.col),
    z: rowToWorldZ(person.row),
    rotY: 0,
  });

  const isVip = person.role === "vip" || Boolean(person.isVipInspector);
  const isHousekeeper = person.role === "housekeeper";
  const isFirefighter = person.role === "firefighter";
  const isSecurityGuard = person.role === "security_guard";
  const isCleaner = person.role === "cleaner";
  const isSeated = Boolean(officeSeat && person.state === "inside_room");
  const isAngry =
    ((person.state === "waiting_lift" || person.state === "leaving") &&
      person.stress >= 60) ||
    person.rejectedByFullTimer > 0;
  const isImpatient =
    !isAngry && person.state === "waiting_lift" && person.stress >= 28;
  const faceMood = isAngry
    ? "angry"
    : isVip
      ? "vip"
      : isImpatient
        ? "impatient"
        : "happy";
  const faceTex = useMemo(() => getCartoonFaceTexture(faceMood), [faceMood]);

  const { phaseSeed, hairColor } = useMemo(() => {
    let h = 0;
    for (let i = 0; i < person.id.length; i++) {
      h = (h * 31 + person.id.charCodeAt(i)) % 997;
    }
    return {
      phaseSeed: (h / 997) * Math.PI * 2,
      hairColor: HAIR_PALETTE[h % HAIR_PALETTE.length],
    };
  }, [person.id]);

  useFrame(({ clock }, delta) => {
    if (!rootRef.current) return;
    const live = peopleByIdRef.current.get(person.id) ?? person;
    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.1);

    if (officeSeat && live.state === "inside_room") {
      // Seated comfortably on swivel office chair facing desk & glowing computer monitor
      const seatedY = floorToWorldY(live.floor) + 0.3;
      const subtleNod = Math.sin(t * 3.4 + phaseSeed) * 0.015;
      rootRef.current.position.set(officeSeat.wx, seatedY, officeSeat.wz);
      rootRef.current.rotation.set(subtleNod, officeSeat.rotY, 0);
      prevPosRef.current.x = officeSeat.wx;
      prevPosRef.current.z = officeSeat.wz;
      prevPosRef.current.rotY = officeSeat.rotY;

      // Gentle alternating typing motion on desk keyboard
      if (leftArmRef.current) {
        leftArmRef.current.position.y = 0.32 + Math.sin(t * 14 + phaseSeed) * 0.018;
      }
      if (rightArmRef.current) {
        rightArmRef.current.position.y = 0.32 + Math.sin(t * 14 + phaseSeed + Math.PI) * 0.018;
      }
    } else {
      const wx = colToWorldX(live.col + (seatOffset?.col ?? 0));
      const wz = rowToWorldZ(live.row + (seatOffset?.row ?? 0));
      // Ground feet firmly onto the floor slab top (0.12) or lift cabin floor (0.21) — zero floating!
      const baseY = floorToWorldY(live.floor) + (live.state === "riding_lift" ? 0.21 : 0.12);

      // Determine facing angle
      const dx = wx - prevPosRef.current.x;
      const dz = wz - prevPosRef.current.z;
      if (live.state === "waiting_lift" && live.waitingShaftId) {
        const shaftDir = shaftFacingMap[live.waitingShaftId] ?? "s";
        // Face toward the lift doors (opposite of doorFacing)
        prevPosRef.current.rotY = dirToRotationY(oppositeDir(shaftDir));
      } else if (Math.hypot(dx, dz) > 0.004) {
        prevPosRef.current.rotY = Math.atan2(dx, dz);
      }
      prevPosRef.current.x = wx;
      prevPosRef.current.z = wz;

      // Articulated cartoon walking stride (grounded feet + alternating legs & arm swing!)
      const isMovingHoriz = Math.hypot(dx, dz) > 0.004;
      const isWalkingStride =
        live.state === "walking" ||
        live.state === "leaving" ||
        live.state === "using_stairs" ||
        (live.state === "riding_lift" && isMovingHoriz);

      let bobY = 0;
      let tiltZ = 0;
      let leftLegRotX = 0;
      let rightLegRotX = 0;
      let leftArmRotX = 0;
      let rightArmRotX = 0;

      if (isWalkingStride) {
        const stride = Math.sin(t * 10.5 + phaseSeed);
        leftLegRotX = stride * 0.62;
        rightLegRotX = -stride * 0.62;
        leftArmRotX = -stride * 0.48;
        rightArmRotX = stride * 0.48;
        // Subtle realistic step bounce so one shoe always stays grounded on the floor!
        bobY = Math.abs(stride) * 0.026;
        tiltZ = stride * 0.04;
      } else if (isAngry) {
        // Angry grounded foot-stomp & fuming shake (left foot planted, right foot stomping!)
        const stomp = Math.max(0, Math.sin(t * 15 + phaseSeed));
        rightLegRotX = -stomp * 0.42;
        leftArmRotX = -0.35 + Math.sin(t * 18 + phaseSeed) * 0.25;
        rightArmRotX = -0.35 - Math.sin(t * 18 + phaseSeed) * 0.25;
        tiltZ = Math.sin(t * 22 + phaseSeed) * 0.1;
      } else if (live.state === "waiting_lift" && isImpatient) {
        // Subtle impatient foot-tap while standing grounded
        rightLegRotX = -Math.max(0, Math.sin(t * 8 + phaseSeed)) * 0.16;
      } else if (live.state === "inside_room") {
        // Lively shopping, dining, gaming & chatting gestures inside venues (never frozen!)
        const browseWave = Math.sin(t * 2.8 + phaseSeed);
        const reachWave = Math.sin(t * 5.2 + phaseSeed * 1.7);
        leftArmRotX = -0.32 + reachWave * 0.34;
        rightArmRotX = -0.28 - Math.cos(t * 4.4 + phaseSeed) * 0.36;
        bobY = Math.abs(Math.sin(t * 3.6 + phaseSeed)) * 0.032;
        tiltZ = browseWave * 0.055;
        prevPosRef.current.rotY = phaseSeed + browseWave * 0.65;
      }

      if (leftLegRef.current) leftLegRef.current.rotation.x = leftLegRotX;
      if (rightLegRef.current) rightLegRef.current.rotation.x = rightLegRotX;
      if (leftWalkArmRef.current) leftWalkArmRef.current.rotation.x = leftArmRotX;
      if (rightWalkArmRef.current) rightWalkArmRef.current.rotation.x = rightArmRotX;

      rootRef.current.position.set(wx, baseY + bobY, wz);
      rootRef.current.rotation.set(0, prevPosRef.current.rotY, tiltZ);
    }

    // Animated cartoon anger steam puffs rising above fuming commuters
    if (steamGroupRef.current && isAngry) {
      const cycle = (t * 2.4 + phaseSeed) % 1;
      steamGroupRef.current.position.y = 1.02 + cycle * 0.28;
      const puffScale = 0.65 + Math.sin(cycle * Math.PI) * 0.55;
      steamGroupRef.current.scale.setScalar(puffScale);
    }

    // Golden spinning selection ring under selected commuter
    if (selectRingRef.current && isSelected) {
      selectRingRef.current.rotation.y += dt * 3.2;
      const pulse = 1 + Math.sin(t * 5.5) * 0.08;
      selectRingRef.current.scale.set(pulse, 1, pulse);
    }

    // VIP floating crown & shimmering gold suit
    if (isVip) {
      if (vipCrownRef.current) {
        vipCrownRef.current.position.y = 1.16 + Math.sin(t * 4.2 + phaseSeed) * 0.06;
        vipCrownRef.current.rotation.y += dt * 2.4;
      }
      if (vipSuitMatRef.current) {
        vipSuitMatRef.current.emissiveIntensity = 0.48 + Math.sin(t * 5.0 + phaseSeed) * 0.24;
      }
    }
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    downPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    const start = downPosRef.current;
    downPosRef.current = null;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return;

    if (useGameStore.getState().activeTool === "select") {
      e.stopPropagation();
      onSelect(person.id);
    }
  };

  const showFullBubble = person.rejectedByFullTimer > 0;
  const showAngryBubble = !showFullBubble && isAngry;
  const showWaitBubble = !showFullBubble && !showAngryBubble && isImpatient;

  const bubbleTex = showFullBubble
    ? fullBubbleTex
    : showAngryBubble
      ? angryBubbleTex
      : showWaitBubble
        ? waitBubbleTex
        : null;
  const headColor = isAngry
    ? "#ef4444"
    : isImpatient
      ? "#fca5a5"
      : person.skinColor;

  return (
    <group
      ref={rootRef}
      position={[colToWorldX(person.col), floorToWorldY(person.floor) + 0.14, rowToWorldZ(person.row)]}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {/* Generous invisible hit cylinder so moving cartoon commuters are effortless to click */}
      <mesh geometry={HIT_CYL_GEOM} position={[0, 0.56, 0]}>
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {!isSeated && (
        <mesh
          geometry={CONTACT_SHADOW_GEOM}
          material={CONTACT_SHADOW_MAT}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.015, 0]}
        />
      )}

      {/* Legs (bent seated pose on office swivel chair, or standing upright when walking/waiting) */}
      {isSeated ? (
        <group>
          {/* Seated thighs extending forward */}
          <mesh
            geometry={SEATED_THIGH_GEOM}
            position={[-0.075, 0.1, 0.11]}
            rotation={[Math.PI / 2, 0, 0]}
            material={getToonMaterial(isVip ? "#ca8a04" : person.pantsColor)}
          />
          <mesh
            geometry={SEATED_THIGH_GEOM}
            position={[0.075, 0.1, 0.11]}
            rotation={[Math.PI / 2, 0, 0]}
            material={getToonMaterial(isVip ? "#ca8a04" : person.pantsColor)}
          />
          {/* Lower shins + shoes resting toward floor */}
          <mesh
            geometry={SEATED_SHIN_GEOM}
            position={[-0.075, -0.01, 0.21]}
            material={getToonMaterial(isVip ? "#ca8a04" : person.pantsColor)}
          />
          <mesh
            geometry={SHOE_GEOM}
            position={[-0.075, -0.12, 0.24]}
            material={getToonMaterial("#0f172a")}
          />
          <mesh
            geometry={SHOE_TIP_GEOM}
            position={[-0.075, -0.11, 0.31]}
            material={getToonMaterial("#e2e8f0")}
          />
          <mesh
            geometry={SEATED_SHIN_GEOM}
            position={[0.075, -0.01, 0.21]}
            material={getToonMaterial(isVip ? "#ca8a04" : person.pantsColor)}
          />
          <mesh
            geometry={SHOE_GEOM}
            position={[0.075, -0.12, 0.24]}
            material={getToonMaterial("#0f172a")}
          />
          <mesh
            geometry={SHOE_TIP_GEOM}
            position={[0.075, -0.11, 0.31]}
            material={getToonMaterial("#e2e8f0")}
          />
          {/* Typing arms + skin-toned cartoon hands reaching forward onto the office keyboard */}
          <group ref={leftArmRef} position={[-0.16, 0.32, 0.16]}>
            <mesh
              geometry={SEATED_ARM_GEOM}
              material={getToonMaterial(isVip ? "#fde047" : person.shirtColor)}
            />
            <mesh
              geometry={HAND_GEOM}
              position={[0, -0.01, 0.13]}
              material={getToonMaterial(person.skinColor)}
            />
          </group>
          <group ref={rightArmRef} position={[0.16, 0.32, 0.16]}>
            <mesh
              geometry={SEATED_ARM_GEOM}
              material={getToonMaterial(isVip ? "#fde047" : person.shirtColor)}
            />
            <mesh
              geometry={HAND_GEOM}
              position={[0, -0.01, 0.13]}
              material={getToonMaterial(person.skinColor)}
            />
          </group>
        </group>
      ) : (
        <>
          {/* Articulated hip-pivoted Left & Right Legs with grounded cartoon shoes (bottom at y = 0.0!) */}
          <group ref={leftLegRef} position={[-0.075, 0.34, 0]}>
            <mesh
              geometry={LEG_GEOM}
              position={[0, -0.15, 0]}
              material={getToonMaterial(isVip ? "#ca8a04" : person.pantsColor)}
            />
            <mesh
              geometry={SHOE_GEOM}
              position={[0, -0.307, 0.03]}
              material={getToonMaterial("#0f172a")}
            />
            <mesh
              geometry={SHOE_TIP_GEOM}
              position={[0, -0.3, 0.1]}
              material={getToonMaterial("#e2e8f0")}
            />
          </group>
          <group ref={rightLegRef} position={[0.075, 0.34, 0]}>
            <mesh
              geometry={LEG_GEOM}
              position={[0, -0.15, 0]}
              material={getToonMaterial(isVip ? "#ca8a04" : person.pantsColor)}
            />
            <mesh
              geometry={SHOE_GEOM}
              position={[0, -0.307, 0.03]}
              material={getToonMaterial("#0f172a")}
            />
            <mesh
              geometry={SHOE_TIP_GEOM}
              position={[0, -0.3, 0.1]}
              material={getToonMaterial("#e2e8f0")}
            />
          </group>
          {/* Swinging shoulder-pivoted Left & Right Arms with distinct skin-toned cartoon hands! */}
          <group ref={leftWalkArmRef} position={[-0.19, 0.64, 0]}>
            <mesh
              geometry={WALK_ARM_GEOM}
              position={[0, -0.1, 0]}
              material={getToonMaterial(isVip ? "#fde047" : person.shirtColor)}
            />
            <mesh
              geometry={HAND_GEOM}
              position={[0, -0.24, 0.01]}
              material={getToonMaterial(person.skinColor)}
            />
          </group>
          <group ref={rightWalkArmRef} position={[0.19, 0.64, 0]}>
            <mesh
              geometry={WALK_ARM_GEOM}
              position={[0, -0.1, 0]}
              material={getToonMaterial(isVip ? "#fde047" : person.shirtColor)}
            />
            <mesh
              geometry={HAND_GEOM}
              position={[0, -0.24, 0.01]}
              material={getToonMaterial(person.skinColor)}
            />
          </group>
        </>
      )}

      {/* Rounded shoulders + slim collar so the miniature reads as a tailored figure */}
      <mesh
        geometry={SHOULDER_GEOM}
        position={[0, isSeated ? 0.46 : 0.64, isSeated ? -0.02 : 0]}
        scale={[1.15, 0.4, 0.68]}
        material={getToonMaterial(isVip ? "#fde047" : person.shirtColor)}
      />
      <mesh
        geometry={COLLAR_GEOM}
        position={[0, isSeated ? 0.5 : 0.7, isSeated ? -0.01 : 0.01]}
        rotation={[Math.PI / 2, 0, 0]}
        material={getToonMaterial(isVip ? "#fef08a" : "#1e293b")}
      />

      {/* Rounded Cartoon Torso (shimmering gold suit for VIP / VIP Inspector) */}
      {isVip ? (
        <mesh geometry={TORSO_GEOM} position={[0, isSeated ? 0.32 : 0.48, isSeated ? -0.02 : 0]} scale={[0.92, 1.04, 0.88]}>
          <meshStandardMaterial
            ref={vipSuitMatRef}
            color="#fde047"
            emissive="#f59e0b"
            emissiveIntensity={0.55}
            metalness={0.55}
            roughness={0.22}
          />
        </mesh>
      ) : (
        <mesh
          geometry={TORSO_GEOM}
          position={[0, isSeated ? 0.32 : 0.48, isSeated ? -0.02 : 0]}
          scale={[0.92, 1.04, 0.88]}
          material={getToonMaterial(person.shirtColor)}
        />
      )}

      {/* Head (flushes bright crimson-red when angry + expressive cartoon face decal & hair cap!) */}
      <group position={[0, isSeated ? 0.66 : 0.84, isSeated ? 0.0 : 0]}>
        <mesh
          geometry={HEAD_GEOM}
          material={getToonMaterial(headColor)}
        />
        {/* Expressive front-facing cartoon facial expression (+Z forward) */}
        {faceTex && (
          <mesh geometry={FACE_DECAL_GEOM} position={[0, -0.005, 0.158]}>
            <meshBasicMaterial
              map={faceTex}
              transparent
              alphaTest={0.05}
              depthWrite={false}
            />
          </mesh>
        )}
        {/* Cute cartoon hair cap (hidden when wearing helmet/kerchief/staff cap) */}
        {!isFirefighter && !isHousekeeper && !isSecurityGuard && !isCleaner && (
          <>
            <mesh
              geometry={HAIR_CAP_GEOM}
              position={[0, 0.03, -0.02]}
              rotation={[-0.12, 0, 0]}
              scale={[1.04, 0.86, 1.02]}
              material={getToonMaterial(hairColor)}
            />
            <mesh
              geometry={HAIR_FRINGE_GEOM}
              position={[0, 0.03, 0.12]}
              material={getToonMaterial(hairColor)}
            />
            <mesh
              geometry={HAIR_BAND_GEOM}
              position={[0, -0.02, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              material={getToonMaterial("#1e293b")}
            />
          </>
        )}
        {/* Security Guard peaked navy cap + gold emblem */}
        {isSecurityGuard && (
          <group position={[0, 0.13, 0]}>
            <mesh geometry={CAP_CROWN_GEOM} material={getToonMaterial("#1e3a8a")} />
            <mesh geometry={CAP_BRIM_GEOM} position={[0, -0.03, 0.12]} material={getToonMaterial("#0f172a")} />
            <mesh geometry={GUARD_BADGE_GEOM} position={[0, 0.01, 0.165]} material={getToonMaterial("#facc15")} />
          </group>
        )}
        {/* Cleaning Staff crisp teal cap */}
        {isCleaner && (
          <group position={[0, 0.13, 0]}>
            <mesh geometry={CAP_CROWN_GEOM} material={getToonMaterial("#0f766e")} />
            <mesh geometry={CAP_BRIM_GEOM} position={[0, -0.03, 0.12]} material={getToonMaterial("#134e4a")} />
          </group>
        )}
      </group>

      {/* Cartoon fuming rage steam puffs above angry commuters */}
      {isAngry && (
        <group ref={steamGroupRef} position={[0, 1.08, 0]}>
          <mesh
            geometry={STEAM_PUFF_GEOM}
            position={[-0.14, 0, 0]}
            material={getToonMaterial("#fee2e2")}
          />
          <mesh
            geometry={STEAM_PUFF_GEOM}
            position={[0.14, 0.05, 0]}
            material={getToonMaterial("#fca5a5")}
          />
        </group>
      )}

      {/* Role accessories (briefcase rests beside chair when worker is seated at desk!) */}
      {person.role === "worker" && !isVip && (
        <group position={isSeated ? [0.24, -0.06, -0.02] : [0.21, 0.34, 0.04]}>
          <mesh geometry={BRIEFCASE_GEOM} material={getToonMaterial("#78350f")} />
          <mesh geometry={LATCH_GEOM} position={[0, 0.02, 0.04]} material={getToonMaterial("#fbbf24")} />
          <mesh
            geometry={CASE_HANDLE_GEOM}
            position={[0, 0.1, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            material={getToonMaterial("#44403c")}
          />
        </group>
      )}
      {person.role === "shopper" && !isVip && (
        <group position={[0.21, 0.34, 0.04]}>
          <mesh geometry={BAG_GEOM} material={getToonMaterial("#f472b6")} />
          <mesh geometry={LATCH_GEOM} position={[0, 0.04, 0.07]} material={getToonMaterial("#fde047")} />
          <mesh
            geometry={BAG_STRAP_GEOM}
            position={[-0.04, 0.16, -0.02]}
            rotation={[0.15, 0, 0.35]}
            material={getToonMaterial("#9d174d")}
          />
        </group>
      )}

      {/* HOUSEKEEPER: crisp white apron with pink pocket, lavender kerchief & mini rolling cart + mop */}
      {person.role === "housekeeper" && !isVip && (
        <>
          <mesh
            geometry={APRON_GEOM}
            position={[0, isSeated ? 0.3 : 0.43, isSeated ? 0.15 : 0.17]}
            material={getToonMaterial("#ffffff")}
          />
          <mesh
            geometry={APRON_POCKET_GEOM}
            position={[0, isSeated ? 0.24 : 0.37, isSeated ? 0.17 : 0.19]}
            material={getToonMaterial("#f9a8d4")}
          />
          {[-0.07, 0.07].map((sx) => (
            <mesh
              key={sx}
              geometry={APRON_STRAP_GEOM}
              position={[sx, isSeated ? 0.47 : 0.63, isSeated ? 0.13 : 0.15]}
              material={getToonMaterial("#ffffff")}
            />
          ))}
          <mesh
            geometry={KERCHIEF_GEOM}
            position={[0, isSeated ? 0.69 : 0.87, 0]}
            material={getToonMaterial("#c084fc")}
          />
          {!isSeated && person.state !== "riding_lift" && (
            <group position={[0.34, 0, 0.06]}>
              {[-0.07, 0.07].map((wx) =>
                [-0.055, 0.055].map((wz) => (
                  <mesh
                    key={`${wx}-${wz}`}
                    geometry={MINI_CART_WHEEL_GEOM}
                    position={[wx, 0.035, wz]}
                    rotation={[0, 0, Math.PI / 2]}
                    material={getToonMaterial("#1e293b")}
                  />
                )),
              )}
              <mesh
                geometry={MINI_CART_BODY_GEOM}
                position={[0, 0.15, 0]}
                material={getToonMaterial("#d946ef")}
              />
              <mesh
                geometry={TOWEL_STACK_GEOM}
                position={[-0.02, 0.255, 0]}
                material={getToonMaterial("#fdf2f8")}
              />
              <group position={[0.11, 0.3, -0.04]} rotation={[0, 0, -0.18]}>
                <mesh geometry={MOP_HANDLE_GEOM} material={getToonMaterial("#a16207")} />
                <mesh
                  geometry={MOP_HEAD_GEOM}
                  position={[0, -0.31, 0]}
                  material={getToonMaterial("#e0f2fe")}
                />
              </group>
            </group>
          )}
        </>
      )}

      {/* SECURITY GUARD: gold chest badge + belt walkie-talkie */}
      {isSecurityGuard && !isVip && (
        <>
          <mesh
            geometry={GUARD_BADGE_GEOM}
            position={[0.07, isSeated ? 0.36 : 0.56, 0.155]}
            material={getToonMaterial("#facc15")}
          />
          <mesh
            geometry={RADIO_GEOM}
            position={[0.19, 0.38, 0.06]}
            material={getToonMaterial("#0f172a")}
          />
        </>
      )}

      {/* CLEANING STAFF: push-broom sweeping tool carried along patrol */}
      {isCleaner && !isVip && !isSeated && (
        <group position={[0.25, 0.36, 0.12]} rotation={[0.28, 0, -0.14]}>
          <mesh geometry={MOP_HANDLE_GEOM} material={getToonMaterial("#b45309")} />
          <mesh geometry={BROOM_HEAD_GEOM} position={[0, -0.31, 0]} material={getToonMaterial("#38bdf8")} />
        </group>
      )}

      {/* FIREFIGHTER: bright red helmet with gold visor & crest, reflective band & red extinguisher */}
      {person.role === "firefighter" && !isVip && (
        <>
          <group position={[0, isSeated ? 0.7 : 0.88, 0]}>
            <mesh geometry={HELMET_DOME_GEOM} material={getToonMaterial("#dc2626")} />
            <mesh
              geometry={HELMET_BRIM_GEOM}
              position={[0, 0.005, -0.02]}
              material={getToonMaterial("#b91c1c")}
            />
            <mesh
              geometry={HELMET_CREST_GEOM}
              position={[0, 0.17, 0]}
              material={getToonMaterial("#facc15")}
            />
            <mesh geometry={HELMET_VISOR_GEOM} position={[0, -0.03, 0.17]}>
              <meshStandardMaterial
                color="#fde047"
                emissive="#f59e0b"
                emissiveIntensity={0.45}
                metalness={0.6}
                roughness={0.25}
              />
            </mesh>
          </group>
          <mesh
            geometry={REFLECTIVE_BAND_GEOM}
            position={[0, isSeated ? 0.28 : 0.44, isSeated ? -0.02 : 0]}
          >
            <meshStandardMaterial color="#fef08a" emissive="#facc15" emissiveIntensity={0.6} />
          </mesh>
          <group position={isSeated ? [0.25, 0.02, 0.02] : [0.23, 0.3, 0.05]}>
            <mesh geometry={EXTINGUISHER_GEOM} material={getToonMaterial("#ef4444")} />
            <mesh
              geometry={EXTINGUISHER_CAP_GEOM}
              position={[0, 0.12, 0]}
              material={getToonMaterial("#1e293b")}
            />
            <mesh
              geometry={EXTINGUISHER_NOZZLE_GEOM}
              position={[0, 0.15, 0.05]}
              material={getToonMaterial("#1e293b")}
            />
          </group>
        </>
      )}

      {/* VIP / VIP Inspector Floating Spinning Crown + Shimmering Floor Halo */}
      {isVip && (
        <>
          <group ref={vipCrownRef} position={[0, 1.16, 0]}>
            <mesh geometry={CROWN_GEOM} position={[0, 0.06, 0]}>
              <meshStandardMaterial
                color="#fef08a"
                emissive="#f59e0b"
                emissiveIntensity={0.85}
                metalness={0.6}
                roughness={0.2}
              />
            </mesh>
            <mesh
              geometry={CROWN_BAND_GEOM}
              position={[0, -0.02, 0]}
              rotation={[Math.PI / 2, 0, 0]}
            >
              <meshStandardMaterial
                color="#fde047"
                emissive="#f59e0b"
                emissiveIntensity={0.9}
              />
            </mesh>
          </group>
          <mesh
            geometry={VIP_AURA_GEOM}
            position={[0, 0.02, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <meshBasicMaterial color="#fde047" transparent opacity={0.75} side={THREE.DoubleSide} />
          </mesh>
        </>
      )}

      {/* Golden Spinning Selection Ring under inspected commuter */}
      {isSelected && (
        <group ref={selectRingRef} position={[0, 0.03, 0]}>
          <mesh geometry={SELECT_RING_GEOM} rotation={[Math.PI / 2, 0, 0]}>
            <meshStandardMaterial
              color="#fef08a"
              emissive="#f59e0b"
              emissiveIntensity={1.25}
            />
          </mesh>
          {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((ang, idx) => (
            <mesh
              key={idx}
              geometry={SELECT_PIP_GEOM}
              position={[Math.cos(ang) * 0.48, 0.03, Math.sin(ang) * 0.48]}
              rotation={[0, -ang, 0]}
            >
              <meshStandardMaterial
                color="#fde047"
                emissive="#fbbf24"
                emissiveIntensity={1.4}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* Queue Mood / ANGRY! / FULL! Cartoon Speech Bubble */}
      {bubbleTex && (
        <sprite
          position={[0, isVip ? 1.62 : 1.48, 0]}
          scale={showFullBubble || showAngryBubble ? [1.26, 0.74, 1] : [0.88, 0.52, 1]}
        >
          <spriteMaterial map={bubbleTex} transparent depthTest={false} />
        </sprite>
      )}
    </group>
  );
}, (prev, next) => {
  const a = prev.person;
  const b = next.person;
  const aFull = a.rejectedByFullTimer > 0;
  const bFull = b.rejectedByFullTimer > 0;
  const aAngry =
    ((a.state === "waiting_lift" || a.state === "leaving") && a.stress >= 60) || aFull;
  const bAngry =
    ((b.state === "waiting_lift" || b.state === "leaving") && b.stress >= 60) || bFull;
  const aImp = !aAngry && a.state === "waiting_lift" && a.stress >= 28;
  const bImp = !bAngry && b.state === "waiting_lift" && b.stress >= 28;
  return (
    a.id === b.id &&
    a.role === b.role &&
    a.state === b.state &&
    a.isVipInspector === b.isVipInspector &&
    aFull === bFull &&
    aAngry === bAngry &&
    aImp === bImp &&
    prev.isSelected === next.isSelected &&
    prev.seatOffset?.col === next.seatOffset?.col &&
    prev.seatOffset?.row === next.seatOffset?.row &&
    prev.officeSeat?.wx === next.officeSeat?.wx &&
    prev.officeSeat?.wz === next.officeSeat?.wz &&
    prev.officeSeat?.rotY === next.officeSeat?.rotY
  );
});

const CarMesh = React.memo(function CarMesh({
  car,
  carsByIdRef,
  nightGlow,
}: {
  car: CarAgent;
  carsByIdRef: React.MutableRefObject<Map<string, CarAgent>>;
  nightGlow: number;
}) {
  const carRef = useRef<THREE.Group | null>(null);

  const dims = useMemo(() => {
    switch (car.style) {
      case "van":
        return { len: 1.85, w: 0.96, h: 0.58, roofLen: 1.32, roofH: 0.42 };
      case "hatch":
        return { len: 1.42, w: 0.88, h: 0.44, roofLen: 0.85, roofH: 0.34 };
      case "taxi":
        return { len: 1.62, w: 0.9, h: 0.44, roofLen: 0.86, roofH: 0.34 };
      default:
        return { len: 1.66, w: 0.9, h: 0.44, roofLen: 0.88, roofH: 0.32 };
    }
  }, [car.style]);

  useFrame(({ clock }) => {
    if (!carRef.current) return;
    const live = carsByIdRef.current.get(car.id) ?? car;
    const driving = live.state !== "parked";
    const bounce = driving ? Math.abs(Math.sin(clock.getElapsedTime() * 14)) * 0.035 : 0;
    carRef.current.position.set(live.x, live.y + 0.24 + bounce, live.z);
    carRef.current.rotation.y = live.rotationY;
  });

  const beamsOn = nightGlow > 0.2;
  HEADLIGHT_MAT.emissiveIntensity = 0.35 + nightGlow * 1.7;
  BEAM_MAT.opacity = beamsOn ? 0.1 + nightGlow * 0.32 : 0;
  const bodyMat = getToonMaterial(car.color);
  const glassTilt = car.style === "van" ? -0.28 : car.style === "hatch" ? -0.62 : -0.48;
  const checkerA = getToonMaterial("#0f172a");
  const checkerB = getToonMaterial("#f8fafc");

  return (
    <group ref={carRef} position={[car.x, car.y + 0.24, car.z]} rotation={[0, car.rotationY, 0]}>
      <mesh
        geometry={CAR_SHADOW_GEOM}
        material={CAR_SHADOW_MAT}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.16, 0]}
        scale={[dims.len * 1.05, dims.w * 1.35, 1]}
      />

      {/* Sculpted lower chassis — local +X is forward */}
      <mesh
        geometry={CAR_UNIT}
        position={[0, dims.h * 0.32, 0]}
        scale={[dims.len, dims.h * 0.64, dims.w]}
        material={bodyMat}
      />
      <mesh
        geometry={CAR_UNIT}
        position={[dims.len * 0.16, dims.h * 0.62, 0]}
        rotation={[0, 0, -0.14]}
        scale={[dims.len * 0.46, dims.h * 0.26, dims.w * 0.92]}
        material={bodyMat}
      />
      <mesh
        geometry={CAR_UNIT}
        position={[-dims.len * 0.06, dims.h + dims.roofH * 0.62, 0]}
        scale={[dims.roofLen * 0.62, dims.roofH * 0.38, dims.w * 0.74]}
        material={bodyMat}
      />

      {/* Sloped panoramic windshield, rear glass, and side glass band */}
      <mesh
        geometry={CAR_UNIT}
        position={[dims.len * 0.16, dims.h + dims.roofH * 0.28, 0]}
        rotation={[0, 0, glassTilt]}
        scale={[0.045, dims.roofH * 0.92, dims.w * 0.7]}
        material={CABIN_GLASS}
      />
      <mesh
        geometry={CAR_UNIT}
        position={[-dims.len * 0.26, dims.h + dims.roofH * 0.26, 0]}
        rotation={[0, 0, -glassTilt * 0.7]}
        scale={[0.04, dims.roofH * 0.72, dims.w * 0.66]}
        material={CABIN_GLASS}
      />
      <mesh
        geometry={CAR_UNIT}
        position={[-0.02, dims.h + dims.roofH * 0.3, 0]}
        scale={[dims.roofLen * 0.72, dims.roofH * 0.42, dims.w * 0.98]}
        material={CABIN_GLASS}
      />

      <mesh
        geometry={CAR_UNIT}
        position={[dims.len * 0.5 + 0.02, dims.h * 0.22, 0]}
        scale={[0.07, 0.1, dims.w * 0.94]}
        material={BUMPER_MAT}
      />
      <mesh
        geometry={CAR_UNIT}
        position={[-dims.len * 0.5 - 0.01, dims.h * 0.22, 0]}
        scale={[0.06, 0.09, dims.w * 0.9]}
        material={BUMPER_MAT}
      />
      <mesh
        geometry={CAR_UNIT}
        position={[dims.len * 0.49, dims.h * 0.48, 0]}
        scale={[0.03, 0.12, dims.w * 0.34]}
        material={GRILLE_MAT}
      />
      {[-1, 1].map((side) => (
        <mesh
          key={`trim-${side}`}
          geometry={CAR_UNIT}
          position={[0, dims.h * 0.58, side * (dims.w / 2 + 0.008)]}
          scale={[dims.len * 0.72, 0.022, 0.016]}
          material={BUMPER_MAT}
        />
      ))}

      {car.style === "taxi" && (
        <>
          <mesh geometry={CAR_UNIT} position={[-0.04, dims.h + dims.roofH + 0.08, 0]} scale={[0.28, 0.1, 0.36]}>
            <meshStandardMaterial color="#fde047" emissive="#facc15" emissiveIntensity={0.7} />
          </mesh>
          {[-1, 1].map((side) => (
            <group key={`check-${side}`} position={[0, dims.h * 0.48, side * (dims.w / 2 + 0.012)]}>
              {[-0.22, -0.06, 0.1].map((x, i) => (
                <mesh
                  key={x}
                  geometry={CAR_UNIT}
                  position={[x, 0, 0]}
                  scale={[0.14, 0.12, 0.018]}
                  material={i % 2 === 0 ? checkerA : checkerB}
                />
              ))}
            </group>
          ))}
        </>
      )}

      {[
        [dims.len * 0.3, -dims.w * 0.5],
        [dims.len * 0.3, dims.w * 0.5],
        [-dims.len * 0.3, -dims.w * 0.5],
        [-dims.len * 0.3, dims.w * 0.5],
      ].map(([wx, wz], idx) => (
        <mesh
          key={idx}
          geometry={WHEEL_GEOM}
          position={[wx, 0.04, wz]}
          rotation={[Math.PI / 2, 0, 0]}
          material={TIRE_MAT}
        >
          <mesh geometry={HUB_GEOM} position={[0, Math.sign(wz) * 0.07, 0]} material={HUB_MAT} />
        </mesh>
      ))}

      {[-dims.w * 0.28, dims.w * 0.28].map((hz, idx) => (
        <group key={`hl-${idx}`}>
          <mesh geometry={HEADLIGHT_GEOM} position={[dims.len / 2 + 0.04, dims.h * 0.42, hz]} material={HEADLIGHT_MAT} />
          {beamsOn && (
            <mesh
              geometry={BEAM_GEOM}
              material={BEAM_MAT}
              position={[dims.len / 2 + 0.48, dims.h * 0.4, hz]}
              rotation={[0, 0, -Math.PI / 2]}
            />
          )}
        </group>
      ))}

      <mesh
        geometry={CAR_UNIT}
        position={[-dims.len / 2 - 0.03, dims.h * 0.46, 0]}
        scale={[0.03, 0.07, dims.w * 0.72]}
        material={TAIL_MAT}
      />
    </group>
  );
}, (prev, next) => (
  prev.car.id === next.car.id &&
  prev.car.style === next.car.style &&
  prev.car.color === next.car.color &&
  prev.nightGlow === next.nightGlow
));

export function AgentsRenderer() {
  const people = useGameStore((s) => s.people);
  const rooms = useGameStore((s) => s.rooms);
  const cars = useGameStore((s) => s.cars);
  const lifts = useGameStore((s) => s.lifts);
  const selected = useGameStore((s) => s.selected);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);
  const timeMinutes = useGameStore((s) => s.timeMinutes);
  const setSelected = useGameStore((s) => s.setSelected);

  // Live lookup maps read inside useFrame so walking/driving causes zero per-tick React re-renders!
  const peopleByIdRef = useRef<Map<string, PersonAgent>>(new Map());
  const carsByIdRef = useRef<Map<string, CarAgent>>(new Map());
  const pMap = peopleByIdRef.current;
  pMap.clear();
  for (let i = 0; i < people.length; i++) pMap.set(people[i].id, people[i]);
  const cMap = carsByIdRef.current;
  cMap.clear();
  for (let i = 0; i < cars.length; i++) cMap.set(cars[i].id, cars[i]);

  const nightGlow = Math.round(getSkyPalette(timeMinutes).nightGlow * 10) / 10;

  const handleSelectPerson = useCallback(
    (id: string) => setSelected({ kind: "person", id }),
    [setSelected],
  );

  const shaftFacingMap = useMemo(() => {
    const map: Record<string, LiftShaft["doorFacing"]> = {};
    for (const s of lifts) {
      map[s.id] = s.doorFacing;
    }
    return map;
  }, [lifts]);

  const passengerSeats = useMemo(() => {
    const map = new Map<string, { col: number; row: number }>();
    for (const shaft of lifts) {
      const columns = shaft.car.capacity > 6 ? 4 : 3;
      const rows = Math.ceil(shaft.car.capacity / columns);
      shaft.car.passengerIds.forEach((id, index) =>
        map.set(id, {
          col: ((index % columns) - (columns - 1) / 2) * 0.17,
          row: (Math.floor(index / columns) - (rows - 1) / 2) * 0.2,
        }),
      );
    }
    return map;
  }, [lifts]);

  // Assign every commuter currently inside a Commercial Office to a real swivel chair facing their desk & monitor!
  const officeSeats = useMemo(() => {
    const roomById = new Map(rooms.map((r) => [r.id, r]));
    const countPerOffice = new Map<string, number>();
    const map = new Map<string, OfficeSeatTarget>();

    for (const p of people) {
      if (p.state !== "inside_room" || !p.destinationRoomId) continue;
      const room = roomById.get(p.destinationRoomId);
      if (!room || room.type !== "commercial") continue;

      const idx = countPerOffice.get(room.id) ?? 0;
      countPerOffice.set(room.id, idx + 1);

      const w = room.width * TILE_SIZE;
      const d = room.depth * TILE_SIZE;
      const isEW = room.facing === "e" || room.facing === "w";
      const innerW = isEW ? d : w;
      const innerD = isEW ? w : d;
      const workstations = getCommercialWorkstations(innerW, innerD);
      const ws = workstations[idx % workstations.length];
      // Slight lateral offset if >6 workers share the 6 workstations simultaneously
      const overflowTier = Math.floor(idx / workstations.length);
      const lx = ws.chairX + (overflowTier > 0 ? (overflowTier % 2 === 1 ? 0.36 : -0.36) : 0);
      const lz = ws.chairZ + (overflowTier > 0 ? 0.16 : 0);

      const centerX = colToWorldX(room.col + (room.width - 1) / 2);
      const centerZ = rowToWorldZ(room.row + (room.depth - 1) / 2);
      const angle = dirToRotationY(room.facing);
      const wx = centerX + lx * Math.cos(angle) + lz * Math.sin(angle);
      const wz = centerZ - lx * Math.sin(angle) + lz * Math.cos(angle);
      // Face straight toward desk/monitor (-Z in local room space -> angle + PI)
      map.set(p.id, { wx, wz, rotY: angle + Math.PI });
    }
    return map;
  }, [people, rooms]);

  const visiblePeople = useMemo(() => {
    if (!cutawayEnabled) return people;
    // Always keep passengers riding inside lifts visible along the full lift well!
    return people.filter((p) => p.state === "riding_lift" || p.floor <= activeFloor + 0.45);
  }, [people, cutawayEnabled, activeFloor]);

  const visibleCars = useMemo(() => {
    if (!cutawayEnabled) return cars;
    return cars.filter((c) => {
      if (c.state === "parked") return c.parkedFloor <= activeFloor;
      return c.y <= floorToWorldY(activeFloor) + 1.2;
    });
  }, [cars, cutawayEnabled, activeFloor]);

  return (
    <group>
      {visiblePeople.map((person) => (
        <PersonMesh
          key={person.id}
          person={person}
          peopleByIdRef={peopleByIdRef}
          isSelected={selected?.kind === "person" && selected.id === person.id}
          shaftFacingMap={shaftFacingMap}
          seatOffset={passengerSeats.get(person.id)}
          officeSeat={officeSeats.get(person.id)}
          onSelect={handleSelectPerson}
        />
      ))}
      {visibleCars.map((car) => (
        <CarMesh key={car.id} car={car} carsByIdRef={carsByIdRef} nightGlow={nightGlow} />
      ))}
    </group>
  );
}
