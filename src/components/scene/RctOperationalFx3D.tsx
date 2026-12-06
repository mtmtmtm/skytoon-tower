"use client";

/**
 * RCT-style operational & scenery FX (no rides!):
 *  - BreakdownAlert3D: pulsing amber/crimson hazard ring + wrench/gear silhouette + rising mechanical smoke.
 *  - GardenSceneryAura3D: emerald & champagne-gold leaf/sparkle motes over connected Sky Gardens (Scenery Beauty).
 *  - FloorLitterOverlay3D: tiny crumpled paper / cup specks on corridor slabs, swept away by Cleaners.
 *
 * 60 FPS budget: module-level shared unit geometries, cached materials (never mutated per instance —
 * animation is done purely through transforms), zero castShadow, and raycast disabled on every mesh so
 * build / inspect clicks pass straight through.
 */

import React, { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { TILE_SIZE, colToWorldX, floorToWorldY, rowToWorldZ } from "@/game/constants";

const NO_RAYCAST = () => null;

// ---------------------------------------------------------------------------
// Shared geometries
// ---------------------------------------------------------------------------
const RING_GEOM = new THREE.TorusGeometry(0.5, 0.05, 6, 28);
const THIN_RING_GEOM = new THREE.TorusGeometry(0.5, 0.025, 4, 28);
const BOX_GEOM = new THREE.BoxGeometry(1, 1, 1);
const GEAR_HUB_GEOM = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const PUFF_GEOM = new THREE.IcosahedronGeometry(0.5, 0);
const MOTE_GEOM = new THREE.OctahedronGeometry(0.5, 0);
const PAPER_GEOM = new THREE.IcosahedronGeometry(0.5, 0);
const CUP_GEOM = new THREE.CylinderGeometry(0.5, 0.38, 1, 6);

// ---------------------------------------------------------------------------
// Cached materials
// ---------------------------------------------------------------------------
const MAT_CACHE = new Map<string, THREE.Material>();
function basicMat(color: string, opacity = 1): THREE.MeshBasicMaterial {
  const key = `b:${color}:${opacity}`;
  let m = MAT_CACHE.get(key) as THREE.MeshBasicMaterial | undefined;
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity >= 1,
      toneMapped: false,
    });
    MAT_CACHE.set(key, m);
  }
  return m;
}
function lambertMat(color: string, opacity = 1): THREE.MeshLambertMaterial {
  const key = `l:${color}:${opacity}`;
  let m = MAT_CACHE.get(key) as THREE.MeshLambertMaterial | undefined;
  if (!m) {
    m = new THREE.MeshLambertMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity >= 1,
    });
    MAT_CACHE.set(key, m);
  }
  return m;
}

const AMBER_RING = basicMat("#f59e0b", 0.9);
const CRIMSON_RING = basicMat("#dc2626", 0.85);
const HAZARD_DISC = basicMat("#1e293b", 0.55);
const TOOL_STEEL = lambertMat("#cbd5e1");
const TOOL_DARK = lambertMat("#475569");
const SMOKE_MAT = lambertMat("#4b5563", 0.55);
const MOTE_EMERALD = basicMat("#34d399", 0.9);
const MOTE_GOLD = basicMat("#f5d27a", 0.92);
const PAPER_MAT = lambertMat("#f8fafc");
const CUP_MAT = lambertMat("#fca5a5");

// ---------------------------------------------------------------------------
// BreakdownAlert3D
// ---------------------------------------------------------------------------
const GEAR_TEETH = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i / 8) * Math.PI * 2);
const SMOKE_SEEDS = [
  { x: -0.16, z: 0.08, off: 0 },
  { x: 0.12, z: -0.1, off: 0.33 },
  { x: 0.02, z: 0.14, off: 0.66 },
];

