import { describe, expect, it } from 'vitest';
import { Booking, Ride, User, Vehicle } from '../src/db/models.js';
import { seedDemo } from '../src/seed.js';
import { purgeDueAccounts } from '../src/services.js';
import { browser, car, errorCode, fields, makeCompany, member, PASSWORD, tomorrowAt, useDatabase } from './helpers.js';

useDatabase();

/** A tiny JPEG: start of image, a frame header with the given size, end of image. Enough for the server's checks. */
function jpeg(width: number, height: number, exif = false): string {
  const parts = [Buffer.from([0xff, 0xd8])];
  if (exif) {
    const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.alloc(10)]);
    const len = Buffer.alloc(2);
    len.writeUInt16BE(payload.length + 2);
    parts.push(Buffer.from([0xff, 0xe1]), len, payload);
  }
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0, 0, 0, 0, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  parts.push(sof, Buffer.from([0xff, 0xd9]));
  return `data:image/jpeg;base64,${Buffer.concat(parts).toString('base64')}`;
}

describe('profile and photo', () => {
  it('validates, tidies, and needs both halves of an emergency contact', async () => {
    await makeCompany();
    const { b } = await member('dana@acme.test');
    const bad = await b.patch('/api/me', { fullName: 'X', phone: '123' });
    expect(fields(bad)).toEqual(['fullName', 'phone']);
    const ok = await b.patch('/api/me', {
      fullName: '  Dana   Rao ',
      phone: '+91 98123-45678',
      emergencyContact: { name: 'Ravi', phone: '98765 43210' },
    });
    expect(ok.body.user.profile).toMatchObject({
      fullName: 'Dana Rao',
      phone: '+919812345678',
      emergencyContact: { name: 'Ravi', phone: '9876543210' },
    });
    expect(fields(await b.patch('/api/me', { emergencyContact: { name: 'Ravi', phone: '' } }))).toEqual([
      'emergencyContact.phone',
    ]);
    expect(errorCode(await b.patch('/api/me', { status: 'ACTIVE' }))).toBe('VALIDATION_FAILED'); // unknown fields refused
  });

  it('accepts a clean JPEG only, and shows it to coworkers only while allowed', async () => {
    await makeCompany();
    await makeCompany({ name: 'Beta', domain: 'beta.test' });
    const dana = await member('dana@acme.test');
    const sam = await member('sam@acme.test');
    const outsider = await member('ola@beta.test');

    expect(errorCode(await dana.b.put('/api/me/photo', { dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }))).toBe(
      'INVALID_IMAGE',
    );
    expect(errorCode(await dana.b.put('/api/me/photo', { dataUrl: jpeg(32, 32) }))).toBe('INVALID_IMAGE');
    expect((await dana.b.put('/api/me/photo', { dataUrl: jpeg(256, 256, true) })).body.error.message).toMatch(
      /camera data/,
    );

    const ok = await dana.b.put('/api/me/photo', { dataUrl: jpeg(256, 256) });
    const url = ok.body.user.profile.photoUrl as string;
    expect(url).toMatch(new RegExp(`^/api/users/${dana.id}/photo\\?v=`));
    const fetched = await sam.b.get(url);
    expect(fetched.status).toBe(200);
    expect(fetched.headers['content-type']).toBe('image/jpeg');
    expect(fetched.headers['cache-control']).toContain('private');
    expect((await outsider.b.get(url)).status).toBe(404);

    await dana.b.patch('/api/me', { showPhoto: false });
    expect((await sam.b.get(url)).status).toBe(404);
    expect((await dana.b.get(url)).status).toBe(200); // always visible to yourself
    expect((await dana.b.del('/api/me/photo')).body.user.profile.photoUrl).toBeNull();
  });
});

