"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FLOOR_HEIGHT, rowToWorldZ, TILE_SIZE, colToWorldX } from "@/game/constants";
import { isBridgeLanding } from "@/game/transitDistrict";
import { getMainEntranceLobby, STREET_OUT_Z } from "@/game/simulation";
import { escalatorDirection } from "@/game/transitLifts";
import { demandShape } from "@/game/transitHk";
import { useGameStore } from "@/store/useGameStore";
import { getToonGradientMap } from "./CartoonMaterials";

const NEIGHBOURS = {
  admiralty: { x: -30, z: 0, floors: 8, color: "#7f97b5", roof: "#31445f" },
  wanchai: { x: 30, z: 0, floors: 6, color: "#d7c4a3", roof: "#8a6232" },
  tst: { x: 0, z: -26, floors: 12, color: "#9fd0d6", roof: "#1f6f78" },
} as const;

interface Plan {
  doorX: number;
  frontZ: number;
  hideStreet: boolean;
  bus: boolean;
  minibus: boolean;
  taxi: boolean;
  mtr: boolean;
  bridges: number[];
  owned: (keyof typeof NEIGHBOURS)[];
  links: { plotId: keyof typeof NEIGHBOURS; floor: number; x0: number; z0: number }[];
  podium: boolean;
  ev: number;
  standby: boolean;
  escalators: boolean;
}

function planKey(state: ReturnType<typeof useGameStore.getState>) {
  const transit = state.transit;
  if (!transit) return "";
  const owned = transit.district.plots.filter((plot) => plot.status === "owned" && plot.id in NEIGHBOURS).map((plot) => plot.id);
  const links = transit.district.skybridges.flatMap(bridge => {
    if (!bridge.built || !Object.hasOwn(NEIGHBOURS, bridge.plotId)) return [];
    const plotId = bridge.plotId as keyof typeof NEIGHBOURS;
    const site = NEIGHBOURS[plotId];
    const floor = bridge.floor;
    let best = Infinity, x0 = 0, z0 = 0;
    for (const room of state.rooms) {
      if (room.floor !== floor || !isBridgeLanding(room)) continue;
      const x = colToWorldX(room.col + (room.width - 1) / 2);
      const z = rowToWorldZ(room.row + (room.depth - 1) / 2);
      const distance = Math.hypot(site.x - x, site.z - z);
      if (distance < best) { best = distance; x0 = x; z0 = z; }
    }
    return Number.isFinite(best) ? [{ plotId, floor, x0, z0 }] : [];
  });
  const bridges = transit.hk.bridges.filter(b => b.open && state.rooms.some(r =>
    r.floor === b.floor && isBridgeLanding(r))).map(b => b.floor);
  const metro = transit.hk.mtr && state.rooms.some((room) => room.type === "metro" && room.connected);
  const active = transit.hk.bus || transit.hk.minibus || transit.hk.taxi || metro || bridges.length || owned.length || links.length || transit.district.podiumOpen || transit.parking.evChargers > 0 || transit.lifts.powerSaveStandby || transit.lifts.escalators.length > 0;
  if (!active) return "";
  const plan: Plan = {
    doorX: colToWorldX(getMainEntranceLobby(state.rooms)?.col ?? 4),
    frontZ: rowToWorldZ(state.plotBounds.maxRow) + TILE_SIZE / 2,
    hideStreet: state.cutawayEnabled && (state.activeFloor > 1 || state.activeFloor < 0),
    bus: transit.hk.bus,
    minibus: transit.hk.minibus,
    taxi: transit.hk.taxi,
    mtr: metro,
    bridges,
    owned: owned as Plan["owned"],
    links,
    podium: transit.district.podiumOpen,
    ev: Math.min(4, transit.parking.evChargers),
    standby: transit.lifts.powerSaveStandby,
    escalators: transit.lifts.escalators.length > 0,
  };
  return JSON.stringify(plan);
}

function paint(color: string) {
  return <meshToonMaterial color={color} gradientMap={getToonGradientMap()}/>;
}

