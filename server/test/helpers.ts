import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { Company, User, Vehicle, syncIndexes } from '../src/db/models.js';
import { hashPassword } from '../src/lib/crypto.js';

export const PASSWORD = 'Sunrise-Commute-42';
export const app = createApp(loadConfig({ NODE_ENV: 'test', RATE_LIMIT: 'off' }));

/** Connects once per file and empties every collection before each test. */
export function useDatabase() {
  beforeAll(async () => {
    await mongoose.connect(process.env.TEST_MONGODB_URI!, { dbName: `t${Date.now()}` });
    await syncIndexes();
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  });
}

/** A browser: keeps cookies, and sends the header the website sends. */
export function browser() {
  const agent = request.agent(app);
  const h = { 'X-Requested-With': 'commutex' };
  return {
    get: (url: string) => agent.get(url).set(h),
    post: (url: string, body?: object) =>
      agent
        .post(url)
        .set(h)
        .send(body ?? {}),
    put: (url: string, body: object) => agent.put(url).set(h).send(body),
    patch: (url: string, body: object) => agent.patch(url).set(h).send(body),
    del: (url: string, body?: object) => (body ? agent.delete(url).set(h).send(body) : agent.delete(url).set(h)),
  };
}
export type Browser = ReturnType<typeof browser>;

export async function makeCompany(
  o: {
    name?: string;
    domain?: string;
    allowTwoWheelers?: boolean;
    requireVehicleVerification?: boolean;
    verificationPolicy?: 'DOMAIN_EMAIL' | 'ADMIN_APPROVAL';
  } = {},
) {
  await Company.create({
    name: o.name ?? 'Acme',
    verificationPolicy: o.verificationPolicy ?? 'DOMAIN_EMAIL',
    domains: [o.domain ?? 'acme.test'],
    policy: {
      allowTwoWheelers: o.allowTwoWheelers ?? false,
      requireVehicleVerification: o.requireVehicleVerification ?? false,
    },
    offices: [{ name: 'Head Office', address: 'MG Road', lat: 12.9716, lng: 77.5946 }],
    zones: [
      { name: 'Indiranagar', lat: 12.9784, lng: 77.6408 },
      { name: 'Koramangala', lat: 12.9352, lng: 77.6245 },
      { name: 'HSR Layout', lat: 12.9116, lng: 77.6474 },
    ],
  });
  const c = (await Company.findOne({ domains: o.domain ?? 'acme.test' }).lean())!;
  return {
    id: String(c._id),
    officeId: String(c.offices[0]._id),
    zones: Object.fromEntries(c.zones.map((z) => [z.name, String(z._id)])) as Record<
      'Indiranagar' | 'Koramangala' | 'HSR Layout',
      string
    >,
  };
}

/** An active member, signed in, with a complete profile. */
export async function member(
  email: string,
  mode: 'DRIVER' | 'PASSENGER' | 'BOTH' = 'BOTH',
  name = 'Test Person',
  role: 'EMPLOYEE' | 'COMPANY_ADMIN' | 'PLATFORM_ADMIN' = 'EMPLOYEE',
) {
  const domain = email.split('@')[1];
  const company = (await Company.findOne({ domains: domain }))!;
  const user = await User.create({
    companyId: company._id,
    email,
    passwordHash: await hashPassword(PASSWORD),
    status: 'ACTIVE',
    role,
    emailVerified: true,
    companyApproved: true,
    profile: {
      fullName: name,
      commuteMode: mode,
      phone: '+919800000000',
      emergencyContact: { name: 'Kin', phone: '9811111111' },
    },
  });
  const b = browser();
  const res = await b.post('/api/auth/login', { email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { b, id: String(user._id) };
}

let plate = 1000;
export async function car(b: Browser, capacity = 3) {
  const res = await b.post('/api/vehicles', {
    category: 'CAR',
    make: 'Maruti Suzuki',
    model: 'Swift',
    color: 'White',
    registrationNumber: `KA01AB${plate++}`,
    passengerCapacity: capacity,
    acceptSafetyRules: true,
  });
  if (res.status !== 201) throw new Error(`vehicle failed: ${JSON.stringify(res.body)}`);
  return res.body.id as string;
}

/** 08:30 tomorrow in India: always comfortably ahead. */
export function tomorrowAt(hhmm = '08:30'): string {
  const d = new Date(Date.now() + 24 * 3600_000 + 330 * 60_000).toISOString().slice(0, 10);
  return new Date(`${d}T${hhmm}:00+05:30`).toISOString();
}

export const errorCode = (res: request.Response) => res.body?.error?.code as string | undefined;
export const fields = (res: request.Response) =>
  ((res.body?.error?.fields ?? []) as { field: string }[]).map((f) => f.field).sort();
export { Vehicle };
