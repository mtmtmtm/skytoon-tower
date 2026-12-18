"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { findResidentForAgent, getAgentLifeVisual, type AgentLifeVisual } from "@/game/life";
import type { RoomInstance } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { agentVisuals, isAgentDrawn } from "./lifeVisualBridge";

/**
 * Tower Life crowd details: takeaway bags, move-in furniture cartons, late commuters' sweat
 * drops and children's bouncing balls. One instanced mesh per prop, rebuilt at most ~4x/second.
 */
const MAX = 160;
const BAG_GEOM = new THREE.BoxGeometry(0.13, 0.15, 0.09);
const BAG_HANDLE_GEOM = new THREE.TorusGeometry(0.035, 0.008, 4, 8, Math.PI);
const CARTON_GEOM = new THREE.BoxGeometry(0.42, 0.3, 0.32);
const CHAIR_GEOM = mergeGeometries([
  new THREE.BoxGeometry(.43, .06, .4),
  new THREE.BoxGeometry(.43, .32, .05).translate(0, .17, -.175),
  ...[-.17, .17].flatMap(x => [-.16, .16].map(z =>
    new THREE.BoxGeometry(.045, .32, .045).translate(x, -.17, z))),
]);
const TAPE_GEOM = new THREE.BoxGeometry(0.43, 0.02, 0.06);
const SWEAT_GEOM = new THREE.SphereGeometry(0.035, 6, 6);
const BALL_GEOM = new THREE.SphereGeometry(0.075, 10, 8);
const BAG_MAT = new THREE.MeshToonMaterial({ color: "#c8a165" });
const HANDLE_MAT = new THREE.MeshToonMaterial({ color: "#7c5a2e" });
const CARTON_MAT = new THREE.MeshToonMaterial({ color: "#b7834a" });
const TAPE_MAT = new THREE.MeshToonMaterial({ color: "#e7d3a8" });
const SWEAT_MAT = new THREE.MeshBasicMaterial({ color: "#7dd3fc", transparent: true, opacity: 0.9 });
const BALL_MAT = new THREE.MeshToonMaterial({ color: "#ffffff" });
const BALL_COLORS = ["#ef4444", "#facc15", "#22c55e", "#3b82f6"];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
const _c = new THREE.Color();

interface Cue { id: string; kind: Exclude<AgentLifeVisual, null | "date">; seed: number }

function place(mesh: THREE.InstancedMesh, idx: number, x: number, y: number, z: number, rotY: number, lx: number, ly: number, lz: number, scale = 1) {
  const cos = Math.cos(rotY), sin = Math.sin(rotY);
  _p.set(x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos);
  _q.setFromAxisAngle(_up, rotY);
  _s.setScalar(scale);
  _m.compose(_p, _q, _s);
  mesh.setMatrixAt(idx, _m);
}