describe('vehicles', () => {
  const body = {
    category: 'CAR',
    make: 'Maruti Suzuki',
    model: 'Swift',
    color: 'White',
    registrationNumber: 'ka 01-ab 1234',
    passengerCapacity: 3,
    acceptSafetyRules: true,
  };

  it('adds a self-declared car with a normalised plate', async () => {
    await makeCompany();
    const { b } = await member('dana@acme.test');
    const res = await b.post('/api/vehicles', body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      registrationNumber: 'KA01AB1234',
      verificationStatus: 'SELF_DECLARED',
      eligibleForRides: true,
    });
  });

  it('enforces the rules', async () => {
    await makeCompany();
    const { b } = await member('dana@acme.test');
    expect(fields(await b.post('/api/vehicles', { ...body, acceptSafetyRules: false }))).toEqual(['acceptSafetyRules']);
    expect(fields(await b.post('/api/vehicles', { ...body, passengerCapacity: 7 }))).toEqual(['passengerCapacity']);
    expect(fields(await b.post('/api/vehicles', { ...body, registrationNumber: 'HELLO' }))).toEqual([
      'registrationNumber',
    ]);
    expect(errorCode(await b.post('/api/vehicles', { ...body, category: 'TWO_WHEELER', passengerCapacity: 1 }))).toBe(
      'TWO_WHEELERS_NOT_ENABLED',
    );
    await b.post('/api/vehicles', body);
    expect(errorCode(await b.post('/api/vehicles', { ...body, registrationNumber: 'KA01AB1234' }))).toBe(
      'VEHICLE_EXISTS',
    );
    for (let i = 0; i < 4; i++) await b.post('/api/vehicles', { ...body, registrationNumber: `KA02CD100${i}` });
    expect(errorCode(await b.post('/api/vehicles', { ...body, registrationNumber: 'KA02CD1009' }))).toBe(
      'VEHICLE_LIMIT_REACHED',
    );
  });

  it('a bike carries one pillion where the company allows it', async () => {
    await makeCompany({ allowTwoWheelers: true });
    const { b } = await member('dana@acme.test');
    const res = await b.post('/api/vehicles', { ...body, category: 'TWO_WHEELER', passengerCapacity: 2 });
    expect(fields(res)).toEqual(['passengerCapacity']);
    expect((await b.post('/api/vehicles', { ...body, category: 'TWO_WHEELER', passengerCapacity: 1 })).status).toBe(
      201,
    );
  });

  it("other people's vehicles do not exist for you", async () => {
    await makeCompany();
    const dana = await member('dana@acme.test');
    const sam = await member('sam@acme.test');
    const id = await car(dana.b);
    expect((await sam.b.patch(`/api/vehicles/${id}`, { color: 'Red' })).status).toBe(404);
    expect((await sam.b.del(`/api/vehicles/${id}`)).status).toBe(404);
    expect((await sam.b.get('/api/vehicles')).body).toEqual([]);
    expect((await sam.b.del('/api/vehicles/not-an-id')).status).toBe(404);
  });

  it('a vehicle in an upcoming ride can only change colour; a review resets when its identity changes', async () => {
    const co = await makeCompany();
    const { b } = await member('dana@acme.test');
    const id = await car(b);
    await Vehicle.updateOne({ _id: id }, { verificationStatus: 'VERIFIED' });
    const ride = await b.post('/api/rides', {
      direction: 'MORNING',
      officeId: co.officeId,
      vehicleId: id,
      departureAt: tomorrowAt(),
      seats: 2,
      zoneIds: [co.zones.Indiranagar],
    });
    expect((await b.patch(`/api/vehicles/${id}`, { color: 'Red' })).body.verificationStatus).toBe('VERIFIED');
    expect(errorCode(await b.patch(`/api/vehicles/${id}`, { passengerCapacity: 2 }))).toBe('VEHICLE_IN_USE');
    expect(errorCode(await b.del(`/api/vehicles/${id}`))).toBe('VEHICLE_IN_USE');
    await b.post(`/api/rides/${ride.body.id}/cancel`);
    expect((await b.patch(`/api/vehicles/${id}`, { model: 'Dzire' })).body.verificationStatus).toBe('SELF_DECLARED');
    expect((await b.del(`/api/vehicles/${id}`)).status).toBe(204);
  });
});

