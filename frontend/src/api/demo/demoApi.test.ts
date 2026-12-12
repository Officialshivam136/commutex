import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '../types';
import { DemoApi, type KeyValueStore } from './demoApi';
import { DEMO_PASSWORD } from './seed';

/** Monday 24 Nov 2026, 07:30 in India. The sample coworkers have rides from 08:15 today. */
const START = new Date('2026-11-24T02:00:00Z');
const PASSWORD = 'Sunrise-Commute-42';

function memory(): KeyValueStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

let clock: Date;
let store: KeyValueStore;
let api: DemoApi;
const advance = (ms: number) => (clock = new Date(clock.getTime() + ms));

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e.code;
    throw e;
  }
  throw new Error('expected a failure');
}

async function newMember(email = 'you@acme.test', mode: 'DRIVER' | 'PASSENGER' | 'BOTH' = 'BOTH') {
  await api.register(email, PASSWORD);
  await api.verifyEmail(email, (await api.lastCode(email))!);
  return api.updateProfile({ fullName: 'Asha Rao', commuteMode: mode });
}

const at = (iso: string) => new Date(iso).toISOString();

beforeEach(() => {
  clock = new Date(START);
  store = memory();
  api = new DemoApi({ storage: store, now: () => clock });
});

describe('signing up', () => {
  it('needs a supported company domain and a strong password', async () => {
    expect(await code(api.register('someone@gmail.com', PASSWORD))).toBe('COMPANY_NOT_SUPPORTED');
    expect(await code(api.register('you@acme.test', 'password'))).toBe('WEAK_PASSWORD');
  });

  it('verifies with the emailed code, counting wrong attempts', async () => {
    await api.register('You@Acme.test ', PASSWORD);
    const good = (await api.lastCode('you@acme.test'))!;
    expect(good).toMatch(/^\d{6}$/);
    const wrong = good === '000000' ? '111111' : '000000';
    const e = await api.verifyEmail('you@acme.test', wrong).catch((x: ApiError) => x);
    expect((e as ApiError).code).toBe('INVALID_CODE');
    expect((e as ApiError).message).toMatch(/4 attempts left/);
    const user = await api.verifyEmail('you@acme.test', good);
    expect(user).toMatchObject({
      email: 'you@acme.test',
      status: 'ACTIVE',
      emailVerified: true,
      companyApproved: true,
    });
    expect(user.profile.completed).toBe(false);
    expect((await api.currentUser())?.id).toBe(user.id);
  });

  it('locks a code after five wrong tries, and codes expire', async () => {
    await api.register('you@acme.test', PASSWORD);
    const good = (await api.lastCode('you@acme.test'))!;
    const wrong = good === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) expect(await code(api.verifyEmail('you@acme.test', wrong))).toBe('INVALID_CODE');
    expect(await code(api.verifyEmail('you@acme.test', wrong))).toBe('TOO_MANY_ATTEMPTS');
    expect(await code(api.verifyEmail('you@acme.test', good))).toBe('TOO_MANY_ATTEMPTS');

    advance(61_000);
    await api.resendCode('you@acme.test');
    advance(16 * 60_000);
    expect(await code(api.verifyEmail('you@acme.test', (await api.lastCode('you@acme.test'))!))).toBe('CODE_EXPIRED');
  });

  it('does not reveal whether an address already has an account', async () => {
    await newMember();
    await api.logout();
    await expect(api.register('you@acme.test', 'Another-Password-77')).resolves.toBeUndefined();
    // The existing password still works: nothing was taken over.
    await expect(api.login('you@acme.test', PASSWORD)).resolves.toMatchObject({ email: 'you@acme.test' });
  });

  it('rate-limits resending a code', async () => {
    await api.register('you@acme.test', PASSWORD);
    expect(await code(api.resendCode('you@acme.test'))).toBe('RATE_LIMITED');
  });
});

