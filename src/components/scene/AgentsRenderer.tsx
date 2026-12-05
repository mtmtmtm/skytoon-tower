"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  colToWorldX,
  floorToWorldY,
} from "@/game/constants";
import type { CarAgent, PersonRole } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { getSkyPalette, getToonGradientMap } from "./CartoonMaterials";

// Shared singleton geometries for crisp 60fps rendering across 150+ characters & cars
const PERSON_GEO = {
  leg: new THREE.CylinderGeometry(0.055, 0.05, 0.28, 6),
  torso: new THREE.CapsuleGeometry(0.14, 0.22, 4, 8),
  head: new THREE.SphereGeometry(0.145, 10, 10),
  briefcase: new THREE.BoxGeometry(0.06, 0.16, 0.22),
  bag: new THREE.BoxGeometry(0.09, 0.18, 0.16),
  crown: new THREE.CylinderGeometry(0.12, 0.09, 0.1, 6),
  hair: new THREE.SphereGeometry(0.15, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
  moodBubble: new THREE.SphereGeometry(0.14, 8, 8),
  moodDot: new THREE.SphereGeometry(0.032, 6, 6),
  moodSpike: new THREE.ConeGeometry(0.055, 0.16, 5),
};

const CAR_GEO = {
  wheel: new THREE.CylinderGeometry(0.22, 0.22, 0.16, 10),
  hubcap: new THREE.CylinderGeometry(0.1, 0.1, 0.18, 8),
  headlight: new THREE.BoxGeometry(0.14, 0.12, 0.06),
  taxiSign: new THREE.BoxGeometry(0.32, 0.12, 0.16),
};

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

interface PersonMeshProps {
  id: string;
  role: PersonRole;
  shirtColor: string;
  pantsColor: string;
  skinColor: string;
  moodTier: 0 | 1 | 2;
  toonMap: THREE.DataTexture;
  registerGroup: (id: string, group: THREE.Group | null) => void;
  registerMood: (id: string, group: THREE.Group | null) => void;
}

const PersonMesh = React.memo(function PersonMesh({
  id,
  role,
  shirtColor,
  pantsColor,
  skinColor,
  moodTier,
  toonMap,
  registerGroup,
  registerMood,
}: PersonMeshProps) {
  return (
    <group
      ref={(el) => registerGroup(id, el)}
      name={`person-${id}`}
    >
      {/* Cute little legs */}
      <mesh
        position={[-0.065, 0.14, 0]}
        geometry={PERSON_GEO.leg}
        castShadow
      >
        <meshToonMaterial color={pantsColor} gradientMap={toonMap} />
      </mesh>
      <mesh
        position={[0.065, 0.14, 0]}
        geometry={PERSON_GEO.leg}
        castShadow
      >
        <meshToonMaterial color={pantsColor} gradientMap={toonMap} />
      </mesh>

      {/* Rounded toy torso */}
      <mesh
        position={[0, 0.48, 0]}
        geometry={PERSON_GEO.torso}
        castShadow
      >
        <meshToonMaterial color={shirtColor} gradientMap={toonMap} />
      </mesh>

      {/* Stylized round head */}
      <mesh
        position={[0, 0.82, 0]}
        geometry={PERSON_GEO.head}
        castShadow
      >
        <meshToonMaterial color={skinColor} gradientMap={toonMap} />
      </mesh>

      {/* Role-specific hair / hat / accessory */}
      {role === "vip" ? (
        <mesh position={[0, 0.99, 0]} geometry={PERSON_GEO.crown} castShadow>
          <meshToonMaterial color="#facc15" gradientMap={toonMap} />
        </mesh>
      ) : (
        <mesh position={[0, 0.85, 0]} geometry={PERSON_GEO.hair}>
          <meshToonMaterial
            color={role === "worker" ? "#334155" : role === "shopper" ? "#92400e" : "#475569"}
            gradientMap={toonMap}
          />
        </mesh>
      )}

      {role === "worker" && (
        <mesh position={[0.18, 0.34, 0.04]} geometry={PERSON_GEO.briefcase} castShadow>
          <meshToonMaterial color="#78350f" gradientMap={toonMap} />
        </mesh>
      )}

      {role === "shopper" && (
        <mesh position={[-0.19, 0.34, 0.05]} geometry={PERSON_GEO.bag} castShadow>
          <meshToonMaterial color="#ec4899" gradientMap={toonMap} />
        </mesh>
      )}

      {/* Stress / Mood Indicator Bubble (only when waiting_lift with stress > 25) */}
      {moodTier > 0 && (
        <group ref={(el) => registerMood(id, el)} position={[0, 1.24, 0]}>
          {moodTier === 1 ? (
            /* Yellow "..." patience warning bubble */
            <group>
              <mesh geometry={PERSON_GEO.moodBubble}>
                <meshBasicMaterial color="#facc15" />
              </mesh>
              <mesh position={[-0.06, 0, 0.13]} geometry={PERSON_GEO.moodDot}>
                <meshBasicMaterial color="#1e293b" />
              </mesh>
              <mesh position={[0, 0, 0.14]} geometry={PERSON_GEO.moodDot}>
                <meshBasicMaterial color="#1e293b" />
              </mesh>
              <mesh position={[0.06, 0, 0.13]} geometry={PERSON_GEO.moodDot}>
                <meshBasicMaterial color="#1e293b" />
              </mesh>
            </group>
          ) : (
            /* Bright red pulsing angry bubble */
            <group>
              <mesh geometry={PERSON_GEO.moodBubble} scale={1.18}>
                <meshBasicMaterial color="#ef4444" />
              </mesh>
              <mesh position={[0, 0.2, 0]} geometry={PERSON_GEO.moodSpike}>
                <meshBasicMaterial color="#fef08a" />
              </mesh>
            </group>
          )}
        </group>
      )}
    </group>
  );
});

interface CarMeshProps {
  id: string;
  color: string;
  style: CarAgent["style"];
  toonMap: THREE.DataTexture;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  registerCar: (id: string, group: THREE.Group | null) => void;
}

const CarMesh = React.memo(function CarMesh({
  id,
  color,
  style,
  toonMap,
  headlightMat,
  taillightMat,
  registerCar,
}: CarMeshProps) {
  const bodyColor = style === "taxi" ? "#facc15" : color;
  const bodyLen = style === "van" ? 2.15 : style === "hatch" ? 1.65 : 1.95;
  const bodyH = style === "van" ? 0.56 : 0.44;
  const cabinLen = style === "van" ? 1.55 : style === "hatch" ? 1.05 : 1.1;
  const cabinH = style === "van" ? 0.54 : 0.42;
  const cabinZ = style === "van" ? -0.1 : -0.06;
  const wheelZ = bodyLen * 0.31;

  return (
    <group ref={(el) => registerCar(id, el)} name={`car-${id}`}>
      {/* Chunky toy car lower body */}
      <mesh position={[0, 0.22 + bodyH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.96, bodyH, bodyLen]} />
        <meshToonMaterial color={bodyColor} gradientMap={toonMap} />
      </mesh>

      {/* Upper cabin roof */}
      <mesh position={[0, 0.22 + bodyH + cabinH / 2 - 0.02, cabinZ]} castShadow>
        <boxGeometry args={[0.84, cabinH, cabinLen]} />
        <meshToonMaterial color="#f8fafc" gradientMap={toonMap} />
      </mesh>

      {/* Tinted cartoon windshield & side glass band */}
      <mesh position={[0, 0.22 + bodyH + cabinH * 0.42, cabinZ]}>
        <boxGeometry args={[0.86, cabinH * 0.62, cabinLen + 0.03]} />
        <meshToonMaterial color="#38bdf8" gradientMap={toonMap} />
      </mesh>

      {/* Taxi roof topper */}
      {style === "taxi" && (
        <mesh
          position={[0, 0.22 + bodyH + cabinH + 0.05, cabinZ]}
          geometry={CAR_GEO.taxiSign}
          castShadow
        >
          <meshToonMaterial color="#1e293b" gradientMap={toonMap} />
        </mesh>
      )}

      {/* 4 chunky wheels with bright hubcaps */}
      {[
        [-0.48, 0.22, wheelZ],
        [0.48, 0.22, wheelZ],
        [-0.48, 0.22, -wheelZ],
        [0.48, 0.22, -wheelZ],
      ].map(([wx, wy, wz], idx) => (
        <group key={`w-${idx}`} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]}>
          <mesh geometry={CAR_GEO.wheel} castShadow>
            <meshToonMaterial color="#1e293b" gradientMap={toonMap} />
          </mesh>
          <mesh geometry={CAR_GEO.hubcap}>
            <meshToonMaterial color="#e2e8f0" gradientMap={toonMap} />
          </mesh>
        </group>
      ))}

      {/* Glowing warm headlights (+Z front) */}
      <mesh
        position={[-0.3, 0.42, bodyLen / 2 + 0.01]}
        geometry={CAR_GEO.headlight}
        material={headlightMat}
      />
      <mesh
        position={[0.3, 0.42, bodyLen / 2 + 0.01]}
        geometry={CAR_GEO.headlight}
        material={headlightMat}
      />

      {/* Red taillights (-Z rear) */}
      <mesh
        position={[-0.3, 0.42, -bodyLen / 2 - 0.01]}
        geometry={CAR_GEO.headlight}
        material={taillightMat}
      />
      <mesh
        position={[0.3, 0.42, -bodyLen / 2 - 0.01]}
        geometry={CAR_GEO.headlight}
        material={taillightMat}
      />
    </group>
  );
});

