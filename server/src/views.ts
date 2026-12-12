import type { Types } from 'mongoose';
import {
  Booking,
  Rating,
  User,
  Vehicle,
  type BookingDoc,
  type CommuteDoc,
  type CompanyDoc,
  type RideDoc,
  type UserDoc,
  type VehicleDoc,
} from './db/models.js';
import { distanceKm, maskPlate, suggestedContribution, type IneligibleReason } from './lib/rules.js';

/**
 * What the API returns. The shapes match frontend/src/api/types.ts. Nothing here ever includes a password hash, a phone
 * number or emergency contact of someone else, a full registration number of someone else's vehicle, or an address.
 */

const id = (x: Types.ObjectId | string) => String(x);

export function photoUrl(u: Pick<UserDoc, '_id' | 'photoEtag'>): string | null {
  return u.photoEtag ? `/api/users/${id(u._id)}/photo?v=${u.photoEtag.slice(0, 12)}` : null;
}

export function toUser(u: UserDoc, company: CompanyDoc) {
  const p = u.profile ?? ({} as UserDoc['profile']);
  return {
    id: id(u._id),
    email: u.email,
    role: u.role ?? 'EMPLOYEE',
    status: u.status,
    deletionScheduledFor: u.deletionScheduledFor ? u.deletionScheduledFor.toISOString() : null,
    emailVerified: u.emailVerified,
    companyApproved: u.companyApproved,
    company: { id: id(company._id), name: company.name },
    profile: {
      fullName: p.fullName ?? null,
      designation: p.designation ?? null,
      commuteMode: p.commuteMode ?? null,
      phone: p.phone ?? null,
      emergencyContact: p.emergencyContact?.name
        ? { name: p.emergencyContact.name, phone: p.emergencyContact.phone ?? '' }
        : null,
      photoUrl: photoUrl(u),
      showPhoto: p.showPhoto ?? true,
      completed: !!p.fullName && !!p.commuteMode,
    },
    createdAt: (u as unknown as { createdAt: Date }).createdAt.toISOString(),
  };
}

export function toCompany(c: CompanyDoc) {
  return {
    id: id(c._id),
    name: c.name,
    policy: {
      allowTwoWheelers: !!c.policy?.allowTwoWheelers,
      requireVehicleVerification: !!c.policy?.requireVehicleVerification,
    },
    offices: c.offices
      .filter((o) => o.isActive !== false)
      .map((o) => ({ id: id(o._id), name: o.name, address: o.address ?? null, lat: o.lat, lng: o.lng })),
    pickupZones: c.zones
      .filter((z) => z.isActive !== false)
      .map((z) => ({ id: id(z._id), name: z.name, lat: z.lat, lng: z.lng })),
  };
}

/** The India calendar day of an instant, as YYYY-MM-DD. */
const istDay = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/**
 * Why a vehicle cannot offer rides, or null. When a company requires verification, the insurance an admin recorded must still be
 * valid today (its last valid day counts as valid).
 */
export function eligibility(
  v: Pick<VehicleDoc, 'category' | 'verificationStatus'> & { insuranceValidUntil?: Date | null },
  c: CompanyDoc,
  now: Date = new Date(),
): IneligibleReason | null {
  if (v.verificationStatus === 'REJECTED') return 'REJECTED';
  if (v.category === 'TWO_WHEELER' && !c.policy?.allowTwoWheelers) return 'TWO_WHEELERS_DISABLED';
  if (c.policy?.requireVehicleVerification) {
    if (v.verificationStatus !== 'VERIFIED') return 'VERIFICATION_REQUIRED';
    if (!v.insuranceValidUntil || istDay(v.insuranceValidUntil) < istDay(now)) return 'INSURANCE_EXPIRED';
  }
  return null;
}

export function toVehicle(v: VehicleDoc, c: CompanyDoc) {
  const reason = eligibility(v, c);
  return {
    id: id(v._id),
    category: v.category,
    make: v.make,
    model: v.model,
    color: v.color ?? null,
    registrationNumber: v.registrationNumber,
    passengerCapacity: v.passengerCapacity,
    verificationStatus: v.verificationStatus,
    verificationNote: v.verificationNote ?? null,
    eligibleForRides: reason === null,
    ineligibleReason: reason,
    /** Last valid day of the insurance an admin recorded (YYYY-MM-DD), or null. */
    insuranceValidUntil: v.insuranceValidUntil ? istDay(v.insuranceValidUntil) : null,
    rulesAcceptedAt: v.rulesAcceptedAt.toISOString(),
  };
}

export const findOffice = (c: CompanyDoc, officeId: Types.ObjectId | string) =>
  c.offices.find((o) => id(o._id) === id(officeId));
export const findZone = (c: CompanyDoc, zoneId: Types.ObjectId | string) =>
  c.zones.find((z) => id(z._id) === id(zoneId));
/** Places that can still be chosen (retired ones keep their names on old rides but cannot be picked). */
export const findActiveOffice = (c: CompanyDoc, officeId: string) =>
  c.offices.find((o) => id(o._id) === officeId && o.isActive !== false);
export const findActiveZone = (c: CompanyDoc, zoneId: string) =>
  c.zones.find((z) => id(z._id) === zoneId && z.isActive !== false);

export function toCommute(p: CommuteDoc, c: CompanyDoc) {
  const office = findOffice(c, p.officeId);
  const zone = findZone(c, p.zoneId);
  return {
    direction: p.direction,
    office: { id: id(p.officeId), name: office?.name ?? 'Office' },
    zone: { id: id(p.zoneId), name: zone?.name ?? 'Area' },
    startMin: p.startMin,
    endMin: p.endMin,
    weekdays: [...p.weekdays],
    vehiclePreference: p.vehiclePreference,
    maxDetourMin: p.maxDetourMin,
    paused: p.paused,
    approxDistanceKm: office && zone ? distanceKm(zone, office) : 0,
  };
}

