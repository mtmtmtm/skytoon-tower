"use client";

/**
 * RoomLivingPropsB — 60-FPS shared-geometry animated environment props for
 * Living, Hotel, Wellness, Services & Landmark rooms:
 *   gym · pool · conference · hotel · hotel_single · residential ·
 *   hotel_counter · medical · security · housekeeping · garden · cathedral
 *
 * Performance contract:
 *  - Every geometry is one of five module-level unit primitives (zero inline geometry).
 *  - Static colours come from the shared `getToonMaterial` cache (never mutated here).
 *  - Animated glow colours live in module-level MeshBasicMaterials ticked ONCE per frame.
 *  - Per-room motion is pure ref position / rotation / scale / visible writes.
 *  - No per-frame allocations. No castShadow on any animated prop.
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
  /** Seasonal accents (garden butterflies → autumn moths / winter rest) */
  season?: Season;
}

export const LIVING_PROPS_B_TYPES: ReadonlySet<RoomType> = new Set<RoomType>([
  "gym",
  "pool",
  "conference",
  "hotel",
  "hotel_single",
  "residential",
  "hotel_counter",
  "medical",
  "security",
  "housekeeping",
  "garden",
  "cathedral",
]);

// ---------------------------------------------------------------------------
// Module-level shared unit geometries
// ---------------------------------------------------------------------------
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const SPH = new THREE.SphereGeometry(0.5, 10, 8);
const TORUS = new THREE.TorusGeometry(0.5, 0.22, 6, 14);
const PLANE = new THREE.PlaneGeometry(1, 1);

const Y0 = 0.12;

function fract(v: number) {
  return v - Math.floor(v);
}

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
  gymGreen: basic("#34d399"),
  gymCyan: basic("#22d3ee"),
  gymLed: basic("#4ade80"),
  chrome: basic("#f8fafc"),
  ripple: basic("#7dd3fc", { transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }),
  bubble: basic("#ffffff", { transparent: true, opacity: 0.62, depthWrite: false }),
  chart0: basic("#22d3ee"),
  chart1: basic("#fbbf24"),
  chart2: basic("#34d399"),
  chart3: basic("#f472b6"),
  phoneLed: basic("#67e8f9"),
  lampHalo: additive("#fbbf24", 0.42),
  windowGlow: additive("#fde68a", 0.12),
  curtain: basic("#f8fafc", { transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }),
  tvWarm: basic("#fb923c"),
  tvCool: basic("#38bdf8"),
  bell: basic("#fde047"),
  monitor: basic("#67e8f9"),
  ecg: basic("#4ade80"),
  ecgDim: basic("#86efac"),
  surgical: additive("#ecfeff", 0.5),
  radar: basic("#34d399"),
  radarSweep: additive("#34d399", 0.32),
  ledRed: basic("#ef4444"),
  ledCyan: basic("#22d3ee"),
  ledGreen: basic("#4ade80"),
  soap: basic("#ffffff", { transparent: true, opacity: 0.55, depthWrite: false }),
  sunGold: additive("#fbbf24", 0.18),
  sunAmber: additive("#f59e0b", 0.14),
  lantern: basic("#fde047"),
  pond: basic("#5eead4", { transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
  caustic: additive("#bae6fd", 0.16),
  glint: basic("#ffffff", { transparent: true, opacity: 0.8, depthWrite: false }),
};

const C = {
  gold: new THREE.Color("#facc15"),
  goldHot: new THREE.Color("#fff7ae"),
  chrome: new THREE.Color("#e2e8f0"),
  chromeHot: new THREE.Color("#f8fafc"),
  led: new THREE.Color("#22c55e"),
  ledHot: new THREE.Color("#bbf7d0"),
  cyan: new THREE.Color("#0891b2"),
  cyanHot: new THREE.Color("#cffafe"),
  tvWarm: new THREE.Color("#fb923c"),
  tvCool: new THREE.Color("#38bdf8"),
  ecg: new THREE.Color("#4ade80"),
  ecgHot: new THREE.Color("#ecfccb"),
};

let lastTick = -1;
/** Colour / opacity shimmers shared by every mounted room. Night strength stays per-mesh. */
function tickShared(t: number) {
  if (t === lastTick) return;
  lastTick = t;

  M.chrome.color.copy(C.chrome).lerp(C.chromeHot, 0.5 + 0.5 * Math.sin(t * 2.4));
  M.gymLed.color.copy(C.led).lerp(C.ledHot, 0.5 + 0.5 * Math.sin(t * 4.2));
  M.bell.color.copy(C.gold).lerp(C.goldHot, 0.5 + 0.5 * Math.sin(t * 3.4));
  M.lantern.color.copy(C.gold).lerp(C.goldHot, 0.5 + 0.5 * Math.sin(t * 1.7));
  M.monitor.color.copy(C.cyan).lerp(C.cyanHot, 0.5 + 0.5 * Math.sin(t * 2.2));
  M.ecg.color.copy(C.ecg).lerp(C.ecgHot, 0.5 + 0.5 * Math.sin(t * 6.5));

  const beam = 0.78 + 0.22 * Math.sin(t * 0.8);
  M.sunGold.opacity = 0.12 + 0.08 * beam;
  M.sunAmber.opacity = 0.1 + 0.07 * Math.sin(t * 0.8 + 1.2);
  M.ripple.opacity = 0.26 + 0.16 * Math.sin(t * 1.5);
  M.pond.opacity = 0.32 + 0.18 * Math.sin(t * 1.45);
  M.surgical.opacity = 0.32 + 0.16 * Math.sin(t * 1.15);
  M.windowGlow.opacity = 0.07 + 0.04 * Math.sin(t * 0.6);
  M.caustic.opacity = 0.1 + 0.07 * (0.5 + 0.5 * Math.sin(t * 2.3) * Math.sin(t * 1.1 + 0.7));
  M.glint.opacity = 0.35 + 0.5 * Math.max(0, Math.sin(t * 4.7));

  const flick = 0.82 + 0.18 * Math.sin(t * 13);
  M.tvWarm.color.copy(C.tvWarm).multiplyScalar(flick);
  M.tvCool.color.copy(C.tvCool).multiplyScalar(0.78 + 0.22 * Math.sin(t * 9 + 1.4));
}

function setBelt(a: THREE.Object3D | null, b: THREE.Object3D | null, t: number, speed: number) {
  if (!a || !b) return;
  const u = fract(t * speed);
  a.position.z = (u - 0.5) * 1.05;
  b.position.z = (fract(u + 0.5) - 0.5) * 1.05;
}

function setBar(mesh: THREE.Object3D, t: number, i: number, slide: number) {
  const h = 0.15 + 0.64 * (0.5 + 0.5 * Math.sin(t * 1.15 + i * 1.2 + slide));
  mesh.scale.y = h;
  mesh.position.y = h * 0.5;
}

function setRipple(mesh: THREE.Object3D, t: number, i: number) {
  const u = fract(t * 0.4 + i * 0.333);
  mesh.visible = u > 0.05;
  const s = 0.16 + u * 1.3;
  mesh.scale.set(s, s, 0.1);
}

function setRise(
  mesh: THREE.Object3D,
  t: number,
  i: number,
  x: number,
  z: number,
  y0: number,
  rise: number,
  size: number,
) {
  const cyc = fract(t * 0.46 + i * 0.333);
  mesh.position.set(
    x + Math.sin(t * 2 + i * 1.7) * 0.06,
    y0 + cyc * rise,
    z + Math.cos(t * 1.6 + i) * 0.05,
  );
  mesh.scale.setScalar(Math.max(0.012, Math.sin(cyc * Math.PI) * size));
}

function placeButterfly(
  g: THREE.Group | null,
  left: THREE.Group | null,
  right: THREE.Group | null,
  treeX: number,
  treeZ: number,
  ang: number,
  yBob: number,
  flap: number,
) {
  if (!g) return;
  g.position.set(treeX + Math.cos(ang) * 0.46, 1.02 + Math.sin(yBob) * 0.14, treeZ + Math.sin(ang) * 0.4);
  g.rotation.y = -ang + Math.PI / 2;
  if (left) left.rotation.z = 0.3 + flap * 0.85;
  if (right) right.rotation.z = -0.3 - flap * 0.85;
}

function setTv(warm: THREE.Object3D | null, cool: THREE.Object3D | null, t: number, nightGlow: number) {
  if (!warm || !cool) return;
  const n = Math.sin(t * 8.4) * Math.sin(t * 2.7);
  const on = n > -0.55;
  warm.visible = on && n > 0;
  cool.visible = on && n <= 0;
  const s = (0.92 + nightGlow * 0.2) * (on ? 1 : 0.82);
  warm.scale.set(0.6 * s, 0.32 * s, 1);
  cool.scale.set(0.6 * s, 0.32 * s, 1);
}

// ---------------------------------------------------------------------------
// Tiny render helper — props are static per room, so allocations stay off the frame path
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
  /* animated props never intercept build / inspect clicks */
}