describe('signing in and passwords', () => {
  it('refuses a wrong password with one generic error', async () => {
    await newMember();
    await api.logout();
    expect(await code(api.login('you@acme.test', 'Wrong-Password-99'))).toBe('INVALID_CREDENTIALS');
    expect(await code(api.login('nobody@acme.test', PASSWORD))).toBe('INVALID_CREDENTIALS');
  });

  it('sends unverified people back to verification', async () => {
    await api.register('you@acme.test', PASSWORD);
    expect(await code(api.login('you@acme.test', PASSWORD))).toBe('EMAIL_NOT_VERIFIED');
  });

  it('resets a password with an emailed code and signs out', async () => {
    await newMember();
    await api.forgotPassword('you@acme.test');
    await api.resetPassword('you@acme.test', (await api.lastCode('you@acme.test'))!, 'Lantern-Valley-Evening-9');
    expect(await api.currentUser()).toBeNull();
    expect(await code(api.login('you@acme.test', PASSWORD))).toBe('INVALID_CREDENTIALS');
    await expect(api.login('you@acme.test', 'Lantern-Valley-Evening-9')).resolves.toBeTruthy();
  });

  it('lets the sample coworkers sign in', async () => {
    await expect(api.login('priya@acme.test', DEMO_PASSWORD)).resolves.toMatchObject({
      profile: { fullName: 'Priya Sharma' },
    });
  });
});

