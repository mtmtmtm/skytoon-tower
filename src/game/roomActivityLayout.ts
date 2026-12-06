import { TILE_SIZE, colToWorldX, rowToWorldZ } from "./constants";
import type { Language, RoomInstance, RoomType } from "./types";

export type RoomActivityKind = "office_typing" | "shopping_browse" | "dining_eat" | "gym_treadmill" | "gym_weights" | "pool_swim" | "pool_lounge" | "sport_basketball" | "arcade_gaming" | "kid_play" | "ski_carve" | "cinema_watch" | "conference_present" | "conference_listen" | "hotel_sleep" | "hotel_relax" | "home_sofa" | "home_cook" | "checkin_queue" | "medical_patient" | "medical_doctor" | "security_monitor" | "housekeeping_work" | "toilet_sink" | "cathedral_pray" | "garden_stroll";

export interface RoomActivityPose {
  kind: RoomActivityKind;
  wx: number; wy: number; wz: number; rotY: number;
  bodyPitch: number; bodyRoll: number; seated: boolean;
  leftLegX: number; rightLegX: number; leftArmX: number; rightArmX: number;
  leftArmZ: number; rightArmZ: number; headYaw: number; headPitch: number;
}

function activity(type: RoomType, slot: number, time: number): RoomActivityKind {
  switch (type) {
    case "commercial": return "office_typing";
    case "mall": return "shopping_browse";
    case "foodcourt": case "hotel_restaurant": return "dining_eat";
    case "gym": return slot % 2 === 0 ? "gym_treadmill" : "gym_weights";
    case "pool": return slot < 4 ? "pool_swim" : "pool_lounge";
    case "sport_center": return "sport_basketball";
    case "arcade": return "arcade_gaming";
    case "kid_center": return "kid_play";
    case "ski": return "ski_carve";
    case "cinema": return "cinema_watch";
    case "conference": return slot === 0 ? "conference_present" : "conference_listen";
    case "hotel": case "hotel_single": return time >= 1290 || time < 420 || slot % 2 === 0 ? "hotel_sleep" : "hotel_relax";
    case "residential": return slot % 2 === 0 ? "home_sofa" : "home_cook";
    case "hotel_counter": return "checkin_queue";
    case "medical": return slot === 0 ? "medical_patient" : "medical_doctor";
    case "security": return "security_monitor";
    case "housekeeping": return "housekeeping_work";
    case "toilet": return "toilet_sink";
    case "cathedral": return "cathedral_pray";
    default: return "garden_stroll";
  }
}

