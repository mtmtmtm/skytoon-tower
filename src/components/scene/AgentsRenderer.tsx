"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  colToWorldX,
  floorToWorldY,
  rowToWorldZ,
} from "@/game/constants";
import type { CarAgent, LiftShaft, PersonAgent } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import {
  dirToRotationY,
  getSkyPalette,
  getSpeechBubbleTexture,
  getToonGradientMap,
  oppositeDir,
} from "./CartoonMaterials";

// Shared geometries for high-FPS cartoon agents
const HEAD_GEOM = new THREE.SphereGeometry(0.16, 10, 10);
const TORSO_GEOM = new THREE.CylinderGeometry(0.14, 0.17, 0.42, 8);
const LEG_GEOM = new THREE.BoxGeometry(0.1, 0.28, 0.1);
const BRIEFCASE_GEOM = new THREE.BoxGeometry(0.18, 0.14, 0.07);
const BAG_GEOM = new THREE.BoxGeometry(0.16, 0.18, 0.12);
const CROWN_GEOM = new THREE.ConeGeometry(0.13, 0.18, 5);

const WHEEL_GEOM = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10);
const HEADLIGHT_GEOM = new THREE.BoxGeometry(0.14, 0.12, 0.08);

interface PersonMeshProps {
  person: PersonAgent;
  shaftFacingMap: Record<string, LiftShaft["doorFacing"]>;
  seatOffset?: { col: number; row: number };
}

const PersonMesh = React.memo(function PersonMesh({
  person,
  shaftFacingMap,
  seatOffset,
}: PersonMeshProps) {
  const gradMap = useMemo(() => getToonGradientMap(), []);
  const fullBubbleTex = useMemo(
    () => getSpeechBubbleTexture("FULL!", "#ef4444", "#ffffff", "#fef2f2"),
    [],
  );
  const angryBubbleTex = useMemo(
    () => getSpeechBubbleTexture("!", "#ef4444", "#ffffff", "#ffffff"),
    [],
  );
  const waitBubbleTex = useMemo(
    () => getSpeechBubbleTexture("...", "#f59e0b", "#1e293b", "#ffffff"),
    [],
  );

  const rootRef = useRef<THREE.Group | null>(null);
  const prevPosRef = useRef<{ x: number; z: number; rotY: number }>({
    x: colToWorldX(person.col),
    z: rowToWorldZ(person.row),
    rotY: 0,
  });

  const phaseSeed = useMemo(() => {
    let h = 0;
    for (let i = 0; i < person.id.length; i++) {
      h = (h * 31 + person.id.charCodeAt(i)) % 997;
    }
    return (h / 997) * Math.PI * 2;
  }, [person.id]);

  useFrame(({ clock }) => {
    if (!rootRef.current) return;
    const t = clock.getElapsedTime();
    const wx = colToWorldX(person.col + (seatOffset?.col ?? 0));
    const wz = rowToWorldZ(person.row + (seatOffset?.row ?? 0));
    const baseY = floorToWorldY(person.floor) + (person.state === "riding_lift" ? 0.27 : 0.17);

    // Determine facing angle
    const dx = wx - prevPosRef.current.x;
    const dz = wz - prevPosRef.current.z;
    if (person.state === "waiting_lift" && person.waitingShaftId) {
      const shaftDir = shaftFacingMap[person.waitingShaftId] ?? "s";
      // Face toward the lift doors (opposite of doorFacing)
      prevPosRef.current.rotY = dirToRotationY(oppositeDir(shaftDir));
    } else if (Math.hypot(dx, dz) > 0.004) {
      prevPosRef.current.rotY = Math.atan2(dx, dz);
    }
    prevPosRef.current.x = wx;
    prevPosRef.current.z = wz;

    // Cute cartoon walk bob, waiting foot-tap, or annoyed FULL hop!
    let bobY = 0;
    let tiltZ = 0;
    if (person.state === "walking" || person.state === "leaving" || person.state === "using_stairs") {
      bobY = Math.abs(Math.sin(t * 11 + phaseSeed)) * 0.11;
      tiltZ = Math.sin(t * 11 + phaseSeed) * 0.08;
    } else if (person.rejectedByFullTimer > 0) {
      bobY = Math.abs(Math.sin(t * 14 + phaseSeed)) * 0.16;
      tiltZ = Math.sin(t * 18) * 0.1;
    } else if (person.state === "waiting_lift") {
      bobY = Math.abs(Math.sin(t * 4.5 + phaseSeed)) * 0.03;
    }

    rootRef.current.position.set(wx, baseY + bobY, wz);
    rootRef.current.rotation.set(0, prevPosRef.current.rotY, tiltZ);
  });

  const showFullBubble = person.rejectedByFullTimer > 0;
  const showAngryBubble = !showFullBubble && person.state === "waiting_lift" && person.stress > 65;
  const showWaitBubble =
    !showFullBubble && !showAngryBubble && person.state === "waiting_lift" && person.stress > 24;

  const bubbleTex = showFullBubble
    ? fullBubbleTex
    : showAngryBubble
      ? angryBubbleTex
      : showWaitBubble
        ? waitBubbleTex
        : null;

  return (
    <group
      ref={rootRef}
      position={[colToWorldX(person.col), floorToWorldY(person.floor) + 0.14, rowToWorldZ(person.row)]}
    >
      {/* Legs */}
      <mesh geometry={LEG_GEOM} position={[-0.07, 0.14, 0]} castShadow>
        <meshToonMaterial color={person.pantsColor} gradientMap={gradMap} />
      </mesh>
      <mesh geometry={LEG_GEOM} position={[0.07, 0.14, 0]} castShadow>
        <meshToonMaterial color={person.pantsColor} gradientMap={gradMap} />
      </mesh>

      {/* Rounded Cartoon Torso */}
      <mesh geometry={TORSO_GEOM} position={[0, 0.48, 0]} castShadow>
        <meshToonMaterial color={person.shirtColor} gradientMap={gradMap} />
      </mesh>

      {/* Head */}
      <mesh geometry={HEAD_GEOM} position={[0, 0.84, 0]} castShadow>
        <meshToonMaterial color={person.skinColor} gradientMap={gradMap} />
      </mesh>

      {/* Role accessories */}
      {person.role === "worker" && (
        <mesh geometry={BRIEFCASE_GEOM} position={[0.21, 0.34, 0.04]} castShadow>
          <meshToonMaterial color="#78350f" gradientMap={gradMap} />
        </mesh>
      )}
      {person.role === "shopper" && (
        <mesh geometry={BAG_GEOM} position={[0.21, 0.34, 0.04]} castShadow>
          <meshToonMaterial color="#f472b6" gradientMap={gradMap} />
        </mesh>
      )}
      {person.role === "vip" && (
        <mesh geometry={CROWN_GEOM} position={[0, 1.05, 0]}>
          <meshToonMaterial color="#facc15" gradientMap={gradMap} />
        </mesh>
      )}

      {/* Queue Mood / FULL! Cartoon Speech Bubble */}
      {bubbleTex && (
        <sprite
          position={[0, 1.48, 0]}
          scale={showFullBubble ? [1.22, 0.72, 1] : [0.88, 0.52, 1]}
        >
          <spriteMaterial map={bubbleTex} transparent depthTest={false} />
        </sprite>
      )}
    </group>
  );
});

