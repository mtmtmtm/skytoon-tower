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
  const puffMatRefs = useRef<Array<THREE.MeshToonMaterial | null>>([]);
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
        const s = dir.baseScale * scaleEnvelope * 1.15;
        mesh.scale.setScalar(s);
        mesh.rotation.y = progress * 3.5 + i;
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
      {PUFF_DIRECTIONS.map((_, idx) => (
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
            color={
              isDemolish
                ? idx % 2 === 0
                  ? "#e2e8f0"
                  : "#fed7aa"
                : idx % 2 === 0
                  ? "#fffbeb"
                  : "#f8fafc"
            }
            gradientMap={gradMap}
            transparent
            opacity={0.9}
            depthWrite={false}
          />
        </mesh>
      ))}
      <mesh ref={ringRef} geometry={INNER_RING_GEOM} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <meshBasicMaterial
          ref={ringMatRef}
          color={isDemolish ? "#fb923c" : "#fef08a"}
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
  const spriteRef = useRef<THREE.Sprite | null>(null);
  const spriteMatRef = useRef<THREE.SpriteMaterial | null>(null);
  const vipRingRef = useRef<THREE.Mesh | null>(null);
  const vipRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  const isVip = event.kind === "vip";
  const label = event.label ?? (isVip ? "VIP!" : "+$");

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

    if (spriteRef.current) {
      spriteRef.current.position.y = easeOut * 1.85;
      spriteRef.current.scale.set(1.42 * pop, 0.64 * pop, 1);
    }
    if (spriteMatRef.current) {
      spriteMatRef.current.opacity = fade;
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
      <sprite ref={spriteRef} scale={[1.42, 0.64, 1]}>
        <spriteMaterial ref={spriteMatRef} map={tex} transparent depthTest={false} />
      </sprite>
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
  const spriteRef = useRef<THREE.Sprite | null>(null);
  const spriteMatRef = useRef<THREE.SpriteMaterial | null>(null);

  const label = event.label ?? cfg.defaultLabel;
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
    if (spriteRef.current) {
      const s = 0.4 + pop * 0.72;
      spriteRef.current.position.y = 0.85 + easeOut * 1.25;
      spriteRef.current.scale.set(1.42 * s, 0.64 * s, 1);
    }
    if (spriteMatRef.current) spriteMatRef.current.opacity = fade;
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
        <sprite ref={spriteRef} position={[0, 0.85, 0]} scale={[1.42, 0.64, 1]}>
          <spriteMaterial ref={spriteMatRef} map={tex} transparent depthTest={false} />
        </sprite>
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
      const twinkle = 0.7 + Math.abs(Math.sin(t * 14 + p.seed)) * 0.6;
      mesh.scale.setScalar(Math.max(0.01, (1 - p.age) * twinkle * 1.4 * presence));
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

        {/* Sleigh body */}
        <group>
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
          material={STAR_MAT}
          visible={false}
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
