"use client";

/**
 * MuseumShowcase3D — Sky Museum gallery interior + upgraded-room prestige crests.
 *
 * Performance contract (60 FPS with many rooms mounted):
 *  - Every mesh uses a module-level shared unit geometry, scaled per mesh (no inline geometry).
 *  - Materials come from module-level caches (shared toon colours, quantised glow, glass, additive),
 *    all flagged `userData.shared` so RoomModels' lights-off pass never mutates them.
 *  - Zero `castShadow`; every decorative mesh has `raycast={NO_RAYCAST}` so build / inspect clicks
 *    always fall through to the room shell.
 *  - One `useFrame` per museum (ref transform writes only, zero allocations).
 *
 * Local frame matches RoomModels' interior furniture group (`rotation={[0, doorRotY, 0]}`):
 * +Z is the entrance side, -Z the back gallery wall, floor slab surface at y = 0.12.
 */

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { RelicId } from "@/game/types";
import { getToonMaterial } from "./CartoonMaterials";

// ---------------------------------------------------------------------------
// Shared unit geometries
// ---------------------------------------------------------------------------
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
const SPH = new THREE.SphereGeometry(0.5, 14, 10);
const CONE = new THREE.ConeGeometry(0.5, 1, 12);
const TORUS = new THREE.TorusGeometry(0.5, 0.08, 6, 24);
const HALF_TORUS = new THREE.TorusGeometry(0.5, 0.08, 6, 14, Math.PI);
const OCTA = new THREE.OctahedronGeometry(0.5, 0);
const PLANE = new THREE.PlaneGeometry(1, 1);
const BEAM = new THREE.ConeGeometry(0.5, 1, 16, 1, true);

const Y0 = 0.12;
const NO_RAYCAST = () => null;

// ---------------------------------------------------------------------------
// Shared material caches
// ---------------------------------------------------------------------------
const shadeMemo = new Map<string, string>();
function shadeColor(hex: string, f: number): string {
  if (f >= 0.999) return hex;
  const key = `${hex}|${f.toFixed(2)}`;
  const hit = shadeMemo.get(key);
  if (hit) return hit;
  const out = `#${new THREE.Color(hex).multiplyScalar(f).getHexString()}`;
  shadeMemo.set(key, out);
  return out;
}

function toon(color: string, shade: number): THREE.Material {
  return getToonMaterial(shadeColor(color, shade));
}

const glowCache = new Map<string, THREE.MeshStandardMaterial>();
function glow(color: string, emissive: string, intensity: number): THREE.MeshStandardMaterial {
  const q = Math.round(Math.max(0, intensity) * 10) / 10;
  const key = `${color}|${emissive}|${q}`;
  let mat = glowCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: q, roughness: 0.35, metalness: 0.15 });
    mat.userData.shared = true;
    glowCache.set(key, mat);
  }
  return mat;
}

const additiveCache = new Map<string, THREE.MeshBasicMaterial>();
function additive(color: string, opacity: number): THREE.MeshBasicMaterial {
  const q = Math.round(opacity * 20) / 20;
  const key = `${color}|${q}`;
  let mat = additiveCache.get(key);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: q,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    mat.userData.shared = true;
    additiveCache.set(key, mat);
  }
  return mat;
}

const GLASS_MAT = (() => {
  const m = new THREE.MeshStandardMaterial({
    color: "#dbeafe",
    transparent: true,
    opacity: 0.2,
    roughness: 0.05,
    metalness: 0.1,
    depthWrite: false,
  });
  m.userData.shared = true;
  return m;
})();

// ---------------------------------------------------------------------------
// Tiny mesh helper
// ---------------------------------------------------------------------------
type V3 = [number, number, number];
interface PartProps {
  g: THREE.BufferGeometry;
  m: THREE.Material;
  p?: V3;
  s?: V3 | number;
  r?: V3;
}
function P({ g, m, p, s, r }: PartProps) {
  return (
    <mesh
      geometry={g}
      material={m}
      position={p}
      scale={typeof s === "number" ? [s, s, s] : s}
      rotation={r}
      raycast={NO_RAYCAST}
    />
  );
}

// ---------------------------------------------------------------------------
// Centerpiece exhibits (nominal ~0.5 unit footprint, origin at display centre)
// ---------------------------------------------------------------------------
interface ExhibitProps {
  sh: number;
  gl: number; // glow multiplier (0 when lights off)
  spinRef: React.RefObject<THREE.Group | null>;
}

