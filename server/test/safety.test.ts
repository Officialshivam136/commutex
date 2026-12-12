import { describe, expect, it } from 'vitest';
import { Booking, LocationShare, Rating, Ride } from '../src/db/models.js';
import { materializeAllSchedules } from '../src/routes/schedules.js';
import { car, errorCode, fields, makeCompany, member, tomorrowAt, useDatabase } from './helpers.js';

useDatabase();

async function setup() {
  const co = await makeCompany();
  const d = await member('dana@acme.test', 'DRIVER', 'Dana Rao');
  const r = await member('rina@acme.test', 'PASSENGER', 'Rina Das');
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
  return { co, d, r, vehicleId, ride };
}

describe('notifications', () => {
  it('the driver hears about a request, the rider about the answer; marking read clears the count', async () => {
    const { co, d, r, ride } = await setup();
    await r.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar });
    const inbox = (await d.b.get('/api/notifications')).body;
    expect(inbox.unread).toBe(1);
    expect(inbox.items[0]).toMatchObject({ type: 'SEAT_REQUESTED', link: `/app/rides/${ride.id}`, read: false });
    expect(inbox.items[0].body).toContain('Rina Das');

    const req = (await d.b.get(`/api/rides/${ride.id}`)).body.requests[0];
    await d.b.post(`/api/bookings/${req.id}/respond`, { accept: true });
    expect((await r.b.get('/api/notifications')).body.items[0].type).toBe('SEAT_CONFIRMED');

    await d.b.post('/api/notifications/read', {});
    expect((await d.b.get('/api/notifications')).body.unread).toBe(0);
  });
});

describe('blocking', () => {
  it("hides each other's rides both ways, cancels seats between them, and is reversible", async () => {
    const { co, d, r, ride } = await setup();
    await r.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar });
    expect((await r.b.post('/api/blocks', { userId: d.id })).status).toBe(201);
    expect(await Booking.countDocuments({ active: true })).toBe(0);
    expect((await r.b.get('/api/rides')).body).toEqual([]);
    expect((await r.b.get(`/api/rides/${ride.id}`)).status).toBe(200); // still visible as history: she had asked before
    expect(errorCode(await r.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar }))).toBe(
      'NOT_FOUND',
    );
    expect((await r.b.get('/api/blocks')).body).toEqual([expect.objectContaining({ userId: d.id, name: 'Dana Rao' })]);
    // The blocked person is never told, and cannot see the list.
    expect((await d.b.get('/api/blocks')).body).toEqual([]);
    await r.b.del(`/api/blocks/${d.id}`);
    expect((await r.b.get('/api/rides')).body).toHaveLength(1);
  });
});

describe('blocking: the blocked person is shut out', () => {
  it('after the driver blocks someone who had asked for a seat, that person can no longer open the ride by its address', async () => {
    const { co, d, r, ride } = await setup();
    await r.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar });
    await d.b.post('/api/blocks', { userId: r.id });
    expect(errorCode(await r.b.get(`/api/rides/${ride.id}`))).toBe('NOT_FOUND');
    expect((await d.b.get(`/api/rides/${ride.id}`)).status).toBe(200);
    // Unblocking restores the history.
    await d.b.del(`/api/blocks/${r.id}`);
    expect((await r.b.get(`/api/rides/${ride.id}`)).status).toBe(200);
  });
});

