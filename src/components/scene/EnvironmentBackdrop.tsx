"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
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
  getToonGradientMap,
} from "./CartoonMaterials";

const PIT_DEPTH = Math.abs(MIN_FLOOR) * FLOOR_HEIGHT; // 5.2
// The street stays where the simulation drives cars & commuters (STREET_IN_Z)
const ROAD_Z = TOWER_DEPTH / 2 + 4.2;

interface TreeSpec {
  x: number;
  z: number;
  scale: number;
  color: string;
}

const TREES: TreeSpec[] = [
  { x: -21.5, z: -2.5, scale: 1.15, color: CARTOON_PALETTE.foliageA },
  { x: -25.0, z: 3.5, scale: 0.95, color: CARTOON_PALETTE.foliageB },
  { x: -20.0, z: -11.5, scale: 1.25, color: CARTOON_PALETTE.foliageC },
  { x: -27.5, z: -9.5, scale: 1.0, color: CARTOON_PALETTE.foliageA },
  { x: 16.5, z: 2.0, scale: 1.1, color: CARTOON_PALETTE.foliageB },
  { x: 20.5, z: -3.5, scale: 1.3, color: CARTOON_PALETTE.foliageA },
  { x: 24.5, z: 3.2, scale: 0.95, color: CARTOON_PALETTE.foliageC },
  { x: 18.5, z: -11.0, scale: 1.2, color: CARTOON_PALETTE.foliageB },
  { x: 26.5, z: -10.0, scale: 1.05, color: CARTOON_PALETTE.foliageA },
  { x: -9.5, z: -12.2, scale: 1.05, color: CARTOON_PALETTE.foliageC },
  { x: 4.5, z: -12.6, scale: 1.15, color: CARTOON_PALETTE.foliageA },
  { x: 12.5, z: -11.8, scale: 0.95, color: CARTOON_PALETTE.foliageB },
  { x: -22.5, z: 16.2, scale: 1.0, color: CARTOON_PALETTE.foliageA },
  { x: 19.5, z: 16.0, scale: 1.1, color: CARTOON_PALETTE.foliageC },
];

interface CityBuildingSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
}

const CITY_SILHOUETTES: CityBuildingSpec[] = [
  { x: -34, z: -22, w: 6.5, h: 15, d: 5.5, color: CARTOON_PALETTE.cityPastel[0] },
  { x: -26, z: -25, w: 7.2, h: 21, d: 6.0, color: CARTOON_PALETTE.cityPastel[1] },
  { x: -17, z: -27, w: 6.0, h: 17, d: 5.5, color: CARTOON_PALETTE.cityPastel[2] },
  { x: -9, z: -28, w: 7.5, h: 24, d: 6.5, color: CARTOON_PALETTE.cityPastel[5] },
  { x: 0, z: -29, w: 6.8, h: 19, d: 5.8, color: CARTOON_PALETTE.cityPastel[3] },
  { x: 9, z: -28, w: 7.0, h: 26, d: 6.2, color: CARTOON_PALETTE.cityPastel[1] },
  { x: 18, z: -26, w: 6.5, h: 18, d: 5.5, color: CARTOON_PALETTE.cityPastel[0] },
  { x: 27, z: -24, w: 7.8, h: 22, d: 6.2, color: CARTOON_PALETTE.cityPastel[4] },
  { x: 35, z: -21, w: 6.2, h: 14, d: 5.5, color: CARTOON_PALETTE.cityPastel[2] },
  { x: -37, z: -12, w: 5.5, h: 12, d: 6.0, color: CARTOON_PALETTE.cityPastel[5] },
  { x: 37, z: -11, w: 5.8, h: 13, d: 6.0, color: CARTOON_PALETTE.cityPastel[1] },
];

interface CloudSpec {
  x: number;
  y: number;
  z: number;
  scale: number;
  speed: number;
}