function TRexSkull({ sh }: ExhibitProps) {
  const bone = toon("#efe4c8", sh);
  const boneDark = toon("#d6c49c", sh);
  const socket = toon("#3b342b", sh);
  const tooth = toon("#fffbeb", sh);
  const teeth: React.ReactNode[] = [];
  for (let i = 0; i < 6; i++) {
    const z = 0.36 - i * 0.07;
    for (const sx of [-1, 1]) {
      teeth.push(<P key={`u${i}${sx}`} g={CONE} m={tooth} p={[sx * 0.085, -0.075, z]} s={[0.028, 0.07, 0.028]} r={[Math.PI, 0, 0]} />);
      if (i % 2 === 0) {
        teeth.push(<P key={`l${i}${sx}`} g={CONE} m={tooth} p={[sx * 0.075, -0.115, z - 0.03]} s={[0.022, 0.05, 0.022]} />);
      }
    }
  }
  return (
    <group position={[0, 0.02, -0.08]}>
      {/* Cranium & snout */}
      <P g={BOX} m={bone} p={[0, 0.03, 0]} s={[0.26, 0.2, 0.3]} />
      <P g={BOX} m={bone} p={[0, -0.0, 0.25]} s={[0.2, 0.15, 0.26]} />
      <P g={BOX} m={boneDark} p={[0, 0.07, 0.29]} s={[0.12, 0.05, 0.2]} r={[0.18, 0, 0]} />
      {/* Occipital frill & horn bosses */}
      <P g={BOX} m={boneDark} p={[0, 0.06, -0.17]} s={[0.3, 0.16, 0.06]} />
      {/* Orbital brow ridges */}
      <P g={BOX} m={boneDark} p={[-0.1, 0.14, 0.03]} s={[0.08, 0.04, 0.12]} r={[0, 0, 0.25]} />
      <P g={BOX} m={boneDark} p={[0.1, 0.14, 0.03]} s={[0.08, 0.04, 0.12]} r={[0, 0, -0.25]} />
      {/* Eye sockets & antorbital fenestrae */}
      <P g={SPH} m={socket} p={[-0.125, 0.07, 0.03]} s={[0.04, 0.07, 0.07]} />
      <P g={SPH} m={socket} p={[0.125, 0.07, 0.03]} s={[0.04, 0.07, 0.07]} />
      <P g={SPH} m={socket} p={[-0.1, 0.0, 0.2]} s={[0.03, 0.05, 0.09]} />
      <P g={SPH} m={socket} p={[0.1, 0.0, 0.2]} s={[0.03, 0.05, 0.09]} />
      {/* Nostrils */}
      <P g={SPH} m={socket} p={[-0.05, 0.04, 0.38]} s={0.03} />
      <P g={SPH} m={socket} p={[0.05, 0.04, 0.38]} s={0.03} />
      {/* Slightly agape lower jaw */}
      <group position={[0, -0.09, -0.08]} rotation={[0.16, 0, 0]}>
        <P g={BOX} m={boneDark} p={[0, -0.03, 0.2]} s={[0.2, 0.05, 0.42]} />
      </group>
      {teeth}
    </group>
  );
}

function GoldenPharaoh({ sh, gl }: ExhibitProps) {
  const gold = glow(shadeColor("#f6c544", sh), "#b7791f", 0.25 * gl);
  const lapis = toon("#1e40af", sh);
  const turq = toon("#2dd4bf", sh);
  const ink = toon("#111827", sh);
  const stripes: React.ReactNode[] = [];
  for (let i = 0; i < 6; i++) {
    const y = 0.1 - i * 0.05;
    const m = i % 2 === 0 ? gold : lapis;
    stripes.push(<P key={`l${i}`} g={BOX} m={m} p={[-0.15, y, 0.02]} s={[0.07, 0.05, 0.12]} />);
    stripes.push(<P key={`r${i}`} g={BOX} m={m} p={[0.15, y, 0.02]} s={[0.07, 0.05, 0.12]} />);
  }
  return (
    <group position={[0, 0.02, 0]}>
      {/* Broad collar (usekh) with jewel rings */}
      <P g={CYL} m={gold} p={[0, -0.2, 0]} s={[0.46, 0.06, 0.3]} />
      <P g={CYL} m={lapis} p={[0, -0.165, 0]} s={[0.38, 0.03, 0.25]} />
      <P g={CYL} m={turq} p={[0, -0.145, 0]} s={[0.3, 0.025, 0.2]} />
      {/* Nemes headdress (striped crown + lappets) */}
      <P g={BOX} m={gold} p={[0, 0.17, -0.02]} s={[0.3, 0.12, 0.24]} />
      <P g={BOX} m={lapis} p={[0, 0.17, -0.02]} s={[0.31, 0.03, 0.245]} />
      {stripes}
      {/* Golden face */}
      <P g={BOX} m={gold} p={[0, 0.0, 0.04]} s={[0.2, 0.24, 0.18]} />
      <P g={BOX} m={ink} p={[-0.05, 0.04, 0.135]} s={[0.06, 0.02, 0.01]} />
      <P g={BOX} m={ink} p={[0.05, 0.04, 0.135]} s={[0.06, 0.02, 0.01]} />
      <P g={BOX} m={lapis} p={[-0.05, 0.075, 0.135]} s={[0.07, 0.012, 0.01]} />
      <P g={BOX} m={lapis} p={[0.05, 0.075, 0.135]} s={[0.07, 0.012, 0.01]} />
      <P g={BOX} m={gold} p={[0, 0.0, 0.14]} s={[0.03, 0.06, 0.03]} />
      {/* Braided false beard */}
      <P g={CYL} m={lapis} p={[0, -0.15, 0.1]} s={[0.05, 0.1, 0.05]} />
      {/* Uraeus cobra */}
      <P g={CONE} m={gold} p={[0, 0.25, 0.1]} s={[0.04, 0.08, 0.04]} />
      <P g={SPH} m={turq} p={[0, 0.2, 0.115]} s={0.03} />
    </group>
  );
}