export const BreakdownAlert3D = React.memo(function BreakdownAlert3D({
  y,
  phase,
}: {
  y: number;
  phase: number;
}) {
  const outerRef = useRef<THREE.Mesh | null>(null);
  const innerRef = useRef<THREE.Mesh | null>(null);
  const toolRef = useRef<THREE.Group | null>(null);
  const gearRef = useRef<THREE.Group | null>(null);
  const puffRefs = useRef<Array<THREE.Mesh | null>>([]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + phase;
    // Alternating amber / crimson pulse (scale only — materials stay shared & untouched)
    const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);
    if (outerRef.current) {
      const s = 0.82 + pulse * 0.2;
      outerRef.current.scale.set(s, s, s);
      outerRef.current.rotation.z = t * 0.9;
    }
    if (innerRef.current) {
      const s = 0.58 + (1 - pulse) * 0.16;
      innerRef.current.scale.set(s, s, s);
      innerRef.current.rotation.z = -t * 1.3;
    }
    if (toolRef.current) {
      toolRef.current.position.y = 0.32 + Math.sin(t * 2.4) * 0.05;
      toolRef.current.rotation.y = t * 0.8;
    }
    if (gearRef.current) {
      // Jammed gear: stutters back and forth instead of turning freely
      gearRef.current.rotation.z = Math.sin(t * 7) * 0.18;
    }
    for (let i = 0; i < SMOKE_SEEDS.length; i++) {
      const m = puffRefs.current[i];
      if (!m) continue;
      const seed = SMOKE_SEEDS[i];
      const k = (t * 0.42 + seed.off) % 1; // 0..1 life
      const s = 0.1 + k * 0.22;
      m.position.set(seed.x + Math.sin(t * 1.3 + i) * 0.05 * k, 0.12 + k * 0.95, seed.z);
      // Shrink to nothing at end of life for a soft "fade" without touching opacity
      const fade = k > 0.8 ? (1 - k) / 0.2 : 1;
      m.scale.setScalar(s * fade);
    }
  });

  return (
    <group position={[0, y, 0]}>
      {/* Flat hazard rings */}
      <mesh raycast={NO_RAYCAST} geometry={THIN_RING_GEOM} rotation={[-Math.PI / 2, 0, 0]} scale={0.9} material={HAZARD_DISC} />
      <mesh ref={outerRef} raycast={NO_RAYCAST} geometry={RING_GEOM} rotation={[-Math.PI / 2, 0, 0]} material={AMBER_RING} />
      <mesh ref={innerRef} raycast={NO_RAYCAST} geometry={RING_GEOM} rotation={[-Math.PI / 2, 0, 0]} material={CRIMSON_RING} />

      {/* Wrench + gear silhouette */}
      <group ref={toolRef} position={[0, 0.32, 0]}>
        <group rotation={[0, 0, Math.PI / 4]} position={[-0.06, 0, 0]}>
          <mesh raycast={NO_RAYCAST} geometry={BOX_GEOM} scale={[0.045, 0.3, 0.035]} material={TOOL_STEEL} />
          <mesh raycast={NO_RAYCAST} geometry={BOX_GEOM} position={[-0.035, 0.17, 0]} scale={[0.03, 0.07, 0.035]} material={TOOL_STEEL} />
          <mesh raycast={NO_RAYCAST} geometry={BOX_GEOM} position={[0.035, 0.17, 0]} scale={[0.03, 0.07, 0.035]} material={TOOL_STEEL} />
        </group>
        <group ref={gearRef} position={[0.1, -0.02, 0.01]}>
          <mesh raycast={NO_RAYCAST} geometry={GEAR_HUB_GEOM} rotation={[Math.PI / 2, 0, 0]} scale={[0.14, 0.04, 0.14]} material={TOOL_DARK} />
          {GEAR_TEETH.map((a) => (
            <mesh
              key={a}
              raycast={NO_RAYCAST}
              geometry={BOX_GEOM}
              position={[Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0]}
              rotation={[0, 0, a]}
              scale={[0.04, 0.03, 0.04]}
              material={TOOL_DARK}
            />
          ))}
        </group>
      </group>

      {/* Gentle rising dark-grey mechanical smoke */}
      {SMOKE_SEEDS.map((seed, i) => (
        <mesh
          key={i}
          ref={(m) => {
            puffRefs.current[i] = m;
          }}
          raycast={NO_RAYCAST}
          geometry={PUFF_GEOM}
          position={[seed.x, 0.12, seed.z]}
          scale={0.1}
          material={SMOKE_MAT}
        />
      ))}
    </group>
  );
});

// ---------------------------------------------------------------------------
// GardenSceneryAura3D
// ---------------------------------------------------------------------------
const MOTE_SEEDS = [
  { a: 0.3, r: 0.55, off: 0, gold: false },
  { a: 2.4, r: 0.7, off: 0.36, gold: true },
  { a: 4.3, r: 0.48, off: 0.7, gold: false },
];

