/**
 * Shares the crowd renderer's smoothed per-person transforms with Tower Life overlays and the
 * pedestrian follow camera, without React state or per-frame allocation.
 */
export interface AgentVisualPose {
  x: number;
  y: number;
  z: number;
  rotY: number;
  lastFrame: number;
  bodyScale: number;
  isSeated: boolean;
}

export const agentVisuals: { map: Map<string, AgentVisualPose> | null; frame: number } = {
  map: null,
  frame: 0,
};

/** True when the person was drawn on (about) the latest crowd frame, i.e. not culled by cutaway. */
export function isAgentDrawn(pose: AgentVisualPose | undefined): pose is AgentVisualPose {
  return Boolean(pose) && pose!.lastFrame >= agentVisuals.frame - 1;
}