function StarMeteor({ gl, spinRef }: ExhibitProps) {
  const core = glow("#7c3aed", "#a855f7", 0.6 + 0.9 * gl);
  const crystal = glow("#22d3ee", "#06b6d4", 0.7 + 1.0 * gl);
  const dark = glow("#4c1d95", "#6d28d9", 0.3 + 0.4 * gl);
  return (
    <group>
      <P g={OCTA} m={core} s={[0.3, 0.38, 0.26]} r={[0.3, 0.4, 0.2]} />
      <P g={OCTA} m={dark} p={[0.06, -0.05, 0.05]} s={[0.24, 0.2, 0.28]} r={[0.8, 0.1, 0.5]} />
      <P g={CONE} m={crystal} p={[0.13, 0.1, 0.02]} s={[0.06, 0.2, 0.06]} r={[0, 0, -0.7]} />
      <P g={CONE} m={crystal} p={[-0.12, 0.08, 0.06]} s={[0.05, 0.17, 0.05]} r={[0.3, 0, 0.8]} />
      <P g={CONE} m={crystal} p={[0.02, -0.14, 0.1]} s={[0.05, 0.16, 0.05]} r={[2.4, 0, 0.2]} />
      <P g={CONE} m={crystal} p={[-0.04, 0.16, -0.08]} s={[0.045, 0.15, 0.045]} r={[-0.5, 0, 0.1]} />
      {/* Orbiting shimmer ring + sparks */}
      <group ref={spinRef} rotation={[1.15, 0, 0.25]}>
        <P g={TORUS} m={additive("#67e8f9", 0.55)} s={[0.52, 0.52, 0.25]} />
        <P g={SPH} m={additive("#f5d0fe", 0.9)} p={[0.26, 0, 0]} s={0.035} />
        <P g={SPH} m={additive("#a5f3fc", 0.9)} p={[-0.26, 0, 0]} s={0.03} />
      </group>
    </group>
  );
}

function ApolloCapsule({ sh }: ExhibitProps) {
  const white = toon("#f8fafc", sh);
  const orange = toon("#f97316", sh);
  const metal = toon("#94a3b8", sh);
  const dark = toon("#334155", sh);
  const panel = toon("#1d4ed8", sh);
  return (
    <group rotation={[0.22, 0, 0.1]}>
      {/* Command module cone */}
      <P g={CONE} m={white} p={[0, 0.12, 0]} s={[0.3, 0.24, 0.3]} />
      <P g={CYL} m={orange} p={[0, 0.06, 0]} s={[0.24, 0.035, 0.24]} />
      <P g={CYL} m={dark} p={[0, 0.25, 0]} s={[0.06, 0.03, 0.06]} />
      <P g={BOX} m={dark} p={[0, 0.13, 0.1]} s={[0.05, 0.04, 0.02]} r={[-0.5, 0, 0]} />
      {/* Heat shield */}
      <P g={CYL} m={dark} p={[0, -0.005, 0]} s={[0.31, 0.02, 0.31]} />
      {/* Service module */}
      <P g={CYL} m={white} p={[0, -0.11, 0]} s={[0.26, 0.2, 0.26]} />
      <P g={CYL} m={orange} p={[0, -0.09, 0]} s={[0.265, 0.03, 0.265]} />
      {/* Main engine bell & RCS thrusters */}
      <P g={CONE} m={metal} p={[0, -0.25, 0]} s={[0.12, 0.1, 0.12]} r={[Math.PI, 0, 0]} />
      <P g={CONE} m={metal} p={[0.13, -0.04, 0]} s={[0.03, 0.05, 0.03]} r={[0, 0, -Math.PI / 2]} />
      <P g={CONE} m={metal} p={[-0.13, -0.04, 0]} s={[0.03, 0.05, 0.03]} r={[0, 0, Math.PI / 2]} />
      {/* Solar fins */}
      <P g={BOX} m={panel} p={[0.28, -0.11, 0]} s={[0.22, 0.008, 0.1]} />
      <P g={BOX} m={panel} p={[-0.28, -0.11, 0]} s={[0.22, 0.008, 0.1]} />
      <P g={BOX} m={metal} p={[0.17, -0.11, 0]} s={[0.05, 0.012, 0.012]} />
      <P g={BOX} m={metal} p={[-0.17, -0.11, 0]} s={[0.05, 0.012, 0.012]} />
    </group>
  );
}

function JadeDragonVase({ sh, gl }: ExhibitProps) {
  const jade = glow(shadeColor("#10b981", sh), "#047857", 0.12 * gl);
  const celadon = toon("#a7f3d0", sh);
  const gold = toon("#e5b53a", sh);
  const rosewood = toon("#5b2a1a", sh);
  return (
    <group position={[0, -0.02, 0]}>
      {/* Rosewood stand */}
      <P g={CYL} m={rosewood} p={[0, -0.25, 0]} s={[0.26, 0.04, 0.26]} />
      {[0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        return <P key={i} g={BOX} m={rosewood} p={[Math.cos(a) * 0.1, -0.29, Math.sin(a) * 0.1]} s={[0.03, 0.04, 0.03]} />;
      })}
      {/* Vase body, shoulder, neck & lip */}
      <P g={SPH} m={jade} p={[0, -0.06, 0]} s={[0.3, 0.34, 0.3]} />
      <P g={CYL} m={celadon} p={[0, -0.2, 0]} s={[0.17, 0.05, 0.17]} />
      <P g={CYL} m={jade} p={[0, 0.17, 0]} s={[0.1, 0.16, 0.1]} />
      <P g={TORUS} m={gold} p={[0, 0.25, 0]} s={[0.13, 0.13, 0.2]} r={[Math.PI / 2, 0, 0]} />
      {/* Coiling gold dragon band & pale cloud bands */}
      <P g={TORUS} m={gold} p={[0, -0.04, 0]} s={[0.31, 0.31, 0.35]} r={[Math.PI / 2 + 0.3, 0.2, 0]} />
      <P g={TORUS} m={celadon} p={[0, 0.06, 0]} s={[0.25, 0.25, 0.25]} r={[Math.PI / 2, 0, 0]} />
      <P g={SPH} m={gold} p={[0.13, 0.02, 0.1]} s={0.05} />
      <P g={CONE} m={gold} p={[0.15, 0.06, 0.1]} s={[0.015, 0.05, 0.015]} r={[0, 0, -0.5]} />
      {/* Ring handles */}
      <P g={TORUS} m={gold} p={[0.11, 0.16, 0]} s={[0.06, 0.06, 0.1]} />
      <P g={TORUS} m={gold} p={[-0.11, 0.16, 0]} s={[0.06, 0.06, 0.1]} />
    </group>
  );
}

