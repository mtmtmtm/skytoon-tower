"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  FLOOR_HEIGHT,
  GRID_COLS,
  MIN_FLOOR,
  TILE_WIDTH,
  TOWER_DEPTH,
} from "@/game/constants";
import { useGameStore } from "@/store/useGameStore";
import {
  CARTOON_PALETTE,
  getBadgeTexture,
  getSkyPalette,
  getToonGradientMap,
} from "./CartoonMaterials";

const TOWER_HALF_W = (GRID_COLS * TILE_WIDTH) / 2; // 16.0
const PIT_DEPTH = Math.abs(MIN_FLOOR) * FLOOR_HEIGHT; // 7.2
const ROAD_Z = TOWER_DEPTH / 2 + 4.2; // 6.5
const RAMP_X = -TOWER_HALF_W - 2.5; // -18.5

interface TreeSpec {
  x: number;
  z: number;
  scale: number;
  color: string;
}

const TREES: TreeSpec[] = [
  { x: -24.5, z: -2.0, scale: 1.15, color: CARTOON_PALETTE.foliageA },
  { x: -27.5, z: 1.5, scale: 0.9, color: CARTOON_PALETTE.foliageB },
  { x: -22.8, z: -8.5, scale: 1.25, color: CARTOON_PALETTE.foliageC },
  { x: -29.0, z: -6.5, scale: 1.0, color: CARTOON_PALETTE.foliageA },
  { x: 20.0, z: 0.8, scale: 1.1, color: CARTOON_PALETTE.foliageB },
  { x: 23.2, z: -2.2, scale: 1.3, color: CARTOON_PALETTE.foliageA },
  { x: 26.8, z: 1.2, scale: 0.95, color: CARTOON_PALETTE.foliageC },
  { x: 21.5, z: -8.0, scale: 1.2, color: CARTOON_PALETTE.foliageB },
  { x: 28.5, z: -7.0, scale: 1.05, color: CARTOON_PALETTE.foliageA },
  { x: -11.0, z: -8.5, scale: 1.05, color: CARTOON_PALETTE.foliageC },
  { x: 4.5, z: -9.0, scale: 1.15, color: CARTOON_PALETTE.foliageA },
  { x: 13.5, z: -8.2, scale: 0.95, color: CARTOON_PALETTE.foliageB },
  { x: -25.0, z: 11.2, scale: 1.0, color: CARTOON_PALETTE.foliageA },
  { x: 22.5, z: 11.0, scale: 1.1, color: CARTOON_PALETTE.foliageC },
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
  { x: -34, z: -18, w: 6.5, h: 15, d: 5.5, color: CARTOON_PALETTE.cityPastel[0] },
  { x: -26, z: -21, w: 7.2, h: 21, d: 6.0, color: CARTOON_PALETTE.cityPastel[1] },
  { x: -17, z: -23, w: 6.0, h: 17, d: 5.5, color: CARTOON_PALETTE.cityPastel[2] },
  { x: -9, z: -24, w: 7.5, h: 24, d: 6.5, color: CARTOON_PALETTE.cityPastel[5] },
  { x: 0, z: -25, w: 6.8, h: 19, d: 5.8, color: CARTOON_PALETTE.cityPastel[3] },
  { x: 9, z: -24, w: 7.0, h: 26, d: 6.2, color: CARTOON_PALETTE.cityPastel[1] },
  { x: 18, z: -22, w: 6.5, h: 18, d: 5.5, color: CARTOON_PALETTE.cityPastel[0] },
  { x: 27, z: -20, w: 7.8, h: 22, d: 6.2, color: CARTOON_PALETTE.cityPastel[4] },
  { x: 35, z: -17, w: 6.2, h: 14, d: 5.5, color: CARTOON_PALETTE.cityPastel[2] },
  { x: -37, z: -9, w: 5.5, h: 12, d: 6.0, color: CARTOON_PALETTE.cityPastel[5] },
  { x: 37, z: -8, w: 5.8, h: 13, d: 6.0, color: CARTOON_PALETTE.cityPastel[1] },
];