type Person = Pick<UserDoc, '_id' | 'photoEtag' | 'profile' | 'status'>;

function personBrief(u: Person | undefined, personId: Types.ObjectId | string, viewerId: string) {
  const self = id(personId) === viewerId;
  return {
    id: id(personId),
    name: u?.profile?.fullName ?? 'Coworker',
    designation: u?.profile?.designation ?? null,
    photoUrl: u && (self || u.profile?.showPhoto !== false) ? photoUrl(u) : null,
  };
}

function toBooking(b: BookingDoc, c: CompanyDoc, people: Map<string, Person>, viewerId: string) {
  return {
    id: id(b._id),
    rideId: id(b.rideId),
    passenger: personBrief(people.get(id(b.passengerId)), b.passengerId, viewerId),
    zone: { id: id(b.zoneId), name: findZone(c, b.zoneId)?.name ?? 'Area' },
    status: b.status,
    createdAt: (b as unknown as { createdAt: Date }).createdAt.toISOString(),
  };
}

/**
 * Ride views for one viewer. Loads drivers, vehicles and bookings for all the rides at once. The driver sees every request
 * on their ride; anyone else sees only their own.
 */
export async function rideViews(rides: RideDoc[], c: CompanyDoc, viewerId: string, now = new Date()) {
  if (!rides.length) return [];
  const rideIds = rides.map((r) => r._id);
  const mineIds = rides.filter((r) => id(r.driverId) === viewerId).map((r) => r._id);
  const [vehicles, bookings] = await Promise.all([
    Vehicle.find({ _id: { $in: rides.map((r) => r.vehicleId).filter(Boolean) } }).lean<VehicleDoc[]>(),
    Booking.find({
      rideId: { $in: rideIds },
      $or: [{ passengerId: viewerId }, { rideId: { $in: mineIds } }],
    })
      .sort({ createdAt: 1 })
      .lean<BookingDoc[]>(),
  ]);
  const personIds = new Set<string>([...rides.map((r) => id(r.driverId)), ...bookings.map((b) => id(b.passengerId))]);
  const users = await User.find({ _id: { $in: [...personIds] } }, { profile: 1, photoEtag: 1, status: 1 }).lean<
    Person[]
  >();
  const people = new Map(users.map((u) => [id(u._id), u]));
  // Averages are shown only from 3 ratings up, so a single rating can't be traced to one person.
  const agg = await Rating.aggregate<{ _id: Types.ObjectId; avg: number; n: number }>([
    { $match: { rateeId: { $in: rides.map((r) => r.driverId) } } },
    { $group: { _id: '$rateeId', avg: { $avg: '$score' }, n: { $sum: 1 } } },
  ]);
  const ratingOf = new Map(
    agg.filter((a) => a.n >= 3).map((a) => [id(a._id), { average: Math.round(a.avg * 10) / 10, count: a.n }]),
  );
  const mineRated = await Rating.find(
    { raterId: viewerId, rideId: { $in: rideIds } },
    { rideId: 1, rateeId: 1 },
  ).lean();
  const vehicleById = new Map(vehicles.map((v) => [id(v._id), v]));

  return rides.map((r) => {
    const office = findOffice(c, r.officeId);
    const zones = r.zoneIds.map((z) => findZone(c, z)).filter((z): z is NonNullable<typeof z> => !!z);
    const v = r.vehicleId ? vehicleById.get(id(r.vehicleId)) : undefined;
    const km = office && zones[0] ? distanceKm(zones[0], office) : 0;
    const mine = id(r.driverId) === viewerId;
    const rideBookings = bookings.filter((b) => id(b.rideId) === id(r._id));
    const myBookings = rideBookings
      .filter((b) => id(b.passengerId) === viewerId)
      .sort((a, b) => Number(b.active) - Number(a.active) || id(b._id).localeCompare(id(a._id)));
    return {
      id: id(r._id),
      direction: r.direction,
      state: r.status === 'CANCELLED' ? 'CANCELLED' : r.departureAt.getTime() <= now.getTime() ? 'DEPARTED' : 'OPEN',
      departureAt: r.departureAt.toISOString(),
      seatsOffered: r.seatsOffered,
      seatsAvailable: r.seatsAvailable,
      notes: r.notes ?? null,
      office: { id: id(r.officeId), name: office?.name ?? 'Office' },
      areas: zones.map((z) => ({ id: id(z._id), name: z.name })),
      driver: {
        ...personBrief(people.get(id(r.driverId)), r.driverId, viewerId),
        rating: ratingOf.get(id(r.driverId)) ?? null,
      },
      vehicle: v
        ? {
            category: v.category,
            make: v.make,
            model: v.model,
            color: v.color ?? null,
            registrationMasked: maskPlate(v.registrationNumber),
            verification: v.verificationStatus,
          }
        : null,
      isMine: mine,
      approxDistanceKm: km,
      suggestedContribution: suggestedContribution(km, v?.category ?? 'CAR', r.seatsOffered),
      myBooking: myBookings[0] ? toBooking(myBookings[0], c, people, viewerId) : null,
      requests: mine ? rideBookings.map((b) => toBooking(b, c, people, viewerId)) : [],
      cancelReason: r.cancelReason ?? null,
      /** People the viewer has already rated for this ride. */
      ratedIds: mineRated.filter((x) => id(x.rideId) === id(r._id)).map((x) => id(x.rateeId)),
    };
  });
}

export async function rideView(r: RideDoc, c: CompanyDoc, viewerId: string, now = new Date()) {
  return (await rideViews([r], c, viewerId, now))[0];
}

export { toBooking };
