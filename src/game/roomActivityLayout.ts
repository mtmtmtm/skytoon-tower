import { FLOOR_HEIGHT, TILE_SIZE, colToWorldX, rowToWorldZ } from "./constants";
import type { Language, PersonRole, RoomInstance, RoomType, WeatherType } from "./types";

export type RoomActivityKind =
  | "office_typing"
  | "shopping_browse"
  | "dining_eat"
  | "gym_treadmill"
  | "gym_weights"
  | "pool_swim"
  | "pool_lounge"
  | "sport_basketball"
  | "arcade_gaming"
  | "kid_play"
  | "ski_carve"
  | "cinema_watch"
  | "conference_present"
  | "conference_listen"
  | "hotel_sleep"
  | "hotel_relax"
  | "home_sofa"
  | "home_cook"
  | "checkin_queue"
  | "medical_patient"
  | "medical_doctor"
  | "security_monitor"
  | "security_patrol"
  | "housekeeping_work"
  | "firefighting"
  | "toilet_sink"
  | "cathedral_pray"
  | "garden_stroll"
  | "museum_admire"
  | "stage_watch";

export interface RoomActivityPose {
  kind: RoomActivityKind;
  wx: number;
  wy: number;
  wz: number;
  rotY: number;
  bodyPitch: number;
  bodyRoll: number;
  seated: boolean;
  leftLegX: number;
  rightLegX: number;
  leftArmX: number;
  rightArmX: number;
  leftArmZ: number;
  rightArmZ: number;
  headYaw: number;
  headPitch: number;
}

interface Waypoint {
  x: number;
  z: number;
  lookYaw: number;
}

interface WaypointState {
  x: number;
  z: number;
  yaw: number;
  walking: boolean;
  walkPhase: number;
  pauseProgress: number;
  stopIndex: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return u * u * (3 - 2 * u);
}

/**
 * Natural intermittent action envelope (0 = calm rest, 1 = peak gesture).
 * Prevents continuous rhythmic sine-wave "dancing" by holding a calm resting
 * posture for most of each cycle and only gesturing smoothly during a brief window.
 */
function intermittentPulse(t: number, periodSec: number, activeFrac: number): number {
  const u = ((t / periodSec) % 1 + 1) % 1;
  if (u >= activeFrac) return 0;
  const f = u / activeFrac;
  // Smooth bell: ease up (0..0.3), hold briefly (0.3..0.65), ease down (0.65..1)
  if (f < 0.3) return smoothstep(0, 0.3, f);
  if (f < 0.65) return 1;
  return 1 - smoothstep(0.65, 1, f);
}

/**
 * Evaluates a real Walk -> Stop -> Act loop across furniture waypoints.
 * While walking, the character translates cleanly and faces their exact movement vector;
 * while stopped at a station, their feet stay 100% still and they turn smoothly to face the target.
 */
function evaluateWaypointLoop(
  waypoints: ReadonlyArray<Waypoint>,
  timeSec: number,
  walkSpeed: number,
  pauseSec: number,
): WaypointState {
  const n = waypoints.length;
  if (n === 0) {
    return { x: 0, z: 0, yaw: Math.PI, walking: false, walkPhase: 0, pauseProgress: 0, stopIndex: 0 };
  }
  if (n === 1) {
    return {
      x: waypoints[0].x,
      z: waypoints[0].z,
      yaw: waypoints[0].lookYaw,
      walking: false,
      walkPhase: 0,
      pauseProgress: ((timeSec / Math.max(1, pauseSec)) % 1 + 1) % 1,
      stopIndex: 0,
    };
  }

  // Compute segment durations (pause at waypoint i, then walk to waypoint (i+1)%n)
  const segWalk: number[] = [];
  let totalCycle = 0;
  for (let i = 0; i < n; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % n];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const wDur = Math.max(0.6, dist / Math.max(0.2, walkSpeed));
    segWalk.push(wDur);
    totalCycle += pauseSec + wDur;
  }

  let rem = ((timeSec % totalCycle) + totalCycle) % totalCycle;
  for (let i = 0; i < n; i++) {
    const cur = waypoints[i];
    const nxt = waypoints[(i + 1) % n];
    const wDur = segWalk[i];

    // Walk cleanly from cur -> nxt first, facing exact movement vector
    if (rem < wDur) {
      const f = rem / wDur;
      const moveYaw = Math.atan2(nxt.x - cur.x, nxt.z - cur.z);
      const turnT = smoothstep(0, 0.18, f);
      return {
        x: lerp(cur.x, nxt.x, f),
        z: lerp(cur.z, nxt.z, f),
        yaw: lerpAngle(cur.lookYaw, moveYaw, turnT),
        walking: true,
        walkPhase: rem * 8.2,
        pauseProgress: 0,
        stopIndex: i,
      };
    }
    rem -= wDur;

    // Then pause completely still at nxt and smoothly turn to face its furniture target
    if (rem < pauseSec) {
      const arriveYaw = Math.atan2(nxt.x - cur.x, nxt.z - cur.z);
      const turnT = smoothstep(0, 0.45, rem);
      return {
        x: nxt.x,
        z: nxt.z,
        yaw: lerpAngle(arriveYaw, nxt.lookYaw, turnT),
        walking: false,
        walkPhase: 0,
        pauseProgress: rem / Math.max(0.01, pauseSec),
        stopIndex: (i + 1) % n,
      };
    }
    rem -= pauseSec;
  }

  return {
    x: waypoints[0].x,
    z: waypoints[0].z,
    yaw: waypoints[0].lookYaw,
    walking: false,
    walkPhase: 0,
    pauseProgress: 0,
    stopIndex: 0,
  };
}

function activity(
  type: RoomType,
  slot: number,
  time: number,
  personRole?: PersonRole,
): RoomActivityKind {
  // Staff roles ALWAYS perform their actual job inside any room (never sleep in hotel beds or eat/shop on duty!)
  if (personRole === "firefighter") {
    return type === "security" ? "security_monitor" : "firefighting";
  }
  if (personRole === "housekeeper" || personRole === "cleaner") {
    return "housekeeping_work";
  }
  if (personRole === "security_guard") {
    return type === "security" ? "security_monitor" : "security_patrol";
  }

  const dayMinute = ((time % 1440) + 1440) % 1440;
  switch (type) {
    case "commercial":
      return "office_typing";
    case "mall":
      return "shopping_browse";
    case "foodcourt":
    case "hotel_restaurant":
      return "dining_eat";
    case "gym":
      return slot % 2 === 0 ? "gym_treadmill" : "gym_weights";
    case "pool":
      return slot < 4 ? "pool_swim" : "pool_lounge";
    case "sport_center":
      return "sport_basketball";
    case "arcade":
      return "arcade_gaming";
    case "kid_center":
      return "kid_play";
    case "ski":
      return "ski_carve";
    case "cinema":
      return "cinema_watch";
    case "conference":
      return slot === 0 ? "conference_present" : "conference_listen";
    case "hotel":
    case "hotel_single":
      return dayMinute >= 1290 || dayMinute < 420 ? "hotel_sleep" : "hotel_relax";
    case "residential":
      return slot % 2 === 0 ? "home_sofa" : "home_cook";
    case "hotel_counter":
      return "checkin_queue";
    case "medical":
      return slot === 0 ? "medical_patient" : "medical_doctor";
    case "security":
      return "security_monitor";
    case "housekeeping":
      return "housekeeping_work";
    case "toilet":
      return "toilet_sink";
    case "cathedral":
      return "cathedral_pray";
    case "museum":
      return "museum_admire";
    case "stage":
      return "stage_watch";
    default:
      return "garden_stroll";
  }
}

