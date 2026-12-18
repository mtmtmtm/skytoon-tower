"use client";

import React, { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  B1_CAR_IN_ROW,
  B1_CAR_OUT_ROW,
  FLOOR_HEIGHT,
  INITIAL_PLOT_BOUNDS,
  MIN_FLOOR,
  TILE_SIZE,
  TOWER_DEPTH,
  colToWorldX,
  rowToWorldZ,
} from "@/game/constants";
import { getMainEntranceLobby } from "@/game/simulation";
import { useGameStore } from "@/store/useGameStore";
import { getPlotFrame } from "./RoomModels";
import {
  CARTOON_PALETTE,
  getBadgeTexture,
  getSkyPalette,
  getTexturedSurfaceMaterial,
  getToonMaterial,
  type ArchitecturalTextureKind,
} from "./CartoonMaterials";

const PIT_DEPTH = Math.abs(MIN_FLOOR) * FLOOR_HEIGHT; // 5.2
// The street stays where the simulation drives cars & commuters (STREET_IN_Z)
const ROAD_Z = TOWER_DEPTH / 2 + 4.2;

type V3 = [number, number, number];

// ---------------------------------------------------------------------------
// Celestial orbs (exported so the TowerScene sky dome blooms exactly around the visible sun)
// ---------------------------------------------------------------------------

/** Writes the visible sun orb world position into `out`; returns false when the sun is down. */
export function getSunOrbPosition(timeMinutes: number, out: THREE.Vector3): boolean {
  const m = ((timeMinutes % 1440) + 1440) % 1440;
  if (m < 340 || m > 1160) return false;
  const angle = ((m - 340) / (1160 - 340)) * Math.PI;
  out.set(-Math.cos(angle) * 58, Math.sin(angle) * 44 + 8, -48);
  return true;
}

function getMoonOrbPosition(timeMinutes: number, out: THREE.Vector3): boolean {
  const m = ((timeMinutes % 1440) + 1440) % 1440;
  if (!(m < 380 || m > 1110)) return false;
  const nm = m > 1110 ? m - 1110 : m + 330;
  const angle = (nm / 710) * Math.PI;
  out.set(-Math.cos(angle) * 52, Math.sin(angle) * 38 + 12, -46);
  return true;
}

// ---------------------------------------------------------------------------
// Shared geometry helpers
// ---------------------------------------------------------------------------

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const TREE_TRUNK_GEOM = new THREE.CylinderGeometry(0.36, 0.5, 1, 7);
const TREE_CONE_GEOM = new THREE.ConeGeometry(1, 1, 8);
const TREE_PUFF_GEOM = new THREE.IcosahedronGeometry(1, 1);
const SHADOW_DISC_GEOM = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const CLOUD_PUFF_GEOM = new THREE.IcosahedronGeometry(1, 2);
const LAMP_CONE_GEOM = new THREE.ConeGeometry(1, 1, 18, 1, true);
const ORB_GEOM = new THREE.SphereGeometry(1, 24, 16);

