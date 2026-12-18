"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { colToWorldX, FLOOR_HEIGHT, rowToWorldZ, TILE_SIZE } from "@/game/constants";
import { getMainEntranceLobby, STREET_OUT_Z } from "@/game/simulation";
import type { RoomInstance } from "@/game/types";
import { useGameStore } from "@/store/useGameStore";
import { getToonMaterial, getToonGradientMap } from "./CartoonMaterials";

// Merge solid-colour details into one draw call for each moving assembly.
type Block = [color: string, x: number, y: number, z: number, w: number, h: number, d: number, angle?: number];
const dark = "#25324a", cream = "#fff5da", yellow = "#ffb425", red = "#dc3543", blue = "#278aaa";
function Model({ pieces }: { pieces: Block[] }) {
  const geometry = useMemo(() => {
    const parts = pieces.map(([color, x, y, z, w, h, d, angle]) => {
      const part = new THREE.BoxGeometry(w, h, d).rotateZ(angle ?? 0).translate(x, y, z);
      const tint = new THREE.Color(color);
      const attr = new THREE.Float32BufferAttribute(new Float32Array(part.attributes.position.count * 3), 3);
      for (let i = 0; i < attr.count; i++) attr.setXYZ(i, tint.r, tint.g, tint.b);
      part.setAttribute("color", attr);
      return part;
    });
    return mergeGeometries(parts);
  }, [pieces]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} raycast={() => null} castShadow>
    <meshToonMaterial vertexColors gradientMap={getToonGradientMap()}/>
  </mesh>;
}

function ResponseVehicle({ fire, stopX }: { fire: boolean; stopX: number }) {
  const truck = useRef<THREE.Group>(null);
  const beacon = useRef<THREE.Mesh>(null);
  const age = useRef(0);
  const parts = useMemo(() => {
    const paint = fire ? red : cream;
    const items: Block[] = [
      [dark, 0, .26, 0, 2.52, .26, 1.05], [paint, -.42, .86, 0, 1.75, 1.12, 1.12],
      [paint, .87, .56, 0, .83, .49, 1.1], [dark, .8, 1, 0, .68, .43, 1.04],
      [cream, .8, 1.24, 0, .8, .08, 1.12], [yellow, 1.28, .51, 0, .08, .13, .92],
    ];
    for (const k of [-1, 1]) {
      items.push([fire ? cream : red, 0, .53, k * .56, 2.45, .12, .035]);
      for (const wheel of [-.86, .86]) items.push([dark, wheel, .23, k * .53, .4, .4, .18]);
      if (fire) items.push([cream, -.25, 1.5, .24 * k, 2, .08, .08]);
      else items.push([red, -.45, 1, .57 * k, .17, .57, .04], [red, -.45, 1, .57 * k, .57, .17, .04]);
    }
    if (fire) for (let i = 0; i < 6; i++) items.push([cream, -1 + i * .29, 1.5, 0, .07, .07, .5]);
    return items;
  }, [fire]);
  useFrame((_, dt) => {
    if (!truck.current || !beacon.current) return;
    age.current += Math.min(dt, .1) * useGameStore.getState().speed;
    const distance = Math.max(0, 1 - age.current / 3);
    truck.current.position.x = stopX - (stopX + 20) * distance ** 2;
    beacon.current.visible = age.current % .65 < .35;
  });
  return <group ref={truck} position={[-20, .04, STREET_OUT_Z + .73]}>
    <Model pieces={parts}/>
    <mesh ref={beacon} position={[.78, 1.37, 0]} raycast={() => null}>
      <boxGeometry args={[.23, .2, .86]}/><meshBasicMaterial color={fire ? "#ffd444" : "#27acff"}/>
    </mesh>
  </group>;
}

function Crane({ height }: { height: number }) {
  const boom = useRef<THREE.Group>(null);
  const mast = useMemo(() => {
    const pieces: Block[] = [[dark, 0, .15, 0, 1.4, .3, 1.4]];
    for (const x of [-.35, .35]) for (const z of [-.35, .35])
      pieces.push([yellow, x, height / 2, z, .1, height, .1]);
    for (let i = 0; i < height; i++)
      pieces.push([yellow, 0, i + .5, .33, .09, 1.22, .09, i % 2 ? .61 : -.61]);
    return pieces;
  }, [height]);
  useFrame(({ clock }) => {
    if (boom.current) boom.current.rotation.y = .16 * Math.sin(clock.elapsedTime * .8);
  });
  return <>
    <Model pieces={mast}/>
    <group position={[0, height, 0]} ref={boom}>
      <Model pieces={[
        [yellow, -2.5, .3, 0, 9.5, .32, .4], [dark, 1.65, -.04, 0, 1.05, .55, .83],
        [yellow, 0, .78, 0, .78, .96, .76], [blue, 0, .85, .04, .83, .55, .8],
        [dark, -6.85, -.9, 0, .035, 2.3, .035], [yellow, -6.85, -2.1, 0, .3, .34, .3],
      ]}/>
    </group>
  </>;
}

