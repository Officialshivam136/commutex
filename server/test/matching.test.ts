import { describe, expect, it } from 'vitest';
import { matchRide, MIN_SCORE, WEIGHTS, type RiderCommute, type RideFacts } from '../src/lib/matching.js';

const indiranagar = { id: 'z1', lat: 12.9784, lng: 77.6408 };
const domlur = { id: 'z2', lat: 12.961, lng: 77.6387 }; // about 2 km away
const whitefield = { id: 'z3', lat: 12.9698, lng: 77.75 }; // about 12 km away
const office = { id: 'o1', lat: 12.9258, lng: 77.6762 };
const otherOffice = { id: 'o2', lat: 12.9756, lng: 77.6066 };

const rider: RiderCommute = {
  direction: 'MORNING',
  zone: indiranagar,
  office,
  startMin: 510, // 8:30
  endMin: 555, // 9:15
  weekdays: [1, 2, 3, 4, 5],
  vehiclePreference: 'ANY',
  paused: false,
};
const ride: RideFacts = {
  direction: 'MORNING',
  departureMin: 520,
  weekday: 2,
  zones: [indiranagar],
  office,
  vehicleCategory: 'CAR',
};

describe('matching', () => {
  it('weights add up to 100', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('a ride from your area, in your window, to your office scores 100', () => {
    const m = matchRide(rider, ride)!;
    expect(m.score).toBe(100);
    expect(m.reasons).toEqual(['Stops in your area', 'Leaves within your usual time', 'Your office']);
  });

  it('hard rules: wrong direction, a day you do not travel, or a paused commute is no match', () => {
    expect(matchRide(rider, { ...ride, direction: 'EVENING' })).toBeNull();
    expect(matchRide(rider, { ...ride, weekday: 6 })).toBeNull();
    expect(matchRide({ ...rider, paused: true }, ride)).toBeNull();
  });

  it('scores fall with distance, time and a different office, in the right order', () => {
    const perfect = matchRide(rider, ride)!.score;
    const nearby = matchRide(rider, { ...ride, zones: [domlur] })!.score;
    const far = matchRide(rider, { ...ride, zones: [whitefield] });
    const late = matchRide(rider, { ...ride, departureMin: 585 })!.score; // 30 min after the window
    const tooLate = matchRide(rider, { ...ride, departureMin: 640 })!.score; // over an hour after
    const elsewhere = matchRide(rider, { ...ride, office: otherOffice })!.score;
    expect(perfect).toBeGreaterThan(nearby);
    expect(nearby).toBeGreaterThanOrEqual(MIN_SCORE);
    expect(far).toBeNull(); // 12 km away: never comes near you
    expect(perfect - late).toBe(10);
    expect(perfect - tooLate).toBe(20);
    expect(perfect - elsewhere).toBe(15);
  });

  it('a later stop on a morning route is slightly less convenient than the first', () => {
    const first = matchRide(rider, { ...ride, zones: [indiranagar, domlur] })!.score;
    const second = matchRide(rider, { ...ride, zones: [domlur, indiranagar] })!.score;
    expect(first).toBeGreaterThan(second);
  });

  it('respects a vehicle preference', () => {
    const wantsCar = { ...rider, vehiclePreference: 'CAR' as const };
    expect(matchRide(wantsCar, ride)!.score).toBe(100);
    expect(matchRide(wantsCar, { ...ride, vehicleCategory: 'TWO_WHEELER' })!.score).toBe(90);
  });
});
