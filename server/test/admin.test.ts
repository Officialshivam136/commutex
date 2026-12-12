import { describe, expect, it } from 'vitest';
import { AuditLog, Booking, Outbox, Ride, Session, User, Vehicle } from '../src/db/models.js';
import { browser, car, errorCode, fields, makeCompany, member, PASSWORD, tomorrowAt, useDatabase } from './helpers.js';

useDatabase();

/** YYYY-MM-DD, India calendar day, n days from today. */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10);

const lastCode = async (email: string) =>
  (await Outbox.findOne({ to: email, code: { $ne: null } }).sort({ createdAt: -1 }))?.code;

describe('company approval policy', () => {
  it('with ADMIN_APPROVAL a verified email waits for an admin, who is notified and approves', async () => {
    await makeCompany({ verificationPolicy: 'ADMIN_APPROVAL' });
    const admin = await member('hr@acme.test', 'PASSENGER', 'Asha Menon', 'COMPANY_ADMIN');
    const b = browser();
    await b.post('/api/auth/register', { email: 'new@acme.test', password: PASSWORD });
    const verified = await b.post('/api/auth/verify-email', {
      email: 'new@acme.test',
      code: (await lastCode('new@acme.test'))!,
    });
    expect(verified.body.user).toMatchObject({ status: 'PENDING_APPROVAL', companyApproved: false });
    expect(errorCode(await b.get('/api/rides'))).toBe('ACCOUNT_NOT_ACTIVE');

    const inbox = await admin.b.get('/api/notifications');
    expect(inbox.body.items[0]).toMatchObject({ type: 'APPROVAL_NEEDED' });
    const waiting = await admin.b.get('/api/admin/people?status=PENDING_APPROVAL');
    expect(waiting.body.items.map((p: { email: string }) => p.email)).toEqual(['new@acme.test']);
    expect(JSON.stringify(waiting.body)).not.toMatch(/phone|emergency/i);

    const id = waiting.body.items[0].id;
    expect((await admin.b.post(`/api/admin/people/${id}/approve`)).body.status).toBe('ACTIVE');
    expect((await b.get('/api/auth/me')).body.user).toMatchObject({ status: 'ACTIVE', companyApproved: true });
    expect(await AuditLog.exists({ action: 'USER_APPROVED', targetId: id })).toBeTruthy();
  });
});

describe('admin access', () => {
  it('is for admins only, and only for their own company', async () => {
    await makeCompany();
    await makeCompany({ name: 'Beta', domain: 'beta.test' });
    const employee = await member('dana@acme.test');
    const betaAdmin = await member('boss@beta.test', 'PASSENGER', 'Boss', 'COMPANY_ADMIN');
    const acmeAdmin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    expect(errorCode(await employee.b.get('/api/admin/people'))).toBe('FORBIDDEN');
    expect(errorCode(await acmeAdmin.b.get('/api/platform/companies'))).toBe('FORBIDDEN');
    // Another company's people simply do not exist for this admin.
    expect((await betaAdmin.b.get('/api/admin/people')).body.items.map((p: { email: string }) => p.email)).toEqual([
      'boss@beta.test',
    ]);
    expect((await betaAdmin.b.post(`/api/admin/people/${employee.id}/suspend`, { reason: 'test' })).status).toBe(404);
    // A company admin cannot reach into another company by passing companyId.
    const other = await User.findOne({ email: 'boss@beta.test' });
    expect(
      (await acmeAdmin.b.get(`/api/admin/people?companyId=${other!.companyId}`)).body.items.every(
        (p: { email: string }) => p.email.endsWith('@acme.test'),
      ),
    ).toBe(true);
  });
});