function RoadVehicle({ kind, lane }: { kind: "bus" | "minibus" | "taxi"; lane: number }) {
  const ref = useRef<THREE.Group>(null);
  const phase = useRef(lane * 0.31);
  const color = kind === "minibus" ? "#1f8a4c" : kind === "taxi" ? "#c81e1e" : "#b42318";
  const length = kind === "bus" ? 3.5 : kind === "minibus" ? 2.15 : 1.65;
  const height = kind === "bus" ? 1.45 : 0.82;
  useFrame((_, dt) => {
    const game = useGameStore.getState();
    const pace = kind === "taxi" ? 0.16 : kind === "minibus" ? 0.1 : 0.07;
    phase.current = (phase.current + Math.min(dt, 0.05) * Math.max(game.speed, 0) * pace) % 1;
    if (!ref.current) return;
    ref.current.position.x = -18 + phase.current * 36;
    const shape = demandShape(game.timeMinutes);
    const weight = kind === "taxi" ? 0.2 + shape.night : 0.15 + shape.commute + shape.retail * 0.4;
    ref.current.visible = weight > 0.45 || phase.current < 0.7;
  });
  return (
    <group ref={ref} position={[0, 0.42, STREET_OUT_Z + lane]}>
      <mesh castShadow raycast={() => null}>
        <boxGeometry args={[length, height, 0.92]}/>
        {paint(color)}
      </mesh>
      <mesh position={[0, height * 0.12, 0]} raycast={() => null}>
        <boxGeometry args={[length * 0.7, height * 0.32, 0.94]}/>
        {paint("#d7f3ff")}
      </mesh>
      {kind === "taxi" && <mesh position={[0, height / 2 + 0.12, 0]} raycast={() => null}><boxGeometry args={[0.28, 0.12, 0.28]}/><meshBasicMaterial color="#ffe14a"/></mesh>}
      {kind === "minibus" && <mesh position={[0, height / 2 + 0.04, 0]} raycast={() => null}><boxGeometry args={[length * 0.7, 0.08, 0.94]}/>{paint("#f2c14e")}</mesh>}
    </group>
  );
}

function StationMouth({ x }: { x: number }) {
  const glow = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!glow.current) return;
    const wave = demandShape(useGameStore.getState().timeMinutes).commute;
    const material = glow.current.material as THREE.MeshBasicMaterial;
    material.opacity = 0.18 + wave * (0.5 + 0.2 * Math.sin(clock.elapsedTime * 2.2));
  });
  return (
    <group position={[x + 3.4, 0, STREET_OUT_Z - 0.6]}>
      <mesh position={[0, 0.75, 0]} castShadow raycast={() => null}>
        <boxGeometry args={[2.8, 1.5, 1.7]}/>
        {paint("#f4f1ea")}
      </mesh>
      <mesh position={[0, 0.8, 0.86]} raycast={() => null}>
        <boxGeometry args={[1.35, 0.95, 0.08]}/>
        {paint("#1d2430")}
      </mesh>
      <mesh ref={glow} position={[0, 1.62, 0]} raycast={() => null}>
        <boxGeometry args={[1.15, 0.14, 1.15]}/>
        <meshBasicMaterial color="#e10600" transparent opacity={0.4}/>
      </mesh>
    </group>
  );
}

function CoveredEntrance({ floor, x, frontZ }: { floor: number; x: number; frontZ: number }) {
  const far = STREET_OUT_Z;
  const depth = Math.max(1.4, far - frontZ);
  const y = floor * FLOOR_HEIGHT + 1.25;
  return (
    <group position={[x, y, (frontZ + far) / 2]}>
      <mesh position={[0, 1.05, 0]} castShadow raycast={() => null}>
        <boxGeometry args={[2.5, 0.12, depth]}/>
        {paint("#c5d0dc")}
      </mesh>
      <mesh raycast={() => null}>
        <boxGeometry args={[2.2, 0.08, depth]}/>
        {paint("#8d99a8")}
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 1.18, 0.52, 0]} raycast={() => null}>
          <boxGeometry args={[0.05, 1.05, depth]}/>
          <meshToonMaterial color="#b7e3f5" transparent opacity={0.55} gradientMap={getToonGradientMap()}/>
        </mesh>
      ))}
    </group>
  );
}

function NeighbourTower({ id, landing }: { id: keyof typeof NEIGHBOURS; landing: number }) {
  const site = NEIGHBOURS[id];
  const floors = Math.max(site.floors, landing + 1);
  const height = floors * FLOOR_HEIGHT;
  const glazing = useMemo(() => {
    const parts: THREE.BoxGeometry[] = [];
    for (let f = 0; f < floors; f++) {
      const y = (f + .55) * FLOOR_HEIGHT;
      for (const offset of [-1.92, 0, 1.92]) {
        parts.push(new THREE.BoxGeometry(1.53, 1.36, 6.24).translate(offset, y, 0));
        parts.push(new THREE.BoxGeometry(6.24, 1.36, 1.53).translate(0, y, offset));
      }
    }
    return mergeGeometries(parts);
  }, [floors]);
  useEffect(() => () => glazing.dispose(), [glazing]);
  return (
    <group position={[site.x, 0, site.z]}>
      <mesh geometry={glazing} raycast={() => null}>{paint("#346081")}</mesh>
      <mesh position={[0, height / 2, 0]} castShadow raycast={() => null}>
        <boxGeometry args={[6.2, height, 6.2]}/>
        {paint(site.color)}
      </mesh>
      <mesh position={[0, height + 0.16, 0]} raycast={() => null}>
        <boxGeometry args={[6.6, 0.28, 6.6]}/>
        {paint(site.roof)}
      </mesh>
    </group>
  );
}

