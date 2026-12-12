import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Code, Outbox, Session, User } from '../src/db/models.js';
import { app, browser, errorCode, makeCompany, member, PASSWORD, useDatabase } from './helpers.js';

useDatabase();

const lastCode = async (email: string) =>
  (await Outbox.findOne({ to: email, code: { $ne: null } }).sort({ createdAt: -1 }))?.code;

describe('the basics', () => {
  it('reports health and has a consistent error shape', async () => {
    expect((await request(app).get('/api/health')).body).toMatchObject({ status: 'ok', database: 'up' });
    const res = await request(app).get('/api/nothing-here');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: 'NOT_FOUND', message: 'Not found.' } });
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  it('refuses changing requests that do not come from the website (CSRF guard)', async () => {
    await makeCompany();
    const res = await request(app).post('/api/auth/register').send({ email: 'a@acme.test', password: PASSWORD });
    expect(res.status).toBe(403);
    expect(await User.countDocuments()).toBe(0);
  });

  it('feature routes need a signed-in member', async () => {
    expect(errorCode(await browser().get('/api/vehicles'))).toBe('UNAUTHENTICATED');
    expect((await browser().get('/api/auth/me')).body).toEqual({ user: null });
  });

  it('sets security headers', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('signing up', () => {
  it('needs a company domain on CommuteX and a strong password', async () => {
    await makeCompany();
    const b = browser();
    const other = await b.post('/api/auth/register', { email: 'x@gmail.com', password: PASSWORD });
    expect(other.status).toBe(422);
    expect(errorCode(other)).toBe('COMPANY_NOT_SUPPORTED');
    expect(errorCode(await b.post('/api/auth/register', { email: 'x@acme.test', password: 'password' }))).toBe(
      'WEAK_PASSWORD',
    );
    expect(errorCode(await b.post('/api/auth/register', { email: 'not-an-email', password: PASSWORD }))).toBe(
      'VALIDATION_FAILED',
    );
  });

  it('verifies with the emailed code and signs in; the code is stored only as a hash', async () => {
    await makeCompany();
    const b = browser();
    expect((await b.post('/api/auth/register', { email: ' Dana@ACME.test ', password: PASSWORD })).status).toBe(202);
    const code = (await lastCode('dana@acme.test'))!;
    expect(code).toMatch(/^\d{6}$/);
    const stored = await Code.findOne({ email: 'dana@acme.test' }).lean();
    expect(JSON.stringify(stored)).not.toContain(code);

    const wrong = code === '000000' ? '111111' : '000000';
    const bad = await b.post('/api/auth/verify-email', { email: 'dana@acme.test', code: wrong });
    expect(errorCode(bad)).toBe('INVALID_CODE');
    expect(bad.body.error.message).toMatch(/4 attempts left/);

    const ok = await b.post('/api/auth/verify-email', { email: 'dana@acme.test', code });
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({
      email: 'dana@acme.test',
      status: 'ACTIVE',
      emailVerified: true,
      companyApproved: true,
      company: { name: 'Acme' },
    });
    expect(ok.body.user.profile.completed).toBe(false);
    expect(JSON.stringify(ok.body)).not.toMatch(/passwordHash|scrypt/);
    const cookie = ok.headers['set-cookie'][0];
    expect(cookie).toMatch(/cx_session=.+; .*HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect((await b.get('/api/auth/me')).body.user.email).toBe('dana@acme.test');
    // The code is single use.
    expect(errorCode(await b.post('/api/auth/verify-email', { email: 'dana@acme.test', code }))).toBe('CODE_EXPIRED');
  });

  it('locks a code after five wrong tries, even the right one', async () => {
    await makeCompany();
    const b = browser();
    await b.post('/api/auth/register', { email: 'dana@acme.test', password: PASSWORD });
    const code = (await lastCode('dana@acme.test'))!;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++)
      expect(errorCode(await b.post('/api/auth/verify-email', { email: 'dana@acme.test', code: wrong }))).toBe(
        'INVALID_CODE',
      );
    expect(errorCode(await b.post('/api/auth/verify-email', { email: 'dana@acme.test', code: wrong }))).toBe(
      'TOO_MANY_ATTEMPTS',
    );
    expect(errorCode(await b.post('/api/auth/verify-email', { email: 'dana@acme.test', code }))).toBe(
      'TOO_MANY_ATTEMPTS',
    );
  });

  it('concurrent submissions of the right code succeed once', async () => {
    await makeCompany();
    const b = browser();
    await b.post('/api/auth/register', { email: 'dana@acme.test', password: PASSWORD });
    const code = (await lastCode('dana@acme.test'))!;
    const results = await Promise.all(
      [1, 2, 3].map(() => browser().post('/api/auth/verify-email', { email: 'dana@acme.test', code })),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('does not reveal whether an address already has an account, and does not let it be taken over', async () => {
    await makeCompany();
    await member('dana@acme.test');
    const res = await browser().post('/api/auth/register', {
      email: 'dana@acme.test',
      password: 'Another-Password-77',
    });
    expect(res.status).toBe(202);
    expect((await browser().post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD })).status).toBe(200);
    expect(await Outbox.exists({ to: 'dana@acme.test', subject: /tried to sign up/ })).toBeTruthy();
  });

  it('waits a minute between resent codes', async () => {
    await makeCompany();
    const b = browser();
    await b.post('/api/auth/register', { email: 'dana@acme.test', password: PASSWORD });
    expect(errorCode(await b.post('/api/auth/resend-code', { email: 'dana@acme.test' }))).toBe('RATE_LIMITED');
    await Code.updateMany({}, { issuedAt: new Date(Date.now() - 120_000) });
    expect((await b.post('/api/auth/resend-code', { email: 'dana@acme.test' })).status).toBe(202);
  });
});

describe('password hashing', () => {
  it('old, cheaper hashes still work, are upgraded on the next sign-in, and corrupted ones are refused safely', async () => {
    await makeCompany();
    await member('dana@acme.test');
    // Rewrite Dana's hash the way an older, cheaper version of the server would have (N=2048 is below the test setting's cost).
    const { scryptSync, randomBytes } = await import('node:crypto');
    const salt = randomBytes(16);
    const old = [
      'scrypt',
      2048,
      8,
      1,
      salt.toString('base64url'),
      scryptSync(PASSWORD, salt, 32, { N: 2048, r: 8, p: 1 }).toString('base64url'),
    ].join('$');
    await User.updateOne({ email: 'dana@acme.test' }, { passwordHash: old });
    const b = browser();
    expect((await b.post('/api/auth/login', { email: 'dana@acme.test', password: 'Wrong-Password-1!' })).status).toBe(
      401,
    );
    expect((await b.post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD })).status).toBe(200);
    const upgraded = (await User.findOne({ email: 'dana@acme.test' }))!.passwordHash;
    expect(upgraded).not.toBe(old);
    expect(upgraded.startsWith('scrypt$4096$')).toBe(true); // the test environment's current cost
    expect((await browser().post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD })).status).toBe(200);
    // A corrupted record cannot be used to burn memory or log in.
    await User.updateOne({ email: 'dana@acme.test' }, { passwordHash: 'scrypt$99999999$8$1$AAAA$AAAA' });
    expect((await browser().post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD })).status).toBe(401);
  });
});

