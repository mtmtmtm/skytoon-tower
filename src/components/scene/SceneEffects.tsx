"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Edges } from "@react-three/drei";
import { colToWorldX, floorToWorldY, rowToWorldZ } from "@/game/constants";
import type { VisualEffectEvent } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import {
  INK_OUTLINE_COLOR,
  getBadgeTexture,
  getToonGradientMap,
  getToonMaterial,
} from "./CartoonMaterials";

const EFFECT_DURATION_SEC = 1.1;
const EFFECT_DURATION_MS = EFFECT_DURATION_SEC * 1000;
/** The underground treasure celebration lingers a little longer than standard bursts. */
const TREASURE_DURATION_MS = 2600;

function getEffectDurationMs(kind: VisualEffectEvent["kind"]): number {
  return kind === "treasure" ? TREASURE_DURATION_MS : EFFECT_DURATION_MS;
}

// Shared geometries to avoid per-effect GPU allocations
const PUFF_GEOM = new THREE.DodecahedronGeometry(0.28, 0);
const BURST_RING_GEOM = new THREE.TorusGeometry(0.65, 0.07, 8, 24);
const INNER_RING_GEOM = new THREE.RingGeometry(0.32, 0.56, 20);

const PUFF_DIRECTIONS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i / 8) * Math.PI * 2 + (i % 2) * 0.18;
  return {
    dx: Math.cos(angle),
    dz: Math.sin(angle),
    speed: 0.85 + (i % 3) * 0.24,
    rise: 0.65 + (i % 2) * 0.45,
    baseScale: 0.78 + (i % 3) * 0.18,
  };
});

// Shared particle geometries for themed SimTower bursts (fire / clean / metro / wedding)
const EMBER_GEOM = new THREE.OctahedronGeometry(0.11, 0);
const SPARKLE_GEOM = new THREE.OctahedronGeometry(0.09, 0);
const GOLD_SPARK_COLORS = ["#fde047", "#fbbf24", "#fffbeb", "#f59e0b"] as const;
const BADGE_BACK_GEOM = new THREE.PlaneGeometry(1.52, 0.58);
const BADGE_RULE_GEOM = new THREE.BoxGeometry(1.22, 0.03, 0.02);
const BADGE_BACK_MAT = new THREE.MeshBasicMaterial({
  color: "#0f172a",
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
});
const BADGE_RULE_MAT = new THREE.MeshBasicMaterial({ color: "#fde047", toneMapped: false });
const HELI_POD = new THREE.BoxGeometry(0.7, 0.2, 0.3);
const HELI_TAIL = new THREE.BoxGeometry(0.58, 0.05, 0.05);
const ROTOR_BLADE = new THREE.BoxGeometry(1.5, 0.02, 0.055);
const DROP_GEOM = new THREE.SphereGeometry(0.05, 6, 5);
const WASH_GEOM = new THREE.RingGeometry(0.38, 0.68, 22);
const HELI_BODY_MAT = new THREE.MeshStandardMaterial({ color: "#dc2626", emissive: "#7f1d1d", emissiveIntensity: 0.3 });
const HELI_ROTOR_MAT = new THREE.MeshStandardMaterial({ color: "#0f172a", metalness: 0.45, roughness: 0.35 });
const DROP_MAT = new THREE.MeshBasicMaterial({
  color: "#7dd3fc",
  transparent: true,
  opacity: 0.8,
  depthWrite: false,
});
const STAR_BURST_COUNT = 16;
const STREAK_GEOM = new THREE.BoxGeometry(0.42, 0.05, 0.05);
const CONFETTI_GEOM = new THREE.BoxGeometry(0.12, 0.02, 0.08);

type ThemedKind = "fire" | "clean" | "metro" | "wedding";

interface ThemedBurstConfig {
  geom: THREE.BufferGeometry;
  colors: readonly string[];
  ringColor: string;
  badgeBg: string;
  badgeFg: string;
  badgeRim: string;
  defaultLabel: string;
  /** upward drift (world units over the effect) */
  rise: number;
  /** radial spread (world units over the effect) */
  spread: number;
  /** gravity pull applied late in the effect (confetti falls) */
  fall: number;
  spin: number;
}

const THEMED_BURSTS: Record<ThemedKind, ThemedBurstConfig> = {
  fire: {
    geom: EMBER_GEOM,
    colors: ["#ef4444", "#f97316", "#facc15", "#dc2626"],
    ringColor: "#f97316",
    badgeBg: "#dc2626",
    badgeFg: "#ffffff",
    badgeRim: "#fef08a",
    defaultLabel: "FIRE!",
    rise: 2.1,
    spread: 0.85,
    fall: 0,
    spin: 6,
  },
  clean: {
    geom: SPARKLE_GEOM,
    colors: ["#67e8f9", "#34d399", "#ffffff", "#a5f3fc"],
    ringColor: "#5eead4",
    badgeBg: "#10b981",
    badgeFg: "#ffffff",
    badgeRim: "#cffafe",
    defaultLabel: "CLEAN!",
    rise: 1.2,
    spread: 1.25,
    fall: 0,
    spin: 9,
  },
  metro: {
    geom: STREAK_GEOM,
    colors: ["#38bdf8", "#7dd3fc", "#e0f2fe", "#0ea5e9"],
    ringColor: "#38bdf8",
    badgeBg: "#1d4ed8",
    badgeFg: "#ffffff",
    badgeRim: "#93c5fd",
    defaultLabel: "METRO",
    rise: 0.35,
    spread: 1.9,
    fall: 0,
    spin: 0,
  },
  wedding: {
    geom: CONFETTI_GEOM,
    colors: ["#f472b6", "#fde047", "#fbcfe8", "#facc15", "#ffffff"],
    ringColor: "#f9a8d4",
    badgeBg: "#ec4899",
    badgeFg: "#ffffff",
    badgeRim: "#fde047",
    defaultLabel: "WEDDING!",
    rise: 2.3,
    spread: 1.4,
    fall: 1.9,
    spin: 11,
  },
};

const THEMED_PARTICLES = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.21;
  return {
    dx: Math.cos(angle),
    dz: Math.sin(angle),
    speed: 0.6 + ((i * 7) % 5) * 0.12,
    rise: 0.55 + ((i * 5) % 4) * 0.2,
    phase: i * 0.83,
  };
});

function isThemedKind(kind: VisualEffectEvent["kind"]): kind is ThemedKind {
  return kind === "fire" || kind === "clean" || kind === "metro" || kind === "wedding";
}

interface ActiveEffect {
  event: VisualEffectEvent;
  spawnedAt: number;
}

