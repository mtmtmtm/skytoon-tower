"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  colToWorldX,
  floorToWorldY,
  rowToWorldZ,
} from "@/game/constants";
import { computeRoomActivityPose, type RoomActivityKind } from "@/game/roomActivityLayout";
import type { CarAgent, LiftShaft, PersonAgent, RoomInstance } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import {
  HAIR_PALETTE,
  dirToRotationY,
  getCartoonFaceTexture,
  getSkyPalette,
  getSpeechBubbleTexture,
  getToonMaterial,
  oppositeDir,
} from "./CartoonMaterials";

const MAX_CROWD_INSTANCES = 1200;
const MAX_SPEECH_BUBBLES = 20;

// Shared geometries for GPU-instanced articulated cartoon crowd (16 draw calls total for 1,000+ people!)
const HEAD_GEOM = new THREE.SphereGeometry(0.158, 10, 10);
const FACE_DECAL_GEOM = new THREE.PlaneGeometry(0.23, 0.23);
const HAIR_CAP_GEOM = new THREE.SphereGeometry(0.162, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.48);
const SHOULDER_GEOM = new THREE.SphereGeometry(0.15, 8, 6);
const CONTACT_SHADOW_GEOM = new THREE.CircleGeometry(0.24, 10);
const TORSO_GEOM = new THREE.CylinderGeometry(0.14, 0.17, 0.4, 8);
const LEG_GEOM = new THREE.BoxGeometry(0.105, 0.3, 0.105);
const SHOE_GEOM = new THREE.BoxGeometry(0.115, 0.065, 0.165);
const WALK_ARM_GEOM = new THREE.BoxGeometry(0.08, 0.23, 0.08);
const HAND_GEOM = new THREE.SphereGeometry(0.052, 7, 7);
const BRIEFCASE_GEOM = new THREE.BoxGeometry(0.17, 0.15, 0.085);
const HIT_CYL_GEOM = new THREE.CylinderGeometry(0.32, 0.32, 1.12, 6);

// Shared geometries for special hero overlays (selected ring, VIP crown, staff hats/gear, speech bubbles)
const CAP_CROWN_GEOM = new THREE.CylinderGeometry(0.155, 0.17, 0.095, 10);
const CAP_BRIM_GEOM = new THREE.BoxGeometry(0.18, 0.025, 0.14);
const GUARD_BADGE_GEOM = new THREE.BoxGeometry(0.055, 0.055, 0.02);
const RADIO_GEOM = new THREE.BoxGeometry(0.05, 0.12, 0.04);
const BROOM_HEAD_GEOM = new THREE.BoxGeometry(0.24, 0.06, 0.07);
const STEAM_PUFF_GEOM = new THREE.SphereGeometry(0.065, 7, 7);
const CROWN_GEOM = new THREE.ConeGeometry(0.14, 0.19, 5);
const CROWN_BAND_GEOM = new THREE.TorusGeometry(0.11, 0.028, 6, 12);
const SELECT_RING_GEOM = new THREE.TorusGeometry(0.42, 0.045, 8, 24);
const SELECT_PIP_GEOM = new THREE.BoxGeometry(0.1, 0.06, 0.1);
const VIP_AURA_GEOM = new THREE.RingGeometry(0.24, 0.34, 18);
const APRON_GEOM = new THREE.BoxGeometry(0.22, 0.3, 0.03);
const APRON_POCKET_GEOM = new THREE.BoxGeometry(0.12, 0.06, 0.02);
const KERCHIEF_GEOM = new THREE.SphereGeometry(0.165, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const MOP_HANDLE_GEOM = new THREE.CylinderGeometry(0.014, 0.014, 0.6, 6);
const MOP_HEAD_GEOM = new THREE.CylinderGeometry(0.05, 0.07, 0.07, 8);
const HELMET_DOME_GEOM = new THREE.SphereGeometry(0.18, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const HELMET_BRIM_GEOM = new THREE.CylinderGeometry(0.24, 0.24, 0.025, 14);
const HELMET_CREST_GEOM = new THREE.BoxGeometry(0.035, 0.07, 0.24);
const HELMET_VISOR_GEOM = new THREE.BoxGeometry(0.2, 0.07, 0.025);
const EXTINGUISHER_GEOM = new THREE.CylinderGeometry(0.055, 0.055, 0.24, 10);

// Shared white-base materials for InstancedMesh (instanceColor multiplies material.color!)
const INSTANCED_TOON_MAT = new THREE.MeshToonMaterial({ color: "#ffffff" });
const INSTANCED_SHOE_MAT = new THREE.MeshToonMaterial({ color: "#0f172a" });
const CONTACT_SHADOW_MAT = new THREE.MeshBasicMaterial({
  color: "#1e293b",
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
});
const HIT_MAT = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
});

// Shared Car geometries & materials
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
const HEADLIGHT_OFF_MAT = new THREE.MeshStandardMaterial({
  color: "#94a3b8",
  metalness: 0.45,
  roughness: 0.25,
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

// Zero-allocation scratch objects shared by InstancedCrowdMesh's single useFrame loop
const _mRoot = new THREE.Matrix4();
const _mBody = new THREE.Matrix4();
const _mHead = new THREE.Matrix4();
const _mPivot = new THREE.Matrix4();
const _mLocal = new THREE.Matrix4();
const _mFinal = new THREE.Matrix4();
const _mZero = new THREE.Matrix4().makeScale(0, 0, 0);
const _vPos = new THREE.Vector3();
const _vScale = new THREE.Vector3();
const _qRot = new THREE.Quaternion();
const _eRot = new THREE.Euler(0, 0, 0, "XYZ");
const _color = new THREE.Color();
const _unitScale = new THREE.Vector3(1, 1, 1);
const _shadowQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const _seatedThighQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
const _hairCapQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, 0));
const _shoulderScale = new THREE.Vector3(1.15, 0.4, 0.68);
const _torsoScale = new THREE.Vector3(0.92, 1.04, 0.88);
const _hairScale = new THREE.Vector3(1.04, 0.86, 1.02);

interface RoomActivitySlot {
  room: RoomInstance;
  slotIndex: number;
  totalInRoom: number;
  seated: boolean;
  kind: RoomActivityKind;
}