interface CloudSpec {
  x: number;
  y: number;
  z: number;
  scale: number;
  speed: number;
}

const CLOUDS: CloudSpec[] = [
  { x: -34, y: 31, z: -14, scale: 1.35, speed: 0.42 },
  { x: -12, y: 36, z: -18, scale: 1.6, speed: 0.34 },
  { x: 14, y: 33, z: -15, scale: 1.25, speed: 0.48 },
  { x: 34, y: 38, z: -20, scale: 1.5, speed: 0.31 },
  { x: -24, y: 27, z: 12, scale: 0.95, speed: 0.55 },
  { x: 24, y: 29, z: 10, scale: 1.05, speed: 0.46 },
];

const LAMP_X_POSITIONS = [-24, -14, -6, 6, 14, 24];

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
      const z = -42 - r3 * 36;
      const size = 0.14 + (i % 3) * 0.07;
      pts.push([x, y, z, size]);
    }
    return pts;
  }, []);

  // Animate clouds, sun/moon orb, night stars, and warm lamp/city glows in a single useFrame
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const timeMinutes = useGameStore.getState().timeMinutes;
    const sky = getSkyPalette(timeMinutes);

    // Drift clouds gently
    for (let i = 0; i < CLOUDS.length; i++) {
      const grp = cloudRefs.current[i];
      if (!grp) continue;
      grp.position.x += CLOUDS[i].speed * dt;
      if (grp.position.x > 52) grp.position.x = -52;
    }

    // Position Sun / Moon visual orbs in the sky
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
          -44,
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
          -42,
        );
      }
    }

    // Update stars opacity
    if (starsGroupRef.current) {
      starsGroupRef.current.visible = sky.starOpacity > 0.02;
      starMat.opacity = sky.starOpacity;
    }

    // Update street lamp emissive glow
    const lampIntensity = 0.15 + sky.nightGlow * 2.2;
    for (const mat of lampBulbMatsRef.current) {
      mat.emissiveIntensity = lampIntensity;
    }

    // Update distant city window glow
    const winIntensity = 0.08 + sky.nightGlow * 1.35;
    for (const mat of cityWindowMatsRef.current) {
      mat.emissiveIntensity = winIntensity;
    }
  });

  // Reset ref arrays before render populate
  lampBulbMatsRef.current = [];
  cityWindowMatsRef.current = [];

  // Road dashed stripe X positions
  const roadDashXs = useMemo(() => {
    const arr: number[] = [];
    for (let x = -34; x <= 34; x += 4.2) {
      if (Math.abs(x) < 3.6) continue; // leave space for zebra crosswalk
      arr.push(x);
    }
    return arr;
  }, []);

  // Ramp geometry metrics: from road side (Z = 4.9, Y = 0) down to B1 level (Z = -0.3, Y = -FLOOR_HEIGHT)
  const rampLength = 5.9;
  const rampAngle = Math.atan2(FLOOR_HEIGHT, 5.2);

  return (
    <group name="environment-backdrop">
      {/* === 1. DIORAMA ISLAND GROUND & GEOLOGICAL CUTAWAY PLINTH === */}
      {/* Back grass terrain behind tower (Z: -28 to -2.45) */}
      <mesh position={[0, -0.15, -15.22]} receiveShadow>
        <boxGeometry args={[80, 0.3, 25.55]} />
        <meshToonMaterial color={CARTOON_PALETTE.grassLight} gradientMap={toonMap} />
      </mesh>
      {/* Left grass terrain beside tower (X: -40 to -16.4, Z: -2.45 to +13.5) */}
      <mesh position={[-28.2, -0.15, 5.52]} receiveShadow>
        <boxGeometry args={[23.6, 0.3, 15.95]} />
        <meshToonMaterial color={CARTOON_PALETTE.grassMid} gradientMap={toonMap} />
      </mesh>
      {/* Right grass terrain beside tower (X: +16.4 to +40, Z: -2.45 to +13.5) */}
      <mesh position={[28.2, -0.15, 5.52]} receiveShadow>
        <boxGeometry args={[23.6, 0.3, 15.95]} />
        <meshToonMaterial color={CARTOON_PALETTE.grassMid} gradientMap={toonMap} />
      </mesh>

      {/* Geological soil cross-section under left, right, and back terrain (leaves front basement pit OPEN!) */}
      {/* Back earth mass */}
      <mesh position={[0, -PIT_DEPTH / 2 - 0.15, -15.22]} receiveShadow>
        <boxGeometry args={[80, PIT_DEPTH - 0.3, 25.55]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilTop} gradientMap={toonMap} />
      </mesh>
      {/* Left earth cutaway mass */}
      <mesh position={[-28.2, -PIT_DEPTH / 2 - 0.15, 5.52]} receiveShadow>
        <boxGeometry args={[23.6, PIT_DEPTH - 0.3, 15.95]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilTop} gradientMap={toonMap} />
      </mesh>
      {/* Right earth cutaway mass */}
      <mesh position={[28.2, -PIT_DEPTH / 2 - 0.15, 5.52]} receiveShadow>
        <boxGeometry args={[23.6, PIT_DEPTH - 0.3, 15.95]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilTop} gradientMap={toonMap} />
      </mesh>

      {/* Stylized earth geological strata accent bands on left/right front cutaway faces */}
      <mesh position={[-28.2, -4.6, 13.52]}>
        <boxGeometry args={[23.6, 2.2, 0.08]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilMid} gradientMap={toonMap} />
      </mesh>
      <mesh position={[28.2, -4.6, 13.52]}>
        <boxGeometry args={[23.6, 2.2, 0.08]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilMid} gradientMap={toonMap} />
      </mesh>

      {/* Basement pit back retaining wall & left/right concrete pit walls */}
      <mesh position={[0, -PIT_DEPTH / 2, -TOWER_DEPTH / 2 - 0.12]} receiveShadow>
        <boxGeometry args={[TOWER_HALF_W * 2 + 0.8, PIT_DEPTH, 0.24]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilMid} gradientMap={toonMap} />
      </mesh>
      {/* Left pit retaining wall */}
      <mesh position={[-TOWER_HALF_W - 0.22, -PIT_DEPTH / 2, 0]} receiveShadow>
        <boxGeometry args={[0.44, PIT_DEPTH, TOWER_DEPTH + 0.4]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilDeep} gradientMap={toonMap} />
      </mesh>
      {/* Right pit retaining wall */}
      <mesh position={[TOWER_HALF_W + 0.22, -PIT_DEPTH / 2, 0]} receiveShadow>
        <boxGeometry args={[0.44, PIT_DEPTH, TOWER_DEPTH + 0.4]} />
        <meshToonMaterial color={CARTOON_PALETTE.soilDeep} gradientMap={toonMap} />
      </mesh>

      {/* Solid diorama bedrock slab beneath the entire basement & island (Y = -7.6) */}
      <mesh position={[0, -PIT_DEPTH - 0.55, -7.25]} receiveShadow>
        <boxGeometry args={[80.6, 1.1, 41.5]} />
        <meshToonMaterial color={CARTOON_PALETTE.bedrock} gradientMap={toonMap} />
      </mesh>
      {/* Clean concrete basement pit floor pad at Y = -7.2 */}
      <mesh position={[0, -PIT_DEPTH - 0.04, 0.5]} receiveShadow>
        <boxGeometry args={[TOWER_HALF_W * 2 + 0.8, 0.12, TOWER_DEPTH + 2.2]} />
        <meshToonMaterial color="#64748b" gradientMap={toonMap} />
      </mesh>

      {/* Ground level decorative stone plaza strip flanking the front tower entrance */}
      <mesh position={[0, -0.04, TOWER_DEPTH / 2 + 1.25]} receiveShadow>
        <boxGeometry args={[7.4, 0.14, 2.5]} />
        <meshToonMaterial color={CARTOON_PALETTE.trimCream} gradientMap={toonMap} />
      </mesh>
      {/* Cute planters flanking the lobby entrance bridge */}
      {[-3.4, 3.4].map((px) => (
        <group key={`planter-${px}`} position={[px, 0.2, TOWER_DEPTH / 2 + 1.1]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.7, 0.4, 1.5]} />
            <meshToonMaterial color="#e2e8f0" gradientMap={toonMap} />
          </mesh>
          <mesh position={[0, 0.35, 0]} castShadow>
            <boxGeometry args={[0.52, 0.35, 1.3]} />
            <meshToonMaterial color={CARTOON_PALETTE.foliageB} gradientMap={toonMap} />
          </mesh>
        </group>
      ))}

      {/* === 2. ASPHALT STREET, CROSSWALK, SIDEWALK & STREET LAMPS === */}
      {/* Slim floating-cutaway street deck at Z = ROAD_Z (6.5) so B1-B3 remain unobstructed underneath */}
      <group position={[0, 0, ROAD_Z]}>
        {/* Main asphalt carriageway */}
        <mesh position={[0, -0.06, 0]} receiveShadow>
          <boxGeometry args={[80, 0.16, 3.4]} />
          <meshToonMaterial color={CARTOON_PALETTE.asphalt} gradientMap={toonMap} />
        </mesh>
        {/* Back sidewalk curb (tower side) */}
        <mesh position={[0, -0.02, -2.05]} receiveShadow>
          <boxGeometry args={[80, 0.22, 0.75]} />
          <meshToonMaterial color={CARTOON_PALETTE.sidewalk} gradientMap={toonMap} />
        </mesh>
        {/* Front sidewalk curb */}
        <mesh position={[0, -0.02, 2.05]} receiveShadow>
          <boxGeometry args={[80, 0.22, 0.75]} />
          <meshToonMaterial color={CARTOON_PALETTE.sidewalk} gradientMap={toonMap} />
        </mesh>
        {/* Dashed yellow center lane markings */}
        {roadDashXs.map((dx) => (
          <mesh key={`dash-${dx}`} position={[dx, 0.03, 0]}>
            <boxGeometry args={[2.1, 0.02, 0.14]} />
            <meshToonMaterial color={CARTOON_PALETTE.roadStripe} gradientMap={toonMap} />
          </mesh>
        ))}
        {/* Cartoon Zebra Crosswalk directly in front of tower lobby */}
        {[-1.1, -0.55, 0, 0.55, 1.1].map((cz, idx) => (
          <mesh key={`cw-${idx}`} position={[0, 0.032, cz]}>
            <boxGeometry args={[3.4, 0.02, 0.32]} />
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

      {/* === 3. LEFT-SIDE CAR PARK RAMP & ENTRANCE GATE === */}
      <group position={[RAMP_X, 0, 0]}>
        {/* Approach driveway connecting road (Z=6.5) to ramp top (Z=4.4) */}
        <mesh position={[0, -0.05, 4.9]} receiveShadow>
          <boxGeometry args={[2.9, 0.18, 2.2]} />
          <meshToonMaterial color="#64748b" gradientMap={toonMap} />
        </mesh>
        {/* Sloped ramp descending into basement B1 */}
        <mesh
          position={[0, -FLOOR_HEIGHT / 2 - 0.05, 1.8]}
          rotation={[rampAngle, 0, 0]}
          receiveShadow
          castShadow
        >
          <boxGeometry args={[2.7, 0.22, rampLength]} />
          <meshToonMaterial color="#64748b" gradientMap={toonMap} />
        </mesh>
        {/* Yellow painted center chevron line on ramp */}
        <mesh position={[0, -FLOOR_HEIGHT / 2 + 0.07, 1.8]} rotation={[rampAngle, 0, 0]}>
          <boxGeometry args={[0.16, 0.03, rampLength - 0.8]} />
          <meshToonMaterial color="#facc15" gradientMap={toonMap} />
        </mesh>
        {/* Left & Right safety curbs along ramp */}
        {[-1.35, 1.35].map((cx) => (
          <mesh
            key={`rcurb-${cx}`}
            position={[cx, -FLOOR_HEIGHT / 2 + 0.12, 1.8]}
            rotation={[rampAngle, 0, 0]}
            castShadow
          >
            <boxGeometry args={[0.2, 0.36, rampLength]} />
            <meshToonMaterial color="#f59e0b" gradientMap={toonMap} />
          </mesh>
        ))}

        {/* Striped Yellow/Black Entrance Archway at top of ramp */}
        <group position={[0, 0, 4.2]}>
          <mesh position={[-1.5, 1.15, 0]} castShadow>
            <boxGeometry args={[0.26, 2.3, 0.26]} />
            <meshToonMaterial color="#334155" gradientMap={toonMap} />
          </mesh>
          <mesh position={[1.5, 1.15, 0]} castShadow>
            <boxGeometry args={[0.26, 2.3, 0.26]} />
            <meshToonMaterial color="#334155" gradientMap={toonMap} />
          </mesh>
          {/* Hazard striped overhead clearance bar */}
          {[-1.2, -0.6, 0, 0.6, 1.2].map((sx, idx) => (
            <mesh key={`haz-${idx}`} position={[sx, 2.15, 0]} castShadow>
              <boxGeometry args={[0.58, 0.34, 0.32]} />
              <meshToonMaterial
                color={idx % 2 === 0 ? "#facc15" : "#1e293b"}
                gradientMap={toonMap}
              />
            </mesh>
          ))}
          {/* Boom barrier arm (slightly raised to welcome cars) */}
          <mesh position={[-0.35, 0.95, 0.22]} rotation={[0, 0, 0.28]} castShadow>
            <boxGeometry args={[2.1, 0.1, 0.08]} />
            <meshToonMaterial color="#ef4444" gradientMap={toonMap} />
          </mesh>
          {/* Crisp Blue "P" Parking Signboard */}
          <mesh position={[0, 2.85, 0.04]} castShadow>
            <boxGeometry args={[1.35, 0.72, 0.14]} />
            <meshToonMaterial color="#0284c7" gradientMap={toonMap} />
          </mesh>
          {pSignTex && (
            <mesh position={[0, 2.85, 0.12]}>
              <planeGeometry args={[1.25, 0.64]} />
              <meshBasicMaterial map={pSignTex} transparent />
            </mesh>
          )}
        </group>

        {/* Basement horizontal connector tunnel deck at B1 leading into tower col 0 */}
        <mesh position={[1.1, -FLOOR_HEIGHT - 0.05, -0.6]} receiveShadow>
          <boxGeometry args={[4.4, 0.2, 2.8]} />
          <meshToonMaterial color="#64748b" gradientMap={toonMap} />
        </mesh>
      </group>

      {/* === 4. CUTE LOW-POLY CARTOON TREES === */}
      {TREES.map((spec, idx) => (
        <CartoonTree key={`tree-${idx}`} spec={spec} toonMap={toonMap} />
      ))}

      {/* === 5. SOFT PASTEL CITY HORIZON SILHOUETTES === */}
      {CITY_SILHOUETTES.map((b, idx) => (
        <group key={`city-${idx}`} position={[b.x, b.h / 2 - 0.1, b.z]}>
          <mesh receiveShadow>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshToonMaterial color={b.color} gradientMap={toonMap} />
          </mesh>
          {/* Subtle rooftop trim */}
          <mesh position={[0, b.h / 2 + 0.18, 0]}>
            <boxGeometry args={[b.w * 0.72, 0.36, b.d * 0.72]} />
            <meshToonMaterial color="#e2e8f0" gradientMap={toonMap} />
          </mesh>
          {/* Glowing miniature pastel city windows */}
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

      {/* === 6. DRIFTING FLUFFY CARTOON CLOUDS === */}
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

      {/* === 7. SUN, MOON & TWINKLING NIGHT STARS === */}
      <mesh ref={sunOrbRef} position={[20, 38, -44]}>
        <sphereGeometry args={[3.4, 18, 18]} />
        <meshBasicMaterial color="#fef08a" />
      </mesh>

      <mesh ref={moonOrbRef} position={[-20, 36, -42]} visible={false}>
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