describe('reports', () => {
  it('go to the company admins, need some detail, and the reporter sees the outcome', async () => {
    const { d, r, ride } = await setup();
    const admin = await member('hr@acme.test', 'PASSENGER', 'HR', 'COMPANY_ADMIN');
    expect(fields(await r.b.post('/api/reports', { category: 'UNSAFE_DRIVING', details: 'bad' }))).toEqual(['details']);
    const sent = await r.b.post('/api/reports', {
      category: 'UNSAFE_DRIVING',
      details: 'Was on the phone while driving fast.',
      subjectUserId: d.id,
      rideId: ride.id,
    });
    expect(sent.status).toBe(201);
    expect((await admin.b.get('/api/notifications')).body.items[0].type).toBe('REPORT_RECEIVED');
    const list = (await admin.b.get('/api/admin/reports?status=OPEN')).body.items;
    expect(list[0]).toMatchObject({
      category: 'UNSAFE_DRIVING',
      subject: { name: 'Dana Rao' },
      reporter: { name: 'Rina Das' },
    });
    expect(fields(await admin.b.patch(`/api/admin/reports/${list[0].id}`, { status: 'RESOLVED' }))).toEqual([
      'resolutionNote',
    ]);
    await admin.b.patch(`/api/admin/reports/${list[0].id}`, {
      status: 'RESOLVED',
      resolutionNote: 'Spoke with the driver; warned.',
    });
    expect((await r.b.get('/api/reports/mine')).body[0]).toMatchObject({
      status: 'RESOLVED',
      resolutionNote: 'Spoke with the driver; warned.',
    });
    // The person reported cannot read the reports.
    expect(errorCode(await d.b.get('/api/admin/reports'))).toBe('FORBIDDEN');
  });
});

describe('ratings', () => {
  it('only after the ride, only between people who shared it, once each; averages show from 3 ratings', async () => {
    const { co, d, r, ride } = await setup();
    const req = (await r.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar })).body.myBooking.id;
    await d.b.post(`/api/bookings/${req}/respond`, { accept: true });
    expect(errorCode(await r.b.post(`/api/rides/${ride.id}/ratings`, { rateeId: d.id, score: 5 }))).toBe(
      'INVALID_STATE',
    ); // not yet

    await Ride.updateOne({ _id: ride.id }, { departureAt: new Date(Date.now() - 3600_000) });
    const stranger = await member('sam@acme.test');
    expect((await stranger.b.post(`/api/rides/${ride.id}/ratings`, { rateeId: d.id, score: 1 })).status).toBe(404);
    expect(fields(await r.b.post(`/api/rides/${ride.id}/ratings`, { rateeId: d.id, score: 6 }))).toEqual(['score']);
    expect(
      (await r.b.post(`/api/rides/${ride.id}/ratings`, { rateeId: d.id, score: 5, comment: 'On time' })).status,
    ).toBe(201);
    expect(errorCode(await r.b.post(`/api/rides/${ride.id}/ratings`, { rateeId: d.id, score: 4 }))).toBe('CONFLICT');
    expect((await d.b.post(`/api/rides/${ride.id}/ratings`, { rateeId: r.id, score: 4 })).status).toBe(201);
    expect((await r.b.get(`/api/rides/${ride.id}`)).body.ratedIds).toEqual([d.id]);

    // One rating: no average shown. Three: shown.
    const view = async () => (await stranger.b.get('/api/rides')).body;
    const second = (
      await d.b.post('/api/rides', {
        direction: 'EVENING',
        officeId: co.officeId,
        vehicleId: (await d.b.get('/api/vehicles')).body[0].id,
        departureAt: tomorrowAt('18:00'),
        seats: 1,
        zoneIds: [co.zones.Indiranagar],
      })
    ).body;
    expect((await view()).find((x: { id: string }) => x.id === second.id).driver.rating).toBeNull();
    await Rating.create([
      { rideId: ride.id, raterId: stranger.id, rateeId: d.id, score: 3 },
      { rideId: second.id, raterId: r.id, rateeId: d.id, score: 4 },
    ]);
    expect((await view()).find((x: { id: string }) => x.id === second.id).driver.rating).toEqual({
      average: 4,
      count: 3,
    });
  });
});

