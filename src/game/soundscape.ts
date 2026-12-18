import { FLOOR_HEIGHT } from "./constants";
import type { GameStoreState, SoundscapeContext } from "./types";

export interface TowerSoundscape extends SoundscapeContext {
  workers?: number;
  residents?: number;
  shopRevenue?: number;
  residential?: boolean;
  garden?: boolean;
  vehicles?: number;
  reversing?: boolean;
}

type Source = Pick<GameStoreState, "cutawayEnabled" | "activeFloor" | "people" | "cars" | "rooms" | "timeMinutes"> & {
  metrics: Pick<GameStoreState["metrics"], "floorFootfall" | "weather">;
};

export function sampleTower(state: Source, camDist: number): TowerSoundscape {
  const focusFloor = state.cutawayEnabled ? state.activeFloor : 0;
  const sc: TowerSoundscape = {
    camDist, focusFloor, cutawayEnabled: state.cutawayEnabled,
    weather: state.metrics.weather ?? "sunny", hour: (state.timeMinutes % 1440) / 60,
    mallFootfall: state.metrics.floorFootfall?.[focusFloor] ?? 0,
    hasActiveStage: false, hasCafe: false, hasOffice: false, hasHotel: false,
    nearMetro: false, walkDensity: 0, indoorCrowd: 0,
  };

  let workers = 0;
  let residents = 0;
  for (const room of state.rooms) {
    if (room.floor !== focusFloor || !room.connected || room.vacant || room.brokenDown || room.onFire) continue;
    switch (room.type) {
      case "commercial": case "conference": case "security": workers += room.occupants; break;
      case "hotel": case "hotel_single": case "residential":
        residents += room.occupants;
        sc.residential = true;
        break;
      case "stage": sc.hasActiveStage ||= room.occupants > 0; break;
      case "garden": sc.garden = true; break;
      case "mall": case "foodcourt": case "hotel_restaurant":
        sc.hasCafe = true;
        sc.shopRevenue = (sc.shopRevenue ?? 0) + room.dailyRevenue;
        break;
      case "lobby": case "hotel_counter": sc.hasHotel = true; break;
      case "metro": sc.nearMetro ||= (room.metroTrainTimer ?? 0) > 0; break;
    }
  }
  sc.workers = workers;
  sc.residents = residents;
  sc.hasOffice = workers > 0;

  // Counts are instantaneous. Yesterday's footfall, other floors, queued
  // passengers and people browsing at a standstill cannot trigger footsteps.
  let walking = 0;
  let people = 0;
  for (const p of state.people) {
    if (Math.round(p.floor) !== focusFloor || p.state === "riding_lift") continue;
    people++;
    if ((p.state === "walking" || p.state === "using_stairs") && !(p.microPauseTimer && p.microPauseTimer > 0)) walking++;
  }
  sc.walkDensity = Math.min(1, walking / 10);
  sc.indoorCrowd = Math.min(1, Math.max(0, people - workers - residents - 1) / 16);

  let vehicles = 0;
  for (const car of state.cars) {
    if (car.state === "parked" || Math.round(car.y / FLOOR_HEIGHT) !== focusFloor) continue;
    vehicles++;
    sc.reversing ||= car.state === "leaving" && car.progress > 0 && car.progress < 0.12;
  }
  sc.vehicles = vehicles;
  return sc;
}

export function roomLevels(sc: TowerSoundscape) {
  const zoomOut = Math.min(1, Math.max(0, (sc.camDist - 32) / 92));
  const indoors = sc.cutawayEnabled && !(sc.garden && !sc.residential && !sc.hasCafe && !sc.hasOffice && !sc.hasHotel);
  const presence = indoors ? 1 - zoomOut * 0.4 : 0.48 - zoomOut * 0.4;
  const night = sc.hour >= 23 || sc.hour < 6;
  const activity = presence * (night ? 0.45 : 1);
  const office = sc.hasOffice && indoors ? Math.min(1, Math.sqrt((sc.workers ?? 1) / 5)) : 0;
  const crowd = Math.sqrt(sc.indoorCrowd) * activity * (sc.hasCafe || sc.hasHotel ? 1 : sc.residential ? 0.22 : 0.55);
  const vehicles = Math.min(1, (sc.vehicles ?? 0) / 3);
  const home = indoors && sc.residential && !sc.hasCafe && !sc.hasHotel;
  const homeVoices = home ? Math.min(1, (sc.residents ?? 0) / 6) * activity * 0.05 : 0;
  return {
    indoors, presence, night, vehicles,
    wind: (indoors ? 0.003 : 0.012 + zoomOut * 0.012) * (sc.weather === "rainy" ? 1.3 : 1),
    rain: sc.weather === "rainy" ? (indoors ? 0.025 : 0.055) : 0,
    // Existing recordings have very different RMS levels. In particular the
    // tunnel steps average about 20 dB lower than the restaurant recording.
    lobby: crowd * (sc.hasCafe ? 0.17 : 0.38) + homeVoices,
    voiceCutoff: home ? 780 : 3000,
    mall: crowd * (sc.hasCafe ? 0.65 : 0.18),
    steps: activity * Math.sqrt(sc.walkDensity) * 1.55,
    office: office * activity * 0.45,
    typing: office * activity * 0.4,
  };
}