function CyberPrism({ gl, spinRef }: ExhibitProps) {
  return (
    <group>
      <P g={OCTA} m={additive("#22d3ee", 0.45)} s={[0.44, 0.56, 0.44]} />
      <group ref={spinRef}>
        <P g={OCTA} m={glow("#d946ef", "#e879f9", 0.8 + gl)} s={[0.26, 0.34, 0.26]} r={[0, Math.PI / 4, 0]} />
        <P g={OCTA} m={glow("#ffffff", "#a5f3fc", 1.0 + gl)} s={0.1} />
        <P g={TORUS} m={additive("#f0abfc", 0.6)} s={[0.36, 0.36, 0.2]} r={[Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
}

function RoyalCrown({ sh, gl }: ExhibitProps) {
  const gold = glow(shadeColor("#f5c542", sh), "#ca8a04", 0.3 * gl);
  const velvet = toon("#7f1d1d", sh);
  const ermine = toon("#f8fafc", sh);
  const ruby = glow("#e11d48", "#f43f5e", 0.4 + 0.8 * gl);
  const sapphire = glow("#2563eb", "#3b82f6", 0.3 + 0.6 * gl);
  const tassel = toon("#eab308", sh);
  const points: React.ReactNode[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const cx = Math.cos(a) * 0.13;
    const cz = Math.sin(a) * 0.13;
    points.push(<P key={`p${i}`} g={CONE} m={gold} p={[cx, 0.03, cz]} s={[0.05, 0.08, 0.05]} />);
    points.push(<P key={`g${i}`} g={SPH} m={i % 2 ? ermine : ruby} p={[cx, 0.08, cz]} s={0.028} />);
    points.push(<P key={`b${i}`} g={OCTA} m={i % 2 ? sapphire : ruby} p={[Math.cos(a + 0.5) * 0.142, -0.04, Math.sin(a + 0.5) * 0.142]} s={0.035} />);
  }
  return (
    <group position={[0, -0.05, 0]}>
      {/* Velvet cushion with gold tassels */}
      <P g={BOX} m={velvet} p={[0, -0.17, 0]} s={[0.4, 0.09, 0.4]} />
      <P g={SPH} m={velvet} p={[0, -0.13, 0]} s={[0.36, 0.06, 0.36]} />
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <P key={i} g={SPH} m={tassel} p={[sx * 0.2, -0.2, sz * 0.2]} s={0.035} />
      ))}
      {/* Ermine rim, gold band & jewels */}
      <P g={TORUS} m={ermine} p={[0, -0.09, 0]} s={[0.29, 0.29, 0.5]} r={[Math.PI / 2, 0, 0]} />
      <P g={CYL} m={gold} p={[0, -0.04, 0]} s={[0.28, 0.08, 0.28]} />
      {points}
      {/* Crossing arches, orb & cross */}
      <P g={HALF_TORUS} m={gold} p={[0, 0.0, 0]} s={[0.25, 0.28, 0.35]} />
      <P g={HALF_TORUS} m={gold} p={[0, 0.0, 0]} s={[0.25, 0.28, 0.35]} r={[0, Math.PI / 2, 0]} />
      <P g={SPH} m={velvet} p={[0, 0.04, 0]} s={[0.2, 0.16, 0.2]} />
      <P g={SPH} m={gold} p={[0, 0.17, 0]} s={0.05} />
      <P g={BOX} m={gold} p={[0, 0.23, 0]} s={[0.015, 0.07, 0.015]} />
      <P g={BOX} m={gold} p={[0, 0.235, 0]} s={[0.045, 0.015, 0.015]} />
      <P g={OCTA} m={ruby} p={[0, -0.04, 0.142]} s={0.05} />
    </group>
  );
}

const AMMONITE_SPIRAL: ReadonlyArray<{ x: number; y: number; s: number }> = (() => {
  const out: { x: number; y: number; s: number }[] = [];
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = i * 0.62;
    const r = 0.018 * Math.exp(a * 0.21);
    out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, s: 0.03 + r * 0.55 });
  }
  return out;
})();

function AmmoniteShell({ sh, gl }: ExhibitProps) {
  const gold = glow(shadeColor("#e9b949", sh), "#a16207", 0.22 * gl);
  const goldDark = toon("#b4832a", sh);
  const brass = toon("#c9a14a", sh);
  const wood = toon("#3f2a1d", sh);
  return (
    <group>
      {/* Brass cradle on walnut base */}
      <P g={BOX} m={wood} p={[0, -0.27, 0]} s={[0.36, 0.05, 0.2]} />
      <P g={CYL} m={brass} p={[-0.08, -0.2, 0]} s={[0.025, 0.12, 0.025]} />
      <P g={CYL} m={brass} p={[0.08, -0.2, 0]} s={[0.025, 0.12, 0.025]} />
      <P g={HALF_TORUS} m={brass} p={[0, -0.12, 0]} s={[0.24, 0.16, 0.25]} r={[0, 0, Math.PI]} />
      {/* Golden logarithmic spiral fossil standing upright */}
      <group position={[0, 0.03, 0]}>
        <P g={CYL} m={goldDark} s={[0.36, 0.06, 0.36]} r={[Math.PI / 2, 0, 0]} />
        {AMMONITE_SPIRAL.map((c, i) => (
          <P key={i} g={SPH} m={i % 3 === 0 ? goldDark : gold} p={[c.x, c.y, 0.025]} s={[c.s, c.s, c.s * 0.7]} />
        ))}
      </group>
    </group>
  );
}

