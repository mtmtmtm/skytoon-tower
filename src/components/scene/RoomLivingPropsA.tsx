"use client";

/**
 * RoomLivingPropsA — 60-FPS shared-geometry animated environment props for the
 * Commerce, Dining, Leisure & Sports rooms:
 *   mall · foodcourt · hotel_restaurant · cinema · arcade · sport_center · kid_center · ski
 *
 * Performance contract:
 *  - Every geometry is a module-level unit primitive scaled per mesh (zero inline geometry).
 *  - Static colours come from the shared `getToonMaterial` cache (never mutated here).
 *  - Animated glow colours live in a handful of module-level MeshBasicMaterials that are
 *    ticked ONCE per rendered frame (frame-stamp guard), no matter how many rooms mount.
 *  - Per-room motion is pure ref position/rotation/scale writes inside `useFrame`; no
 *    allocations, no castShadow on any animated prop.
 */

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { RoomType, Season } from "@/game/types";
import { getToonMaterial } from "./CartoonMaterials";

export interface RoomLivingPropsInput {
  type: RoomType;
  variant: number;
  innerW: number;
  innerD: number;
  wallH: number;
  doorRotY: number;
  phase: number;
  nightGlow: number;
  /** Seasonal accents (winter festive string lights over shop pennants) */
  season?: Season;
}

export const LIVING_PROPS_A_TYPES: ReadonlySet<RoomType> = new Set<RoomType>([
  "mall",
  "foodcourt",
  "hotel_restaurant",
  "cinema",
  "arcade",
  "sport_center",
  "kid_center",
  "ski",
]);

// ---------------------------------------------------------------------------
// Module-level shared unit geometries
// ---------------------------------------------------------------------------
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const SPH = new THREE.SphereGeometry(0.5, 10, 8);
const CONE = new THREE.ConeGeometry(0.5, 1, 10);
const TORUS = new THREE.TorusGeometry(0.5, 0.16, 6, 12);
const TRI = new THREE.ConeGeometry(0.5, 1, 3);
const STAR = new THREE.OctahedronGeometry(0.5, 0);
// Projector beam: open-ended cone so the additive volume reads as a soft light shaft.
const BEAM = new THREE.ConeGeometry(0.5, 1, 14, 1, true);
const PLANE = new THREE.PlaneGeometry(1, 1);

const Y0 = 0.12; // interior floor height used by RoomModels