interface CrowdVisualState {
  x: number;
  y: number;
  z: number;
  rotY: number;
  bodyPitch: number;
  bodyRoll: number;
  headPitch: number;
  headYaw: number;
  isSeated: boolean;
  phaseSeed: number;
  hairColor: string;
  lastFrame: number;
}

interface SpecialOverlayEntry {
  id: string;
  role: PersonAgent["role"];
  isVip: boolean;
  isSelected: boolean;
  bubbleKind: "full" | "angry" | "wait" | null;
  isAngry: boolean;
}

function hashPersonSeed(id: string): { phaseSeed: number; hairColor: string } {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) % 997;
  }
  return {
    phaseSeed: (h / 997) * Math.PI * 2,
    hairColor: HAIR_PALETTE[h % HAIR_PALETTE.length],
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function composeLocal(
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Matrix4 {
  _vPos.set(x, y, z);
  _eRot.set(rx, ry, rz);
  _qRot.setFromEuler(_eRot);
  _vScale.set(sx, sy, sz);
  return _mLocal.compose(_vPos, _qRot, _vScale);
}

interface SpecialHeroOverlayProps {
  entry: SpecialOverlayEntry;
  visualStateMapRef: React.MutableRefObject<Map<string, CrowdVisualState>>;
  fullBubbleTex: THREE.CanvasTexture | null;
  angryBubbleTex: THREE.CanvasTexture | null;
  waitBubbleTex: THREE.CanvasTexture | null;
}

const SpecialHeroOverlay = React.memo(function SpecialHeroOverlay({
  entry,
  visualStateMapRef,
  fullBubbleTex,
  angryBubbleTex,
  waitBubbleTex,
}: SpecialHeroOverlayProps) {
  const rootRef = useRef<THREE.Group | null>(null);
  const bodyRef = useRef<THREE.Group | null>(null);
  const headRef = useRef<THREE.Group | null>(null);
  const selectRingRef = useRef<THREE.Group | null>(null);
  const vipCrownRef = useRef<THREE.Group | null>(null);
  const steamGroupRef = useRef<THREE.Group | null>(null);

  const isSecurityGuard = entry.role === "security_guard";
  const isCleaner = entry.role === "cleaner";
  const isHousekeeper = entry.role === "housekeeper";
  const isFirefighter = entry.role === "firefighter";

  const bubbleTex =
    entry.bubbleKind === "full"
      ? fullBubbleTex
      : entry.bubbleKind === "angry"
        ? angryBubbleTex
        : entry.bubbleKind === "wait"
          ? waitBubbleTex
          : null;

  useFrame(({ clock }, delta) => {
    const root = rootRef.current;
    if (!root) return;
    const vis = visualStateMapRef.current.get(entry.id);
    if (!vis) {
      root.visible = false;
      return;
    }
    root.visible = true;
    root.position.set(vis.x, vis.y, vis.z);
    root.rotation.set(0, vis.rotY, 0);

    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.1);

    if (bodyRef.current) {
      bodyRef.current.rotation.set(vis.bodyPitch, 0, vis.bodyRoll);
    }
    if (headRef.current) {
      headRef.current.position.set(0, vis.isSeated ? 0.66 : 0.84, 0);
      headRef.current.rotation.set(vis.headPitch, vis.headYaw, 0);
    }
    if (selectRingRef.current && entry.isSelected) {
      selectRingRef.current.rotation.y += dt * 3.2;
      const pulse = 1 + Math.sin(t * 5.5) * 0.08;
      selectRingRef.current.scale.set(pulse, 1, pulse);
    }
    if (vipCrownRef.current && entry.isVip) {
      vipCrownRef.current.position.y = 1.16 + Math.sin(t * 4.2 + vis.phaseSeed) * 0.06;
      vipCrownRef.current.rotation.y += dt * 2.4;
    }
    if (steamGroupRef.current && entry.isAngry) {
      const cycle = (t * 2.4 + vis.phaseSeed) % 1;
      steamGroupRef.current.position.y = 1.02 + cycle * 0.28;
      const puffScale = 0.65 + Math.sin(cycle * Math.PI) * 0.55;
      steamGroupRef.current.scale.setScalar(puffScale);
    }
  });

  return (
    <group ref={rootRef} visible={false}>
      <group ref={bodyRef}>
        <group ref={headRef} position={[0, 0.84, 0]}>
          {isSecurityGuard && (
            <group position={[0, 0.13, 0]}>
              <mesh geometry={CAP_CROWN_GEOM} material={getToonMaterial("#1e3a8a")} raycast={() => null} />
              <mesh geometry={CAP_BRIM_GEOM} position={[0, -0.03, 0.12]} material={getToonMaterial("#0f172a")} raycast={() => null} />
              <mesh geometry={GUARD_BADGE_GEOM} position={[0, 0.01, 0.165]} material={getToonMaterial("#facc15")} raycast={() => null} />
            </group>
          )}
          {isCleaner && (
            <group position={[0, 0.13, 0]}>
              <mesh geometry={CAP_CROWN_GEOM} material={getToonMaterial("#0f766e")} raycast={() => null} />
              <mesh geometry={CAP_BRIM_GEOM} position={[0, -0.03, 0.12]} material={getToonMaterial("#134e4a")} raycast={() => null} />
            </group>
          )}
          {isHousekeeper && !entry.isVip && (
            <mesh geometry={KERCHIEF_GEOM} position={[0, 0.03, 0]} material={getToonMaterial("#c084fc")} raycast={() => null} />
          )}
          {isFirefighter && !entry.isVip && (
            <group position={[0, 0.04, 0]}>
              <mesh geometry={HELMET_DOME_GEOM} material={getToonMaterial("#dc2626")} raycast={() => null} />
              <mesh geometry={HELMET_BRIM_GEOM} position={[0, 0.005, -0.02]} material={getToonMaterial("#b91c1c")} raycast={() => null} />
              <mesh geometry={HELMET_CREST_GEOM} position={[0, 0.17, 0]} material={getToonMaterial("#facc15")} raycast={() => null} />
              <mesh geometry={HELMET_VISOR_GEOM} position={[0, -0.03, 0.17]} material={getToonMaterial("#fde047")} raycast={() => null} />
            </group>
          )}
        </group>

        {isSecurityGuard && (
          <mesh geometry={RADIO_GEOM} position={[0.2, 0.44, 0.06]} material={getToonMaterial("#0f172a")} raycast={() => null} />
        )}
        {isCleaner && (
          <group position={[0.24, 0.34, 0.12]} rotation={[0.28, 0, -0.14]}>
            <mesh geometry={MOP_HANDLE_GEOM} material={getToonMaterial("#d97706")} raycast={() => null} />
            <mesh geometry={BROOM_HEAD_GEOM} position={[0, -0.32, 0]} material={getToonMaterial("#38bdf8")} raycast={() => null} />
          </group>
        )}
        {isHousekeeper && !entry.isVip && (
          <>
            <mesh geometry={APRON_GEOM} position={[0, 0.43, 0.17]} material={getToonMaterial("#ffffff")} raycast={() => null} />
            <mesh geometry={APRON_POCKET_GEOM} position={[0, 0.37, 0.19]} material={getToonMaterial("#f9a8d4")} raycast={() => null} />
            <group position={[0.24, 0.34, 0.12]} rotation={[0.25, 0, -0.15]}>
              <mesh geometry={MOP_HANDLE_GEOM} material={getToonMaterial("#fbbf24")} raycast={() => null} />
              <mesh geometry={MOP_HEAD_GEOM} position={[0, -0.32, 0]} material={getToonMaterial("#38bdf8")} raycast={() => null} />
            </group>
          </>
        )}
        {isFirefighter && !entry.isVip && (
          <mesh geometry={EXTINGUISHER_GEOM} position={[0.22, 0.42, 0.08]} material={getToonMaterial("#ef4444")} raycast={() => null} />
        )}
      </group>

      {/* VIP floating golden crown & shimmer aura */}
      {entry.isVip && (
        <>
          <group ref={vipCrownRef} position={[0, 1.16, 0]}>
            <mesh geometry={CROWN_BAND_GEOM} rotation={[Math.PI / 2, 0, 0]} material={getToonMaterial("#facc15")} raycast={() => null} />
            <mesh geometry={CROWN_GEOM} position={[0, 0.09, 0]} material={getToonMaterial("#fde047")} raycast={() => null} />
          </group>
          <mesh geometry={VIP_AURA_GEOM} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} raycast={() => null}>
            <meshBasicMaterial color="#facc15" transparent opacity={0.48} side={THREE.DoubleSide} />
          </mesh>
        </>
      )}

      {/* Animated cartoon anger steam puffs */}
      {entry.isAngry && (
        <group ref={steamGroupRef} position={[0, 1.05, 0]}>
          <mesh geometry={STEAM_PUFF_GEOM} position={[-0.1, 0, 0]} material={getToonMaterial("#f8fafc")} raycast={() => null} />
          <mesh geometry={STEAM_PUFF_GEOM} position={[0.1, 0.05, 0]} scale={0.78} material={getToonMaterial("#fecaca")} raycast={() => null} />
        </group>
      )}

      {/* Speech bubble (FULL! / ANGRY! / ...) */}
      {bubbleTex && (
        <sprite position={[0, 1.48, 0]} scale={[0.92, 0.44, 1]} raycast={() => null}>
          <spriteMaterial map={bubbleTex} transparent depthTest={false} />
        </sprite>
      )}

      {/* Golden spinning selection ring */}
      {entry.isSelected && (
        <group ref={selectRingRef} position={[0, 0.04, 0]}>
          <mesh geometry={SELECT_RING_GEOM} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
            <meshBasicMaterial color="#facc15" />
          </mesh>
          {[0, 1, 2, 3].map((idx) => {
            const ang = (idx * Math.PI) / 2;
            return (
              <mesh
                key={idx}
                geometry={SELECT_PIP_GEOM}
                position={[Math.cos(ang) * 0.42, 0.04, Math.sin(ang) * 0.42]}
                raycast={() => null}
              >
                <meshBasicMaterial color="#ffffff" />
              </mesh>
            );
          })}
        </group>
      )}
    </group>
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
  const headlightRefs = useRef<Array<THREE.Mesh | null>>([]);
  const beamRefs = useRef<Array<THREE.Mesh | null>>([]);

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

    const targetLensMat = driving ? HEADLIGHT_MAT : HEADLIGHT_OFF_MAT;
    const showBeam = driving && nightGlow > 0.2;
    for (let i = 0; i < 2; i++) {
      const lens = headlightRefs.current[i];
      if (lens && lens.material !== targetLensMat) {
        lens.material = targetLensMat;
      }
      const beam = beamRefs.current[i];
      if (beam) {
        beam.visible = showBeam;
      }
    }
  });

  const isParked = car.state === "parked";
  const beamsOn = !isParked && nightGlow > 0.2;
  HEADLIGHT_MAT.emissiveIntensity = 0.35 + nightGlow * 1.7;
  BEAM_MAT.opacity = nightGlow > 0.2 ? 0.1 + nightGlow * 0.32 : 0;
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
          <mesh
            ref={(el) => {
              headlightRefs.current[idx] = el;
            }}
            geometry={HEADLIGHT_GEOM}
            position={[dims.len / 2 + 0.04, dims.h * 0.42, hz]}
            material={isParked ? HEADLIGHT_OFF_MAT : HEADLIGHT_MAT}
          />
          <mesh
            ref={(el) => {
              beamRefs.current[idx] = el;
            }}
            visible={beamsOn}
            geometry={BEAM_GEOM}
            material={BEAM_MAT}
            position={[dims.len / 2 + 0.48, dims.h * 0.4, hz]}
            rotation={[0, 0, -Math.PI / 2]}
          />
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
  (prev.car.state === "parked") === (next.car.state === "parked") &&
  prev.nightGlow === next.nightGlow
));