describe('live location during a trip', () => {
  it('only participants, only around the trip, and it can be stopped; nobody else can read it', async () => {
    const { co, d, r, ride } = await setup();
    const req = (await r.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar })).body.myBooking.id;
    await d.b.post(`/api/bookings/${req}/respond`, { accept: true });
    const here = { lat: 12.97, lng: 77.64, accuracyM: 20 };
    expect(errorCode(await d.b.put(`/api/rides/${ride.id}/location`, here))).toBe('INVALID_STATE'); // tomorrow: too early

    await Ride.updateOne({ _id: ride.id }, { departureAt: new Date(Date.now() + 10 * 60_000) });
    expect((await d.b.put(`/api/rides/${ride.id}/location`, here)).status).toBe(204);
    const seen = (await r.b.get(`/api/rides/${ride.id}/locations`)).body;
    expect(seen).toEqual([expect.objectContaining({ userId: d.id, name: 'Dana Rao', lat: 12.97, lng: 77.64 })]);
    const stranger = await member('sam@acme.test');
    expect((await stranger.b.get(`/api/rides/${ride.id}/locations`)).status).toBe(404);
    expect((await stranger.b.put(`/api/rides/${ride.id}/location`, here)).status).toBe(404);
    // Only the latest point is kept, with an expiry shortly after the trip.
    await d.b.put(`/api/rides/${ride.id}/location`, { lat: 12.96, lng: 77.65 });
    expect(await LocationShare.countDocuments()).toBe(1);
    expect((await LocationShare.findOne())!.expiresAt.getTime()).toBeLessThan(Date.now() + 4 * 3600_000);
    await d.b.del(`/api/rides/${ride.id}/location`);
    expect((await r.b.get(`/api/rides/${ride.id}/locations`)).body).toEqual([]);
  });
});

describe('weekly schedules', () => {
  it('creates two weeks of rides on the chosen days, can skip a day and pause, and removal cancels the rest', async () => {
    const co = await makeCompany();
    const d = await member('dana@acme.test', 'DRIVER');
    const vehicleId = await car(d.b);
    const body = {
      direction: 'MORNING',
      officeId: co.officeId,
      vehicleId,
      time: '08:30',
      weekdays: [1, 2, 3, 4, 5],
      seats: 2,
      zoneIds: [co.zones.Indiranagar],
    };
    expect(fields(await d.b.post('/api/schedules', { ...body, weekdays: [], seats: 9 }))).toEqual([
      'seats',
      'weekdays',
    ]);
    const s = await d.b.post('/api/schedules', body);
    expect(s.status).toBe(201);
    expect(s.body.ridesCreated).toBeGreaterThanOrEqual(9);
    expect(errorCode(await d.b.post('/api/schedules', body))).toBe('SCHEDULE_EXISTS');
    const rides = await Ride.find({ scheduleId: s.body.id, status: 'OPEN' }).sort({ departureAt: 1 });
    expect(rides.every((r) => ![6, 7].includes(new Date(`${r.departureDate}T00:00:00Z`).getUTCDay() || 7))).toBe(true);
    expect(await materializeAllSchedules()).toBe(0); // nothing new to add

    const day = rides[0].departureDate;
    await d.b.post(`/api/schedules/${s.body.id}/skip`, { date: day });
    expect((await Ride.findById(rides[0]._id))!.status).toBe('CANCELLED');
    expect(await materializeAllSchedules()).toBe(0); // a skipped day is not recreated

    await d.b.patch(`/api/schedules/${s.body.id}`, { active: false });
    await Ride.deleteMany({ scheduleId: s.body.id, status: 'OPEN' });
    expect(await materializeAllSchedules()).toBe(0); // paused: nothing created
    await d.b.patch(`/api/schedules/${s.body.id}`, { active: true });
    expect(await Ride.countDocuments({ scheduleId: s.body.id, status: 'OPEN' })).toBeGreaterThan(0);

    expect((await d.b.del(`/api/schedules/${s.body.id}`)).status).toBe(204);
    expect(await Ride.countDocuments({ scheduleId: s.body.id, status: 'OPEN' })).toBe(0);
  });
});

describe('recommended rides', () => {
  it("suggests rides that fit the rider's usual commute, best first, with reasons", async () => {
    const { co, r, ride } = await setup();
    expect((await r.b.get('/api/rides/recommended')).body).toEqual([]); // no commute set up yet
    await r.b.put('/api/commute/morning', {
      officeId: co.officeId,
      zoneId: co.zones.Indiranagar,
      startMin: 480,
      endMin: 540,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      vehiclePreference: 'ANY',
      maxDetourMin: 10,
    });
    const rec = (await r.b.get('/api/rides/recommended')).body;
    expect(rec).toHaveLength(1);
    expect(rec[0]).toMatchObject({ id: ride.id, match: { score: 100 } });
    expect(rec[0].match.reasons).toContain('Stops in your area');
    await r.b.patch('/api/commute/morning', { paused: true });
    expect((await r.b.get('/api/rides/recommended')).body).toEqual([]);
  });
});
