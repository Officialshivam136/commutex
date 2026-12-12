import { distanceKm } from './rules.js';

/**
 * How well a ride suits a rider's usual commute, 0 to 100, with the reasons. Weights from the product brief:
 * route 30, pickup 25, time 20, destination 15, vehicle 10. Hard rules (same company, seats free, not blocked, an eligible
 * vehicle, the right direction, a day the rider travels, not paused, passing within 8 km) are applied before scoring.
 */

export const WEIGHTS = { route: 30, pickup: 25, time: 20, destination: 15, vehicle: 10 } as const;
export const MIN_SCORE = 40;

export interface Place {
  lat: number;
  lng: number;
}

export interface RiderCommute {
  direction: 'MORNING' | 'EVENING';
  zone: Place & { id: string };
  office: Place & { id: string };
  startMin: number;
  endMin: number;
  weekdays: number[];
  vehiclePreference: 'ANY' | 'CAR' | 'TWO_WHEELER';
  paused: boolean;
}

export interface RideFacts {
  direction: 'MORNING' | 'EVENING';
  /** Minutes after midnight in India, and the ISO weekday of departure. */
  departureMin: number;
  weekday: number;
  /** Pickup areas in route order. */
  zones: (Place & { id: string })[];
  office: Place & { id: string };
  vehicleCategory: 'CAR' | 'TWO_WHEELER';
}

export interface Match {
  score: number;
  reasons: string[];
  parts: Record<keyof typeof WEIGHTS, number>;
}

/** 1 within `full` km, falling linearly to 0 at `zero` km. */
const closeness = (km: number, full: number, zero: number) =>
  km <= full ? 1 : km >= zero ? 0 : (zero - km) / (zero - full);

export function matchRide(c: RiderCommute, r: RideFacts): Match | null {
  if (c.paused || c.direction !== r.direction || !c.weekdays.includes(r.weekday) || !r.zones.length) return null;

  // Route: does the ride pass near the rider's area at all?
  const nearest = Math.min(...r.zones.map((z) => (z.id === c.zone.id ? 0 : distanceKm(z, c.zone))));
  const route = closeness(nearest, 1, 8);
  // A ride that never comes near you is no match, however well the times line up.
  if (route === 0) return null;
  // Pickup: being one of the ride's own stops is best; for a morning ride, the first stop saves the most time.
  const stopIndex = r.zones.findIndex((z) => z.id === c.zone.id);
  const pickup =
    stopIndex >= 0 ? (r.direction === 'MORNING' && stopIndex === 0 ? 1 : 0.85) : closeness(nearest, 1, 5) * 0.7;
  // Time: inside the rider's window is perfect; up to an hour outside still counts a little.
  const outside =
    r.departureMin < c.startMin
      ? c.startMin - r.departureMin
      : r.departureMin > c.endMin
        ? r.departureMin - c.endMin
        : 0;
  const time = Math.max(0, 1 - outside / 60);
  // Destination: the same office, or one very close by.
  const destination = r.office.id === c.office.id ? 1 : closeness(distanceKm(r.office, c.office), 0.5, 3);
  const vehicle = c.vehiclePreference === 'ANY' || c.vehiclePreference === r.vehicleCategory ? 1 : 0;

  const parts = { route, pickup, time, destination, vehicle };
  const score = Math.round(
    route * WEIGHTS.route +
      pickup * WEIGHTS.pickup +
      time * WEIGHTS.time +
      destination * WEIGHTS.destination +
      vehicle * WEIGHTS.vehicle,
  );

  const reasons: string[] = [];
  if (stopIndex >= 0) reasons.push('Stops in your area');
  else if (nearest <= 3) reasons.push(`Passes about ${Math.max(1, Math.round(nearest))} km from your area`);
  if (outside === 0) reasons.push('Leaves within your usual time');
  else if (outside <= 30)
    reasons.push(`Leaves ${outside} min ${r.departureMin < c.startMin ? 'before' : 'after'} your usual time`);
  if (destination === 1) reasons.push('Your office');
  if (c.vehiclePreference !== 'ANY' && vehicle === 1)
    reasons.push(r.vehicleCategory === 'CAR' ? 'A car, as you prefer' : 'A bike, as you prefer');
  return { score, reasons, parts };
}