describe('suspension', () => {
  it('takes effect at once: signed out, cannot sign in, rides cancelled and riders told; reinstating restores access', async () => {
    const co = await makeCompany();
    const admin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    const d = await member('dana@acme.test', 'DRIVER', 'Dana');
    const rider = await member('rina@acme.test', 'PASSENGER', 'Rina');
    const vehicleId = await car(d.b);
    const ride = (
      await d.b.post('/api/rides', {
        direction: 'MORNING',
        officeId: co.officeId,
        vehicleId,
        departureAt: tomorrowAt(),
        seats: 2,
        zoneIds: [co.zones.Indiranagar],
      })
    ).body;
    await rider.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar });

    expect(fields(await admin.b.post(`/api/admin/people/${d.id}/suspend`, {}))).toEqual(['reason']);
    expect(errorCode(await admin.b.post(`/api/admin/people/${admin.id}/suspend`, { reason: 'oops' }))).toBe(
      'INVALID_STATE',
    );
    expect(
      (await admin.b.post(`/api/admin/people/${d.id}/suspend`, { reason: 'Unsafe driving reported' })).body.status,
    ).toBe('SUSPENDED');

    expect((await d.b.get('/api/auth/me')).body.user).toBeNull();
    expect(await Session.countDocuments({ userId: d.id })).toBe(0);
    expect(errorCode(await browser().post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD }))).toBe(
      'ACCOUNT_SUSPENDED',
    );
    expect((await Ride.findById(ride.id))!.status).toBe('CANCELLED');
    expect(await Booking.countDocuments({ active: true })).toBe(0);
    expect(
      (await rider.b.get('/api/notifications')).body.items.some((n: { type: string }) => n.type === 'RIDE_CANCELLED'),
    ).toBe(true);

    expect((await admin.b.post(`/api/admin/people/${d.id}/reinstate`)).body.status).toBe('ACTIVE');
    expect((await browser().post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD })).status).toBe(200);
    expect((await admin.b.get('/api/admin/audit')).body.items.map((a: { action: string }) => a.action)).toEqual([
      'USER_REINSTATED',
      'USER_SUSPENDED',
    ]);
  });

  it('admins can make other members admins, but not change themselves', async () => {
    await makeCompany();
    const admin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    const d = await member('dana@acme.test');
    expect((await admin.b.post(`/api/admin/people/${d.id}/role`, { role: 'COMPANY_ADMIN' })).body.role).toBe(
      'COMPANY_ADMIN',
    );
    expect(errorCode(await admin.b.post(`/api/admin/people/${admin.id}/role`, { role: 'EMPLOYEE' }))).toBe(
      'INVALID_STATE',
    );
    expect(errorCode(await admin.b.post(`/api/admin/people/${d.id}/role`, { role: 'PLATFORM_ADMIN' }))).toBe(
      'VALIDATION_FAILED',
    );
  });
});

describe('vehicle review', () => {
  it('lists plates masked; showing the full plate is audited; verify and reject tell the owner', async () => {
    await makeCompany();
    const admin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    const d = await member('dana@acme.test', 'DRIVER');
    const vehicleId = await car(d.b);
    const list = await admin.b.get('/api/admin/vehicles?status=SELF_DECLARED');
    expect(list.body.items[0].registrationMasked).toMatch(/^•+\d{4}$/);
    expect(JSON.stringify(list.body)).not.toMatch(/KA01AB\d{4}/);
    const full = await admin.b.get(`/api/admin/vehicles/${vehicleId}/registration`);
    expect(full.body.registrationNumber).toMatch(/^KA01AB\d{4}$/);
    expect(await AuditLog.exists({ action: 'VEHICLE_REGISTRATION_VIEWED', targetId: vehicleId })).toBeTruthy();

    expect(fields(await admin.b.post(`/api/admin/vehicles/${vehicleId}/reject`, {}))).toEqual(['note']);
    await admin.b.post(`/api/admin/vehicles/${vehicleId}/reject`, { note: 'Plate photo unreadable' });
    expect((await d.b.get('/api/vehicles')).body[0]).toMatchObject({
      verificationStatus: 'REJECTED',
      eligibleForRides: false,
    });
    await admin.b.post(`/api/admin/vehicles/${vehicleId}/verify`, {
      documentsChecked: true,
      insuranceValidUntil: inDays(200),
    });
    expect((await Vehicle.findById(vehicleId))!.verificationStatus).toBe('VERIFIED');
    const types = (await d.b.get('/api/notifications')).body.items.map((n: { type: string }) => n.type);
    expect(types).toEqual(['VEHICLE_VERIFIED', 'VEHICLE_REJECTED']);
  });

  it('rejecting a vehicle cancels its rides ahead, frees the seats and tells the riders', async () => {
    const co = await makeCompany();
    const admin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    const d = await member('dana@acme.test', 'DRIVER', 'Dana');
    const rider = await member('rina@acme.test', 'PASSENGER', 'Rina');
    const vehicleId = await car(d.b);
    const ride = (
      await d.b.post('/api/rides', {
        direction: 'MORNING',
        officeId: co.officeId,
        vehicleId,
        departureAt: tomorrowAt(),
        seats: 2,
        zoneIds: [co.zones.Indiranagar],
      })
    ).body;
    await rider.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar });
    const booking = (await Booking.findOne({ rideId: ride.id }))!;
    expect((await d.b.post(`/api/bookings/${booking._id}/respond`, { accept: true })).status).toBe(200);

    await admin.b.post(`/api/admin/vehicles/${vehicleId}/reject`, { note: 'Registration does not match' });
    expect((await Ride.findById(ride.id))!.status).toBe('CANCELLED');
    expect(await Booking.countDocuments({ rideId: ride.id, active: true })).toBe(0);
    expect((await rider.b.get('/api/notifications')).body.items.map((n: { type: string }) => n.type)).toContain(
      'RIDE_CANCELLED',
    );
  });
});

