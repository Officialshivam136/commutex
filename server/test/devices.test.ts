import { afterEach, describe, expect, it } from 'vitest';
import { DeviceToken } from '../src/db/models.js';
import { noPush, setPusher, type PushMessage } from '../src/push.js';
import { browser, car, errorCode, makeCompany, member, tomorrowAt, useDatabase } from './helpers.js';

useDatabase();
afterEach(() => setPusher(noPush));

const TOKEN = 'fcm-token-'.padEnd(40, 'x');

describe('phone push', () => {
  it('registers a token, moves it to whoever signs in next on that phone, and removes it on sign-out', async () => {
    await makeCompany();
    const a = await member('anna@acme.test');
    const b = await member('ben@acme.test');
    expect((await a.b.put('/api/devices', { token: TOKEN, platform: 'android' })).status).toBe(204);
    expect(await DeviceToken.countDocuments()).toBe(1);
    await b.b.put('/api/devices', { token: TOKEN, platform: 'android' });
    expect(await DeviceToken.countDocuments()).toBe(1);
    expect(String((await DeviceToken.findOne({ token: TOKEN }))!.userId)).toBe(b.id);
    // Someone else cannot remove it.
    await a.b.del('/api/devices', { token: TOKEN });
    expect(await DeviceToken.countDocuments()).toBe(1);
    await b.b.del('/api/devices', { token: TOKEN });
    expect(await DeviceToken.countDocuments()).toBe(0);
    expect(errorCode(await browser().put('/api/devices', { token: TOKEN, platform: 'android' }))).toBeTruthy();
    expect(errorCode(await a.b.put('/api/devices', { token: 'x', platform: 'android' }))).toBe('VALIDATION_FAILED');
  });

  it('sends a push for each in-app notification, and a push failure never breaks the action', async () => {
    const co = await makeCompany();
    const driver = await member('dana@acme.test', 'DRIVER', 'Dana');
    const rider = await member('rina@acme.test', 'PASSENGER', 'Rina');
    const sent: { to: string; m: PushMessage }[] = [];
    setPusher({
      async send(userId, m) {
        sent.push({ to: String(userId), m });
        if (sent.length === 2) throw new Error('FCM down');
      },
    });
    const vehicleId = await car(driver.b);
    const ride = (
      await driver.b.post('/api/rides', {
        direction: 'MORNING',
        officeId: co.officeId,
        vehicleId,
        departureAt: tomorrowAt(),
        seats: 2,
        zoneIds: [co.zones.Indiranagar],
      })
    ).body;
    expect((await rider.b.post(`/api/rides/${ride.id}/requests`, { zoneId: co.zones.Indiranagar })).status).toBe(201);
    await new Promise((r) => setTimeout(r, 50));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: driver.id, m: { link: `/app/rides/${ride.id}` } });
    const req = (await driver.b.get(`/api/rides/${ride.id}`)).body.requests[0];
    // The second push throws, yet accepting still works and the rider still gets the in-app notice.
    expect((await driver.b.post(`/api/bookings/${req.id}/respond`, { accept: true })).status).toBe(200);
    await new Promise((r) => setTimeout(r, 50));
    expect((await rider.b.get('/api/notifications')).body.items[0].title).toMatch(/confirmed/i);
  });
});