const CLOUDS: CloudSpec[] = [
  { x: -34, y: 34, z: -18, scale: 1.35, speed: 0.42 },
  { x: -12, y: 39, z: -22, scale: 1.6, speed: 0.34 },
  { x: 14, y: 36, z: -19, scale: 1.25, speed: 0.48 },
  { x: 34, y: 41, z: -24, scale: 1.5, speed: 0.31 },
  { x: -24, y: 30, z: 16, scale: 0.95, speed: 0.55 },
  { x: 24, y: 32, z: 14, scale: 1.05, speed: 0.46 },
];

const LAMP_X_POSITIONS = [-24, -10, -4.5, 4.5, 11, 22];

function CartoonTree({ spec, toonMap }: { spec: TreeSpec; toonMap: THREE.DataTexture }) {
  return (
    <group position={[spec.x, 0, spec.z]} scale={spec.scale}>
      <mesh position={[0, 0.75, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.2, 0.28, 1.5, 8]} />
        <meshToonMaterial color={CARTOON_PALETTE.treeTrunk} gradientMap={toonMap} />
      </mesh>
      <mesh position={[0, 1.85, 0]} castShadow receiveShadow>
        <icosahedronGeometry args={[1.05, 1]} />
        <meshToonMaterial color={spec.color} gradientMap={toonMap} />
      </mesh>
      <mesh position={[0.45, 2.35, 0.2]} castShadow>
        <icosahedronGeometry args={[0.7, 1]} />
        <meshToonMaterial color={CARTOON_PALETTE.foliageC} gradientMap={toonMap} />
      </mesh>
      <mesh position={[-0.4, 2.2, -0.25]} castShadow>
        <icosahedronGeometry args={[0.68, 1]} />
        <meshToonMaterial color={spec.color} gradientMap={toonMap} />
      </mesh>
    </group>
  );
}