function ClassicalBust({ sh }: ExhibitProps) {
  const marble = toon("#f1f5f9", sh);
  const marbleShade = toon("#cbd5e1", sh);
  const laurel = toon("#d4a72c", sh);
  return (
    <group position={[0, -0.02, 0]}>
      <P g={BOX} m={marbleShade} p={[0, -0.25, 0]} s={[0.24, 0.05, 0.24]} />
      <P g={CYL} m={marble} p={[0, -0.2, 0]} s={[0.12, 0.06, 0.12]} />
      {/* Shoulders & draped chest */}
      <P g={SPH} m={marble} p={[0, -0.1, 0]} s={[0.36, 0.2, 0.2]} />
      <P g={BOX} m={marbleShade} p={[0.05, -0.08, 0.08]} s={[0.04, 0.14, 0.03]} r={[0, 0, 0.5]} />
      {/* Neck, head, nose, hair curls */}
      <P g={CYL} m={marble} p={[0, 0.02, 0]} s={[0.08, 0.1, 0.08]} />
      <P g={SPH} m={marble} p={[0, 0.13, 0.01]} s={[0.17, 0.2, 0.18]} />
      <P g={BOX} m={marble} p={[0, 0.12, 0.1]} s={[0.025, 0.05, 0.03]} />
      <P g={SPH} m={marbleShade} p={[0, 0.2, -0.02]} s={[0.18, 0.1, 0.18]} />
      {/* Gold laurel wreath */}
      <P g={TORUS} m={laurel} p={[0, 0.18, 0.0]} s={[0.18, 0.18, 0.3]} r={[Math.PI / 2 - 0.15, 0, 0]} />
    </group>
  );
}

const EXHIBITS: Record<RelicId, (p: ExhibitProps) => React.ReactElement> = {
  t_rex_skull: TRexSkull,
  golden_pharaoh: GoldenPharaoh,
  star_meteor: StarMeteor,
  apollo_capsule: ApolloCapsule,
  jade_dragon: JadeDragonVase,
  cyber_prism: CyberPrism,
  royal_crown: RoyalCrown,
  ammonite_shell: AmmoniteShell,
};

/** Levitating exhibits bob more strongly; heavy artefacts just turn on a turntable. */
const LEVITATING: ReadonlySet<RelicId> = new Set<RelicId>(["star_meteor", "cyber_prism", "apollo_capsule"]);

const ART_PALETTES: ReadonlyArray<[string, string, string]> = [
  ["#1e3a8a", "#f59e0b", "#fde68a"], // starry night blues & gold
  ["#7c2d12", "#fb7185", "#fef3c7"], // sunset portrait
  ["#14532d", "#38bdf8", "#f0fdf4"], // landscape
];

// ---------------------------------------------------------------------------
// Museum interior
// ---------------------------------------------------------------------------
export interface MuseumInterior3DProps {
  innerW: number;
  innerD: number;
  wallH: number;
  exhibitId?: RelicId | null;
  upgradeLevel?: number;
  nightGlow: number;
  lit: boolean;
  shade: number;
  phase: number;
}