export const GardenSceneryAura3D = React.memo(function GardenSceneryAura3D({ phase }: { phase: number }) {
  const moteRefs = useRef<Array<THREE.Mesh | null>>([]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + phase;
    for (let i = 0; i < MOTE_SEEDS.length; i++) {
      const m = moteRefs.current[i];
      if (!m) continue;
      const seed = MOTE_SEEDS[i];
      const k = (t * 0.18 + seed.off) % 1;
      const ang = seed.a + t * 0.35;
      m.position.set(Math.cos(ang) * seed.r * 0.6, 0.3 + k * 1.3, Math.sin(ang) * seed.r * 0.6);
      m.rotation.set(t * 1.7 + i, t * 1.1, 0);
      const fade = k < 0.15 ? k / 0.15 : k > 0.82 ? (1 - k) / 0.18 : 1;
      const twinkle = 0.85 + Math.sin(t * 6 + i * 2) * 0.15;
      m.scale.set(0.07 * fade * twinkle, 0.11 * fade * twinkle, 0.03 * fade);
    }
  });

  return (
    <group>
      {MOTE_SEEDS.map((seed, i) => (
        <mesh
          key={i}
          ref={(m) => {
            moteRefs.current[i] = m;
          }}
          raycast={NO_RAYCAST}
          geometry={MOTE_GEOM}
          scale={0.0001}
          material={seed.gold ? MOTE_GOLD : MOTE_EMERALD}
        />
      ))}
    </group>
  );
});

// ---------------------------------------------------------------------------
// FloorLitterOverlay3D
// ---------------------------------------------------------------------------
const MAX_SPECKS = 12;
const LITTER_THRESHOLD = 25;

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const _obj = new THREE.Object3D();

export const FloorLitterOverlay3D = React.memo(function FloorLitterOverlay3D({
  floor,
  litterLevel,
  spots,
}: {
  floor: number;
  litterLevel: number;
  spots: ReadonlyArray<{ col: number; row: number }>;
}) {
  const paperRef = useRef<THREE.InstancedMesh | null>(null);
  const cupRef = useRef<THREE.InstancedMesh | null>(null);

  // Speck count scales with litter (25 → ~3, 100 → 12). Deterministic order means specks
  // disappear one by one (never reshuffle) as Cleaners sweep the floor.
  const count =
    litterLevel >= LITTER_THRESHOLD && spots.length > 0
      ? Math.min(MAX_SPECKS, Math.max(1, Math.round((Math.min(100, litterLevel) / 100) * MAX_SPECKS)))
      : 0;

  const specks = useMemo(() => {
    const out: Array<{ x: number; z: number; rot: number; cup: boolean; s: number }> = [];
    if (!spots.length) return out;
    const y0 = floor * 17.31;
    for (let i = 0; i < MAX_SPECKS; i++) {
      const spot = spots[Math.floor(hash01(y0 + i * 3.7) * spots.length) % spots.length];
      const ox = (hash01(y0 + i * 5.1 + 1) - 0.5) * TILE_SIZE * 0.7;
      const oz = (hash01(y0 + i * 7.3 + 2) - 0.5) * TILE_SIZE * 0.7;
      out.push({
        x: colToWorldX(spot.col) + ox,
        z: rowToWorldZ(spot.row) + oz,
        rot: hash01(y0 + i * 9.9) * Math.PI * 2,
        cup: i % 3 === 2,
        s: 0.85 + hash01(y0 + i * 2.2) * 0.35,
      });
    }
    return out;
  }, [floor, spots]);

  useLayoutEffect(() => {
    const paper = paperRef.current;
    const cup = cupRef.current;
    if (!paper || !cup) return;
    const y = floorToWorldY(floor) + 0.145;
    let pi = 0;
    let ci = 0;
    for (let i = 0; i < count && i < specks.length; i++) {
      const sp = specks[i];
      if (sp.cup) {
        // Tipped-over paper cup lying flat on the slab
        _obj.position.set(sp.x, y + 0.025, sp.z);
        _obj.rotation.set(0, sp.rot, Math.PI / 2);
        _obj.scale.set(0.05 * sp.s, 0.09 * sp.s, 0.05 * sp.s);
        _obj.updateMatrix();
        cup.setMatrixAt(ci++, _obj.matrix);
      } else {
        // Crumpled paper ball
        _obj.position.set(sp.x, y + 0.02, sp.z);
        _obj.rotation.set(sp.rot, sp.rot * 0.7, 0);
        _obj.scale.set(0.07 * sp.s, 0.045 * sp.s, 0.06 * sp.s);
        _obj.updateMatrix();
        paper.setMatrixAt(pi++, _obj.matrix);
      }
    }
    paper.count = pi;
    cup.count = ci;
    paper.instanceMatrix.needsUpdate = true;
    cup.instanceMatrix.needsUpdate = true;
  }, [count, specks, floor]);

  return (
    <group visible={count > 0}>
      <instancedMesh
        ref={paperRef}
        args={[PAPER_GEOM, PAPER_MAT, MAX_SPECKS]}
        raycast={NO_RAYCAST}
        frustumCulled={false}
      />
      <instancedMesh
        ref={cupRef}
        args={[CUP_GEOM, CUP_MAT, MAX_SPECKS]}
        raycast={NO_RAYCAST}
        frustumCulled={false}
      />
    </group>
  );
});
