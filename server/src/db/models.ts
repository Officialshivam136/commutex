import mongoose, { Schema, type InferSchemaType, type Types } from 'mongoose';

/**
 * The MongoDB collections. Every document that belongs to a company carries companyId, and every query the API makes is
 * scoped by it. Rules MongoDB can enforce on its own are indexes here (unique, partial-unique, TTL); the rest live in the
 * route handlers.
 */

const place = {
  name: { type: String, required: true },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  /** Retired places stay (old rides refer to them) but cannot be chosen any more. */
  isActive: { type: Boolean, default: true },
};

const companySchema = new Schema(
  {
    name: { type: String, required: true },
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED'], default: 'ACTIVE' },
    /**
     * How the company proves someone works there. DOMAIN_EMAIL: a verified work email is enough (the company chose this).
     * ADMIN_APPROVAL: a company admin approves each person after they verify their email.
     */
    verificationPolicy: { type: String, enum: ['DOMAIN_EMAIL', 'ADMIN_APPROVAL'], default: 'ADMIN_APPROVAL' },
    /** Lower-case email domains whose owners may join, e.g. "acme.com". */
    domains: { type: [String], required: true },
    policy: {
      allowTwoWheelers: { type: Boolean, default: false },
      requireVehicleVerification: { type: Boolean, default: false },
    },
    offices: [new Schema({ ...place, address: { type: String, default: null } })],
    /** Neighbourhoods people start from. Never addresses. */
    zones: [new Schema(place)],
  },
  { timestamps: true },
);
companySchema.index({ domains: 1 }, { unique: true });

const profileSchema = new Schema(
  {
    fullName: { type: String, default: null },
    designation: { type: String, default: null },
    commuteMode: { type: String, enum: ['DRIVER', 'PASSENGER', 'BOTH', null], default: null },
    phone: { type: String, default: null },
    emergencyContact: { type: new Schema({ name: String, phone: String }, { _id: false }), default: null },
    showPhoto: { type: Boolean, default: true },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['EMPLOYEE', 'COMPANY_ADMIN', 'PLATFORM_ADMIN'], default: 'EMPLOYEE' },
    status: {
      type: String,
      enum: ['PENDING_EMAIL', 'PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DELETION_PENDING'],
      default: 'PENDING_EMAIL',
    },
    emailVerified: { type: Boolean, default: false },
    companyApproved: { type: Boolean, default: false },
    suspensionReason: { type: String, default: null },
    /** Set while an account deletion is waiting out its grace period. */
    deletionScheduledFor: { type: Date, default: null },
    profile: { type: profileSchema, default: () => ({}) },
    /** Version of the stored photo, if there is one (the bytes live in the photos collection). */
    photoEtag: { type: String, default: null },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ companyId: 1, status: 1 });

const photoSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true },
  data: { type: Buffer, required: true },
  contentType: { type: String, required: true },
  etag: { type: String, required: true },
});
photoSchema.index({ userId: 1 }, { unique: true });

