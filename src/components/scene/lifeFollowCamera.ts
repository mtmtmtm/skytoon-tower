import * as THREE from "three";
import { colToWorldX, floorToWorldY, rowToWorldZ } from "@/game/constants";
import { useGameStore } from "@/store/useGameStore";
import { useLifeFollow } from "@/components/ui/lifeActions";
import { agentVisuals, isAgentDrawn } from "./lifeVisualBridge";

const PEDESTRIAN_DISTANCE = 14;
const _goal = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _shift = new THREE.Vector3();
const follow = { id: null as string | null, age: 0, missing: 0 };

interface OrbitLike { target: THREE.Vector3; update: () => void }

/**
 * Pedestrian follow camera: glides the orbit target onto the followed person and keeps the
 * player's chosen orbit angle (they can still rotate/zoom while following). Stops when the person
 * leaves the tower, is deselected, or the player presses Stop.
 * Returns true when it drove the camera this frame.
 */
export function stepFollowCamera(camera: THREE.Camera, controls: OrbitLike, step: number, delta: number): boolean {
  const { followId, setFollow } = useLifeFollow.getState();
  if (!followId) {
    follow.id = null;
    return false;
  }
  const state = useGameStore.getState();
  if (state.selected?.kind !== "person" || state.selected.id !== followId) {
    setFollow(null);
    return false;
  }
  // The manual floor picker clears the selection. Keep the tracked person
  // selected when their lift or stairs cross into another storey.
  const person = state.people.find(p => p.id === followId);
  if (state.cutawayEnabled && person && Math.round(person.floor) !== state.activeFloor) {
    useGameStore.setState({ activeFloor: Math.round(person.floor), hoveredCell: null });
  }
  const pose = agentVisuals.map?.get(followId);
  if (isAgentDrawn(pose)) {
    _goal.set(pose.x, pose.y + 0.75 * (pose.bodyScale || 1), pose.z);
  } else {
    if (!person) {
      follow.missing += delta;
      if (follow.missing > 1.5) setFollow(null);
      return follow.missing <= 1.5;
    }
    _goal.set(colToWorldX(person.col), floorToWorldY(person.floor) + 0.85, rowToWorldZ(person.row));
  }
  follow.missing = 0;
  if (follow.id !== followId) {
    follow.id = followId;
    follow.age = 0;
  }
  follow.age += delta;

  // Translate target and camera together so the orbit angle is preserved.
  _shift.copy(_goal).sub(controls.target).multiplyScalar(Math.min(1, step * 1.4));
  controls.target.add(_shift);
  camera.position.add(_shift);
  // Ease in to a street-level distance during the first couple of seconds.
  if (follow.age < 2.5) {
    _offset.copy(camera.position).sub(controls.target);
    const len = _offset.length();
    _offset.setLength(len + (PEDESTRIAN_DISTANCE - len) * step);
    camera.position.copy(controls.target).add(_offset);
  }
  controls.update();
  return true;
}
