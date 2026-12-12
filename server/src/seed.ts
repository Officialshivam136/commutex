import { pathToFileURL } from 'node:url';
import type { Types } from 'mongoose';
import { Booking, Company, Ride, User, Vehicle, isDuplicate, type CompanyDoc } from './db/models.js';
import { hashPassword } from './lib/crypto.js';
import { isoWeekday, istInstant, nextDays } from './lib/time.js';

/**
 * Sample data for development and demos: one company in Bengaluru, a few coworkers, their vehicles, and rides for the
 * coming weekdays. Safe to run repeatedly: it adds what is missing and never deletes anything. Not for production.
 */

export const DEMO_DOMAIN = 'acme.test';
export const DEMO_PASSWORD = 'Demo-Commute-2026';

const OFFICES = [
  { name: 'Acme Tech Park', address: 'Outer Ring Road, Bellandur', lat: 12.9258, lng: 77.6762 },
  { name: 'Acme City Office', address: 'MG Road', lat: 12.9756, lng: 77.6066 },
];
const ZONES = [
  { name: 'Indiranagar', lat: 12.9784, lng: 77.6408 },
  { name: 'Koramangala', lat: 12.9352, lng: 77.6245 },
  { name: 'HSR Layout', lat: 12.9116, lng: 77.6474 },
  { name: 'Whitefield', lat: 12.9698, lng: 77.75 },
  { name: 'Marathahalli', lat: 12.9569, lng: 77.7011 },
  { name: 'Jayanagar', lat: 12.925, lng: 77.5938 },
  { name: 'BTM Layout', lat: 12.9166, lng: 77.6101 },
];

type Dir = 'MORNING' | 'EVENING';
interface SampleRide {
  direction: Dir;
  time: string;
  zones: string[];
  seats: number;
  notes?: string;
}
interface Sample {
  key: string;
  name: string;
  designation: string;
  mode: 'DRIVER' | 'PASSENGER' | 'BOTH';
  role?: 'COMPANY_ADMIN' | 'PLATFORM_ADMIN';
  vehicle?: {
    category: 'CAR' | 'TWO_WHEELER';
    make: string;
    model: string;
    color: string;
    plate: string;
    capacity: number;
    status: 'SELF_DECLARED' | 'VERIFIED';
  };
  rides?: SampleRide[];
}

const PEOPLE: Sample[] = [
  {
    key: 'priya',
    name: 'Priya Sharma',
    designation: 'Senior Engineer',
    mode: 'BOTH',
    vehicle: {
      category: 'CAR',
      make: 'Maruti Suzuki',
      model: 'Swift',
      color: 'White',
      plate: 'KA01AB1234',
      capacity: 3,
      status: 'VERIFIED',
    },
    rides: [
      {
        direction: 'MORNING',
        time: '08:30',
        zones: ['Indiranagar', 'Marathahalli'],
        seats: 3,
        notes: 'Pickup near the metro station.',
      },
      { direction: 'EVENING', time: '18:00', zones: ['Marathahalli', 'Indiranagar'], seats: 3 },
    ],
  },
  {
    key: 'rahul',
    name: 'Rahul Verma',
    designation: 'Product Manager',
    mode: 'DRIVER',
    vehicle: {
      category: 'CAR',
      make: 'Honda',
      model: 'City',
      color: 'Grey',
      plate: 'KA03MN4521',
      capacity: 4,
      status: 'SELF_DECLARED',
    },
    rides: [
      { direction: 'MORNING', time: '08:45', zones: ['Jayanagar', 'BTM Layout', 'HSR Layout'], seats: 3 },
      {
        direction: 'EVENING',
        time: '18:30',
        zones: ['HSR Layout', 'BTM Layout', 'Jayanagar'],
        seats: 3,
        notes: 'Sometimes leave 10 minutes late on Fridays.',
      },
    ],
  },
  {
    key: 'ananya',
    name: 'Ananya Iyer',
    designation: 'Product Designer',
    mode: 'BOTH',
    vehicle: {
      category: 'TWO_WHEELER',
      make: 'Honda',
      model: 'Activa',
      color: 'Blue',
      plate: 'KA05CD7788',
      capacity: 1,
      status: 'VERIFIED',
    },
    rides: [
      { direction: 'MORNING', time: '09:00', zones: ['Koramangala'], seats: 1, notes: 'I carry a spare helmet.' },
      { direction: 'EVENING', time: '18:15', zones: ['Koramangala'], seats: 1, notes: 'I carry a spare helmet.' },
    ],
  },
  {
    key: 'vikram',
    name: 'Vikram Nair',
    designation: 'Engineering Manager',
    mode: 'DRIVER',
    vehicle: {
      category: 'CAR',
      make: 'Toyota',
      model: 'Innova Crysta',
      color: 'Silver',
      plate: 'KA51MD9090',
      capacity: 6,
      status: 'VERIFIED',
    },
    rides: [
      { direction: 'MORNING', time: '08:15', zones: ['Whitefield', 'Marathahalli'], seats: 5 },
      { direction: 'EVENING', time: '17:45', zones: ['Marathahalli', 'Whitefield'], seats: 5 },
    ],
  },
  { key: 'meera', name: 'Meera Pillai', designation: 'Data Analyst', mode: 'PASSENGER' },
  { key: 'admin', name: 'Asha Menon', designation: 'HR Manager', mode: 'PASSENGER', role: 'COMPANY_ADMIN' },
  {
    key: 'platform',
    name: 'Platform Operator',
    designation: 'CommuteX operations',
    mode: 'PASSENGER',
    role: 'PLATFORM_ADMIN',
  },
];