const toon = getToonMaterial;

type PropsCore = Omit<RoomLivingPropsInput, "doorRotY">;

// ---------------------------------------------------------------------------
// GYM — scrolling belt bars, bobbing chrome barbell, pulsing timer LED
// ---------------------------------------------------------------------------
function GymProps({ innerW, innerD, wallH, phase, variant }: PropsCore) {
  const beltA = useRef<THREE.Mesh>(null);
  const beltB = useRef<THREE.Mesh>(null);
  const beltC = useRef<THREE.Mesh>(null);
  const beltD = useRef<THREE.Mesh>(null);
  const bellRef = useRef<THREE.Group>(null);
  const ledRef = useRef<THREE.Mesh>(null);
  const pace = 0.85 + (variant % 3) * 0.16;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    setBelt(beltA.current, beltB.current, t, pace);
    setBelt(beltC.current, beltD.current, t + 0.37, pace * 0.92);
    if (bellRef.current) bellRef.current.position.y = 1.06 + Math.sin(t * 2.15) * 0.05;
    const led = ledRef.current;
    if (led) {
      const k = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 4.2));
      led.scale.set(0.16 * k, 0.08 * k, 0.03);
    }
  });

  const zc = -innerD * 0.14 + 0.14;
  const ledY = Math.min(wallH * 0.64, 1.72);
  const stripe: V3 = [0.46, 0.025, 0.08];

  return (
    <group>
      <group position={[-innerW * 0.24, 0.34, zc]}>
        <Part ref={beltA} m={M.gymGreen} s={stripe} />
        <Part ref={beltB} m={M.gymGreen} s={stripe} />
      </group>
      <group position={[innerW * 0.08, 0.34, zc]}>
        <Part ref={beltC} m={M.gymCyan} s={stripe} />
        <Part ref={beltD} m={M.gymCyan} s={stripe} />
      </group>

      <group ref={bellRef} position={[innerW * 0.32, 1.06, innerD * 0.05]}>
        <Part g={CYL} m={M.chrome} r={[0, 0, Math.PI / 2]} s={[0.07, 0.52, 0.07]} />
        <Part g={CYL} m={toon("#cbd5e1")} p={[-0.24, 0, 0]} r={[0, 0, Math.PI / 2]} s={[0.18, 0.07, 0.18]} />
        <Part g={CYL} m={toon("#cbd5e1")} p={[0.24, 0, 0]} r={[0, 0, Math.PI / 2]} s={[0.18, 0.07, 0.18]} />
      </group>

      <Part m={toon("#0f172a")} p={[-innerW * 0.08, ledY, -innerD / 2 + 0.16]} s={[0.52, 0.24, 0.04]} />
      <Part ref={ledRef} m={M.gymLed} p={[-innerW * 0.08, ledY, -innerD / 2 + 0.19]} s={[0.16, 0.08, 0.03]} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// POOL — drifting floats, expanding ripples, jacuzzi-corner bubbles
// ---------------------------------------------------------------------------
function PoolProps({ innerW, innerD, phase, variant }: PropsCore) {
  const ringRef = useRef<THREE.Group>(null);
  const ballRef = useRef<THREE.Group>(null);
  const rip0 = useRef<THREE.Mesh>(null);
  const rip1 = useRef<THREE.Mesh>(null);
  const rip2 = useRef<THREE.Mesh>(null);
  const bub0 = useRef<THREE.Mesh>(null);
  const bub1 = useRef<THREE.Mesh>(null);
  const bub2 = useRef<THREE.Mesh>(null);
  const causticA = useRef<THREE.Mesh>(null);
  const causticB = useRef<THREE.Mesh>(null);
  const glintRefs = useRef<Array<THREE.Mesh | null>>([]);

  const cx = -innerW * 0.08;
  const ampX = innerW * 0.16;
  const ampZ = innerD * 0.14;
  const jx = innerW * 0.16;
  const jz = innerD * 0.2;
  const drift = 0.9 + (variant % 2) * 0.15;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    const ring = ringRef.current;
    if (ring) {
      ring.position.set(
        cx + Math.sin(t * 0.42 * drift) * ampX,
        0.3 + Math.sin(t * 2.3) * 0.03,
        Math.cos(t * 0.36 * drift) * ampZ,
      );
      ring.rotation.y = t * 0.45;
      ring.rotation.z = Math.sin(t * 1.2) * 0.16;
    }
    const ball = ballRef.current;
    if (ball) {
      ball.position.set(
        cx + Math.sin(t * 0.31 * drift + 2.1) * ampX * 0.82,
        0.34 + Math.sin(t * 2.5 + 1) * 0.035,
        Math.cos(t * 0.28 * drift + 1.3) * ampZ,
      );
      ball.rotation.y = t * 0.7;
      ball.rotation.x = Math.sin(t * 0.55) * 0.35;
    }
    if (rip0.current) setRipple(rip0.current, t, 0);
    if (rip1.current) setRipple(rip1.current, t, 1);
    if (rip2.current) setRipple(rip2.current, t, 2);
    if (bub0.current) setRise(bub0.current, t, 0, jx, jz, 0.26, 0.55, 0.08);
    if (bub1.current) setRise(bub1.current, t, 1, jx + 0.08, jz - 0.06, 0.26, 0.5, 0.06);
    if (bub2.current) setRise(bub2.current, t, 2, jx - 0.06, jz + 0.05, 0.26, 0.6, 0.07);
    // Shimmering water caustics: two counter-drifting light sheets + twinkling glints
    const ca = causticA.current;
    if (ca) {
      ca.rotation.z = t * 0.12;
      ca.scale.set(innerW * (0.5 + Math.sin(t * 0.9) * 0.04), innerD * (0.46 + Math.cos(t * 0.7) * 0.04), 1);
    }
    const cb = causticB.current;
    if (cb) {
      cb.rotation.z = -t * 0.09 + 0.8;
      cb.position.x = cx + Math.sin(t * 0.5) * innerW * 0.05;
    }
    for (let i = 0; i < 4; i++) {
      const g = glintRefs.current[i];
      if (!g) continue;
      const k = fract(t * 0.6 + i * 0.27);
      g.position.set(cx + Math.sin(i * 2.3 + Math.floor(t * 0.6 + i * 0.27) * 1.7) * innerW * 0.2, 0.245, Math.cos(i * 1.9 + Math.floor(t * 0.6 + i * 0.27) * 2.3) * innerD * 0.18);
      g.scale.setScalar(0.05 * Math.sin(k * Math.PI));
    }
  });

  return (
    <group>
      <group ref={ringRef} position={[cx, 0.3, 0]}>
        <Part g={TORUS} m={toon("#fb7185")} r={[Math.PI / 2, 0, 0]} s={0.48} />
        <Part g={TORUS} m={toon("#fda4af")} r={[Math.PI / 2, 0, 0.5]} s={0.28} />
      </group>
      <group ref={ballRef} position={[cx + 0.4, 0.34, 0.3]}>
        <Part g={SPH} m={toon("#f8fafc")} s={0.32} />
        <Part m={toon("#ef4444")} s={[0.34, 0.07, 0.34]} />
        <Part m={toon("#facc15")} r={[0, 0, Math.PI / 2]} s={[0.07, 0.34, 0.34]} />
        <Part m={toon("#2563eb")} r={[Math.PI / 2, 0, 0]} s={[0.34, 0.34, 0.07]} />
      </group>

      <Part ref={rip0} g={TORUS} m={M.ripple} p={[cx, 0.24, 0]} r={[Math.PI / 2, 0, 0]} />
      <Part ref={rip1} g={TORUS} m={M.ripple} p={[cx - innerW * 0.1, 0.24, innerD * 0.1]} r={[Math.PI / 2, 0, 0]} />
      <Part ref={rip2} g={TORUS} m={M.ripple} p={[cx + innerW * 0.08, 0.24, -innerD * 0.1]} r={[Math.PI / 2, 0, 0]} />

      <Part ref={causticA} g={PLANE} m={M.caustic} p={[cx, 0.232, 0]} r={[-Math.PI / 2, 0, 0]} s={[innerW * 0.5, innerD * 0.46, 1]} />
      <Part ref={causticB} g={PLANE} m={M.caustic} p={[cx, 0.236, 0]} r={[-Math.PI / 2, 0, 0.8]} s={[innerW * 0.34, innerD * 0.3, 1]} />
      {[0, 1, 2, 3].map((i) => (
        <Part
          key={`gl-${i}`}
          ref={(el) => {
            glintRefs.current[i] = el;
          }}
          g={SPH}
          m={M.glint}
          p={[cx, 0.245, 0]}
          s={0.001}
        />
      ))}

      <Part ref={bub0} g={SPH} m={M.bubble} p={[jx, 0.4, jz]} s={0.06} />
      <Part ref={bub1} g={SPH} m={M.bubble} p={[jx, 0.5, jz]} s={0.05} />
      <Part ref={bub2} g={SPH} m={M.bubble} p={[jx, 0.45, jz]} s={0.05} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// CONFERENCE — live bar chart on the back wall + blinking speakerphone
// ---------------------------------------------------------------------------
const CHARTS = [M.chart0, M.chart1, M.chart2, M.chart3] as const;

function ConferenceProps({ innerW, innerD, wallH, phase, variant }: PropsCore) {
  const bar0 = useRef<THREE.Mesh>(null);
  const bar1 = useRef<THREE.Mesh>(null);
  const bar2 = useRef<THREE.Mesh>(null);
  const bar3 = useRef<THREE.Mesh>(null);
  const ledRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase + (variant % 4) * 0.4;
    const slide = Math.sin(t * 0.34) * 2.4;
    if (bar0.current) setBar(bar0.current, t, 0, slide);
    if (bar1.current) setBar(bar1.current, t, 1, slide);
    if (bar2.current) setBar(bar2.current, t, 2, slide);
    if (bar3.current) setBar(bar3.current, t, 3, slide);
    const led = ledRef.current;
    if (led) led.scale.setScalar(Math.sin(t * 5.6) > 0 ? 0.075 : 0.03);
  });

  const sx = innerW * 0.1;
  const sy = Math.min(wallH * 0.58, 1.55);
  const sz = -innerD / 2 + 0.2;
  const bars = [bar0, bar1, bar2, bar3];

  return (
    <group>
      <Part m={toon("#0f172a")} p={[sx, sy, sz]} s={[1.55, 0.92, 0.06]} />
      <group position={[sx, sy - 0.38, sz + 0.05]}>
        {bars.map((ref, i) => (
          <Part key={i} ref={ref} m={CHARTS[i]} p={[(i - 1.5) * 0.3, 0.2, 0]} s={[0.16, 0.4, 0.04]} />
        ))}
      </group>
      <Part g={CYL} m={toon("#1e293b")} p={[innerW * 0.06, 0.66, 0]} s={[0.18, 0.05, 0.18]} />
      <Part ref={ledRef} g={SPH} m={M.phoneLed} p={[innerW * 0.06, 0.71, 0]} s={0.06} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// HOTEL & SINGLE — breathing lamp, swaying sheers, flickering TV
// ---------------------------------------------------------------------------
function HotelProps({ type, innerW, innerD, wallH, phase, nightGlow }: PropsCore) {
  const curtainL = useRef<THREE.Group>(null);
  const curtainR = useRef<THREE.Group>(null);
  const lampRef = useRef<THREE.Mesh>(null);
  const tvW = useRef<THREE.Mesh>(null);
  const tvC = useRef<THREE.Mesh>(null);
  const single = type === "hotel_single";

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    if (curtainL.current) curtainL.current.rotation.y = Math.sin(t * 0.85) * 0.16;
    if (curtainR.current) curtainR.current.rotation.y = -Math.sin(t * 0.85 + 0.7) * 0.16;
    const lamp = lampRef.current;
    if (lamp) {
      const breathe = 0.86 + Math.sin(t * 1.5) * 0.12;
      lamp.scale.setScalar(0.34 * breathe * (0.6 + nightGlow * 0.95));
    }
    setTv(tvW.current, tvC.current, t, nightGlow);
  });

  const cz = -innerD / 2 + 0.1;
  const ch = Math.min(wallH * 0.58, 1.28);
  const cy = wallH * 0.42;
  const cx = Math.min(innerW * 0.28, 1.15);
  const lampPos: V3 = single ? [innerW * 0.3, 0.76, -0.22] : [0, 0.92, -innerD * 0.32];
  const tvPos: V3 = single ? [innerW / 2 - 0.14, 1.02, 0.02] : [innerW / 2 - 0.16, 1.18, innerD * 0.02];

  return (
    <group>
      <Part g={CYL} m={toon("#cbd5e1")} p={[0, cy + ch * 0.5, cz]} r={[0, 0, Math.PI / 2]} s={[0.035, cx * 2 + 0.2, 0.035]} />
      <Part g={PLANE} m={M.windowGlow} p={[0, cy, cz - 0.03]} s={[cx * 1.15, ch * 0.82, 1]} />
      <group ref={curtainL} position={[-cx, cy + ch * 0.5, cz]}>
        <Part g={PLANE} m={M.curtain} p={[0, -ch * 0.5, 0]} s={[0.46, ch, 1]} />
      </group>
      <group ref={curtainR} position={[cx, cy + ch * 0.5, cz]}>
        <Part g={PLANE} m={M.curtain} p={[0, -ch * 0.5, 0]} s={[0.46, ch, 1]} />
      </group>

      <Part ref={lampRef} g={SPH} m={M.lampHalo} p={lampPos} s={0.34} />

      <group position={tvPos} rotation={[0, -Math.PI / 2, 0]}>
        <Part m={toon("#0f172a")} s={[0.7, 0.42, 0.05]} />
        <Part ref={tvW} g={PLANE} m={M.tvWarm} p={[0, 0, 0.04]} s={[0.6, 0.32, 1]} />
        <Part ref={tvC} g={PLANE} m={M.tvCool} p={[0, 0, 0.045]} s={[0.6, 0.32, 1]} />
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// RESIDENTIAL — spinning ceiling fan, flickering TV, cozy table lamp
// ---------------------------------------------------------------------------
const FAN_YAW = [0, Math.PI / 2, Math.PI, Math.PI * 1.5] as const;

function ResidentialProps({ innerW, innerD, wallH, phase, variant, nightGlow }: PropsCore) {
  const fanRef = useRef<THREE.Group>(null);
  const lampRef = useRef<THREE.Mesh>(null);
  const tvW = useRef<THREE.Mesh>(null);
  const tvC = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    if (fanRef.current) fanRef.current.rotation.y = t * (1.8 + (variant % 3) * 0.35);
    const lamp = lampRef.current;
    if (lamp) {
      const breathe = 0.88 + Math.sin(t * 1.35) * 0.1;
      lamp.scale.setScalar(0.28 * breathe * (0.62 + nightGlow * 0.9));
    }
    setTv(tvW.current, tvC.current, t + 0.8, nightGlow);
  });

  const fanY = Math.max(1.12, Math.min(wallH - 0.08, 2.15));
  const tvX = -innerW * 0.16 + ((variant % 3) - 1) * 0.12;

  return (
    <group>
      <Part g={CYL} m={toon("#64748b")} p={[0, fanY + 0.06, 0]} s={[0.04, 0.12, 0.04]} />
      <group ref={fanRef} position={[0, fanY, 0]}>
        <Part g={CYL} m={toon("#475569")} s={[0.14, 0.05, 0.14]} />
        {FAN_YAW.map((yaw) => (
          <group key={yaw} rotation={[0, yaw, 0]}>
            <Part m={toon("#f8fafc")} p={[0, 0, 0.3]} r={[0.22, 0, 0]} s={[0.12, 0.018, 0.5]} />
          </group>
        ))}
      </group>

      <group position={[tvX, 0.78, -innerD / 2 + 0.24]}>
        <Part m={toon("#0f172a")} s={[0.72, 0.42, 0.05]} />
        <Part ref={tvW} g={PLANE} m={M.tvWarm} p={[0, 0, 0.04]} s={[0.6, 0.32, 1]} />
        <Part ref={tvC} g={PLANE} m={M.tvCool} p={[0, 0, 0.045]} s={[0.6, 0.32, 1]} />
      </group>

      <Part g={CYL} m={toon("#d4a017")} p={[-innerW * 0.12, 0.4, innerD * 0.1]} s={[0.05, 0.32, 0.05]} />
      <Part ref={lampRef} g={SPH} m={M.lampHalo} p={[-innerW * 0.12, 0.62, innerD * 0.1]} s={0.26} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// HOTEL COUNTER — nodding, waving concierge, brass bell, check-in glow
// ---------------------------------------------------------------------------
function CounterProps({ innerW, phase, variant }: PropsCore) {
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const armRef = useRef<THREE.Group>(null);
  const bellRef = useRef<THREE.Mesh>(null);
  const monRef = useRef<THREE.Mesh>(null);
  const wave = 4 + (variant % 2) * 0.6;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    if (bodyRef.current) bodyRef.current.position.y = Y0 + Math.abs(Math.sin(t * 2.1)) * 0.02;
    if (headRef.current) {
      headRef.current.rotation.x = Math.sin(t * 1.75) * 0.2;
      headRef.current.rotation.y = Math.sin(t * 0.85) * 0.12;
    }
    if (armRef.current) {
      armRef.current.rotation.x = -0.4 + Math.sin(t * wave) * 0.72;
      armRef.current.rotation.z = -0.35 + Math.sin(t * wave) * 0.12;
    }
    const bell = bellRef.current;
    if (bell) {
      const s = 0.15 + Math.sin(t * 3.4) * 0.02;
      bell.scale.set(s, s, 0.06);
      bell.rotation.z = t * 0.6;
    }
    const mon = monRef.current;
    if (mon) {
      const g = 0.92 + Math.sin(t * 2.1) * 0.08;
      mon.scale.set(0.32 * g, 0.18 * g, 1);
    }
  });

  return (
    <group>
      <group ref={bodyRef} position={[-innerW * 0.22, Y0, -0.58]} rotation={[0, 0.35, 0]}>
        <Part g={CYL} m={toon("#991b1b")} p={[0, 0.72, 0]} s={[0.34, 0.5, 0.34]} />
        <group ref={headRef} position={[0, 1.14, 0]}>
          <Part g={SPH} m={toon("#fde6c4")} s={0.22} />
          <Part g={CYL} m={toon("#facc15")} p={[0, 0.14, 0]} s={[0.24, 0.08, 0.24]} />
        </group>
        <group ref={armRef} position={[0.18, 1.02, 0.04]}>
          <Part m={toon("#fde6c4")} p={[0, -0.12, 0.08]} s={[0.07, 0.26, 0.07]} />
          <Part g={SPH} m={toon("#fde6c4")} p={[0, -0.26, 0.16]} s={0.1} />
        </group>
      </group>

      <Part ref={bellRef} g={TORUS} m={M.bell} p={[-innerW * 0.18, 1.1, -0.14]} r={[Math.PI / 2, 0, 0]} s={0.16} />
      <Part ref={monRef} g={PLANE} m={M.monitor} p={[innerW * 0.16, 1.12, -0.18]} s={[0.32, 0.18, 1]} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// MEDICAL — racing ECG blip with a heartbeat spike, articulating exam light
// ---------------------------------------------------------------------------
function MedicalProps({ innerW, innerD, wallH, phase, nightGlow }: PropsCore) {
  const blipRef = useRef<THREE.Mesh>(null);
  const trailRef = useRef<THREE.Mesh>(null);
  const armRef = useRef<THREE.Group>(null);
  const glowRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    const u = fract(t * 0.95);
    const x = (u - 0.5) * 0.78;
    let spike = 0;
    if (u > 0.58 && u < 0.76) {
      const k = (u - 0.58) / 0.18;
      spike = Math.sin(k * Math.PI);
      if (k > 0.38 && k < 0.62) spike *= 1.45;
    }
    const blip = blipRef.current;
    if (blip) {
      blip.position.x = x;
      blip.position.y = spike * 0.18;
      blip.scale.setScalar(0.055 + spike * 0.04);
    }
    const trail = trailRef.current;
    if (trail) {
      const u2 = fract(u - 0.07);
      trail.position.x = (u2 - 0.5) * 0.78;
      trail.position.y = 0;
    }
    if (armRef.current) {
      armRef.current.rotation.z = Math.sin(t * 0.55) * 0.2;
      armRef.current.rotation.y = Math.sin(t * 0.32) * 0.28;
    }
    const glow = glowRef.current;
    if (glow) glow.scale.setScalar(0.18 * (0.85 + Math.sin(t * 1.15) * 0.1) * (0.75 + nightGlow * 0.5));
  });

  const my = Math.min(wallH * 0.58, 1.5);
  const lightY = Math.max(1.25, Math.min(wallH - 0.06, 2.2));

  return (
    <group>
      <group position={[innerW * 0.28, my, -innerD / 2 + 0.2]}>
        <Part m={toon("#0f172a")} s={[0.96, 0.56, 0.06]} />
        <Part m={toon("#042f2e")} p={[0, 0, 0.04]} s={[0.82, 0.42, 0.02]} />
        <Part m={M.ecgDim} p={[0, 0, 0.05]} s={[0.7, 0.02, 0.015]} />
        <Part ref={trailRef} g={SPH} m={M.ecgDim} p={[0, 0, 0.07]} s={0.04} />
        <Part ref={blipRef} g={SPH} m={M.ecg} p={[0, 0, 0.08]} s={0.06} />
      </group>

      <group ref={armRef} position={[-innerW * 0.18, lightY, -innerD * 0.06]}>
        <Part g={CYL} m={toon("#cbd5e1")} p={[0, -0.14, 0]} s={[0.04, 0.28, 0.04]} />
        <Part g={CYL} m={toon("#e2e8f0")} p={[0.16, -0.26, 0]} r={[0, 0, Math.PI / 2]} s={[0.035, 0.32, 0.035]} />
        <Part g={CYL} m={toon("#f8fafc")} p={[0.32, -0.34, 0]} s={[0.16, 0.06, 0.16]} />
        <Part ref={glowRef} g={SPH} m={M.surgical} p={[0.32, -0.4, 0]} s={0.18} />
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// SECURITY — emerald radar sweep + alternating CCTV LEDs
// ---------------------------------------------------------------------------
function SecurityProps({ innerD, wallH, phase, variant }: PropsCore) {
  const radarRef = useRef<THREE.Group>(null);
  const ledR = useRef<THREE.Mesh>(null);
  const ledC = useRef<THREE.Mesh>(null);
  const ledG = useRef<THREE.Mesh>(null);
  const spin = 1.45 + (variant % 3) * 0.25;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    if (radarRef.current) radarRef.current.rotation.z = -t * spin;
    const step = ((Math.floor(t * 2.4) % 3) + 3) % 3;
    const r = ledR.current;
    const c = ledC.current;
    const g = ledG.current;
    if (r) r.scale.setScalar(step === 0 ? 0.09 : 0.035);
    if (c) c.scale.setScalar(step === 1 ? 0.09 : 0.035);
    if (g) g.scale.setScalar(step === 2 ? 0.09 : 0.035);
  });

  const y = Math.min(wallH * 0.62, 1.48);
  const z = -innerD / 2 + 0.28;

  return (
    <group position={[0, y, z]}>
      <Part g={CYL} m={toon("#022c22")} r={[Math.PI / 2, 0, 0]} s={[0.62, 0.03, 0.62]} />
      <Part g={TORUS} m={toon("#064e3b")} s={0.46} />
      <Part g={TORUS} m={M.radar} s={0.24} />
      <group ref={radarRef}>
        <Part m={M.radar} p={[0.18, 0, 0.04]} s={[0.36, 0.028, 0.02]} />
        <Part g={PLANE} m={M.radarSweep} p={[0.12, -0.05, 0.03]} r={[0, 0, 0.5]} s={[0.32, 0.2, 1]} />
      </group>
      <Part ref={ledR} g={SPH} m={M.ledRed} p={[-0.24, -0.42, 0.04]} s={0.05} />
      <Part ref={ledC} g={SPH} m={M.ledCyan} p={[0, -0.42, 0.04]} s={0.05} />
      <Part ref={ledG} g={SPH} m={M.ledGreen} p={[0.24, -0.42, 0.04]} s={0.05} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// HOUSEKEEPING — spinning front-load drum + rising soap bubbles
// ---------------------------------------------------------------------------
function HousekeepingProps({ innerW, innerD, phase, variant }: PropsCore) {
  const drumRef = useRef<THREE.Group>(null);
  const bub0 = useRef<THREE.Mesh>(null);
  const bub1 = useRef<THREE.Mesh>(null);
  const bub2 = useRef<THREE.Mesh>(null);
  const spin = 2.4 + (variant % 3) * 0.45;
  const x = -innerW * 0.28;
  const z = innerD * 0.16;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    if (drumRef.current) drumRef.current.rotation.z = t * spin;
    if (bub0.current) setRise(bub0.current, t, 0, 0, 0.08, 0.86, 0.62, 0.07);
    if (bub1.current) setRise(bub1.current, t, 1, 0.1, 0.02, 0.86, 0.7, 0.06);
    if (bub2.current) setRise(bub2.current, t, 2, -0.08, 0.1, 0.86, 0.58, 0.055);
  });

  return (
    <group position={[x, Y0, z]}>
      <Part m={toon("#e0f2fe")} p={[0, 0.42, 0]} s={[0.72, 0.74, 0.64]} />
      <Part m={toon("#0284c7")} p={[0, 0.46, 0.3]} s={[0.5, 0.5, 0.04]} />
      <group ref={drumRef} position={[0, 0.46, 0.34]}>
        <Part g={TORUS} m={toon("#7dd3fc")} s={0.32} />
        <Part m={toon("#bae6fd")} s={[0.26, 0.035, 0.02]} />
        <Part m={toon("#bae6fd")} r={[0, 0, Math.PI / 2]} s={[0.26, 0.035, 0.02]} />
        <Part m={toon("#e0f2fe")} r={[0, 0, Math.PI / 4]} s={[0.22, 0.03, 0.02]} />
        <Part g={SPH} m={M.chrome} s={0.06} />
      </group>
      <Part ref={bub0} g={SPH} m={M.soap} p={[0, 0.9, 0.1]} s={0.05} />
      <Part ref={bub1} g={SPH} m={M.soap} p={[0.08, 1.0, 0.08]} s={0.04} />
      <Part ref={bub2} g={SPH} m={M.soap} p={[-0.06, 0.95, 0.12]} s={0.045} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// GARDEN — flapping butterflies around the canopy + a zen-pond ring
// ---------------------------------------------------------------------------
const BUTTERFLY_WINGS: Record<Season, [string, string, string, string]> = {
  spring: ["#fde047", "#facc15", "#fb7185", "#f472b6"],
  summer: ["#fde047", "#facc15", "#38bdf8", "#60a5fa"],
  autumn: ["#f59e0b", "#d97706", "#ea580c", "#c2410c"],
  winter: ["#e2e8f0", "#f8fafc", "#e2e8f0", "#f8fafc"],
};

function GardenProps({ phase, variant, season = "spring" }: PropsCore) {
  const buttA = useRef<THREE.Group>(null);
  const wingAL = useRef<THREE.Group>(null);
  const wingAR = useRef<THREE.Group>(null);
  const buttB = useRef<THREE.Group>(null);
  const wingBL = useRef<THREE.Group>(null);
  const wingBR = useRef<THREE.Group>(null);
  const pondRef = useRef<THREE.Mesh>(null);

  const m = variant % 2 ? -1 : 1;
  const treeX = -0.5 * m;
  const treeZ = -0.5;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    const flap = Math.sin(t * 16);
    placeButterfly(buttA.current, wingAL.current, wingAR.current, treeX, treeZ, t * 1.15, t * 3.4, flap);
    placeButterfly(buttB.current, wingBL.current, wingBR.current, treeX, treeZ, t * 0.95 + Math.PI, t * 3.8 + 1.2, Math.sin(t * 16 + 2.1));
    const pond = pondRef.current;
    if (pond) {
      const s = 0.32 + Math.sin(t * 1.5) * 0.1;
      pond.scale.set(s, s, 0.08);
    }
  });

  return (
    <group>
      {/* Winter: butterflies rest — a pair of drifting snow motes keeps the garden alive */}
      <group ref={buttA} scale={season === "winter" ? 0.55 : 1}>
        <Part g={SPH} m={toon(season === "winter" ? "#f8fafc" : "#1e293b")} s={0.06} />
        <group ref={wingAL} visible={season !== "winter"}>
          <Part m={toon(BUTTERFLY_WINGS[season][0])} p={[-0.09, 0, 0]} s={[0.16, 0.022, 0.11]} />
        </group>
        <group ref={wingAR} visible={season !== "winter"}>
          <Part m={toon(BUTTERFLY_WINGS[season][1])} p={[0.09, 0, 0]} s={[0.16, 0.022, 0.11]} />
        </group>
      </group>
      <group ref={buttB} scale={season === "winter" ? 0.55 : 1}>
        <Part g={SPH} m={toon(season === "winter" ? "#f8fafc" : "#1e293b")} s={0.055} />
        <group ref={wingBL} visible={season !== "winter"}>
          <Part m={toon(BUTTERFLY_WINGS[season][2])} p={[-0.08, 0, 0]} s={[0.15, 0.02, 0.1]} />
        </group>
        <group ref={wingBR} visible={season !== "winter"}>
          <Part m={toon(BUTTERFLY_WINGS[season][3])} p={[0.08, 0, 0]} s={[0.15, 0.02, 0.1]} />
        </group>
      </group>
      <Part ref={pondRef} g={TORUS} m={M.pond} p={[-treeX * 0.35, 0.18, 0.38]} r={[Math.PI / 2, 0, 0]} s={0.36} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// CATHEDRAL — additive stained-glass sunbeams + a swinging sanctuary lantern
// ---------------------------------------------------------------------------
function CathedralProps({ innerW, innerD, wallH, phase, nightGlow }: PropsCore) {
  const beamA = useRef<THREE.Mesh>(null);
  const beamB = useRef<THREE.Mesh>(null);
  const beamC = useRef<THREE.Mesh>(null);
  const lanternRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const beamH = Math.min(wallH * 0.9, 2.2);
  const hangY = Math.max(1.35, Math.min(wallH * 0.84, 2.35));

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    const night = 0.72 + nightGlow * 0.65;
    const a = beamA.current;
    const b = beamB.current;
    const c = beamC.current;
    if (a) {
      const p = night * (0.94 + Math.sin(t * 0.7) * 0.06);
      a.scale.set(1.15 * p, beamH * p, 1);
    }
    if (b) {
      const p = night * (0.94 + Math.sin(t * 0.7 + 1.1) * 0.06);
      b.scale.set(0.95 * p, beamH * 0.92 * p, 1);
    }
    if (c) {
      const p = night * (0.94 + Math.sin(t * 0.7 + 2.1) * 0.06);
      c.scale.set(1.35 * p, beamH * 0.8 * p, 1);
    }
    if (lanternRef.current) {
      lanternRef.current.rotation.z = Math.sin(t * 1.05) * 0.16;
      lanternRef.current.rotation.x = Math.sin(t * 0.65) * 0.04;
    }
    const halo = haloRef.current;
    if (halo) halo.scale.setScalar(0.24 * (0.88 + Math.sin(t * 1.6) * 0.1) * (0.65 + nightGlow * 0.8));
  });

  return (
    <group>
      <Part
        ref={beamA}
        g={PLANE}
        m={M.sunGold}
        p={[-innerW * 0.1, wallH * 0.38, -innerD * 0.02]}
        r={[0.95, 0.32, 0.12]}
        s={[1.15, beamH, 1]}
      />
      <Part
        ref={beamB}
        g={PLANE}
        m={M.sunAmber}
        p={[innerW * 0.1, wallH * 0.36, 0.15]}
        r={[1.02, -0.38, -0.08]}
        s={[0.95, beamH * 0.92, 1]}
      />
      <Part
        ref={beamC}
        g={PLANE}
        m={M.sunGold}
        p={[0, wallH * 0.32, innerD * 0.12]}
        r={[1.08, 0.04, 0]}
        s={[1.35, beamH * 0.8, 1]}
      />

      <group ref={lanternRef} position={[0, hangY, 0.4]}>
        <Part g={CYL} m={toon("#f59e0b")} p={[0, -0.1, 0]} s={[0.02, 0.2, 0.02]} />
        <Part g={CYL} m={M.lantern} p={[0, -0.28, 0]} s={[0.14, 0.18, 0.14]} />
        <Part ref={haloRef} g={SPH} m={M.lampHalo} p={[0, -0.28, 0]} s={0.24} />
        <Part g={SPH} m={toon("#fbbf24")} p={[0, -0.4, 0]} s={0.08} />
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// Root
// ---------------------------------------------------------------------------
function SharedTicker() {
  useFrame(({ clock }) => tickShared(clock.elapsedTime));
  return null;
}

export const RoomLivingPropsB = React.memo(function RoomLivingPropsB({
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
  if (!LIVING_PROPS_B_TYPES.has(type)) return null;
  const core: PropsCore = { type, variant, innerW, innerD, wallH, phase, nightGlow, season };
  return (
    <group rotation={[0, doorRotY, 0]}>
      <SharedTicker />
      {type === "gym" && <GymProps {...core} />}
      {type === "pool" && <PoolProps {...core} />}
      {type === "conference" && <ConferenceProps {...core} />}
      {(type === "hotel" || type === "hotel_single") && <HotelProps {...core} />}
      {type === "residential" && <ResidentialProps {...core} />}
      {type === "hotel_counter" && <CounterProps {...core} />}
      {type === "medical" && <MedicalProps {...core} />}
      {type === "security" && <SecurityProps {...core} />}
      {type === "housekeeping" && <HousekeepingProps {...core} />}
      {type === "garden" && <GardenProps {...core} />}
      {type === "cathedral" && <CathedralProps {...core} />}
    </group>
  );
});

export default RoomLivingPropsB;