function WindowCrew({ height }: { height: number }) {
  const rig = useRef<THREE.Group>(null);
  const ropes = useRef<THREE.Group>(null);
  const time = useRef(0);
  useFrame((_, dt) => {
    if (!rig.current || !ropes.current) return;
    time.current += Math.min(.1, dt) * useGameStore.getState().speed;
    const drop = 1.3 + (height - 2.2) * (1 - Math.cos(time.current * .12)) / 2;
    rig.current.position.y = height - drop;
    ropes.current.scale.y = drop;
  });
  return <>
    <group position={[0, height, 0]} ref={ropes}>
      <Model pieces={[[dark, -.83, -.5, 0, .025, 1, .025], [dark, .83, -.5, 0, .025, 1, .025]]}/>
    </group>
    <group ref={rig}>
      <Model pieces={[
        [yellow, 0, .06, 0, 1.95, .13, .7], [yellow, 0, .51, .31, 1.85, .06, .05],
        [blue, -.22, .51, 0, .35, .72, .25], ["#d39a70", -.22, .96, 0, .32, .31, .31],
        [yellow, -.22, 1.16, 0, .42, .15, .42], [cream, .1, .92, -.18, .06, .8, .07, -.48],
        [dark, .3, 1.27, -.18, .44, .08, .08], [blue, .53, .32, 0, .3, .32, .3],
      ]}/>
    </group>
  </>;
}

function Festival({ winter }: { winter: boolean }) {
  const ornaments = useMemo(() => {
    const pieces: Block[] = [[yellow, 0, 2.5, 0, 5.4, .12, .14]];
    for (const side of [-1, 1]) pieces.push([red, side * 2.6, 1.3, 0, .13, 2.6, .13]);
    for (let i = -3; i <= 3; i++) {
      pieces.push([winter && i % 2 ? "#009a72" : red, i * .7, 2.2, 0, .38, .52, .38]);
      pieces.push([yellow, i * .7, 1.9, 0, .26, .1, .26]);
    }
    return pieces;
  }, [winter]);
  return <>
    <Model pieces={ornaments}/>
    {winter && [0, 1, 2].map(i => <mesh key={i} position={[3.4, .95 + i * .62, 0]} material={getToonMaterial("#208468")} raycast={() => null}>
      <coneGeometry args={[.84 - i * .16, 1.5, 7]}/>
    </mesh>)}
  </>;
}

// Attach to the south wall of an actual top-floor room. Limit the descent
// to contiguous windows on that wall so a setback or podium stops the rig.
function windowRun(rooms: RoomInstance[]) {
  let wall: RoomInstance | undefined;
  let roof = 0;
  for (const r of rooms) {
    const top = r.floor + (r.heightFloors ?? 1);
    if (top < roof || r.type === "garden" || r.type === "road") continue;
    if (!wall || top > roof || r.row + r.depth > wall.row + wall.depth) {
      wall = r;
      roof = top;
    }
  }
  if (!wall || roof < 4) return "";
  const edge = wall.row + wall.depth;
  const floors = new Set<number>();
  for (const r of rooms) {
    if (r.row + r.depth !== edge || wall.col < r.col || wall.col >= r.col + r.width) continue;
    for (let f = r.floor; f < r.floor + (r.heightFloors ?? 1); f++) floors.add(f);
  }
  let base = roof;
  while (base > 0 && floors.has(base - 1)) base--;
  return [wall.col, edge - 1, base, roof - base].join(",");
}

function Construction({ height }: { height: number }) {
  const builtAt = useGameStore(s => s.rooms.reduce((t, r) => Math.max(t, r.builtAtTime ?? 0), 0));
  const [finished, setFinished] = useState(0);
  useEffect(() => {
    if (!builtAt) return;
    const timer = setTimeout(() => setFinished(builtAt), Math.max(0, builtAt + 4500 - Date.now()));
    return () => clearTimeout(timer);
  }, [builtAt]);
  return builtAt && builtAt !== finished ? <Crane height={height}/> : null;
}

export function CityScene() {
  const bounds = useGameStore(s => s.plotBounds);
  const entrance = useGameStore(s => getMainEntranceLobby(s.rooms)?.col ?? 4);
  const emergency = useGameStore(s => s.metrics.activeFireRoomId ? "fire" :
    s.rooms.some(r => r.type === "medical" && r.connected && r.occupants > 0) ? "medical" : null);
  const fest = useGameStore(s => s.city.decor &&
    (s.city.event === "christmas" || s.city.event === "lunar") ? s.city.event : null);
  const crew = useGameStore(s => !s.cutawayEnabled && s.timeMinutes >= 540 && s.timeMinutes < 1020 &&
    s.metrics.weather !== "rainy" && !s.metrics.activeFireRoomId);
  const highest = useGameStore(s => s.rooms.reduce((top, r) => Math.max(top, r.floor + (r.heightFloors ?? 1)), 0));
  const run = useGameStore(s => crew ? windowRun(s.rooms) : "");
  const [col, row, base, span] = run.split(",").map(Number);
  const surface = useGameStore(s => s.cutawayEnabled ? s.activeFloor >= 0 : true);
  if (!surface) return null;
  const x = colToWorldX(entrance);
  const front = rowToWorldZ(bounds.maxRow) + TILE_SIZE / 2;
  return <>
    {emergency && <ResponseVehicle key={emergency} fire={emergency === "fire"} stopX={x + 2.6}/>}
    <group position={[colToWorldX(bounds.maxCol) + 2.2, 0, 0]}>
      <Construction height={highest * FLOOR_HEIGHT + 3}/>
    </group>
    {run && <group position={[colToWorldX(col), base * FLOOR_HEIGHT, rowToWorldZ(row) + TILE_SIZE / 2 + .46]}>
      <WindowCrew height={span * FLOOR_HEIGHT}/>
    </group>}
    {fest && <group position={[x, .12, front + 1.7]}><Festival winter={fest === "christmas"}/></group>}
  </>;
}