describe('commute', () => {
  it('one per direction, with company places only and a sensible window', async () => {
    const co = await makeCompany();
    const other = await makeCompany({ name: 'Beta', domain: 'beta.test' });
    const { b } = await member('dana@acme.test');
    const good = {
      officeId: co.officeId,
      zoneId: co.zones.Indiranagar,
      startMin: 510,
      endMin: 555,
      weekdays: [5, 1, 3, 3],
      vehiclePreference: 'ANY',
      maxDetourMin: 10,
    };
    const res = await b.put('/api/commute/morning', good);
    expect(res.body).toMatchObject({
      direction: 'MORNING',
      zone: { name: 'Indiranagar' },
      weekdays: [1, 3, 5],
      paused: false,
    });
    expect(res.body.approxDistanceKm).toBeGreaterThan(4);
    expect(
      fields(
        await b.put('/api/commute/evening', { ...good, zoneId: other.zones.Indiranagar, officeId: other.officeId }),
      ),
    ).toEqual(['officeId', 'zoneId']);
    expect(fields(await b.put('/api/commute/evening', { ...good, endMin: 515, weekdays: [] }))).toEqual([
      'weekdays',
      'window',
    ]);
    expect(fields(await b.put('/api/commute/evening', { ...good, vehiclePreference: 'TWO_WHEELER' }))).toEqual([
      'vehiclePreference',
    ]);
    expect((await b.patch('/api/commute/morning', { paused: true })).body.paused).toBe(true);
    expect((await b.put('/api/commute/morning', good)).body.paused).toBe(true); // editing keeps the pause
    expect((await b.get('/api/commute')).body).toHaveLength(1);
    expect((await b.del('/api/commute/morning')).status).toBe(204);
    expect((await b.del('/api/commute/morning')).status).toBe(404);
    expect((await b.get('/api/commute/noon')).status).toBe(404);
  });
});