/**
 * Computes a grounded, furniture-aligned activity pose in room-local space
 * and transforms it into world coordinates oriented by `room.facing`.
 */
export function computeRoomActivityPose(
  room: RoomInstance,
  slotIndex: number,
  totalInRoom: number,
  elapsedSec: number,
  phaseSeed: number,
  timeMinutes: number,
  personRole?: PersonRole,
  bodyScale?: number,
  weather?: WeatherType,
): RoomActivityPose {
  const slot = Math.max(0, Math.floor(slotIndex));
  const count = Math.max(1, Math.floor(totalInRoom), slot + 1);
  const angle =
    room.facing === "e"
      ? Math.PI / 2
      : room.facing === "n"
        ? Math.PI
        : room.facing === "w"
          ? -Math.PI / 2
          : 0;
  const ew = room.facing === "e" || room.facing === "w";
  const w = (ew ? room.depth : room.width) * TILE_SIZE;
  const d = (ew ? room.width : room.depth) * TILE_SIZE;
  const innerW = Math.max(1.2, w - 0.3);
  const innerD = Math.max(1.2, d - 0.3);
  const styleIdx = ((room.variant % 4) + 4) % 4;

  const kind = activity(room.type, slot, timeMinutes, personRole);
  const t = elapsedSec;
  const phase = t + phaseSeed;
  const dayMinute = ((timeMinutes % 1440) + 1440) % 1440;

  // Deterministic fallback grid for overflow occupants beyond primary furniture slots
  const columns = Math.ceil(Math.sqrt((count * w) / d));
  const rows = Math.ceil(count / columns);
  let x = (((slot % columns) + 0.5) / columns - 0.5) * innerW * 0.68;
  let z = ((Math.floor(slot / columns) + 0.5) / rows - 0.5) * innerD * 0.68;
  let yaw = Math.PI; // -Z (facing back wall)
  let y = 0.12; // Floor slab surface
  let pitch = 0;
  let roll = 0;
  let seated = false;
  let ll = 0;
  let rl = 0;
  let la = 0;
  let ra = 0;
  let laz = 0;
  let raz = 0;
  let hy = 0;
  let hp = 0;

  const applyWalkStride = (walkPhase: number, amp = 0.52) => {
    const s = Math.sin(walkPhase);
    ll = s * amp;
    rl = -ll;
    la = -s * (amp * 0.62);
    ra = -la;
    y = 0.12 + Math.abs(s) * 0.018;
  };

  switch (kind) {
    case "office_typing": {
      // Exact match to getCommercialWorkstations(innerW, innerD) in CartoonMaterials.ts
      const colFrac = [-0.28, 0, 0.28][slot % 3];
      const rowIdx = Math.floor(slot / 3) % 2;
      const deskZ = (rowIdx === 0 ? -0.26 : 0.12) * innerD;
      const extraLayer = Math.floor(slot / 6);
      x = colFrac * innerW + (extraLayer > 0 ? (extraLayer % 2 ? 0.18 : -0.18) : 0);
      z = deskZ + 0.42;
      yaw = Math.PI; // Facing -Z toward computer monitor
      seated = true;
      y = 0.30;
      // Natural typing bursts: 65% steady focused typing with subtle micro-taps, 35% pausing to read screen
      const burst = intermittentPulse(phase, 4.6, 0.68);
      const tap = Math.sin(phase * 13) * 0.045 * burst;
      la = -0.88 + tap;
      ra = -0.88 - tap;
      // Subtle head glance between screen and notes
      hy = Math.sin(phase * 0.35) * 0.09;
      hp = 0.06;
      // Mid-afternoon stretch (around 15:00) — arms lift, torso stays upright
      if (dayMinute >= 880 && dayMinute <= 940) {
        const stretch = intermittentPulse(phase + 1.1, 8.2, 0.26);
        la = (-0.88 + tap) * (1 - stretch) + -1.65 * stretch;
        ra = (-0.88 - tap) * (1 - stretch) + -1.6 * stretch;
        hp = 0.06 * (1 - stretch) + -0.18 * stretch;
        hy *= 1 - stretch;
      } else if (dayMinute >= 1080) {
        // After 18:00, a slight forward slump. bodyRoll stays 0 so desks never sway.
        pitch = 0.1;
        hp += 0.08;
        la += 0.16;
        ra += 0.16;
      }
      break;
    }

    case "shopping_browse": {
      // Real Walk -> Stop -> Inspect loop across Mall rack, counter, and showcase
      const stops: Waypoint[] = [
        { x: innerW * 0.22, z: innerD * 0.04, lookYaw: Math.PI }, // Inspect right display rack
        { x: -innerW * 0.22, z: innerD * 0.06, lookYaw: Math.PI }, // At checkout counter
        { x: innerW * 0.04, z: innerD * 0.24, lookYaw: -Math.PI * 0.65 }, // Center showcase
        { x: -innerW * 0.28, z: innerD * 0.22, lookYaw: Math.PI * 0.75 }, // Left aisle
      ];
      // Rotate starting stop per slot so shoppers visit different spots without clumping
      const rotated = stops.map((_, idx) => stops[(idx + slot) % stops.length]);
      const ws = evaluateWaypointLoop(rotated, t + slot * 2.7 + phaseSeed * 0.6, 0.72, 3.6);
      x = ws.x;
      z = ws.z;
      yaw = ws.yaw;
      if (ws.walking) {
        applyWalkStride(ws.walkPhase, 0.44);
        // Carry shopping bag steadily in left hand while walking
        la = -0.14;
      } else {
        // Feet planted STILL! Calmly examine shelf item with right hand once per stop
        const reach = smoothstep(0.18, 0.38, ws.pauseProgress) * (1 - smoothstep(0.72, 0.9, ws.pauseProgress));
        la = -0.14;
        ra = -0.12 - reach * 0.72;
        hy = Math.sin(ws.pauseProgress * Math.PI * 2) * 0.16 * reach;
        hp = 0.05 * reach;
      }
      break;
    }

    case "dining_eat": {
      // Variant-aware exact seating matching FoodcourtInterior & RestaurantInterior
      interface Seat {
        x: number;
        z: number;
        yaw: number;
      }
      let seats: Seat[];
      if (room.type === "foodcourt") {
        if (styleIdx === 0) {
          // Burger Diner: red booths at ±0.27*W, 0.12*D + counter stools at -D/2+1.05
          seats = [
            { x: -innerW * 0.27, z: innerD * 0.12 + 0.5, yaw: Math.PI },
            { x: innerW * 0.27, z: innerD * 0.12 + 0.5, yaw: Math.PI },
            { x: -innerW * 0.27, z: innerD * 0.12 - 0.5, yaw: 0 },
            { x: innerW * 0.27, z: innerD * 0.12 - 0.5, yaw: 0 },
            { x: -0.6, z: -innerD / 2 + 1.05, yaw: Math.PI },
            { x: 0.6, z: -innerD / 2 + 1.05, yaw: Math.PI },
          ];
        } else if (styleIdx === 1) {
          // Ramen Bar: 4 counter stools facing -Z
          seats = [-0.9, -0.3, 0.3, 0.9].map((sx) => ({
            x: clamp(sx, -innerW * 0.36, innerW * 0.36),
            z: innerD * 0.1,
            yaw: Math.PI,
          }));
        } else if (styleIdx === 2) {
          // Bakery Café: 2 round café tables with left & right chairs facing inward
          seats = [
            { x: -innerW * 0.22 - 0.58, z: innerD * 0.16, yaw: Math.PI / 2 },
            { x: -innerW * 0.22 + 0.58, z: innerD * 0.16, yaw: -Math.PI / 2 },
            { x: innerW * 0.22 - 0.58, z: innerD * 0.16, yaw: Math.PI / 2 },
            { x: innerW * 0.22 + 0.58, z: innerD * 0.16, yaw: -Math.PI / 2 },
          ];
        } else {
          // Taco Plaza: high-top stools
          seats = [
            { x: -innerW * 0.24 + 0.45, z: innerD * 0.2, yaw: -Math.PI / 2 },
            { x: innerW * 0.24 + 0.45, z: innerD * 0.2, yaw: -Math.PI / 2 },
            { x: -innerW * 0.24 - 0.45, z: innerD * 0.2, yaw: Math.PI / 2 },
            { x: innerW * 0.24 - 0.45, z: innerD * 0.2, yaw: Math.PI / 2 },
          ];
        }
      } else {
        // Hotel Restaurant (3x2)
        if (styleIdx === 0) {
          // French Bistro: 5 round cloth tables
          seats = [
            { x: -innerW * 0.28, z: -innerD * 0.02 + 0.56, yaw: Math.PI },
            { x: 0, z: -innerD * 0.02 + 0.56, yaw: Math.PI },
            { x: innerW * 0.28, z: -innerD * 0.02 + 0.56, yaw: Math.PI },
            { x: -innerW * 0.14, z: innerD * 0.24 + 0.54, yaw: Math.PI },
            { x: innerW * 0.16, z: innerD * 0.24 + 0.54, yaw: Math.PI },
            { x: -innerW * 0.28, z: -innerD * 0.02 - 0.56, yaw: 0 },
            { x: 0, z: -innerD * 0.02 - 0.56, yaw: 0 },
            { x: innerW * 0.28, z: -innerD * 0.02 - 0.56, yaw: 0 },
          ];
        } else if (styleIdx === 1) {
          // Teppanyaki Lounge: 6 stools around center grill
          seats = [
            { x: -0.9, z: innerD * 0.3, yaw: Math.PI },
            { x: 0, z: innerD * 0.3, yaw: Math.PI },
            { x: 0.9, z: innerD * 0.3, yaw: Math.PI },
            { x: -0.9, z: -innerD * 0.3, yaw: 0 },
            { x: 0, z: -innerD * 0.3, yaw: 0 },
            { x: 0.9, z: -innerD * 0.3, yaw: 0 },
          ];
        } else if (styleIdx === 2) {
          // Brick-Oven Trattoria: 3 tables with left/right chairs
          seats = [
            { x: -innerW * 0.18 - 0.6, z: innerD * 0.18, yaw: Math.PI / 2 },
            { x: -innerW * 0.18 + 0.6, z: innerD * 0.18, yaw: -Math.PI / 2 },
            { x: innerW * 0.08 - 0.6, z: innerD * 0.05, yaw: Math.PI / 2 },
            { x: innerW * 0.08 + 0.6, z: innerD * 0.05, yaw: -Math.PI / 2 },
            { x: innerW * 0.32 - 0.6, z: innerD * 0.24, yaw: Math.PI / 2 },
            { x: innerW * 0.32 + 0.6, z: innerD * 0.24, yaw: -Math.PI / 2 },
          ];
        } else {
          // Modern Sky Steakhouse: 2 curved booths
          seats = [
            { x: -innerW * 0.24 - 0.42, z: innerD * 0.12 - 0.18, yaw: Math.PI * 0.22 },
            { x: -innerW * 0.24 + 0.42, z: innerD * 0.12 - 0.18, yaw: -Math.PI * 0.22 },
            { x: innerW * 0.24 - 0.42, z: innerD * 0.12 - 0.18, yaw: Math.PI * 0.22 },
            { x: innerW * 0.24 + 0.42, z: innerD * 0.12 - 0.18, yaw: -Math.PI * 0.22 },
            { x: -innerW * 0.24, z: innerD * 0.12 - 0.34, yaw: 0 },
            { x: innerW * 0.24, z: innerD * 0.12 - 0.34, yaw: 0 },
          ];
        }
      }
      const seat = seats[slot % seats.length];
      x = seat.x;
      z = seat.z;
      yaw = seat.yaw;
      seated = true;
      y = 0.30;
      // Calm dining: hands resting at the table, raising a fork/cup on a short beat.
      // Rainy weather slows the sip and lets café guests linger a little longer.
      const rainyLinger = weather === "rainy";
      const bite = intermittentPulse(phase, rainyLinger ? 6.6 : 4.4, rainyLinger ? 0.46 : 0.32);
      if (rainyLinger) {
        la = -0.62;
        ra = -0.55 - bite * 0.62;
        hp = 0.02 - bite * 0.1;
        hy = Math.sin(phase * 0.18) * 0.18;
        pitch = 0.035;
      } else {
        la = -0.78;
        ra = -0.76 - bite * 0.46;
        hp = 0.06 - bite * 0.08;
        hy = Math.sin(phase * 0.32) * 0.12;
      }
      break;
    }

    case "gym_treadmill": {
      // Exact twin treadmill belt positions in RoomModels.tsx (x = -0.24*innerW, +0.08*innerW; z = -0.14*innerD + 0.14)
      const treadIdx = Math.floor(slot / 2) % 2;
      x = (treadIdx === 0 ? -0.24 : 0.08) * innerW;
      z = -innerD * 0.14 + 0.16;
      yaw = Math.PI; // Facing -Z toward the green console
      // Steady realistic running stride on the elevated belt deck
      const stride = Math.sin(phase * 9.5);
      ll = stride * 0.68;
      rl = -ll;
      la = -0.75 - stride * 0.42;
      ra = -0.75 + stride * 0.42;
      pitch = 0.08; // Slight forward athletic lean
      y = 0.27 + Math.abs(stride) * 0.032;
      hp = -0.04;
      break;
    }

    case "gym_weights": {
      // Standing firmly on the teal fitness mat / beside the dumbbell rack, holding twin dumbbells!
      const weightSpots = [
        { x: -innerW * 0.14, z: innerD * 0.26, yaw: Math.PI },
        { x: innerW * 0.12, z: innerD * 0.26, yaw: Math.PI },
        { x: innerW * 0.18, z: -innerD * 0.02, yaw: Math.PI / 2 },
      ];
      const spot = weightSpots[Math.floor(slot / 2) % weightSpots.length];
      x = spot.x;
      z = spot.z;
      yaw = spot.yaw;
      // Feet 100% STILL! Controlled bicep curls with a natural pause between reps
      const rep = intermittentPulse(phase, 3.2, 0.62);
      la = -0.25 - rep * 1.15;
      ra = -0.25 - rep * 1.15;
      hp = 0.04 * rep;
      break;
    }

    case "pool_swim": {
      // Exact turquoise water bounds in RoomModels.tsx: center x = -0.08*innerW, width = 0.60*innerW, depth = 0.66*innerD
      const minX = -0.08 * innerW - innerW * 0.25;
      const maxX = -0.08 * innerW + innerW * 0.25;
      const laneOffsets = [-0.21, -0.09, 0.09, 0.21];
      const laneZ = laneOffsets[slot % laneOffsets.length] * innerD;
      // Smooth back-and-forth linear lap (triangle wave with gentle turn pause at each pool wall)
      const lapPeriod = 9.0;
      const u = ((t / lapPeriod + slot * 0.23 + phaseSeed * 0.07) % 1 + 1) % 1;
      const goingRight = u < 0.5;
      const seg = goingRight ? u * 2 : (u - 0.5) * 2;
      const glide = smoothstep(0.04, 0.96, seg);
      x = goingRight ? lerp(minX, maxX, glide) : lerp(maxX, minX, glide);
      z = laneZ;
      yaw = goingRight ? Math.PI / 2 : -Math.PI / 2;
      pitch = Math.PI / 2 - 0.1; // Horizontal prone freestyle posture
      y = 0.26;
      const stroke = t * 5.2 + phaseSeed;
      la = stroke;
      ra = stroke + Math.PI;
      ll = Math.sin(t * 11 + phaseSeed) * 0.28;
      rl = -ll;
      hy = Math.sin(stroke * 0.5) * 0.22;
      break;
    }

    case "pool_lounge": {
      // Exact yellow poolside deck chairs in RoomModels.tsx: x = +0.36*innerW, z = ±0.20*innerD
      const loungerZ = (slot % 2 === 0 ? -0.2 : 0.2) * innerD;
      x = innerW * 0.36;
      z = loungerZ;
      yaw = -Math.PI / 2; // Facing -X toward the sparkling pool
      seated = true;
      y = 0.30;
      pitch = -0.18; // Relaxed recline on sun lounger
      la = -0.15;
      ra = -0.15;
      hy = Math.sin(phase * 0.25) * 0.18;
      break;
    }

    case "sport_basketball": {
      // Real court movement -> stop facing actual hoop (±0.4*innerW, 0) -> dribble & periodic jump shot!
      const courtLoops: ReadonlyArray<ReadonlyArray<Waypoint>> = [
        [
          { x: -innerW * 0.16, z: innerD * 0.16, lookYaw: -Math.PI / 2 },
          { x: -innerW * 0.24, z: -innerD * 0.08, lookYaw: -Math.PI / 2 },
          { x: innerW * 0.06, z: innerD * 0.14, lookYaw: Math.PI / 2 },
        ],
        [
          { x: innerW * 0.18, z: -innerD * 0.12, lookYaw: Math.PI / 2 },
          { x: innerW * 0.24, z: innerD * 0.12, lookYaw: Math.PI / 2 },
          { x: -innerW * 0.06, z: -innerD * 0.16, lookYaw: -Math.PI / 2 },
        ],
        [
          { x: 0, z: innerD * 0.22, lookYaw: Math.PI / 2 },
          { x: innerW * 0.16, z: 0.04, lookYaw: Math.PI / 2 },
          { x: -innerW * 0.14, z: 0.04, lookYaw: -Math.PI / 2 },
        ],
      ];
      const loop = courtLoops[slot % courtLoops.length];
      const ws = evaluateWaypointLoop(loop, t + slot * 1.9 + phaseSeed * 0.5, 1.35, 2.8);
      x = ws.x;
      z = ws.z;
      yaw = ws.yaw;
      if (ws.walking) {
        applyWalkStride(ws.walkPhase * 1.15, 0.58);
        // Dribble arm while jogging
        ra = -0.55 - Math.abs(Math.sin(ws.walkPhase * 0.9)) * 0.32;
      } else {
        // Stopped at shooting spot: dribble for first half, then clean jump shot toward hoop!
        const p = ws.pauseProgress;
        if (p < 0.58) {
          // Grounded calm dribbling
          la = -0.35;
          ra = -0.45 - Math.abs(Math.sin(p * Math.PI * 5)) * 0.35;
        } else if (p < 0.85) {
          // Clean jump shot arc!
          const jumpT = (p - 0.58) / 0.27;
          const arc = Math.sin(jumpT * Math.PI);
          y = 0.12 + arc * 0.34;
          la = -0.9 - arc * 1.35;
          ra = -0.9 - arc * 1.45;
          hp = -0.22 * arc;
        } else {
          // Land & follow-through calmly
          la = -0.35;
          ra = -0.55;
        }
      }
      break;
    }

    case "arcade_gaming": {
      // Exact 3 back-wall arcade cabinets (-0.28, 0, +0.28 * innerW at z = -0.28*innerD) + Pink Claw Machine (+0.28*W, +0.20*D)
      const stations = [
        { x: -innerW * 0.28, z: -innerD * 0.28 + 0.62, yaw: Math.PI },
        { x: 0, z: -innerD * 0.28 + 0.62, yaw: Math.PI },
        { x: innerW * 0.28, z: -innerD * 0.28 + 0.62, yaw: Math.PI },
        { x: innerW * 0.28 - 0.64, z: innerD * 0.2, yaw: Math.PI / 2 },
        { x: -innerW * 0.26, z: innerD * 0.22 + 0.52, yaw: Math.PI },
      ];
      const st = stations[slot % stations.length];
      x = st.x;
      z = st.z;
      yaw = st.yaw;
      // Feet planted STILL! Hands focused on joystick & buttons with tight realistic micro-taps
      const microTap = Math.sin(phase * 14) * 0.06;
      la = -0.84 + microTap;
      ra = -0.84 - microTap;
      pitch = 0.07; // Leaning slightly into the arcade screen
      hp = -0.05;
      break;
    }

    case "kid_play": {
      // Slot 0/3: seated inside the Rainbow Ball Pit (-0.20*W, -0.14*D); Slot 1/2: walking & pausing between play mats
      if (slot % 3 === 0) {
        const offset = slot === 0 ? -0.24 : 0.24;
        x = -innerW * 0.2 + offset;
        z = -innerD * 0.14 + (slot === 0 ? 0.1 : -0.1);
        yaw = slot === 0 ? Math.PI * 0.35 : -Math.PI * 0.65;
        seated = true;
        y = 0.32;
        const toss = intermittentPulse(phase, 3.0, 0.38);
        la = -0.55 - toss * 0.35;
        ra = -0.55 - toss * 0.55;
        hy = Math.sin(phase * 0.5) * 0.22;
      } else {
        const kidStops: Waypoint[] = [
          { x: innerW * 0.2, z: -innerD * 0.12, lookYaw: -Math.PI / 2 }, // Pink mat / slide area
          { x: innerW * 0.14, z: innerD * 0.2, lookYaw: Math.PI }, // Green play mat
          { x: -innerW * 0.16, z: innerD * 0.22, lookYaw: Math.PI }, // Near ball pit edge
        ];
        const rotated = kidStops.map((_, i) => kidStops[(i + slot) % kidStops.length]);
        const ws = evaluateWaypointLoop(rotated, t + slot * 2.1 + phaseSeed * 0.5, 0.95, 2.8);
        x = ws.x;
        z = ws.z;
        yaw = ws.yaw;
        if (ws.walking) {
          applyWalkStride(ws.walkPhase * 1.1, 0.48);
        } else {
          // Kneeling/leaning slightly to play with blocks calmly (feet STILL!)
          const stack = intermittentPulse(phase, 2.8, 0.45);
          pitch = 0.14;
          la = -0.6 - stack * 0.25;
          ra = -0.6 - stack * 0.3;
          hp = 0.18;
        }
      }
      break;
    }

    case "ski_carve": {
      // Exact match to SkiInterior in RoomModels.tsx:
      // High start hut on LEFT (x0 = -innerW/2 + 0.15), descending to RIGHT (x0 + run)!
      const run = innerW * 0.72;
      const x0 = -innerW / 2 + 0.15;
      const slopeD = innerD * 0.62;
      const slopeZ = -innerD / 2 + 0.15 + slopeD / 2;
      // Use standard 2-story height so skiers stay right on the snow wedge surface
      const approxH = FLOOR_HEIGHT * 2 - 0.16;
      const rise = Math.max(1.2, approxH * 0.72);
      const surfaceY = (sx: number) => 0.12 + rise * clamp(1 - (sx - x0) / run, 0, 1);

      const cycle = ((t * 0.22 + slot / Math.max(2, count) + phaseSeed * 0.05) % 1 + 1) % 1;
      const downhill = cycle < 0.76;
      if (downhill) {
        const u = cycle / 0.76;
        const sx = x0 + 0.45 + u * (run - 0.75);
        const carveWave = Math.sin(u * Math.PI * 3.5 + slot * 1.1);
        const sz = slopeZ + carveWave * (slopeD * 0.26);
        const dzDu = Math.cos(u * Math.PI * 3.5 + slot * 1.1) * 0.36;
        x = sx;
        z = sz;
        y = surfaceY(sx) + 0.04;
        yaw = Math.PI / 2 - dzDu; // Facing downhill (+X) turned into each carve
        pitch = 0.26; // Athletic downhill ski tuck
        roll = -dzDu * 0.55; // Genuine ski edge banking!
        la = -0.58;
        ra = -0.58;
        laz = 0.16;
        raz = -0.16;
      } else {
        // Calm ride up the back tow-rope side rail (from bottom right back up to start hut!)
        const u = (cycle - 0.76) / 0.24;
        const sx = x0 + run - 0.3 - u * (run - 0.75);
        x = sx;
        z = slopeZ - slopeD * 0.36;
        y = surfaceY(sx) + 0.04;
        yaw = -Math.PI / 2; // Facing uphill (-X)
        pitch = -0.12;
        la = -0.7; // Holding tow bar
        ra = -0.7;
      }
      break;
    }

    case "cinema_watch": {
      // Exact 12 stepped red velvet seats in RoomModels.tsx
      const tier = Math.floor(slot / 6) % 2;
      const side = Math.floor((slot % 6) / 3) === 0 ? -1 : 1;
      const seatOffset = [-0.64, 0, 0.64][slot % 3];
      x = side * (innerW * 0.28) + seatOffset;
      z = -0.15 + tier * 0.86;
      yaw = Math.PI; // Facing -Z straight at the widescreen!
      seated = true;
      const riserH = 0.16 + tier * 0.2;
      y = 0.12 + riserH + 0.2;
      // Still & absorbed in the movie; slow occasional scoop of popcorn once every ~5.8s
      const scoop = intermittentPulse(phase, 5.8, 0.24);
      la = -0.32; // Resting on popcorn tub in lap
      ra = -0.38 - scoop * 0.78;
      hp = -0.06; // Looking slightly up at the big screen
      break;
    }

    case "conference_present": {
      // Standing calmly behind the speaker podium on the left (-0.34*innerW, z = 0) facing the boardroom (+X)
      x = -innerW * 0.34 + 0.34;
      z = 0;
      yaw = Math.PI / 2; // Facing +X toward the seated attendees
      // Feet completely STILL! Calm intermittent gesture toward screen/slide every ~4.5s
      const gesture = intermittentPulse(phase, 4.5, 0.38);
      la = -0.68; // Holding tablet/notes steady
      ra = -0.25 - gesture * 0.85;
      hy = Math.sin(phase * 0.4) * 0.22; // Scanning across the room calmly
      break;
    }

    case "conference_listen": {
      // Exact 6 blue chairs around the conference table in RoomModels.tsx ([-0.18, 0.06, 0.30]*innerW, ±0.30*innerD)
      const listenIdx = Math.max(0, slot - 1);
      const colFrac = [-0.18, 0.06, 0.3][listenIdx % 3];
      const topSide = Math.floor(listenIdx / 3) % 2 === 0;
      x = innerW * colFrac;
      z = topSide ? -innerD * 0.3 : innerD * 0.3;
      // Face toward the table & slightly angled toward the presenter on -X
      yaw = topSide ? -0.35 : Math.PI + 0.35;
      seated = true;
      y = 0.32;
      // Attentive & calm: occasional slow nod or brief note jot
      const note = intermittentPulse(phase, 5.2, 0.35);
      la = -0.78;
      ra = -0.82 + Math.sin(phase * 9) * 0.04 * note;
      hp = 0.05 + intermittentPulse(phase + 1.5, 6.0, 0.18) * 0.1;
      break;
    }

    case "hotel_sleep": {
      if (room.type === "hotel_single") {
        // Single Hotel bed in RoomModels.tsx: center (-0.16*W, -0.05), headboard on -X, pillow at -0.44
        // Body rotates backward (-PI/2 around local X), so local -Z points toward head -> yaw = +PI/2 puts head on -X pillow!
        x = -innerW * 0.16 + 0.42;
        z = -0.05 + (slot === 0 ? 0 : slot % 2 === 1 ? 0.24 : -0.24);
        yaw = Math.PI / 2;
        pitch = -Math.PI / 2;
        y = 0.49 + Math.sin(phase * 0.9) * 0.006;
      } else {
        // Double Hotel twin beds in RoomModels.tsx: x = ±0.24*W, z = -0.10*D, pillows at z - 0.60
        // yaw = 0 puts local -Z toward the pillow at -Z!
        const bedSide = slot % 2 === 0 ? -1 : 1;
        const pillowSide = Math.floor(slot / 2) % 2 === 0 ? -0.24 : 0.24;
        x = bedSide * innerW * 0.24 + pillowSide;
        z = -innerD * 0.1 + 0.38;
        yaw = 0;
        pitch = -Math.PI / 2;
        y = 0.53 + Math.sin(phase * 0.9) * 0.006;
      }
      // Completely peaceful sleep — arms resting quietly at sides
      la = 0.05;
      ra = 0.05;
      break;
    }

    case "hotel_relax": {
      if (room.type === "hotel_single") {
        // Seated calmly on the front edge of the single bed (or standing by nightstand for overflow)
        const singleSpots = [
          { x: -innerW * 0.16 + 0.08, z: 0.36, yaw: 0, seat: true },
          { x: innerW * 0.22, z: 0.24, yaw: -Math.PI / 2, seat: false },
          { x: -innerW * 0.28, z: 0.42, yaw: 0.2, seat: false },
        ];
        const sp = singleSpots[slot % singleSpots.length];
        x = sp.x;
        z = sp.z;
        yaw = sp.yaw;
        seated = sp.seat;
        y = seated ? 0.34 : 0.12;
      } else {
        // Seated calmly at the foot/side of the double beds or checking suitcase
        const spots = [
          { x: -innerW * 0.24, z: innerD * 0.18, yaw: 0 },
          { x: innerW * 0.24, z: innerD * 0.18, yaw: 0 },
          { x: -innerW * 0.24, z: -innerD * 0.1 + 0.56, yaw: 0 },
          { x: innerW * 0.24, z: -innerD * 0.1 + 0.56, yaw: 0 },
        ];
        const sp = spots[slot % spots.length];
        x = sp.x;
        z = sp.z;
        yaw = sp.yaw;
        seated = true;
        y = 0.34;
      }
      // Relaxed, completely still posture (no swaying/dancing!)
      la = -0.22;
      ra = -0.22;
      hy = Math.sin(phase * 0.28) * 0.14;
      break;
    }

    case "home_sofa": {
      // Exact living-room sofa spots across ResidentialInterior variants (left half of condo)
      const sofaX = styleIdx === 2 ? -innerW * 0.12 : -innerW * 0.2;
      const sofaZ = styleIdx === 3 ? innerD * 0.26 : -innerD * 0.12;
      const sofaYaw = styleIdx === 3 ? Math.PI : 0;
      const seatShift = ((Math.floor(slot / 2) % 3) - 1) * 0.42;
      x = sofaX + seatShift;
      z = sofaZ;
      yaw = sofaYaw;
      seated = true;
      y = styleIdx === 2 ? 0.24 : 0.30;
      // Calm relaxing on sofa; occasional slow tea sip every ~6s
      const sip = intermittentPulse(phase, 6.2, 0.22);
      la = -0.2;
      ra = -0.35 - sip * 0.72;
      hy = Math.sin(phase * 0.25) * 0.12;
      break;
    }

    case "home_cook": {
      // Calm Walk -> Stop -> Tidy/Prepare loop inside the condo living/bedroom area
      const condoStops: Waypoint[] = [
        { x: innerW * 0.04, z: -innerD * 0.22, lookYaw: Math.PI }, // Console / kitchenette counter
        { x: -innerW * 0.06, z: innerD * 0.24, lookYaw: Math.PI }, // Coffee table
        { x: innerW * 0.26, z: innerD * 0.24, lookYaw: Math.PI * 0.75 }, // Near plant / bedside
      ];
      const rotated = condoStops.map((_, i) => condoStops[(i + slot) % condoStops.length]);
      const ws = evaluateWaypointLoop(rotated, t + slot * 2.4 + phaseSeed * 0.5, 0.65, 4.2);
      x = ws.x;
      z = ws.z;
      yaw = ws.yaw;
      if (ws.walking) {
        applyWalkStride(ws.walkPhase, 0.4);
      } else {
        // Feet STILL! Calm subtle hand activity at counter/table
        const prep = intermittentPulse(phase, 3.8, 0.45);
        la = -0.45 - prep * 0.18;
        ra = -0.48 - prep * 0.22;
        hp = 0.08 * prep;
      }
      break;
    }

    case "checkin_queue": {
      // Neat reception line in front of the Hotel Counter walnut desk (z = -0.22, desk front at +0.10)
      const qx = [-0.26, 0, 0.26, -0.14, 0.14][slot % 5] * innerW;
      const qz = slot < 3 ? 0.36 : 0.68;
      x = qx;
      z = Math.min(innerD * 0.38, qz);
      yaw = Math.PI; // Facing -Z straight at the concierge receptionist!
      // Patiently standing STILL; occasional polite nod / handing ID
      const nod = intermittentPulse(phase, 4.8, 0.25);
      la = -0.1;
      ra = -0.18 - nod * 0.42;
      hp = nod * 0.12;
      break;
    }

    case "medical_patient": {
      // Exact white exam bed in RoomModels.tsx: center x = -0.22*innerW, z = -0.10*innerD, pillow at z - 0.68
      x = -innerW * 0.22;
      z = -innerD * 0.1 + 0.36;
      yaw = 0; // Local -Z points toward pillow!
      pitch = -Math.PI / 2;
      y = 0.61 + Math.sin(phase * 0.85) * 0.005;
      la = 0.04;
      ra = 0.04;
      break;
    }

    case "medical_doctor": {
      // Standing calmly right beside the exam bed facing the patient & ECG monitor!
      const docSpots = [
        { x: innerW * 0.02, z: -innerD * 0.08, yaw: -Math.PI / 2 },
        { x: innerW * 0.18, z: innerD * 0.14, yaw: -Math.PI * 0.65 },
      ];
      const sp = docSpots[(slot - 1) % docSpots.length];
      x = sp.x;
      z = sp.z;
      yaw = sp.yaw;
      // Feet STILL! Holding medical clipboard in left hand, writing calm notes intermittently
      const write = intermittentPulse(phase, 4.2, 0.48);
      la = -0.82;
      ra = -0.78 + Math.sin(phase * 8) * 0.06 * write;
      hp = 0.16;
      break;
    }

    case "security_monitor": {
      // Exact blue operator chair in RoomModels.tsx (x = 0, z = +0.18*innerD) facing the 3 CCTV screens (-Z)
      const secSpots = [
        { x: 0, z: innerD * 0.18, seated: true, yaw: Math.PI },
        { x: -innerW * 0.22, z: innerD * 0.22, seated: false, yaw: Math.PI },
        { x: innerW * 0.22, z: innerD * 0.22, seated: false, yaw: Math.PI },
      ];
      const sp = secSpots[slot % secSpots.length];
      x = sp.x;
      z = sp.z;
      yaw = sp.yaw;
      seated = sp.seated;
      y = seated ? 0.32 : 0.12;
      // Calmly monitoring the 3 CCTV screens left -> center -> right (ZERO body sway!)
      la = seated ? -0.82 : -0.18;
      ra = seated ? -0.82 : -0.18;
      const scanStep = Math.floor(((phase / 3.2) % 3 + 3) % 3) - 1; // -1, 0, +1
      hy = scanStep * 0.26;
      hp = -0.08;
      break;
    }

    case "security_patrol": {
      // Security Guard patrolling a room calmly: walk -> stop -> scan room observantly
      const patrolStops: Waypoint[] = [
        { x: -innerW * 0.22, z: innerD * 0.18, lookYaw: Math.PI },
        { x: innerW * 0.22, z: innerD * 0.18, lookYaw: Math.PI },
        { x: 0, z: -innerD * 0.08, lookYaw: 0 },
      ];
      const rotated = patrolStops.map((_, i) => patrolStops[(i + slot) % patrolStops.length]);
      const ws = evaluateWaypointLoop(rotated, t + slot * 2.5 + phaseSeed * 0.5, 0.72, 3.8);
      x = ws.x;
      z = ws.z;
      yaw = ws.yaw;
      if (ws.walking) {
        applyWalkStride(ws.walkPhase, 0.42);
      } else {
        la = -0.15;
        ra = -0.15;
        hy = Math.sin(ws.pauseProgress * Math.PI * 2) * 0.34;
      }
      break;
    }

    case "firefighting": {
      // Firefighter braced upright facing the center of the room, aiming extinguisher steadily with calm sweep
      const fireSpots = [
        { x: 0, z: innerD * 0.24, yaw: Math.PI },
        { x: -innerW * 0.22, z: innerD * 0.2, yaw: Math.PI * 0.85 },
        { x: innerW * 0.22, z: innerD * 0.2, yaw: -Math.PI * 0.85 },
      ];
      const sp = fireSpots[slot % fireSpots.length];
      x = sp.x;
      z = sp.z;
      yaw = sp.yaw;
      pitch = 0.1; // Braced firefighting stance (feet STILL!)
      const sweep = Math.sin(phase * 2.8) * 0.16;
      la = -0.82;
      ra = -0.92;
      hy = sweep;
      break;
    }

    case "housekeeping_work": {
      // Real Walk -> Stop -> Clean/Tidy loop: inside hotel rooms, walks beside the beds (never sleeps in bed!),
      // inside housekeeping offices, cycles between towel shelf, laundry hamper, and service cart.
      const hkStops: Waypoint[] =
        room.type === "hotel_single"
          ? [
              { x: innerW * 0.18, z: innerD * 0.26, lookYaw: -Math.PI * 0.75 }, // Beside single bed
              { x: -innerW * 0.06, z: innerD * 0.34, lookYaw: Math.PI }, // Foot of single bed
              { x: innerW * 0.24, z: -innerD * 0.04, lookYaw: -Math.PI / 2 }, // Near nightstand
            ]
          : room.type === "hotel"
            ? [
                { x: 0, z: innerD * 0.16, lookYaw: -Math.PI / 2 }, // Center aisle facing left bed
                { x: 0, z: -innerD * 0.04, lookYaw: Math.PI / 2 }, // Center aisle facing right bed
                { x: -innerW * 0.2, z: innerD * 0.32, lookYaw: Math.PI }, // Foot of left bed
                { x: innerW * 0.2, z: innerD * 0.32, lookYaw: Math.PI }, // Foot of right bed
              ]
            : [
                { x: -innerW * 0.14, z: -innerD * 0.02, lookYaw: Math.PI }, // Towel rack shelf
                { x: innerW * 0.24, z: innerD * 0.02, lookYaw: Math.PI * 0.8 }, // Laundry hamper
                { x: innerW * 0.06, z: innerD * 0.28, lookYaw: Math.PI }, // Magenta service cart
              ];
      const rotated = hkStops.map((_, i) => hkStops[(i + slot) % hkStops.length]);
      const ws = evaluateWaypointLoop(rotated, t + slot * 2.3 + phaseSeed * 0.5, 0.76, 2.8);
      x = ws.x;
      z = ws.z;
      yaw = ws.yaw;
      if (ws.walking) {
        applyWalkStride(ws.walkPhase, 0.44);
      } else {
        // Feet STILL! Sweeping / wiping / making bed smoothly
        const wipe = Math.sin(phase * 4.5) * 0.14;
        la = -0.68 + wipe;
        ra = -0.74 - wipe;
        pitch = 0.08;
        hp = 0.14;
      }
      break;
    }

    case "toilet_sink": {
      // Exact sinks on right vanity (+0.30*innerW ± 0.24, z = -0.20*innerD + 0.44) & stalls on left
      if (slot % 3 < 2) {
        const sinkShift = slot % 3 === 0 ? -0.24 : 0.24;
        x = clamp(innerW * 0.3 + sinkShift, -innerW * 0.36, innerW * 0.38);
        z = -innerD * 0.2 + 0.42;
        yaw = Math.PI; // Facing -Z at the sink & mirror
        // Feet STILL! Subtle gentle hand-washing over the basin
        const rub = Math.sin(phase * 6.5) * 0.07;
        la = -0.82 + rub;
        ra = -0.82 - rub;
        hp = 0.14;
      } else {
        // Seated calmly inside left privacy stall
        x = -innerW * 0.34;
        z = -innerD * 0.14;
        yaw = 0;
        seated = true;
        y = 0.30;
        la = -0.2;
        ra = -0.2;
      }
      break;
    }

    case "cathedral_pray": {
      // Exact 4 rows of wooden pews in RoomModels.tsx (z = -0.55, 0.28, 1.11, 1.94; x = ±0.27*innerW)
      const pewZ = [-0.55, 0.28, 1.11, 1.94][Math.floor(slot / 4) % 4];
      const side = slot % 2 === 0 ? -1 : 1;
      const inRowShift = Math.floor((slot % 4) / 2) === 0 ? -0.42 : 0.42;
      x = side * (innerW * 0.27) + inRowShift;
      z = clamp(pewZ, -innerD * 0.38, innerD * 0.38);
      yaw = Math.PI; // Facing -Z straight toward the golden altar
      seated = true;
      y = 0.32;
      // Reverent, completely STILL seated prayer posture
      la = -0.68;
      ra = -0.68;
      hp = 0.1;
      break;
    }

    case "garden_stroll": {
      const m = room.variant % 2 ? -1 : 1;
      if (slot === 1) {
        // Seated calmly on the exact wooden garden bench in GardenTile (+0.45*m, +0.55)
        x = clamp(0.45 * m, -innerW * 0.36, innerW * 0.36);
        z = clamp(0.55, -innerD * 0.36, innerD * 0.36);
        yaw = m > 0 ? -Math.PI / 2 : Math.PI / 2;
        seated = true;
        y = 0.30;
        la = -0.2;
        ra = -0.2;
        hy = Math.sin(phase * 0.22) * 0.22;
      } else {
        // Real slow Walk -> Pause -> Admire stroll across the garden stepping stones
        const gStops: Waypoint[] = [
          { x: clamp(-0.5 * m, -innerW * 0.34, innerW * 0.34), z: clamp(0.28, -innerD * 0.34, innerD * 0.34), lookYaw: Math.PI },
          { x: 0, z: 0, lookYaw: m > 0 ? -Math.PI * 0.75 : Math.PI * 0.75 },
          { x: clamp(0.42 * m, -innerW * 0.34, innerW * 0.34), z: clamp(-0.18, -innerD * 0.34, innerD * 0.34), lookYaw: Math.PI },
          { x: clamp(-0.22 * m, -innerW * 0.34, innerW * 0.34), z: clamp(0.46, -innerD * 0.34, innerD * 0.34), lookYaw: Math.PI * 0.25 },
        ];
        const rotated = gStops.map((_, i) => gStops[(i + slot) % gStops.length]);
        const ws = evaluateWaypointLoop(rotated, t + slot * 2.9 + phaseSeed * 0.6, 0.48, 4.2);
        x = ws.x;
        z = ws.z;
        yaw = ws.yaw;
        if (ws.walking) {
          applyWalkStride(ws.walkPhase * 0.85, 0.38);
        } else {
          // Feet STILL! Calmly admiring the tree/flowers
          hy = Math.sin(ws.pauseProgress * Math.PI * 2) * 0.22;
          hp = -0.06;
        }
      }
      break;
    }
    case "museum_admire": {
      // Calm gallery circuit around the central glass pedestal (x = 0, z = -0.04*D) in
      // MuseumShowcase3D.tsx, plus one stop facing the back-wall art canvases.
      const px = 0;
      const pz = -innerD * 0.04;
      const faceTo = (sx: number, sz: number, tx: number, tz: number) => Math.atan2(tx - sx, tz - sz);
      const rawStops: Array<[number, number, number, number]> = [
        // [x, z, lookX, lookZ]
        [-innerW * 0.24, innerD * 0.2, px, pz], // front-left of the velvet ropes, gazing at exhibit
        [innerW * 0.22, innerD * 0.18, px, pz], // front-right viewpoint
        [innerW * 0.26, -innerD * 0.2, innerW * 0.24, -innerD * 0.5], // back-right: right art canvas
        [-innerW * 0.26, -innerD * 0.22, -innerW * 0.24, -innerD * 0.5], // back-left: left art canvas
      ];
      const mStops: Waypoint[] = rawStops.map(([sx, sz, tx, tz]) => ({
        x: clamp(sx, -innerW * 0.36, innerW * 0.36),
        z: clamp(sz, -innerD * 0.34, innerD * 0.34),
        lookYaw: faceTo(sx, sz, tx, tz),
      }));
      const rotated = mStops.map((_, i) => mStops[(i + slot) % mStops.length]);
      const ws = evaluateWaypointLoop(rotated, t + slot * 3.1 + phaseSeed * 0.6, 0.46, 5.2);
      x = ws.x;
      z = ws.z;
      yaw = ws.yaw;
      if (ws.walking) {
        applyWalkStride(ws.walkPhase * 0.85, 0.34);
        la = -0.08; // Hands calmly at sides / clasped
      } else {
        // Feet COMPLETELY still while studying the exhibit
        ll = 0;
        rl = 0;
        const settle = smoothstep(0.08, 0.3, ws.pauseProgress);
        const tilt = intermittentPulse(phase + slot * 1.7, 7.4, 0.32);
        hy = Math.sin(phaseSeed * 3.1 + ws.stopIndex) * 0.12 * settle;
        hp = (-0.05 + 0.08 * tilt) * settle; // Lean in to read the plaque
        roll = 0.035 * tilt * (slot % 2 === 0 ? 1 : -1); // Thoughtful head/body tilt
        if (slot % 3 === 1) {
          // Visitor raises a phone camera for a quick snapshot
          const photo = intermittentPulse(phase + 2.3, 9.5, 0.28) * settle;
          ra = -0.15 - photo * 1.25;
          la = -0.15 - photo * 1.05;
          laz = photo * 0.18;
          raz = -photo * 0.18;
          hp = -0.04;
        } else {
          // Hands clasped behind the back
          la = 0.22 * settle;
          ra = 0.22 * settle;
        }
      }
      break;
    }

    case "stage_watch": {
      // Slot 0 & 1 perform live on the raised stage deck; all other slots form a lively crowd around the stage!
      const longW = Math.max(w, d);
      const shortD = Math.min(w, d);
      const isRotated = d > w;
      let sx: number;
      let sz: number;
      if (slot < 2) {
        // Live performers on the elevated stage deck (-Z side) facing the cheering crowd (+Z)!
        sx = (slot === 0 ? -0.95 : 0.95) + Math.sin(t * 1.4 + slot * 2) * 0.35;
        sz = -shortD * 0.2;
        y = 0.56;
        yaw = 0;
        const energy = Math.sin(t * 4.5 + phaseSeed);
        la = -0.65 - Math.abs(energy) * 0.55;
        ra = -0.55 - Math.abs(Math.cos(t * 4.5 + phaseSeed)) * 0.6;
        roll = energy * 0.08;
        hy = Math.sin(t * 2.2 + slot) * 0.25;
      } else {
        // Dense semicircular audience crowd gathered along the viewing plaza watching & cheering!
        const fanIdx = slot - 2;
        const rowBand = fanIdx % 2;
        const colPos = Math.floor(fanIdx / 2);
        const colsInBand = Math.max(4, Math.ceil((Math.max(8, totalInRoom) - 2) / 2));
        const frac = colsInBand > 1 ? colPos / (colsInBand - 1) : 0.5;
        sx = (frac - 0.5) * (longW * 0.86) + Math.sin(phaseSeed * 7) * 0.16;
        sz = shortD * (0.16 + rowBand * 0.2) + Math.cos(phaseSeed * 5) * 0.08;
        yaw = Math.atan2(0 - sx, -shortD * 0.24 - sz);
        const cheer = intermittentPulse(phase + slot * 0.7, 5.2, 0.42);
        la = -0.25 - cheer * 1.15;
        ra = -0.25 - cheer * 1.15;
        laz = cheer * 0.22;
        raz = -cheer * 0.22;
        y = 0.12 + cheer * Math.abs(Math.sin(t * 8 + phaseSeed)) * 0.04;
        hy = Math.sin(t * 1.3 + phaseSeed) * 0.1;
      }
      x = isRotated ? sz : sx;
      z = isRotated ? -sx : sz;
      if (isRotated) yaw += Math.PI / 2;
      break;
    }
  }

  // Occasional head-glance fidget while feet are planted. Never touches legs or bodyRoll.
  if (ll === 0 && rl === 0 && Math.abs(pitch) < 1.2) {
    const glance = intermittentPulse(phase + slot * 1.37, 7.6, 0.18);
    if (glance > 0) hy += (slot % 2 === 0 ? 0.12 : -0.12) * glance;
  }

  // Shorter guests reach a little less and sit a touch lower; scale 1 matches the unscaled pose.
  const stature = bodyScale ?? 1;
  if (stature !== 1) {
    const reach = 0.84 + 0.16 * stature;
    la *= reach;
    ra *= reach;
    laz *= reach;
    raz *= reach;
    if (seated) y += (stature - 1) * 0.05;
  }

  x = clamp(x, -w * 0.4, w * 0.4);
  z = clamp(z, -d * 0.4, d * 0.4);

  const cx = colToWorldX(room.col + (room.width - 1) / 2);
  const cz = rowToWorldZ(room.row + (room.depth - 1) / 2);
  return {
    kind,
    wx: cx + x * Math.cos(angle) + z * Math.sin(angle),
    wy: y,
    wz: cz - x * Math.sin(angle) + z * Math.cos(angle),
    rotY: angle + yaw,
    bodyPitch: pitch,
    bodyRoll: roll,
    seated,
    leftLegX: ll,
    rightLegX: rl,
    leftArmX: la,
    rightArmX: ra,
    leftArmZ: laz,
    rightArmZ: raz,
    headYaw: hy,
    headPitch: hp,
  };
}