/** One-time codes, stored only as keyed hashes. MongoDB deletes them once expired. */
const codeSchema = new Schema({
  email: { type: String, required: true },
  purpose: { type: String, enum: ['VERIFY', 'RESET'], required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  issuedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
});
codeSchema.index({ email: 1, purpose: 1 }, { unique: true });
codeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** A signed-in browser. The cookie holds a random token; only its keyed hash is stored. */
const sessionSchema = new Schema({
  tokenHash: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  expiresAt: { type: Date, required: true },
  lastUsedAt: { type: Date, required: true },
  userAgent: { type: String, default: null },
});
sessionSchema.index({ tokenHash: 1 }, { unique: true });
sessionSchema.index({ userId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const vehicleSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    category: { type: String, enum: ['CAR', 'TWO_WHEELER'], required: true },
    make: { type: String, required: true },
    model: { type: String, required: true },
    color: { type: String, default: null },
    /** Normalised: upper case, no spaces or dashes. */
    registrationNumber: { type: String, required: true },
    passengerCapacity: { type: Number, required: true, min: 1, max: 6 },
    verificationStatus: { type: String, enum: ['SELF_DECLARED', 'VERIFIED', 'REJECTED'], default: 'SELF_DECLARED' },
    verificationNote: { type: String, default: null },
    /** Set when a company admin verifies: they checked the driver's licence, the registration certificate and the insurance. */
    documentsCheckedAt: { type: Date, default: null },
    documentsCheckedById: { type: Schema.Types.ObjectId, default: null },
    /** Last day the insurance is valid (as the admin read it from the policy). Rides stop when it passes. */
    insuranceValidUntil: { type: Date, default: null },
    rulesAcceptedAt: { type: Date, required: true },
    rulesVersion: { type: String, required: true },
  },
  { timestamps: true },
);
vehicleSchema.index({ ownerId: 1, registrationNumber: 1 }, { unique: true });

const commuteSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, required: true },
    userId: { type: Schema.Types.ObjectId, required: true },
    direction: { type: String, enum: ['MORNING', 'EVENING'], required: true },
    officeId: { type: Schema.Types.ObjectId, required: true },
    zoneId: { type: Schema.Types.ObjectId, required: true },
    startMin: { type: Number, required: true, min: 0, max: 1439 },
    endMin: { type: Number, required: true, min: 0, max: 1439 },
    weekdays: { type: [Number], required: true },
    vehiclePreference: { type: String, enum: ['ANY', 'CAR', 'TWO_WHEELER'], default: 'ANY' },
    maxDetourMin: { type: Number, default: 10, min: 0, max: 30 },
    paused: { type: Boolean, default: false },
  },
  { timestamps: true },
);
commuteSchema.index({ userId: 1, direction: 1 }, { unique: true });

const rideSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, required: true },
    driverId: { type: Schema.Types.ObjectId, required: true },
    /** Null once the driver removes the vehicle; the ride keeps its history. */
    vehicleId: { type: Schema.Types.ObjectId, default: null },
    officeId: { type: Schema.Types.ObjectId, required: true },
    direction: { type: String, enum: ['MORNING', 'EVENING'], required: true },
    departureAt: { type: Date, required: true },
    /** India calendar day of departureAt, "YYYY-MM-DD". */
    departureDate: { type: String, required: true },
    seatsOffered: { type: Number, required: true, min: 1, max: 6 },
    /** seatsOffered minus confirmed seats; changed only with atomic, conditional updates. */
    seatsAvailable: { type: Number, required: true, min: 0, max: 6 },
    /** Pickup areas in route order (drop-off areas for an evening ride). */
    zoneIds: { type: [Schema.Types.ObjectId], required: true },
    notes: { type: String, default: null },
    status: { type: String, enum: ['OPEN', 'CANCELLED'], default: 'OPEN' },
    cancelReason: { type: String, default: null },
    cancelledAt: { type: Date, default: null },
    /** The weekly schedule that created this ride, if any. */
    scheduleId: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: true },
);
// One open ride per driver, direction and day (this also stops a double click offering it twice).
rideSchema.index(
  { driverId: 1, direction: 1, departureDate: 1 },
  { unique: true, partialFilterExpression: { status: 'OPEN' } },
);
rideSchema.index({ companyId: 1, status: 1, departureAt: 1 });
rideSchema.index({ vehicleId: 1, status: 1, departureAt: 1 });

const bookingSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, required: true },
    rideId: { type: Schema.Types.ObjectId, required: true },
    driverId: { type: Schema.Types.ObjectId, required: true },
    passengerId: { type: Schema.Types.ObjectId, required: true },
    zoneId: { type: Schema.Types.ObjectId, required: true },
    status: { type: String, enum: ['REQUESTED', 'CONFIRMED', 'DECLINED', 'CANCELLED'], default: 'REQUESTED' },
    /** True while REQUESTED or CONFIRMED. Lets indexes enforce "one live request" rules. */
    active: { type: Boolean, default: true },
    direction: { type: String, enum: ['MORNING', 'EVENING'], required: true },
    departureDate: { type: String, required: true },
  },
  { timestamps: true },
);
// One live request per person per ride, and one live seat per person per direction and day.
bookingSchema.index({ rideId: 1, passengerId: 1 }, { unique: true, partialFilterExpression: { active: true } });
bookingSchema.index(
  { passengerId: 1, direction: 1, departureDate: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
bookingSchema.index({ rideId: 1, createdAt: 1 });

/** Development only: what would have been emailed, so codes can be read without an email account. */
const outboxSchema = new Schema({
  to: { type: String, required: true },
  subject: { type: String, required: true },
  code: { type: String, default: null },
  createdAt: { type: Date, default: () => new Date() },
});
outboxSchema.index({ to: 1, createdAt: -1 });

/** Append-only record of privileged actions (approvals, suspensions, vehicle reviews, viewing a full plate, ...). */
const auditSchema = new Schema({
  // null for operator commands run on the server (src/cli.ts).
  actorId: { type: Schema.Types.ObjectId, default: null },
  companyId: { type: Schema.Types.ObjectId, default: null },
  action: { type: String, required: true },
  targetType: { type: String, required: true },
  targetId: { type: String, default: null },
  reason: { type: String, default: null },
  createdAt: { type: Date, default: () => new Date() },
});
auditSchema.index({ companyId: 1, createdAt: -1 });

/** In-app notifications. Kept for 90 days. */
const notificationSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true },
  type: { type: String, required: true },
  title: { type: String, required: true },
  body: { type: String, required: true },
  link: { type: String, default: null },
  readAt: { type: Date, default: null },
  createdAt: { type: Date, default: () => new Date() },
});
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86_400 });

/** A safety or conduct report. Seen by the reporter and the company's admins only. */
const reportSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, required: true },
    reporterId: { type: Schema.Types.ObjectId, required: true },
    subjectUserId: { type: Schema.Types.ObjectId, default: null },
    rideId: { type: Schema.Types.ObjectId, default: null },
    category: { type: String, enum: ['SAFETY', 'HARASSMENT', 'UNSAFE_DRIVING', 'NO_SHOW', 'OTHER'], required: true },
    details: { type: String, required: true },
    status: { type: String, enum: ['OPEN', 'IN_REVIEW', 'RESOLVED'], default: 'OPEN' },
    resolutionNote: { type: String, default: null },
    resolvedById: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: true },
);
reportSchema.index({ companyId: 1, status: 1, createdAt: -1 });

/** Someone a person does not want to ride with. Works both ways and is never revealed to the blocked person. */
const blockSchema = new Schema({
  blockerId: { type: Schema.Types.ObjectId, required: true },
  blockedId: { type: Schema.Types.ObjectId, required: true },
  createdAt: { type: Date, default: () => new Date() },
});
blockSchema.index({ blockerId: 1, blockedId: 1 }, { unique: true });
blockSchema.index({ blockedId: 1 });

/** A rating after a shared ride (1 to 5). Shown only as an average, and only once there are a few. */
const ratingSchema = new Schema({
  rideId: { type: Schema.Types.ObjectId, required: true },
  raterId: { type: Schema.Types.ObjectId, required: true },
  rateeId: { type: Schema.Types.ObjectId, required: true },
  score: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, default: null },
  createdAt: { type: Date, default: () => new Date() },
});
ratingSchema.index({ rideId: 1, raterId: 1, rateeId: 1 }, { unique: true });
ratingSchema.index({ rateeId: 1 });

/**
 * Live location a ride's participant chose to share during that trip only. Overwritten in place (no history kept) and
 * deleted automatically when it expires shortly after the trip.
 */
