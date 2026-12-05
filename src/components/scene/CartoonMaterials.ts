import * as THREE from "three";
import { ROOM_DEFS } from "@/game/constants";
import type { CardinalDir, FloorTrafficStats, OverlayMode, RoomInstance } from "@/game/types";

let cachedToonGradient: THREE.DataTexture | null = null;
const cachedToonMaterials = new Map<string, THREE.MeshToonMaterial>();

export const INK_OUTLINE_COLOR = "#1e293b";

/**
 * Procedural 4-step cel-shading gradient map (RGBAFormat for broad WebGL2 compatibility).
 * Cached as a module singleton to prevent GPU texture leaks.
 */
export function getToonGradientMap(): THREE.DataTexture {
  if (cachedToonGradient) return cachedToonGradient;

  // 4 vibrant cartoon luminance bands (bright shadows keep the toy diorama joyful)
  const bands = [126, 178, 226, 255];
  const data = new Uint8Array(bands.length * 4);
  for (let i = 0; i < bands.length; i++) {
    const v = bands[i];
    data[i * 4 + 0] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, bands.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;

  cachedToonGradient = tex;
  return tex;
}

/**
 * Shared cel-shaded MeshToonMaterial cache keyed by hex/CSS color string.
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
  grassLight: "#7cd96f",
  grassMid: "#5ec455",
  grassDark: "#43a645",
  soilTop: "#c47d59",
  soilMid: "#8f5c4d",
  soilDeep: "#52475c",
  bedrock: "#36344a",
  asphalt: "#454c5e",
  sidewalk: "#dce3ed",
  roadStripe: "#facc15",
  crosswalk: "#f8fafc",
  concreteLight: "#e2e8f0",
  concreteMid: "#cbd5e1",
  concreteDark: "#94a3b8",
  terrazzoBase: "#1e6f78",
  terrazzoBorder: "#0f4c5c",
  trimCream: "#fff7e6",
  trimSlate: "#475569",
  woodWarm: "#d99b66",
  woodDark: "#8c5a3c",
  gold: "#f59e0b",
  goldLight: "#fde047",
  glassTint: "#bae6fd",
  windowGlow: "#fef08a",
  monitorGlow: "#38bdf8",
  lampGlow: "#fde68a",
  treeTrunk: "#8c5e3c",
  foliageA: "#4ade80",
  foliageB: "#22c55e",
  foliageC: "#86efac",
  cityPastel: ["#c7d2fe", "#bae6fd", "#ddd6fe", "#fbcfe8", "#fde68a", "#bfdbfe"],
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
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  nightGlow: number;
  starOpacity: number;
}

const SKY_KEYFRAMES: SkyKeyframe[] = [
  {
    minute: 0,
    sky: "#172042",
    fog: "#1e2952",
    sunColor: "#93c5fd",
    sunIntensity: 0.65,
    hemiSky: "#435585",
    hemiGround: "#262b44",
    hemiIntensity: 0.65,
    nightGlow: 1.0,
    starOpacity: 1.0,
  },
  {
    minute: 310, // 05:10 pre-dawn
    sky: "#283266",
    fog: "#363f78",
    sunColor: "#c4b5fd",
    sunIntensity: 0.72,
    hemiSky: "#6366a8",
    hemiGround: "#3b3556",
    hemiIntensity: 0.72,
    nightGlow: 0.82,
    starOpacity: 0.7,
  },
  {
    minute: 400, // 06:40 peach dawn
    sky: "#f9b49b",
    fog: "#fcd0b8",
    sunColor: "#ffd199",
    sunIntensity: 1.45,
    hemiSky: "#fde2c4",
    hemiGround: "#b88a74",
    hemiIntensity: 0.92,
    nightGlow: 0.25,
    starOpacity: 0.05,
  },
  {
    minute: 510, // 08:30 crisp morning
    sky: "#82d4ff",
    fog: "#bce8ff",
    sunColor: "#fff8e1",
    sunIntensity: 1.95,
    hemiSky: "#d8f3ff",
    hemiGround: "#c7b299",
    hemiIntensity: 1.05,
    nightGlow: 0.0,
    starOpacity: 0.0,
  },
  {
    minute: 750, // 12:30 sunny noon
    sky: "#6bc5ff",
    fog: "#b4e3ff",
    sunColor: "#fffdf5",
    sunIntensity: 2.15,
    hemiSky: "#e6f6ff",
    hemiGround: "#d4c3aa",
    hemiIntensity: 1.12,
    nightGlow: 0.0,
    starOpacity: 0.0,
  },
  {
    minute: 990, // 16:30 warm afternoon
    sky: "#85ccf8",
    fog: "#cde8fa",
    sunColor: "#ffefc7",
    sunIntensity: 1.85,
    hemiSky: "#e0f2fe",
    hemiGround: "#c9b393",
    hemiIntensity: 1.0,
    nightGlow: 0.05,
    starOpacity: 0.0,
  },
  {
    minute: 1095, // 18:15 golden coral sunset
    sky: "#f98e6e",
    fog: "#fbb89c",
    sunColor: "#ffad66",
    sunIntensity: 1.45,
    hemiSky: "#fecba1",
    hemiGround: "#9e6f68",
    hemiIntensity: 0.88,
    nightGlow: 0.45,
    starOpacity: 0.12,
  },
  {
    minute: 1185, // 19:45 twilight lavender
    sky: "#3e3773",
    fog: "#4d4588",
    sunColor: "#a5b4fc",
    sunIntensity: 0.85,
    hemiSky: "#6b63a6",
    hemiGround: "#3b355c",
    hemiIntensity: 0.72,
    nightGlow: 0.85,
    starOpacity: 0.65,
  },
  {
    minute: 1290, // 21:30 starry night
    sky: "#172042",
    fog: "#1e2952",
    sunColor: "#93c5fd",
    sunIntensity: 0.65,
    hemiSky: "#435585",
    hemiGround: "#262b44",
    hemiIntensity: 0.65,
    nightGlow: 1.0,
    starOpacity: 1.0,
  },
  {
    minute: 1440,
    sky: "#172042",
    fog: "#1e2952",
    sunColor: "#93c5fd",
    sunIntensity: 0.65,
    hemiSky: "#435585",
    hemiGround: "#262b44",
    hemiIntensity: 0.65,
    nightGlow: 1.0,
    starOpacity: 1.0,
  },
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

  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 72;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, 160, 72);
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 6;
  const r = 16;
  ctx.beginPath();
  ctx.moveTo(r + 4, 4);
  ctx.lineTo(156 - r, 4);
  ctx.quadraticCurveTo(156, 4, 156, 4 + r);
  ctx.lineTo(156, 68 - r);
  ctx.quadraticCurveTo(156, 68, 156 - r, 68);
  ctx.lineTo(4 + r, 68);
  ctx.quadraticCurveTo(4, 68, 4, 68 - r);
  ctx.lineTo(4, 4 + r);
  ctx.quadraticCurveTo(4, 4, 4 + r, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const fontSize = text.length >= 4 ? 30 : 36;
  ctx.fillStyle = textColor;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 80, 38);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  badgeTextureCache.set(key, tex);
  return tex;
}

/**
 * Cached procedural cartoon speech bubble texture for waiting commuters
 * ("FULL!", "!", "...", disconnected warnings, etc.).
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

  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 112;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, 192, 112);

  // Rounded speech bubble body + bottom tail
  const x = 10;
  const y = 8;
  const w = 172;
  const h = 76;
  const r = 24;

  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 7;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(114, y + h);
  ctx.lineTo(96, 104);
  ctx.lineTo(78, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const fontSize = text.length >= 4 ? 42 : text.length >= 2 ? 46 : 52;
  ctx.fillStyle = textColor;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 96, y + h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