/** Computes a local activity station and transforms it into world coordinates. */
export function computeRoomActivityPose(room: RoomInstance, slotIndex: number, totalInRoom: number, elapsedSec: number, phaseSeed: number, timeMinutes: number): RoomActivityPose {
  const slot = Math.max(0, Math.floor(slotIndex));
  const count = Math.max(1, Math.floor(totalInRoom), slot + 1);
  const angle = room.facing === "e" ? Math.PI / 2 : room.facing === "n" ? Math.PI : room.facing === "w" ? -Math.PI / 2 : 0;
  const ew = room.facing === "e" || room.facing === "w";
  const w = (ew ? room.depth : room.width) * TILE_SIZE;
  const d = (ew ? room.width : room.depth) * TILE_SIZE;
  const kind = activity(room.type, slot, timeMinutes);
  const t = elapsedSec, phase = t + phaseSeed;
  // Grid stations provide deterministic distinct positions even for larger occupancies.
  const columns = Math.ceil(Math.sqrt(count * w / d));
  const rows = Math.ceil(count / columns);
  let x = ((slot % columns + 0.5) / columns - 0.5) * w * 0.7;
  let z = ((Math.floor(slot / columns) + 0.5) / rows - 0.5) * d * 0.7;
  let yaw = Math.PI, y = 0.12, pitch = 0, roll = 0, seated = false;
  let ll = 0, rl = 0, la = 0, ra = 0, laz = 0, raz = 0, hy = 0, hp = 0;
  const stride = Math.sin(phase * 8);
  const walk = () => { ll = stride * 0.55; rl = -ll; la = -stride * 0.35; ra = -la; };
  switch (kind) {
    case "office_typing":
      x = [-0.28, 0, 0.28][slot % 3] * w; z = (Math.floor(slot / 3) % 2 ? 0.12 : -0.26) * d + 0.42;
      seated = true; y = 0.30; la = -0.9 + Math.sin(phase * 12) * 0.15; ra = -0.9 - Math.sin(phase * 12) * 0.15; hy = Math.sin(phase * 0.45) * 0.2; break;
    case "shopping_browse":
      x += Math.sin(phase * 0.7) * w * 0.06; z += Math.sin(phase * 1.4) * d * 0.06;
      if (Math.sin(phase * 0.7) > 0.55) { ra = -1.05; hy = Math.sin(phase * 2) * 0.45; } else walk(); break;
    case "dining_eat": seated = true; y = 0.30; yaw = slot % 2 ? 0 : Math.PI; ra = -0.775 - 0.375 * Math.sin(phase * 3); hy = Math.sin(phase) * 0.25; hp = Math.sin(phase * 2) * 0.1; break;
    case "gym_treadmill": x = (slot % 4 === 0 ? -0.24 : 0.24) * w; z = -0.12 * d; ll = Math.sin(phase * 14) * 0.78; rl = -ll; la = -0.8 - ll * 0.6; ra = -0.8 + ll * 0.6; y = 0.18 + Math.abs(Math.sin(phase * 14)) * 0.05; break;
    case "gym_weights": z = d * 0.22; la = ra = -1.3 - 1.1 * Math.sin(phase * 2); y += 0.04 * (1 + Math.sin(phase * 2)); break;
    case "pool_swim": x = Math.sin(phase * 0.55) * w * 0.3; z = ((slot + 0.5) / 4 - 0.5) * d * 0.6; yaw = Math.cos(phase * 0.55) >= 0 ? Math.PI / 2 : -Math.PI / 2; pitch = Math.PI / 2 - 0.12; y = 0.28; la = t * 6.5 + phaseSeed; ra = la + Math.PI; ll = 0.35 * Math.sin(phase * 16); rl = -ll; hy = Math.sin(phase * 3.25) * 0.5; break;
    case "pool_lounge": seated = true; y = 0.3; ll = Math.sin(phase * 3) * 0.2; rl = -ll; break;
    case "sport_basketball": x += Math.sin(phase * 1.2) * w * 0.08; z += Math.cos(phase * 1.5) * d * 0.05; walk(); { const jump = Math.max(0, Math.sin(phase * 1.8)); if (jump > 0.8) { y += (jump - 0.8) * 1.9; la = ra = -2.5; } } break;
    case "arcade_gaming": z = -d * 0.26 + Math.floor(slot / 3) * d * 0.16; la = -0.9 + Math.sin(phase * 18) * 0.15; ra = -0.9 + Math.cos(phase * 18) * 0.15; if (Math.sin(phase * 1.3) > 0.95) { y += 0.2; la = ra = -2.5; } break;
    case "kid_play": x += Math.sin(phase * 2) * w * 0.04; z += Math.cos(phase * 2) * d * 0.04; walk(); y = 0.16 + Math.abs(Math.sin(t * 7 + phaseSeed)) * 0.26; laz = 0.65; raz = -0.65; break;
    case "ski_carve": { const progress = ((t * 0.28 + slot / count) % 1 + 1) % 1; const downhill = progress < 0.8; const travel = downhill ? progress / 0.8 : 1 - (progress - 0.8) / 0.2; x = (0.34 - travel * 0.68) * w; z += (downhill ? Math.sin(travel * Math.PI * 4) * 0.05 : Math.sin((progress - 0.8) / 0.2 * Math.PI) * 0.16) * d; y = 2.15 - travel * 1.97; pitch = downhill ? 0.26 : 0; roll = downhill ? Math.cos(travel * Math.PI * 4) * 0.3 : 0; la = ra = -0.6; break; }
    case "cinema_watch": seated = true; y = slot % 2 ? 0.48 : 0.28; ra = -0.4 - Math.max(0, Math.sin(phase * 2)) * 0.7; hp = Math.sin(phase * 3) * 0.08; break;
    case "conference_present": z = -d * 0.3; x += Math.sin(phase) * w * 0.04; yaw = 0; la = -1.3 + Math.sin(phase * 2) * 0.5; ra = -1.1 + Math.cos(phase * 1.5) * 0.5; break;
    case "conference_listen": seated = true; y = 0.3; hp = Math.sin(phase * 2) * 0.12; ra = -0.8 + Math.sin(phase * 5) * 0.12; break;
    case "hotel_sleep": case "medical_patient": pitch = -Math.PI / 2; y = (kind === "hotel_sleep" ? 0.56 : 0.62) + Math.sin(phase * 1.2) * 0.01; break;
    case "hotel_relax": case "home_sofa": case "security_monitor": case "cathedral_pray": seated = true; y = 0.3; roll = Math.sin(phase) * 0.04; hy = Math.sin(phase * 0.7) * 0.25; ra = -0.5 + Math.sin(phase * 2) * 0.2; break;
    case "home_cook": case "housekeeping_work": x += Math.sin(phase) * w * 0.04; la = -0.8 + Math.sin(phase * 5) * 0.3; ra = -1 + Math.cos(phase * 5) * 0.3; break;
    case "checkin_queue": ra = -0.4 + Math.sin(phase * 2) * 0.3; break;
    case "medical_doctor": la = -0.8; ra = -1 + Math.sin(phase * 5) * 0.15; hp = 0.2; break;
    case "toilet_sink": la = -1 + Math.sin(phase * 6) * 0.2; ra = -1 - Math.sin(phase * 6) * 0.2; break;
    case "garden_stroll": x += Math.sin(phase * 0.5) * w * 0.04; z += Math.cos(phase * 0.5) * d * 0.04; walk(); hy = Math.sin(phase * 0.6) * 0.3; hp = -0.1; break;
  }
  x = Math.max(-w * 0.4, Math.min(w * 0.4, x)); z = Math.max(-d * 0.4, Math.min(d * 0.4, z));
  const cx = colToWorldX(room.col + (room.width - 1) / 2), cz = rowToWorldZ(room.row + (room.depth - 1) / 2);
  return { kind, wx: cx + x * Math.cos(angle) + z * Math.sin(angle), wy: y, wz: cz - x * Math.sin(angle) + z * Math.cos(angle), rotY: angle + yaw, bodyPitch: pitch, bodyRoll: roll, seated, leftLegX: ll, rightLegX: rl, leftArmX: la, rightArmX: ra, leftArmZ: laz, rightArmZ: raz, headYaw: hy, headPitch: hp };
}