describe('driver documents', () => {
  it('verifying needs the admin to confirm the licence, registration and insurance, with a valid insurance date', async () => {
    await makeCompany();
    const admin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    const d = await member('dana@acme.test', 'DRIVER');
    const vehicleId = await car(d.b);
    const verify = (body: object) => admin.b.post(`/api/admin/vehicles/${vehicleId}/verify`, body);

    expect(fields(await verify({}))).toEqual(['documentsChecked', 'insuranceValidUntil']);
    expect(fields(await verify({ documentsChecked: false, insuranceValidUntil: inDays(100) }))).toEqual([
      'documentsChecked',
    ]);
    expect(fields(await verify({ documentsChecked: true, insuranceValidUntil: inDays(-1) }))).toEqual([
      'insuranceValidUntil',
    ]);
    expect(fields(await verify({ documentsChecked: true, insuranceValidUntil: inDays(2000) }))).toEqual([
      'insuranceValidUntil',
    ]);
    expect(fields(await verify({ documentsChecked: true, insuranceValidUntil: 'soon' }))).toEqual([
      'insuranceValidUntil',
    ]);
    expect((await Vehicle.findById(vehicleId))!.verificationStatus).toBe('SELF_DECLARED');

    expect((await verify({ documentsChecked: true, insuranceValidUntil: inDays(100) })).status).toBe(200);
    const row = (await admin.b.get('/api/admin/vehicles?status=VERIFIED')).body.items[0];
    expect(row).toMatchObject({ status: 'VERIFIED', insuranceValidUntil: inDays(100) });
    expect(row.documentsCheckedAt).toBeTruthy();
    expect((await d.b.get('/api/vehicles')).body[0].insuranceValidUntil).toBe(inDays(100));
    expect(await AuditLog.exists({ action: 'VEHICLE_VERIFIED', targetId: vehicleId })).toBeTruthy();
  });

  it('changing a verified vehicle, or rejecting it, clears the recorded checks', async () => {
    await makeCompany();
    const admin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    const d = await member('dana@acme.test', 'DRIVER');
    const vehicleId = await car(d.b);
    await admin.b.post(`/api/admin/vehicles/${vehicleId}/verify`, {
      documentsChecked: true,
      insuranceValidUntil: inDays(100),
    });
    await d.b.patch(`/api/vehicles/${vehicleId}`, { registrationNumber: 'KA02CD4321' });
    const after = (await Vehicle.findById(vehicleId))!;
    expect([after.verificationStatus, after.documentsCheckedAt, after.insuranceValidUntil]).toEqual([
      'SELF_DECLARED',
      null,
      null,
    ]);
    await admin.b.post(`/api/admin/vehicles/${vehicleId}/verify`, {
      documentsChecked: true,
      insuranceValidUntil: inDays(100),
    });
    await admin.b.post(`/api/admin/vehicles/${vehicleId}/reject`, { note: 'Insurance copy unreadable' });
    expect((await Vehicle.findById(vehicleId))!.insuranceValidUntil).toBeNull();
  });

  it('when the company requires verification, expired insurance stops rides, weekly rides and shows the reason', async () => {
    const co = await makeCompany({ requireVehicleVerification: true });
    const admin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    const d = await member('dana@acme.test', 'DRIVER');
    const vehicleId = await car(d.b);
    const offer = () =>
      d.b.post('/api/rides', {
        direction: 'MORNING',
        officeId: co.officeId,
        vehicleId,
        departureAt: tomorrowAt(),
        seats: 1,
        zoneIds: [co.zones.Indiranagar],
      });

    expect(errorCode(await offer())).toBe('VEHICLE_NOT_ELIGIBLE'); // not verified yet
    await admin.b.post(`/api/admin/vehicles/${vehicleId}/verify`, {
      documentsChecked: true,
      insuranceValidUntil: inDays(30),
    });
    expect((await d.b.get('/api/vehicles')).body[0]).toMatchObject({ eligibleForRides: true, ineligibleReason: null });
    const ride = await offer();
    expect(ride.status).toBe(201);

    // The policy runs out: still "Verified", but it can no longer carry anyone.
    await Vehicle.updateOne({ _id: vehicleId }, { insuranceValidUntil: new Date(Date.now() - 2 * 86_400_000) });
    expect((await d.b.get('/api/vehicles')).body[0]).toMatchObject({
      verificationStatus: 'VERIFIED',
      eligibleForRides: false,
      ineligibleReason: 'INSURANCE_EXPIRED',
    });
    await Ride.deleteMany({});
    expect(errorCode(await offer())).toBe('VEHICLE_NOT_ELIGIBLE');
    expect(
      errorCode(
        await d.b.post('/api/schedules', {
          direction: 'MORNING',
          officeId: co.officeId,
          vehicleId,
          time: '08:30',
          weekdays: [1, 2, 3],
          seats: 1,
          zoneIds: [co.zones.Indiranagar],
          notes: null,
        }),
      ),
    ).toBe('VEHICLE_NOT_ELIGIBLE');

    // Its last valid day still counts.
    await Vehicle.updateOne({ _id: vehicleId }, { insuranceValidUntil: new Date(Date.now() + 5.5 * 3600_000) });
    expect((await d.b.get('/api/vehicles')).body[0].eligibleForRides).toBe(true);
  });

  it('a company that does not require verification is not affected by insurance dates', async () => {
    const co = await makeCompany();
    const d = await member('dana@acme.test', 'DRIVER');
    const vehicleId = await car(d.b);
    const ride = await d.b.post('/api/rides', {
      direction: 'MORNING',
      officeId: co.officeId,
      vehicleId,
      departureAt: tomorrowAt(),
      seats: 1,
      zoneIds: [co.zones.Indiranagar],
    });
    expect(ride.status).toBe(201);
  });
});