// ---------------------------------------------------------------------------
// Module-level shared animated glow materials (ticked once per frame)
// ---------------------------------------------------------------------------
function basic(color: string, opts: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false, ...opts });
}
const additive = (color: string, opacity: number) =>
  basic(color, {
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

const M = {
  spotRing: additive("#fde68a", 0.55),
  flame: basic("#fb923c"),
  flameCore: basic("#fef08a"),
  steam: basic("#ffffff", { transparent: true, opacity: 0.32, depthWrite: false }),
  candleHalo: additive("#fbbf24", 0.45),
  menuNeon: basic("#f472b6"),
  screen: basic("#3b82f6"),
  beam: additive("#e0f2fe", 0.11),
  lens: basic("#f8fafc"),
  claw: basic("#e2e8f0"),
  prize: basic("#facc15"),
  crt0: basic("#22d3ee"),
  crt1: basic("#e879f9"),
  crt2: basic("#a3e635"),
  scoreboard: basic("#ef4444", { transparent: true, opacity: 0.85, depthWrite: false }),
  scoreDigits: basic("#fde047"),
  towGlow: basic("#38bdf8"),
  snow: basic("#ffffff", { transparent: true, opacity: 0.9, depthWrite: false }),
  digital: basic("#38bdf8"),
  digitalBand: basic("#f8fafc", { transparent: true, opacity: 0.4, depthWrite: false }),
  candleFlame: basic("#fde68a"),
  festive0: basic("#f87171"),
  festive1: basic("#fde047"),
  festive2: basic("#4ade80"),
};
const FESTIVE = [M.festive0, M.festive1, M.festive2] as const;
const FESTIVE_BASE = FESTIVE.map((m) => m.color.clone());

// Preallocated colour keys (lerp in place → zero allocations per frame)
const C = {
  scifi: new THREE.Color("#2563eb"),
  scifi2: new THREE.Color("#22d3ee"),
  sunset: new THREE.Color("#f97316"),
  sunset2: new THREE.Color("#f43f5e"),
  emerald: new THREE.Color("#10b981"),
  emerald2: new THREE.Color("#a3e635"),
  flameA: new THREE.Color("#f97316"),
  flameB: new THREE.Color("#fde047"),
  neonA: new THREE.Color("#f472b6"),
  neonB: new THREE.Color("#a78bfa"),
  goldA: new THREE.Color("#facc15"),
  goldB: new THREE.Color("#fff7ae"),
  clawA: new THREE.Color("#cbd5e1"),
  clawB: new THREE.Color("#f0abfc"),
  scoreA: new THREE.Color("#b91c1c"),
  scoreB: new THREE.Color("#f87171"),
  towA: new THREE.Color("#0ea5e9"),
  towB: new THREE.Color("#bae6fd"),
  candleA: new THREE.Color("#f59e0b"),
  candleB: new THREE.Color("#fde68a"),
  digA: new THREE.Color("#7c3aed"),
  digB: new THREE.Color("#22d3ee"),
  digC: new THREE.Color("#f472b6"),
};
const CRT_CYCLE: readonly THREE.Color[] = [
  new THREE.Color("#22d3ee"),
  new THREE.Color("#e879f9"),
  new THREE.Color("#a3e635"),
  new THREE.Color("#fbbf24"),
];
const SCREEN_SCENES: ReadonlyArray<readonly [THREE.Color, THREE.Color]> = [
  [C.scifi, C.scifi2],
  [C.sunset, C.sunset2],
  [C.emerald, C.emerald2],
];
const tmpA = new THREE.Color();

let lastTick = -1;
/** Updates the shared glow materials once per rendered frame. */
function tickShared(t: number, nightGlow: number) {
  if (t === lastTick) return;
  lastTick = t;
  const g = 0.82 + nightGlow * 0.18;

  // Mall spotlight ring
  M.spotRing.opacity = (0.32 + 0.22 * (0.5 + 0.5 * Math.sin(t * 2.6))) * (0.8 + nightGlow * 0.4);

  // Sauté flame + candles
  const fl = 0.5 + 0.5 * Math.sin(t * 23) * Math.sin(t * 9.7);
  M.flame.color.copy(C.flameA).lerp(C.flameB, fl * 0.6);
  M.candleHalo.opacity = 0.3 + 0.18 * (0.5 + 0.5 * Math.sin(t * 13.3) * Math.cos(t * 7.1)) + nightGlow * 0.15;
  M.candleHalo.color.copy(C.candleA).lerp(C.candleB, 0.5 + 0.5 * Math.sin(t * 5.3));

  // Food-court neon menu
  M.menuNeon.color.copy(C.neonA).lerp(C.neonB, 0.5 + 0.5 * Math.sin(t * 1.7)).multiplyScalar((0.85 + 0.15 * Math.sin(t * 4.1)) * g);

  // Cinema screen: 3 cinematic scenes, 4 s each, smooth cross-fade + film flicker
  const sceneT = t / 4;
  const si = Math.floor(sceneT) % 3;
  const sf = sceneT - Math.floor(sceneT);
  const cur = SCREEN_SCENES[si];
  const nxt = SCREEN_SCENES[(si + 1) % 3];
  const flick = 0.86 + 0.1 * Math.sin(t * 31) + 0.04 * Math.sin(t * 57);
  tmpA.copy(cur[0]).lerp(cur[1], 0.5 + 0.5 * Math.sin(t * 2.2));
  if (sf > 0.85) {
    const k = (sf - 0.85) / 0.15;
    M.screen.color.copy(nxt[0]).lerp(nxt[1], 0.5 + 0.5 * Math.sin(t * 2.2));
    M.screen.color.lerp(tmpA, 1 - k);
  } else {
    M.screen.color.copy(tmpA);
  }
  M.screen.color.multiplyScalar(flick * g);
  M.beam.opacity = 0.11 * (0.75 + 0.35 * flick);
  M.beam.color.copy(M.screen.color).lerp(C.goldB, 0.55);

  // Arcade
  M.claw.color.copy(C.clawA).lerp(C.clawB, 0.5 + 0.5 * Math.sin(t * 3.1));
  M.prize.color.copy(C.goldA).lerp(C.goldB, 0.5 + 0.5 * Math.sin(t * 5.5));
  const crtStep = Math.floor(t * 2.5);
  M.crt0.color.copy(CRT_CYCLE[crtStep % 4]).multiplyScalar(0.8 + 0.2 * Math.sin(t * 19));
  M.crt1.color.copy(CRT_CYCLE[(crtStep + 1) % 4]).multiplyScalar(0.8 + 0.2 * Math.sin(t * 23 + 1));
  M.crt2.color.copy(CRT_CYCLE[(crtStep + 2) % 4]).multiplyScalar(0.8 + 0.2 * Math.sin(t * 17 + 2));

  // Sport scoreboard
  M.scoreboard.color.copy(C.scoreA).lerp(C.scoreB, 0.5 + 0.5 * Math.sin(t * 2.0));
  M.scoreboard.opacity = 0.32 + 0.18 * (0.5 + 0.5 * Math.sin(t * 2.0)) + nightGlow * 0.2;
  M.scoreDigits.color.copy(C.goldA).multiplyScalar(Math.floor(t * 2) % 2 === 0 ? 1 : 0.7);

  // Ski tow handle
  M.towGlow.color.copy(C.towA).lerp(C.towB, 0.5 + 0.5 * Math.sin(t * 6));

  // Mall digital ad screen: slow hue drift between promo scenes + pulsing scan band
  const dPhase = (t * 0.18) % 2;
  if (dPhase < 1) M.digital.color.copy(C.digA).lerp(C.digB, 0.5 - 0.5 * Math.cos(dPhase * Math.PI));
  else M.digital.color.copy(C.digB).lerp(C.digC, 0.5 - 0.5 * Math.cos((dPhase - 1) * Math.PI));
  M.digital.color.multiplyScalar((0.86 + 0.14 * Math.sin(t * 3.4)) * g);
  M.digitalBand.opacity = 0.18 + 0.24 * (0.5 + 0.5 * Math.sin(t * 5.1));

  // Restaurant candle flame colour flicker
  M.candleFlame.color.copy(C.candleA).lerp(C.candleB, 0.55 + 0.45 * Math.sin(t * 17) * Math.sin(t * 6.3));

  // Winter festive bulbs twinkle
  for (let i = 0; i < FESTIVE.length; i++) {
    FESTIVE[i].color.copy(FESTIVE_BASE[i]).multiplyScalar(0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3 + i * 2.1)));
  }
}

// ---------------------------------------------------------------------------
// Tiny render helper (props are static per room → allocations only on render)
// ---------------------------------------------------------------------------
type V3 = [number, number, number];
const Part = React.forwardRef<THREE.Mesh, {
  g?: THREE.BufferGeometry;
  m: THREE.Material;
  p?: V3;
  s?: V3 | number;
  r?: V3;
}>(function Part({ g = BOX, m, p, s, r }, ref) {
  return (
    <mesh
      ref={ref}
      geometry={g}
      material={m}
      position={p}
      rotation={r}
      scale={s as V3 | number | undefined}
      raycast={noRaycast}
    />
  );
});
function noRaycast() {
  /* animated props never intercept build/inspect clicks */
}

const toon = getToonMaterial;

// ---------------------------------------------------------------------------
// MALL — turntable mannequin, waving cashier, swaying sale pennants
// ---------------------------------------------------------------------------
const PENNANT_COLORS = ["#f43f5e", "#facc15", "#38bdf8"] as const;