describe('profile and photo', () => {
  it('validates and tidies the profile, and needs both halves of an emergency contact', async () => {
    await newMember();
    const bad = await api.updateProfile({ fullName: 'X', phone: '123' }).catch((e: ApiError) => e);
    expect((bad as ApiError).fieldErrors.map((f) => f.field).sort()).toEqual(['fullName', 'phone']);
    const u = await api.updateProfile({
      fullName: '  Asha   Rao ',
      phone: '+91 98123-45678',
      emergencyContact: { name: 'Ravi Rao', phone: '98765 43210' },
    });
    expect(u.profile).toMatchObject({
      fullName: 'Asha Rao',
      phone: '+919812345678',
      emergencyContact: { name: 'Ravi Rao', phone: '9876543210' },
      completed: true,
    });
    expect(await code(api.updateProfile({ emergencyContact: { name: 'Ravi Rao', phone: '' } }))).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('accepts only image data URLs for photos, and a hidden photo is not shown to coworkers', async () => {
    await newMember();
    expect(await code(api.setPhoto('data:text/html;base64,PHNjcmlwdD4='))).toBe('INVALID_IMAGE');
    await api.setPhoto('data:image/jpeg;base64,AAAA');
    await api.updateProfile({ showPhoto: false });
    const vehicle = await api.createVehicle({
      category: 'CAR',
      make: 'Tata',
      model: 'Nexon',
      color: null,
      registrationNumber: 'KA02MN1111',
      passengerCapacity: 3,
      acceptSafetyRules: true,
    });
    const ride = await api.offerRide({
      direction: 'EVENING',
      officeId: 'off-tech-park',
      vehicleId: vehicle.id,
      departureAt: at('2026-11-24T12:30:00Z'),
      seats: 2,
      zoneIds: ['z-hsr'],
      notes: null,
    });
    expect(ride.driver.photoUrl).toBe('data:image/jpeg;base64,AAAA'); // the driver sees their own
    await api.logout();
    await api.login('meera@acme.test', DEMO_PASSWORD);
    expect((await api.getRide(ride.id)).driver.photoUrl).toBeNull();
  });
});

describe('vehicles', () => {
  beforeEach(async () => {
    await newMember();
  });
  const car = {
    category: 'CAR' as const,
    make: 'Maruti Suzuki',
    model: 'Swift',
    color: 'White',
    registrationNumber: 'ka 01-ab 1234',
    passengerCapacity: 3,
    acceptSafetyRules: true,
  };

  it('adds a self-declared car with a normalised plate', async () => {
    const v = await api.createVehicle(car);
    expect(v).toMatchObject({
      registrationNumber: 'KA01AB1234',
      verificationStatus: 'SELF_DECLARED',
      eligibleForRides: true,
    });
  });

  it('enforces the rules: safety rules, seats, duplicates, the limit', async () => {
    expect(await code(api.createVehicle({ ...car, acceptSafetyRules: false }))).toBe('VALIDATION_FAILED');
    expect(await code(api.createVehicle({ ...car, passengerCapacity: 7 }))).toBe('VALIDATION_FAILED');
    expect(await code(api.createVehicle({ ...car, registrationNumber: 'HELLO' }))).toBe('VALIDATION_FAILED');
    expect(
      (await api
        .createVehicle({
          category: 'TWO_WHEELER',
          make: 'Honda',
          model: 'Activa',
          color: null,
          registrationNumber: 'KA05CD1111',
          passengerCapacity: 2,
          acceptSafetyRules: true,
        })
        .catch((e: ApiError) => e)) as ApiError,
    ).toMatchObject({ code: 'VALIDATION_FAILED' });
    await api.createVehicle(car);
    expect(await code(api.createVehicle({ ...car, registrationNumber: 'KA01AB1234' }))).toBe('VEHICLE_EXISTS');
    for (let i = 0; i < 4; i++) await api.createVehicle({ ...car, registrationNumber: `KA02CD100${i}` });
    expect(await code(api.createVehicle({ ...car, registrationNumber: 'KA02CD1009' }))).toBe('VEHICLE_LIMIT_REACHED');
  });

  it('protects a vehicle that is part of an upcoming ride', async () => {
    const v = await api.createVehicle(car);
    const ride = await api.offerRide({
      direction: 'EVENING',
      officeId: 'off-tech-park',
      vehicleId: v.id,
      departureAt: at('2026-11-24T12:30:00Z'),
      seats: 3,
      zoneIds: ['z-hsr'],
      notes: null,
    });
    await expect(api.updateVehicle(v.id, { color: 'Red' })).resolves.toMatchObject({ color: 'Red' });
    expect(await code(api.updateVehicle(v.id, { passengerCapacity: 2 }))).toBe('VEHICLE_IN_USE');
    expect(await code(api.deleteVehicle(v.id))).toBe('VEHICLE_IN_USE');
    await api.cancelRide(ride.id, null);
    await expect(api.deleteVehicle(v.id)).resolves.toBeUndefined();
  });
});

describe('commute', () => {
  it('saves one preference per direction with a straight-line distance', async () => {
    await newMember();
    const p = await api.saveCommute('MORNING', {
      officeId: 'off-tech-park',
      zoneId: 'z-indiranagar',
      startMin: 510,
      endMin: 555,
      weekdays: [5, 1, 3],
      vehiclePreference: 'ANY',
      maxDetourMin: 10,
    });
    expect(p).toMatchObject({
      direction: 'MORNING',
      zone: { name: 'Indiranagar' },
      weekdays: [1, 3, 5],
      paused: false,
    });
    expect(p.approxDistanceKm).toBeGreaterThan(6);
    expect(
      await code(
        api.saveCommute('EVENING', {
          officeId: 'off-tech-park',
          zoneId: 'z-hsr',
          startMin: 1080,
          endMin: 1085,
          weekdays: [],
          vehiclePreference: 'ANY',
          maxDetourMin: 10,
        }),
      ),
    ).toBe('VALIDATION_FAILED');
    expect((await api.setCommutePaused('MORNING', true)).paused).toBe(true);
    await api.deleteCommute('MORNING');
    expect(await api.listCommute()).toEqual([]);
  });
});

describe('rides', () => {
  it("lists coworkers' open rides with seats, but not your own, and never an address or full plate", async () => {
    await newMember();
    const rides = await api.searchRides({});
    expect(rides.length).toBeGreaterThan(5);
    expect(rides.every((r) => !r.isMine && r.state === 'OPEN' && r.seatsAvailable > 0)).toBe(true);
    expect(rides.map((r) => r.departureAt)).toEqual([...rides.map((r) => r.departureAt)].sort());
    const json = JSON.stringify(rides);
    expect(json).not.toContain('KA01AB1234');
    expect(json).toContain('••••••1234');
    const today = await api.searchRides({ date: '2026-11-24', direction: 'MORNING', zoneId: 'z-koramangala' });
    expect(today.map((r) => r.driver.name)).toEqual(['Ananya Iyer']);
  });

  it('offers a ride only with an eligible vehicle, a sensible time and real areas, once per day and direction', async () => {
    await newMember('you@acme.test', 'PASSENGER');
    expect(
      await code(
        api.offerRide({
          direction: 'MORNING',
          officeId: 'off-tech-park',
          vehicleId: 'x',
          departureAt: at('2026-11-25T03:00:00Z'),
          seats: 1,
          zoneIds: ['z-hsr'],
          notes: null,
        }),
      ),
    ).toBe('NOT_A_DRIVER');
    await api.updateProfile({ commuteMode: 'DRIVER' });
    const v = await api.createVehicle({
      category: 'CAR',
      make: 'Tata',
      model: 'Nexon',
      color: null,
      registrationNumber: 'KA02MN1111',
      passengerCapacity: 3,
      acceptSafetyRules: true,
    });
    const base = {
      direction: 'MORNING' as const,
      officeId: 'off-tech-park',
      vehicleId: v.id,
      departureAt: at('2026-11-25T03:00:00Z'),
      seats: 3,
      zoneIds: ['z-hsr', 'z-btm'],
      notes: '  Main   gate ',
    };
    const bad = (await api
      .offerRide({ ...base, departureAt: at('2026-11-24T02:05:00Z'), seats: 4, zoneIds: [] })
      .catch((e: ApiError) => e)) as ApiError;
    expect(bad.fieldErrors.map((f) => f.field).sort()).toEqual(['departureAt', 'seats', 'zoneIds']);
    const ride = await api.offerRide(base);
    expect(ride).toMatchObject({
      isMine: true,
      seatsAvailable: 3,
      notes: 'Main gate',
      areas: [{ name: 'HSR Layout' }, { name: 'BTM Layout' }],
    });
    expect(await code(api.offerRide({ ...base, departureAt: at('2026-11-25T04:00:00Z') }))).toBe('RIDE_EXISTS');
    await expect(
      api.offerRide({ ...base, direction: 'EVENING', departureAt: at('2026-11-25T12:30:00Z') }),
    ).resolves.toBeTruthy();
  });

  it('a seat request is confirmed by a sample driver, and the seat count follows', async () => {
    await newMember();
    const [ride] = await api.searchRides({ date: '2026-11-24', direction: 'MORNING', zoneId: 'z-koramangala' });
    expect(await code(api.requestSeat(ride.id, 'z-whitefield'))).toBe('VALIDATION_FAILED');
    const asked = await api.requestSeat(ride.id, 'z-koramangala');
    expect(asked.myBooking).toMatchObject({ status: 'REQUESTED', zone: { name: 'Koramangala' } });
    expect(await code(api.requestSeat(ride.id, 'z-koramangala'))).toBe('CONFLICT');
    advance(6_000);
    const confirmed = await api.getRide(ride.id);
    expect(confirmed.myBooking?.status).toBe('CONFIRMED');
    expect(confirmed.seatsAvailable).toBe(0);
    // A full ride drops out of search, but stays visible to the person on it.
    expect((await api.searchRides({ zoneId: 'z-koramangala', date: '2026-11-24', direction: 'MORNING' })).length).toBe(
      0,
    );
    const trips = await api.myTrips('upcoming');
    expect(trips.map((t) => t.ride.id)).toEqual([ride.id]);
    // Only one morning seat a day.
    const other = (await api.searchRides({ date: '2026-11-24', direction: 'MORNING' }))[0];
    expect(await code(api.requestSeat(other.id, other.areas[0].id))).toBe('CONFLICT');
    await api.cancelBooking(confirmed.myBooking!.id);
    expect((await api.getRide(ride.id)).seatsAvailable).toBe(1);
  });

  it('the driver sees requests and accepts or declines them; cancelling tells everyone', async () => {
    await newMember();
    const v = await api.createVehicle({
      category: 'CAR',
      make: 'Tata',
      model: 'Nexon',
      color: null,
      registrationNumber: 'KA02MN1111',
      passengerCapacity: 2,
      acceptSafetyRules: true,
    });
    const ride = await api.offerRide({
      direction: 'EVENING',
      officeId: 'off-tech-park',
      vehicleId: v.id,
      departureAt: at('2026-11-24T12:30:00Z'),
      seats: 1,
      zoneIds: ['z-hsr'],
      notes: null,
    });
    expect(ride.requests).toEqual([]);
    advance(21_000);
    const withRequest = await api.getRide(ride.id);
    expect(withRequest.requests).toHaveLength(1);
    expect(withRequest.requests[0]).toMatchObject({ status: 'REQUESTED', passenger: { name: 'Meera Pillai' } });

    const accepted = await api.respondToRequest(withRequest.requests[0].id, true);
    expect(accepted.seatsAvailable).toBe(0);
    expect(await code(api.updateRide(ride.id, { seats: 0 }))).toBe('VALIDATION_FAILED');
    expect(await code(api.updateRide(ride.id, { seats: 3 }))).toBe('VALIDATION_FAILED'); // more than the car carries

    await api.cancelRide(ride.id, 'Working late');
    await api.logout();
    await api.login('meera@acme.test', DEMO_PASSWORD);
    const seen = await api.getRide(ride.id);
    expect(seen).toMatchObject({
      state: 'CANCELLED',
      cancelReason: 'Working late',
      myBooking: { status: 'CANCELLED' },
    });
  });

  it('a ride you are not part of and cannot join looks like it does not exist', async () => {
    await newMember();
    const v = await api.createVehicle({
      category: 'CAR',
      make: 'Tata',
      model: 'Nexon',
      color: null,
      registrationNumber: 'KA02MN1111',
      passengerCapacity: 3,
      acceptSafetyRules: true,
    });
    const ride = await api.offerRide({
      direction: 'EVENING',
      officeId: 'off-tech-park',
      vehicleId: v.id,
      departureAt: at('2026-11-24T12:30:00Z'),
      seats: 2,
      zoneIds: ['z-hsr'],
      notes: null,
    });
    await api.cancelRide(ride.id, null);
    await api.logout();
    await api.login('priya@acme.test', DEMO_PASSWORD);
    expect(await code(api.getRide(ride.id))).toBe('NOT_FOUND');
  });

  it('departed rides move to the past', async () => {
    await api.login('priya@acme.test', DEMO_PASSWORD);
    const before = await api.myRides('upcoming');
    const first = before[0];
    clock = new Date(Date.parse(first.departureAt) + 60_000);
    const past = await api.myRides('past');
    expect(past.find((r) => r.id === first.id)?.state).toBe('DEPARTED');
  });
});

describe('deleting an account', () => {
  it('needs the password, and removes the person and their vehicles, commute and open rides', async () => {
    await newMember();
    const v = await api.createVehicle({
      category: 'CAR',
      make: 'Tata',
      model: 'Nexon',
      color: null,
      registrationNumber: 'KA02MN1111',
      passengerCapacity: 3,
      acceptSafetyRules: true,
    });
    const ride = await api.offerRide({
      direction: 'EVENING',
      officeId: 'off-tech-park',
      vehicleId: v.id,
      departureAt: at('2026-11-24T12:30:00Z'),
      seats: 2,
      zoneIds: ['z-hsr'],
      notes: null,
    });
    expect(await code(api.deleteAccount('Wrong-Password-99'))).toBe('INVALID_CREDENTIALS');
    await api.deleteAccount(PASSWORD);
    expect(await api.currentUser()).toBeNull();
    expect(await code(api.login('you@acme.test', PASSWORD))).toBe('INVALID_CREDENTIALS');
    await api.login('meera@acme.test', DEMO_PASSWORD);
    expect((await api.searchRides({})).some((r) => r.id === ride.id)).toBe(false);
  });

  it('keeps data across a page reload (same storage)', async () => {
    await newMember();
    const again = new DemoApi({ storage: store, now: () => clock });
    expect((await again.currentUser())?.email).toBe('you@acme.test');
  });
});