describe('API responses', () => {
  it('are never cached, since they hold personal data', async () => {
    await makeCompany();
    const m = await member('dana@acme.test');
    const res = await m.b.get('/api/auth/me');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers.etag).toBeUndefined();
  });
});

describe('company settings and places', () => {
  it('admins add, rename and retire places; retired places cannot be chosen any more', async () => {
    await makeCompany();
    const admin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    const d = await member('dana@acme.test');
    expect(fields(await admin.b.post('/api/admin/zones', { name: 'Paris', lat: 48.85, lng: 2.35 }))).toEqual([
      'lat',
      'lng',
    ]);
    const added = await admin.b.post('/api/admin/zones', { name: 'Domlur', lat: 12.961, lng: 77.6387 });
    expect(added.status).toBe(201);
    const domlur = added.body.zones.find((z: { name: string }) => z.name === 'Domlur');
    expect((await d.b.get('/api/company')).body.pickupZones.map((z: { name: string }) => z.name)).toContain('Domlur');

    await admin.b.patch(`/api/admin/zones/${domlur.id}`, { isActive: false });
    expect((await d.b.get('/api/company')).body.pickupZones.map((z: { name: string }) => z.name)).not.toContain(
      'Domlur',
    );
    const office = (await d.b.get('/api/company')).body.offices[0].id;
    expect(
      fields(
        await d.b.put('/api/commute/morning', {
          officeId: office,
          zoneId: domlur.id,
          startMin: 510,
          endMin: 555,
          weekdays: [1],
          vehiclePreference: 'ANY',
          maxDetourMin: 10,
        }),
      ),
    ).toEqual(['zoneId']);

    const changed = await admin.b.patch('/api/admin/company', {
      allowTwoWheelers: true,
      verificationPolicy: 'ADMIN_APPROVAL',
    });
    expect(changed.body).toMatchObject({ verificationPolicy: 'ADMIN_APPROVAL', policy: { allowTwoWheelers: true } });
  });
});