describe('rides', () => {
  async function driverWithRide(seats = 2, capacity = 3) {
    const co = await makeCompany();
    const d = await member('dana@acme.test', 'DRIVER', 'Dana Rao');
    const vehicleId = await car(d.b, capacity);
    const res = await d.b.post('/api/rides', {
      direction: 'MORNING',
      officeId: co.officeId,
      vehicleId,
      departureAt: tomorrowAt(),
      seats,
      zoneIds: [co.zones.Indiranagar, co.zones.Koramangala],
      notes: '  Main  gate ',
    });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return { co, d, vehicleId, ride: res.body };
  }

  it('offers a ride with checks on who, what, when and where', async () => {
    const co = await makeCompany();
    const rider = await member('rina@acme.test', 'PASSENGER');
    expect(
      errorCode(
        await rider.b.post('/api/rides', {
          direction: 'MORNING',
          officeId: co.officeId,
          vehicleId: 'x',
          departureAt: tomorrowAt(),
          seats: 1,
          zoneIds: [],
        }),
      ),
    ).toBe('NOT_A_DRIVER');

    const { b } = await member('dana@acme.test', 'DRIVER');
    const vehicleId = await car(b, 3);
    const base = {
      direction: 'MORNING',
      officeId: co.officeId,
      vehicleId,
      departureAt: tomorrowAt(),
      seats: 3,
      zoneIds: [co.zones.Indiranagar],
    };
    const bad = await b.post('/api/rides', {
      ...base,
      departureAt: new Date(Date.now() + 60_000).toISOString(),
      seats: 4,
      zoneIds: [],
    });
    expect(fields(bad)).toEqual(['departureAt', 'seats', 'zoneIds']);
    expect(fields(await b.post('/api/rides', { ...base, departureAt: '2026-11-25T08:30:00' }))).toEqual([
      'departureAt',
    ]); // no time zone
    const ok = await b.post('/api/rides', base);
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({
      isMine: true,
      state: 'OPEN',
      seatsAvailable: 3,
      areas: [{ name: 'Indiranagar' }],
      office: { name: 'Head Office' },
    });
    expect(errorCode(await b.post('/api/rides', { ...base, departureAt: tomorrowAt('09:30') }))).toBe('RIDE_EXISTS');
    expect(
      (await b.post('/api/rides', { ...base, direction: 'EVENING', departureAt: tomorrowAt('18:00') })).status,
    ).toBe(201);
  });

  it("search shows coworkers' open rides with seats, never your own, another company's, or an ineligible vehicle's", async () => {
    const { co, d, vehicleId, ride } = await driverWithRide();
    await makeCompany({ name: 'Beta', domain: 'beta.test' });
    const rider = await member('rina@acme.test', 'PASSENGER');
    const outsider = await member('ola@beta.test', 'PASSENGER');

    const found = await rider.b.get('/api/rides');
    expect(found.body.map((r: { id: string }) => r.id)).toEqual([ride.id]);
    const json = JSON.stringify(found.body);
    expect(json).not.toMatch(/KA01AB1\d{3}/); // full plate
    expect(json).toMatch(/••••••/);
    expect(json).not.toContain('9800000000'); // driver's phone
    expect(json).not.toContain('dana@acme.test'); // driver's email
    expect(found.body[0]).toMatchObject({
      notes: 'Main gate',
      driver: { name: 'Dana Rao' },
      isMine: false,
      requests: [],
    });

    expect((await d.b.get('/api/rides')).body).toEqual([]);
    expect((await outsider.b.get('/api/rides')).body).toEqual([]);
    expect((await outsider.b.get(`/api/rides/${ride.id}`)).status).toBe(404);
    expect((await rider.b.get(`/api/rides?zoneId=${co.zones['HSR Layout']}`)).body).toEqual([]);
    expect((await rider.b.get(`/api/rides?zoneId=${co.zones.Koramangala}&direction=MORNING`)).body).toHaveLength(1);

    await Vehicle.updateOne({ _id: vehicleId }, { verificationStatus: 'REJECTED' });
    expect((await rider.b.get('/api/rides')).body).toEqual([]);
    expect((await rider.b.get(`/api/rides/${ride.id}`)).status).toBe(404);
  });

  it('request, accept, give up: seats follow, and one seat per direction per day', async () => {
    const { co, d, ride } = await driverWithRide(1);
    const rider = await member('rina@acme.test', 'PASSENGER', 'Rina Das');

    expect(fields(await rider.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones['HSR Layout'] }))).toEqual([
      'zoneId',
    ]);
    const asked = await rider.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Koramangala });
    expect(asked.status).toBe(201);
    expect(asked.body.myBooking).toMatchObject({ status: 'REQUESTED', zone: { name: 'Koramangala' } });
    expect(errorCode(await rider.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Koramangala }))).toBe(
      'CONFLICT',
    );
    expect(errorCode(await d.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Koramangala }))).toBe(
      'CONFLICT',
    ); // your own ride

    const driverView = await d.b.get(`/api/rides/${ride.id}`);
    expect(driverView.body.requests).toHaveLength(1);
    expect(driverView.body.requests[0].passenger).toMatchObject({ name: 'Rina Das' });
    expect(JSON.stringify(driverView.body)).not.toContain('9800000000');

    const bookingId = driverView.body.requests[0].id;
    const accepted = await d.b.post(`/api/bookings/${bookingId}/respond`, { accept: true });
    expect(accepted.body.seatsAvailable).toBe(0);
    expect((await rider.b.get(`/api/rides/${ride.id}`)).body.myBooking.status).toBe('CONFIRMED');
    expect((await rider.b.get('/api/trips')).body.map((t: { ride: { id: string } }) => t.ride.id)).toEqual([ride.id]);

    // The full ride leaves search, can't drop below its confirmed seat, and the rider can't hold two morning seats that day.
    const other = await member('omar@acme.test', 'PASSENGER');
    expect((await other.b.get('/api/rides')).body).toEqual([]);
    expect(fields(await d.b.patch(`/api/rides/${ride.id}`, { seats: 0 }))).toEqual(['seats']);

    const d2 = await member('ed@acme.test', 'DRIVER');
    const v2 = await car(d2.b);
    const ride2 = (
      await d2.b.post('/api/rides', {
        direction: 'MORNING',
        officeId: co.officeId,
        vehicleId: v2,
        departureAt: tomorrowAt('09:00'),
        seats: 2,
        zoneIds: [co.zones.Indiranagar],
      })
    ).body;
    const clash = await rider.b.post(`/api/rides/${ride2.id}/requests`, { zoneId: co.zones.Indiranagar });
    expect(errorCode(clash)).toBe('CONFLICT');
    expect(clash.body.error.message).toMatch(/another morning ride that day/);

    expect((await rider.b.post(`/api/bookings/${bookingId}/cancel`)).status).toBe(204);
    expect((await d.b.get(`/api/rides/${ride.id}`)).body.seatsAvailable).toBe(1);
    expect((await rider.b.post(`/api/rides/${ride2.id}/requests`, { zoneId: co.zones.Indiranagar })).status).toBe(201);
  });

  it('two acceptances racing for the last seat: exactly one wins', async () => {
    const { co, d, ride } = await driverWithRide(1);
    const r1 = await member('r1@acme.test', 'PASSENGER');
    const r2 = await member('r2@acme.test', 'PASSENGER');
    await r1.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar });
    await r2.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar });
    const ids = (await d.b.get(`/api/rides/${ride.id}`)).body.requests.map((r: { id: string }) => r.id);
    const results = await Promise.all(
      ids.map((id: string) => d.b.post(`/api/bookings/${id}/respond`, { accept: true })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await Booking.countDocuments({ status: 'CONFIRMED' })).toBe(1);
    expect((await Ride.findById(ride.id))!.seatsAvailable).toBe(0);
  });

  it('a seat request from someone else cannot be answered by a stranger', async () => {
    const { co, ride } = await driverWithRide();
    const rider = await member('rina@acme.test', 'PASSENGER');
    const stranger = await member('sam@acme.test', 'DRIVER');
    const id = (await rider.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar })).body.myBooking
      .id;
    expect((await stranger.b.post(`/api/bookings/${id}/respond`, { accept: true })).status).toBe(404);
    expect((await stranger.b.post(`/api/bookings/${id}/cancel`)).status).toBe(404);
  });

  it('cancelling a ride cancels every request and tells the riders why', async () => {
    const { co, d, ride } = await driverWithRide();
    const rider = await member('rina@acme.test', 'PASSENGER');
    await rider.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar });
    const cancelled = await d.b.post(`/api/rides/${ride.id}/cancel`, { reason: 'Working late' });
    expect(cancelled.body.state).toBe('CANCELLED');
    expect(errorCode(await d.b.post(`/api/rides/${ride.id}/cancel`))).toBe('INVALID_STATE');
    const seen = await rider.b.get(`/api/rides/${ride.id}`);
    expect(seen.body).toMatchObject({
      state: 'CANCELLED',
      cancelReason: 'Working late',
      myBooking: { status: 'CANCELLED' },
    });
    expect((await rider.b.get('/api/trips?scope=past')).body).toHaveLength(1);
    expect((await d.b.get('/api/rides/mine?scope=past')).body[0].id).toBe(ride.id);
  });

  it('seats can go up and down, never below what is taken or above the vehicle', async () => {
    const { co, d, ride } = await driverWithRide(2, 3);
    const rider = await member('rina@acme.test', 'PASSENGER');
    const id = (await rider.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar })).body.myBooking
      .id;
    await d.b.post(`/api/bookings/${id}/respond`, { accept: true });
    expect((await d.b.patch(`/api/rides/${ride.id}`, { seats: 3 })).body).toMatchObject({
      seatsOffered: 3,
      seatsAvailable: 2,
    });
    expect(fields(await d.b.patch(`/api/rides/${ride.id}`, { seats: 4 }))).toEqual(['seats']);
    expect((await d.b.patch(`/api/rides/${ride.id}`, { seats: 1, notes: '' })).body).toMatchObject({
      seatsOffered: 1,
      seatsAvailable: 0,
      notes: null,
    });
  });
});