const DustPuffEffect = React.memo(function DustPuffEffect({
  event,
  spawnedAt,
}: ActiveEffect) {
  const gradMap = useMemo(() => getToonGradientMap(), []);
  const puffRefs = useRef<Array<THREE.Mesh | null>>([]);
  const puffMatRefs = useRef<Array<THREE.Material | null>>([]);
  const ringRef = useRef<THREE.Mesh | null>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  const isDemolish = event.kind === "demolish";
  const wx = colToWorldX(event.col);
  const wy = floorToWorldY(event.floor) + 0.22;
  const wz = rowToWorldZ(event.row);

  useFrame(() => {
    const progress = Math.min(1, Math.max(0, (performance.now() - spawnedAt) / EFFECT_DURATION_MS));
    const easeOut = 1 - Math.pow(1 - progress, 3);
    const fade = Math.max(0, 1 - Math.pow(progress, 1.8));
    // Pop up quickly then shrink gently
    const scaleEnvelope =
      progress < 0.22 ? progress / 0.22 : Math.max(0.01, 1 - (progress - 0.22) / 0.78);

    for (let i = 0; i < PUFF_DIRECTIONS.length; i++) {
      const mesh = puffRefs.current[i];
      const mat = puffMatRefs.current[i];
      const dir = PUFF_DIRECTIONS[i];
      if (mesh) {
        const radius = 0.18 + easeOut * 1.35 * dir.speed;
        mesh.position.set(dir.dx * radius, 0.12 + easeOut * dir.rise, dir.dz * radius);
        const twinkle = isDemolish ? 1 : 0.4 + Math.abs(Math.sin(progress * 28 + i * 1.7)) * 0.95;
        const s = dir.baseScale * scaleEnvelope * (isDemolish ? 1.15 : 0.8) * twinkle;
        mesh.scale.setScalar(Math.max(0.01, s));
        mesh.rotation.y = progress * (isDemolish ? 3.5 : 9) + i;
      }
      if (mat) {
        mat.opacity = fade * 0.92;
      }
    }

    if (ringRef.current && ringMatRef.current) {
      const rs = 0.35 + easeOut * 1.65;
      ringRef.current.scale.set(rs, rs, 1);
      ringMatRef.current.opacity = fade * 0.72;
    }
  });

  return (
    <group position={[wx, wy, wz]}>
      {PUFF_DIRECTIONS.map((_, idx) =>
        isDemolish ? (
          <mesh
            key={idx}
            ref={(el) => {
              puffRefs.current[idx] = el;
            }}
            geometry={PUFF_GEOM}
          >
            <meshToonMaterial
              ref={(el) => {
                puffMatRefs.current[idx] = el;
              }}
              color={idx % 2 === 0 ? "#e2e8f0" : "#fed7aa"}
              gradientMap={gradMap}
              transparent
              opacity={0.9}
              depthWrite={false}
            />
          </mesh>
        ) : (
          <mesh
            key={idx}
            ref={(el) => {
              puffRefs.current[idx] = el;
            }}
            geometry={SPARKLE_GEOM}
          >
            <meshBasicMaterial
              ref={(el) => {
                puffMatRefs.current[idx] = el;
              }}
              color={GOLD_SPARK_COLORS[idx % GOLD_SPARK_COLORS.length]}
              transparent
              opacity={0.95}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
        ),
      )}
      <mesh ref={ringRef} geometry={INNER_RING_GEOM} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <meshBasicMaterial
          ref={ringMatRef}
          color={isDemolish ? "#fb923c" : "#fbbf24"}
          transparent
          opacity={0.7}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
});

const FloatingBadgeEffect = React.memo(function FloatingBadgeEffect({
  event,
  spawnedAt,
}: ActiveEffect) {
  const badgeRigRef = useRef<THREE.Group | null>(null);
  const spriteMatRef = useRef<THREE.SpriteMaterial | null>(null);
  const vipRingRef = useRef<THREE.Mesh | null>(null);
  const vipRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const sparkRefs = useRef<Array<THREE.Mesh | null>>([]);
  const isVip = event.kind === "vip";
  const label = event.label ?? (isVip ? "VIP!" : "+$");
  const sparkMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: isVip ? "#fde047" : "#fbbf24",
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [isVip],
  );
  useEffect(() => () => sparkMat.dispose(), [sparkMat]);

  const tex = useMemo(
    () =>
      getBadgeTexture(
        label,
        isVip ? "#f59e0b" : "#10b981",
        "#ffffff",
        isVip ? "#fef08a" : "#d1fae5",
      ),
    [label, isVip],
  );

  const wx = colToWorldX(event.col);
  const wy = floorToWorldY(event.floor) + 1.05;
  const wz = rowToWorldZ(event.row);

  useFrame(() => {
    const progress = Math.min(1, Math.max(0, (performance.now() - spawnedAt) / EFFECT_DURATION_MS));
    const easeOut = 1 - Math.pow(1 - progress, 3);
    const fade = progress < 0.62 ? 1 : Math.max(0, 1 - (progress - 0.62) / 0.38);
    const pop = progress < 0.16 ? 0.4 + (progress / 0.16) * 0.72 : 1.12 - Math.min(0.12, (progress - 0.16) * 0.4);

    if (badgeRigRef.current) {
      badgeRigRef.current.position.y = easeOut * 1.85;
      badgeRigRef.current.scale.set(pop, pop, 1);
    }
    if (spriteMatRef.current) {
      spriteMatRef.current.opacity = fade;
    }
    sparkMat.opacity = fade;
    for (let i = 0; i < 6; i++) {
      const mesh = sparkRefs.current[i];
      if (!mesh) continue;
      const ang = progress * 9 + i * 1.05;
      const radius = 0.55 + (i % 3) * 0.12;
      mesh.position.set(Math.cos(ang) * radius, Math.sin(progress * 14 + i) * 0.16, Math.sin(ang) * radius * 0.35);
      mesh.scale.setScalar(0.45 + Math.abs(Math.sin(progress * 22 + i)) * 0.85);
    }
    if (isVip && vipRingRef.current && vipRingMatRef.current) {
      const rs = 0.4 + easeOut * 1.85;
      vipRingRef.current.scale.set(rs, rs, 1);
      vipRingMatRef.current.opacity = Math.max(0, 1 - progress) * 0.85;
    }
  });

  if (!tex) return null;

  return (
    <group position={[wx, wy, wz]}>
      <group ref={badgeRigRef}>
        <mesh geometry={BADGE_BACK_GEOM} material={BADGE_BACK_MAT} position={[0, 0, -0.02]} />
        <mesh geometry={BADGE_RULE_GEOM} material={BADGE_RULE_MAT} position={[0, 0.26, 0.01]} />
        <sprite scale={[1.42, 0.64, 1]}>
          <spriteMaterial ref={spriteMatRef} map={tex} transparent depthTest={false} />
        </sprite>
        {Array.from({ length: 6 }, (_, idx) => (
          <mesh
            key={`spark-${idx}`}
            ref={(el) => {
              sparkRefs.current[idx] = el;
            }}
            geometry={SPARKLE_GEOM}
            material={sparkMat}
          />
        ))}
      </group>
      {isVip && (
        <mesh
          ref={vipRingRef}
          geometry={BURST_RING_GEOM}
          rotation={[Math.PI / 2, 0, 0]}
          position={[0, -0.75, 0]}
        >
          <meshBasicMaterial
            ref={vipRingMatRef}
            color="#fde047"
            transparent
            opacity={0.85}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
});

const FullBurstRingEffect = React.memo(function FullBurstRingEffect({
  event,
  spawnedAt,
}: ActiveEffect) {
  const outerRingRef = useRef<THREE.Mesh | null>(null);
  const outerMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const innerRingRef = useRef<THREE.Mesh | null>(null);
  const innerMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  const wx = colToWorldX(event.col);
  const wy = floorToWorldY(event.floor) + 0.35;
  const wz = rowToWorldZ(event.row);

  useFrame(() => {
    const progress = Math.min(1, Math.max(0, (performance.now() - spawnedAt) / EFFECT_DURATION_MS));
    const easeOut = 1 - Math.pow(1 - progress, 2.5);
    const pulse = 0.72 + Math.sin(progress * Math.PI * 6) * 0.28;
    const fade = Math.max(0, 1 - progress);

    if (outerRingRef.current && outerMatRef.current) {
      const s = 0.55 + easeOut * 1.75;
      outerRingRef.current.scale.set(s, s, 1);
      outerRingRef.current.position.y = easeOut * 0.45;
      outerMatRef.current.opacity = fade * pulse;
    }
    if (innerRingRef.current && innerMatRef.current) {
      const s = 0.4 + easeOut * 1.35;
      innerRingRef.current.scale.set(s, s, 1);
      innerMatRef.current.opacity = fade * 0.55;
    }
  });

  return (
    <group position={[wx, wy, wz]}>
      <mesh ref={outerRingRef} geometry={BURST_RING_GEOM} rotation={[Math.PI / 2, 0, 0]}>
        <meshBasicMaterial
          ref={outerMatRef}
          color="#ef4444"
          transparent
          opacity={0.9}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={innerRingRef} geometry={INNER_RING_GEOM} rotation={[-Math.PI / 2, 0, 0]}>
        <meshBasicMaterial
          ref={innerMatRef}
          color="#fca5a5"
          transparent
          opacity={0.55}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
});

const ThemedBurstEffect = React.memo(function ThemedBurstEffect({
  event,
  spawnedAt,
}: ActiveEffect) {
  const kind = event.kind as ThemedKind;
  const cfg = THEMED_BURSTS[kind];
  const particleRefs = useRef<Array<THREE.Mesh | null>>([]);
  const particleMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const ringRef = useRef<THREE.Mesh | null>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const spriteRigRef = useRef<THREE.Group | null>(null);
  const spriteMatRef = useRef<THREE.SpriteMaterial | null>(null);
  const heliRef = useRef<THREE.Group | null>(null);
  const rotorRef = useRef<THREE.Group | null>(null);
  const dropRefs = useRef<Array<THREE.Mesh | null>>([]);
  const washRef = useRef<THREE.Mesh | null>(null);
  const washMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  const label = event.label ?? cfg.defaultLabel;
  const isHeliWash = kind === "clean" && label.toUpperCase().includes("EXTING");
  const tex = useMemo(
    () => getBadgeTexture(label, cfg.badgeBg, cfg.badgeFg, cfg.badgeRim),
    [label, cfg],
  );

  const wx = colToWorldX(event.col);
  const wy = floorToWorldY(event.floor) + 0.3;
  const wz = rowToWorldZ(event.row);

  useFrame(() => {
    const progress = Math.min(1, Math.max(0, (performance.now() - spawnedAt) / EFFECT_DURATION_MS));
    const easeOut = 1 - Math.pow(1 - progress, 3);
    const fade = progress < 0.55 ? 1 : Math.max(0, 1 - (progress - 0.55) / 0.45);
    const pop = progress < 0.18 ? progress / 0.18 : 1;

    for (let i = 0; i < THEMED_PARTICLES.length; i++) {
      const mesh = particleRefs.current[i];
      const p = THEMED_PARTICLES[i];
      if (mesh) {
        const r = 0.12 + easeOut * cfg.spread * p.speed;
        const y = easeOut * cfg.rise * p.rise - progress * progress * cfg.fall;
        mesh.position.set(p.dx * r, Math.max(-0.1, y), p.dz * r);
        if (kind === "metro") {
          // Electric streaks point outward along their burst direction
          mesh.rotation.set(0, -Math.atan2(p.dz, p.dx), 0);
          mesh.scale.set(0.4 + easeOut * 1.4, 1, 1);
        } else {
          mesh.rotation.set(progress * cfg.spin + p.phase, progress * cfg.spin * 0.7, p.phase);
          const twinkle =
            kind === "clean" ? 0.6 + Math.abs(Math.sin(progress * 22 + p.phase)) * 0.7 : 1;
          const flicker = kind === "fire" ? 1.15 - progress * 0.6 : 1;
          mesh.scale.setScalar(Math.max(0.01, pop * twinkle * flicker));
        }
      }
      const mat = particleMatRefs.current[i];
      if (mat) mat.opacity = fade * 0.95;
    }

    if (ringRef.current && ringMatRef.current) {
      const rs = 0.4 + easeOut * (kind === "metro" ? 2.4 : 1.8);
      ringRef.current.scale.set(rs, rs, 1);
      ringMatRef.current.opacity = Math.max(0, 1 - progress) * 0.8;
    }
    if (spriteRigRef.current) {
      const s = 0.4 + pop * 0.72;
      spriteRigRef.current.position.y = 0.85 + easeOut * 1.25;
      spriteRigRef.current.scale.setScalar(s);
    }
    if (spriteMatRef.current) spriteMatRef.current.opacity = fade;

    if (isHeliWash) {
      const approach = Math.min(1, progress / 0.34);
      const ease = 1 - Math.pow(1 - approach, 3);
      if (heliRef.current) {
        heliRef.current.position.set(2.5 * (1 - ease) - 0.1, 2.2 - ease * 0.4, 0);
        heliRef.current.rotation.z = (1 - ease) * 0.28;
      }
      if (rotorRef.current) rotorRef.current.rotation.y = progress * 46;
      for (let i = 0; i < 8; i++) {
        const drop = dropRefs.current[i];
        if (!drop) continue;
        const start = 0.2 + (i % 4) * 0.045;
        const u = Math.min(1, Math.max(0, (progress - start) / 0.42));
        drop.visible = u > 0 && u < 0.98;
        drop.position.set(0.2 - u * 1.05, 1.85 * (1 - u) + Math.sin(u * Math.PI) * 0.42, (i - 3.5) * 0.09);
      }
      if (washRef.current && washMatRef.current) {
        const wp = Math.min(1, Math.max(0, (progress - 0.28) / 0.62));
        const rs = 0.35 + wp * 2.5;
        washRef.current.scale.set(rs, rs, 1);
        washMatRef.current.opacity = wp > 0 ? (1 - wp) * 0.6 : 0;
      }
    }
  });

  return (
    <group position={[wx, wy, wz]}>
      {THEMED_PARTICLES.map((_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            particleRefs.current[idx] = el;
          }}
          geometry={cfg.geom}
        >
          <meshBasicMaterial
            ref={(el) => {
              particleMatRefs.current[idx] = el;
            }}
            color={cfg.colors[idx % cfg.colors.length]}
            transparent
            opacity={0.95}
            depthWrite={false}
          />
        </mesh>
      ))}
      <mesh ref={ringRef} geometry={BURST_RING_GEOM} rotation={[Math.PI / 2, 0, 0]}>
        <meshBasicMaterial
          ref={ringMatRef}
          color={cfg.ringColor}
          transparent
          opacity={0.8}
          depthWrite={false}
        />
      </mesh>
      {tex && (
        <group ref={spriteRigRef} position={[0, 0.85, 0]}>
          <mesh geometry={BADGE_BACK_GEOM} material={BADGE_BACK_MAT} position={[0, 0, -0.02]} />
          <mesh geometry={BADGE_RULE_GEOM} material={BADGE_RULE_MAT} position={[0, 0.26, 0.01]} />
          <sprite scale={[1.42, 0.64, 1]}>
            <spriteMaterial ref={spriteMatRef} map={tex} transparent depthTest={false} />
          </sprite>
        </group>
      )}
      {isHeliWash && (
        <>
          <group ref={heliRef} position={[2.4, 2.2, 0]}>
            <mesh geometry={HELI_POD} material={HELI_BODY_MAT} />
            <mesh geometry={HELI_TAIL} material={HELI_BODY_MAT} position={[-0.58, 0.04, 0]} />
            <group ref={rotorRef} position={[0, 0.18, 0]}>
              <mesh geometry={ROTOR_BLADE} material={HELI_ROTOR_MAT} />
              <mesh geometry={ROTOR_BLADE} material={HELI_ROTOR_MAT} rotation={[0, Math.PI / 2, 0]} />
            </group>
          </group>
          {Array.from({ length: 8 }, (_, idx) => (
            <mesh
              key={`drop-${idx}`}
              ref={(el) => {
                dropRefs.current[idx] = el;
              }}
              geometry={DROP_GEOM}
              material={DROP_MAT}
              visible={false}
            />
          ))}
          <mesh ref={washRef} geometry={WASH_GEOM} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
            <meshBasicMaterial
              ref={washMatRef}
              color="#7dd3fc"
              transparent
              opacity={0}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </>
      )}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Underground Golden Treasure Chest burst ("+$25,000 TREASURE!")
// ---------------------------------------------------------------------------

const COIN_GEOM = new THREE.CylinderGeometry(0.16, 0.16, 0.045, 14);
const CHEST_BODY_GEOM = new THREE.BoxGeometry(0.78, 0.42, 0.52);
const CHEST_LID_GEOM = new THREE.BoxGeometry(0.8, 0.16, 0.54);
const CHEST_BAND_GEOM = new THREE.BoxGeometry(0.09, 0.44, 0.55);
const CHEST_LOCK_GEOM = new THREE.BoxGeometry(0.14, 0.16, 0.06);
const TREASURE_RING_GEOM = new THREE.TorusGeometry(0.75, 0.08, 8, 32);
const GLOW_BEAM_GEOM = new THREE.CylinderGeometry(0.32, 0.55, 2.4, 16, 1, true);

const TREASURE_COINS = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * Math.PI * 2 + (i % 3) * 0.17;
  return {
    dx: Math.cos(angle),
    dz: Math.sin(angle),
    speed: 0.7 + ((i * 7) % 5) * 0.14,
    up: 3.2 + ((i * 5) % 4) * 0.55,
    spin: 9 + (i % 4) * 3,
    tilt: (i % 5) * 0.4,
  };
});

const COIN_MAT_PROPS = {
  color: "#facc15",
  emissive: "#f59e0b",
  emissiveIntensity: 0.75,
  metalness: 0.55,
  roughness: 0.3,
} as const;

const wideBadgeCache = new Map<string, THREE.CanvasTexture>();

/** Wide cached celebratory badge texture for long labels like "+$25,000 TREASURE!". */
function getWideBadgeTexture(
  text: string,
  bgColor: string,
  textColor: string,
  borderColor: string,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const key = `${text}|${bgColor}|${textColor}|${borderColor}`;
  const cached = wideBadgeCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 448;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const x = 6;
  const y = 6;
  const w = 436;
  const h = 84;
  const r = 30;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, "#fde047");
  grad.addColorStop(1, bgColor);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = borderColor;
  ctx.stroke();
  let fontSize = 44;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  while (ctx.measureText(text).width > w - 36 && fontSize > 22) {
    fontSize -= 2;
    ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#78350f";
  ctx.strokeText(text, x + w / 2, y + h / 2 + 2);
  ctx.fillStyle = textColor;
  ctx.fillText(text, x + w / 2, y + h / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  wideBadgeCache.set(key, tex);
  return tex;
}

const TreasureBurstEffect = React.memo(function TreasureBurstEffect({
  event,
  spawnedAt,
}: ActiveEffect) {
  const coinRefs = useRef<Array<THREE.Mesh | null>>([]);
  // One coin material per burst (shared by all coins) so the whole fountain can fade together
  const coinMat = useMemo(
    () => new THREE.MeshStandardMaterial({ ...COIN_MAT_PROPS, transparent: true }),
    [],
  );
  useEffect(() => () => coinMat.dispose(), [coinMat]);
  const sparkRefs = useRef<Array<THREE.Mesh | null>>([]);
  const sparkMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#fde047",
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => sparkMat.dispose(), [sparkMat]);
  const ringRef = useRef<THREE.Mesh | null>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const ring2Ref = useRef<THREE.Mesh | null>(null);
  const ring2MatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const beamMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const chestRef = useRef<THREE.Group | null>(null);
  const lidRef = useRef<THREE.Group | null>(null);
  const spriteRef = useRef<THREE.Sprite | null>(null);
  const spriteMatRef = useRef<THREE.SpriteMaterial | null>(null);

  const label = event.label ?? "+$25,000 TREASURE!";
  const tex = useMemo(
    () => getWideBadgeTexture(label, "#f59e0b", "#ffffff", "#fff7ed"),
    [label],
  );

  const wx = colToWorldX(event.col);
  const wy = floorToWorldY(event.floor) + 0.2;
  const wz = rowToWorldZ(event.row);

  useFrame(() => {
    const progress = Math.min(1, Math.max(0, (performance.now() - spawnedAt) / TREASURE_DURATION_MS));
    const fade = progress < 0.7 ? 1 : Math.max(0, 1 - (progress - 0.7) / 0.3);

    // Chest pops up, wobbles, then the lid flips open at ~12%
    if (chestRef.current) {
      const pop = Math.min(1, progress / 0.1);
      const wobble = progress < 0.25 ? Math.sin(progress * 60) * 0.08 * (1 - progress / 0.25) : 0;
      const shrink = progress > 0.85 ? (1 - progress) / 0.15 : 1;
      chestRef.current.scale.setScalar(Math.max(0.01, pop * (1 + wobble) * shrink));
      chestRef.current.rotation.z = wobble;
    }
    if (lidRef.current) {
      const open = Math.min(1, Math.max(0, (progress - 0.1) / 0.08));
      lidRef.current.rotation.x = -open * 1.9;
    }

    // Coins fountain out of the chest with a gravity arc & spin
    const coinT = Math.max(0, progress - 0.12) / 0.88;
    for (let i = 0; i < TREASURE_COINS.length; i++) {
      const mesh = coinRefs.current[i];
      if (!mesh) continue;
      const c = TREASURE_COINS[i];
      const tSec = coinT * 1.6;
      const r = 0.05 + tSec * c.speed * 1.25;
      const y = 0.45 + c.up * tSec - 4.4 * tSec * tSec;
      mesh.visible = progress > 0.12;
      mesh.position.set(c.dx * r, Math.max(0.08, y), c.dz * r);
      mesh.rotation.set(Math.PI / 2 + c.tilt, 0, progress * c.spin);
    }
    coinMat.opacity = fade;
    sparkMat.opacity = fade;
    for (let i = 0; i < 12; i++) {
      const mesh = sparkRefs.current[i];
      if (!mesh) continue;
      const ang = (i / 12) * Math.PI * 2 + progress * 5;
      const radius = 0.25 + progress * 1.35;
      mesh.position.set(Math.cos(ang) * radius, 0.45 + progress * 2.4 + Math.sin(progress * 18 + i) * 0.12, Math.sin(ang) * radius);
      mesh.scale.setScalar(0.35 + Math.abs(Math.sin(progress * 24 + i)) * 1.05);
      mesh.visible = progress > 0.08;
    }

    // Golden expanding shockwave rings
    if (ringRef.current && ringMatRef.current) {
      const p = Math.min(1, Math.max(0, (progress - 0.1) / 0.5));
      const rs = 0.3 + (1 - Math.pow(1 - p, 3)) * 2.6;
      ringRef.current.scale.set(rs, rs, 1);
      ringMatRef.current.opacity = p > 0 ? (1 - p) * 0.9 : 0;
    }
    if (ring2Ref.current && ring2MatRef.current) {
      const p = Math.min(1, Math.max(0, (progress - 0.22) / 0.5));
      const rs = 0.3 + (1 - Math.pow(1 - p, 3)) * 1.9;
      ring2Ref.current.scale.set(rs, rs, 1);
      ring2MatRef.current.opacity = p > 0 ? (1 - p) * 0.75 : 0;
    }
    if (beamMatRef.current) {
      const p = Math.min(1, Math.max(0, (progress - 0.1) / 0.2));
      beamMatRef.current.opacity = p * fade * (0.32 + Math.sin(progress * 40) * 0.06);
    }

    if (spriteRef.current) {
      const p = Math.min(1, Math.max(0, (progress - 0.14) / 0.14));
      const pop = p < 1 ? 0.4 + p * 0.75 : 1.15 - Math.min(0.15, (progress - 0.28) * 0.5);
      spriteRef.current.position.y = 1.4 + (1 - Math.pow(1 - progress, 2)) * 1.4;
      spriteRef.current.scale.set(3.1 * pop, 0.66 * pop, 1);
    }
    if (spriteMatRef.current) {
      spriteMatRef.current.opacity = progress < 0.14 ? 0 : fade;
    }
  });

  return (
    <group position={[wx, wy, wz]}>
      {/* Cartoon wooden treasure chest with gold bands */}
      <group ref={chestRef} scale={0.01}>
        <mesh geometry={CHEST_BODY_GEOM} position={[0, 0.21, 0]} material={getToonMaterial("#92400e")}>
          <Edges color={INK_OUTLINE_COLOR} threshold={15} />
        </mesh>
        {[-0.26, 0.26].map((x) => (
          <mesh key={x} geometry={CHEST_BAND_GEOM} position={[x, 0.21, 0]} material={getToonMaterial("#facc15")} />
        ))}
        <mesh geometry={CHEST_LOCK_GEOM} position={[0, 0.34, 0.28]} material={getToonMaterial("#fde047")} />
        {/* Glowing gold pile inside */}
        <mesh position={[0, 0.43, 0]}>
          <sphereGeometry args={[0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#fde047" emissive="#f59e0b" emissiveIntensity={1.1} />
        </mesh>
        {/* Hinged lid (pivot along the back edge) */}
        <group ref={lidRef} position={[0, 0.42, -0.27]}>
          <mesh geometry={CHEST_LID_GEOM} position={[0, 0.08, 0.27]} material={getToonMaterial("#b45309")}>
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
        </group>
      </group>

      {/* Soft golden light beam erupting upward */}
      <mesh geometry={GLOW_BEAM_GEOM} position={[0, 1.3, 0]}>
        <meshBasicMaterial
          ref={beamMatRef}
          color="#fde047"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Spinning gold coin fountain (single shared material per burst) */}
      {TREASURE_COINS.map((_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            coinRefs.current[idx] = el;
          }}
          geometry={COIN_GEOM}
          material={coinMat}
          visible={false}
        />
      ))}
      {Array.from({ length: 12 }, (_, idx) => (
        <mesh
          key={`coin-spark-${idx}`}
          ref={(el) => {
            sparkRefs.current[idx] = el;
          }}
          geometry={SPARKLE_GEOM}
          material={sparkMat}
          visible={false}
        />
      ))}

      <mesh ref={ringRef} geometry={TREASURE_RING_GEOM} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.12, 0]}>
        <meshBasicMaterial ref={ringMatRef} color="#facc15" transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh ref={ring2Ref} geometry={INNER_RING_GEOM} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <meshBasicMaterial
          ref={ring2MatRef}
          color="#fef08a"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {tex && (
        <sprite ref={spriteRef} position={[0, 1.4, 0]} scale={[3.1, 0.66, 1]} renderOrder={6}>
          <spriteMaterial ref={spriteMatRef} map={tex} transparent opacity={0} depthTest={false} />
        </sprite>
      )}
    </group>
  );
});