const locationSchema = new Schema({
  rideId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  accuracyM: { type: Number, default: null },
  updatedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
});
locationSchema.index({ rideId: 1, userId: 1 }, { unique: true });
locationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** A driver's weekly ride. Rides are created from it for the coming two weeks. */
const scheduleSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, required: true },
    driverId: { type: Schema.Types.ObjectId, required: true },
    vehicleId: { type: Schema.Types.ObjectId, required: true },
    officeId: { type: Schema.Types.ObjectId, required: true },
    direction: { type: String, enum: ['MORNING', 'EVENING'], required: true },
    /** "HH:mm" in India time. */
    time: { type: String, required: true },
    weekdays: { type: [Number], required: true },
    seats: { type: Number, required: true, min: 1, max: 6 },
    zoneIds: { type: [Schema.Types.ObjectId], required: true },
    notes: { type: String, default: null },
    active: { type: Boolean, default: true },
    /** India calendar days ("YYYY-MM-DD") the driver skipped. */
    skipDates: { type: [String], default: [] },
  },
  { timestamps: true },
);
scheduleSchema.index({ driverId: 1, direction: 1 }, { unique: true });
scheduleSchema.index({ active: 1 });

export const AuditLog = mongoose.model('AuditLog', auditSchema);
/** A phone registered for push notifications. The token is refreshed whenever the app opens; stale ones expire. */
const deviceTokenSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  token: { type: String, required: true, unique: true },
  platform: { type: String, enum: ['android', 'ios'], required: true },
  updatedAt: { type: Date, default: () => new Date() },
});
deviceTokenSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 60 * 86_400 });

export const Notification = mongoose.model('Notification', notificationSchema);
export const DeviceToken = mongoose.model('DeviceToken', deviceTokenSchema);
export const Report = mongoose.model('Report', reportSchema);
export const Block = mongoose.model('Block', blockSchema);
export const Rating = mongoose.model('Rating', ratingSchema);
export const LocationShare = mongoose.model('LocationShare', locationSchema);
export const Schedule = mongoose.model('Schedule', scheduleSchema);
export type ScheduleDoc = InferSchemaType<typeof scheduleSchema> & { _id: Types.ObjectId };

export const Company = mongoose.model('Company', companySchema);
export const User = mongoose.model('User', userSchema);
export const Photo = mongoose.model('Photo', photoSchema);
export const Code = mongoose.model('Code', codeSchema);
export const Session = mongoose.model('Session', sessionSchema);
export const Vehicle = mongoose.model('Vehicle', vehicleSchema);
export const Commute = mongoose.model('Commute', commuteSchema);
export const Ride = mongoose.model('Ride', rideSchema);
export const Booking = mongoose.model('Booking', bookingSchema);
export const Outbox = mongoose.model('Outbox', outboxSchema);

export type CompanyDoc = InferSchemaType<typeof companySchema> & { _id: Types.ObjectId };
export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export type VehicleDoc = InferSchemaType<typeof vehicleSchema> & { _id: Types.ObjectId };
export type CommuteDoc = InferSchemaType<typeof commuteSchema> & { _id: Types.ObjectId };
export type RideDoc = InferSchemaType<typeof rideSchema> & { _id: Types.ObjectId };
export type BookingDoc = InferSchemaType<typeof bookingSchema> & { _id: Types.ObjectId };

/** Builds every index (unique and partial ones matter for correctness, so this is awaited at start-up). */
export async function syncIndexes(): Promise<void> {
  for (const m of [
    Company,
    User,
    Photo,
    Code,
    Session,
    Vehicle,
    Commute,
    Ride,
    Booking,
    Outbox,
    AuditLog,
    Notification,
    DeviceToken,
    Report,
    Block,
    Rating,
    LocationShare,
    Schedule,
  ]) {
    await m.syncIndexes();
  }
  // Records written before roles existed: give them the default so queries on role match them.
  await User.updateMany({ role: { $exists: false } }, { $set: { role: 'EMPLOYEE' } });
}

/** True for a MongoDB duplicate-key error (a unique index refused the write). */
export function isDuplicate(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: number }).code === 11000;
}