describe('statistics', () => {
  it('counts are company-wide, and an area appears only once 5 different people rode from it', async () => {
    const co = await makeCompany();
    const admin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    const d = await member('dana@acme.test', 'DRIVER');
    const vehicleId = await car(d.b, 6);
    // Rides that already happened, with confirmed riders (written directly: the API refuses past departures).
    const past = new Date(Date.now() - 2 * 86_400_000);
    async function pastRide(riders: number) {
      const ride = await Ride.create({
        companyId: co.id,
        driverId: d.id,
        vehicleId,
        officeId: co.officeId,
        direction: 'MORNING',
        departureAt: past,
        departureDate: '2026-01-01',
        seatsOffered: 6,
        seatsAvailable: 6 - riders,
        zoneIds: [co.zones.Indiranagar],
        status: 'OPEN',
      });
      for (let i = 0; i < riders; i++) {
        const r = await member(`r${i}-${ride._id}@acme.test`, 'PASSENGER');
        await Booking.create({
          companyId: co.id,
          rideId: ride._id,
          driverId: d.id,
          passengerId: r.id,
          zoneId: co.zones.Indiranagar,
          status: 'CONFIRMED',
          direction: 'MORNING',
          departureDate: '2026-01-01',
        });
      }
    }
    await pastRide(4);
    let o = (await admin.b.get('/api/admin/overview')).body;
    expect(o.last30Days.seatsShared).toBe(4);
    expect(o.areas).toEqual([]); // 4 people: too few to show
    await Ride.deleteMany({});
    await Booking.deleteMany({});
    await pastRide(5);
    o = (await admin.b.get('/api/admin/overview')).body;
    expect(o.areas).toEqual([{ area: 'Indiranagar', riders: 5 }]);
    expect(o.last30Days.carKmAvoided).toBeGreaterThan(0);
  });
});

describe('platform admin', () => {
  it('creates a company with its domain, makes a member its admin, and can suspend the company', async () => {
    await makeCompany();
    const platform = await member('ops@acme.test', 'PASSENGER', 'Ops', 'PLATFORM_ADMIN');
    expect(
      fields(await platform.b.post('/api/platform/companies', { name: 'Globex', domain: 'not a domain' })),
    ).toEqual(['domain']);
    const created = await platform.b.post('/api/platform/companies', { name: 'Globex', domain: 'Globex.TEST' });
    expect(created.body).toMatchObject({
      name: 'Globex',
      domains: ['globex.test'],
      verificationPolicy: 'ADMIN_APPROVAL',
    });
    expect(errorCode(await platform.b.post('/api/platform/companies', { name: 'Copy', domain: 'globex.test' }))).toBe(
      'CONFLICT',
    );

    const g = await member('gina@globex.test');
    expect(
      (await platform.b.post(`/api/platform/companies/${created.body.id}/admins`, { email: 'gina@globex.test' })).body
        .role,
    ).toBe('COMPANY_ADMIN');
    await platform.b.patch(`/api/platform/companies/${created.body.id}`, { status: 'SUSPENDED' });
    expect((await g.b.get('/api/auth/me')).body.user).toBeNull();
    expect(errorCode(await browser().post('/api/auth/login', { email: 'gina@globex.test', password: PASSWORD }))).toBe(
      'COMPANY_NOT_AVAILABLE',
    );
    const list = await platform.b.get('/api/platform/companies');
    expect(list.body.map((c: { name: string }) => c.name)).toEqual(['Acme', 'Globex']);
  });
});