function MallProps({ innerW, innerD, wallH, phase, variant, season }: PropsCore) {
  const spinRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const cashierRef = useRef<THREE.Group>(null);
  const armRef = useRef<THREE.Group>(null);
  const flagRefs = useRef<Array<THREE.Group | null>>([]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime() + phase;
    if (spinRef.current) spinRef.current.rotation.y += Math.min(delta, 0.1) * 0.9;
    if (ringRef.current) ringRef.current.scale.setScalar(0.72 + Math.sin(t * 2.6) * 0.05);
    if (cashierRef.current) {
      cashierRef.current.position.y = Y0 + Math.abs(Math.sin(t * 3.2)) * 0.035;
      cashierRef.current.rotation.y = Math.sin(t * 0.7) * 0.25;
    }
    if (armRef.current) armRef.current.rotation.z = 2.3 + Math.sin(t * 7) * 0.45;
    for (let i = 0; i < 3; i++) {
      const f = flagRefs.current[i];
      if (!f) continue;
      f.rotation.x = Math.sin(t * 1.9 + i * 1.3) * 0.32;
      f.rotation.z = Math.sin(t * 1.3 + i * 0.7) * 0.08;
    }
  });

  const dress = ["#ec4899", "#8b5cf6", "#14b8a6", "#f59e0b"][((variant % 4) + 4) % 4];
  const counterZ = -innerD * 0.24;
  const cashierZ = Math.max(-innerD / 2 + 0.22, counterZ - 0.42);
  const flagY = Math.max(1.2, Math.min(wallH - 0.18, 2.3));
  const screenW = Math.min(innerW * 0.32, 1.1);
  const screenY = Math.max(0.9, Math.min(wallH - 0.45, 1.55));

  return (
    <group>
      {/* Animated digital promo screen on the back wall */}
      <group position={[innerW * 0.26, screenY, -innerD / 2 + 0.17]}>
        <Part m={toon("#0f172a")} s={[screenW + 0.08, 0.52, 0.05]} />
        <Part g={PLANE} m={M.digital} p={[0, 0, 0.027]} s={[screenW, 0.44, 1]} />
        <Part g={PLANE} m={M.digitalBand} p={[-screenW * 0.1, 0.08, 0.029]} s={[screenW * 0.7, 0.07, 1]} />
        <Part g={PLANE} m={M.digitalBand} p={[screenW * 0.12, -0.1, 0.029]} s={[screenW * 0.5, 0.05, 1]} />
      </group>

      {/* Winter: festive twinkling string lights along the pennant line */}
      {season === "winter" &&
        Array.from({ length: 7 }, (_, i) => {
          const u = i / 6;
          return (
            <Part
              key={`fest-${i}`}
              g={SPH}
              m={FESTIVE[i % 3]}
              p={[(u - 0.5) * innerW * 0.7, flagY - 0.04 - Math.sin(u * Math.PI) * 0.06, innerD * 0.05 + 0.04]}
              s={0.07}
            />
          );
        })}
      {/* Boutique turntable */}
      <group position={[innerW * 0.1, Y0, innerD * 0.12]}>
        <Part g={CYL} m={toon("#f8fafc")} p={[0, 0.04, 0]} s={[0.62, 0.08, 0.62]} />
        <Part ref={ringRef} g={TORUS} m={M.spotRing} p={[0, 0.1, 0]} r={[-Math.PI / 2, 0, 0]} s={0.72} />
        <group ref={spinRef} position={[0, 0.08, 0]}>
          <Part g={CYL} m={toon("#cbd5e1")} p={[0, 0.06, 0]} s={[0.5, 0.04, 0.5]} />
          <Part g={CYL} m={toon("#475569")} p={[0, 0.16, 0]} s={[0.03, 0.18, 0.03]} />
          <Part g={CONE} m={toon(dress)} p={[0, 0.42, 0]} s={[0.34, 0.42, 0.34]} />
          <Part g={CYL} m={toon("#fde7d4")} p={[0, 0.7, 0]} s={[0.14, 0.24, 0.12]} />
          <Part g={SPH} m={toon("#fde7d4")} p={[0, 0.92, 0]} s={0.16} />
          <Part g={CONE} m={toon("#1f2937")} p={[0, 1.02, 0]} s={[0.2, 0.08, 0.2]} />
          <Part m={toon("#facc15")} p={[0.17, 0.5, 0.04]} s={[0.1, 0.09, 0.05]} />
        </group>
      </group>

      {/* Friendly cashier behind the counter */}
      <group ref={cashierRef} position={[-innerW * 0.24, Y0, cashierZ]}>
        <Part g={CYL} m={toon("#2563eb")} p={[0, 0.55, 0]} s={[0.24, 0.5, 0.2]} />
        <Part g={SPH} m={toon("#fcd9b6")} p={[0, 0.94, 0]} s={0.22} />
        <Part g={CYL} m={toon("#ef4444")} p={[0, 1.07, 0]} s={[0.2, 0.05, 0.2]} />
        <Part m={toon("#111827")} p={[-0.05, 0.96, 0.1]} s={[0.025, 0.035, 0.02]} />
        <Part m={toon("#111827")} p={[0.05, 0.96, 0.1]} s={[0.025, 0.035, 0.02]} />
        <Part m={toon("#2563eb")} p={[-0.15, 0.6, 0]} s={[0.06, 0.28, 0.06]} r={[0, 0, 0.2]} />
        <group ref={armRef} position={[0.13, 0.74, 0]}>
          <Part m={toon("#2563eb")} p={[0, -0.13, 0]} s={[0.06, 0.26, 0.06]} />
          <Part g={SPH} m={toon("#fcd9b6")} p={[0, -0.3, 0]} s={0.09} />
        </group>
      </group>

      {/* Fluttering ceiling sale pennants */}
      <Part m={toon("#e2e8f0")} p={[0, flagY + 0.02, innerD * 0.05]} s={[innerW * 0.7, 0.015, 0.015]} />
      {PENNANT_COLORS.map((c, i) => (
        <group
          key={c}
          ref={(el) => {
            flagRefs.current[i] = el;
          }}
          position={[(i - 1) * innerW * 0.22, flagY, innerD * 0.05]}
        >
          <Part g={TRI} m={toon(c)} p={[0, -0.16, 0]} s={[0.3, 0.3, 0.04]} r={[0, 0, Math.PI]} />
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// FOODCOURT / HOTEL RESTAURANT — tossing chef, sauté flame, steam, menu / candles
// ---------------------------------------------------------------------------
const RESTAURANT_TABLES: ReadonlyArray<readonly [number, number]> = [
  [-0.28, -0.02],
  [0, -0.02],
  [0.28, -0.02],
];

function KitchenProps({ type, innerW, innerD, wallH, phase }: PropsCore) {
  const isHotel = type === "hotel_restaurant";
  const chefRef = useRef<THREE.Group>(null);
  const armRef = useRef<THREE.Group>(null);
  const panRef = useRef<THREE.Group>(null);
  const flameRef = useRef<THREE.Mesh>(null);
  const steamRefs = useRef<Array<THREE.Mesh | null>>([]);
  const signRef = useRef<THREE.Group>(null);
  const haloRefs = useRef<Array<THREE.Mesh | null>>([]);
  const candleRefs = useRef<Array<THREE.Mesh | null>>([]);

  const chefX = isHotel ? innerW * 0.37 : -innerW * 0.12;
  const chefZ = isHotel ? -innerD / 2 + 0.32 : -innerD / 2 + 0.2;
  const stoveZ = isHotel ? chefZ + 0.4 : -innerD / 2 + 0.5;
  const stoveTopY = isHotel ? 0.84 : 0.98;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + phase;
    if (chefRef.current) {
      chefRef.current.position.y = Y0 + Math.abs(Math.sin(t * 4.6)) * 0.04;
      chefRef.current.rotation.y = Math.sin(t * 0.9) * 0.18;
    }
    // Vigorous pan toss: sharp flick every ~0.9 s
    const toss = Math.max(0, Math.sin(t * 7));
    if (armRef.current) armRef.current.rotation.x = -1.25 - toss * 0.45;
    if (panRef.current) panRef.current.rotation.x = 1.25 + toss * 0.75 - 0.2;
    if (flameRef.current) {
      const f = 0.7 + Math.sin(t * 27) * 0.18 + Math.sin(t * 13) * 0.12 + toss * 0.35;
      flameRef.current.scale.set(0.12 * (0.9 + 0.2 * Math.sin(t * 17)), 0.2 * f, 0.12);
      flameRef.current.rotation.y = t * 3;
    }
    for (let i = 0; i < 4; i++) {
      const puff = steamRefs.current[i];
      if (!puff) continue;
      const c = (t * 0.45 + i * 0.25) % 1;
      puff.position.set(
        chefX + (i - 1.5) * 0.12 + Math.sin(t * 1.6 + i * 2) * 0.08,
        stoveTopY + 0.05 + c * 1.0,
        stoveZ + Math.cos(t * 1.3 + i) * 0.06,
      );
      puff.scale.setScalar(0.06 + c * 0.22 * (1 - c * 0.35));
    }
    if (signRef.current) {
      signRef.current.rotation.y = t * 0.6;
      signRef.current.position.y = Math.min(wallH - 0.32, 2.05) + Math.sin(t * 1.4) * 0.03;
    }
    for (let i = 0; i < 3; i++) {
      const h = haloRefs.current[i];
      if (h) h.scale.setScalar(0.24 + Math.sin(t * 11 + i * 2.1) * 0.025 + Math.sin(t * 4.3 + i) * 0.02);
      const c = candleRefs.current[i];
      if (c) {
        const f = 0.85 + Math.sin(t * 19 + i * 1.7) * 0.12 + Math.sin(t * 31 + i) * 0.06;
        c.scale.set(0.035 * (1.05 - (f - 0.85)), 0.09 * f, 0.035);
        c.rotation.z = Math.sin(t * 7.3 + i * 2.4) * 0.12;
      }
    }
  });

  return (
    <group>
      {isHotel && (
        // Compact hotel kitchen line (stove block) so the chef has a counter to cook at
        <group position={[chefX, Y0, stoveZ]}>
          <Part m={toon("#94a3b8")} p={[0, 0.34, 0]} s={[0.62, 0.68, 0.36]} />
          <Part m={toon("#1f2937")} p={[0, 0.7, 0]} s={[0.64, 0.04, 0.38]} />
          <Part g={CYL} m={M.flame} p={[-0.14, 0.73, 0]} s={[0.12, 0.015, 0.12]} />
        </group>
      )}

      {/* Bobbing chef in puffy toque */}
      <group ref={chefRef} position={[chefX, Y0, chefZ]}>
        <Part g={CYL} m={toon("#f8fafc")} p={[0, 0.55, 0]} s={[0.26, 0.55, 0.22]} />
        <Part m={toon("#ef4444")} p={[0, 0.78, 0.1]} s={[0.16, 0.05, 0.04]} />
        <Part g={SPH} m={toon("#fcd9b6")} p={[0, 0.96, 0]} s={0.22} />
        <Part g={CYL} m={toon("#ffffff")} p={[0, 1.1, 0]} s={[0.18, 0.1, 0.18]} />
        <Part g={SPH} m={toon("#ffffff")} p={[0, 1.2, 0]} s={[0.28, 0.2, 0.28]} />
        <Part m={toon("#111827")} p={[-0.05, 0.98, 0.1]} s={[0.025, 0.035, 0.02]} />
        <Part m={toon("#111827")} p={[0.05, 0.98, 0.1]} s={[0.025, 0.035, 0.02]} />
        <Part m={toon("#f8fafc")} p={[-0.16, 0.62, 0.04]} s={[0.06, 0.26, 0.06]} r={[-0.5, 0, 0.15]} />
        {/* Pan arm (pivot at shoulder, reaching out over the counter) */}
        <group ref={armRef} position={[0.14, 0.76, 0]}>
          <Part m={toon("#f8fafc")} p={[0, -0.13, 0]} s={[0.06, 0.26, 0.06]} />
          <Part g={SPH} m={toon("#fcd9b6")} p={[0, -0.28, 0]} s={0.08} />
          <group ref={panRef} position={[0, -0.3, 0]}>
            <Part m={toon("#1f2937")} p={[0, 0, 0.1]} s={[0.03, 0.03, 0.2]} />
            <Part g={CYL} m={toon("#334155")} p={[0, 0, 0.28]} s={[0.22, 0.04, 0.22]} />
            <Part g={SPH} m={toon("#f59e0b")} p={[0.03, 0.03, 0.27]} s={[0.07, 0.03, 0.05]} />
            <Part ref={flameRef} g={CONE} m={M.flame} p={[0, 0.12, 0.28]} s={[0.12, 0.2, 0.12]} />
            <Part g={SPH} m={M.flameCore} p={[0, 0.06, 0.28]} s={0.06} />
          </group>
        </group>
      </group>

      {/* Rising cooking steam */}
      {[0, 1, 2, 3].map((i) => (
        <Part
          key={i}
          ref={(el) => {
            steamRefs.current[i] = el;
          }}
          g={SPH}
          m={M.steam}
          p={[chefX, stoveTopY, stoveZ]}
          s={0.1}
        />
      ))}

      {/* Food court: rotating neon menu cube sign */}
      {!isHotel && (
        <group ref={signRef} position={[innerW * 0.26, 2, -innerD * 0.12]}>
          <Part m={toon("#e2e8f0")} p={[0, 0.3, 0]} s={[0.015, 0.3, 0.015]} />
          <Part m={toon("#1e1b4b")} p={[0, 0, 0]} s={[0.4, 0.26, 0.4]} />
          <Part m={M.menuNeon} p={[0, 0, 0]} s={[0.42, 0.18, 0.36]} />
          <Part m={M.menuNeon} p={[0, 0, 0]} s={[0.36, 0.18, 0.42]} />
        </group>
      )}

      {/* Hotel restaurant: flickering candlelight halos on dining tables */}
      {isHotel &&
        RESTAURANT_TABLES.map(([fx, fz], i) => (
          <Part
            key={i}
            ref={(el) => {
              haloRefs.current[i] = el;
            }}
            g={SPH}
            m={M.candleHalo}
            p={[innerW * fx, Y0 + 0.86, innerD * fz]}
            s={0.24}
          />
        ))}
      {/* Flickering candle flames (per-room phase so tables never flicker in unison) */}
      {isHotel &&
        RESTAURANT_TABLES.map(([fx, fz], i) => (
          <group key={`cd-${i}`} position={[innerW * fx, Y0 + 0.72, innerD * fz]}>
            <Part g={CYL} m={toon("#fef3c7")} p={[0, 0.05, 0]} s={[0.04, 0.1, 0.04]} />
            <Part
              ref={(el) => {
                candleRefs.current[i] = el;
              }}
              g={CONE}
              m={M.candleFlame}
              p={[0, 0.15, 0]}
              s={[0.035, 0.09, 0.035]}
            />
          </group>
        ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// CINEMA — cycling movie screen + shimmering projector beam
// ---------------------------------------------------------------------------
function CinemaProps({ innerW, innerD, wallH, phase }: PropsCore) {
  const beamRef = useRef<THREE.Mesh>(null);
  const lensRef = useRef<THREE.Mesh>(null);

  const screenW = innerW * 0.62;
  const screenH = Math.min(1.5, Math.max(0.8, wallH * 0.42), screenW * 0.5);
  const screenY = Math.max(Y0 + 0.4 + screenH / 2, Math.min(wallH * 0.52, 2.4));
  const screenZ = -innerD * 0.44;
  const projY = Math.max(screenY + 0.25, Math.min(wallH - 0.25, 3.6));
  const projZ = innerD * 0.4;
  const dz = projZ - screenZ;
  const dy = projY - screenY;
  const len = Math.sqrt(dz * dz + dy * dy) - 0.12;
  const tilt = Math.PI / 2 - Math.atan2(dy, dz);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + phase;
    if (beamRef.current) {
      const sh = 1 + Math.sin(t * 31) * 0.012 + Math.sin(t * 7.3) * 0.01;
      beamRef.current.scale.set(screenW * 0.98 * sh, len, screenH * 0.98 * sh);
    }
    if (lensRef.current) lensRef.current.scale.setScalar(0.09 + Math.sin(t * 29) * 0.008);
  });

  return (
    <group>
      {/* Screen frame + animated luminous picture */}
      <Part m={toon("#111827")} p={[0, screenY, screenZ - 0.03]} s={[screenW + 0.14, screenH + 0.14, 0.04]} />
      <Part m={M.screen} p={[0, screenY, screenZ]} s={[screenW, screenH, 0.02]} />

      {/* Projection booth port */}
      <group position={[0, projY, projZ]}>
        <Part m={toon("#334155")} p={[0, 0, 0.12]} s={[0.36, 0.26, 0.3]} />
        <Part ref={lensRef} g={SPH} m={M.lens} p={[0, 0, -0.04]} s={0.09} />
      </group>

      {/* Volumetric beam: tip at projector, base on the screen */}
      <group position={[0, (projY + screenY) / 2, (projZ - 0.06 + screenZ) / 2]} rotation={[tilt, 0, 0]}>
        <Part ref={beamRef} g={BEAM} m={M.beam} s={[screenW, len, screenH]} />
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// ARCADE — claw gantry, spinning holo prize cube, cycling CRT panels
// ---------------------------------------------------------------------------
const CRT_MATS = [M.crt0, M.crt1, M.crt2] as const;

function ArcadeProps({ innerW, innerD, phase }: PropsCore) {
  const gantryRef = useRef<THREE.Group>(null);
  const cableRef = useRef<THREE.Mesh>(null);
  const clawRef = useRef<THREE.Group>(null);
  const fingersRef = useRef<Array<THREE.Mesh | null>>([]);
  const prizeRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + phase;
    // 6 s cycle: sweep 0–3.6 s, drop 3.6–4.5, grab, lift 4.8–6
    const cyc = t % 6;
    if (gantryRef.current) {
      const sweep = cyc < 3.6 ? cyc : 3.6;
      gantryRef.current.position.x = Math.sin(sweep * 1.7 + 0.4) * 0.17;
      gantryRef.current.position.z = Math.cos(sweep * 1.25) * 0.16;
    }
    let drop = 0;
    if (cyc >= 3.6 && cyc < 4.5) drop = (cyc - 3.6) / 0.9;
    else if (cyc >= 4.5 && cyc < 4.8) drop = 1;
    else if (cyc >= 4.8) drop = 1 - (cyc - 4.8) / 1.2;
    const drop01 = drop * drop * (3 - 2 * drop);
    if (clawRef.current) clawRef.current.position.y = -0.06 - drop01 * 0.3;
    if (cableRef.current) {
      const l = 0.06 + drop01 * 0.3;
      cableRef.current.scale.set(0.012, l, 0.012);
      cableRef.current.position.y = -l / 2;
    }
    const close = cyc >= 4.4 && cyc < 5.8 ? 0.15 : 0.55;
    for (let i = 0; i < 3; i++) {
      const f = fingersRef.current[i];
      if (f) f.rotation.x = close;
    }
    if (prizeRef.current) {
      prizeRef.current.rotation.y = t * 1.8;
      prizeRef.current.rotation.x = t * 0.9;
      prizeRef.current.position.y = 1.15 + Math.sin(t * 2.2) * 0.06;
    }
  });

  const caseX = innerW * 0.28;
  const caseZ = innerD * 0.2;
  const cabZ = -innerD * 0.28 + 0.305;

  return (
    <group>
      {/* Claw machine interior (case top at ~1.1) */}
      <group position={[caseX, Y0 + 1.06, caseZ]}>
        <group ref={gantryRef}>
          <Part m={toon("#94a3b8")} p={[0, 0, 0]} s={[0.1, 0.04, 0.1]} />
          <Part ref={cableRef} g={CYL} m={toon("#e2e8f0")} p={[0, -0.03, 0]} s={[0.012, 0.06, 0.012]} />
          <group ref={clawRef} position={[0, -0.06, 0]}>
            <Part g={SPH} m={M.claw} p={[0, 0, 0]} s={0.07} />
            {[0, 1, 2].map((i) => (
              <group key={i} rotation={[0, (i * Math.PI * 2) / 3, 0]}>
                <Part
                  ref={(el) => {
                    fingersRef.current[i] = el;
                  }}
                  m={M.claw}
                  p={[0, -0.05, 0.03]}
                  s={[0.018, 0.09, 0.018]}
                  r={[0.55, 0, 0]}
                />
              </group>
            ))}
          </group>
        </group>
      </group>

      {/* Spinning holographic prize cube */}
      <group ref={prizeRef} position={[-innerW * 0.24, 1.15, innerD * 0.18]}>
        <Part m={M.prize} s={0.2} />
        <Part g={TORUS} m={M.spotRing} r={[Math.PI / 2, 0, 0]} s={0.28} />
      </group>
      <Part g={CYL} m={toon("#4c1d95")} p={[-innerW * 0.24, Y0 + 0.3, innerD * 0.18]} s={[0.34, 0.6, 0.34]} />
      <Part g={CYL} m={M.crt2} p={[-innerW * 0.24, Y0 + 0.61, innerD * 0.18]} s={[0.36, 0.03, 0.36]} />

      {/* Pulsing CRT screen panels on the three back cabinets */}
      {CRT_MATS.map((mat, i) => (
        <Part key={i} m={mat} p={[(i - 1) * innerW * 0.28, Y0 + 0.84, cabZ]} s={[0.44, 0.34, 0.012]} />
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// SPORT CENTER — basketball shooting arcs between hoops + scoreboard glow
// ---------------------------------------------------------------------------
const BALL_R = 0.12;

function SportProps({ innerW, innerD, wallH, phase }: PropsCore) {
  const ballRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);

  const rimX = Math.max(0.5, innerW * 0.4 - 0.42);
  const rimY = Y0 + 2.18;
  const startX = rimX - 0.55;
  const apex = Math.max(0.5, Math.min(1.3, wallH - rimY - 0.3));
  const boardY = Math.min(Math.max(wallH * 0.76, 1.2), 3.2);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime() + phase;
    const seg = t / 2.6;
    const n = Math.floor(seg);
    const u = seg - n;
    const dir = n % 2 === 0 ? 1 : -1; // +1 → shooting at the right hoop
    const x0 = -dir * startX;
    const x1 = dir * rimX;
    let x: number;
    let y: number;
    if (u < 0.62) {
      const s = u / 0.62;
      x = x0 + (x1 - x0) * s;
      y = Y0 + BALL_R + (rimY - Y0 - BALL_R) * s + 4 * (apex + 0.6) * s * (1 - s);
    } else if (u < 0.76) {
      const s = (u - 0.62) / 0.14;
      x = x1;
      y = rimY - (rimY - Y0 - BALL_R) * s * s;
    } else {
      const b = (u - 0.76) / 0.24;
      x = x1 - dir * b * (rimX - startX) * 2;
      y = Y0 + BALL_R + Math.abs(Math.sin(b * Math.PI * 2)) * 0.55 * (1 - b);
    }
    if (ballRef.current) ballRef.current.position.set(x, y, Math.sin(t * 0.8) * innerD * 0.08);
    if (spinRef.current) spinRef.current.rotation.z -= Math.min(delta, 0.1) * 9 * dir;
    if (shadowRef.current) {
      shadowRef.current.position.set(x, Y0 + 0.03, Math.sin(t * 0.8) * innerD * 0.08);
      const k = Math.max(0.35, 1 - (y - Y0) / 3);
      shadowRef.current.scale.set(0.26 * k, 0.01, 0.26 * k);
    }
  });

  return (
    <group>
      <group ref={ballRef} position={[0, Y0 + BALL_R, 0]}>
        <group ref={spinRef}>
          <Part g={SPH} m={toon("#f97316")} s={BALL_R * 2} />
          <Part g={TORUS} m={toon("#431407")} s={[BALL_R * 1.9, BALL_R * 1.9, BALL_R * 0.6]} />
          <Part g={TORUS} m={toon("#431407")} r={[0, Math.PI / 2, 0]} s={[BALL_R * 1.9, BALL_R * 1.9, BALL_R * 0.6]} />
        </group>
      </group>
      <Part ref={shadowRef} g={CYL} m={toon("#78350f")} p={[0, Y0 + 0.03, 0]} s={[0.26, 0.01, 0.26]} />

      {/* Scoreboard glow halo + blinking digits (in front of the existing board) */}
      <Part m={M.scoreboard} p={[0, boardY, -innerD / 2 + 0.28]} s={[2.1, 0.82, 0.02]} />
      <Part m={M.scoreDigits} p={[-0.45, boardY, -innerD / 2 + 0.3]} s={[0.42, 0.3, 0.01]} />
      <Part m={M.scoreDigits} p={[0.45, boardY, -innerD / 2 + 0.3]} s={[0.42, 0.3, 0.01]} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// KID CENTER — bouncing ball-pit balls, spinning ceiling mobile, rocking seesaw
// ---------------------------------------------------------------------------
const PIT_BALLS: ReadonlyArray<{ c: string; x: number; z: number; sp: number; h: number; ph: number }> = [
  { c: "#f43f5e", x: -0.16, z: -0.1, sp: 3.4, h: 0.38, ph: 0 },
  { c: "#facc15", x: 0.14, z: -0.06, sp: 2.9, h: 0.46, ph: 1.3 },
  { c: "#38bdf8", x: -0.05, z: 0.14, sp: 3.8, h: 0.32, ph: 2.4 },
  { c: "#4ade80", x: 0.17, z: 0.15, sp: 3.1, h: 0.42, ph: 3.7 },
];

function KidProps({ innerW, innerD, wallH, phase }: PropsCore) {
  const ballRefs = useRef<Array<THREE.Mesh | null>>([]);
  const mobileRef = useRef<THREE.Group>(null);
  const plankRef = useRef<THREE.Group>(null);

  const mobileY = Math.max(1.3, Math.min(wallH - 0.1, 2.3));

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + phase;
    for (let i = 0; i < 4; i++) {
      const b = ballRefs.current[i];
      if (!b) continue;
      const pb = PIT_BALLS[i];
      const s = Math.abs(Math.sin(t * pb.sp + pb.ph));
      b.position.y = 0.42 + s * pb.h;
      const squash = s < 0.12 ? 0.8 + s * 1.6 : 1;
      b.scale.set(0.13 / Math.sqrt(squash), 0.13 * squash, 0.13 / Math.sqrt(squash));
    }
    if (mobileRef.current) {
      mobileRef.current.rotation.y = t * 0.45;
      mobileRef.current.rotation.z = Math.sin(t * 0.8) * 0.05;
    }
    if (plankRef.current) plankRef.current.rotation.z = Math.sin(t * 1.8) * 0.26;
  });

  return (
    <group>
      {/* Ball pit bouncers (pit at back-left) */}
      <group position={[-innerW * 0.2, Y0, -innerD * 0.14]}>
        {PIT_BALLS.map((pb, i) => (
          <Part
            key={pb.c}
            ref={(el) => {
              ballRefs.current[i] = el;
            }}
            g={SPH}
            m={toon(pb.c)}
            p={[pb.x, 0.42, pb.z]}
            s={0.13}
          />
        ))}
      </group>

      {/* Star & planet ceiling mobile */}
      <group position={[innerW * 0.05, mobileY, innerD * 0.04]}>
        <Part m={toon("#e2e8f0")} p={[0, 0.15, 0]} s={[0.012, 0.3, 0.012]} />
        <group ref={mobileRef}>
          <Part m={toon("#a78bfa")} s={[0.9, 0.025, 0.025]} />
          <Part m={toon("#a78bfa")} s={[0.025, 0.025, 0.9]} />
          {/* hanging strings */}
          <Part m={toon("#e2e8f0")} p={[0.44, -0.12, 0]} s={[0.008, 0.24, 0.008]} />
          <Part m={toon("#e2e8f0")} p={[-0.44, -0.16, 0]} s={[0.008, 0.32, 0.008]} />
          <Part m={toon("#e2e8f0")} p={[0, -0.1, 0.44]} s={[0.008, 0.2, 0.008]} />
          <Part m={toon("#e2e8f0")} p={[0, -0.14, -0.44]} s={[0.008, 0.28, 0.008]} />
          <Part g={STAR} m={toon("#fde047")} p={[0.44, -0.3, 0]} s={[0.18, 0.2, 0.07]} />
          <Part g={SPH} m={toon("#f9a8d4")} p={[-0.44, -0.38, 0]} s={0.16} />
          <Part g={TORUS} m={toon("#fcd34d")} p={[-0.44, -0.38, 0]} r={[Math.PI / 2.4, 0, 0]} s={0.2} />
          <Part g={SPH} m={toon("#93c5fd")} p={[0, -0.26, 0.44]} s={0.13} />
          <Part g={STAR} m={toon("#86efac")} p={[0, -0.34, -0.44]} s={[0.14, 0.16, 0.06]} />
        </group>
      </group>

      {/* Rocking wooden seesaw on the green play mat */}
      <group position={[innerW * 0.04, Y0, innerD * 0.2]}>
        <Part g={TRI} m={toon("#b45309")} p={[0, 0.13, 0]} s={[0.24, 0.26, 0.2]} />
        <group ref={plankRef} position={[0, 0.27, 0]}>
          <Part m={toon("#d97706")} s={[1.05, 0.04, 0.16]} />
          <Part m={toon("#f43f5e")} p={[-0.46, 0.05, 0]} s={[0.13, 0.06, 0.15]} />
          <Part m={toon("#38bdf8")} p={[0.46, 0.05, 0]} s={[0.13, 0.06, 0.15]} />
          <Part g={CYL} m={toon("#facc15")} p={[-0.4, 0.12, 0]} s={[0.025, 0.14, 0.025]} />
          <Part g={CYL} m={toon("#facc15")} p={[0.4, 0.12, 0]} s={[0.025, 0.14, 0.025]} />
          <Part m={toon("#facc15")} p={[-0.4, 0.19, 0]} s={[0.025, 0.025, 0.16]} />
          <Part m={toon("#facc15")} p={[0.4, 0.19, 0]} s={[0.025, 0.025, 0.16]} />
        </group>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// SKI — slalom racer carving S-turns, tow-rope handle, snow flurries
// ---------------------------------------------------------------------------
const FLAKES = 6;

function SkiProps({ innerW, innerD, wallH, phase }: PropsCore) {
  const skierRef = useRef<THREE.Group>(null);
  const leanRef = useRef<THREE.Group>(null);
  const handleRef = useRef<THREE.Group>(null);
  const flakeRefs = useRef<Array<THREE.Mesh | null>>([]);

  // Mirror SkiInterior's slope geometry
  const run = innerW * 0.72;
  const rise = Math.max(1.2, wallH * 0.72);
  const slopeD = innerD * 0.62;
  const slopeZ = -innerD / 2 + 0.15 + slopeD / 2;
  const x0 = -innerW / 2 + 0.15;
  const slopeAng = Math.atan2(rise, run);
  const railZ = slopeZ + slopeD / 2 + 0.1;
  const railLen = Math.sqrt(run * run + rise * rise);
  const surfaceY = (x: number) => Y0 + rise * (1 - (x - x0) / run);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + phase;
    // Racer: 5 s run from the start deck to the bottom
    const u = (t / 5) % 1;
    const sx = x0 + 0.35 + u * (run - 0.45);
    const carve = Math.sin(u * Math.PI * 6);
    if (skierRef.current) {
      skierRef.current.position.set(sx, surfaceY(sx) + 0.03, slopeZ + carve * slopeD * 0.3);
      skierRef.current.rotation.y = -Math.cos(u * Math.PI * 6) * 0.55;
    }
    if (leanRef.current) leanRef.current.rotation.x = carve * 0.32;

    // Tow handle: 7 s climb up the side rail
    const v = (t / 7) % 1;
    const hx = x0 + run * (1 - v);
    if (handleRef.current) handleRef.current.position.set(hx, surfaceY(hx) + 0.42, railZ);

    // Drifting snow
    const top = Math.max(1.4, wallH - 0.1);
    for (let i = 0; i < FLAKES; i++) {
      const f = flakeRefs.current[i];
      if (!f) continue;
      const c = (t * (0.11 + i * 0.013) + i / FLAKES) % 1;
      f.position.set(
        (((i * 0.37) % 1) - 0.5) * innerW * 0.8 + Math.sin(t * 0.9 + i * 1.7) * 0.18,
        top - c * (top - Y0),
        (((i * 0.61) % 1) - 0.5) * innerD * 0.7 + Math.cos(t * 0.7 + i) * 0.12,
      );
      f.rotation.y = t + i;
    }
  });

  return (
    <group>
      {/* Slalom racer */}
      <group ref={skierRef}>
        <group ref={leanRef}>
          <group rotation={[0, 0, -slopeAng]}>
            {/* skis */}
            <Part m={toon("#facc15")} p={[0, 0.01, -0.05]} s={[0.42, 0.015, 0.035]} />
            <Part m={toon("#facc15")} p={[0, 0.01, 0.05]} s={[0.42, 0.015, 0.035]} />
            {/* body in a racing tuck */}
            <Part m={toon("#1e3a8a")} p={[0, 0.12, 0]} s={[0.07, 0.2, 0.14]} r={[0, 0, -0.35]} />
            <Part m={toon("#dc2626")} p={[0.04, 0.3, 0]} s={[0.12, 0.2, 0.16]} r={[0, 0, -0.6]} />
            <Part g={SPH} m={toon("#f8fafc")} p={[0.1, 0.43, 0]} s={0.13} />
            <Part m={toon("#0ea5e9")} p={[0.16, 0.43, 0]} s={[0.03, 0.04, 0.1]} />
            {/* poles */}
            <Part g={CYL} m={toon("#475569")} p={[-0.04, 0.2, -0.12]} s={[0.012, 0.36, 0.012]} r={[0, 0, 0.5]} />
            <Part g={CYL} m={toon("#475569")} p={[-0.04, 0.2, 0.12]} s={[0.012, 0.36, 0.012]} r={[0, 0, 0.5]} />
          </group>
        </group>
      </group>

      {/* Tow-rope rail along the front edge of the run */}
      <Part
        g={CYL}
        m={toon("#64748b")}
        p={[x0 + run / 2, Y0 + rise / 2 + 0.44, railZ]}
        r={[0, 0, Math.PI / 2 - slopeAng]}
        s={[0.018, railLen, 0.018]}
      />
      <group ref={handleRef} position={[x0 + run, Y0 + 0.42, railZ]}>
        <Part m={toon("#94a3b8")} p={[0, -0.09, 0]} s={[0.012, 0.18, 0.012]} />
        <Part g={TORUS} m={M.towGlow} p={[0, -0.2, 0]} s={0.09} />
      </group>

      {/* Snow flurries */}
      {Array.from({ length: FLAKES }, (_, i) => (
        <Part
          key={i}
          ref={(el) => {
            flakeRefs.current[i] = el;
          }}
          g={STAR}
          m={M.snow}
          p={[0, wallH, 0]}
          s={0.05 + (i % 3) * 0.012}
        />
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Root
// ---------------------------------------------------------------------------
type PropsCore = Omit<RoomLivingPropsInput, "doorRotY" | "nightGlow">;

function SharedTicker({ nightGlow }: { nightGlow: number }) {
  useFrame(({ clock }) => tickShared(clock.getElapsedTime(), nightGlow));
  return null;
}

export const RoomLivingPropsA = React.memo(function RoomLivingPropsA({
  type,
  variant,
  innerW,
  innerD,
  wallH,
  doorRotY,
  phase,
  nightGlow,
  season,
}: RoomLivingPropsInput) {
  if (!LIVING_PROPS_A_TYPES.has(type)) return null;
  const core: PropsCore = { type, variant, innerW, innerD, wallH, phase, season };
  return (
    <group rotation={[0, doorRotY, 0]}>
      <SharedTicker nightGlow={nightGlow} />
      {type === "mall" && <MallProps {...core} />}
      {(type === "foodcourt" || type === "hotel_restaurant") && <KitchenProps {...core} />}
      {type === "cinema" && <CinemaProps {...core} />}
      {type === "arcade" && <ArcadeProps {...core} />}
      {type === "sport_center" && <SportProps {...core} />}
      {type === "kid_center" && <KidProps {...core} />}
      {type === "ski" && <SkiProps {...core} />}
    </group>
  );
});

export default RoomLivingPropsA;