// ---------------------------------------------------------------------------
// Classic SimTower Christmas: 3D cartoon Santa sleigh + reindeer flyby
// ---------------------------------------------------------------------------

const SANTA_BOX = new THREE.BoxGeometry(1, 1, 1);
const SANTA_SPHERE = new THREE.SphereGeometry(1, 14, 10);
const SANTA_CONE = new THREE.ConeGeometry(1, 1, 12);
const SANTA_CYL = new THREE.CylinderGeometry(1, 1, 1, 10);
const STAR_GEOM = new THREE.OctahedronGeometry(0.12, 0);
const RUDOLF_NOSE_MAT = new THREE.MeshStandardMaterial({
  color: "#ef4444",
  emissive: "#dc2626",
  emissiveIntensity: 1.8,
});
const NOSE_HALO_MAT = new THREE.MeshBasicMaterial({
  color: "#f87171",
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const RUNNER_MAT = new THREE.MeshStandardMaterial({
  color: "#facc15",
  emissive: "#b45309",
  emissiveIntensity: 0.35,
  metalness: 0.5,
  roughness: 0.3,
});
const STAR_MAT = new THREE.MeshBasicMaterial({
  color: "#fde047",
  transparent: true,
  opacity: 0.95,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
});
const ICE_STAR_MAT = new THREE.MeshBasicMaterial({
  color: "#ffffff",
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
});
const SLEIGH_SILHOUETTE = new THREE.MeshBasicMaterial({ color: "#1c1917" });
const SLEIGH_GLOW = new THREE.MeshBasicMaterial({
  color: "#fde047",
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
});
const BELL_MAT = new THREE.MeshStandardMaterial({
  color: "#fde047",
  emissive: "#f59e0b",
  emissiveIntensity: 0.9,
  metalness: 0.45,
  roughness: 0.25,
});
const REIN_MAT = new THREE.MeshBasicMaterial({ color: "#7c2d12" });

const TRAIL_COUNT = 22;
const SANTA_ORBIT_RX = 24;
const SANTA_ORBIT_RZ = 19;
const SANTA_SPEED = 0.32; // radians / sec

interface ReindeerHandle {
  body: THREE.Group | null;
  legsFront: THREE.Group | null;
  legsBack: THREE.Group | null;
}

function Reindeer({
  position,
  rudolf,
  handle,
}: {
  position: [number, number, number];
  rudolf: boolean;
  handle: ReindeerHandle;
}) {
  const fur = getToonMaterial("#92400e");
  const belly = getToonMaterial("#fde68a");
  const antler = getToonMaterial("#78350f");
  const dark = getToonMaterial("#1e293b");
  return (
    <group position={position}>
      <group
        ref={(el) => {
          handle.body = el;
        }}
      >
        {/* Body */}
        <mesh geometry={SANTA_SPHERE} material={fur} scale={[0.42, 0.24, 0.22]}>
          <Edges color={INK_OUTLINE_COLOR} threshold={20} />
        </mesh>
        <mesh geometry={SANTA_SPHERE} material={belly} position={[0.02, -0.08, 0]} scale={[0.3, 0.14, 0.17]} />
        {/* Neck + head */}
        <mesh geometry={SANTA_CYL} material={fur} position={[0.36, 0.2, 0]} rotation={[0, 0, -0.6]} scale={[0.08, 0.3, 0.08]} />
        <group position={[0.5, 0.36, 0]}>
          <mesh geometry={SANTA_SPHERE} material={fur} scale={[0.17, 0.14, 0.13]}>
            <Edges color={INK_OUTLINE_COLOR} threshold={20} />
          </mesh>
          <mesh geometry={SANTA_SPHERE} material={fur} position={[0.14, -0.03, 0]} scale={[0.1, 0.08, 0.08]} />
          {/* Nose (glowing red for Rudolf!) */}
          <mesh
            geometry={SANTA_SPHERE}
            material={rudolf ? RUDOLF_NOSE_MAT : dark}
            position={[0.24, -0.02, 0]}
            scale={rudolf ? 0.065 : 0.04}
          />
          {rudolf && (
            <mesh geometry={SANTA_SPHERE} material={NOSE_HALO_MAT} position={[0.24, -0.02, 0]} scale={0.13} />
          )}
          {/* Eyes */}
          {[-1, 1].map((side) => (
            <mesh key={`eye-${side}`} geometry={SANTA_SPHERE} material={dark} position={[0.1, 0.05, side * 0.09]} scale={0.025} />
          ))}
          {/* Ears */}
          {[-1, 1].map((side) => (
            <mesh
              key={`ear-${side}`}
              geometry={SANTA_SPHERE}
              material={fur}
              position={[-0.04, 0.08, side * 0.13]}
              scale={[0.05, 0.03, 0.08]}
            />
          ))}
          {/* Little branching antlers */}
          {[-1, 1].map((side) => (
            <group key={`antler-${side}`} position={[-0.02, 0.12, side * 0.07]} rotation={[side * 0.35, 0, 0.1]}>
              <mesh geometry={SANTA_CYL} material={antler} position={[0, 0.1, 0]} scale={[0.018, 0.2, 0.018]} />
              <mesh geometry={SANTA_CYL} material={antler} position={[0.05, 0.14, 0]} rotation={[0, 0, -0.9]} scale={[0.015, 0.1, 0.015]} />
              <mesh geometry={SANTA_CYL} material={antler} position={[-0.04, 0.17, 0]} rotation={[0, 0, 0.8]} scale={[0.015, 0.08, 0.015]} />
            </group>
          ))}
        </group>
        {/* Tail */}
        <mesh geometry={SANTA_SPHERE} material={belly} position={[-0.42, 0.06, 0]} scale={0.06} />
        {/* Galloping legs (front pair / back pair swing in counter-phase) */}
        <group
          position={[0.24, -0.12, 0]}
          ref={(el) => {
            handle.legsFront = el;
          }}
        >
          {[-1, 1].map((side) => (
            <mesh key={side} geometry={SANTA_CYL} material={fur} position={[0, -0.14, side * 0.1]} scale={[0.035, 0.28, 0.035]} />
          ))}
        </group>
        <group
          position={[-0.24, -0.12, 0]}
          ref={(el) => {
            handle.legsBack = el;
          }}
        >
          {[-1, 1].map((side) => (
            <mesh key={side} geometry={SANTA_CYL} material={fur} position={[0, -0.14, side * 0.1]} scale={[0.035, 0.28, 0.035]} />
          ))}
        </group>
      </group>
    </group>
  );
}

function SantaSleighFlyby() {
  const santaActive = useGameStore((s) => s.metrics.santaActive);
  const roofFloor = useGameStore((s) => {
    let m = 1;
    for (const r of s.rooms) if (r.floor > m) m = r.floor;
    return m;
  });

  const rootRef = useRef<THREE.Group | null>(null);
  const rigRef = useRef<THREE.Group | null>(null);
  const santaArmRef = useRef<THREE.Group | null>(null);
  const trailRefs = useRef<Array<THREE.Mesh | null>>([]);
  const presenceRef = useRef(0);
  const angleRef = useRef(Math.PI * 0.85);
  const reindeer = useRef<ReindeerHandle[]>([
    { body: null, legsFront: null, legsBack: null },
    { body: null, legsFront: null, legsBack: null },
  ]);
  const trail = useRef(
    Array.from({ length: TRAIL_COUNT }, () => ({ pos: new THREE.Vector3(), age: 1, seed: Math.random() * 10 })),
  );
  const trailCursor = useRef(0);
  const emitTimer = useRef(0);
  const tmpVec = useRef(new THREE.Vector3());

  const red = getToonMaterial("#dc2626");
  const darkRed = getToonMaterial("#991b1b");
  const white = getToonMaterial("#f8fafc");
  const skin = getToonMaterial("#fcd34d");
  const black = getToonMaterial("#1e293b");
  const sack = getToonMaterial("#a16207");
  const giftA = getToonMaterial("#22c55e");
  const giftB = getToonMaterial("#3b82f6");

  const cruiseY = floorToWorldY(roofFloor) + 7.5;

  useFrame(({ clock }, delta) => {
    const root = rootRef.current;
    const rig = rigRef.current;
    if (!root || !rig) return;
    const dt = Math.min(delta, 0.1);
    const t = clock.getElapsedTime();

    // Smooth enter/exit presence so the sleigh swoops in and fades away gracefully
    const target = santaActive ? 1 : 0;
    presenceRef.current += (target - presenceRef.current) * Math.min(1, dt * 1.6);
    const presence = presenceRef.current;
    const visible = presence > 0.01;
    root.visible = visible;
    if (!visible) {
      for (const p of trail.current) p.age = 1;
      return;
    }

    angleRef.current += dt * SANTA_SPEED;
    const a = angleRef.current;
    const x = Math.cos(a) * SANTA_ORBIT_RX;
    const z = Math.sin(a) * SANTA_ORBIT_RZ;
    const y = cruiseY + Math.sin(t * 1.3) * 0.7 + Math.sin(a * 2) * 1.2 + (1 - presence) * 6;
    rig.position.set(x, y, z);
    // Tangent heading (counter-clockwise ellipse)
    const vx = -Math.sin(a) * SANTA_ORBIT_RX;
    const vz = Math.cos(a) * SANTA_ORBIT_RZ;
    rig.rotation.set(0, Math.atan2(-vz, vx), Math.sin(t * 1.3) * 0.06 + 0.12);
    rig.scale.setScalar(Math.max(0.01, presence) * 1.35);

    // Galloping reindeer & waving Santa
    reindeer.current.forEach((h, i) => {
      const gallop = t * 9 + i * 1.3;
      if (h.body) h.body.position.y = Math.abs(Math.sin(gallop)) * 0.08;
      if (h.legsFront) h.legsFront.rotation.z = Math.sin(gallop) * 0.7;
      if (h.legsBack) h.legsBack.rotation.z = -Math.sin(gallop) * 0.7;
    });
    if (santaArmRef.current) santaArmRef.current.rotation.x = -1.9 + Math.sin(t * 6) * 0.45;

    // Twinkling golden star trail emitted from behind the sleigh (world space ring buffer)
    emitTimer.current += dt;
    if (emitTimer.current > 0.07) {
      emitTimer.current = 0;
      const slot = trail.current[trailCursor.current];
      tmpVec.current.set(-0.9, -0.15, (Math.random() - 0.5) * 0.4);
      rig.localToWorld(tmpVec.current);
      root.worldToLocal(tmpVec.current);
      slot.pos.copy(tmpVec.current);
      slot.age = 0;
      trailCursor.current = (trailCursor.current + 1) % TRAIL_COUNT;
    }
    for (let i = 0; i < TRAIL_COUNT; i++) {
      const p = trail.current[i];
      const mesh = trailRefs.current[i];
      if (!mesh) continue;
      p.age = Math.min(1, p.age + dt * 0.75);
      if (p.age >= 1) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(p.pos.x, p.pos.y - p.age * 0.9, p.pos.z);
      const twinkle = 0.35 + Math.abs(Math.sin(t * 18 + p.seed)) * 1.15;
      mesh.scale.setScalar(Math.max(0.01, (1 - p.age) * twinkle * 1.35 * presence));
      mesh.rotation.set(t * 3 + p.seed, t * 2, 0);
    }
  });

  return (
    <group ref={rootRef} visible={false}>
      <group ref={rigRef}>
        {/* Reindeer team (lead = Rudolf with his glowing red nose) */}
        <Reindeer position={[1.6, 0.25, 0]} rudolf={false} handle={reindeer.current[1]} />
        <Reindeer position={[2.75, 0.3, 0]} rudolf handle={reindeer.current[0]} />
        {/* Reins */}
        {[-1, 1].map((side) => (
          <mesh
            key={`rein-${side}`}
            geometry={SANTA_BOX}
            material={REIN_MAT}
            position={[1.45, 0.3, side * 0.12]}
            rotation={[0, 0, 0.12]}
            scale={[2.0, 0.02, 0.02]}
          />
        ))}

        {/* Sleigh body — dark silhouette rim sits just behind the red shell */}
        <group>
          <mesh geometry={SANTA_BOX} material={SLEIGH_SILHOUETTE} position={[0.02, 0.08, -0.03]} scale={[1.38, 0.56, 0.86]} />
          <mesh geometry={SANTA_SPHERE} material={SLEIGH_GLOW} position={[0.05, -0.02, 0]} scale={[0.95, 0.16, 0.55]} />
          <mesh geometry={SANTA_SPHERE} material={BELL_MAT} position={[0.84, 0.48, 0]} scale={0.07} />
          <mesh geometry={SANTA_BOX} material={red} position={[0, 0.12, 0]} scale={[1.2, 0.42, 0.72]}>
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
          {/* Curled front */}
          <mesh geometry={SANTA_BOX} material={red} position={[0.66, 0.3, 0]} rotation={[0, 0, -0.5]} scale={[0.32, 0.5, 0.72]}>
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
          {/* High back seat */}
          <mesh geometry={SANTA_BOX} material={darkRed} position={[-0.56, 0.42, 0]} scale={[0.18, 0.62, 0.72]}>
            <Edges color={INK_OUTLINE_COLOR} threshold={15} />
          </mesh>
          {/* Gold trim stripe */}
          {[-1, 1].map((side) => (
            <mesh key={`trim-${side}`} geometry={SANTA_BOX} material={RUNNER_MAT} position={[0, 0.26, side * 0.37]} scale={[1.2, 0.06, 0.02]} />
          ))}
          {/* Golden runners with curled tips */}
          {[-1, 1].map((side) => (
            <group key={`runner-${side}`} position={[0, -0.22, side * 0.3]}>
              <mesh geometry={SANTA_BOX} material={RUNNER_MAT} scale={[1.6, 0.05, 0.06]} />
              <mesh geometry={SANTA_BOX} material={RUNNER_MAT} position={[0.86, 0.12, 0]} rotation={[0, 0, 1.1]} scale={[0.3, 0.05, 0.06]} />
              {[-0.4, 0.35].map((sx) => (
                <mesh key={sx} geometry={SANTA_BOX} material={RUNNER_MAT} position={[sx, 0.1, 0]} scale={[0.04, 0.2, 0.04]} />
              ))}
            </group>
          ))}
        </group>

        {/* Gift sack bulging behind Santa */}
        <group position={[-0.25, 0.5, 0]}>
          <mesh geometry={SANTA_SPHERE} material={sack} scale={[0.3, 0.34, 0.3]}>
            <Edges color={INK_OUTLINE_COLOR} threshold={20} />
          </mesh>
          <mesh geometry={SANTA_BOX} material={giftA} position={[0.02, 0.34, 0.06]} rotation={[0.3, 0.4, 0]} scale={0.16} />
          <mesh geometry={SANTA_BOX} material={giftB} position={[-0.08, 0.32, -0.1]} rotation={[0.1, -0.3, 0.2]} scale={0.13} />
        </group>

        {/* Santa */}
        <group position={[0.18, 0.5, 0]}>
          <mesh geometry={SANTA_SPHERE} material={red} scale={[0.26, 0.3, 0.26]}>
            <Edges color={INK_OUTLINE_COLOR} threshold={20} />
          </mesh>
          {/* Belt */}
          <mesh geometry={SANTA_CYL} material={black} position={[0, -0.04, 0]} scale={[0.255, 0.06, 0.255]} />
          <mesh geometry={SANTA_BOX} material={RUNNER_MAT} position={[0.25, -0.04, 0]} scale={[0.03, 0.07, 0.08]} />
          {/* Head */}
          <group position={[0, 0.42, 0]}>
            <mesh geometry={SANTA_SPHERE} material={skin} scale={0.16}>
              <Edges color={INK_OUTLINE_COLOR} threshold={20} />
            </mesh>
            {/* Fluffy white beard */}
            <mesh geometry={SANTA_SPHERE} material={white} position={[0.08, -0.1, 0]} scale={[0.12, 0.14, 0.15]} />
            {/* Rosy nose */}
            <mesh geometry={SANTA_SPHERE} material={getToonMaterial("#fb7185")} position={[0.16, 0.0, 0]} scale={0.035} />
            {/* Eyes */}
            {[-1, 1].map((side) => (
              <mesh key={`seye-${side}`} geometry={SANTA_SPHERE} material={black} position={[0.13, 0.05, side * 0.06]} scale={0.02} />
            ))}
            {/* Red hat + white trim + pom-pom */}
            <mesh geometry={SANTA_CYL} material={white} position={[0, 0.12, 0]} scale={[0.17, 0.05, 0.17]} />
            <mesh geometry={SANTA_CONE} material={red} position={[-0.06, 0.28, 0]} rotation={[0, 0, 0.45]} scale={[0.15, 0.3, 0.15]}>
              <Edges color={INK_OUTLINE_COLOR} threshold={20} />
            </mesh>
            <mesh geometry={SANTA_SPHERE} material={white} position={[-0.14, 0.42, 0]} scale={0.05} />
          </group>
          {/* Waving arm */}
          <group ref={santaArmRef} position={[0, 0.18, 0.24]}>
            <mesh geometry={SANTA_CYL} material={red} position={[0, 0.15, 0]} scale={[0.06, 0.3, 0.06]} />
            <mesh geometry={SANTA_SPHERE} material={white} position={[0, 0.32, 0]} scale={0.06} />
          </group>
        </group>
      </group>

      {/* Golden star trail */}
      {Array.from({ length: TRAIL_COUNT }, (_, idx) => (
        <mesh
          key={`star-${idx}`}
          ref={(el) => {
            trailRefs.current[idx] = el;
          }}
          geometry={STAR_GEOM}
          material={idx % 2 === 0 ? STAR_MAT : ICE_STAR_MAT}
          visible={false}
        />
      ))}
    </group>
  );
}

const STAR_UP_MAT = new THREE.MeshBasicMaterial({
  color: "#fde047",
  transparent: true,
  opacity: 1,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
});

function StarUpSparkles() {
  const sound = useGameStore((s) => s.lastSoundEvent);
  const roofFloor = useGameStore((s) => {
    let maxFloor = 1;
    for (const room of s.rooms) if (room.floor > maxFloor) maxFloor = room.floor;
    return maxFloor;
  });
  const sparkRefs = useRef<Array<THREE.Mesh | null>>([]);
  const groupRef = useRef<THREE.Group | null>(null);
  const burstAt = useRef<number | null>(null);
  const seenId = useRef<number | null>(null);
  const booted = useRef(false);

  useEffect(() => {
    if (!booted.current) {
      booted.current = true;
      seenId.current = sound?.id ?? null;
      return;
    }
    if (!sound || sound.type !== "star_up" || seenId.current === sound.id) return;
    seenId.current = sound.id;
    burstAt.current = performance.now();
  }, [sound]);

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    if (burstAt.current == null) {
      group.visible = false;
      return;
    }
    const progress = Math.min(1, (performance.now() - burstAt.current) / 1800);
    group.visible = progress < 1;
    STAR_UP_MAT.opacity = progress < 0.72 ? 1 : Math.max(0, 1 - (progress - 0.72) / 0.28);
    for (let i = 0; i < STAR_BURST_COUNT; i++) {
      const mesh = sparkRefs.current[i];
      if (!mesh) continue;
      const ang = (i / STAR_BURST_COUNT) * Math.PI * 2;
      const radius = 0.35 + progress * (1.15 + (i % 4) * 0.32);
      mesh.position.set(
        Math.cos(ang + progress * 2.2) * radius,
        progress * (2.1 + (i % 3) * 0.4),
        Math.sin(ang + progress * 2.2) * radius,
      );
      mesh.scale.setScalar(0.45 + Math.abs(Math.sin(progress * 22 + i)) * 1.15);
    }
  });

  return (
    <group ref={groupRef} position={[0, floorToWorldY(roofFloor) + 3.1, 0]} visible={false}>
      {Array.from({ length: STAR_BURST_COUNT }, (_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            sparkRefs.current[idx] = el;
          }}
          geometry={SPARKLE_GEOM}
          material={STAR_UP_MAT}
        />
      ))}
    </group>
  );
}