export async function seedDemo(
  now = new Date(),
  { publicDemo = false } = {},
): Promise<{ company: string; users: number; rides: number }> {
  // Anyone can use a public demo, so it has no platform-wide account.
  const people = publicDemo ? PEOPLE.filter((p) => p.role !== 'PLATFORM_ADMIN') : PEOPLE;
  let company = await Company.findOne({ domains: DEMO_DOMAIN }).lean<CompanyDoc>();
  if (!company) {
    await Company.create({
      name: 'Acme Technologies',
      domains: [DEMO_DOMAIN],
      verificationPolicy: 'DOMAIN_EMAIL',
      policy: { allowTwoWheelers: true, requireVehicleVerification: false },
      offices: OFFICES,
      zones: ZONES,
    });
    company = await Company.findOne({ domains: DEMO_DOMAIN }).lean<CompanyDoc>();
  }
  // Companies created before these fields existed get the demo's choices.
  await Company.updateOne(
    { _id: company!._id, verificationPolicy: { $exists: false } },
    { $set: { verificationPolicy: 'DOMAIN_EMAIL', status: 'ACTIVE' } },
  );
  if (publicDemo)
    await Company.updateOne(
      { _id: company!._id },
      {
        $set: {
          status: 'ACTIVE',
          verificationPolicy: 'DOMAIN_EMAIL',
          policy: { allowTwoWheelers: true, requireVehicleVerification: false },
        },
      },
    );
  const c = company!;
  const zoneId = (name: string) => c.zones.find((z) => z.name === name)!._id;
  const office = c.offices[0];
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const ids = new Map<string, Types.ObjectId>();
  for (const p of people) {
    const email = `${p.key}@${DEMO_DOMAIN}`;
    const user =
      (await User.findOne({ email })) ??
      (await User.create({
        companyId: c._id,
        email,
        passwordHash,
        status: 'ACTIVE',
        emailVerified: true,
        companyApproved: true,
        role: p.role ?? 'EMPLOYEE',
        profile: { fullName: p.name, designation: p.designation, commuteMode: p.mode },
      }));
    ids.set(p.key, user._id);
    // Visitors can suspend, delete or change the sample accounts; put them back so the next one can sign in.
    if (publicDemo)
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            passwordHash,
            status: 'ACTIVE',
            emailVerified: true,
            companyApproved: true,
            role: p.role ?? 'EMPLOYEE',
            suspensionReason: null,
            deletionScheduledFor: null,
            failedLogins: 0,
            lockedUntil: null,
          },
        },
      );
    if (p.vehicle && !(await Vehicle.exists({ ownerId: user._id, registrationNumber: p.vehicle.plate }))) {
      await Vehicle.create({
        companyId: c._id,
        ownerId: user._id,
        category: p.vehicle.category,
        make: p.vehicle.make,
        model: p.vehicle.model,
        color: p.vehicle.color,
        registrationNumber: p.vehicle.plate,
        passengerCapacity: p.vehicle.capacity,
        verificationStatus: p.vehicle.status,
        rulesAcceptedAt: now,
        rulesVersion: 'seed',
      });
    }
  }

  let rides = 0;
  for (const date of nextDays(4, now)) {
    if (isoWeekday(date) > 5) continue;
    for (const p of PEOPLE) {
      if (!p.rides || !p.vehicle) continue;
      const driverId = ids.get(p.key);
      const vehicle = await Vehicle.findOne({ ownerId: driverId, registrationNumber: p.vehicle.plate });
      for (const r of p.rides) {
        const at = istInstant(date, r.time);
        if (at.getTime() <= now.getTime() + 15 * 60_000) continue;
        if (await Ride.exists({ driverId, direction: r.direction, departureDate: date })) continue;
        try {
          const ride = await Ride.create({
            companyId: c._id,
            driverId,
            vehicleId: vehicle?._id ?? null,
            officeId: office._id,
            direction: r.direction,
            departureAt: at,
            departureDate: date,
            seatsOffered: r.seats,
            seatsAvailable: r.seats,
            zoneIds: r.zones.map(zoneId),
            notes: r.notes ?? null,
          });
          rides++;
          // So Priya's driver view has a request waiting when you sign in as her.
          if (p.key === 'priya' && r.direction === 'MORNING') {
            await Booking.create({
              companyId: c._id,
              rideId: ride._id,
              driverId,
              passengerId: ids.get('meera'),
              zoneId: zoneId(r.zones[0]),
              direction: r.direction,
              departureDate: date,
            }).catch((e) => {
              if (!isDuplicate(e)) throw e;
            });
          }
        } catch (e) {
          if (!isDuplicate(e)) throw e;
        }
      }
    }
  }
  const upcoming = await Ride.countDocuments({ companyId: c._id, status: 'OPEN', departureAt: { $gt: now } });
  void rides;
  return { company: c.name, users: people.length, rides: upcoming };
}

// `npm run seed`: connect, seed, disconnect.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { loadConfig } = await import('./config.js');
  const { connectDatabase } = await import('./db/connect.js');
  const disconnect = await connectDatabase(loadConfig());
  const r = await seedDemo();
  console.log(`[seed] ${r.company}: ${r.users} sample people, ${r.rides} upcoming rides`);
  await disconnect();
}