const labels: Record<RoomActivityKind, [string, string]> = {
 office_typing: ["Typing", "??"], shopping_browse: ["Browsing", "??"], dining_eat: ["Dining", "??"], gym_treadmill: ["Running", "??"], gym_weights: ["Lifting weights", "??"], pool_swim: ["Swimming", "??"], pool_lounge: ["Relaxing poolside", "????"], sport_basketball: ["Playing basketball", "???"], arcade_gaming: ["Playing games", "???"], kid_play: ["Playing", "??"], ski_carve: ["Skiing", "??"], cinema_watch: ["Watching a movie", "???"], conference_present: ["Presenting", "??"], conference_listen: ["Listening", "??"], hotel_sleep: ["Sleeping", "??"], hotel_relax: ["Relaxing", "??"], home_sofa: ["Relaxing at home", "????"], home_cook: ["Cooking", "??"], checkin_queue: ["Checking in", "????"], medical_patient: ["Receiving care", "????"], medical_doctor: ["Examining patient", "????"], security_monitor: ["Monitoring security", "????"], housekeeping_work: ["Housekeeping", "????"], toilet_sink: ["Washing hands", "??"], cathedral_pray: ["Praying", "??"], garden_stroll: ["Strolling", "??"]
};
export function getRoomActivityLabel(roomType: RoomType, slotIndex: number, timeMinutes: number, lang: Language): string {
  return labels[activity(roomType, slotIndex, timeMinutes)][lang === "zh" ? 1 : 0];
}