export const MuseumInterior3D = React.memo(function MuseumInterior3D({
  innerW,
  innerD,
  wallH,
  exhibitId,
  upgradeLevel = 1,
  nightGlow,
  lit,
  shade,
  phase,
}: MuseumInterior3DProps) {
  const exhibitRef = useRef<THREE.Group | null>(null);
  const spinRef = useRef<THREE.Group | null>(null);
  const coinRef = useRef<THREE.Group | null>(null);
  const spotRef = useRef<THREE.Group | null>(null);
  const ringRef = useRef<THREE.Mesh | null>(null);

  const relic = exhibitId ?? null;
  const levitate = relic !== null && LEVITATING.has(relic);
  const sh = shade;
  const gl = lit ? 1 : 0;
  const ng = lit ? nightGlow : 0;
  const lv = Math.max(1, Math.min(3, Math.round(upgradeLevel)));

  const px = 0;
  const pz = -innerD * 0.04;
  const pedH = 0.46;
  const caseH = 0.82;
  const caseW = 0.84;
  const exhibitScale = 1.32;
  const exhibitY = Y0 + pedH + caseH * 0.46;
  const ceilY = Y0 + Math.max(wallH, 1.7);

  useFrame((state) => {
    if (!lit) return;
    const t = state.clock.elapsedTime + phase;
    const ex = exhibitRef.current;
    if (ex) {
      ex.rotation.y = t * (levitate ? 0.45 : 0.28);
      ex.position.y = exhibitY + Math.sin(t * 1.3) * (levitate ? 0.045 : 0.012);
    }
    const sp = spinRef.current;
    if (sp) sp.rotation.z = -t * 1.6;
    const coin = coinRef.current;
    if (coin) {
      coin.position.y = Y0 + 1.0 + Math.sin(t * 2.1) * 0.05;
      coin.rotation.y = t * 2.4;
      const pulse = 1 + Math.sin(t * 4.2) * 0.06;
      coin.scale.set(pulse, pulse, pulse);
    }
    const spot = spotRef.current;
    if (spot) spot.rotation.y = t * 0.35;
    const ring = ringRef.current;
    if (ring) {
      const k = 1 + ((t * 0.5) % 1) * 0.35;
      ring.scale.set(1.25 * k, 1.25 * k, 1);
    }
  });

  // --- Velvet rope stanchions framing the pedestal ---
  const rx = 1.15;
  const rz = 0.85;
  const corners: V3[] = [
    [px - rx, 0, pz - rz],
    [px + rx, 0, pz - rz],
    [px + rx, 0, pz + rz],
    [px - rx, 0, pz + rz],
  ];
  const brass = toon("#d4a646", sh);
  const brassDark = toon("#a07a2c", sh);
  const rope = toon("#7f1d1d", sh);
  const marbleDark = toon("#1f2937", sh);
  const marbleVein = toon("#374151", sh);
  const gold = glow(shadeColor("#e8b93c", sh), "#b7791f", 0.18 * gl + 0.25 * ng);
  const pedMarble = toon("#e7e5e4", sh);

  const stanchions: React.ReactNode[] = [];
  corners.forEach(([cx, , cz], i) => {
    stanchions.push(
      <group key={`post${i}`} position={[cx, Y0, cz]}>
        <P g={CYL} m={brassDark} p={[0, 0.015, 0]} s={[0.16, 0.03, 0.16]} />
        <P g={CYL} m={brass} p={[0, 0.26, 0]} s={[0.05, 0.5, 0.05]} />
        <P g={SPH} m={brass} p={[0, 0.53, 0]} s={0.085} />
      </group>,
    );
    const [nx, , nz] = corners[(i + 1) % 4];
    const len = Math.hypot(nx - cx, nz - cz) - 0.08;
    const ang = Math.atan2(nx - cx, nz - cz);
    // Burgundy velvet rope beam spanning to the next post
    stanchions.push(
      <P
        key={`rope${i}`}
        g={BOX}
        m={rope}
        p={[(cx + nx) / 2, Y0 + 0.42, (cz + nz) / 2]}
        s={[0.035, 0.035, len]}
        r={[0, ang, 0]}
      />,
    );
  });

  // --- Back gallery wall: 3 framed illuminated canvases ---
  const artZ = -innerD / 2 + 0.24;
  const artH = Math.min(0.62, Math.max(0.42, wallH * 0.32));
  const artW = artH * 1.35;
  const artY = Y0 + Math.min(wallH * 0.56, 1.25);
  const artXs = [-innerW * 0.26, 0, innerW * 0.26];
  const panelH = Math.max(artY + artH / 2 + 0.25 - Y0, 1.0);

  const Exhibit = (relic && EXHIBITS[relic]) || ClassicalBust;
  const lvTrim = lv >= 3 ? "#f5d27a" : lv === 2 ? "#cbd5e1" : "#d4a646";

  return (
    <group>
      {/* ===== Polished dark-marble gallery carpet with gold border ===== */}
      <P g={BOX} m={gold} p={[px, Y0 + 0.004, pz]} s={[innerW * 0.52, 0.008, innerD * 0.58]} />
      <P g={BOX} m={marbleDark} p={[px, Y0 + 0.01, pz]} s={[innerW * 0.5, 0.008, innerD * 0.55]} />
      <P g={BOX} m={marbleVein} p={[px - 0.6, Y0 + 0.0145, pz + 0.3]} s={[1.6, 0.002, 0.03]} r={[0, 0.6, 0]} />
      <P g={BOX} m={marbleVein} p={[px + 0.8, Y0 + 0.0145, pz - 0.4]} s={[1.2, 0.002, 0.025]} r={[0, -0.4, 0]} />
      {/* Inner gold inlay frame */}
      <P g={BOX} m={gold} p={[px, Y0 + 0.016, pz - rz - 0.12]} s={[rx * 2 + 0.24, 0.004, 0.04]} />
      <P g={BOX} m={gold} p={[px, Y0 + 0.016, pz + rz + 0.12]} s={[rx * 2 + 0.24, 0.004, 0.04]} />
      <P g={BOX} m={gold} p={[px - rx - 0.12, Y0 + 0.016, pz]} s={[0.04, 0.004, rz * 2 + 0.24]} />
      <P g={BOX} m={gold} p={[px + rx + 0.12, Y0 + 0.016, pz]} s={[0.04, 0.004, rz * 2 + 0.24]} />

      {stanchions}

      {/* ===== Central illuminated glass exhibition pedestal ===== */}
      <group position={[px, 0, pz]}>
        <P g={BOX} m={marbleDark} p={[0, Y0 + 0.04, 0]} s={[caseW + 0.22, 0.08, caseW + 0.22]} />
        <P g={BOX} m={pedMarble} p={[0, Y0 + pedH / 2 + 0.04, 0]} s={[caseW, pedH - 0.08, caseW]} />
        <P g={BOX} m={toon(lvTrim, sh)} p={[0, Y0 + pedH - 0.03, 0]} s={[caseW + 0.06, 0.05, caseW + 0.06]} />
        {/* Museum plaque */}
        <P g={BOX} m={gold} p={[0, Y0 + pedH * 0.55, caseW / 2 + 0.012]} s={[0.36, 0.12, 0.02]} />
        <P g={BOX} m={marbleDark} p={[0, Y0 + pedH * 0.55, caseW / 2 + 0.024]} s={[0.28, 0.06, 0.006]} />
        {/* Up-light puck */}
        <P
          g={CYL}
          m={lit ? glow("#fff7d6", "#fde68a", 0.9 + ng * 0.8) : toon("#e5e7eb", sh)}
          p={[0, Y0 + pedH + 0.005, 0]}
          s={[caseW * 0.7, 0.012, caseW * 0.7]}
        />
        {/* Glass vitrine + gold cap */}
        <P g={BOX} m={GLASS_MAT} p={[0, Y0 + pedH + caseH / 2, 0]} s={[caseW, caseH, caseW]} />
        <P g={BOX} m={gold} p={[0, Y0 + pedH + caseH + 0.02, 0]} s={[caseW + 0.04, 0.04, caseW + 0.04]} />
        {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz], i) => (
          <P key={i} g={BOX} m={gold} p={[sx * caseW / 2, Y0 + pedH + caseH / 2, sz * caseW / 2]} s={[0.025, caseH, 0.025]} />
        ))}
        {/* The centerpiece itself */}
        <group ref={exhibitRef} position={[0, exhibitY, 0]} scale={exhibitScale}>
          <Exhibit sh={sh} gl={gl} spinRef={spinRef} />
        </group>
        {/* Empty-gallery invitation ring */}
        {!relic && lit && (
          <mesh
            ref={ringRef}
            geometry={TORUS}
            material={additive("#fcd34d", 0.45)}
            position={[0, Y0 + 0.02, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[1.25, 1.25, 1]}
            raycast={NO_RAYCAST}
          />
        )}
      </group>

      {/* ===== Rotating museum overhead spotlight ===== */}
      {lit && (
        <group position={[px, ceilY, pz]}>
          <P g={CYL} m={toon("#1f2937", 1)} p={[0, -0.03, 0]} s={[0.22, 0.06, 0.22]} />
          <P g={CYL} m={glow("#fffbeb", "#fde68a", 1.4 + ng)} p={[0, -0.065, 0]} s={[0.16, 0.01, 0.16]} />
          <group ref={spotRef}>
            {(() => {
              const h = Math.max(0.4, ceilY - (Y0 + pedH));
              return (
                <P
                  g={BEAM}
                  m={additive("#fde68a", 0.1 + ng * 0.08)}
                  p={[0.04, -h / 2 - 0.06, 0]}
                  s={[caseW * 1.05, h, caseW * 1.05]}
                  r={[0, 0, 0.07]}
                />
              );
            })()}
          </group>
        </group>
      )}

      {/* ===== Back gallery wall with 3 framed art canvases & picture lights ===== */}
      <P g={BOX} m={toon("#134e4a", sh)} p={[0, Y0 + panelH / 2, artZ - 0.08]} s={[innerW * 0.84, panelH, 0.06]} />
      <P g={BOX} m={gold} p={[0, Y0 + panelH, artZ - 0.07]} s={[innerW * 0.85, 0.04, 0.08]} />
      {artXs.map((ax, i) => {
        const [base, accent, light] = ART_PALETTES[i];
        const canvasMat = lit ? glow(base, base, 0.25 + ng * 0.35) : toon(base, sh);
        return (
          <group key={`art${i}`} position={[ax, artY, artZ]}>
            <P g={BOX} m={gold} s={[artW + 0.1, artH + 0.1, 0.05]} />
            <P g={PLANE} m={canvasMat} p={[0, 0, 0.027]} s={[artW, artH, 1]} />
            {/* Abstract brush strokes */}
            <P g={PLANE} m={toon(accent, sh)} p={[-artW * 0.15, -artH * 0.12, 0.03]} s={[artW * 0.5, artH * 0.18, 1]} r={[0, 0, 0.25]} />
            <P g={SPH} m={toon(light, sh)} p={[artW * 0.25, artH * 0.2, 0.03]} s={[artH * 0.22, artH * 0.22, 0.01]} />
            <P g={PLANE} m={toon(light, sh)} p={[artW * 0.05, artH * 0.05, 0.029]} s={[artW * 0.7, artH * 0.06, 1]} r={[0, 0, -0.15]} />
            {/* Brass picture light */}
            <P g={BOX} m={brass} p={[0, artH / 2 + 0.12, 0.08]} s={[artW * 0.5, 0.035, 0.05]} />
            <P g={BOX} m={brassDark} p={[0, artH / 2 + 0.08, 0.03]} s={[0.02, 0.07, 0.02]} />
            {lit && (
              <>
                <P g={BOX} m={glow("#fff7e0", "#fcd38d", 1.0 + ng * 0.8)} p={[0, artH / 2 + 0.1, 0.08]} s={[artW * 0.46, 0.008, 0.035]} />
                <P g={PLANE} m={additive("#fde68a", 0.14 + ng * 0.1)} p={[0, artH * 0.12, 0.06]} s={[artW * 0.9, artH * 0.8, 1]} />
              </>
            )}
          </group>
        );
      })}

      {/* ===== Golden donation box near the front-right entrance ===== */}
      <group position={[innerW * 0.34, 0, innerD * 0.24]}>
        <P g={CYL} m={marbleDark} p={[0, Y0 + 0.03, 0]} s={[0.42, 0.06, 0.42]} />
        <P g={BOX} m={pedMarble} p={[0, Y0 + 0.3, 0]} s={[0.3, 0.5, 0.3]} />
        <P g={BOX} m={gold} p={[0, Y0 + 0.56, 0]} s={[0.36, 0.04, 0.36]} />
        {/* Acrylic coin vault with treasure inside */}
        <P g={BOX} m={GLASS_MAT} p={[0, Y0 + 0.74, 0]} s={[0.32, 0.32, 0.32]} />
        <P g={CYL} m={gold} p={[0, Y0 + 0.62, 0]} s={[0.26, 0.06, 0.26]} />
        <P g={CYL} m={gold} p={[0.04, Y0 + 0.67, 0.03]} s={[0.12, 0.04, 0.12]} r={[0.3, 0, 0.2]} />
        <P g={CYL} m={gold} p={[-0.06, Y0 + 0.66, -0.04]} s={[0.1, 0.03, 0.1]} r={[-0.2, 0, -0.3]} />
        <P g={BOX} m={gold} p={[0, Y0 + 0.915, 0]} s={[0.34, 0.03, 0.34]} />
        <P g={BOX} m={marbleDark} p={[0, Y0 + 0.932, 0]} s={[0.16, 0.006, 0.03]} />
        {/* "DONATE" heart sign */}
        <P g={BOX} m={toon("#be123c", sh)} p={[0, Y0 + 0.38, 0.152]} s={[0.18, 0.1, 0.01]} />
        <P g={SPH} m={toon("#fef3c7", sh)} p={[0, Y0 + 0.38, 0.16]} s={[0.05, 0.05, 0.01]} />
        {lit && (
          <>
            <group ref={coinRef} position={[0, Y0 + 1.0, 0]}>
              <P g={CYL} m={glow("#fcd34d", "#f59e0b", 1.1 + ng * 0.6)} s={[0.14, 0.025, 0.14]} r={[Math.PI / 2, 0, 0]} />
              <P g={CYL} m={glow("#fde68a", "#fbbf24", 1.3 + ng * 0.6)} s={[0.07, 0.03, 0.07]} r={[Math.PI / 2, 0, 0]} />
            </group>
            <P g={TORUS} m={additive("#fbbf24", 0.35)} p={[0, Y0 + 0.02, 0]} s={[0.5, 0.5, 0.4]} r={[-Math.PI / 2, 0, 0]} />
          </>
        )}
      </group>
    </group>
  );
});