const CarMesh = React.memo(function CarMesh({
  car,
  nightGlow,
}: {
  car: CarAgent;
  nightGlow: number;
}) {
  const gradMap = useMemo(() => getToonGradientMap(), []);
  const carRef = useRef<THREE.Group | null>(null);

  const dims = useMemo(() => {
    switch (car.style) {
      case "van":
        return { len: 1.85, w: 0.96, h: 0.58, roofLen: 1.32, roofH: 0.42 };
      case "hatch":
        return { len: 1.42, w: 0.88, h: 0.44, roofLen: 0.85, roofH: 0.34 };
      case "taxi":
        return { len: 1.62, w: 0.9, h: 0.44, roofLen: 0.86, roofH: 0.34 };
      default:
        return { len: 1.66, w: 0.9, h: 0.44, roofLen: 0.88, roofH: 0.32 };
    }
  }, [car.style]);

  useFrame(({ clock }) => {
    if (!carRef.current) return;
    const driving = car.state !== "parked";
    const bounce = driving ? Math.abs(Math.sin(clock.getElapsedTime() * 14)) * 0.035 : 0;
    carRef.current.position.set(car.x, car.y + 0.24 + bounce, car.z);
    carRef.current.rotation.y = car.rotationY;
  });

  const headlightIntensity = 0.4 + nightGlow * 1.4;

  return (
    <group ref={carRef} position={[car.x, car.y + 0.24, car.z]} rotation={[0, car.rotationY, 0]}>
      {/* Main lower chassis (local +X is forward) */}
      <mesh position={[0, dims.h * 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[dims.len, dims.h, dims.w]} />
        <meshToonMaterial color={car.color} gradientMap={gradMap} />
      </mesh>

      {/* Upper cabin roof */}
      <mesh position={[-0.08, dims.h + dims.roofH * 0.45, 0]} castShadow>
        <boxGeometry args={[dims.roofLen, dims.roofH, dims.w - 0.12]} />
        <meshToonMaterial color="#e0f2fe" gradientMap={gradMap} />
      </mesh>

      {/* Taxi roof sign */}
      {car.style === "taxi" && (
        <mesh position={[-0.05, dims.h + dims.roofH + 0.08, 0]}>
          <boxGeometry args={[0.26, 0.12, 0.34]} />
          <meshStandardMaterial color="#fde047" emissive="#facc15" emissiveIntensity={0.65} />
        </mesh>
      )}

      {/* 4 chunky wheels */}
      {[
        [dims.len * 0.3, -dims.w * 0.48],
        [dims.len * 0.3, dims.w * 0.48],
        [-dims.len * 0.3, -dims.w * 0.48],
        [-dims.len * 0.3, dims.w * 0.48],
      ].map(([wx, wz], idx) => (
        <mesh
          key={idx}
          geometry={WHEEL_GEOM}
          position={[wx, 0.02, wz]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <meshToonMaterial color="#1e293b" gradientMap={gradMap} />
        </mesh>
      ))}

      {/* Headlights (+X front) */}
      {[-dims.w * 0.3, dims.w * 0.3].map((hz, idx) => (
        <mesh
          key={`hl-${idx}`}
          geometry={HEADLIGHT_GEOM}
          position={[dims.len / 2 + 0.02, dims.h * 0.55, hz]}
        >
          <meshStandardMaterial
            color="#fef9c3"
            emissive="#fef08a"
            emissiveIntensity={headlightIntensity}
          />
        </mesh>
      ))}

      {/* Taillights (-X back) */}
      {[-dims.w * 0.3, dims.w * 0.3].map((hz, idx) => (
        <mesh
          key={`tl-${idx}`}
          geometry={HEADLIGHT_GEOM}
          position={[-dims.len / 2 - 0.02, dims.h * 0.55, hz]}
        >
          <meshStandardMaterial color="#f87171" emissive="#ef4444" emissiveIntensity={0.65} />
        </mesh>
      ))}
    </group>
  );
});

export function AgentsRenderer() {
  const people = useGameStore((s) => s.people);
  const cars = useGameStore((s) => s.cars);
  const lifts = useGameStore((s) => s.lifts);
  const activeFloor = useGameStore((s) => s.activeFloor);
  const cutawayEnabled = useGameStore((s) => s.cutawayEnabled);
  const timeMinutes = useGameStore((s) => s.timeMinutes);

  const nightGlow = Math.round(getSkyPalette(timeMinutes).nightGlow * 10) / 10;

  const shaftFacingMap = useMemo(() => {
    const map: Record<string, LiftShaft["doorFacing"]> = {};
    for (const s of lifts) {
      map[s.id] = s.doorFacing;
    }
    return map;
  }, [lifts]);

  const passengerSeats = useMemo(() => {
    const map = new Map<string, { col: number; row: number }>();
    for (const shaft of lifts) {
      const columns = shaft.car.capacity > 6 ? 4 : 3;
      const rows = Math.ceil(shaft.car.capacity / columns);
      shaft.car.passengerIds.forEach((id, index) => map.set(id, {
        col: ((index % columns) - (columns - 1) / 2) * 0.17,
        row: (Math.floor(index / columns) - (rows - 1) / 2) * 0.2,
      }));
    }
    return map;
  }, [lifts]);

  const visiblePeople = useMemo(() => {
    if (!cutawayEnabled) return people;
    return people.filter((p) => p.floor <= activeFloor + 0.45);
  }, [people, cutawayEnabled, activeFloor]);

  const visibleCars = useMemo(() => {
    if (!cutawayEnabled) return cars;
    return cars.filter((c) => {
      if (c.state === "parked") return c.parkedFloor <= activeFloor;
      return c.y <= floorToWorldY(activeFloor) + 1.2;
    });
  }, [cars, cutawayEnabled, activeFloor]);

  return (
    <group>
      {visiblePeople.map((person) => (
        <PersonMesh key={person.id} person={person} shaftFacingMap={shaftFacingMap} seatOffset={passengerSeats.get(person.id)} />
      ))}
      {visibleCars.map((car) => (
        <CarMesh key={car.id} car={car} nightGlow={nightGlow} />
      ))}
    </group>
  );
}