describe('deleting an account', () => {
  it('needs the password; after the grace period removes the person and their things; cancels rides and frees seats at once', async () => {
    const co = await makeCompany();
    const d = await member('dana@acme.test', 'DRIVER');
    const vehicleId = await car(d.b);
    const mine = (
      await d.b.post('/api/rides', {
        direction: 'MORNING',
        officeId: co.officeId,
        vehicleId,
        departureAt: tomorrowAt(),
        seats: 2,
        zoneIds: [co.zones.Indiranagar],
      })
    ).body;

    const other = await member('ed@acme.test', 'DRIVER');
    const v2 = await car(other.b);
    const theirs = (
      await other.b.post('/api/rides', {
        direction: 'EVENING',
        officeId: co.officeId,
        vehicleId: v2,
        departureAt: tomorrowAt('18:00'),
        seats: 1,
        zoneIds: [co.zones.Indiranagar],
      })
    ).body;
    const bid = (await d.b.post(`/api/rides/${theirs.id}/requests`, { zoneId: co.zones.Indiranagar })).body.myBooking
      .id;
    await other.b.post(`/api/bookings/${bid}/respond`, { accept: true });

    expect(errorCode(await d.b.post('/api/me/delete', { password: 'Wrong-Password-99' }))).toBe('INVALID_CREDENTIALS');
    const asked = await d.b.post('/api/me/delete', { password: PASSWORD });
    expect(asked.status).toBe(202);
    expect(new Date(asked.body.deletionScheduledFor).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    // Straight away: signed out everywhere, rides cancelled, seats given back.
    expect((await d.b.get('/api/auth/me')).body.user).toBeNull();
    expect((await Ride.findById(mine.id))!.status).toBe('CANCELLED');
    expect((await Ride.findById(theirs.id))!.seatsAvailable).toBe(1);

    // During the grace period they can sign in and keep the account.
    const back = browser();
    expect((await back.post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD })).body.user.status).toBe(
      'DELETION_PENDING',
    );
    expect(errorCode(await back.get('/api/vehicles'))).toBe('ACCOUNT_NOT_ACTIVE');
    expect((await back.post('/api/me/keep')).body.user.status).toBe('ACTIVE');

    // Asked again and left: after the date, the account and its things are gone.
    await back.post('/api/me/delete', { password: PASSWORD });
    expect(await purgeDueAccounts(new Date(Date.now() + 8 * 86_400_000))).toBe(1);
    expect(await User.exists({ email: 'dana@acme.test' })).toBeNull();
    expect(await Vehicle.countDocuments({ _id: vehicleId })).toBe(0);
    expect((await browser().post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD })).status).toBe(401);
  });
});

describe('sample data', () => {
  it('creates the demo company, people and upcoming rides, and is safe to run twice', async () => {
    const first = await seedDemo();
    const second = await seedDemo();
    expect(first.users).toBe(7);
    expect(second.rides).toBe(first.rides);
    expect(await User.countDocuments()).toBe(7);
    const res = await browser().post('/api/auth/login', { email: 'priya@acme.test', password: 'Demo-Commute-2026' });
    expect(res.status).toBe(200);
  });
});