function SkyLink({ plotId, floor, x0, z0 }: Plan["links"][number]) {
  const site = NEIGHBOURS[plotId];
  const length = Math.max(1, Math.hypot(site.x - x0, site.z - z0));
  const yaw = Math.atan2(site.x - x0, site.z - z0);
  return (
    <group position={[(x0 + site.x) / 2, floor * FLOOR_HEIGHT + .12, (z0 + site.z) / 2]} rotation={[0, yaw, 0]}>
      {[-1, 1].map(side => <mesh key={side} position={[side * .82, .63, 0]} raycast={() => null}>
        <boxGeometry args={[.06, 1.2, length]}/>
        <meshToonMaterial color="#71c8ef" transparent opacity={.55} gradientMap={getToonGradientMap()}/>
      </mesh>)}
      <mesh castShadow raycast={() => null}>
        <boxGeometry args={[1.7, 0.16, length]}/>
        {paint("#d9e7f2")}
      </mesh>
      <mesh position={[0, 1.2, 0]} raycast={() => null}>
        <boxGeometry args={[1.9, 0.1, length]}/>
        {paint("#8aa4b8")}
      </mesh>
    </group>
  );
}

function EscalatorBeacon({ x, z }: { x: number; z: number }) {
  const arrow = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!arrow.current) return;
    const game = useGameStore.getState();
    const direction = escalatorDirection(game.transit.lifts, game.timeMinutes);
    arrow.current.visible = direction === "up" || direction === "down";
    arrow.current.rotation.z = direction === "down" ? Math.PI : 0;
  });
  return (
    <group ref={arrow} position={[x + 1.5, FLOOR_HEIGHT + 0.55, z]}>
      <mesh raycast={() => null}>
        <coneGeometry args={[0.18, 0.46, 4]}/>
        <meshBasicMaterial color="#f5b942"/>
      </mesh>
    </group>
  );
}

function StandbyLamp({ x }: { x: number }) {
  const lamp = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!lamp.current) return;
    const hour = ((useGameStore.getState().timeMinutes % 1440) + 1440) % 1440 / 60;
    lamp.current.visible = hour >= 22 || hour < 6;
  });
  return (
    <mesh ref={lamp} position={[x - 4.5, FLOOR_HEIGHT * 2.2, STREET_OUT_Z - 1.2]} raycast={() => null}>
      <sphereGeometry args={[0.22, 10, 8]}/>
      <meshBasicMaterial color="#8ec5ff"/>
    </mesh>
  );
}

export function TransitScene() {
  const raw = useGameStore(planKey);
  if (!raw) return null;
  const plan = JSON.parse(raw) as Plan;
  return (
    <group>
      {!plan.hideStreet && plan.bus && <RoadVehicle kind="bus" lane={0.15}/>}
      {!plan.hideStreet && plan.minibus && <RoadVehicle kind="minibus" lane={1.15}/>}
      {!plan.hideStreet && plan.taxi && <RoadVehicle kind="taxi" lane={-0.85}/>}
      {!plan.hideStreet && plan.mtr && <StationMouth x={plan.doorX}/>}
      {!plan.hideStreet && plan.podium && (
        <group position={[plan.doorX, 0, plan.frontZ + 1.7]}>
          <mesh position={[0, 2.15, 0]} castShadow raycast={() => null}>
            <boxGeometry args={[14, 4.3, 3.2]}/>
            {paint("#f7f3ea")}
          </mesh>
          <mesh position={[0, 1.15, 1.62]} raycast={() => null}>
            <boxGeometry args={[10, 1.5, 0.06]}/>
            {paint("#9fd8ef")}
          </mesh>
        </group>
      )}
      {!plan.hideStreet && plan.ev > 0 && (
        <group position={[plan.doorX + 6.5, 0, STREET_OUT_Z - 1.4]}>
          {Array.from({ length: plan.ev }, (_, index) => (
            <mesh key={index} position={[index * 0.7, 0.5, 0]} raycast={() => null}>
              <boxGeometry args={[0.16, 1, 0.16]}/>
              <meshBasicMaterial color="#3ddc97"/>
            </mesh>
          ))}
        </group>
      )}
      {!plan.hideStreet && plan.standby && <StandbyLamp x={plan.doorX}/>}
      {plan.escalators && <EscalatorBeacon x={plan.doorX} z={plan.frontZ + 0.4}/>}
      {plan.bridges.map((floor, index) => <CoveredEntrance key={`${floor}-${index}`} floor={floor} x={plan.doorX - 2.2} frontZ={plan.frontZ}/>)}
      {plan.owned.map((id) => <NeighbourTower key={id} id={id} landing={plan.links.find(l => l.plotId === id)?.floor ?? 0}/>)}
      {plan.links.map((link) => <SkyLink key={`${link.plotId}-${link.floor}`} {...link}/> )}
    </group>
  );
}