export const LifeAgentsFx = React.memo(function LifeAgentsFx() {
  const bagRef = useRef<THREE.InstancedMesh>(null);
  const handleRef = useRef<THREE.InstancedMesh>(null);
  const cartonRef = useRef<THREE.InstancedMesh>(null);
  const chairRef = useRef<THREE.InstancedMesh>(null);
  const tapeRef = useRef<THREE.InstancedMesh>(null);
  const sweatRef = useRef<THREE.InstancedMesh>(null);
  const ballRef = useRef<THREE.InstancedMesh>(null);
  const cuesRef = useRef<Cue[]>([]);
  const lastScanRef = useRef(-1);
  const roomsRef = useRef<{ src: RoomInstance[] | null; map: Map<string, RoomInstance> }>({ src: null, map: new Map() });
  const counts = useRef({ bag: -1, carton: -1, chair: -1, sweat: -1, ball: -1 });

  useFrame(({ clock }) => {
    const bag = bagRef.current, handle = handleRef.current, carton = cartonRef.current, tape = tapeRef.current;
    const sweat = sweatRef.current, ball = ballRef.current, chair = chairRef.current;
    const poses = agentVisuals.map;
    if (!bag || !handle || !carton || !tape || !sweat || !ball || !chair || !poses) return;
    const t = clock.getElapsedTime();

    if (t - lastScanRef.current > 0.25) {
      lastScanRef.current = t;
      const s = useGameStore.getState();
      if (roomsRef.current.src !== s.rooms) {
        roomsRef.current.src = s.rooms;
        roomsRef.current.map = new Map(s.rooms.map((r) => [r.id, r]));
      }
      const rooms = roomsRef.current.map;
      const cues: Cue[] = [];
      const time = s.timeMinutes % 1440;
      for (let i = 0; i < s.people.length && cues.length < MAX * 2; i++) {
        const p = s.people[i];
        if (p.role !== "worker" && p.role !== "resident" && p.role !== "shopper") continue;
        const res = s.life ? findResidentForAgent(s.life, p) : null;
        const kind = getAgentLifeVisual(p, time, s.day,
          p.homeRoomId ? rooms.get(p.homeRoomId) : undefined,
          p.destinationRoomId ? rooms.get(p.destinationRoomId) : undefined, res);
        if (kind && kind !== "date") cues.push({ id: p.id, kind, seed: p.id.charCodeAt(p.id.length - 1) });
      }
      cuesRef.current = cues;
    }

    let nBag = 0, nCarton = 0, nChair = 0, nSweat = 0, nBall = 0;
    for (const cue of cuesRef.current) {
      const pose = poses.get(cue.id);
      if (!isAgentDrawn(pose)) continue;
      const sc = pose.bodyScale || 1;
      if (cue.kind === "takeaway" && nBag < MAX && !pose.isSeated) {
        place(bag, nBag, pose.x, pose.y, pose.z, pose.rotY, -0.21 * sc, 0.36 * sc, 0.02, sc);
        place(handle, nBag, pose.x, pose.y, pose.z, pose.rotY, -0.21 * sc, 0.44 * sc, 0.02, sc);
        nBag++;
      } else if (cue.kind === "moving" && cue.seed % 3 === 0 && nChair < MAX) {
        place(chair, nChair++, pose.x, pose.y, pose.z, pose.rotY, 0, .59 * sc, .37 * sc, sc);
      } else if (cue.kind === "moving" && nCarton < MAX) {
        const sway = Math.sin(t * 5 + cue.seed) * 0.02;
        place(carton, nCarton, pose.x, pose.y, pose.z, pose.rotY, sway, 1.1 * sc, 0.04, sc);
        place(tape, nCarton, pose.x, pose.y, pose.z, pose.rotY, sway, 1.26 * sc, 0.04, sc);
        nCarton++;
      } else if (cue.kind === "rushing" && nSweat < MAX) {
        const drip = ((t * 1.6 + cue.seed * 0.1) % 1);
        place(sweat, nSweat, pose.x, pose.y, pose.z, pose.rotY, 0.17 * sc, (1.08 - drip * 0.25) * sc, 0.05, sc * (1 - drip * 0.5));
        nSweat++;
      } else if (cue.kind === "playing" && nBall < MAX) {
        const hop = Math.abs(Math.sin(t * 5.2 + cue.seed));
        place(ball, nBall, pose.x, pose.y, pose.z, pose.rotY + t * 0.8, 0.3, 0.08 + hop * 0.45, 0.22);
        ball.setColorAt(nBall, _c.set(BALL_COLORS[cue.seed % BALL_COLORS.length]));
        nBall++;
      }
    }
    const finish = (mesh: THREE.InstancedMesh, n: number, key: keyof typeof counts.current) => {
      for (let i = n; i < Math.max(n, counts.current[key]); i++) mesh.setMatrixAt(i, _zero);
      if (n > 0 || counts.current[key] > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      mesh.count = n;
    };
    finish(bag, nBag, "bag");
    finish(handle, nBag, "bag");
    counts.current.bag = nBag;
    finish(carton, nCarton, "carton");
    finish(tape, nCarton, "carton");
    counts.current.carton = nCarton;
    finish(chair, nChair, "chair");
    counts.current.chair = nChair;
    finish(sweat, nSweat, "sweat");
    counts.current.sweat = nSweat;
    finish(ball, nBall, "ball");
    counts.current.ball = nBall;
  });

  return (
    <group>
      <instancedMesh ref={bagRef} args={[BAG_GEOM, BAG_MAT, MAX]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={handleRef} args={[BAG_HANDLE_GEOM, HANDLE_MAT, MAX]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={cartonRef} args={[CARTON_GEOM, CARTON_MAT, MAX]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={chairRef} args={[CHAIR_GEOM, CARTON_MAT, MAX]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={tapeRef} args={[TAPE_GEOM, TAPE_MAT, MAX]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={sweatRef} args={[SWEAT_GEOM, SWEAT_MAT, MAX]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={ballRef} args={[BALL_GEOM, BALL_MAT, MAX]} frustumCulled={false} raycast={() => null} />
    </group>
  );
});
