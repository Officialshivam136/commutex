import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { makeCompany, member, PASSWORD, useDatabase } from './helpers.js';

useDatabase();

// These tests use an app with rate limiting ON (the other tests switch it off).
const limited = () => createApp(loadConfig({ NODE_ENV: 'test' }));
const H = { 'X-Requested-With': 'commutex' };

describe('rate limits, for an office that shares one address', () => {
  it('failed sign-ins are limited per account, so one troublemaker cannot lock the office out', async () => {
    await makeCompany();
    await member('dana@acme.test');
    await member('rina@acme.test');
    const app = limited();

    // 60 successful sign-ins from one address are free: a whole office signing in on Monday morning.
    for (let i = 0; i < 60; i++) {
      const ok = await request(app)
        .post('/api/auth/login')
        .set(H)
        .send({ email: 'dana@acme.test', password: PASSWORD });
      expect(ok.status).toBe(200);
    }

    // Someone hammers Dana's account with wrong passwords from the shared address: after a few, that account is refused...
    const attacker = request.agent(app);
    let limitedAt = 0;
    for (let i = 1; i <= 30 && !limitedAt; i++) {
      const r = await attacker
        .post('/api/auth/login')
        .set(H)
        .send({ email: 'dana@acme.test', password: 'Wrong-Password-1!' });
      if (r.status === 429) limitedAt = i;
    }
    expect(limitedAt).toBeGreaterThan(0);
    expect(limitedAt).toBeLessThanOrEqual(11);

    // ...but a colleague at the same address signs in fine, and the page-load session check is never blocked.
    const colleague = request.agent(app);
    expect(
      (await colleague.post('/api/auth/login').set(H).send({ email: 'rina@acme.test', password: PASSWORD })).status,
    ).toBe(200);
    for (let i = 0; i < 20; i++) expect((await attacker.get('/api/auth/me').set(H)).status).toBe(200);
  });

  it('password spraying across many accounts from one address is capped', async () => {
    await makeCompany();
    const app = limited();
    const sprayer = request.agent(app);
    let limitedAt = 0;
    for (let i = 1; i <= 330 && !limitedAt; i++) {
      const r = await sprayer
        .post('/api/auth/login')
        .set(H)
        .send({ email: `user${i}@acme.test`, password: 'Wrong-Password-1!' });
      if (r.status === 429) limitedAt = i;
    }
    expect(limitedAt).toBeGreaterThan(290);
    expect(limitedAt).toBeLessThanOrEqual(302);
  });

  it('signed-in people are limited per person, not per address', async () => {
    await makeCompany();
    await member('dana@acme.test');
    await member('rina@acme.test');
    const app = limited();
    const a = request.agent(app);
    const b = request.agent(app);
    await a.post('/api/auth/login').set(H).send({ email: 'dana@acme.test', password: PASSWORD });
    await b.post('/api/auth/login').set(H).send({ email: 'rina@acme.test', password: PASSWORD });

    let hit = 0;
    for (let i = 0; i < 320 && !hit; i++) if ((await a.get('/api/vehicles').set(H)).status === 429) hit = i;
    expect(hit).toBeGreaterThan(250);
    // Dana is throttled; Rina, at the same address, is not.
    expect((await a.get('/api/vehicles').set(H)).status).toBe(429);
    expect((await b.get('/api/vehicles').set(H)).status).toBe(200);
  });

  it('endpoints that send email count every call, so nobody can flood an inbox', async () => {
    await makeCompany();
    const app = limited();
    let limitedAt = 0;
    for (let i = 1; i <= 30 && !limitedAt; i++) {
      const r = await request(app)
        .post('/api/auth/forgot-password')
        .set(H)
        .send({ email: `x${i}@acme.test` });
      if (r.status === 429) limitedAt = i;
    }
    expect(limitedAt).toBe(21);
  });
});
