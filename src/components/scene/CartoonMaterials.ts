import * as THREE from "three";
import { ROOM_DEFS } from "@/game/constants";
import type { CardinalDir, FloorTrafficStats, OverlayMode, RoomInstance } from "@/game/types";

let cachedToonGradient: THREE.DataTexture | null = null;
const cachedToonMaterials = new Map<string, THREE.MeshToonMaterial>();

/** Soft architectural pencil line (was a chunky comic-black ink outline). */
export const INK_OUTLINE_COLOR = "#475569";

/**
 * Silky 16-band "architectural studio" lighting ramp (RGBAFormat for broad WebGL2 compatibility).
 * Linear filtering blends the bands into a smooth satin falloff: luminous ambient bounce in the
 * shadows (never muddy), a long soft mid-tone shoulder and a crisp sunlit highlight.
 * Cached as a module singleton to prevent GPU texture leaks.
 */
export function getToonGradientMap(): THREE.DataTexture {
  if (cachedToonGradient) return cachedToonGradient;

  const steps = 16;
  const data = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i++) {
    const x = i / (steps - 1);
    // Smootherstep shoulder: shadows floor at ~0.5 (soft sky bounce), highlights ease into 1.0
    const s = x * x * x * (x * (x * 6 - 15) + 10);
    const v = Math.round((0.5 + 0.5 * Math.pow(s, 0.82)) * 255);
    data[i * 4 + 0] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;

  cachedToonGradient = tex;
  return tex;
}

/**
 * Shared satin-shaded MeshToonMaterial cache keyed by hex/CSS color string.
 * Prevents duplicate GPU shader/material instances across rooms, lifts, and agents.
 */
export function getToonMaterial(color: string): THREE.MeshToonMaterial {
  const key = color.toLowerCase();
  const existing = cachedToonMaterials.get(key);
  if (existing) return existing;

  const mat = new THREE.MeshToonMaterial({
    color,
    gradientMap: getToonGradientMap(),
  });
  cachedToonMaterials.set(key, mat);
  return mat;
}

// ---------------------------------------------------------------------------
// Procedural tileable architectural micro-textures (128×128 CanvasTexture singletons)
// ---------------------------------------------------------------------------

export type ArchitecturalTextureKind =
  | "terrazzo"
  | "wood"
  | "concrete"
  | "asphalt"
  | "grass"
  | "carpet"
  | "travertine"
  | "paver";

const ARCH_TEX_SIZE = 128;
const archTextureCache = new Map<string, THREE.CanvasTexture>();
const texturedMaterialCache = new Map<string, THREE.MeshStandardMaterial>();

/** Tiny deterministic PRNG so every texture is identical across reloads & postcards. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function grey(v: number, a = 1): string {
  const c = Math.max(0, Math.min(255, Math.round(v * 255)));
  return a >= 1 ? `rgb(${c},${c},${c})` : `rgba(${c},${c},${c},${a})`;
}

/** Draws `fn` at (x, y) and at every wrapped copy so speckles tile seamlessly. */
function wrapped(x: number, y: number, r: number, fn: (x: number, y: number) => void) {
  const S = ARCH_TEX_SIZE;
  for (const ox of [-S, 0, S]) {
    for (const oy of [-S, 0, S]) {
      const px = x + ox;
      const py = y + oy;
      if (px + r < 0 || px - r > S || py + r < 0 || py - r > S) continue;
      fn(px, py);
    }
  }
}