const LABELS: Record<RoomActivityKind, [string, string]> = {
  office_typing: ["Working at desk", "辦公打字中"],
  shopping_browse: ["Shopping", "逛街購物中"],
  dining_eat: ["Dining", "用餐中"],
  gym_treadmill: ["Running on treadmill", "跑步機慢跑中"],
  gym_weights: ["Lifting dumbbells", "舉啞鈴健身中"],
  pool_swim: ["Swimming laps", "游泳中"],
  pool_lounge: ["Relaxing poolside", "池畔休憩中"],
  sport_basketball: ["Playing basketball", "打籃球中"],
  arcade_gaming: ["Playing arcade", "玩街機中"],
  kid_play: ["Playing", "玩耍中"],
  ski_carve: ["Skiing", "滑雪中"],
  cinema_watch: ["Watching a movie", "看電影中"],
  conference_present: ["Presenting", "簡報演講中"],
  conference_listen: ["In a meeting", "開會聆聽中"],
  hotel_sleep: ["Sleeping", "熟睡中"],
  hotel_relax: ["Relaxing in room", "房內休憩中"],
  home_sofa: ["Relaxing at home", "客廳休息中"],
  home_cook: ["At home", "居家活動中"],
  checkin_queue: ["Checking in", "辦理入住中"],
  medical_patient: ["Receiving care", "接受診治中"],
  medical_doctor: ["Examining patient", "醫師看診中"],
  security_monitor: ["Monitoring CCTV", "監控巡視中"],
  security_patrol: ["On security patrol", "保全巡邏中"],
  housekeeping_work: ["Housekeeping", "房務整理中"],
  firefighting: ["Extinguishing fire", "滅火搶救中"],
  toilet_sink: ["Using restroom", "使用洗手間中"],
  cathedral_pray: ["Praying", "祈禱靜思中"],
  garden_stroll: ["Enjoying the garden", "花園散步中"],
  museum_admire: ["Admiring exhibits", "欣賞博物館展品"],
  stage_watch: ["Watching live show", "圍觀現場表演中"],
};

export function getRoomActivityLabel(
  roomType: RoomType,
  slotIndex: number,
  timeMinutes: number,
  lang: Language,
  personRole?: PersonRole,
): string {
  const kind = activity(roomType, slotIndex, timeMinutes, personRole);
  if (kind === "housekeeping_work" && roomType !== "housekeeping") {
    return lang === "zh" ? "清潔打掃中" : "Cleaning room";
  }
  return LABELS[kind][lang === "zh" ? 1 : 0];
}
