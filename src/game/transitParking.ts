export interface ParkingPass {
  id: string;
  hoursRemaining: number;
  reserved: boolean;
}

export interface ParkingDesk {
  hourlyPrice: number;
  passes: ParkingPass[];
  reservedBays: number;
  evChargers: number;
  evTariff: number;
  revenueToday: number;
}

export function emptyParkingDesk(): ParkingDesk {
  return { hourlyPrice: 0, passes: [], reservedBays: 0, evChargers: 0, evTariff: 6, revenueToday: 0 };
}

function finite(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function parseParkingDesk(raw: unknown): ParkingDesk {
  const desk = emptyParkingDesk();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return desk;
  const input = raw as Partial<ParkingDesk>;
  desk.hourlyPrice = finite(input.hourlyPrice, 0, 80, 0);
  desk.reservedBays = Math.round(finite(input.reservedBays, 0, 80, 0));
  desk.evChargers = Math.round(finite(input.evChargers, 0, 40, 0));
  desk.evTariff = finite(input.evTariff, 0, 40, 6);
  desk.revenueToday = finite(input.revenueToday, 0, 1_000_000, 0);
  if (Array.isArray(input.passes)) {
    desk.passes = input.passes.slice(0, 8).flatMap((pass) => {
      if (!pass || typeof pass !== "object") return [];
      if (typeof pass.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(pass.id)) return [];
      return [{ id: pass.id, hoursRemaining: finite(pass.hoursRemaining, 0, 48, 0), reserved: pass.reserved === true }];
    }).filter((pass) => pass.hoursRemaining > 0);
  }
  return desk;
}

export function reservedPassCount(passes: ParkingPass[]) {
  return passes.filter((pass) => pass.reserved && pass.hoursRemaining > 0).length;
}

export function activePassCount(passes: ParkingPass[]) {
  return passes.filter((pass) => pass.hoursRemaining > 0).length;
}

/**
 * Pass holders take an open reserved bay first. Everyone else is kept out of
 * those bays, and a full reserved row does not block the public bays.
 */
export function parkingBayChoices(ids: string[], occupied: Set<string>, reservedCount: number, passes: number) {
  const reserved = new Set(ids.slice(0, Math.max(0, Math.min(Math.floor(reservedCount), ids.length))));
  let used = 0;
  for (const id of occupied) if (reserved.has(id)) used += 1;
  const openReserved = ids.filter((id) => reserved.has(id) && !occupied.has(id));
  if (passes > used && openReserved.length) return openReserved;
  return ids.filter((id) => !reserved.has(id) && !occupied.has(id));
}

export function parkingRevenue(desk: ParkingDesk, parkedCars: number, gameMinutes: number) {
  const hours = gameMinutes / 60;
  const covered = Math.min(parkedCars, activePassCount(desk.passes));
  const hourly = Math.max(0, parkedCars - covered) * desk.hourlyPrice * hours;
  const charging = Math.min(desk.evChargers, parkedCars) * desk.evTariff * hours;
  return hourly + charging;
}

export function tickPasses(passes: ParkingPass[], gameHours: number) {
  return passes
    .map((pass) => ({ ...pass, hoursRemaining: pass.hoursRemaining - gameHours }))
    .filter((pass) => pass.hoursRemaining > 0.01);
}