function speckle(ctx: CanvasRenderingContext2D, rnd: () => number, count: number, rMin: number, rMax: number, lo: number, hi: number, alpha = 1) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * ARCH_TEX_SIZE;
    const y = rnd() * ARCH_TEX_SIZE;
    const r = rMin + rnd() * (rMax - rMin);
    ctx.fillStyle = grey(lo + rnd() * (hi - lo), alpha);
    wrapped(x, y, r, (px, py) => {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

function drawArchitecturalTexture(ctx: CanvasRenderingContext2D, kind: ArchitecturalTextureKind) {
  const S = ARCH_TEX_SIZE;
  const rnd = mulberry32(kind.length * 7919 + kind.charCodeAt(0) * 31);
  switch (kind) {
    case "terrazzo": {
      ctx.fillStyle = grey(0.97);
      ctx.fillRect(0, 0, S, S);
      speckle(ctx, rnd, 260, 0.4, 1.1, 0.78, 0.95);
      // Polished stone chips (irregular polygons) in soft greys & warm mid-tones
      for (let i = 0; i < 70; i++) {
        const x = rnd() * S;
        const y = rnd() * S;
        const r = 1.2 + rnd() * 3.2;
        const v = rnd() < 0.18 ? 0.55 + rnd() * 0.15 : 0.76 + rnd() * 0.18;
        const sides = 4 + Math.floor(rnd() * 3);
        const rot = rnd() * Math.PI;
        ctx.fillStyle = grey(v);
        wrapped(x, y, r, (px, py) => {
          ctx.beginPath();
          for (let k = 0; k < sides; k++) {
            const a = rot + (k / sides) * Math.PI * 2;
            const rr = r * (0.7 + ((k * 37) % 10) / 30);
            const vx = px + Math.cos(a) * rr;
            const vy = py + Math.sin(a) * rr;
            if (k === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.fill();
        });
      }
      break;
    }
    case "travertine": {
      ctx.fillStyle = grey(0.97);
      ctx.fillRect(0, 0, S, S);
      // Soft horizontal sediment veins (tile vertically by repeating at y and y+S)
      for (let i = 0; i < 14; i++) {
        const y = rnd() * S;
        const h = 0.6 + rnd() * 2.4;
        const v = 0.86 + rnd() * 0.1;
        const amp = 1 + rnd() * 2.5;
        const ph = rnd() * Math.PI * 2;
        ctx.strokeStyle = grey(v, 0.8);
        ctx.lineWidth = h;
        for (const oy of [-S, 0, S]) {
          ctx.beginPath();
          for (let x = 0; x <= S; x += 4) {
            const yy = y + oy + Math.sin((x / S) * Math.PI * 2 + ph) * amp;
            if (x === 0) ctx.moveTo(x, yy);
            else ctx.lineTo(x, yy);
          }
          ctx.stroke();
        }
      }
      // Characteristic tiny travertine pits
      speckle(ctx, rnd, 90, 0.4, 1.0, 0.7, 0.86);
      break;
    }
    case "wood": {
      // 4 planks per tile, staggered seams, fine grain lines
      const planks = 4;
      const ph = S / planks;
      for (let p = 0; p < planks; p++) {
        const base = 0.86 + rnd() * 0.12;
        ctx.fillStyle = grey(base);
        ctx.fillRect(0, p * ph, S, ph);
        for (let g = 0; g < 7; g++) {
          const gy = p * ph + 2 + rnd() * (ph - 4);
          const amp = 0.4 + rnd() * 1.2;
          const phase = rnd() * Math.PI * 2;
          ctx.strokeStyle = grey(base - 0.08 - rnd() * 0.08, 0.7);
          ctx.lineWidth = 0.6 + rnd() * 0.7;
          ctx.beginPath();
          for (let x = 0; x <= S; x += 4) {
            const yy = gy + Math.sin((x / S) * Math.PI * 4 + phase) * amp;
            if (x === 0) ctx.moveTo(x, yy);
            else ctx.lineTo(x, yy);
          }
          ctx.stroke();
        }
        ctx.fillStyle = grey(0.62, 0.85);
        ctx.fillRect(0, p * ph, S, 1);
        const seamX = ((p * 0.37 + 0.2) % 1) * S;
        ctx.fillRect(seamX, p * ph, 1, ph);
      }
      break;
    }
    case "concrete": {
      ctx.fillStyle = grey(0.95);
      ctx.fillRect(0, 0, S, S);
      speckle(ctx, rnd, 40, 6, 16, 0.88, 0.97, 0.35);
      speckle(ctx, rnd, 420, 0.3, 0.9, 0.74, 0.9);
      // Faint board-form joint lines
      ctx.fillStyle = grey(0.82, 0.6);
      ctx.fillRect(0, 0, S, 1);
      ctx.fillRect(0, 0, 1, S);
      break;
    }
    case "asphalt": {
      ctx.fillStyle = grey(0.9);
      ctx.fillRect(0, 0, S, S);
      speckle(ctx, rnd, 900, 0.35, 0.95, 0.66, 0.84);
      speckle(ctx, rnd, 260, 0.35, 0.8, 0.95, 1.0);
      speckle(ctx, rnd, 14, 8, 18, 0.82, 0.9, 0.25);
      break;
    }
    case "grass": {
      ctx.fillStyle = grey(0.9);
      ctx.fillRect(0, 0, S, S);
      speckle(ctx, rnd, 30, 8, 20, 0.86, 1.0, 0.35);
      ctx.lineCap = "round";
      for (let i = 0; i < 900; i++) {
        const x = rnd() * S;
        const y = rnd() * S;
        const len = 1.6 + rnd() * 3.2;
        const lean = (rnd() - 0.5) * 1.6;
        ctx.strokeStyle = grey(0.74 + rnd() * 0.26, 0.9);
        ctx.lineWidth = 0.7 + rnd() * 0.5;
        wrapped(x, y, len, (px, py) => {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + lean, py - len);
          ctx.stroke();
        });
      }
      break;
    }
    case "carpet": {
      ctx.fillStyle = grey(0.93);
      ctx.fillRect(0, 0, S, S);
      // Fine woven loop pattern
      for (let y = 0; y < S; y += 2) {
        for (let x = (y / 2) % 2 === 0 ? 0 : 2; x < S; x += 4) {
          ctx.fillStyle = grey(0.85 + rnd() * 0.06);
          ctx.fillRect(x, y, 2, 2);
        }
      }
      speckle(ctx, rnd, 30, 5, 12, 0.9, 1.0, 0.25);
      break;
    }
    case "paver": {
      ctx.fillStyle = grey(0.7);
      ctx.fillRect(0, 0, S, S);
      // Running-bond stone pavers (4 rows × 2 stones, offset every other row) with grout joints
      const rows = 4;
      const rh = S / rows;
      for (let r = 0; r < rows; r++) {
        const off = r % 2 === 0 ? 0 : S / 4;
        for (let k = -1; k < 2; k++) {
          const x0 = off + k * (S / 2);
          ctx.fillStyle = grey(0.88 + rnd() * 0.1);
          ctx.fillRect(x0 + 1.5, r * rh + 1.5, S / 2 - 3, rh - 3);
        }
      }
      speckle(ctx, rnd, 260, 0.3, 0.8, 0.78, 0.92);
      break;
    }
  }
}

/**
 * Cached tileable 128×128 procedural micro-texture (RepeatWrapping). Pass `repeat` to get a
 * shared-image clone tiled N times across the surface UVs (one GPU upload per kind).
 */
export function getArchitecturalTexture(kind: ArchitecturalTextureKind, repeat = 1): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const rep = Math.max(0.05, Math.round(repeat * 100) / 100);
  const key = `${kind}|${rep}`;
  const hit = archTextureCache.get(key);
  if (hit) return hit;

  let base = archTextureCache.get(`${kind}|1`);
  if (!base) {
    const canvas = document.createElement("canvas");
    canvas.width = ARCH_TEX_SIZE;
    canvas.height = ARCH_TEX_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    drawArchitecturalTexture(ctx, kind);
    base = new THREE.CanvasTexture(canvas);
    base.wrapS = THREE.RepeatWrapping;
    base.wrapT = THREE.RepeatWrapping;
    base.colorSpace = THREE.SRGBColorSpace;
    base.anisotropy = 4;
    base.needsUpdate = true;
    archTextureCache.set(`${kind}|1`, base);
  }
  if (rep === 1) return base;

  const tex = base.clone();
  tex.repeat.set(rep, rep);
  tex.needsUpdate = true;
  archTextureCache.set(key, tex);
  return tex;
}

const SURFACE_ROUGHNESS: Record<ArchitecturalTextureKind, number> = {
  terrazzo: 0.58,
  travertine: 0.64,
  wood: 0.72,
  concrete: 0.86,
  asphalt: 0.92,
  grass: 0.96,
  carpet: 0.98,
  paver: 0.84,
};

/**
 * Shared tactile architectural surface (MeshStandardMaterial + procedural micro-texture).
 * Cached by colour/kind/repeat; flagged `userData.shared` so the lights-off pass never mutates it.
 */
export function getTexturedSurfaceMaterial(
  color: string,
  kind: ArchitecturalTextureKind,
  repeat = 1,
): THREE.MeshStandardMaterial {
  const key = `${color.toLowerCase()}|${kind}|${Math.round(repeat * 100) / 100}`;
  const hit = texturedMaterialCache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshStandardMaterial({
    color,
    map: getArchitecturalTexture(kind, repeat),
    roughness: SURFACE_ROUGHNESS[kind] ?? 0.78,
    metalness: 0.02,
  });
  mat.userData.shared = true;
  // Never cache a map-less fallback created before the DOM exists (SSR / workers)
  if (mat.map) texturedMaterialCache.set(key, mat);
  return mat;
}

/**
 * Maps a 2D cardinal direction ("n" | "s" | "e" | "w") to a Y rotation angle
 * where local +Z is forward/front (South).
 */
export function dirToRotationY(dir: CardinalDir): number {
  switch (dir) {
    case "s":
      return 0;
    case "e":
      return Math.PI / 2;
    case "n":
      return Math.PI;
    case "w":
      return -Math.PI / 2;
  }
}

/**
 * Opposite cardinal direction (used so waiting commuters face toward lift doors).
 */
export function oppositeDir(dir: CardinalDir): CardinalDir {
  switch (dir) {
    case "n":
      return "s";
    case "s":
      return "n";
    case "e":
      return "w";
    case "w":
      return "e";
  }
}

/**
 * Shared local (lx, lz) workstation coordinates inside a 3x2 Commercial Office (facing local +Z).
 * Used identically by RoomModels (desks & chairs) and AgentsRenderer (seated workers) so
 * seated commuters align to the exact swivel chair position in all 4 room rotations!
 */
export function getCommercialWorkstations(innerW: number, innerD: number): Array<{
  deskX: number;
  deskZ: number;
  chairX: number;
  chairZ: number;
}> {
  const cols = [-innerW * 0.28, 0, innerW * 0.28];
  const rows = [-innerD * 0.26, innerD * 0.12];
  const list: Array<{ deskX: number; deskZ: number; chairX: number; chairZ: number }> = [];
  for (const deskZ of rows) {
    for (const deskX of cols) {
      list.push({
        deskX,
        deskZ,
        chairX: deskX,
        chairZ: deskZ + 0.42,
      });
    }
  }
  return list;
}

export const CARTOON_PALETTE = {
  // Lush botanical lawn
  grassLight: "#5fb873",
  grassMid: "#4ea864",
  grassDark: "#3b8c52",
  // Sculpted diorama soil strata
  soilTop: "#b9825e",
  soilMid: "#8a6047",
  soilDeep: "#5a4a52",
  bedrock: "#334155",
  // Streetscape
  asphalt: "#3a4150",
  sidewalk: "#e7e1d6",
  roadStripe: "#f5c542",
  crosswalk: "#f8f6f0",
  concreteLight: "#e7e3dc",
  concreteMid: "#cfc9bf",
  concreteDark: "#9aa3b0",
  // Interior finishes
  terrazzoBase: "#2a7f86",
  terrazzoBorder: "#1d5f66",
  trimCream: "#faf6ef",
  trimSlate: "#334155",
  woodWarm: "#c98d5c",
  woodDark: "#7d5137",
  gold: "#d4a64a",
  goldLight: "#f2d48a",
  glassTint: "#a9d6ef",
  windowGlow: "#fde68a",
  monitorGlow: "#38bdf8",
  lampGlow: "#fde68a",
  // Botanical
  treeTrunk: "#7a5236",
  foliageA: "#4ea864",
  foliageB: "#3b8c52",
  foliageC: "#8cc79a",
  // Sophisticated atmospheric city horizon tones (stone, mist-blue, warm limestone, slate)
  cityPastel: ["#c9d3df", "#b4c4d6", "#d9d0c3", "#e6dccb", "#a7b9cc", "#cbd5e1"],
  // Sunlit architectural diorama additions
  travertine: "#f3ece0",
  travertineDeep: "#e2d6c2",
  titanium: "#334155",
  titaniumLight: "#64748b",
  champagne: "#d8c49c",
  brass: "#c9a35b",
  apricot: "#fb923c",
  apricotLight: "#fde68a",
  blossom: "#f6b8c8",
  sage: "#9cc5a1",
  water: "#5fb3c4",
  nightIndigo: "#0f172a",
  nightSlate: "#1e293b",
} as const;

export const MALL_VARIANTS = [
  { wall: "#fce7f3", awningA: "#f472b6", awningB: "#ffffff", accent: "#ec4899", rack: "#fbcfe8" },
  { wall: "#dcfce7", awningA: "#34d399", awningB: "#ffffff", accent: "#10b981", rack: "#a7f3d0" },
  { wall: "#ede9fe", awningA: "#a78bfa", awningB: "#ffffff", accent: "#8b5cf6", rack: "#ddd6fe" },
  { wall: "#fef9c3", awningA: "#fb923c", awningB: "#ffffff", accent: "#f97316", rack: "#fed7aa" },
] as const;

export const COMMERCIAL_VARIANTS = [
  { wall: "#e0f2fe", trim: "#0284c7", chair: "#38bdf8", desk: "#f8fafc" },
  { wall: "#e0e7ff", trim: "#4f46e5", chair: "#818cf8", desk: "#f8fafc" },
  { wall: "#ccfbf1", trim: "#0d9488", chair: "#2dd4bf", desk: "#f8fafc" },
  { wall: "#f0f9ff", trim: "#0369a1", chair: "#0ea5e9", desk: "#fef3c7" },
] as const;

export const RESIDENTIAL_VARIANTS = [
  { wall: "#dcfce7", accent: "#22c55e", fabric: "#f472b6", rug: "#fef08a" },
  { wall: "#ffedd5", accent: "#fb923c", fabric: "#38bdf8", rug: "#bbf7d0" },
  { wall: "#fef9c3", accent: "#eab308", fabric: "#a78bfa", rug: "#fbcfe8" },
  { wall: "#e0f2fe", accent: "#38bdf8", fabric: "#fb7185", rug: "#fde68a" },
] as const;

export interface SkyPalette {
  skyColor: string;
  fogColor: string;
  /** Gradient sky dome: zenith (top) → horizon glow (mid) → below-horizon haze (bottom) */
  zenithColor: string;
  horizonColor: string;
  groundColor: string;
  /** Sunlit tint for drifting clouds */
  cloudColor: string;
  sunPosition: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  nightGlow: number; // 0 during day, 1 at night
  starOpacity: number; // 0..1
  isNight: boolean;
}

interface SkyKeyframe {
  minute: number;
  sky: string;
  fog: string;
  zenith: string;
  horizon: string;
  ground: string;
  cloud: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  nightGlow: number;
  starOpacity: number;
}

const NIGHT_KEY: Omit<SkyKeyframe, "minute"> = {
  sky: "#141c36",
  fog: "#1c2540",
  zenith: "#0b1226",
  horizon: "#28325a",
  ground: "#0f172a",
  cloud: "#3a4468",
  sunColor: "#a5b8e6",
  sunIntensity: 0.55,
  hemiSky: "#3d4c7c",
  hemiGround: "#2a2433",
  hemiIntensity: 0.66,
  nightGlow: 1.0,
  starOpacity: 1.0,
};

const SKY_KEYFRAMES: SkyKeyframe[] = [
  { minute: 0, ...NIGHT_KEY },
  {
    minute: 310, // 05:10 indigo pre-dawn
    sky: "#2b2f60",
    fog: "#3c3e6c",
    zenith: "#161d48",
    horizon: "#6a5384",
    ground: "#2a2440",
    cloud: "#7b6f9a",
    sunColor: "#c4b5fd",
    sunIntensity: 0.7,
    hemiSky: "#5f63a0",
    hemiGround: "#3b3350",
    hemiIntensity: 0.72,
    nightGlow: 0.8,
    starOpacity: 0.65,
  },
  {
    minute: 400, // 06:40 apricot dawn
    sky: "#f3c2a6",
    fog: "#f8d5be",
    zenith: "#7aa7d8",
    horizon: "#fdba8c",
    ground: "#ecc9ad",
    cloud: "#ffe1c7",
    sunColor: "#ffcf99",
    sunIntensity: 1.5,
    hemiSky: "#fde2c4",
    hemiGround: "#b8917a",
    hemiIntensity: 0.95,
    nightGlow: 0.22,
    starOpacity: 0.04,
  },
  {
    minute: 510, // 08:30 crisp clear morning
    sky: "#8fcdf7",
    fog: "#cfe7f7",
    zenith: "#4f9fe6",
    horizon: "#d4ecfb",
    ground: "#edf3f5",
    cloud: "#ffffff",
    sunColor: "#fff6e0",
    sunIntensity: 2.0,
    hemiSky: "#d6eeff",
    hemiGround: "#cdb594",
    hemiIntensity: 1.05,
    nightGlow: 0.0,
    starOpacity: 0.0,
  },
  {
    minute: 750, // 12:30 luminous noon
    sky: "#7cc2f5",
    fog: "#c7e3f6",
    zenith: "#3b8be0",
    horizon: "#cbe8fb",
    ground: "#f1f5f6",
    cloud: "#ffffff",
    sunColor: "#fffdf5",
    sunIntensity: 2.2,
    hemiSky: "#e2f3ff",
    hemiGround: "#d6c3a3",
    hemiIntensity: 1.1,
    nightGlow: 0.0,
    starOpacity: 0.0,
  },
  {
    minute: 990, // 16:30 warm travertine afternoon
    sky: "#9acdf0",
    fog: "#dfe8ee",
    zenith: "#4a92da",
    horizon: "#f3e6cf",
    ground: "#f1e8d8",
    cloud: "#fff7ea",
    sunColor: "#ffeccb",
    sunIntensity: 1.9,
    hemiSky: "#e3f1fb",
    hemiGround: "#cfb68f",
    hemiIntensity: 1.0,
    nightGlow: 0.05,
    starOpacity: 0.0,
  },
  {
    minute: 1095, // 18:15 golden-hour apricot sunset
    sky: "#f3a274",
    fog: "#f6bf93",
    zenith: "#5a5f9e",
    horizon: "#fb923c",
    ground: "#fde68a",
    cloud: "#ffc89a",
    sunColor: "#ffa95e",
    sunIntensity: 1.5,
    hemiSky: "#fecba1",
    hemiGround: "#a0705f",
    hemiIntensity: 0.9,
    nightGlow: 0.45,
    starOpacity: 0.1,
  },
  {
    minute: 1185, // 19:45 cobalt-violet twilight
    sky: "#3a3a72",
    fog: "#474580",
    zenith: "#1f2558",
    horizon: "#7c5a8f",
    ground: "#2f2a4a",
    cloud: "#6a5f8f",
    sunColor: "#a5b4fc",
    sunIntensity: 0.8,
    hemiSky: "#6863a6",
    hemiGround: "#3b3358",
    hemiIntensity: 0.72,
    nightGlow: 0.85,
    starOpacity: 0.6,
  },
  { minute: 1290, ...NIGHT_KEY }, // 21:30 deep cinematic cobalt-indigo night
  { minute: 1440, ...NIGHT_KEY },
];

const _colorA = new THREE.Color();
const _colorB = new THREE.Color();

function lerpHex(hexA: string, hexB: string, t: number): string {
  _colorA.set(hexA);
  _colorB.set(hexB);
  _colorA.lerp(_colorB, t);
  return `#${_colorA.getHexString()}`;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function getSkyPalette(timeMinutes: number): SkyPalette {
  const m = ((timeMinutes % 1440) + 1440) % 1440;

  let k0 = SKY_KEYFRAMES[0];
  let k1 = SKY_KEYFRAMES[SKY_KEYFRAMES.length - 1];
  for (let i = 0; i < SKY_KEYFRAMES.length - 1; i++) {
    if (m >= SKY_KEYFRAMES[i].minute && m <= SKY_KEYFRAMES[i + 1].minute) {
      k0 = SKY_KEYFRAMES[i];
      k1 = SKY_KEYFRAMES[i + 1];
      break;
    }
  }

  const span = Math.max(1, k1.minute - k0.minute);
  const rawT = Math.min(1, Math.max(0, (m - k0.minute) / span));
  const t = rawT * rawT * (3 - 2 * rawT);

  const nightGlow = lerpNum(k0.nightGlow, k1.nightGlow, t);
  const isNight = m < 360 || m >= 1140;

  let sunPosition: [number, number, number];
  if (!isNight) {
    const dayProgress = (m - 360) / (1140 - 360);
    const angle = dayProgress * Math.PI;
    const x = -Math.cos(angle) * 42;
    const y = Math.max(18, Math.sin(angle) * 46 + 14);
    const z = 24 + Math.sin(angle) * 10;
    sunPosition = [x, y, z];
  } else {
    const nightMinute = m >= 1140 ? m - 1140 : m + 300;
    const nightProgress = nightMinute / 660;
    const angle = nightProgress * Math.PI;
    const x = Math.cos(angle) * 34;
    const y = Math.max(20, Math.sin(angle) * 38 + 16);
    const z = 26;
    sunPosition = [x, y, z];
  }

  return {
    skyColor: lerpHex(k0.sky, k1.sky, t),
    fogColor: lerpHex(k0.fog, k1.fog, t),
    zenithColor: lerpHex(k0.zenith, k1.zenith, t),
    horizonColor: lerpHex(k0.horizon, k1.horizon, t),
    groundColor: lerpHex(k0.ground, k1.ground, t),
    cloudColor: lerpHex(k0.cloud, k1.cloud, t),
    sunPosition,
    sunColor: lerpHex(k0.sunColor, k1.sunColor, t),
    sunIntensity: lerpNum(k0.sunIntensity, k1.sunIntensity, t),
    hemiSkyColor: lerpHex(k0.hemiSky, k1.hemiSky, t),
    hemiGroundColor: lerpHex(k0.hemiGround, k1.hemiGround, t),
    hemiIntensity: lerpNum(k0.hemiIntensity, k1.hemiIntensity, t),
    nightGlow,
    starOpacity: lerpNum(k0.starOpacity, k1.starOpacity, t),
    isNight,
  };
}

export function getCongestionColor(congestion: number): string {
  if (congestion < 0.25) return "#22c55e";
  if (congestion < 0.58) return "#f59e0b";
  return "#ef4444";
}

export function getSatisfactionColor(satisfaction: number): string {
  if (satisfaction >= 75) return "#22c55e";
  if (satisfaction >= 48) return "#facc15";
  return "#ef4444";
}

/**
 * Computes overlay tint hex color for a room given the active overlay mode.
 * Returns null when overlayMode === "none".
 */
export function getOverlayColor(
  overlayMode: OverlayMode,
  room: RoomInstance,
  floorStats: Record<number, FloorTrafficStats>,
): string | null {
  if (overlayMode === "none") return null;
  if (overlayMode === "zones") {
    return ROOM_DEFS[room.type].accentColor;
  }
  if (overlayMode === "satisfaction") {
    return getSatisfactionColor(room.satisfaction);
  }
  if (overlayMode === "traffic") {
    const stats = floorStats[room.floor];
    return getCongestionColor(stats ? stats.congestion : 0);
  }
  return null;
}

// Cached procedural canvas textures for crisp offline 3D badges (floor markers, "P", "FULL")
const badgeTextureCache = new Map<string, THREE.CanvasTexture>();

let cachedUiFont: string | null = null;
/** Resolves the app's next/font "Plus Jakarta Sans" family (hashed CSS variable) for canvas text. */
function getUiFontFamily(): string {
  if (cachedUiFont) return cachedUiFont;
  let family = "";
  try {
    family = getComputedStyle(document.documentElement).getPropertyValue("--font-jakarta").trim();
  } catch {
    family = "";
  }
  cachedUiFont = `${family ? `${family}, ` : ""}"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif`;
  return cachedUiFont;
}

/** Lighten / darken a CSS colour (0..1 mix toward white when amt > 0, black when < 0). */
function mixColor(color: string, amt: number): string {
  _colorA.set(color);
  _colorB.set(amt >= 0 ? "#ffffff" : "#000000");
  _colorA.lerp(_colorB, Math.abs(amt));
  return `#${_colorA.getHexString()}`;
}

function withAlpha(color: string, a: number): string {
  _colorA.set(color);
  return `rgba(${Math.round(_colorA.r * 255)},${Math.round(_colorA.g * 255)},${Math.round(_colorA.b * 255)},${a})`;
}

function setCrispText(ctx: CanvasRenderingContext2D, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${getUiFontFamily()}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ("letterSpacing" in c) c.letterSpacing = "0.5px";
}

/**
 * Sleek modern frosted-glass pill badge (2× canvas resolution, same 160:72 aspect so every
 * existing sprite/plane scale stays valid). Thin luminous border instead of a chunky comic outline.
 */
export function getBadgeTexture(
  text: string,
  bgColor: string,
  textColor: string,
  borderColor = "#ffffff",
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const key = `badge|${text}|${bgColor}|${textColor}|${borderColor}`;
  const existing = badgeTextureCache.get(key);
  if (existing) return existing;

  const W = 320;
  const H = 144;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, W, H);
  const x = 10;
  const y = 10;
  const w = W - 20;
  const h = H - 22;
  const r = h / 2;

  // Soft ambient drop shadow under the frosted pill
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.28)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, mixColor(bgColor, 0.22));
  grad.addColorStop(0.55, bgColor);
  grad.addColorStop(1, mixColor(bgColor, -0.12));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.restore();

  // Frosted top sheen
  const sheen = ctx.createLinearGradient(0, y, 0, y + h * 0.55);
  sheen.addColorStop(0, "rgba(255,255,255,0.32)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 3, w - 8, h * 0.5, [r - 4, r - 4, 10, 10]);
  ctx.fill();

  // Crisp anti-aliased hairline border
  ctx.strokeStyle = withAlpha(borderColor, 0.9);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x + 1.5, y + 1.5, w - 3, h - 3, r - 1.5);
  ctx.stroke();

  const fontSize = text.length >= 5 ? 50 : text.length >= 4 ? 58 : 68;
  setCrispText(ctx, 800, fontSize);
  ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
  ctx.fillText(text, W / 2, y + h / 2 + 4);
  ctx.fillStyle = textColor;
  ctx.fillText(text, W / 2, y + h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  badgeTextureCache.set(key, tex);
  return tex;
}

/**
 * Cached modern frosted speech bubble texture for waiting commuters
 * ("FULL!", "!", "...", disconnected warnings, etc.). Same 192:112 aspect as before.
 */
export function getSpeechBubbleTexture(
  text: string,
  bgColor: string,
  textColor: string,
  borderColor = "#ffffff",
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const key = `bubble|${text}|${bgColor}|${textColor}|${borderColor}`;
  const existing = badgeTextureCache.get(key);
  if (existing) return existing;

  const W = 384;
  const H = 224;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, W, H);

  const x = 18;
  const y = 14;
  const w = W - 36;
  const h = 152;
  const r = 52;
  const cx = W / 2;

  const bubblePath = () => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    // Soft rounded tail
    ctx.lineTo(cx + 26, y + h);
    ctx.quadraticCurveTo(cx + 8, y + h + 10, cx, y + h + 40);
    ctx.quadraticCurveTo(cx - 8, y + h + 10, cx - 26, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  };

  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.3)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, mixColor(bgColor, 0.2));
  grad.addColorStop(0.6, bgColor);
  grad.addColorStop(1, mixColor(bgColor, -0.1));
  ctx.fillStyle = grad;
  bubblePath();
  ctx.fill();
  ctx.restore();

  const sheen = ctx.createLinearGradient(0, y, 0, y + h * 0.5);
  sheen.addColorStop(0, "rgba(255,255,255,0.3)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.roundRect(x + 6, y + 4, w - 12, h * 0.46, [r - 6, r - 6, 14, 14]);
  ctx.fill();

  ctx.strokeStyle = withAlpha(borderColor, 0.92);
  ctx.lineWidth = 4;
  bubblePath();
  ctx.stroke();

  const fontSize = text.length >= 5 ? 66 : text.length >= 4 ? 78 : text.length >= 2 ? 88 : 100;
  setCrispText(ctx, 800, fontSize);
  ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
  ctx.fillText(text, cx, y + h / 2 + 6);
  ctx.fillStyle = textColor;
  ctx.fillText(text, cx, y + h / 2 + 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  badgeTextureCache.set(key, tex);
  return tex;
}

export type CartoonFaceMood = "happy" | "impatient" | "angry" | "vip";

export const HAIR_PALETTE = [
  "#1e293b",
  "#451a03",
  "#78350f",
  "#b45309",
  "#92400e",
  "#334155",
] as const;

/**
 * Cached procedural cartoon facial expression decal texture (drawn on transparent canvas
 * so it mounts cleanly onto the front of each character's 3D head).
 */
export function getCartoonFaceTexture(
  mood: CartoonFaceMood,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const key = `face|${mood}`;
  const existing = badgeTextureCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, 128, 128);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (mood === "vip") {
    // Cool gold-rimmed VIP sunglasses + confident grin
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(18, 40, 38, 24, 8);
    ctx.roundRect(72, 40, 38, 24, 8);
    ctx.fill();
    ctx.stroke();
    // Bridge
    ctx.beginPath();
    ctx.moveTo(56, 48);
    ctx.lineTo(72, 48);
    ctx.stroke();
    // Glossy lens shine
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(26, 48);
    ctx.lineTo(36, 44);
    ctx.moveTo(80, 48);
    ctx.lineTo(90, 44);
    ctx.stroke();
    // Confident smile
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(64, 78, 18, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (mood === "angry") {
    // Deep crimson blush cheeks
    ctx.fillStyle = "rgba(185, 28, 28, 0.65)";
    ctx.beginPath();
    ctx.ellipse(26, 76, 13, 8, 0, 0, Math.PI * 2);
    ctx.ellipse(102, 76, 13, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fierce narrowed cartoon eyes
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(42, 58, 9, 0, Math.PI * 2);
    ctx.arc(86, 58, 9, 0, Math.PI * 2);
    ctx.fill();
    // White glint
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(39, 55, 3, 0, Math.PI * 2);
    ctx.arc(83, 55, 3, 0, Math.PI * 2);
    ctx.fill();

    // Sharp furrowed V-shaped angry eyebrows
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(24, 38);
    ctx.lineTo(54, 50);
    ctx.moveTo(104, 38);
    ctx.lineTo(74, 50);
    ctx.stroke();

    // Wide shouting / gritting angry frown mouth
    ctx.fillStyle = "#7f1d1d";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(64, 96, 18, Math.PI * 1.12, Math.PI * 1.88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cartoon forehead anger vein mark (popping cross!)
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(96, 16);
    ctx.quadraticCurveTo(100, 24, 108, 22);
    ctx.moveTo(112, 14);
    ctx.quadraticCurveTo(106, 20, 114, 28);
    ctx.stroke();
  } else if (mood === "impatient") {
    // Light flushed worry cheeks
    ctx.fillStyle = "rgba(251, 113, 133, 0.45)";
    ctx.beginPath();
    ctx.ellipse(26, 74, 11, 7, 0, 0, Math.PI * 2);
    ctx.ellipse(102, 74, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Side-glancing cartoon eyes
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(44, 56, 8.5, 0, Math.PI * 2);
    ctx.arc(88, 56, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(46, 53, 3, 0, Math.PI * 2);
    ctx.arc(90, 53, 3, 0, Math.PI * 2);
    ctx.fill();

    // Slightly furrowed flat eyebrows
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(28, 40);
    ctx.lineTo(52, 43);
    ctx.moveTo(76, 43);
    ctx.lineTo(100, 40);
    ctx.stroke();

    // Flat wavy impatient mouth
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(46, 86);
    ctx.quadraticCurveTo(56, 80, 64, 86);
    ctx.quadraticCurveTo(72, 92, 82, 85);
    ctx.stroke();
  } else {
    // Happy cheerful toy expression: rosy cheeks, sparkling eyes, bright curved smile!
    ctx.fillStyle = "rgba(251, 113, 133, 0.48)";
    ctx.beginPath();
    ctx.ellipse(26, 74, 11, 7, 0, 0, Math.PI * 2);
    ctx.ellipse(102, 74, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sparkling dark cartoon eyes
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(42, 54, 9.5, 0, Math.PI * 2);
    ctx.arc(86, 54, 9.5, 0, Math.PI * 2);
    ctx.fill();
    // Bright white cartoon eye catchlights
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(39, 50, 3.6, 0, Math.PI * 2);
    ctx.arc(83, 50, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(45, 57, 1.8, 0, Math.PI * 2);
    ctx.arc(89, 57, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Cheerful smile
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(64, 72, 18, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  badgeTextureCache.set(key, tex);
  return tex;
}