export function AgentsRenderer() {
  // Only subscribe to coarse UI/car state — NEVER re-render 1,000 React nodes on every simulation tick!
  const cars = useGameStore((s) => s.cars);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);
  const timeMinutes = useGameStore((s) => s.timeMinutes);
  const setSelected = useGameStore((s) => s.setSelected);

  const carsByIdRef = useRef<Map<string, CarAgent>>(new Map());
  const cMap = carsByIdRef.current;
  cMap.clear();
  for (let i = 0; i < cars.length; i++) cMap.set(cars[i].id, cars[i]);

  const nightGlow = Math.round(getSkyPalette(timeMinutes).nightGlow * 10) / 10;

  // InstancedMesh refs for all 16 articulated crowd layers
  const shadowMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const torsoMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const shoulderMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const headMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const hairMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const faceHappyMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const faceAngryMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const leftLegMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const rightLegMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const leftShoeMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const rightShoeMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const leftArmMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const rightArmMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const leftHandMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const rightHandMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const accessoryMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const hitMeshRef = useRef<THREE.InstancedMesh | null>(null);

  // Per-person smooth client-side interpolation + cached slot data (updated inside single useFrame!)
  const visualStateMapRef = useRef<Map<string, CrowdVisualState>>(new Map());
  const visibleIdsRef = useRef<string[]>([]);
  const downPosRef = useRef<{ x: number; y: number } | null>(null);
  const frameCounterRef = useRef(0);

  // Cached lookup maps rebuilt ONLY when Zustand people/rooms/lifts array references actually change
  const cachedRefsRef = useRef<{
    people: PersonAgent[] | null;
    rooms: RoomInstance[] | null;
    lifts: LiftShaft[] | null;
    roomSlots: Map<string, RoomActivitySlot>;
    passengerSeats: Map<string, { col: number; row: number }>;
    shaftFacing: Map<string, LiftShaft["doorFacing"]>;
  }>({
    people: null,
    rooms: null,
    lifts: null,
    roomSlots: new Map(),
    passengerSeats: new Map(),
    shaftFacing: new Map(),
  });

  // Lightweight state ONLY for the tiny subset of special overlays (selected, VIP, staff, top 20 angry/full bubbles)
  const [specialOverlays, setSpecialOverlays] = useState<SpecialOverlayEntry[]>([]);
  const specialKeyRef = useRef<string>("");

  // Start all InstancedMesh buffers at count = 0 so zero phantom meshes flash at (0,0,0) before frame 1
  useEffect(() => {
    const refs = [
      shadowMeshRef,
      torsoMeshRef,
      shoulderMeshRef,
      headMeshRef,
      hairMeshRef,
      faceHappyMeshRef,
      faceAngryMeshRef,
      leftLegMeshRef,
      rightLegMeshRef,
      leftShoeMeshRef,
      rightShoeMeshRef,
      leftArmMeshRef,
      rightArmMeshRef,
      leftHandMeshRef,
      rightHandMeshRef,
      accessoryMeshRef,
      hitMeshRef,
    ];
    for (let i = 0; i < refs.length; i++) {
      const mesh = refs[i].current;
      if (mesh) mesh.count = 0;
    }
  }, []);

  const faceHappyMat = useMemo(() => {
    const tex = getCartoonFaceTexture("happy");
    return new THREE.MeshBasicMaterial({
      map: tex ?? undefined,
      transparent: true,
      alphaTest: 0.05,
      depthWrite: false,
    });
  }, []);
  const faceAngryMat = useMemo(() => {
    const tex = getCartoonFaceTexture("angry");
    return new THREE.MeshBasicMaterial({
      map: tex ?? undefined,
      transparent: true,
      alphaTest: 0.05,
      depthWrite: false,
    });
  }, []);
  useEffect(() => {
    return () => {
      faceHappyMat.dispose();
      faceAngryMat.dispose();
    };
  }, [faceHappyMat, faceAngryMat]);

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

  const handleHitPointerDown = useCallback((e: ThreeEvent<PointerEvent>) => {
    downPosRef.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleHitPointerUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const start = downPosRef.current;
      downPosRef.current = null;
      if (!start) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return;
      if (e.instanceId === undefined) return;
      if (useGameStore.getState().activeTool !== "select") return;
      const personId = visibleIdsRef.current[e.instanceId];
      if (personId) {
        e.stopPropagation();
        setSelected({ kind: "person", id: personId });
      }
    },
    [setSelected],
  );

  useFrame(({ clock }, delta) => {
    const torsoMesh = torsoMeshRef.current;
    const shoulderMesh = shoulderMeshRef.current;
    const headMesh = headMeshRef.current;
    const hairMesh = hairMeshRef.current;
    const shadowMesh = shadowMeshRef.current;
    const faceHappyMesh = faceHappyMeshRef.current;
    const faceAngryMesh = faceAngryMeshRef.current;
    const leftLegMesh = leftLegMeshRef.current;
    const rightLegMesh = rightLegMeshRef.current;
    const leftShoeMesh = leftShoeMeshRef.current;
    const rightShoeMesh = rightShoeMeshRef.current;
    const leftArmMesh = leftArmMeshRef.current;
    const rightArmMesh = rightArmMeshRef.current;
    const leftHandMesh = leftHandMeshRef.current;
    const rightHandMesh = rightHandMeshRef.current;
    const accessoryMesh = accessoryMeshRef.current;
    const hitMesh = hitMeshRef.current;
    if (
      !torsoMesh ||
      !shoulderMesh ||
      !headMesh ||
      !hairMesh ||
      !shadowMesh ||
      !faceHappyMesh ||
      !faceAngryMesh ||
      !leftLegMesh ||
      !rightLegMesh ||
      !leftShoeMesh ||
      !rightShoeMesh ||
      !leftArmMesh ||
      !rightArmMesh ||
      !leftHandMesh ||
      !rightHandMesh ||
      !accessoryMesh ||
      !hitMesh
    ) {
      return;
    }

    const state = useGameStore.getState();
    const { people, rooms, lifts, selected, activeFloor: floorCut, cutawayEnabled: cutOn, timeMinutes: simTime } = state;
    const cache = cachedRefsRef.current;

    // Rebuild lift seats + room activity slots ONLY when simulation state actually ticked!
    if (cache.lifts !== lifts) {
      cache.lifts = lifts;
      cache.shaftFacing.clear();
      cache.passengerSeats.clear();
      for (let i = 0; i < lifts.length; i++) {
        const shaft = lifts[i];
        cache.shaftFacing.set(shaft.id, shaft.doorFacing);
        const columns = shaft.car.capacity > 6 ? 4 : 3;
        const rows = Math.ceil(shaft.car.capacity / columns);
        const ids = shaft.car.passengerIds;
        for (let idx = 0; idx < ids.length; idx++) {
          cache.passengerSeats.set(ids[idx], {
            col: ((idx % columns) - (columns - 1) / 2) * 0.17,
            row: (Math.floor(idx / columns) - (rows - 1) / 2) * 0.2,
          });
        }
      }
    }

    if (cache.people !== people || cache.rooms !== rooms) {
      cache.people = people;
      cache.rooms = rooms;
      cache.roomSlots.clear();
      const roomById = new Map<string, RoomInstance>();
      for (let i = 0; i < rooms.length; i++) roomById.set(rooms[i].id, rooms[i]);

      const occupantsByRoom = new Map<string, PersonAgent[]>();
      for (let i = 0; i < people.length; i++) {
        const p = people[i];
        if (p.state !== "inside_room" || !p.destinationRoomId) continue;
        if (!roomById.has(p.destinationRoomId)) continue;
        let list = occupantsByRoom.get(p.destinationRoomId);
        if (!list) {
          list = [];
          occupantsByRoom.set(p.destinationRoomId, list);
        }
        list.push(p);
      }
      for (const [roomId, list] of occupantsByRoom) {
        const room = roomById.get(roomId);
        if (!room) continue;
        const total = list.length;
        for (let idx = 0; idx < total; idx++) {
          const occ = list[idx];
          const probe = computeRoomActivityPose(room, idx, total, 0, 0, simTime, occ.role);
          cache.roomSlots.set(occ.id, {
            room,
            slotIndex: idx,
            totalInRoom: total,
            seated: probe.seated,
            kind: probe.kind,
          });
        }
      }
    }

    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.1);
    const frameId = ++frameCounterRef.current;
    const visMap = visualStateMapRef.current;
    const visIds = visibleIdsRef.current;
    visIds.length = 0;

    // Smooth exponential interpolation factor (crisp 60 FPS motion even when sim ticks at 20-30 Hz!)
    const posLerp = Math.min(1, 1 - Math.exp(-18 * dt));
    const rotLerp = Math.min(1, 1 - Math.exp(-14 * dt));

    let instanceIdx = 0;
    let happyCount = 0;
    let angryCount = 0;

    // Collect special overlays (selected, VIP, staff, top 20 stressed/full commuters)
    const nextSpecials: SpecialOverlayEntry[] = [];
    const bubbleCandidates: Array<{ entry: SpecialOverlayEntry; score: number }> = [];
    const selectedPersonId = selected?.kind === "person" ? selected.id : null;

    for (let i = 0; i < people.length && instanceIdx < MAX_CROWD_INSTANCES; i++) {
      const p = people[i];
      if (cutOn && p.state !== "riding_lift" && p.floor > floorCut + 0.45) {
        continue;
      }

      const isVip = p.role === "vip" || Boolean(p.isVipInspector);
      const isStaff =
        p.role === "housekeeper" ||
        p.role === "firefighter" ||
        p.role === "security_guard" ||
        p.role === "cleaner";
      const isAngry =
        ((p.state === "waiting_lift" || p.state === "leaving") && p.stress >= 60) ||
        p.rejectedByFullTimer > 0;
      const isImpatient = !isAngry && p.state === "waiting_lift" && p.stress >= 28;
      const isSelected = selectedPersonId === p.id;

      let vis = visMap.get(p.id);
      if (!vis) {
        const seed = hashPersonSeed(p.id);
        vis = {
          x: colToWorldX(p.col),
          y: floorToWorldY(p.floor) + 0.12,
          z: rowToWorldZ(p.row),
          rotY: 0,
          bodyPitch: 0,
          bodyRoll: 0,
          headPitch: 0,
          headYaw: 0,
          isSeated: false,
          phaseSeed: seed.phaseSeed,
          hairColor: seed.hairColor,
          lastFrame: frameId,
        };
        visMap.set(p.id, vis);
      }
      vis.lastFrame = frameId;

      const slot = p.state === "inside_room" ? cache.roomSlots.get(p.id) : undefined;
      const isSeated = Boolean(slot?.seated && p.state === "inside_room");
      vis.isSeated = isSeated;

      let bodyPitch = 0;
      let bodyRoll = 0;
      let headPitch = 0;
      let headYaw = 0;
      let leftLegX = 0;
      let rightLegX = 0;
      let leftArmX = 0;
      let rightArmX = 0;
      let leftArmZ = 0;
      let rightArmZ = 0;
      let showShadow = !isSeated;

      if (p.state === "inside_room" && slot) {
        const pose = computeRoomActivityPose(
          slot.room,
          slot.slotIndex,
          slot.totalInRoom,
          t,
          vis.phaseSeed,
          simTime,
          p.role,
        );
        const targetY = floorToWorldY(slot.room.floor) + pose.wy;
        if (Math.hypot(pose.wx - vis.x, pose.wz - vis.z) > 2.2 || Math.abs(targetY - vis.y) > 1.5) {
          vis.x = pose.wx;
          vis.y = targetY;
          vis.z = pose.wz;
          vis.rotY = pose.rotY;
        } else {
          vis.x += (pose.wx - vis.x) * posLerp;
          vis.y += (targetY - vis.y) * posLerp;
          vis.z += (pose.wz - vis.z) * posLerp;
          vis.rotY = lerpAngle(vis.rotY, pose.rotY, rotLerp);
        }
        bodyPitch = pose.bodyPitch;
        bodyRoll = pose.bodyRoll;
        headPitch = pose.headPitch;
        headYaw = pose.headYaw;
        leftLegX = pose.leftLegX;
        rightLegX = pose.rightLegX;
        leftArmX = pose.leftArmX;
        rightArmX = pose.rightArmX;
        leftArmZ = pose.leftArmZ;
        rightArmZ = pose.rightArmZ;
        showShadow = !isSeated && Math.abs(bodyPitch) <= 0.7;
      } else {
        const seatOffset = cache.passengerSeats.get(p.id);
        const targetX = colToWorldX(p.col + (seatOffset?.col ?? 0));
        const targetZ = rowToWorldZ(p.row + (seatOffset?.row ?? 0));
        const baseY = floorToWorldY(p.floor) + (p.state === "riding_lift" ? 0.21 : 0.12);

        const jumpDist = Math.hypot(targetX - vis.x, targetZ - vis.z);
        const dx = targetX - vis.x;
        const dz = targetZ - vis.z;
        if (jumpDist > 3.2 || Math.abs(baseY - vis.y) > 2.4) {
          vis.x = targetX;
          vis.y = baseY;
          vis.z = targetZ;
        } else {
          vis.x += dx * posLerp;
          vis.y += (baseY - vis.y) * posLerp;
          vis.z += dz * posLerp;
        }

        if (p.state === "waiting_lift" && p.waitingShaftId) {
          if (jumpDist > 0.14) {
            // While walking into their queue spot, face the direction of movement naturally
            vis.rotY = lerpAngle(vis.rotY, Math.atan2(dx, dz), rotLerp);
          } else {
            // Once lined up in the single queue, face along the queue curve toward the person ahead / lift door!
            const targetYaw =
              p.queueYaw ?? dirToRotationY(oppositeDir(cache.shaftFacing.get(p.waitingShaftId) ?? "s"));
            vis.rotY = lerpAngle(vis.rotY, targetYaw, rotLerp);
          }
        } else if (jumpDist > 0.015) {
          vis.rotY = lerpAngle(vis.rotY, Math.atan2(dx, dz), rotLerp);
        }

        const isRidingEscalator =
          p.state === "using_stairs" && Boolean(p.route[0]?.isEscalator);
        const isWalkingStride =
          p.state === "walking" ||
          p.state === "leaving" ||
          (p.state === "using_stairs" && !isRidingEscalator) ||
          (p.state === "waiting_lift" && jumpDist > 0.06) ||
          (p.state === "riding_lift" && jumpDist > 0.02);

        let bobY = 0;
        if (isWalkingStride) {
          const pace = p.walkSpeed ?? 1;
          const stride = Math.sin(t * (10.2 * pace) + vis.phaseSeed);
          leftLegX = stride * 0.62;
          rightLegX = -stride * 0.62;
          leftArmX = -stride * 0.48;
          rightArmX = stride * 0.48;
          bobY = Math.abs(stride) * 0.026;
          bodyRoll = stride * 0.04;
        } else if (isAngry) {
          const stomp = Math.max(0, Math.sin(t * 15 + vis.phaseSeed));
          rightLegX = -stomp * 0.42;
          leftArmX = -0.35 + Math.sin(t * 18 + vis.phaseSeed) * 0.25;
          rightArmX = -0.35 - Math.sin(t * 18 + vis.phaseSeed) * 0.25;
          bodyRoll = Math.sin(t * 22 + vis.phaseSeed) * 0.1;
        } else if (p.state === "waiting_lift" && isImpatient) {
          rightLegX = -Math.max(0, Math.sin(t * 8 + vis.phaseSeed)) * 0.16;
        } else if (p.state === "inside_room") {
          leftArmX = -0.14;
          rightArmX = -0.14;
        }
        vis.y = baseY + bobY;
      }

      vis.bodyPitch = bodyPitch;
      vis.bodyRoll = bodyRoll;
      vis.headPitch = headPitch;
      vis.headYaw = headYaw;

      // Root & articulated body/head transform hierarchy (zero allocations!)
      _vPos.set(vis.x, vis.y, vis.z);
      _eRot.set(0, vis.rotY, 0);
      _qRot.setFromEuler(_eRot);
      _mRoot.compose(_vPos, _qRot, _unitScale);

      _eRot.set(bodyPitch, 0, bodyRoll);
      _qRot.setFromEuler(_eRot);
      _vPos.set(0, 0, 0);
      _mLocal.compose(_vPos, _qRot, _unitScale);
      _mBody.multiplyMatrices(_mRoot, _mLocal);

      _vPos.set(0, isSeated ? 0.66 : 0.84, 0);
      _eRot.set(headPitch, headYaw, 0);
      _qRot.setFromEuler(_eRot);
      _mLocal.compose(_vPos, _qRot, _unitScale);
      _mHead.multiplyMatrices(_mBody, _mLocal);

      // 1. Contact shadow
      if (showShadow) {
        _vPos.set(0, 0.015, 0);
        _mLocal.compose(_vPos, _shadowQuat, _unitScale);
        _mFinal.multiplyMatrices(_mRoot, _mLocal);
        shadowMesh.setMatrixAt(instanceIdx, _mFinal);
      } else {
        shadowMesh.setMatrixAt(instanceIdx, _mZero);
      }

      // 2. Hit cylinder (for 1-click inspector selection across all 1,000 people)
      _mFinal.multiplyMatrices(_mRoot, composeLocal(0, 0.56, 0, 0, 0, 0));
      hitMesh.setMatrixAt(instanceIdx, _mFinal);

      // 3. Torso & Shoulders
      const shirtHex = isVip ? "#fde047" : p.shirtColor;
      const pantsHex = isVip ? "#ca8a04" : p.pantsColor;
      const headHex = isAngry ? "#ef4444" : isImpatient ? "#fca5a5" : p.skinColor;

      _vPos.set(0, isSeated ? 0.32 : 0.48, isSeated ? -0.02 : 0);
      _qRot.identity();
      _mLocal.compose(_vPos, _qRot, _torsoScale);
      _mFinal.multiplyMatrices(_mBody, _mLocal);
      torsoMesh.setMatrixAt(instanceIdx, _mFinal);
      torsoMesh.setColorAt(instanceIdx, _color.set(shirtHex));

      _vPos.set(0, isSeated ? 0.46 : 0.64, isSeated ? -0.02 : 0);
      _mLocal.compose(_vPos, _qRot, _shoulderScale);
      _mFinal.multiplyMatrices(_mBody, _mLocal);
      shoulderMesh.setMatrixAt(instanceIdx, _mFinal);
      shoulderMesh.setColorAt(instanceIdx, _color.set(shirtHex));

      // 4. Head & Hair cap
      headMesh.setMatrixAt(instanceIdx, _mHead);
      headMesh.setColorAt(instanceIdx, _color.set(headHex));

      if (!isStaff) {
        _vPos.set(0, 0.03, -0.02);
        _mLocal.compose(_vPos, _hairCapQuat, _hairScale);
        _mFinal.multiplyMatrices(_mHead, _mLocal);
        hairMesh.setMatrixAt(instanceIdx, _mFinal);
        hairMesh.setColorAt(instanceIdx, _color.set(vis.hairColor));
      } else {
        hairMesh.setMatrixAt(instanceIdx, _mZero);
      }

      // 5. Expressive cartoon face decal (+Z forward on head)
      _mFinal.multiplyMatrices(_mHead, composeLocal(0, -0.005, 0.158, 0, 0, 0));
      if (isAngry || isImpatient) {
        faceAngryMesh.setMatrixAt(angryCount++, _mFinal);
      } else {
        faceHappyMesh.setMatrixAt(happyCount++, _mFinal);
      }

      // 6. Legs, Shoes, Arms & Hands (seated vs upright/walking!)
      if (isSeated) {
        _vPos.set(-0.075, 0.1, 0.11);
        _vScale.set(0.95, 0.85, 0.95);
        _mLocal.compose(_vPos, _seatedThighQuat, _vScale);
        _mFinal.multiplyMatrices(_mBody, _mLocal);
        leftLegMesh.setMatrixAt(instanceIdx, _mFinal);
        leftLegMesh.setColorAt(instanceIdx, _color.set(pantsHex));

        _vPos.set(0.075, 0.1, 0.11);
        _mLocal.compose(_vPos, _seatedThighQuat, _vScale);
        _mFinal.multiplyMatrices(_mBody, _mLocal);
        rightLegMesh.setMatrixAt(instanceIdx, _mFinal);
        rightLegMesh.setColorAt(instanceIdx, _color.set(pantsHex));

        _mFinal.multiplyMatrices(_mBody, composeLocal(-0.075, -0.1, 0.24, 0, 0, 0));
        leftShoeMesh.setMatrixAt(instanceIdx, _mFinal);
        _mFinal.multiplyMatrices(_mBody, composeLocal(0.075, -0.1, 0.24, 0, 0, 0));
        rightShoeMesh.setMatrixAt(instanceIdx, _mFinal);

        // Left seated arm + hand
        _mPivot.multiplyMatrices(
          _mBody,
          composeLocal(-0.16, 0.35, 0.04, leftArmX + 0.85, 0, leftArmZ),
        );
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.03, 0.12, Math.PI / 2, 0, 0));
        leftArmMesh.setMatrixAt(instanceIdx, _mFinal);
        leftArmMesh.setColorAt(instanceIdx, _color.set(shirtHex));
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.04, 0.25, 0, 0, 0));
        leftHandMesh.setMatrixAt(instanceIdx, _mFinal);
        leftHandMesh.setColorAt(instanceIdx, _color.set(p.skinColor));

        // Right seated arm + hand
        _mPivot.multiplyMatrices(
          _mBody,
          composeLocal(0.16, 0.35, 0.04, rightArmX + 0.85, 0, rightArmZ),
        );
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.03, 0.12, Math.PI / 2, 0, 0));
        rightArmMesh.setMatrixAt(instanceIdx, _mFinal);
        rightArmMesh.setColorAt(instanceIdx, _color.set(shirtHex));
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.04, 0.25, 0, 0, 0));
        rightHandMesh.setMatrixAt(instanceIdx, _mFinal);
        rightHandMesh.setColorAt(instanceIdx, _color.set(p.skinColor));
      } else {
        // Left upright hip-pivoted leg + shoe
        _mPivot.multiplyMatrices(_mBody, composeLocal(-0.075, 0.34, 0, leftLegX, 0, 0));
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.15, 0, 0, 0, 0));
        leftLegMesh.setMatrixAt(instanceIdx, _mFinal);
        leftLegMesh.setColorAt(instanceIdx, _color.set(pantsHex));
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.307, 0.03, 0, 0, 0));
        leftShoeMesh.setMatrixAt(instanceIdx, _mFinal);

        // Right upright hip-pivoted leg + shoe
        _mPivot.multiplyMatrices(_mBody, composeLocal(0.075, 0.34, 0, rightLegX, 0, 0));
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.15, 0, 0, 0, 0));
        rightLegMesh.setMatrixAt(instanceIdx, _mFinal);
        rightLegMesh.setColorAt(instanceIdx, _color.set(pantsHex));
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.307, 0.03, 0, 0, 0));
        rightShoeMesh.setMatrixAt(instanceIdx, _mFinal);

        // Left shoulder-pivoted arm + hand
        _mPivot.multiplyMatrices(_mBody, composeLocal(-0.19, 0.64, 0, leftArmX, 0, leftArmZ));
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.1, 0, 0, 0, 0));
        leftArmMesh.setMatrixAt(instanceIdx, _mFinal);
        leftArmMesh.setColorAt(instanceIdx, _color.set(shirtHex));
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.24, 0.01, 0, 0, 0));
        leftHandMesh.setMatrixAt(instanceIdx, _mFinal);
        leftHandMesh.setColorAt(instanceIdx, _color.set(p.skinColor));

        // Right shoulder-pivoted arm + hand
        _mPivot.multiplyMatrices(_mBody, composeLocal(0.19, 0.64, 0, rightArmX, 0, rightArmZ));
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.1, 0, 0, 0, 0));
        rightArmMesh.setMatrixAt(instanceIdx, _mFinal);
        rightArmMesh.setColorAt(instanceIdx, _color.set(shirtHex));
        _mFinal.multiplyMatrices(_mPivot, composeLocal(0, -0.24, 0.01, 0, 0, 0));
        rightHandMesh.setMatrixAt(instanceIdx, _mFinal);
        rightHandMesh.setColorAt(instanceIdx, _color.set(p.skinColor));
      }

      // 7. Instanced briefcase (workers) / shopping bag (shoppers)
      if ((p.role === "worker" || p.role === "shopper") && !isVip) {
        const bx = isSeated && p.role === "worker" ? 0.24 : 0.21;
        const by = isSeated && p.role === "worker" ? -0.06 : 0.34;
        const bz = isSeated && p.role === "worker" ? -0.02 : 0.04;
        _mFinal.multiplyMatrices(_mBody, composeLocal(bx, by, bz, 0, 0, 0));
        accessoryMesh.setMatrixAt(instanceIdx, _mFinal);
        accessoryMesh.setColorAt(
          instanceIdx,
          _color.set(p.role === "worker" ? "#78350f" : "#f472b6"),
        );
      } else {
        accessoryMesh.setMatrixAt(instanceIdx, _mZero);
      }

      // Track special overlays (selected, VIP, staff, or speech bubble candidates)
      const bubbleKind: SpecialOverlayEntry["bubbleKind"] =
        p.rejectedByFullTimer > 0
          ? "full"
          : isAngry
            ? "angry"
            : isImpatient
              ? "wait"
              : null;
      if (isSelected || isVip || isStaff) {
        nextSpecials.push({
          id: p.id,
          role: p.role,
          isVip,
          isSelected,
          bubbleKind,
          isAngry,
        });
      } else if (bubbleKind) {
        bubbleCandidates.push({
          entry: {
            id: p.id,
            role: p.role,
            isVip: false,
            isSelected: false,
            bubbleKind,
            isAngry,
          },
          score: (bubbleKind === "full" ? 200 : bubbleKind === "angry" ? 100 : 0) + p.stress,
        });
      }

      visIds.push(p.id);
      instanceIdx++;
    }

    // Add top highest-stress speech bubbles up to MAX_SPEECH_BUBBLES so UI stays crisp at 1,000 people
    if (bubbleCandidates.length > 0) {
      bubbleCandidates.sort((a, b) => b.score - a.score);
      const limit = Math.min(MAX_SPEECH_BUBBLES, bubbleCandidates.length);
      for (let i = 0; i < limit; i++) {
        nextSpecials.push(bubbleCandidates[i].entry);
      }
    }

    // Update InstancedMesh counts & GPU upload flags (16 draw calls total!)
    const allMainMeshes = [
      shadowMesh,
      torsoMesh,
      shoulderMesh,
      headMesh,
      hairMesh,
      leftLegMesh,
      rightLegMesh,
      leftShoeMesh,
      rightShoeMesh,
      leftArmMesh,
      rightArmMesh,
      leftHandMesh,
      rightHandMesh,
      accessoryMesh,
      hitMesh,
    ];
    for (let i = 0; i < allMainMeshes.length; i++) {
      const mesh = allMainMeshes[i];
      mesh.count = instanceIdx;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    faceHappyMesh.count = happyCount;
    faceHappyMesh.instanceMatrix.needsUpdate = true;
    faceAngryMesh.count = angryCount;
    faceAngryMesh.instanceMatrix.needsUpdate = true;

    // Periodically prune departed person entries from visual interpolation cache
    if (frameId % 120 === 0) {
      for (const [id, v] of visMap) {
        if (frameId - v.lastFrame > 120) visMap.delete(id);
      }
    }

    // Sync lightweight special overlays ONLY when the set/status actually changes (check every 4 frames)
    if (frameId % 4 === 0) {
      let key = "";
      for (let i = 0; i < nextSpecials.length; i++) {
        const s = nextSpecials[i];
        key += `${s.id}:${s.isSelected ? 1 : 0}:${s.bubbleKind ?? ""}:${s.isAngry ? 1 : 0}|`;
      }
      if (key !== specialKeyRef.current) {
        specialKeyRef.current = key;
        setSpecialOverlays(nextSpecials);
      }
    }
  });

  const visibleCars = useMemo(() => {
    if (!cutawayEnabled) return cars;
    return cars.filter((c) => {
      if (c.state === "parked") return c.parkedFloor <= activeFloor;
      return c.y <= floorToWorldY(activeFloor) + 1.2;
    });
  }, [cars, cutawayEnabled, activeFloor]);

  return (
    <group>
      {/* 16 GPU InstancedMesh buffers render up to 1,200 articulated cartoon people in ~16 draw calls! */}
      <instancedMesh
        ref={shadowMeshRef}
        args={[CONTACT_SHADOW_GEOM, CONTACT_SHADOW_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={torsoMeshRef}
        args={[TORSO_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={shoulderMeshRef}
        args={[SHOULDER_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={headMeshRef}
        args={[HEAD_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={hairMeshRef}
        args={[HAIR_CAP_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={faceHappyMeshRef}
        args={[FACE_DECAL_GEOM, faceHappyMat, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={faceAngryMeshRef}
        args={[FACE_DECAL_GEOM, faceAngryMat, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={leftLegMeshRef}
        args={[LEG_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={rightLegMeshRef}
        args={[LEG_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={leftShoeMeshRef}
        args={[SHOE_GEOM, INSTANCED_SHOE_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={rightShoeMeshRef}
        args={[SHOE_GEOM, INSTANCED_SHOE_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={leftArmMeshRef}
        args={[WALK_ARM_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={rightArmMeshRef}
        args={[WALK_ARM_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={leftHandMeshRef}
        args={[HAND_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={rightHandMeshRef}
        args={[HAND_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={accessoryMeshRef}
        args={[BRIEFCASE_GEOM, INSTANCED_TOON_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={hitMeshRef}
        args={[HIT_CYL_GEOM, HIT_MAT, MAX_CROWD_INSTANCES]}
        frustumCulled={false}
        onPointerDown={handleHitPointerDown}
        onPointerUp={handleHitPointerUp}
      />

      {/* Lightweight overlays ONLY for selected person, VIPs, staff headgear/gear, and top 20 angry/full bubbles */}
      {specialOverlays.map((entry) => (
        <SpecialHeroOverlay
          key={entry.id}
          entry={entry}
          visualStateMapRef={visualStateMapRef}
          fullBubbleTex={fullBubbleTex}
          angryBubbleTex={angryBubbleTex}
          waitBubbleTex={waitBubbleTex}
        />
      ))}

      {visibleCars.map((car) => (
        <CarMesh key={car.id} car={car} carsByIdRef={carsByIdRef} nightGlow={nightGlow} />
      ))}
    </group>
  );
}
