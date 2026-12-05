"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { colToWorldX, floorToWorldY, rowToWorldZ } from "@/game/constants";
import type { VisualEffectEvent } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { getBadgeTexture, getToonGradientMap } from "./CartoonMaterials";

const EFFECT_DURATION_SEC = 1.1;
const EFFECT_DURATION_MS = EFFECT_DURATION_SEC * 1000;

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
      ...prev.filter((item) => now - item.spawnedAt < EFFECT_DURATION_MS),
      ...fresh,
    ]);
  }, [visualEffects]);

  // Auto-prune expired effects once their ~1.1s animation finishes
  useEffect(() => {
    if (activeEffects.length === 0) return;
    const timer = window.setInterval(() => {
      const now = performance.now();
      setActiveEffects((prev) => {
        const next = prev.filter((item) => now - item.spawnedAt < EFFECT_DURATION_MS + 60);
        return next.length === prev.length ? prev : next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [activeEffects.length]);

  if (activeEffects.length === 0) return null;

  return (
    <group>
      {activeEffects.map((item) => {
        if (cutawayEnabled && item.event.floor > activeFloor + 0.5) return null;
        const { kind, id } = item.event;
        if (kind === "build" || kind === "demolish") {
          return <DustPuffEffect key={id} event={item.event} spawnedAt={item.spawnedAt} />;
        }
        if (kind === "cash" || kind === "vip") {
          return <FloatingBadgeEffect key={id} event={item.event} spawnedAt={item.spawnedAt} />;
        }
        return <FullBurstRingEffect key={id} event={item.event} spawnedAt={item.spawnedAt} />;
      })}
    </group>
  );
}