export function SceneEffects() {
  const visualEffects = useGameStore((s) => s.visualEffects);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);
  const activeFloor = useGameStore((s) => s.activeFloor);

  const seenIdsRef = useRef<Set<number>>(new Set());
  const [activeEffects, setActiveEffects] = useState<ActiveEffect[]>([]);

  useEffect(() => {
    if (!visualEffects || visualEffects.length === 0) return;
    const now = performance.now();
    const fresh: ActiveEffect[] = [];

    for (const ev of visualEffects) {
      if (!seenIdsRef.current.has(ev.id)) {
        seenIdsRef.current.add(ev.id);
        fresh.push({ event: ev, spawnedAt: now });
      }
    }

    if (fresh.length === 0) return;

    // Keep seenIds bounded so long play sessions never grow unbounded
    if (seenIdsRef.current.size > 400) {
      const currentIds = new Set(visualEffects.map((e) => e.id));
      seenIdsRef.current = currentIds;
    }

    setActiveEffects((prev) => [
      ...prev.filter((item) => now - item.spawnedAt < getEffectDurationMs(item.event.kind)),
      ...fresh,
    ]);
  }, [visualEffects]);

  // Auto-prune expired effects once their ~1.1s animation finishes
  useEffect(() => {
    if (activeEffects.length === 0) return;
    const timer = window.setInterval(() => {
      const now = performance.now();
      setActiveEffects((prev) => {
        const next = prev.filter(
          (item) => now - item.spawnedAt < getEffectDurationMs(item.event.kind) + 60,
        );
        return next.length === prev.length ? prev : next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [activeEffects.length]);

  return (
    <group>
      <SantaSleighFlyby />
      <StarUpSparkles />
      <AmbientMicroParticles3D />
      <VipHelicopterFlyby />
      {activeEffects.map((item) => {
        if (cutawayEnabled && item.event.floor > activeFloor + 0.5) return null;
        const { kind, id } = item.event;
        if (kind === "build" || kind === "demolish") {
          return <DustPuffEffect key={id} event={item.event} spawnedAt={item.spawnedAt} />;
        }
        if (kind === "cash" || kind === "vip") {
          return <FloatingBadgeEffect key={id} event={item.event} spawnedAt={item.spawnedAt} />;
        }
        if (kind === "treasure") {
          return <TreasureBurstEffect key={id} event={item.event} spawnedAt={item.spawnedAt} />;
        }
        if (isThemedKind(kind)) {
          return <ThemedBurstEffect key={id} event={item.event} spawnedAt={item.spawnedAt} />;
        }
        return <FullBurstRingEffect key={id} event={item.event} spawnedAt={item.spawnedAt} />;
      })}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Ambient Micro-Particles (1 InstancedMesh draw call, distance-gated):
// Morning café steam, summer/spring evening garden fireflies, pool mist, winter rooftop AC steam!
// ---------------------------------------------------------------------------
const MICRO_PARTICLE_CAP = 96;
const MICRO_PUFF_GEOM = new THREE.SphereGeometry(0.08, 6, 5);
const _mpDummy = new THREE.Object3D();
const _mpColor = new THREE.Color();

const AmbientMicroParticles3D = React.memo(function AmbientMicroParticles3D() {
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#ffffff",
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);

  useFrame(({ clock, camera }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const state = useGameStore.getState();
    // Distance gate: hide tiny particles when zoomed far out to Full Tower skyline
    if (camera.position.length() > 110) {
      mesh.count = 0;
      return;
    }
    const t = clock.getElapsedTime();
    const hour = (state.timeMinutes % 1440) / 60;
    const season = state.metrics.season;
    const cutaway = state.cutawayEnabled;
    const activeFloor = state.activeFloor;
    const rooms = state.rooms;

    const showCafeSteam = hour >= 6 && hour <= 11.5;
    const showFireflies = (season === "summer" || season === "spring") && hour >= 19.5 && hour <= 23.5;
    const showPoolMist = hour >= 8 && hour <= 21;
    const showWinterSteam = season === "winter" && !cutaway;

    let count = 0;
    let maxFloor = 0;
    let roofCol = 4;
    let roofRow = 4;

    for (let i = 0; i < rooms.length && count < MICRO_PARTICLE_CAP - 8; i++) {
      const r = rooms[i];
      if (r.floor > maxFloor) {
        maxFloor = r.floor;
        roofCol = r.col;
        roofRow = r.row;
      }
      if (!r.connected) continue;
      if (cutaway && r.floor > activeFloor) continue;

      const cx = colToWorldX(r.col + (r.width - 1) / 2);
      const cz = rowToWorldZ(r.row + (r.depth - 1) / 2);
      const fy = floorToWorldY(r.floor);

      if (showCafeSteam && (r.type === "foodcourt" || r.type === "hotel_restaurant")) {
        for (let k = 0; k < 3 && count < MICRO_PARTICLE_CAP; k++) {
          const cycle = (t * 0.45 + i * 0.37 + k * 0.33) % 1;
          const x = cx + Math.sin(t * 1.4 + k * 2 + i) * 0.45;
          const y = fy + 1.05 + cycle * 1.35;
          const z = cz + Math.cos(t * 1.1 + k * 1.7 + i) * 0.35;
          const s = Math.sin(cycle * Math.PI) * 1.35;
          _mpDummy.position.set(x, y, z);
          _mpDummy.scale.set(s, s * 1.2, s);
          _mpDummy.updateMatrix();
          mesh.setMatrixAt(count, _mpDummy.matrix);
          _mpColor.set("#f8fafc");
          mesh.setColorAt(count, _mpColor);
          count++;
        }
      } else if (showFireflies && (r.type === "garden" || r.type === "atrium")) {
        for (let k = 0; k < 3 && count < MICRO_PARTICLE_CAP; k++) {
          const ph = t * 1.3 + i * 1.9 + k * 2.1;
          const blink = 0.25 + Math.max(0, Math.sin(ph * 2.3)) * 0.95;
          _mpDummy.position.set(
            cx + Math.sin(ph) * 0.9,
            fy + 0.7 + Math.sin(ph * 1.5) * 0.55,
            cz + Math.cos(ph * 0.85) * 0.9,
          );
          _mpDummy.scale.setScalar(0.75 * blink);
          _mpDummy.updateMatrix();
          mesh.setMatrixAt(count, _mpDummy.matrix);
          _mpColor.set("#fde047");
          mesh.setColorAt(count, _mpColor);
          count++;
        }
      } else if (showPoolMist && r.type === "pool") {
        for (let k = 0; k < 3 && count < MICRO_PARTICLE_CAP; k++) {
          const cycle = (t * 0.35 + k * 0.33 + i * 0.21) % 1;
          _mpDummy.position.set(
            cx + Math.sin(t + k * 2.4) * 1.1,
            fy + 0.45 + cycle * 0.8,
            cz + Math.cos(t * 0.8 + k * 1.9) * 0.8,
          );
          const s = Math.sin(cycle * Math.PI) * 1.1;
          _mpDummy.scale.setScalar(s);
          _mpDummy.updateMatrix();
          mesh.setMatrixAt(count, _mpDummy.matrix);
          _mpColor.set("#bae6fd");
          mesh.setColorAt(count, _mpColor);
          count++;
        }
      }
    }

    // Winter rooftop HVAC vapor plume
    if (showWinterSteam && maxFloor >= 1) {
      const rx = colToWorldX(roofCol);
      const rz = rowToWorldZ(roofRow);
      const ry = floorToWorldY(maxFloor + 1) + 0.3;
      for (let k = 0; k < 6 && count < MICRO_PARTICLE_CAP; k++) {
        const cycle = (t * 0.32 + k / 6) % 1;
        const s = Math.sin(cycle * Math.PI) * 2.2;
        _mpDummy.position.set(rx + cycle * 1.6, ry + cycle * 2.8, rz + Math.sin(t + k) * 0.35);
        _mpDummy.scale.setScalar(s);
        _mpDummy.updateMatrix();
        mesh.setMatrixAt(count, _mpDummy.matrix);
        _mpColor.set("#e2e8f0");
        mesh.setColorAt(count, _mpColor);
        count++;
      }
    }

    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[MICRO_PUFF_GEOM, mat, MICRO_PARTICLE_CAP]}
      frustumCulled={false}
      raycast={() => null}
    />
  );
});

// ---------------------------------------------------------------------------
// Animated VIP Helicopter Flyby (flies in to land on Helipad when VIP Inspection is active!)
// ---------------------------------------------------------------------------
const VIP_HELI_GOLD = new THREE.MeshStandardMaterial({
  color: "#f59e0b",
  emissive: "#d97706",
  emissiveIntensity: 0.35,
  metalness: 0.45,
  roughness: 0.28,
});

const VipHelicopterFlyby = React.memo(function VipHelicopterFlyby() {
  const groupRef = useRef<THREE.Group | null>(null);
  const rotorRef = useRef<THREE.Mesh | null>(null);
  const progressRef = useRef(0);

  useFrame((_, rawDelta) => {
    const grp = groupRef.current;
    if (!grp) return;
    const state = useGameStore.getState();
    const pad = state.rooms.find((r) => r.type === "helipad" && r.connected);
    const active = Boolean(state.vipInspection.active && pad);
    const dt = Math.min(rawDelta, 0.05);

    if (active) {
      progressRef.current = Math.min(1, progressRef.current + dt * 0.28);
    } else {
      progressRef.current = Math.max(0, progressRef.current - dt * 0.35);
    }

    if (progressRef.current <= 0.005 || !pad) {
      grp.visible = false;
      return;
    }
    grp.visible = true;

    const padX = colToWorldX(pad.col + (pad.width - 1) / 2);
    const padZ = rowToWorldZ(pad.row + (pad.depth - 1) / 2);
    const padY = floorToWorldY(pad.floor) + 0.55;
    const ease = 1 - Math.pow(1 - progressRef.current, 3);

    grp.position.set(
      padX + (1 - ease) * 38,
      padY + (1 - ease) * 18,
      padZ - (1 - ease) * 26,
    );
    grp.rotation.set((1 - ease) * 0.14, Math.atan2(-38, 26) * (1 - ease), 0);

    if (rotorRef.current) {
      rotorRef.current.rotation.y += dt * (progressRef.current > 0.98 ? 6 : 26);
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh geometry={HELI_POD} material={VIP_HELI_GOLD} scale={[1.6, 1.5, 1.5]} castShadow />
      <mesh geometry={HELI_TAIL} position={[-0.95, 0.08, 0]} material={VIP_HELI_GOLD} scale={[1.5, 1.4, 1.4]} />
      <mesh ref={rotorRef} geometry={ROTOR_BLADE} position={[0, 0.38, 0]} material={HELI_ROTOR_MAT} scale={[1.6, 1.4, 1.4]} />
    </group>
  );
});