export const EnvironmentBackdrop = React.memo(function EnvironmentBackdrop() {
  const toonMap = useMemo(() => getToonGradientMap(), []);
  const pSignTex = useMemo(() => getBadgeTexture("P", "#0284c7", "#ffffff", "#e0f2fe"), []);
  const inSignTex = useMemo(() => getBadgeTexture("IN", "#16a34a", "#ffffff", "#bbf7d0"), []);
  const outSignTex = useMemo(() => getBadgeTexture("OUT", "#dc2626", "#ffffff", "#fecaca"), []);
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
  const visibleTrees = useMemo(
    () =>
      TREES.filter(
        (t) =>
          !(
            t.x > RAMP_X - RAMP_HALF - 2.2 &&
            t.x < pitMaxX + 2.2 &&
            t.z > pitMinZ - 2.2 &&
            t.z < pitMaxZ + 2.2
          ),
      ),
    [pitMinX, pitMaxX, pitMinZ, pitMaxZ, RAMP_X, RAMP_HALF],
  );

  const cloudRefs = useRef<(THREE.Group | null)[]>([]);
  const sunOrbRef = useRef<THREE.Mesh | null>(null);
  const moonOrbRef = useRef<THREE.Mesh | null>(null);
  const lampBulbMatsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const cityWindowMatsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const starsGroupRef = useRef<THREE.Group | null>(null);
  const starMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#fef9c3",
        transparent: true,
        opacity: 0.9,
      }),
    [],
  );

  // Precompute deterministic starfield positions
  const stars = useMemo(() => {
    const pts: Array<[number, number, number, number]> = [];
    for (let i = 0; i < 64; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const r1 = seed / 233280;
      const seed2 = (seed * 9301 + 49297) % 233280;
      const r2 = seed2 / 233280;
      const seed3 = (seed2 * 9301 + 49297) % 233280;
      const r3 = seed3 / 233280;
      const x = (r1 - 0.5) * 150;
      const y = 34 + r2 * 38;
      const z = -46 - r3 * 36;
      const size = 0.14 + (i % 3) * 0.07;
      pts.push([x, y, z, size]);
    }
    return pts;
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const timeMinutes = useGameStore.getState().timeMinutes;
    const sky = getSkyPalette(timeMinutes);

    for (let i = 0; i < CLOUDS.length; i++) {
      const grp = cloudRefs.current[i];
      if (!grp) continue;
      grp.position.x += CLOUDS[i].speed * dt;
      if (grp.position.x > 52) grp.position.x = -52;
    }

    const m = ((timeMinutes % 1440) + 1440) % 1440;
    if (sunOrbRef.current) {
      const isDay = m >= 340 && m <= 1160;
      sunOrbRef.current.visible = isDay;
      if (isDay) {
        const p = (m - 340) / (1160 - 340);
        const angle = p * Math.PI;
        sunOrbRef.current.position.set(
          -Math.cos(angle) * 58,
          Math.sin(angle) * 44 + 8,
          -48,
        );
      }
    }
    if (moonOrbRef.current) {
      const isNightOrb = m < 380 || m > 1110;
      moonOrbRef.current.visible = isNightOrb;
      if (isNightOrb) {
        const nm = m > 1110 ? m - 1110 : m + 330;
        const p = nm / 710;
        const angle = p * Math.PI;
        moonOrbRef.current.position.set(
          -Math.cos(angle) * 52,
          Math.sin(angle) * 38 + 12,
          -46,
        );
      }
    }

    if (starsGroupRef.current) {
      starsGroupRef.current.visible = sky.starOpacity > 0.02;
      starMat.opacity = sky.starOpacity;
    }

    const lampIntensity = 0.15 + sky.nightGlow * 2.2;
    for (const mat of lampBulbMatsRef.current) {
      mat.emissiveIntensity = lampIntensity;
    }

    const winIntensity = 0.08 + sky.nightGlow * 1.35;
    for (const mat of cityWindowMatsRef.current) {
      mat.emissiveIntensity = winIntensity;
    }
  });

  lampBulbMatsRef.current = [];
  cityWindowMatsRef.current = [];

  const roadDashXs = useMemo(() => {
    const arr: number[] = [];
    for (let x = -34; x <= 34; x += 4.2) {
      if (Math.abs(x) < 3.4) continue;
      arr.push(x);
    }
    return arr;
  }, []);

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
  const frontEdgeZ = ROAD_Z + 7.2; // 18.6
  const backEdgeZ = -32.0;
  const backDepth = pitMinZ - 0.3 - backEdgeZ;
  const backCenterZ = (pitMinZ - 0.3 + backEdgeZ) / 2;
  const sideDepth = frontEdgeZ - (pitMinZ - 0.3);
  const sideCenterZ = (pitMinZ - 0.3 + frontEdgeZ) / 2;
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

  return (
    <group name="environment-backdrop">
      {/* === 1. DIORAMA ISLAND GROUND & GEOLOGICAL CUTAWAY PLINTH === */}
      {/* Back grass terrain behind 2D tower (Z: -32 to -7.5) */}
      <mesh position={[0, -0.15, backCenterZ]} receiveShadow>
        <boxGeometry args={[islandHalfW * 2, 0.3, backDepth]} />
        <meshToonMaterial color={CARTOON_PALETTE.grassLight} gradientMap={toonMap} />
      </mesh>
      {/* Left grass terrain beside tower */}
      {westTerrainRects.map((rect, i) => (
        <group key={`west-terrain-${i}`}>
          <mesh position={[rect.x, -0.15, rect.z]} receiveShadow>
            <boxGeometry args={[rect.w, 0.3, rect.d]} />
            <meshToonMaterial color={CARTOON_PALETTE.grassMid} gradientMap={toonMap} />
          </mesh>
          <mesh position={[rect.x, -PIT_DEPTH / 2 - 0.15, rect.z]} receiveShadow>
            <boxGeometry args={[rect.w, PIT_DEPTH - 0.3, rect.d]} />
            <meshToonMaterial color={CARTOON_PALETTE.soilTop} gradientMap={toonMap} />
          </mesh>
        </group>
      ))}
      {/* Right grass terrain beside tower */}
      <mesh position={[sideTerrainCenterX, -0.15, sideCenterZ]} receiveShadow>
        <boxGeometry args={[sideTerrainW, 0.3, sideDepth]} />
        <meshToonMaterial color={CARTOON_PALETTE.grassMid} gradientMap={toonMap} />
      </mesh>
      {/* Front grass verge south of the street */}
      <mesh position={[pitCX, -0.15, ROAD_Z + 4.9]} receiveShadow>
        <boxGeometry args={[pitW + 0.7, 0.3, 4.8]} />
        <meshToonMaterial color={CARTOON_PALETTE.grassLight} gradientMap={toonMap} />
      </mesh>

      {/* Geological soil cross-section beneath grass (leaves basement pit cleanly carved!) */}
      <mesh position={[0, -PIT_DEPTH / 2 - 0.15, backCenterZ]} receiveShadow>
        <boxGeometry args={[islandHalfW * 2, PIT_DEPTH - 0.3, backDepth]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilTop} gradientMap={toonMap} />
      </mesh>
      <mesh position={[sideTerrainCenterX, -PIT_DEPTH / 2 - 0.15, sideCenterZ]} receiveShadow>
        <boxGeometry args={[sideTerrainW, PIT_DEPTH - 0.3, sideDepth]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilTop} gradientMap={toonMap} />
      </mesh>

      {/* Stylized geological strata bands on front cutaway faces */}
      <mesh position={[-sideTerrainCenterX, -3.5, frontEdgeZ + 0.04]}>
        <boxGeometry args={[sideTerrainW, 1.8, 0.08]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilMid} gradientMap={toonMap} />
      </mesh>
      <mesh position={[sideTerrainCenterX, -3.5, frontEdgeZ + 0.04]}>
        <boxGeometry args={[sideTerrainW, 1.8, 0.08]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilMid} gradientMap={toonMap} />
      </mesh>

      {/* Basement pit retaining walls (North, West, East) */}
      <mesh position={[pitCX, -PIT_DEPTH / 2, pitMinZ - 0.16]} receiveShadow>
        <boxGeometry args={[pitW + 0.7, PIT_DEPTH, 0.28]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilMid} gradientMap={toonMap} />
      </mesh>
      {westWallSegments.map((wall, i) => (
        <mesh key={`west-wall-${i}`} position={[pitMinX - 0.18, -PIT_DEPTH / 2, (wall.z0 + wall.z1) / 2]} receiveShadow>
          <boxGeometry args={[0.36, PIT_DEPTH, wall.z1 - wall.z0]} />
          <meshToonMaterial color={CARTOON_PALETTE.soilDeep} gradientMap={toonMap} />
        </mesh>
      ))}
      <mesh position={[pitMaxX + 0.18, -PIT_DEPTH / 2, pitCZ]} receiveShadow>
        <boxGeometry args={[0.36, PIT_DEPTH, pitD + 0.36]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilDeep} gradientMap={toonMap} />
      </mesh>

      {/* Solid diorama bedrock plinth beneath entire island */}
      <mesh position={[0, -PIT_DEPTH - 0.55, (backEdgeZ + frontEdgeZ) / 2]} receiveShadow>
        <boxGeometry args={[islandHalfW * 2 + 0.6, 1.1, frontEdgeZ - backEdgeZ + 0.4]} />
        <meshToonMaterial color={CARTOON_PALETTE.bedrock} gradientMap={toonMap} />
      </mesh>
      {/* Concrete basement pit floor slab at B2 bottom */}
      <mesh position={[pitCX, -PIT_DEPTH - 0.04, pitCZ + 0.2]} receiveShadow>
        <boxGeometry args={[pitW + 0.8, 0.12, pitD + 1.2]} />
        <meshToonMaterial color="#64748b" gradientMap={toonMap} />
      </mesh>

      {/* === 2. SOUTH LOBBY ENTRANCE PLAZA (ALIGNED WITH COLS 4..5, ROW 5) === */}
      {/* Connecting sidewalk apron from tower South edge (Z=7.2) to street sidewalk (Z=9.4) */}
      <mesh position={[entranceX, -0.04, pitMaxZ + 1.1]} receiveShadow>
        <boxGeometry args={[TILE_SIZE * 2 + 1.2, 0.14, 2.25]} />
        <meshToonMaterial color={CARTOON_PALETTE.trimCream} gradientMap={toonMap} />
      </mesh>
      {/* Golden welcome strip leading directly into cols 4..5 */}
      <mesh position={[entranceX, 0.035, pitMaxZ + 0.95]} receiveShadow>
        <boxGeometry args={[TILE_SIZE * 2 - 0.3, 0.02, 1.9]} />
        <meshToonMaterial color="#fde68a" gradientMap={toonMap} />
      </mesh>
      {/* Cute planters flanking the South entrance */}
      {[-(TILE_SIZE + 0.45), TILE_SIZE + 0.45].map((px) => (
        <group key={`planter-${px}`} position={[entranceX + px, 0.2, pitMaxZ + 1.05]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.7, 0.4, 1.65]} />
            <meshToonMaterial color="#e2e8f0" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.35, 0]} castShadow>
            <boxGeometry args={[0.52, 0.36, 1.42]} />
            <meshToonMaterial color={CARTOON_PALETTE.foliageB} gradientMap={toonMap} />
          </mesh>
        </group>
      ))}

      {/* === 3. SOUTH ASPHALT STREET, CROSSWALK, SIDEWALK & STREET LAMPS === */}
      <group position={[0, 0, ROAD_Z]}>
        {/* Main asphalt carriageway */}
        <mesh position={[0, -0.06, 0]} receiveShadow>
          <boxGeometry args={[islandHalfW * 2, 0.16, 3.4]} />
          <meshToonMaterial color={CARTOON_PALETTE.asphalt} gradientMap={toonMap} />
        </mesh>
        {/* Tower-side sidewalk curb */}
        <mesh position={[0, -0.02, -2.05]} receiveShadow>
          <boxGeometry args={[islandHalfW * 2, 0.22, 0.78]} />
          <meshToonMaterial color={CARTOON_PALETTE.sidewalk} gradientMap={toonMap} />
        </mesh>
        {/* Far sidewalk curb */}
        <mesh position={[0, -0.02, 2.05]} receiveShadow>
          <boxGeometry args={[islandHalfW * 2, 0.22, 0.78]} />
          <meshToonMaterial color={CARTOON_PALETTE.sidewalk} gradientMap={toonMap} />
        </mesh>
        {/* Dashed yellow center lane markings */}
        {roadDashXs.map((dx) => (
          <mesh key={`dash-${dx}`} position={[dx, 0.03, 0]}>
            <boxGeometry args={[2.1, 0.02, 0.14]} />
            <meshToonMaterial color={CARTOON_PALETTE.roadStripe} gradientMap={toonMap} />
          </mesh>
        ))}
        {/* Cartoon Zebra Crosswalk directly aligned with cols 4..5 lobby entrance */}
        {[-1.1, -0.55, 0, 0.55, 1.1].map((cz, idx) => (
          <mesh key={`cw-${idx}`} position={[entranceX, 0.032, cz]}>
            <boxGeometry args={[3.8, 0.02, 0.32]} />
            <meshToonMaterial color={CARTOON_PALETTE.crosswalk} gradientMap={toonMap} />
          </mesh>
        ))}
      </group>

      {/* Street Lamps along the tower-side sidewalk */}
      {LAMP_X_POSITIONS.map((lx) => (
        <group key={`lamp-${lx}`} position={[lx, 0, ROAD_Z - 2.15]}>
          <mesh position={[0, 1.45, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.11, 2.9, 8]} />
            <meshToonMaterial color="#334155" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 2.85, 0.32]} castShadow>
            <boxGeometry args={[0.1, 0.1, 0.7]} />
            <meshToonMaterial color="#334155" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 2.75, 0.62]}>
            <sphereGeometry args={[0.2, 10, 10]} />
            <meshStandardMaterial
              ref={(m) => {
                if (m) lampBulbMatsRef.current.push(m);
              }}
              color="#fffbeb"
              emissive="#fde047"
              emissiveIntensity={0.4}
              roughness={0.2}
            />
          </mesh>
        </group>
      ))}

      {/* === 4. WEST-SIDE TWO-LANE CAR PARK RAMP: IN (east lane, descending) / OUT (west lane, ascending) === */}
      <group position={[RAMP_X, 0, 0]}>
        {/* Approach driveway connecting the South road to the ramp crest */}
        <mesh position={[0, -0.05, (ROAD_Z + rampCrestZ) / 2]} receiveShadow>
          <boxGeometry args={[RAMP_HALF * 2 + 0.2, 0.18, ROAD_Z - rampCrestZ + 0.2]} />
          <meshToonMaterial color="#64748b" gradientMap={toonMap} />
        </mesh>
        {/* Wide dual-lane sloped ramp descending into basement B1 */}
        <mesh
          position={[0, -FLOOR_HEIGHT / 2 - 0.05, rampMidZ]}
          rotation={[-rampAngle, 0, 0]}
          receiveShadow
          castShadow
        >
          <boxGeometry args={[RAMP_HALF * 2, 0.22, rampLength]} />
          <meshToonMaterial color="#64748b" gradientMap={toonMap} />
        </mesh>
        {/* Painted surface details on the slope (local +Z = uphill toward the crest) */}
        <group position={[0, -FLOOR_HEIGHT / 2 - 0.05, rampMidZ]} rotation={[-rampAngle, 0, 0]}>
          {/* Yellow double centre lane divider separating inbound & outbound traffic */}
          {[-0.09, 0.09].map((dx) => (
            <mesh key={`div-${dx}`} position={[dx, 0.125, 0]}>
              <boxGeometry args={[0.08, 0.03, rampLength - 0.5]} />
              <meshToonMaterial color="#facc15" gradientMap={toonMap} />
            </mesh>
          ))}
          {/* Lane chevrons: IN (east) points downhill, OUT (west) points uphill */}
          {[-0.28, 0.0, 0.28].map((t) =>
            ([
              { lx: RAMP_LANE_W / 2, dir: -1, c: "#4ade80" },
              { lx: -RAMP_LANE_W / 2, dir: 1, c: "#f87171" },
            ] as const).map(({ lx, dir, c }) =>
              [-1, 1].map((sd) => (
                <mesh
                  key={`chev-${t}-${lx}-${sd}`}
                  position={[lx + sd * 0.2, 0.125, t * rampLength - dir * 0.2]}
                  rotation={[0, -dir * sd * (Math.PI / 4), 0]}
                >
                  <boxGeometry args={[0.1, 0.025, 0.62]} />
                  <meshToonMaterial color={c} gradientMap={toonMap} />
                </mesh>
              )),
            ),
          )}
        </group>
        {/* Left & Right safety curbs along the ramp */}
        {[-RAMP_HALF, RAMP_HALF].map((cx) => (
          <mesh
            key={`rcurb-${cx}`}
            position={[cx, -FLOOR_HEIGHT / 2 + 0.12, rampMidZ]}
            rotation={[-rampAngle, 0, 0]}
            castShadow
          >
            <boxGeometry args={[0.2, 0.36, rampLength]} />
            <meshToonMaterial color="#f59e0b" gradientMap={toonMap} />
          </mesh>
        ))}

        {/* Dual entry/exit boom-barrier gantry at the ramp crest */}
        <group position={[0, 0, rampCrestZ]}>
          {[-(RAMP_HALF + 0.12), 0, RAMP_HALF + 0.12].map((px) => (
            <mesh key={`gpost-${px}`} position={[px, 1.15, 0]} castShadow>
              <boxGeometry args={[px === 0 ? 0.34 : 0.26, 2.3, 0.26]} />
              <meshToonMaterial color="#334155" gradientMap={toonMap} />
            </mesh>
          ))}
          {Array.from({ length: 8 }, (_, idx) => {
            const segW = (RAMP_HALF * 2 + 0.24) / 8;
            return (
              <mesh key={`haz-${idx}`} position={[-(RAMP_HALF + 0.12) + segW * (idx + 0.5), 2.15, 0]} castShadow>
                <boxGeometry args={[segW, 0.34, 0.32]} />
                <meshToonMaterial color={idx % 2 === 0 ? "#facc15" : "#1e293b"} gradientMap={toonMap} />
              </mesh>
            );
          })}
          {/* Ticket / ANPR booths beside each lane */}
          {[-1, 1].map((side) => (
            <mesh key={`booth-${side}`} position={[side * 0.42, 0.45, side * 0.35]} castShadow>
              <boxGeometry args={[0.36, 0.9, 0.36]} />
              <meshToonMaterial color={side > 0 ? "#16a34a" : "#dc2626"} gradientMap={toonMap} />
            </mesh>
          ))}
          {/* IN boom (east lane, entry side) & OUT boom (west lane, exit side), half-raised */}
          <mesh position={[RAMP_LANE_W / 2 + 0.1, 0.95, 0.22]} rotation={[0, 0, -0.28]} castShadow>
            <boxGeometry args={[RAMP_LANE_W - 0.3, 0.1, 0.08]} />
            <meshToonMaterial color="#22c55e" gradientMap={toonMap} />
          </mesh>
          <mesh position={[-RAMP_LANE_W / 2 - 0.1, 0.95, -0.22]} rotation={[0, 0, 0.28]} castShadow>
            <boxGeometry args={[RAMP_LANE_W - 0.3, 0.1, 0.08]} />
            <meshToonMaterial color="#ef4444" gradientMap={toonMap} />
          </mesh>
          {/* Overhead P + IN / OUT signage */}
          <mesh position={[0, 2.85, 0.04]} castShadow>
            <boxGeometry args={[1.0, 0.62, 0.14]} />
            <meshToonMaterial color="#0284c7" gradientMap={toonMap} />
          </mesh>
          {pSignTex && (
            <mesh position={[0, 2.85, 0.12]}>
              <planeGeometry args={[0.9, 0.54]} />
              <meshBasicMaterial map={pSignTex} transparent />
            </mesh>
          )}
          {inSignTex && (
            <mesh position={[RAMP_LANE_W / 2, 2.65, 0.18]}>
              <planeGeometry args={[1.1, 0.48]} />
              <meshBasicMaterial map={inSignTex} transparent />
            </mesh>
          )}
          {outSignTex && (
            <mesh position={[-RAMP_LANE_W / 2, 2.65, 0.18]}>
              <planeGeometry args={[1.2, 0.48]} />
              <meshBasicMaterial map={outSignTex} transparent />
            </mesh>
          )}
        </group>

        {/* Basement B1 two-lane tunnel connector into the West IN (row 5) & OUT (row 6) portals */}
        <group position={[0, 0, gateOpenZ]}>
          <mesh position={[(pitMinX + 0.4 - RAMP_X - RAMP_HALF) / 2, -FLOOR_HEIGHT - 0.05, 0]} receiveShadow>
            <boxGeometry args={[pitMinX + 0.4 - RAMP_X + RAMP_HALF, 0.2, gateOpenHalf * 2]} />
            <meshToonMaterial color="#64748b" gradientMap={toonMap} />
          </mesh>
          {/* Yellow lane divider between IN (north) and OUT (south) tunnel lanes */}
          <mesh position={[(pitMinX - RAMP_X) / 2 + 0.2, -FLOOR_HEIGHT + 0.06, 0]}>
            <boxGeometry args={[pitMinX - RAMP_X - 0.4, 0.03, 0.12]} />
            <meshToonMaterial color="#facc15" gradientMap={toonMap} />
          </mesh>
          {/* Lane arrows on the tunnel floor: IN heads east (+X), OUT heads west (-X) */}
          {([
            { lz: gateInZ - gateOpenZ, dir: 1, c: "#4ade80" },
            { lz: gateOutZ - gateOpenZ, dir: -1, c: "#f87171" },
          ] as const).map(({ lz, dir, c }) =>
            [-1, 1].map((sd) => (
              <mesh
                key={`tarrow-${lz}-${sd}`}
                position={[pitMinX - RAMP_X - 1.0 - dir * 0.18, -FLOOR_HEIGHT + 0.06, lz + sd * 0.18]}
                rotation={[0, dir * sd * (Math.PI / 4), 0]}
              >
                <boxGeometry args={[0.6, 0.03, 0.1]} />
                <meshToonMaterial color={c} gradientMap={toonMap} />
              </mesh>
            )),
          )}
        </group>
        {/* Lower B2 connector apron */}
        <mesh position={[1.3, -FLOOR_HEIGHT * 2 - 0.05, gateOpenZ]} receiveShadow>
          <boxGeometry args={[4.8, 0.2, gateOpenHalf * 2]} />
          <meshToonMaterial color="#475569" gradientMap={toonMap} />
        </mesh>
      </group>

      {/* === 5. CUTE LOW-POLY CARTOON TREES === */}
      {visibleTrees.map((spec, idx) => (
        <CartoonTree key={`tree-${idx}`} spec={spec} toonMap={toonMap} />
      ))}

      {/* === 6. SOFT PASTEL CITY HORIZON SILHOUETTES === */}
      {CITY_SILHOUETTES.map((b, idx) => (
        <group key={`city-${idx}`} position={[b.x, b.h / 2 - 0.1, b.z]}>
          <mesh receiveShadow>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshToonMaterial color={b.color} gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, b.h / 2 + 0.18, 0]}>
            <boxGeometry args={[b.w * 0.72, 0.36, b.d * 0.72]} />
            <meshToonMaterial color="#e2e8f0" gradientMap={toonMap} />
          </mesh>
          {Array.from({ length: Math.min(4, Math.floor(b.h / 4.5)) }).map((_, rowIdx) => (
            <mesh
              key={`cwin-${rowIdx}`}
              position={[0, b.h / 2 - 2.4 - rowIdx * 3.4, b.d / 2 + 0.04]}
            >
              <planeGeometry args={[b.w * 0.66, 0.72]} />
              <meshStandardMaterial
                ref={(m) => {
                  if (m) cityWindowMatsRef.current.push(m);
                }}
                color="#fef9c3"
                emissive="#fde047"
                emissiveIntensity={0.2}
                roughness={0.4}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* === 7. DRIFTING FLUFFY CARTOON CLOUDS === */}
      {CLOUDS.map((c, idx) => (
        <group
          key={`cloud-${idx}`}
          ref={(el) => {
            cloudRefs.current[idx] = el;
          }}
          position={[c.x, c.y, c.z]}
          scale={c.scale}
        >
          <mesh>
            <sphereGeometry args={[1.4, 10, 10]} />
            <meshToonMaterial color="#ffffff" gradientMap={toonMap} />
          </mesh>
          <mesh position={[-1.2, -0.25, 0.1]}>
            <sphereGeometry args={[1.0, 10, 10]} />
            <meshToonMaterial color="#f8fafc" gradientMap={toonMap} />
          </mesh>
          <mesh position={[1.25, -0.2, -0.1]}>
            <sphereGeometry args={[1.05, 10, 10]} />
            <meshToonMaterial color="#f8fafc" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0.3, 0.55, 0.25]}>
            <sphereGeometry args={[0.95, 10, 10]} />
            <meshToonMaterial color="#ffffff" gradientMap={toonMap} />
          </mesh>
        </group>
      ))}

      {/* === 8. SUN, MOON & TWINKLING NIGHT STARS === */}
      <mesh ref={sunOrbRef} position={[20, 38, -48]}>
        <sphereGeometry args={[3.4, 18, 18]} />
        <meshBasicMaterial color="#fef08a" />
      </mesh>

      <mesh ref={moonOrbRef} position={[-20, 36, -46]} visible={false}>
        <sphereGeometry args={[2.4, 18, 18]} />
        <meshBasicMaterial color="#e0f2fe" />
      </mesh>

      <group ref={starsGroupRef} visible={false}>
        {stars.map(([x, y, z, size], idx) => (
          <mesh key={`star-${idx}`} position={[x, y, z]} material={starMat}>
            <octahedronGeometry args={[size, 0]} />
          </mesh>
        ))}
      </group>
    </group>
  );
});