// ---------------------------------------------------------------------------
// Upgrade prestige crest (Lv.2 silver-sky chevrons · Lv.3 champagne-gold crown)
// ---------------------------------------------------------------------------
export interface RoomUpgradeBadge3DProps {
  level: 2 | 3;
  wallH: number;
  phase: number;
}

export const RoomUpgradeBadge3D = React.memo(function RoomUpgradeBadge3D({ level, wallH, phase }: RoomUpgradeBadge3DProps) {
  const ref = useRef<THREE.Group | null>(null);
  const baseY = wallH + 0.34;

  useFrame((state) => {
    const g = ref.current;
    if (!g) return;
    const t = state.clock.elapsedTime + phase;
    g.position.y = baseY + Math.sin(t * 1.4) * 0.04;
    g.rotation.y = Math.sin(t * 0.6) * 0.35;
  });

  if (level === 2) {
    const silver = glow("#e2e8f0", "#7dd3fc", 0.55);
    const sky = glow("#bae6fd", "#38bdf8", 1.2);
    return (
      <group ref={ref} position={[0, baseY, 0]}>
        {/* Shield plate */}
        <P g={CYL} m={glow("#1e3a5f", "#0c4a6e", 0.3)} s={[0.36, 0.03, 0.36]} r={[Math.PI / 2, 0, 0]} />
        <P g={TORUS} m={silver} s={[0.36, 0.36, 0.35]} />
        {/* Double chevron */}
        {[0, 1].map((i) => (
          <group key={i} position={[0, -0.06 + i * 0.075, 0.025]}>
            <P g={BOX} m={silver} p={[-0.045, 0, 0]} s={[0.11, 0.028, 0.02]} r={[0, 0, 0.6]} />
            <P g={BOX} m={silver} p={[0.045, 0, 0]} s={[0.11, 0.028, 0.02]} r={[0, 0, -0.6]} />
          </group>
        ))}
        {/* Sky star */}
        <P g={OCTA} m={sky} p={[0, 0.25, 0]} s={[0.08, 0.11, 0.04]} />
        <P g={PLANE} m={additive("#7dd3fc", 0.18)} p={[0, 0, -0.03]} s={[0.55, 0.55, 1]} />
      </group>
    );
  }

  const champagne = glow("#f7d58b", "#eab308", 0.7);
  const gem = glow("#fda4af", "#f43f5e", 1.4);
  return (
    <group ref={ref} position={[0, baseY, 0]}>
      <P g={TORUS} m={additive("#fde68a", 0.4)} p={[0, 0.02, -0.02]} s={[0.5, 0.5, 0.3]} />
      {/* Crown band & three points */}
      <P g={BOX} m={champagne} p={[0, -0.05, 0]} s={[0.3, 0.07, 0.05]} />
      {[-0.11, 0, 0.11].map((x, i) => (
        <group key={i}>
          <P g={CONE} m={champagne} p={[x, i === 1 ? 0.06 : 0.04, 0]} s={[0.07, i === 1 ? 0.16 : 0.12, 0.05]} />
          <P g={SPH} m={champagne} p={[x, i === 1 ? 0.15 : 0.11, 0]} s={0.035} />
        </group>
      ))}
      {/* Radiant centre gem */}
      <P g={OCTA} m={gem} p={[0, -0.05, 0.035]} s={[0.07, 0.08, 0.04]} />
      <P g={PLANE} m={additive("#fde68a", 0.2)} p={[0, 0, -0.04]} s={[0.6, 0.6, 1]} />
    </group>
  );
});