export function AgentsRenderer() {
  const people = useGameStore((s) => s.people);
  const cars = useGameStore((s) => s.cars);

  const toonMap = useMemo(() => getToonGradientMap(), []);

  // Shared emissive car lights updated in useFrame according to nightGlow
  const headlightMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#fef9c3",
        emissive: "#fde047",
        emissiveIntensity: 0.7,
      }),
    [],
  );
  const taillightMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#fca5a5",
        emissive: "#ef4444",
        emissiveIntensity: 0.9,
      }),
    [],
  );

  const personGroupsRef = useRef<Map<string, THREE.Group>>(new Map());
  const moodGroupsRef = useRef<Map<string, THREE.Group>>(new Map());
  const carGroupsRef = useRef<Map<string, THREE.Group>>(new Map());

  const registerPerson = React.useCallback((id: string, group: THREE.Group | null) => {
    if (group) {
      personGroupsRef.current.set(id, group);
    } else {
      personGroupsRef.current.delete(id);
    }
  }, []);

  const registerMood = React.useCallback((id: string, group: THREE.Group | null) => {
    if (group) {
      moodGroupsRef.current.set(id, group);
    } else {
      moodGroupsRef.current.delete(id);
    }
  }, []);

  const registerCar = React.useCallback((id: string, group: THREE.Group | null) => {
    if (group) {
      carGroupsRef.current.set(id, group);
    } else {
      carGroupsRef.current.delete(id);
    }
  }, []);

  // Single high-performance 60fps animation loop for all people & cars
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const state = useGameStore.getState();
    const sky = getSkyPalette(state.timeMinutes);

    // Brighten car headlights at dusk & night
    headlightMat.emissiveIntensity = 0.45 + sky.nightGlow * 2.1;
    taillightMat.emissiveIntensity = 0.75 + sky.nightGlow * 1.1;

    // Quick lookup for live elevator car floors so riders stay cleanly inside cabins
    const carFloorMap = new Map<string, number>();
    for (const shaft of state.lifts) {
      for (const car of shaft.cars) {
        carFloorMap.set(car.id, car.currentFloor);
      }
    }

    // Update all cartoon people
    for (const p of state.people) {
      const grp = personGroupsRef.current.get(p.id);
      if (!grp) continue;

      const seed = hashId(p.id);
      const phase = t * 11 + seed * Math.PI * 2;
      let wx = colToWorldX(p.col);
      let wy = floorToWorldY(p.floor) + 0.14;
      let wz = 0.45;
      let bobY = 0;
      let swayZ = 0;
      let rotY = 0;

      if (p.state === "riding_lift") {
        const liveFloor = p.ridingCarId ? carFloorMap.get(p.ridingCarId) : undefined;
        if (liveFloor !== undefined) {
          wy = floorToWorldY(liveFloor) + 0.24;
        }
        wx += (seed - 0.5) * 0.65;
        wz = (hashId(p.id + "z") - 0.5) * 0.65;
        rotY = 0;
      } else if (p.state === "waiting_lift") {
        // Fan queued commuters neatly in front of lift doors
        wx += (seed - 0.5) * 0.95;
        wz = 0.85 + (hashId(p.id + "w") - 0.5) * 0.55;
        // Impatient foot-tap bounce when stressed
        if (p.stress > 30) {
          bobY = Math.abs(Math.sin(t * 7 + seed * 10)) * 0.07;
        }
        rotY = Math.PI; // Facing shaft
      } else if (p.state === "inside_room") {
        wx += (seed - 0.5) * 1.1;
        wz = -0.45 + (hashId(p.id + "r") - 0.5) * 0.95;
        bobY = Math.sin(t * 2.4 + seed * 12) * 0.018;
        rotY = (seed - 0.5) * 1.2;
      } else if (p.state === "using_stairs") {
        wz = 0.12 + (seed - 0.5) * 0.35;
        bobY = Math.abs(Math.sin(phase)) * 0.08;
        swayZ = Math.sin(phase) * 0.09;
        rotY = p.targetCol >= p.col ? Math.PI / 2 : -Math.PI / 2;
      } else {
        // walking or leaving
        wz = 0.55 + (seed - 0.5) * 0.45;
        bobY = Math.abs(Math.sin(phase)) * 0.1;
        swayZ = Math.sin(phase) * 0.12;
        rotY = p.targetCol >= p.col ? Math.PI / 2 : -Math.PI / 2;
      }

      grp.position.set(wx, wy + bobY, wz);
      grp.rotation.set(0, rotY, swayZ);

      // Pulse angry mood bubble
      const moodGrp = moodGroupsRef.current.get(p.id);
      if (moodGrp) {
        const pulse =
          p.stress > 65
            ? 1.0 + 0.25 * Math.sin(t * 10 + seed * 5)
            : 1.0 + 0.08 * Math.sin(t * 4 + seed * 5);
        moodGrp.scale.setScalar(pulse);
        moodGrp.position.y = 1.24 + Math.sin(t * 5 + seed * 5) * 0.04;
      }
    }

    // Update all cartoon cars
    for (const c of state.cars) {
      const grp = carGroupsRef.current.get(c.id);
      if (!grp) continue;
      const bounce =
        c.state !== "parked"
          ? Math.abs(Math.sin(t * 18 + hashId(c.id) * 6)) * 0.035
          : 0;
      grp.position.set(c.x, c.y + bounce, c.z);
      grp.rotation.set(0, c.rotationY, 0);
    }
  });

  return (
    <group name="tower-agents">
      {people.map((p) => {
        const moodTier: 0 | 1 | 2 =
          p.state === "waiting_lift"
            ? p.stress > 65
              ? 2
              : p.stress > 25
                ? 1
                : 0
            : 0;
        return (
          <PersonMesh
            key={p.id}
            id={p.id}
            role={p.role}
            shirtColor={p.shirtColor}
            pantsColor={p.pantsColor}
            skinColor={p.skinColor}
            moodTier={moodTier}
            toonMap={toonMap}
            registerGroup={registerPerson}
            registerMood={registerMood}
          />
        );
      })}

      {cars.map((c) => (
        <CarMesh
          key={c.id}
          id={c.id}
          color={c.color}
          style={c.style}
          toonMap={toonMap}
          headlightMat={headlightMat}
          taillightMat={taillightMat}
          registerCar={registerCar}
        />
      ))}
    </group>
  );
}