describe('password quality', () => {
  it('refuses commonly used passwords and their usual dressings, and accepts long unusual ones', async () => {
    await makeCompany();
    for (const pw of [
      'password1234',
      'Password@2026',
      'P@ssw0rd2026',
      'qwertyuiop12',
      'welcome12345',
      '1234567890',
      'Iloveyou123',
    ]) {
      const res = await browser().post('/api/auth/register', { email: 'new@acme.test', password: pw });
      expect([pw, res.status, errorCode(res)]).toEqual([pw, 400, 'WEAK_PASSWORD']);
    }
    expect(
      (await browser().post('/api/auth/register', { email: 'new@acme.test', password: 'Granite-Lantern-Walk-58' }))
        .status,
    ).toBe(202);
  });

  it('sign-up refuses unknown fields instead of ignoring them', async () => {
    await makeCompany();
    const res = await browser().post('/api/auth/register', {
      email: 'new@acme.test',
      password: 'Granite-Lantern-Walk-58',
      role: 'PLATFORM_ADMIN',
    });
    expect(res.status).toBe(400);
  });
});

describe('signing in', () => {
  it('one generic error for a wrong password or unknown address', async () => {
    await makeCompany();
    await member('dana@acme.test');
    const a = await browser().post('/api/auth/login', { email: 'dana@acme.test', password: 'Wrong-Password-99' });
    const b = await browser().post('/api/auth/login', { email: 'nobody@acme.test', password: PASSWORD });
    expect([a.status, errorCode(a)]).toEqual([401, 'INVALID_CREDENTIALS']);
    expect([b.status, errorCode(b)]).toEqual([401, 'INVALID_CREDENTIALS']);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it('locks the account for a while after five wrong passwords', async () => {
    await makeCompany();
    await member('dana@acme.test');
    for (let i = 0; i < 5; i++)
      await browser().post('/api/auth/login', { email: 'dana@acme.test', password: 'Wrong-Password-99' });
    expect(errorCode(await browser().post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD }))).toBe(
      'ACCOUNT_LOCKED',
    );
  });

  it('sends unverified people back to verification (only once the password is right)', async () => {
    await makeCompany();
    await browser().post('/api/auth/register', { email: 'dana@acme.test', password: PASSWORD });
    expect(errorCode(await browser().post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD }))).toBe(
      'EMAIL_NOT_VERIFIED',
    );
    expect(
      errorCode(await browser().post('/api/auth/login', { email: 'dana@acme.test', password: 'Wrong-Password-99' })),
    ).toBe('INVALID_CREDENTIALS');
  });

  it('signing out ends the session on the server', async () => {
    await makeCompany();
    const { b } = await member('dana@acme.test');
    expect((await b.post('/api/auth/logout')).status).toBe(204);
    expect((await b.get('/api/auth/me')).body.user).toBeNull();
    expect(await Session.countDocuments()).toBe(0);
  });

  it('a password reset signs out every browser', async () => {
    await makeCompany();
    const { b } = await member('dana@acme.test');
    await browser().post('/api/auth/forgot-password', { email: 'dana@acme.test' });
    const code = (await lastCode('dana@acme.test'))!;
    const weak = await browser().post('/api/auth/reset-password', {
      email: 'dana@acme.test',
      code,
      newPassword: 'short',
    });
    expect(errorCode(weak)).toBe('WEAK_PASSWORD');
    expect(
      (
        await browser().post('/api/auth/reset-password', {
          email: 'dana@acme.test',
          code,
          newPassword: 'Lantern-Valley-Evening-9',
        })
      ).status,
    ).toBe(204);
    expect((await b.get('/api/auth/me')).body.user).toBeNull();
    expect(errorCode(await browser().post('/api/auth/login', { email: 'dana@acme.test', password: PASSWORD }))).toBe(
      'INVALID_CREDENTIALS',
    );
    expect(
      (await browser().post('/api/auth/login', { email: 'dana@acme.test', password: 'Lantern-Valley-Evening-9' }))
        .status,
    ).toBe(200);
  });

  it('forgot-password answers the same for unknown addresses', async () => {
    await makeCompany();
    expect((await browser().post('/api/auth/forgot-password', { email: 'nobody@acme.test' })).status).toBe(202);
    expect(await Outbox.countDocuments()).toBe(0);
  });
});