/** Box whose UVs are scaled to world units (1 texture tile = `tile` units) so micro-textures never stretch. */
const worldBoxCache = new Map<string, THREE.BoxGeometry>();
function getWorldBox(w: number, h: number, d: number, tile = 4): THREE.BoxGeometry {
  const key = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}|${tile}`;
  const hit = worldBoxCache.get(key);
  if (hit) return hit;
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Face order: +X, -X, +Y, -Y, +Z, -Z (4 verts each)
  const dims: Array<[number, number]> = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
    }
  }
  uv.needsUpdate = true;
  worldBoxCache.set(key, g);
  return g;
}

interface InstanceItem {
  p: V3;
  s?: V3;
  r?: V3;
  c?: string;
}

const _dummy = new THREE.Object3D();
const _instColor = new THREE.Color();

/** One InstancedMesh (single draw call) for many identical props, with optional per-instance colour. */
function Instances({
  geometry,
  material,
  items,
  castShadow = false,
  receiveShadow = false,
  renderOrder,
  visibleRef,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: InstanceItem[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
  visibleRef?: React.MutableRefObject<THREE.InstancedMesh | null>;
}) {
  const ref = useRef<THREE.InstancedMesh | null>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      _dummy.position.set(it.p[0], it.p[1], it.p[2]);
      if (it.r) _dummy.rotation.set(it.r[0], it.r[1], it.r[2]);
      else _dummy.rotation.set(0, 0, 0);
      if (it.s) _dummy.scale.set(it.s[0], it.s[1], it.s[2]);
      else _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
      if (it.c) mesh.setColorAt(i, _instColor.set(it.c));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    if (visibleRef) visibleRef.current = mesh;
  }, [items, visibleRef]);
  if (!items.length) return null;
  return (
    <instancedMesh
      key={items.length}
      ref={ref}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      renderOrder={renderOrder}
      raycast={() => null}
    />
  );
}

// ---------------------------------------------------------------------------
// Sculpted botanical trees
// ---------------------------------------------------------------------------

type TreeKind = "emerald" | "sage" | "blossom" | "round";

interface TreeSpec {
  x: number;
  z: number;
  scale: number;
  kind: TreeKind;
}

const TREES: TreeSpec[] = [
  { x: -21.5, z: -2.5, scale: 1.15, kind: "emerald" },
  { x: -25.0, z: 3.5, scale: 0.95, kind: "blossom" },
  { x: -20.0, z: -11.5, scale: 1.25, kind: "round" },
  { x: -27.5, z: -9.5, scale: 1.0, kind: "emerald" },
  { x: 16.5, z: 2.0, scale: 1.1, kind: "sage" },
  { x: 20.5, z: -3.5, scale: 1.3, kind: "emerald" },
  { x: 24.5, z: 3.2, scale: 0.95, kind: "blossom" },
  { x: 18.5, z: -11.0, scale: 1.2, kind: "round" },
  { x: 26.5, z: -10.0, scale: 1.05, kind: "emerald" },
  { x: -9.5, z: -14.2, scale: 1.05, kind: "sage" },
  { x: 4.5, z: -14.6, scale: 1.15, kind: "emerald" },
  { x: 12.5, z: -13.8, scale: 0.95, kind: "blossom" },
  { x: -22.5, z: 19.8, scale: 1.0, kind: "round" },
  { x: 19.5, z: 19.6, scale: 1.1, kind: "sage" },
  { x: -32.5, z: 6.5, scale: 1.2, kind: "emerald" },
  { x: 31.5, z: 7.0, scale: 1.15, kind: "round" },
  { x: -35.0, z: -4.0, scale: 1.05, kind: "sage" },
  { x: 34.0, z: -3.0, scale: 1.0, kind: "emerald" },
  { x: -15.5, z: -19.0, scale: 1.1, kind: "blossom" },
  { x: 8.5, z: -19.5, scale: 1.05, kind: "round" },
  { x: -33.0, z: 19.5, scale: 0.9, kind: "blossom" },
  { x: 30.0, z: 20.0, scale: 0.95, kind: "emerald" },
];

const FOLIAGE: Record<TreeKind, [string, string, string]> = {
  emerald: ["#2f7d4a", "#3b8c52", "#4ea864"],
  sage: ["#7fae86", "#8cc79a", "#a9d5b2"],
  blossom: ["#f2a7bb", "#f6b8c8", "#fbd3dd"],
  round: ["#3f9a5a", "#4ea864", "#6bbf7d"],
};

function buildTreeInstances(trees: TreeSpec[]) {
  const trunks: InstanceItem[] = [];
  const cones: InstanceItem[] = [];
  const puffs: InstanceItem[] = [];
  const shadows: InstanceItem[] = [];
  for (const t of trees) {
    const k = t.scale;
    const [c0, c1, c2] = FOLIAGE[t.kind];
    shadows.push({ p: [t.x + 0.25 * k, 0.025, t.z + 0.2 * k], s: [1.35 * k, 1, 1.15 * k] });
    if (t.kind === "emerald") {
      // Graceful three-tier stylised conifer
      trunks.push({ p: [t.x, 0.55 * k, t.z], s: [0.32 * k, 1.1 * k, 0.32 * k], c: CARTOON_PALETTE.treeTrunk });
      cones.push({ p: [t.x, 1.55 * k, t.z], s: [1.15 * k, 1.5 * k, 1.15 * k], c: c0 });
      cones.push({ p: [t.x, 2.35 * k, t.z], s: [0.88 * k, 1.25 * k, 0.88 * k], c: c1 });
      cones.push({ p: [t.x, 3.05 * k, t.z], s: [0.58 * k, 1.0 * k, 0.58 * k], c: c2 });
    } else {
      // Layered canopy puffs (sage / blossom / round broadleaf)
      trunks.push({ p: [t.x, 0.75 * k, t.z], s: [0.3 * k, 1.5 * k, 0.3 * k], c: CARTOON_PALETTE.treeTrunk });
      puffs.push({ p: [t.x, 1.9 * k, t.z], s: [1.05 * k, 0.86 * k, 1.05 * k], c: c0 });
      puffs.push({ p: [t.x + 0.42 * k, 2.4 * k, t.z + 0.18 * k], s: [0.7 * k, 0.6 * k, 0.7 * k], c: c1 });
      puffs.push({ p: [t.x - 0.38 * k, 2.3 * k, t.z - 0.24 * k], s: [0.68 * k, 0.58 * k, 0.68 * k], c: c1 });
      puffs.push({ p: [t.x + 0.05 * k, 2.82 * k, t.z - 0.02 * k], s: [0.52 * k, 0.46 * k, 0.52 * k], c: c2 });
    }
  }
  return { trunks, cones, puffs, shadows };
}

// ---------------------------------------------------------------------------
// Refined multi-layered city horizon skyline (merged: 2 draw calls per layer)
// ---------------------------------------------------------------------------

type CityStyle = "slab" | "stepped" | "spire" | "crown";

interface CityBuildingSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  style: CityStyle;
}

const NEAR_CITY: CityBuildingSpec[] = [
  { x: -34, z: -22, w: 6.5, h: 15, d: 5.5, color: CARTOON_PALETTE.cityPastel[0], style: "stepped" },
  { x: -26, z: -25, w: 7.2, h: 21, d: 6.0, color: CARTOON_PALETTE.cityPastel[1], style: "crown" },
  { x: -17, z: -27, w: 6.0, h: 17, d: 5.5, color: CARTOON_PALETTE.cityPastel[2], style: "slab" },
  { x: -9, z: -28, w: 7.5, h: 24, d: 6.5, color: CARTOON_PALETTE.cityPastel[5], style: "spire" },
  { x: 0, z: -29, w: 6.8, h: 19, d: 5.8, color: CARTOON_PALETTE.cityPastel[3], style: "stepped" },
  { x: 9, z: -28, w: 7.0, h: 26, d: 6.2, color: CARTOON_PALETTE.cityPastel[4], style: "crown" },
  { x: 18, z: -26, w: 6.5, h: 18, d: 5.5, color: CARTOON_PALETTE.cityPastel[0], style: "slab" },
  { x: 27, z: -24, w: 7.8, h: 22, d: 6.2, color: CARTOON_PALETTE.cityPastel[2], style: "spire" },
  { x: 35, z: -21, w: 6.2, h: 14, d: 5.5, color: CARTOON_PALETTE.cityPastel[1], style: "stepped" },
  { x: -37, z: -12, w: 5.5, h: 12, d: 6.0, color: CARTOON_PALETTE.cityPastel[5], style: "slab" },
  { x: 37, z: -11, w: 5.8, h: 13, d: 6.0, color: CARTOON_PALETTE.cityPastel[3], style: "crown" },
];

function seededRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FAR_CITY: CityBuildingSpec[] = (() => {
  const rnd = seededRng(1337);
  const styles: CityStyle[] = ["slab", "stepped", "spire", "crown"];
  const list: CityBuildingSpec[] = [];
  for (let x = -82; x <= 82; x += 7 + rnd() * 3) {
    list.push({
      x,
      z: -50 - rnd() * 14,
      w: 5.5 + rnd() * 4.5,
      h: 14 + rnd() * 24 + (Math.abs(x) < 30 ? 8 : 0),
      d: 5 + rnd() * 3,
      color: CARTOON_PALETTE.cityPastel[Math.floor(rnd() * CARTOON_PALETTE.cityPastel.length)],
      style: styles[Math.floor(rnd() * styles.length)],
    });
  }
  return list;
})();

const cityWindowTextures = new Map<boolean, THREE.CanvasTexture>();
function getCityWindowTexture(lightsOnly = false): THREE.CanvasTexture | null {
  const cached = cityWindowTextures.get(lightsOnly);
  if (cached) return cached;
  if (typeof document === "undefined") return null;
  const S = 128;
  const canvas = document.createElement("canvas");
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const rnd = seededRng(42);
  ctx.fillStyle = lightsOnly ? "#000000" : "#f0f5fc";
  ctx.fillRect(0, 0, S, S);
  // Separate night mask keeps the pale day frames from glowing after sunset.
  const n = 4;
  const cell = S / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const v = rnd();
      if (lightsOnly && v < 0.63) continue;
      ctx.fillStyle = lightsOnly ? "#fff5d6" : `hsl(201, 42%, ${69 + v * 12}%)`;
      ctx.beginPath();
      ctx.roundRect(c * cell + 3, r * cell + 4, cell - 6, cell - 8, 5);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cityWindowTextures.set(lightsOnly, tex);
  return tex;
}

function colorize(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  _instColor.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = _instColor.r;
    arr[i * 3 + 1] = _instColor.g;
    arr[i * 3 + 2] = _instColor.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return g;
}

function windowPlane(w: number, h: number, pos: V3, rotY: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Snap to whole rows so no building ends with a band of half cut windows.
  const columns = Math.max(2, Math.round(w / 1.05));
  const rows = Math.max(2, Math.round(h / 1.35));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * columns / 4, uv.getY(i) * rows / 4);
  g.rotateY(rotY);
  g.translate(pos[0], pos[1], pos[2]);
  return colorize(g, "#ffffff");
}

/** Builds merged body / window / beacon geometries for one skyline layer. */
function buildSkylineLayer(specs: CityBuildingSpec[], waterfront = false) {
  const bodies: THREE.BufferGeometry[] = [];
  const windows: THREE.BufferGeometry[] = [];
  const beacons: THREE.BufferGeometry[] = [];
  const trim = "#e7e3dc";

  const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, withWindows: boolean) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    bodies.push(colorize(g, color));
    if (withWindows && h > 3) {
      const wh = h * 0.84;
      const wy = y + h * 0.04;
      windows.push(windowPlane(w * 0.84, wh, [x, wy, z + d / 2 + 0.03], 0));
      windows.push(windowPlane(d * 0.8, wh, [x + w / 2 + 0.03, wy, z], Math.PI / 2));
      windows.push(windowPlane(d * 0.8, wh, [x - w / 2 - 0.03, wy, z], -Math.PI / 2));
    }
  };

  if (waterfront) {
    // Back the distant skyline with a quayside across the blue harbour.
    // Merge it into the same body geometry, preserving the skyline draw count.
    addBox(176, 1.4, 26, 0, -0.72, -57, "#8eb5c1", false);
    addBox(176, 0.16, 2.6, 0, 0.07, -46, "#bed5d9", false);
    addBox(176, 0.24, 0.38, 0, 0.1, -44.2, trim, false);
  }

  for (const b of specs) {
    const { x, z, w, d, color } = b;
    const h = b.h * (b.style === "slab" ? 0.58 : 0.78);
    if (b.style === "stepped") {
      // Art-deco setbacks
      const h1 = h * 0.58;
      const h2 = h * 0.28;
      const h3 = h * 0.14;
      addBox(w, h1, d, x, h1 / 2, z, color, true);
      addBox(w * 0.78, h2, d * 0.8, x, h1 + h2 / 2, z, color, true);
      addBox(w * 0.52, h3, d * 0.58, x, h1 + h2 + h3 / 2, z, color, true);
      addBox(w * 0.82, 0.28, d * 0.84, x, h1 + 0.14, z, trim, false);
    } else if (b.style === "spire") {
      addBox(w, h, d, x, h / 2, z, color, true);
      addBox(w * 0.64, 1.4, d * 0.64, x, h + 0.7, z, trim, false);
      const sp = new THREE.CylinderGeometry(0.06, 0.32, h * 0.3, 6);
      sp.translate(x, h + 1.4 + h * 0.15, z);
      bodies.push(colorize(sp, "#94a3b8"));
      const bc = new THREE.SphereGeometry(0.28, 8, 6);
      bc.translate(x, h + 1.4 + h * 0.3 + 0.1, z);
      beacons.push(colorize(bc, "#ffffff"));
    } else if (b.style === "crown") {
      addBox(w, h, d, x, h / 2, z, color, true);
      addBox(w * 1.04, 0.3, d * 1.04, x, h + 0.15, z, trim, false);
      const cr = new THREE.ConeGeometry(Math.min(w, d) * 0.62, h * 0.18, 4);
      cr.rotateY(Math.PI / 4);
      cr.translate(x, h + 0.3 + h * 0.09, z);
      bodies.push(colorize(cr, "#a7b4c4"));
    } else {
      addBox(w, h, d, x, h / 2, z, color, true);
      // A low residential silhouette with wraparound balconies.
      for (let y = h * 0.32; y < h; y += h * 0.28) {
        addBox(w + 0.24, 0.16, d + 0.36, x, y, z, trim, false);
      }
      addBox(w * 0.7, 0.9, d * 0.6, x, h + 0.45, z, trim, false);
    }
  }
  const merge = (list: THREE.BufferGeometry[]) => {
    if (!list.length) return null;
    const m = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    return m;
  };
  return { body: merge(bodies), windows: merge(windows), beacons: merge(beacons) };
}

// ---------------------------------------------------------------------------
// Fluffy layered clouds (one InstancedMesh for every puff)
// ---------------------------------------------------------------------------

interface CloudSpec {
  x: number;
  y: number;
  z: number;
  scale: number;
  speed: number;
}

const CLOUDS: CloudSpec[] = [
  { x: -115, y: 98, z: -108, scale: 2.1, speed: 0.42 },
  { x: -55, y: 112, z: -124, scale: 2.4, speed: 0.34 },
  { x: 18, y: 104, z: -116, scale: 2.0, speed: 0.48 },
  { x: 82, y: 118, z: -132, scale: 2.3, speed: 0.31 },
  { x: -86, y: 106, z: -146, scale: 2.6, speed: 0.36 },
  { x: 54, y: 96, z: -104, scale: 1.9, speed: 0.46 },
  { x: -132, y: 124, z: -158, scale: 2.9, speed: 0.22 },
  { x: 128, y: 128, z: -162, scale: 3.1, speed: 0.2 },
];

// Puff offsets inside a cloud: flattened base layer + rounded crown
const CLOUD_PUFFS: Array<{ o: V3; s: V3 }> = [
  { o: [0, 0, 0], s: [1.6, 1.0, 1.25] },
  { o: [-1.35, -0.28, 0.1], s: [1.15, 0.72, 0.95] },
  { o: [1.4, -0.24, -0.1], s: [1.2, 0.76, 1.0] },
  { o: [0.35, 0.62, 0.2], s: [1.05, 0.86, 0.95] },
  { o: [-0.55, 0.42, -0.25], s: [0.85, 0.7, 0.8] },
  { o: [2.3, -0.42, 0.15], s: [0.75, 0.5, 0.7] },
  { o: [-2.2, -0.45, -0.1], s: [0.7, 0.46, 0.66] },
];

const LAMP_X_POSITIONS = [-24, -10, -4.5, 4.5, 11, 22, -34, 33];

export const EnvironmentBackdrop = React.memo(function EnvironmentBackdrop() {
  const pSignTex = useMemo(() => getBadgeTexture("P", "#0369a1", "#ffffff", "#e0f2fe"), []);
  const inSignTex = useMemo(() => getBadgeTexture("IN", "#16a34a", "#ffffff", "#bbf7d0"), []);
  const outSignTex = useMemo(() => getBadgeTexture("OUT", "#f0616d", "#ffffff", "#ffe4e6"), []);
  const plotBounds = useGameStore((s) => s.plotBounds) ?? INITIAL_PLOT_BOUNDS;
  // Primitive selector: only re-renders when the main entrance column actually moves
  const entranceCol = useGameStore((s) => getMainEntranceLobby(s.rooms)?.col ?? 4);
  const entranceX = colToWorldX(entranceCol);
  // Pit, terrain cut-outs & the West car ramp follow the (expandable) plot every time it grows
  const frame = getPlotFrame(plotBounds);
  const pitMinX = frame.minX;
  const pitMaxX = frame.maxX;
  const pitMinZ = frame.minZ;
  const pitMaxZ = frame.maxZ;
  const pitW = frame.w;
  const pitD = frame.d;
  const pitCX = frame.cx;
  const pitCZ = frame.cz;
  // Two-lane West ramp: east lane = IN (descending), west lane = OUT (ascending)
  const RAMP_LANE_W = TILE_SIZE;
  const RAMP_HALF = RAMP_LANE_W + 0.25; // half-width incl. curbs
  const RAMP_X = pitMinX - RAMP_HALF - 0.6;
  // B1 West Gate portal spans BOTH rows: B1_CAR_IN_ROW (IN) + B1_CAR_OUT_ROW (OUT)
  const gateInZ = rowToWorldZ(B1_CAR_IN_ROW);
  const gateOutZ = rowToWorldZ(B1_CAR_OUT_ROW);
  const gateOpenZ = (gateInZ + gateOutZ) / 2;
  const gateOpenHalf = Math.abs(gateOutZ - gateInZ) / 2 + TILE_SIZE / 2 + 0.1;

  // ---- Shared materials (cached singletons: zero per-render GPU allocations) ----
  const mats = useMemo(() => {
    const surf = (c: string, k: ArchitecturalTextureKind) => getTexturedSurfaceMaterial(c, k);
    const water = new THREE.MeshStandardMaterial({
      color: CARTOON_PALETTE.water,
      roughness: 0.08,
      metalness: 0.3,
      emissive: "#0e7490",
      emissiveIntensity: 0.05,
    });
    const aluminum = new THREE.MeshStandardMaterial({ color: "#d4dae2", metalness: 0.55, roughness: 0.3 });
    const glass = new THREE.MeshStandardMaterial({
      color: "#bfe3f5",
      transparent: true,
      opacity: 0.32,
      roughness: 0.08,
      metalness: 0.2,
      depthWrite: false,
    });
    const lampHead = new THREE.MeshStandardMaterial({
      color: "#fffaf0",
      emissive: "#fde68a",
      emissiveIntensity: 0.3,
      roughness: 0.3,
    });
    const lampCone = new THREE.MeshBasicMaterial({
      color: "#fde68a",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const lampPool = new THREE.MeshBasicMaterial({
      color: "#fcd38d",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const shadow = new THREE.MeshBasicMaterial({
      color: "#0f172a",
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const ledIn = new THREE.MeshStandardMaterial({ color: "#86efac", emissive: "#22c55e", emissiveIntensity: 1.2 });
    const ledOut = new THREE.MeshStandardMaterial({ color: "#fda4af", emissive: "#f0616d", emissiveIntensity: 1.2 });
    const amberLed = new THREE.MeshStandardMaterial({ color: "#fde68a", emissive: "#f59e0b", emissiveIntensity: 0.4 });
    const cityBody = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.04 });
    const cityFar = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0,
      emissive: "#cbe8fb",
      emissiveIntensity: 0.4,
    });
    const winTex = getCityWindowTexture();
    const cityWindows = new THREE.MeshStandardMaterial({
      color: "#edf6ff",
      map: winTex,
      emissive: "#ffcf87",
      emissiveMap: getCityWindowTexture(true),
      emissiveIntensity: 0.05,
      roughness: 0.84,
      metalness: 0,
    });
    const cityFarWindows = cityWindows.clone();
    const beacon = new THREE.MeshBasicMaterial({ color: "#ef4444", fog: false });
    const cloud = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 1,
      metalness: 0,
      emissive: "#ffffff",
      emissiveIntensity: 0.35,
    });
    const star = new THREE.PointsMaterial({
      color: "#fef9c3",
      size: 0.9,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    const sunOrb = new THREE.MeshBasicMaterial({ color: "#fff3c4", fog: false, toneMapped: false });
    const sunHalo = new THREE.MeshBasicMaterial({
      color: "#ffd38a",
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const moonOrb = new THREE.MeshBasicMaterial({ color: "#e8eefc", fog: false, toneMapped: false });
    const moonHalo = new THREE.MeshBasicMaterial({
      color: "#93c5fd",
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    return {
      grass: surf(CARTOON_PALETTE.grassMid, "grass"),
      grassLight: surf(CARTOON_PALETTE.grassLight, "grass"),
      paver: surf("#efe6d6", "paver"),
      plaza: surf("#f3ece0", "paver"),
      travertine: surf(CARTOON_PALETTE.travertine, "travertine"),
      travertineDeep: surf(CARTOON_PALETTE.travertineDeep, "travertine"),
      slate: surf("#334155", "concrete"),
      slateDeep: surf("#253042", "concrete"),
      concrete: surf("#a3abb6", "concrete"),
      concreteLight: surf("#d6d1c8", "concrete"),
      concreteDark: surf("#5b6472", "concrete"),
      asphalt: surf(CARTOON_PALETTE.asphalt, "asphalt"),
      sidewalk: surf(CARTOON_PALETTE.sidewalk, "paver"),
      soilTop: getToonMaterial(CARTOON_PALETTE.soilTop),
      soilMid: getToonMaterial(CARTOON_PALETTE.soilMid),
      soilDeep: getToonMaterial(CARTOON_PALETTE.soilDeep),
      champagne: getToonMaterial(CARTOON_PALETTE.champagne),
      titanium: getToonMaterial(CARTOON_PALETTE.titanium),
      white: getToonMaterial("#ffffff"),
      laneWhite: getToonMaterial("#f8f6f0"),
      laneYellow: getToonMaterial(CARTOON_PALETTE.roadStripe),
      boomRed: getToonMaterial("#e5484d"),
      planterGreen: getToonMaterial("#3f9a5a"),
      water,
      aluminum,
      glass,
      lampHead,
      lampCone,
      lampPool,
      shadow,
      ledIn,
      ledOut,
      amberLed,
      cityBody,
      cityFar,
      cityWindows,
      cityFarWindows,
      beacon,
      cloud,
      star,
      sunOrb,
      sunHalo,
      moonOrb,
      moonHalo,
    };
  }, []);

  const visibleTrees = useMemo(
    () =>
      TREES.filter(
        (t) =>
          !(
            t.x > RAMP_X - RAMP_HALF - 2.2 &&
            t.x < pitMaxX + 2.2 &&
            t.z > pitMinZ - 2.2 &&
            t.z < Math.max(pitMaxZ, ROAD_Z) + 3.4
          ) &&
          // Keep the street, sidewalks & curved walkways clear
          !(t.z > ROAD_Z - 3.2 && t.z < ROAD_Z + 3.0),
      ),
    [pitMaxX, pitMinZ, pitMaxZ, RAMP_X, RAMP_HALF],
  );
  const treeParts = useMemo(() => buildTreeInstances(visibleTrees), [visibleTrees]);

  const skyline = useMemo(() => ({ near: buildSkylineLayer(NEAR_CITY), far: buildSkylineLayer(FAR_CITY, true) }), []);

  const starGeom = useMemo(() => {
    const rnd = seededRng(9301);
    const pts = new Float32Array(180 * 3);
    for (let i = 0; i < 180; i++) {
      const a = Math.PI * (0.05 + rnd() * 0.9);
      const r = 120 + rnd() * 40;
      pts[i * 3] = -Math.cos(a) * r;
      pts[i * 3 + 1] = 30 + rnd() * 70;
      pts[i * 3 + 2] = -Math.sin(a) * r * 0.75 - 20;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    return g;
  }, []);

  const cloudMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const cloudXRef = useRef<number[]>(CLOUDS.map((c) => c.x));
  const sunGroupRef = useRef<THREE.Group | null>(null);
  const moonGroupRef = useRef<THREE.Group | null>(null);
  const starsRef = useRef<THREE.Points | null>(null);
  const lampConeRef = useRef<THREE.InstancedMesh | null>(null);
  const lampPoolRef = useRef<THREE.InstancedMesh | null>(null);
  const _orb = useMemo(() => new THREE.Vector3(), []);
  const _tint = useMemo(() => new THREE.Color(), []);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1);
    const timeMinutes = useGameStore.getState().timeMinutes;
    const sky = getSkyPalette(timeMinutes);
    const glow = sky.nightGlow;

    // Drifting clouds (one instanced draw call, ~50 puffs)
    const cm = cloudMeshRef.current;
    if (cm) {
      let idx = 0;
      for (let i = 0; i < CLOUDS.length; i++) {
        const c = CLOUDS[i];
        let x = cloudXRef.current[i] + c.speed * dt;
        if (x > 165) x = -165;
        cloudXRef.current[i] = x;
        const bob = Math.sin(clock.getElapsedTime() * 0.25 + i) * 0.25;
        for (const puff of CLOUD_PUFFS) {
          _dummy.position.set(x + puff.o[0] * c.scale, c.y + bob + puff.o[1] * c.scale, c.z + puff.o[2] * c.scale);
          _dummy.rotation.set(0, i * 0.7, 0);
          _dummy.scale.set(puff.s[0] * c.scale, puff.s[1] * c.scale, puff.s[2] * c.scale);
          _dummy.updateMatrix();
          cm.setMatrixAt(idx++, _dummy.matrix);
        }
      }
      cm.instanceMatrix.needsUpdate = true;
      mats.cloud.color.set(sky.cloudColor);
      mats.cloud.emissive.set(sky.cloudColor);
      mats.cloud.emissiveIntensity = 0.28 + glow * 0.1;
    }

    if (sunGroupRef.current) {
      const up = getSunOrbPosition(timeMinutes, _orb);
      sunGroupRef.current.visible = up;
      if (up) sunGroupRef.current.position.copy(_orb);
      mats.sunHalo.opacity = 0.22 * (1 - glow * 0.6);
    }
    if (moonGroupRef.current) {
      const up = getMoonOrbPosition(timeMinutes, _orb);
      moonGroupRef.current.visible = up;
      if (up) moonGroupRef.current.position.copy(_orb);
    }
    if (starsRef.current) {
      starsRef.current.visible = sky.starOpacity > 0.02;
      mats.star.opacity = sky.starOpacity;
    }

    // Streetlamps: LED heads + soft additive light cones / ground pools at dusk & night
    mats.lampHead.emissiveIntensity = 0.25 + glow * 2.4;
    mats.lampCone.opacity = glow * 0.14;
    mats.lampPool.opacity = glow * 0.32;
    if (lampConeRef.current) lampConeRef.current.visible = glow > 0.05;
    if (lampPoolRef.current) lampPoolRef.current.visible = glow > 0.05;
    mats.amberLed.emissiveIntensity = 0.35 + glow * 1.2;
    mats.water.emissiveIntensity = 0.05 + glow * 0.35;

    // City skyline: warm window bands glow at dusk/night; far layer hazes into the horizon
    mats.cityWindows.emissiveIntensity = glow * 0.68;
    mats.cityFarWindows.emissiveIntensity = glow * 0.34;
    _tint.set(sky.horizonColor).lerp(_instColor.set(sky.fogColor), 0.5);
    // Keep the tower crystal clear while fading only the two skyline layers.
    mats.cityBody.emissive.copy(_tint);
    mats.cityBody.emissiveIntensity = 0.14 - glow * 0.1;
    mats.cityFar.emissive.copy(_tint);
    mats.cityFar.emissiveIntensity = 0.38 - glow * 0.26;
    mats.cityFarWindows.color.set("#edf6ff").lerp(_tint, 0.55);
    mats.beacon.color.set(Math.sin(clock.getElapsedTime() * 3.2) > 0.2 ? "#ef4444" : "#7f1d1d");
  });

  const roadDashXs = useMemo(() => {
    const arr: InstanceItem[] = [];
    for (let x = -40; x <= 40; x += 4.2) {
      if (Math.abs(x - entranceX) < 2.6) continue;
      arr.push({ p: [x, 0.03, ROAD_Z], s: [2.1, 0.02, 0.12] });
    }
    return arr;
  }, [entranceX]);

  const lampParts = useMemo(() => {
    const poles: InstanceItem[] = [];
    const arms: InstanceItem[] = [];
    const heads: InstanceItem[] = [];
    const cones: InstanceItem[] = [];
    const pools: InstanceItem[] = [];
    const z = ROAD_Z - 2.15;
    for (const lx of LAMP_X_POSITIONS) {
      if (Math.abs(lx - entranceX) < 2.4) continue;
      poles.push({ p: [lx, 1.55, z], s: [0.12, 3.1, 0.12] });
      poles.push({ p: [lx, 0.1, z], s: [0.3, 0.2, 0.3] });
      arms.push({ p: [lx, 3.08, z + 0.4], s: [0.07, 0.06, 0.86] });
      heads.push({ p: [lx, 3.02, z + 0.78], s: [0.24, 0.07, 0.46] });
      cones.push({ p: [lx, 3.0 - 1.45, z + 0.78], s: [1.05, 2.9, 1.05] });
      pools.push({ p: [lx, 0.05, z + 0.9], s: [1.25, 1, 1.25] });
    }
    return { poles, arms, heads, cones, pools };
  }, [entranceX]);

  // Ramp dimensions follow the 10x10 footprint, with its crest beside the road.
  const rampCrestZ = ROAD_Z - 1.6;
  const rampLandingZ = gateOpenZ;
  const rampRunZ = rampCrestZ - rampLandingZ;
  const rampLength = Math.hypot(rampRunZ, FLOOR_HEIGHT);
  const rampAngle = Math.atan2(FLOOR_HEIGHT, rampRunZ);
  const rampMidZ = (rampCrestZ + rampLandingZ) / 2;

  // Island outer bounds
  const islandHalfW = 42;
  const sideTerrainW = Math.max(0.5, islandHalfW - (pitMaxX + 0.35));
  const sideTerrainCenterX = pitMaxX + 0.35 + sideTerrainW / 2;
  const frontEdgeZ = ROAD_Z + 7.2; // 22.4
  const backEdgeZ = -32.0;
  const backDepth = pitMinZ - 0.3 - backEdgeZ;
  const backCenterZ = (pitMinZ - 0.3 + backEdgeZ) / 2;
  const sideDepth = frontEdgeZ - (pitMinZ - 0.3);
  const sideCenterZ = (pitMinZ - 0.3 + frontEdgeZ) / 2;
  const islandDepth = frontEdgeZ - backEdgeZ;
  const islandCZ = (backEdgeZ + frontEdgeZ) / 2;
  // Leave the western ramp and its basement entrance open to the sky (strips between ramp & pit).
  const rampOuterW = RAMP_HALF + 0.3;
  const westStripW = pitMinX - 0.35 - (RAMP_X + rampOuterW);
  const westStripX = (RAMP_X + rampOuterW + pitMinX - 0.35) / 2;
  const northStripD = gateOpenZ - gateOpenHalf - (pitMinZ - 0.3);
  const westTerrainRects = [
    { x: (-islandHalfW + RAMP_X - rampOuterW) / 2, z: sideCenterZ, w: islandHalfW + RAMP_X - rampOuterW, d: sideDepth },
    { x: westStripX, z: (pitMinZ - 0.3 + gateOpenZ - gateOpenHalf) / 2, w: westStripW, d: northStripD },
    { x: westStripX, z: (ROAD_Z + frontEdgeZ) / 2, w: westStripW, d: frontEdgeZ - ROAD_Z },
  ].filter((r) => r.w > 0.05 && r.d > 0.05);
  const westWallSegments = [
    { z0: pitMinZ - 0.18, z1: gateOpenZ - gateOpenHalf },
    { z0: gateOpenZ + gateOpenHalf, z1: pitMaxZ + 0.18 },
  ].filter((seg) => seg.z1 - seg.z0 > 0.05);
  const westLawnW = islandHalfW + RAMP_X - rampOuterW;

  // Sculpted soil strata bands on the exposed diorama faces (one instanced draw call)
  const strata = useMemo<InstanceItem[]>(() => {
    const bands: Array<{ y: number; h: number; c: string }> = [
      { y: -0.75, h: 0.9, c: "#a87553" },
      { y: -2.2, h: 1.1, c: CARTOON_PALETTE.soilMid },
      { y: -3.6, h: 0.7, c: "#76523f" },
      { y: -4.6, h: 0.9, c: CARTOON_PALETTE.soilDeep },
    ];
    const list: InstanceItem[] = [];
    for (const b of bands) {
      // Front faces of the east lawn + west lawn
      list.push({ p: [sideTerrainCenterX, b.y, frontEdgeZ + 0.03], s: [sideTerrainW, b.h, 0.06], c: b.c });
      if (westLawnW > 0.1)
        list.push({ p: [-islandHalfW + westLawnW / 2, b.y, frontEdgeZ + 0.03], s: [westLawnW, b.h, 0.06], c: b.c });
      // Outer east & west flanks
      list.push({ p: [islandHalfW + 0.03, b.y, islandCZ], s: [0.06, b.h, islandDepth], c: b.c });
      list.push({ p: [-islandHalfW - 0.03, b.y, islandCZ], s: [0.06, b.h, islandDepth], c: b.c });
      // Back face
      list.push({ p: [0, b.y, backEdgeZ - 0.03], s: [islandHalfW * 2, b.h, 0.06], c: b.c });
    }
    return list;
  }, [sideTerrainCenterX, sideTerrainW, frontEdgeZ, westLawnW, islandCZ, islandDepth]);

  // Entry courtyard: planters, reflecting pools & seating flanking the South main entrance
  const poolOffset = TILE_SIZE + 2.05;
  const plazaZ = pitMaxZ + 1.1;

  return (
    <group name="environment-backdrop">
      {/* === 1. SCULPTED ARCHITECTURAL PLINTH ISLAND === */}
      {/* Back botanical lawn behind the tower */}
      <mesh position={[0, -0.15, backCenterZ]} receiveShadow geometry={getWorldBox(islandHalfW * 2, 0.3, backDepth)} material={mats.grassLight} />
      {/* West lawn strips (leave the ramp cut & basement gate open) */}
      {westTerrainRects.map((rect, i) => (
        <group key={`west-terrain-${i}`}>
          <mesh position={[rect.x, -0.15, rect.z]} receiveShadow geometry={getWorldBox(rect.w, 0.3, rect.d)} material={mats.grass} />
          <mesh position={[rect.x, -PIT_DEPTH / 2 - 0.15, rect.z]} material={mats.soilTop}>
            <boxGeometry args={[rect.w, PIT_DEPTH - 0.3, rect.d]} />
          </mesh>
        </group>
      ))}
      {/* East lawn beside the tower */}
      <mesh position={[sideTerrainCenterX, -0.15, sideCenterZ]} receiveShadow geometry={getWorldBox(sideTerrainW, 0.3, sideDepth)} material={mats.grass} />
      {/* Front verge south of the street */}
      <mesh position={[pitCX, -0.15, ROAD_Z + 4.9]} receiveShadow geometry={getWorldBox(pitW + 0.7, 0.3, 4.8)} material={mats.grassLight} />

      {/* Soil body beneath the lawns (basement pit stays cleanly carved) */}
      <mesh position={[0, -PIT_DEPTH / 2 - 0.15, backCenterZ]} material={mats.soilTop}>
        <boxGeometry args={[islandHalfW * 2, PIT_DEPTH - 0.3, backDepth]} />
      </mesh>
      <mesh position={[sideTerrainCenterX, -PIT_DEPTH / 2 - 0.15, sideCenterZ]} material={mats.soilTop}>
        <boxGeometry args={[sideTerrainW, PIT_DEPTH - 0.3, sideDepth]} />
      </mesh>
      <Instances geometry={UNIT_BOX} material={mats.white} items={strata} />

      {/* Basement pit concrete retaining walls (North, West, East) */}
      <mesh position={[pitCX, -PIT_DEPTH / 2, pitMinZ - 0.16]} receiveShadow geometry={getWorldBox(pitW + 0.7, PIT_DEPTH, 0.28, 3)} material={mats.concrete} />
      {westWallSegments.map((wall, i) => (
        <mesh
          key={`west-wall-${i}`}
          position={[pitMinX - 0.18, -PIT_DEPTH / 2, (wall.z0 + wall.z1) / 2]}
          receiveShadow
          geometry={getWorldBox(0.36, PIT_DEPTH, wall.z1 - wall.z0, 3)}
          material={mats.concreteDark}
        />
      ))}
      <mesh position={[pitMaxX + 0.18, -PIT_DEPTH / 2, pitCZ]} receiveShadow geometry={getWorldBox(0.36, PIT_DEPTH, pitD + 0.36, 3)} material={mats.concreteDark} />

      {/* Multi-layer beveled diorama base: slate bedrock → champagne reveal → travertine plinth → slate foot */}
      <mesh position={[0, -PIT_DEPTH - 0.55, islandCZ]} receiveShadow geometry={getWorldBox(islandHalfW * 2 + 0.6, 1.1, islandDepth + 0.4, 3)} material={mats.slate} />
      <mesh position={[0, -PIT_DEPTH - 1.13, islandCZ]} material={mats.champagne}>
        <boxGeometry args={[islandHalfW * 2 + 0.9, 0.06, islandDepth + 0.7]} />
      </mesh>
      <mesh position={[0, -PIT_DEPTH - 1.56, islandCZ]} geometry={getWorldBox(islandHalfW * 2 + 1.4, 0.8, islandDepth + 1.2, 3)} material={mats.travertine} />
      <mesh position={[0, -PIT_DEPTH - 2.06, islandCZ]} material={mats.champagne}>
        <boxGeometry args={[islandHalfW * 2 + 1.2, 0.06, islandDepth + 1.0]} />
      </mesh>
      <mesh position={[0, -PIT_DEPTH - 2.32, islandCZ]} geometry={getWorldBox(islandHalfW * 2 + 0.6, 0.46, islandDepth + 0.4, 3)} material={mats.slateDeep} />
      {/* Concrete basement pit floor slab at B2 bottom */}
      <mesh position={[pitCX, -PIT_DEPTH - 0.04, pitCZ + 0.2]} receiveShadow geometry={getWorldBox(pitW + 0.8, 0.12, pitD + 1.2, 3)} material={mats.concreteDark} />

      {/* === 2. LANDSCAPED SOUTH ENTRY COURTYARD === */}
      {/* Warm stone paver apron from the tower South edge to the street sidewalk */}
      <mesh position={[entranceX, -0.04, plazaZ]} receiveShadow geometry={getWorldBox(TILE_SIZE * 2 + 6.6, 0.14, 2.25, 2)} material={mats.plaza} />
      {/* Champagne welcome inlay leading straight into the main entrance */}
      <mesh position={[entranceX, 0.035, pitMaxZ + 0.95]} material={mats.champagne}>
        <boxGeometry args={[TILE_SIZE * 2 - 0.3, 0.02, 1.9]} />
      </mesh>
      <mesh position={[entranceX, 0.04, pitMaxZ + 0.95]} material={mats.travertine}>
        <boxGeometry args={[TILE_SIZE * 2 - 0.62, 0.02, 1.62]} />
      </mesh>
      <mesh position={[entranceX, 0.06, pitMaxZ + 0.96]} material={getToonMaterial("#007f88")} receiveShadow>
        <boxGeometry args={[TILE_SIZE * 0.8, 0.018, 1.65]} />
      </mesh>
      {/* Travertine planter beds flanking the doorway */}
      {[-(TILE_SIZE + 0.45), TILE_SIZE + 0.45].map((px) => (
        <group key={`planter-${px}`} position={[entranceX + px, 0.2, plazaZ]}>
          <mesh receiveShadow material={mats.travertineDeep}>
            <boxGeometry args={[0.72, 0.4, 1.7]} />
          </mesh>
          <mesh position={[0, 0.215, 0]} material={mats.champagne}>
            <boxGeometry args={[0.76, 0.03, 1.74]} />
          </mesh>
          <mesh position={[0, 0.3, 0]} material={mats.planterGreen}>
            <boxGeometry args={[0.54, 0.22, 1.5]} />
          </mesh>
          {[-0.45, 0, 0.45].map((oz) => (
            <mesh key={oz} position={[0, 0.48, oz]} scale={[0.26, 0.22, 0.26]} geometry={TREE_PUFF_GEOM} material={getToonMaterial(oz === 0 ? "#f6b8c8" : "#4ea864")} />
          ))}
        </group>
      ))}
      {/* Architectural reflecting pools */}
      {[-poolOffset, poolOffset].map((px) => (
        <group key={`pool-${px}`} position={[entranceX + px, 0.0, plazaZ]}>
          <mesh position={[0, 0.12, 0]} receiveShadow geometry={getWorldBox(2.5, 0.26, 1.6, 2)} material={mats.travertine} />
          <mesh position={[0, 0.255, 0]} material={mats.water}>
            <boxGeometry args={[2.22, 0.02, 1.32]} />
          </mesh>
          {/* Slim brass water spouts */}
          {[-0.7, 0, 0.7].map((sx) => (
            <mesh key={sx} position={[sx, 0.32, -0.62]} material={mats.champagne}>
              <boxGeometry args={[0.06, 0.1, 0.06]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Front verge courtyard: paver patch + round fountain aligned with the entrance */}
      <group position={[entranceX, 0, ROAD_Z + 4.6]}>
        <mesh position={[0, 0.02, 0]} receiveShadow geometry={getWorldBox(6.4, 0.06, 3.6, 2)} material={mats.paver} />
        <mesh position={[0, 0.16, 0]} geometry={UNIT_CYL} scale={[2.3, 0.26, 2.3]} material={mats.travertine} />
        <mesh position={[0, 0.3, 0]} geometry={UNIT_CYL} scale={[1.9, 0.02, 1.9]} material={mats.water} />
        <mesh position={[0, 0.5, 0]} geometry={UNIT_CYL} scale={[0.32, 0.4, 0.32]} material={mats.travertineDeep} />
        <mesh position={[0, 0.74, 0]} geometry={UNIT_CYL} scale={[0.7, 0.06, 0.7]} material={mats.champagne} />
      </group>

      {/* Curved pedestrian walkways looping through the side lawns */}
      {[pitMaxX + 9, RAMP_X - rampOuterW - 7.5].map((cx, i) => (
        <mesh key={`walk-${i}`} position={[cx, 0.012, ROAD_Z - 2.45]} rotation={[-Math.PI / 2, 0, 0]} material={mats.paver} receiveShadow>
          <ringGeometry args={[5.1, 5.85, 40, 1, 0, Math.PI]} />
        </mesh>
      ))}

      {/* === 3. SLEEK SOUTH AVENUE: textured asphalt, granite curbs, crisp markings, modern lamps === */}
      <group position={[0, 0, ROAD_Z]}>
        <mesh position={[0, -0.06, 0]} receiveShadow geometry={getWorldBox(islandHalfW * 2, 0.16, 3.4, 3)} material={mats.asphalt} />
        <mesh position={[0, -0.02, -2.05]} receiveShadow geometry={getWorldBox(islandHalfW * 2, 0.22, 0.78, 1.5)} material={mats.sidewalk} />
        <mesh position={[0, -0.02, 2.05]} receiveShadow geometry={getWorldBox(islandHalfW * 2, 0.22, 0.78, 1.5)} material={mats.sidewalk} />
        {/* Granite curbs */}
        {[-1.68, 1.68].map((cz) => (
          <mesh key={`curb-${cz}`} position={[0, 0.02, cz]} material={mats.concreteLight}>
            <boxGeometry args={[islandHalfW * 2, 0.1, 0.1]} />
          </mesh>
        ))}
        {/* Solid white edge lines */}
        {[-1.42, 1.42].map((ez) => (
          <mesh key={`edge-${ez}`} position={[0, 0.026, ez]} material={mats.laneWhite}>
            <boxGeometry args={[islandHalfW * 2, 0.02, 0.07]} />
          </mesh>
        ))}
        {/* Zebra crosswalk aligned with the lobby entrance */}
        {[-1.1, -0.55, 0, 0.55, 1.1].map((cz, idx) => (
          <mesh key={`cw-${idx}`} position={[entranceX, 0.032, cz]} material={mats.laneWhite}>
            <boxGeometry args={[3.8, 0.02, 0.3]} />
          </mesh>
        ))}
      </group>
      <Instances geometry={UNIT_BOX} material={mats.laneYellow} items={roadDashXs} />

      {/* Modern architectural streetlamps (instanced: 5 draw calls for every lamp) */}
      <Instances geometry={UNIT_CYL} material={mats.titanium} items={lampParts.poles} />
      <Instances geometry={UNIT_BOX} material={mats.titanium} items={lampParts.arms} />
      <Instances geometry={UNIT_BOX} material={mats.lampHead} items={lampParts.heads} />
      <Instances geometry={LAMP_CONE_GEOM} material={mats.lampCone} items={lampParts.cones} renderOrder={4} visibleRef={lampConeRef} />
      <Instances geometry={SHADOW_DISC_GEOM} material={mats.lampPool} items={lampParts.pools} renderOrder={3} visibleRef={lampPoolRef} />

      {/* === 4. WEST DUAL-LANE B1 CAR PARK: IN (east lane, descending) / OUT (west lane, ascending) === */}
      <group position={[RAMP_X, 0, 0]}>
        {/* Approach driveway connecting the South road to the ramp crest */}
        <mesh position={[0, -0.05, (ROAD_Z + rampCrestZ) / 2]} receiveShadow geometry={getWorldBox(RAMP_HALF * 2 + 0.2, 0.18, ROAD_Z - rampCrestZ + 0.2, 3)} material={mats.asphalt} />
        {/* Wide dual-lane sloped ramp descending into basement B1 */}
        <mesh
          position={[0, -FLOOR_HEIGHT / 2 - 0.05, rampMidZ]}
          rotation={[-rampAngle, 0, 0]}
          receiveShadow
          geometry={getWorldBox(RAMP_HALF * 2, 0.22, rampLength, 3)}
          material={mats.concrete}
        />
        {/* Painted surface details on the slope (local +Z = uphill toward the crest) */}
        <group position={[0, -FLOOR_HEIGHT / 2 - 0.05, rampMidZ]} rotation={[-rampAngle, 0, 0]}>
          {[-0.09, 0.09].map((dx) => (
            <mesh key={`div-${dx}`} position={[dx, 0.125, 0]} material={mats.laneYellow}>
              <boxGeometry args={[0.07, 0.03, rampLength - 0.5]} />
            </mesh>
          ))}
          {/* Lane chevrons: IN (east) points downhill, OUT (west) points uphill */}
          {[-0.28, 0.0, 0.28].map((t) =>
            ([
              { lx: RAMP_LANE_W / 2, dir: -1, c: "#4ade80" },
              { lx: -RAMP_LANE_W / 2, dir: 1, c: "#fb7185" },
            ] as const).map(({ lx, dir, c }) =>
              [-1, 1].map((sd) => (
                <mesh
                  key={`chev-${t}-${lx}-${sd}`}
                  position={[lx + sd * 0.2, 0.125, t * rampLength - dir * 0.2]}
                  rotation={[0, -dir * sd * (Math.PI / 4), 0]}
                  material={getToonMaterial(c)}
                >
                  <boxGeometry args={[0.09, 0.025, 0.6]} />
                </mesh>
              )),
            ),
          )}
        </group>
        {/* Concrete safety curbs with warm amber LED guide strips */}
        {[-RAMP_HALF, RAMP_HALF].map((cx) => (
          <group key={`rcurb-${cx}`} position={[cx, -FLOOR_HEIGHT / 2 + 0.12, rampMidZ]} rotation={[-rampAngle, 0, 0]}>
            <mesh geometry={getWorldBox(0.2, 0.36, rampLength, 2)} material={mats.concreteLight} />
            <mesh position={[0, 0.19, 0]} material={mats.amberLed}>
              <boxGeometry args={[0.06, 0.02, rampLength - 0.2]} />
            </mesh>
          </group>
        ))}

        {/* Sleek concrete-and-glass gateway with brushed-aluminium gantry at the ramp crest */}
        <group position={[0, 0, rampCrestZ]}>
          {/* Board-formed concrete pylons */}
          {[-(RAMP_HALF + 0.16), RAMP_HALF + 0.16].map((px) => (
            <mesh key={`gpost-${px}`} position={[px, 1.3, 0]} geometry={getWorldBox(0.36, 2.6, 0.5, 2)} material={mats.concreteLight} />
          ))}
          {/* Slim aluminium centre mullion between lanes */}
          <mesh position={[0, 1.3, 0]} material={mats.aluminum}>
            <boxGeometry args={[0.14, 2.6, 0.16]} />
          </mesh>
          {/* Brushed-aluminium gantry beam */}
          <mesh position={[0, 2.5, 0]} material={mats.aluminum}>
            <boxGeometry args={[RAMP_HALF * 2 + 0.72, 0.26, 0.42]} />
          </mesh>
          {/* Cantilevered glass canopy */}
          <mesh position={[0, 2.68, 0.25]} material={mats.glass}>
            <boxGeometry args={[RAMP_HALF * 2 + 1.0, 0.05, 1.5]} />
          </mesh>
          <mesh position={[0, 2.66, 1.0]} material={mats.aluminum}>
            <boxGeometry args={[RAMP_HALF * 2 + 1.0, 0.06, 0.05]} />
          </mesh>
          {/* Glowing LED lane headers: green IN / coral OUT */}
          <mesh position={[RAMP_LANE_W / 2, 2.5, 0.22]} material={mats.ledIn}>
            <boxGeometry args={[RAMP_LANE_W - 0.4, 0.05, 0.02]} />
          </mesh>
          <mesh position={[-RAMP_LANE_W / 2, 2.5, 0.22]} material={mats.ledOut}>
            <boxGeometry args={[RAMP_LANE_W - 0.4, 0.05, 0.02]} />
          </mesh>
          {inSignTex && (
            <mesh position={[RAMP_LANE_W / 2, 3.08, 0.05]}>
              <planeGeometry args={[1.1, 0.5]} />
              <meshBasicMaterial map={inSignTex} transparent toneMapped={false} />
            </mesh>
          )}
          {outSignTex && (
            <mesh position={[-RAMP_LANE_W / 2, 3.08, 0.05]}>
              <planeGeometry args={[1.2, 0.5]} />
              <meshBasicMaterial map={outSignTex} transparent toneMapped={false} />
            </mesh>
          )}
          {pSignTex && (
            <mesh position={[0, 3.12, 0.06]}>
              <planeGeometry args={[0.8, 0.5]} />
              <meshBasicMaterial map={pSignTex} transparent toneMapped={false} />
            </mesh>
          )}
          {/* Barrier cabinets + smooth white boom arms with red bands (half-raised) */}
          {([
            { side: 1, lx: RAMP_LANE_W / 2, z: 0.3, rot: -0.32 },
            { side: -1, lx: -RAMP_LANE_W / 2, z: -0.3, rot: 0.32 },
          ] as const).map(({ side, lx, z, rot }) => {
            const hingeX = lx + side * (RAMP_LANE_W / 2 - 0.2);
            const len = RAMP_LANE_W - 0.45;
            return (
              <group key={`boom-${side}`}>
                <mesh position={[hingeX, 0.5, z]} material={mats.aluminum}>
                  <boxGeometry args={[0.28, 1.0, 0.32]} />
                </mesh>
                <mesh position={[hingeX, 1.02, z]} material={side > 0 ? mats.ledIn : mats.ledOut}>
                  <boxGeometry args={[0.2, 0.05, 0.22]} />
                </mesh>
                <group position={[hingeX, 0.92, z]} rotation={[0, 0, side > 0 ? Math.PI + rot : rot]}>
                  <mesh position={[len / 2, 0, 0]} material={mats.white}>
                    <boxGeometry args={[len, 0.08, 0.07]} />
                  </mesh>
                  {[0.3, 0.62].map((f) => (
                    <mesh key={f} position={[len * f, 0, 0]} material={mats.boomRed}>
                      <boxGeometry args={[len * 0.12, 0.085, 0.075]} />
                    </mesh>
                  ))}
                </group>
              </group>
            );
          })}
        </group>

        {/* Basement B1 two-lane tunnel connector into the West IN (row 5) & OUT (row 6) portals */}
        <group position={[0, 0, gateOpenZ]}>
          <mesh
            position={[(pitMinX + 0.4 - RAMP_X - RAMP_HALF) / 2, -FLOOR_HEIGHT - 0.05, 0]}
            receiveShadow
            geometry={getWorldBox(pitMinX + 0.4 - RAMP_X + RAMP_HALF, 0.2, gateOpenHalf * 2, 3)}
            material={mats.concrete}
          />
          <mesh position={[(pitMinX - RAMP_X) / 2 + 0.2, -FLOOR_HEIGHT + 0.06, 0]} material={mats.laneYellow}>
            <boxGeometry args={[pitMinX - RAMP_X - 0.4, 0.03, 0.1]} />
          </mesh>
          {/* Lane arrows on the tunnel floor: IN heads east (+X), OUT heads west (-X) */}
          {([
            { lz: gateInZ - gateOpenZ, dir: 1, c: "#4ade80" },
            { lz: gateOutZ - gateOpenZ, dir: -1, c: "#fb7185" },
          ] as const).map(({ lz, dir, c }) =>
            [-1, 1].map((sd) => (
              <mesh
                key={`tarrow-${lz}-${sd}`}
                position={[pitMinX - RAMP_X - 1.0 - dir * 0.18, -FLOOR_HEIGHT + 0.06, lz + sd * 0.18]}
                rotation={[0, dir * sd * (Math.PI / 4), 0]}
                material={getToonMaterial(c)}
              >
                <boxGeometry args={[0.6, 0.03, 0.1]} />
              </mesh>
            )),
          )}
        </group>
        {/* Lower B2 connector apron */}
        <mesh position={[1.3, -FLOOR_HEIGHT * 2 - 0.05, gateOpenZ]} receiveShadow geometry={getWorldBox(4.8, 0.2, gateOpenHalf * 2, 3)} material={mats.concreteDark} />
      </group>

      {/* === 5. SCULPTED BOTANICAL TREES (instanced tiers + grounded shadow discs) === */}
      <Instances geometry={SHADOW_DISC_GEOM} material={mats.shadow} items={treeParts.shadows} renderOrder={1} />
      <Instances geometry={TREE_TRUNK_GEOM} material={mats.white} items={treeParts.trunks} castShadow />
      <Instances geometry={TREE_CONE_GEOM} material={mats.white} items={treeParts.cones} castShadow />
      <Instances geometry={TREE_PUFF_GEOM} material={mats.white} items={treeParts.puffs} castShadow />

      {/* === 6. MULTI-LAYERED CITY HORIZON SKYLINE (merged geometry: ~6 draw calls total) === */}
      {skyline.far.body && <mesh geometry={skyline.far.body} material={mats.cityFar} raycast={() => null} />}
      {skyline.far.windows && <mesh geometry={skyline.far.windows} material={mats.cityFarWindows} raycast={() => null} />}
      {skyline.near.body && <mesh geometry={skyline.near.body} material={mats.cityBody} receiveShadow raycast={() => null} />}
      {skyline.near.windows && <mesh geometry={skyline.near.windows} material={mats.cityWindows} raycast={() => null} />}
      {skyline.near.beacons && <mesh geometry={skyline.near.beacons} material={mats.beacon} raycast={() => null} />}
      {skyline.far.beacons && <mesh geometry={skyline.far.beacons} material={mats.beacon} raycast={() => null} />}

      {/* === 7. FLUFFY LAYERED SUNLIT CLOUDS (one instanced draw call) === */}
      <instancedMesh
        ref={cloudMeshRef}
        args={[CLOUD_PUFF_GEOM, mats.cloud, CLOUDS.length * CLOUD_PUFFS.length]}
        frustumCulled={false}
        raycast={() => null}
      />

      {/* === 8. SUN, MOON & STARFIELD === */}
      <group ref={sunGroupRef} position={[20, 38, -48]}>
        <mesh geometry={ORB_GEOM} material={mats.sunOrb} scale={3.2} />
        <mesh geometry={ORB_GEOM} material={mats.sunHalo} scale={5.6} />
        <mesh geometry={ORB_GEOM} material={mats.sunHalo} scale={9} />
      </group>
      <group ref={moonGroupRef} position={[-20, 36, -46]} visible={false}>
        <mesh geometry={ORB_GEOM} material={mats.moonOrb} scale={2.3} />
        <mesh geometry={ORB_GEOM} material={mats.moonHalo} scale={4.4} />
      </group>
      <points ref={starsRef} geometry={starGeom} material={mats.star} visible={false} frustumCulled={false} />

      {/* === 9. LIVING SIDEWALK PASSERSBY & PLAZA PIGEONS (4 instanced draw calls total) === */}
      <SidewalkAndPlazaLife3D entranceX={entranceX} frontZ={frame.maxZ} minX={frame.minX} maxX={frame.maxX} />
    </group>
  );
});

// ---------------------------------------------------------------------------
// Living Street: 36 Cosmetic Sidewalk Passersby (umbrellas in rain + lively-mall curiosity)
// + 32 Plaza Pigeons that peck & flutter upward when commuters pass nearby!
// ---------------------------------------------------------------------------
const SIDEWALK_COUNT = 36;
const PIGEON_COUNT = 32;
const SW_BODY_GEOM = new THREE.CapsuleGeometry(0.14, 0.34, 4, 8);
const SW_HEAD_GEOM = new THREE.SphereGeometry(0.13, 8, 6);
const SW_UMBRELLA_GEOM = new THREE.ConeGeometry(0.42, 0.16, 8);
const PIGEON_BODY_GEOM = new THREE.SphereGeometry(0.09, 6, 5);
const _swDummy = new THREE.Object3D();
const _swColor = new THREE.Color();

const SIDEWALK_SHIRTS = [
  "#38bdf8", "#f472b6", "#fb923c", "#a78bfa", "#34d399", "#fbbf24", "#f87171", "#60a5fa",
];
const SIDEWALK_UMBRELLAS = ["#ef4444", "#3b82f6", "#facc15", "#ec4899", "#14b8a6", "#f8fafc"];

const SidewalkAndPlazaLife3D = React.memo(function SidewalkAndPlazaLife3D({
  entranceX,
  frontZ,
  minX,
  maxX,
}: {
  entranceX: number;
  frontZ: number;
  minX: number;
  maxX: number;
}) {
  const bodyRef = useRef<THREE.InstancedMesh | null>(null);
  const headRef = useRef<THREE.InstancedMesh | null>(null);
  const umbrellaRef = useRef<THREE.InstancedMesh | null>(null);
  const pigeonRef = useRef<THREE.InstancedMesh | null>(null);

  const whiteMat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.05 }), []);
  const skinMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#fde2c4", roughness: 0.78 }), []);
  const pigeonMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#94a3b8", roughness: 0.8 }), []);

  // Deterministic initial sidewalk walker state
  const walkersRef = useRef(
    Array.from({ length: SIDEWALK_COUNT }, (_, i) => ({
      x: -36 + (i / SIDEWALK_COUNT) * 72,
      zOff: 1.58 + (i % 4) * 0.2,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 1.25 + ((i * 37) % 10) * 0.12,
      scale: i % 9 === 0 ? 0.76 : i % 7 === 0 ? 0.92 : 1.0,
      pauseTimer: 0,
      glanced: false,
      hasUmbrella: (i * 13) % 10 < 7,
      phase: i * 1.37,
    })),
  );

  // Deterministic plaza pigeon flock
  const pigeonsRef = useRef(
    Array.from({ length: PIGEON_COUNT }, (_, i) => ({
      x: -14 + ((i * 7.3) % 28),
      zOff: 0.55 + ((i * 1.9) % 2.15),
      y: 0.08,
      vy: 0,
      vx: 0,
      vz: 0,
      flying: false,
      homeX: -14 + ((i * 7.3) % 28),
      homeZOff: 0.55 + ((i * 1.9) % 2.15),
      phase: i * 0.91,
    })),
  );

  useLayoutEffect(() => {
    const bm = bodyRef.current;
    const um = umbrellaRef.current;
    if (bm) {
      for (let i = 0; i < SIDEWALK_COUNT; i++) {
        _swColor.set(SIDEWALK_SHIRTS[i % SIDEWALK_SHIRTS.length]);
        bm.setColorAt(i, _swColor);
      }
      if (bm.instanceColor) bm.instanceColor.needsUpdate = true;
    }
    if (um) {
      for (let i = 0; i < SIDEWALK_COUNT; i++) {
        _swColor.set(SIDEWALK_UMBRELLAS[i % SIDEWALK_UMBRELLAS.length]);
        um.setColorAt(i, _swColor);
      }
      if (um.instanceColor) um.instanceColor.needsUpdate = true;
    }
  }, []);

  useFrame(({ clock }, rawDelta) => {
    const state = useGameStore.getState();
    const dt = state.speed > 0 ? Math.min(rawDelta, 0.05) * Math.min(state.speed, 2.5) : 0;
    const t = clock.getElapsedTime();
    const hour = (state.timeMinutes % 1440) / 60;
    const isRain = state.metrics.weather === "rainy";
    const isNight = hour >= 23 || hour < 6;
    const groundFootfall = state.metrics.floorFootfall?.[0] ?? 36;
    const livelyMall = groundFootfall >= 46 && !isNight;
    const spanMin = Math.min(-34, minX - 18);
    const spanMax = Math.max(34, maxX + 18);

    // 1. Update 36 Sidewalk Passersby
    const bm = bodyRef.current;
    const hm = headRef.current;
    const um = umbrellaRef.current;
    if (bm && hm && um) {
      const walkers = walkersRef.current;
      const activeCount = isNight ? 10 : SIDEWALK_COUNT;
      for (let i = 0; i < SIDEWALK_COUNT; i++) {
        const w = walkers[i];
        if (i >= activeCount) {
          _swDummy.scale.set(0, 0, 0);
          _swDummy.updateMatrix();
          bm.setMatrixAt(i, _swDummy.matrix);
          hm.setMatrixAt(i, _swDummy.matrix);
          um.setMatrixAt(i, _swDummy.matrix);
          continue;
        }

        let facingYaw = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        if (w.pauseTimer > 0) {
          w.pauseTimer = Math.max(0, w.pauseTimer - dt);
          // Turn toward the glowing lobby entrance while deciding!
          facingYaw = Math.PI;
        } else if (dt > 0) {
          const rainBoost = isRain ? 1.18 : 1.0;
          w.x += w.dir * w.speed * rainBoost * dt;
          if (w.x > spanMax) {
            w.x = spanMin;
            w.glanced = false;
          } else if (w.x < spanMin) {
            w.x = spanMax;
            w.glanced = false;
          }
          // When passing the main entrance of a lively mall, ~35% pause & glance inside!
          if (!w.glanced && livelyMall && Math.abs(w.x - entranceX) < 2.0 && (i * 17) % 10 < 4) {
            w.glanced = true;
            w.pauseTimer = 1.4 + (i % 3) * 0.45;
          }
        }

        const wz = frontZ + w.zOff;
        const bob = w.pauseTimer > 0 ? 0 : Math.abs(Math.sin(t * 7.5 + w.phase)) * 0.05;
        const s = w.scale * 1.16;
        _swDummy.position.set(w.x, 0.38 * s + bob, wz);
        _swDummy.rotation.set(0, facingYaw, 0);
        _swDummy.scale.set(s, s, s);
        _swDummy.updateMatrix();
        bm.setMatrixAt(i, _swDummy.matrix);

        _swDummy.position.set(w.x, 0.78 * s + bob, wz);
        _swDummy.updateMatrix();
        hm.setMatrixAt(i, _swDummy.matrix);

        if (isRain && w.hasUmbrella) {
          _swDummy.position.set(w.x, 1.08 * s + bob, wz);
          _swDummy.rotation.set(0.08, facingYaw, 0);
          _swDummy.scale.set(s, s, s);
          _swDummy.updateMatrix();
          um.setMatrixAt(i, _swDummy.matrix);
        } else {
          _swDummy.scale.set(0, 0, 0);
          _swDummy.updateMatrix();
          um.setMatrixAt(i, _swDummy.matrix);
        }
      }
      bm.instanceMatrix.needsUpdate = true;
      hm.instanceMatrix.needsUpdate = true;
      um.instanceMatrix.needsUpdate = true;
    }

    // 2. Update 32 Plaza Pigeons (peck in daytime, scatter upward if a person walks near, roost at dusk!)
    const pm = pigeonRef.current;
    if (pm) {
      const pigeons = pigeonsRef.current;
      const roosting = hour < 6.5 || hour >= 19.5 || isRain;
      // Gather a few ground-floor near-plaza commuter positions for scatter triggers (O(small))
      const groundWalkers = state.people;
      for (let i = 0; i < PIGEON_COUNT; i++) {
        const p = pigeons[i];
        if (roosting) {
          _swDummy.scale.set(0, 0, 0);
          _swDummy.updateMatrix();
          pm.setMatrixAt(i, _swDummy.matrix);
          continue;
        }
        const pz = frontZ + p.zOff;
        if (!p.flying && dt > 0) {
          // Check sidewalk walkers & ground-floor commuters for startling proximity
          let startled = false;
          for (let j = 0; j < SIDEWALK_COUNT; j += 3) {
            const w = walkersRef.current[j];
            if (Math.hypot(w.x - p.x, frontZ + w.zOff - pz) < 1.3) {
              startled = true;
              break;
            }
          }
          if (!startled) {
            for (let j = 0; j < Math.min(groundWalkers.length, 40); j++) {
              const g = groundWalkers[j];
              if (Math.abs(g.floor) < 0.3 && Math.hypot(colToWorldX(g.col) - p.x, rowToWorldZ(g.row) - pz) < 1.6) {
                startled = true;
                break;
              }
            }
          }
          if (startled) {
            p.flying = true;
            p.vy = 2.6 + (i % 3) * 0.4;
            p.vx = (i % 2 === 0 ? 1 : -1) * (1.8 + (i % 4) * 0.35);
            p.vz = 0.6 + (i % 3) * 0.25;
          }
        }
        if (p.flying && dt > 0) {
          p.x += p.vx * dt;
          p.zOff += p.vz * dt;
          p.y += p.vy * dt;
          p.vy -= 2.4 * dt;
          if (p.y <= 0.08) {
            p.y = 0.08;
            p.flying = false;
            // Gently stay near plaza bounds
            if (Math.abs(p.x) > 18) p.x = p.homeX;
            if (p.zOff < 0.4 || p.zOff > 3.2) p.zOff = p.homeZOff;
          }
        }
        const peck = p.flying ? 0 : Math.max(0, Math.sin(t * 5.2 + p.phase)) * 0.45;
        const wingFlap = p.flying ? 1.35 + Math.sin(t * 28 + p.phase) * 0.45 : 1.0;
        _swDummy.position.set(p.x, p.y, frontZ + p.zOff);
        _swDummy.rotation.set(peck, p.phase + (p.flying ? t * 2 : 0), 0);
        _swDummy.scale.set(wingFlap, 0.85, 1.3);
        _swDummy.updateMatrix();
        pm.setMatrixAt(i, _swDummy.matrix);
      }
      pm.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh ref={bodyRef} args={[SW_BODY_GEOM, whiteMat, SIDEWALK_COUNT]} castShadow raycast={() => null} />
      <instancedMesh ref={headRef} args={[SW_HEAD_GEOM, skinMat, SIDEWALK_COUNT]} raycast={() => null} />
      <instancedMesh ref={umbrellaRef} args={[SW_UMBRELLA_GEOM, whiteMat, SIDEWALK_COUNT]} raycast={() => null} />
      <instancedMesh ref={pigeonRef} args={[PIGEON_BODY_GEOM, pigeonMat, PIGEON_COUNT]} raycast={() => null} />
    </group>
  );
});
