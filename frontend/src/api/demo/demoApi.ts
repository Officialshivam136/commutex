import type { CommuteXApi, DemoControls } from '../api';
import {
  ApiError,
  type Booking,
  type BlockedPerson,
  type BookingStatus,
  type Inbox,
  type MyReport,
  type Schedule,
  type ScheduleInput,
  type SharedLocation,
  type Company,
  type CommuteInput,
  type CommuteMode,
  type CommutePreference,
  type Direction,
  type FieldError,
  type IneligibleReason,
  type MyTrip,
  type Profile,
  type ProfileUpdate,
  type Ride,
  type RideInput,
  type RideSearch,
  type User,
  type UserStatus,
  type Vehicle,
  type VehicleCategory,
  type VehicleInput,
  type VehiclePreference,
  type VerificationStatus,
} from '../types';
import {
  CAR_MAX_PASSENGERS,
  collapse,
  departureError,
  distanceKm,
  emailError,
  isValidPlate,
  MAX_PICKUP_AREAS,
  MAX_VEHICLES,
  maskPlate,
  nameError,
  normalizePhone,
  normalizePlate,
  NOTES_MAX,
  passwordOk,
  phoneError,
  suggestedContribution,
  windowError,
} from '../../lib/rules';
import { istDate, istInstant, isoWeekday, nextDays } from '../../lib/time';
import { DEMO_DOMAIN, DEMO_PASSWORD, DEMO_REQUESTER, SEED_COMPANY, SEED_COWORKERS, type SeedCompany } from './seed';

// ---------------------------------------------------------------------------------------------------------------
// Storage model (kept in localStorage as one JSON document)
// ---------------------------------------------------------------------------------------------------------------

interface UserRow {
  id: string;
  companyId: string;
  email: string;
  salt: string;
  passwordHash: string;
  status: UserStatus;
  emailVerified: boolean;
  companyApproved: boolean;
  profile: Profile;
  createdAt: string;
  /** A simulated coworker from the sample data. */
  coworkerKey?: string;
}

interface CodeRow {
  email: string;
  purpose: 'VERIFY' | 'RESET';
  code: string;
  expiresAt: string;
  issuedAt: string;
  attempts: number;
}

interface VehicleRow {
  id: string;
  ownerId: string;
  category: VehicleCategory;
  make: string;
  model: string;
  color: string | null;
  registrationNumber: string;
  passengerCapacity: number;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  rulesAcceptedAt: string;
  createdAt: string;
}

interface CommuteRow {
  userId: string;
  direction: Direction;
  officeId: string;
  zoneId: string;
  startMin: number;
  endMin: number;
  weekdays: number[];
  vehiclePreference: VehiclePreference;
  maxDetourMin: number;
  paused: boolean;
}

interface RideRow {
  id: string;
  companyId: string;
  driverId: string;
  vehicleId: string | null;
  officeId: string;
  direction: Direction;
  departureAt: string;
  seatsOffered: number;
  zoneIds: string[];
  notes: string | null;
  status: 'OPEN' | 'CANCELLED';
  cancelReason: string | null;
  createdAt: string;
  seeded?: boolean;
  /** When the simulated coworker will ask for a seat on this ride (demo only). */
  demoRequestAt?: string | null;
}

interface BookingRow {
  id: string;
  rideId: string;
  passengerId: string;
  zoneId: string;
  status: BookingStatus;
  createdAt: string;
  /** Simulated drivers confirm on their own after a few seconds (demo only). */
  autoConfirmAt?: string | null;
}

interface OutboxRow {
  to: string;
  subject: string;
  code: string | null;
  at: string;
}

interface Db {
  version: 1;
  companies: SeedCompany[];
  users: UserRow[];
  codes: CodeRow[];
  vehicles: VehicleRow[];
  commute: CommuteRow[];
  rides: RideRow[];
  bookings: BookingRow[];
  outbox: OutboxRow[];
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface DemoOptions {
  storage?: KeyValueStore;
  now?: () => Date;
  /** Simulated network delay, so loading states are visible. */
  latencyMs?: number;
}

const DB_KEY = 'commutex.demo.db.v1';
const SESSION_KEY = 'commutex.demo.session';
const CODE_TTL_MS = 15 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const MAX_CODE_ATTEMPTS = 5;
const AUTO_CONFIRM_MS = 5_000;
const DEMO_REQUEST_MS = 20_000;
const MAX_PHOTO_CHARS = 400_000;

// ---------------------------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------------------------

const uuid = () => globalThis.crypto.randomUUID();

function sixDigits(): string {
  const n = new Uint32Array(1);
  globalThis.crypto.getRandomValues(n);
  return String(n[0] % 1_000_000).padStart(6, '0');
}

async function sha256(text: string): Promise<string> {
  const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const hashPassword = (salt: string, password: string) => sha256(`${salt}:${password}`);

const err = (code: string, message: string, fields: FieldError[] = []) => new ApiError(code, message, fields);
const invalid = (fields: FieldError[]) => err('VALIDATION_FAILED', 'Some fields need attention.', fields);
const notFound = (what: string) => err('NOT_FOUND', `${what} not found.`);
const label = (d: Direction) => (d === 'MORNING' ? 'morning' : 'evening');
const isActiveBooking = (b: BookingRow) => b.status === 'REQUESTED' || b.status === 'CONFIRMED';

function emptyProfile(): Profile {
  return {
    fullName: null,
    designation: null,
    commuteMode: null,
    phone: null,
    emergencyContact: null,
    photoUrl: null,
    showPhoto: true,
    completed: false,
  };
}

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The demo implementation
// ---------------------------------------------------------------------------------------------------------------

/**
 * A complete, rule-enforcing stand-in for the backend that keeps everything in this browser. The sample company and
 * coworkers are simulated: their rides are regenerated for the coming days, they confirm seat requests on their own,
 * and one of them asks for a seat on rides you offer, so both sides of a ride can be tried.
 */
export class DemoApi implements CommuteXApi, DemoControls {
  private readonly storage: KeyValueStore;
  private readonly now: () => Date;
  private readonly latencyMs: number;
  private db: Db | null = null;

  constructor(options: DemoOptions = {}) {
    this.storage = options.storage ?? memoryStore();
    this.now = options.now ?? (() => new Date());
    this.latencyMs = options.latencyMs ?? 0;
  }

  // ----- plumbing -----

  private async load(): Promise<Db> {
    if (!this.db) {
      const raw = this.storage.getItem(DB_KEY);
      let parsed: Db | null = null;
      if (raw) {
        try {
          parsed = JSON.parse(raw) as Db;
          if (parsed.version !== 1) parsed = null;
        } catch {
          parsed = null;
        }
      }
      this.db = parsed ?? (await this.seed());
    }
    this.tick(this.db);
    return this.db;
  }

  private persist(): void {
    if (this.db) this.storage.setItem(DB_KEY, JSON.stringify(this.db));
  }

  /** Runs one operation: simulated latency, then the change, then save (also after a failure that recorded something). */
  private async run<T>(fn: (db: Db) => T | Promise<T>): Promise<T> {
    if (this.latencyMs > 0) await new Promise((r) => setTimeout(r, this.latencyMs));
    const db = await this.load();
    try {
      const result = await fn(db);
      return result === undefined ? result : structuredClone(result);
    } finally {
      this.persist();
    }
  }

  private async seed(): Promise<Db> {
    const now = this.now().toISOString();
    const users: UserRow[] = [];
    const vehicles: VehicleRow[] = [];
    for (const c of SEED_COWORKERS) {
      const salt = uuid();
      const id = `u-${c.key}`;
      users.push({
        id,
        companyId: SEED_COMPANY.id,
        email: c.email,
        salt,
        passwordHash: await hashPassword(salt, DEMO_PASSWORD),
        status: 'ACTIVE',
        emailVerified: true,
        companyApproved: true,
        profile: { ...c.profile },
        createdAt: now,
        coworkerKey: c.key,
      });
      if (c.vehicle) {
        vehicles.push({
          id: `v-${c.key}`,
          ownerId: id,
          ...c.vehicle,
          verificationNote: null,
          rulesAcceptedAt: now,
          createdAt: now,
        });
      }
    }
    return {
      version: 1,
      companies: [structuredClone(SEED_COMPANY)],
      users,
      codes: [],
      vehicles,
      commute: [],
      rides: [],
      bookings: [],
      outbox: [],
    };
  }

  /** Time-driven demo behaviour, applied on every read: fresh sample rides, simulated confirmations and requests. */
  private tick(db: Db): void {
    const now = this.now();

    // Sample rides for the coming weekdays; old ones are dropped.
    const cutoff = now.getTime() - 2 * 86_400_000;
    const dropped = new Set(db.rides.filter((r) => r.seeded && Date.parse(r.departureAt) < cutoff).map((r) => r.id));
    if (dropped.size) {
      db.rides = db.rides.filter((r) => !dropped.has(r.id));
      db.bookings = db.bookings.filter((b) => !dropped.has(b.rideId));
    }
    for (const date of nextDays(4, now)) {
      if (isoWeekday(date) > 5) continue;
      for (const c of SEED_COWORKERS) {
        for (const r of c.rides ?? []) {
          const id = `seed-${c.key}-${date}-${r.direction}`;
          const at = istInstant(date, r.time);
          if (at.getTime() <= now.getTime() || db.rides.some((x) => x.id === id)) continue;
          db.rides.push({
            id,
            companyId: SEED_COMPANY.id,
            driverId: `u-${c.key}`,
            vehicleId: `v-${c.key}`,
            officeId: SEED_COMPANY.offices[0].id,
            direction: r.direction,
            departureAt: at.toISOString(),
            seatsOffered: r.seats,
            zoneIds: r.zoneIds,
            notes: r.notes ?? null,
            status: 'OPEN',
            cancelReason: null,
            createdAt: now.toISOString(),
            seeded: true,
          });
          // So a driver's inbox is not empty when you sign in as Priya.
          if (c.key === 'priya' && r.direction === 'MORNING') {
            db.bookings.push({
              id: `seedbk-${id}`,
              rideId: id,
              passengerId: `u-${DEMO_REQUESTER}`,
              zoneId: r.zoneIds[0],
              status: 'REQUESTED',
              createdAt: now.toISOString(),
            });
          }
        }
      }
    }

    // Simulated drivers confirm requests on their own.
    for (const b of db.bookings) {
      if (b.status !== 'REQUESTED' || !b.autoConfirmAt || Date.parse(b.autoConfirmAt) > now.getTime()) continue;
      const ride = db.rides.find((r) => r.id === b.rideId);
      b.autoConfirmAt = null;
      if (!ride || ride.status !== 'OPEN' || Date.parse(ride.departureAt) <= now.getTime()) continue;
      b.status = this.seatsLeft(db, ride) > 0 ? 'CONFIRMED' : 'DECLINED';
    }

    // A simulated coworker asks for a seat on rides you offer.
    for (const ride of db.rides) {
      if (!ride.demoRequestAt || Date.parse(ride.demoRequestAt) > now.getTime()) continue;
      ride.demoRequestAt = null;
      const requester = `u-${DEMO_REQUESTER}`;
      if (
        ride.status === 'OPEN' &&
        Date.parse(ride.departureAt) > now.getTime() &&
        ride.driverId !== requester &&
        this.seatsLeft(db, ride) > 0 &&
        !db.bookings.some((b) => b.rideId === ride.id && b.passengerId === requester)
      ) {
        db.bookings.push({
          id: uuid(),
          rideId: ride.id,
          passengerId: requester,
          zoneId: ride.zoneIds[0],
          status: 'REQUESTED',
          createdAt: now.toISOString(),
        });
      }
    }
  }

  // ----- lookups -----

  private sessionUser(db: Db): UserRow | null {
    const id = this.storage.getItem(SESSION_KEY);
    return id ? (db.users.find((u) => u.id === id) ?? null) : null;
  }

  private me(db: Db): UserRow {
    const u = this.sessionUser(db);
    if (!u) throw err('UNAUTHENTICATED', 'Please sign in again.');
    return u;
  }

  private activeMe(db: Db): UserRow {
    const u = this.me(db);
    if (u.status !== 'ACTIVE') throw err('ACCOUNT_NOT_ACTIVE', 'Your account is not active yet.');
    return u;
  }

  private company(db: Db, u: UserRow): SeedCompany {
    const c = db.companies.find((x) => x.id === u.companyId);
    if (!c) throw notFound('Company');
    return c;
  }

  private toUser(db: Db, u: UserRow): User {
    return {
      id: u.id,
      email: u.email,
      status: u.status,
      emailVerified: u.emailVerified,
      companyApproved: u.companyApproved,
      company: { id: u.companyId, name: this.company(db, u).name },
      profile: { ...u.profile },
      createdAt: u.createdAt,
    };
  }

  private eligibility(v: VehicleRow, c: SeedCompany): IneligibleReason | null {
    if (v.verificationStatus === 'REJECTED') return 'REJECTED';
    if (v.category === 'TWO_WHEELER' && !c.policy.allowTwoWheelers) return 'TWO_WHEELERS_DISABLED';
    if (c.policy.requireVehicleVerification && v.verificationStatus !== 'VERIFIED') return 'VERIFICATION_REQUIRED';
    return null;
  }

  private toVehicle(v: VehicleRow, c: SeedCompany): Vehicle {
    const reason = this.eligibility(v, c);
    return {
      id: v.id,
      category: v.category,
      make: v.make,
      model: v.model,
      color: v.color,
      registrationNumber: v.registrationNumber,
      passengerCapacity: v.passengerCapacity,
      verificationStatus: v.verificationStatus,
      verificationNote: v.verificationNote,
      eligibleForRides: reason === null,
      ineligibleReason: reason,
      rulesAcceptedAt: v.rulesAcceptedAt,
    };
  }

  private seatsLeft(db: Db, ride: RideRow): number {
    const taken = db.bookings.filter((b) => b.rideId === ride.id && b.status === 'CONFIRMED').length;
    return ride.seatsOffered - taken;
  }

  private vehicleInUse(db: Db, vehicleId: string): boolean {
    const now = this.now().getTime();
    return db.rides.some((r) => r.vehicleId === vehicleId && r.status === 'OPEN' && Date.parse(r.departureAt) > now);
  }

  /** Could a coworker see and join this ride right now? */
  private visible(db: Db, ride: RideRow, c: SeedCompany): boolean {
    const driver = db.users.find((u) => u.id === ride.driverId);
    const vehicle = db.vehicles.find((v) => v.id === ride.vehicleId);
    return (
      ride.companyId === c.id &&
      ride.status === 'OPEN' &&
      Date.parse(ride.departureAt) > this.now().getTime() &&
      driver?.status === 'ACTIVE' &&
      !!vehicle &&
      this.eligibility(vehicle, c) === null
    );
  }

  private personBrief(db: Db, id: string) {
    const u = db.users.find((x) => x.id === id);
    return {
      id,
      name: u?.profile.fullName ?? 'Coworker',
      designation: u?.profile.designation ?? null,
      photoUrl: u && u.profile.showPhoto ? u.profile.photoUrl : null,
    };
  }

  private toBooking(db: Db, b: BookingRow): Booking {
    const zone = db.companies.flatMap((c) => c.zones).find((z) => z.id === b.zoneId);
    return {
      id: b.id,
      rideId: b.rideId,
      passenger: this.personBrief(db, b.passengerId),
      zone: { id: b.zoneId, name: zone?.name ?? 'Area' },
      status: b.status,
      createdAt: b.createdAt,
    };
  }

  private toRide(db: Db, r: RideRow, viewerId: string): Ride {
    const c = db.companies.find((x) => x.id === r.companyId)!;
    const office = c.offices.find((o) => o.id === r.officeId)!;
    const zones = r.zoneIds.map((id) => c.zones.find((z) => z.id === id)!).filter(Boolean);
    const v = db.vehicles.find((x) => x.id === r.vehicleId) ?? null;
    const now = this.now().getTime();
    const mine = r.driverId === viewerId;
    const km = zones.length ? distanceKm(zones[0], office) : 0;
    const myBookings = db.bookings
      .filter((b) => b.rideId === r.id && b.passengerId === viewerId)
      .sort(
        (a, b) => Number(isActiveBooking(b)) - Number(isActiveBooking(a)) || b.createdAt.localeCompare(a.createdAt),
      );
    const driver = this.personBrief(db, r.driverId);
    return {
      id: r.id,
      direction: r.direction,
      state: r.status === 'CANCELLED' ? 'CANCELLED' : Date.parse(r.departureAt) <= now ? 'DEPARTED' : 'OPEN',
      departureAt: r.departureAt,
      seatsOffered: r.seatsOffered,
      seatsAvailable: this.seatsLeft(db, r),
      notes: r.notes,
      office: { id: office.id, name: office.name },
      areas: zones.map((z) => ({ id: z.id, name: z.name })),
      driver: mine
        ? { ...driver, photoUrl: db.users.find((u) => u.id === viewerId)?.profile.photoUrl ?? null }
        : driver,
      vehicle: v
        ? {
            category: v.category,
            make: v.make,
            model: v.model,
            color: v.color,
            registrationMasked: maskPlate(v.registrationNumber),
            verification: v.verificationStatus,
          }
        : null,
      isMine: mine,
      approxDistanceKm: km,
      suggestedContribution: suggestedContribution(km, v?.category ?? 'CAR', r.seatsOffered),
      myBooking: myBookings[0] ? this.toBooking(db, myBookings[0]) : null,
      requests: mine
        ? db.bookings
            .filter((b) => b.rideId === r.id)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            .map((b) => this.toBooking(db, b))
        : [],
      cancelReason: r.cancelReason,
    };
  }

  private issueCode(db: Db, email: string, purpose: 'VERIFY' | 'RESET'): void {
    const now = this.now();
    const code = sixDigits();
    db.codes = db.codes.filter((c) => !(c.email === email && c.purpose === purpose));
    db.codes.push({
      email,
      purpose,
      code,
      issuedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + CODE_TTL_MS).toISOString(),
      attempts: 0,
    });
    db.outbox.push({
      to: email,
      subject: purpose === 'VERIFY' ? 'Your CommuteX verification code' : 'Reset your CommuteX password',
      code,
      at: now.toISOString(),
    });
  }

  /** Checks a code; counts the attempt before comparing. */
  private consumeCode(db: Db, email: string, purpose: 'VERIFY' | 'RESET', code: string): void {
    const row = db.codes.find((c) => c.email === email && c.purpose === purpose);
    if (!row || Date.parse(row.expiresAt) <= this.now().getTime()) {
      throw err('CODE_EXPIRED', 'That code has expired. Ask for a new one.');
    }
    if (row.attempts >= MAX_CODE_ATTEMPTS) {
      throw err('TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Ask for a new code.');
    }
    row.attempts += 1;
    if (row.code !== code.trim()) {
      const left = MAX_CODE_ATTEMPTS - row.attempts;
      throw left > 0
        ? err('INVALID_CODE', `That code isn't right. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`)
        : err('TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Ask for a new code.');
    }
    db.codes = db.codes.filter((c) => c !== row);
  }

  // ----- DemoControls -----

  readonly kind = 'browser' as const;

  async lastCode(email: string): Promise<string | null> {
    const raw = this.db
      ? this.db
      : (() => {
          const s = this.storage.getItem(DB_KEY);
          return s ? (JSON.parse(s) as Db) : null;
        })();
    const rows = raw?.outbox.filter((m) => m.to === email.trim().toLowerCase() && m.code) ?? [];
    return rows.length ? rows[rows.length - 1].code : null;
  }

  reset(): void {
    this.storage.removeItem(DB_KEY);
    this.storage.removeItem(SESSION_KEY);
    this.db = null;
  }

  // ----- Session -----

  currentUser(): Promise<User | null> {
    return this.run((db) => {
      const u = this.sessionUser(db);
      return u ? this.toUser(db, u) : null;
    });
  }

  register(emailRaw: string, password: string): Promise<void> {
    return this.run(async (db) => {
      const email = emailRaw.trim().toLowerCase();
      const eErr = emailError(email);
      if (eErr) throw invalid([{ field: 'email', message: eErr }]);
      const company = db.companies.find((c) => c.domains.includes(email.split('@')[1]));
      if (!company) {
        throw err(
          'COMPANY_NOT_SUPPORTED',
          `Your company isn't on CommuteX yet. In this demo, use an address ending in @${DEMO_DOMAIN}.`,
          [{ field: 'email', message: "Your company isn't on CommuteX yet." }],
        );
      }
      if (!passwordOk(password, email)) {
        throw err('WEAK_PASSWORD', 'Choose a stronger password.', [
          { field: 'password', message: 'This password does not meet the rules below.' },
        ]);
      }
      const existing = db.users.find((u) => u.email === email);
      if (existing?.emailVerified) {
        // Same response as a new sign-up, so nobody can find out who has an account. The owner gets told instead.
        db.outbox.push({
          to: email,
          subject: 'Someone tried to sign up with your email',
          code: null,
          at: this.now().toISOString(),
        });
        return;
      }
      const salt = uuid();
      const hash = await hashPassword(salt, password);
      if (existing) {
        existing.salt = salt;
        existing.passwordHash = hash;
      } else {
        db.users.push({
          id: uuid(),
          companyId: company.id,
          email,
          salt,
          passwordHash: hash,
          status: 'PENDING_EMAIL',
          emailVerified: false,
          companyApproved: false,
          profile: emptyProfile(),
          createdAt: this.now().toISOString(),
        });
      }
      this.issueCode(db, email, 'VERIFY');
    });
  }

  resendCode(emailRaw: string): Promise<void> {
    return this.run((db) => {
      const email = emailRaw.trim().toLowerCase();
      const user = db.users.find((u) => u.email === email);
      if (!user || user.emailVerified) return;
      const last = db.codes.find((c) => c.email === email && c.purpose === 'VERIFY');
      if (last && this.now().getTime() - Date.parse(last.issuedAt) < RESEND_COOLDOWN_MS) {
        throw err('RATE_LIMITED', 'Please wait a minute before asking for another code.');
      }
      this.issueCode(db, email, 'VERIFY');
    });
  }

  verifyEmail(emailRaw: string, code: string): Promise<User> {
    return this.run((db) => {
      const email = emailRaw.trim().toLowerCase();
      const user = db.users.find((u) => u.email === email);
      if (!user) throw err('CODE_EXPIRED', 'That code has expired. Ask for a new one.');
      this.consumeCode(db, email, 'VERIFY', code);
      user.emailVerified = true;
      // The demo company accepts a verified work email as proof of employment.
      user.companyApproved = true;
      user.status = 'ACTIVE';
      this.storage.setItem(SESSION_KEY, user.id);
      return this.toUser(db, user);
    });
  }

  login(emailRaw: string, password: string): Promise<User> {
    return this.run(async (db) => {
      const email = emailRaw.trim().toLowerCase();
      const user = db.users.find((u) => u.email === email);
      const ok = user ? (await hashPassword(user.salt, password)) === user.passwordHash : false;
      if (!user || !ok) throw err('INVALID_CREDENTIALS', 'Email or password is incorrect.');
      if (!user.emailVerified) throw err('EMAIL_NOT_VERIFIED', 'Verify your work email to continue.');
      this.storage.setItem(SESSION_KEY, user.id);
      return this.toUser(db, user);
    });
  }

  logout(): Promise<void> {
    return this.run(() => {
      this.storage.removeItem(SESSION_KEY);
    });
  }

  forgotPassword(emailRaw: string): Promise<void> {
    return this.run((db) => {
      const email = emailRaw.trim().toLowerCase();
      const user = db.users.find((u) => u.email === email);
      if (user?.emailVerified) this.issueCode(db, email, 'RESET');
    });
  }

  resetPassword(emailRaw: string, code: string, newPassword: string): Promise<void> {
    return this.run(async (db) => {
      const email = emailRaw.trim().toLowerCase();
      const user = db.users.find((u) => u.email === email);
      if (!user) throw err('CODE_EXPIRED', 'That code has expired. Ask for a new one.');
      if (!passwordOk(newPassword, email)) {
        throw err('WEAK_PASSWORD', 'Choose a stronger password.', [
          { field: 'password', message: 'This password does not meet the rules below.' },
        ]);
      }
      this.consumeCode(db, email, 'RESET', code);
      user.salt = uuid();
      user.passwordHash = await hashPassword(user.salt, newPassword);
      // Signs this browser out, as the real service signs every device out.
      if (this.storage.getItem(SESSION_KEY) === user.id) this.storage.removeItem(SESSION_KEY);
    });
  }

  // ----- Profile -----

  updateProfile(update: ProfileUpdate): Promise<User> {
    return this.run((db) => {
      const u = this.me(db);
      const p = u.profile;
      const fields: FieldError[] = [];
      if (update.fullName !== undefined) {
        const e = nameError(update.fullName);
        if (e) fields.push({ field: 'fullName', message: e });
      }
      if (update.designation && collapse(update.designation).length > 80) {
        fields.push({ field: 'designation', message: 'Keep this to 80 characters or fewer.' });
      }
      if (update.phone) {
        const e = phoneError(update.phone);
        if (e) fields.push({ field: 'phone', message: e });
      }
      if (update.emergencyContact) {
        if (nameError(update.emergencyContact.name))
          fields.push({ field: 'emergencyContact.name', message: 'Enter their name.' });
        const e =
          phoneError(update.emergencyContact.phone) ??
          (update.emergencyContact.phone.trim() ? null : 'Enter their phone number.');
        if (e) fields.push({ field: 'emergencyContact.phone', message: e });
      }
      if (fields.length) throw invalid(fields);

      if (update.fullName !== undefined) p.fullName = collapse(update.fullName);
      if (update.designation !== undefined) p.designation = update.designation ? collapse(update.designation) : null;
      if (update.commuteMode !== undefined) p.commuteMode = update.commuteMode as CommuteMode;
      if (update.phone !== undefined) p.phone = update.phone ? normalizePhone(update.phone) : null;
      if (update.emergencyContact !== undefined) {
        p.emergencyContact = update.emergencyContact
          ? { name: collapse(update.emergencyContact.name), phone: normalizePhone(update.emergencyContact.phone) }
          : null;
      }
      if (update.showPhoto !== undefined) p.showPhoto = update.showPhoto;
      p.completed = !!p.fullName && !!p.commuteMode;
      return this.toUser(db, u);
    });
  }

  setPhoto(dataUrl: string | null): Promise<User> {
    return this.run((db) => {
      const u = this.me(db);
      if (dataUrl !== null) {
        if (!/^data:image\/(jpeg|png|webp);base64,/.test(dataUrl))
          throw err('INVALID_IMAGE', 'Use a JPEG, PNG or WebP image.');
        if (dataUrl.length > MAX_PHOTO_CHARS) throw err('PAYLOAD_TOO_LARGE', 'That photo is too large.');
      }
      u.profile.photoUrl = dataUrl;
      return this.toUser(db, u);
    });
  }

  deleteAccount(password: string): Promise<string | null> {
    return this.run(async (db) => {
      const u = this.me(db);
      if ((await hashPassword(u.salt, password)) !== u.passwordHash) {
        throw err('INVALID_CREDENTIALS', 'That password is not correct.', [
          { field: 'password', message: 'That password is not correct.' },
        ]);
      }
      const now = this.now().toISOString();
      for (const r of db.rides.filter((x) => x.driverId === u.id && x.status === 'OPEN')) {
        r.status = 'CANCELLED';
        r.cancelReason = 'The driver closed their account.';
        for (const b of db.bookings.filter((x) => x.rideId === r.id && isActiveBooking(x))) b.status = 'CANCELLED';
      }
      for (const b of db.bookings.filter((x) => x.passengerId === u.id && isActiveBooking(x))) b.status = 'CANCELLED';
      db.vehicles = db.vehicles.filter((v) => v.ownerId !== u.id);
      db.commute = db.commute.filter((c) => c.userId !== u.id);
      db.codes = db.codes.filter((c) => c.email !== u.email);
      db.users = db.users.filter((x) => x.id !== u.id);
      db.outbox.push({ to: u.email, subject: 'Your CommuteX account was deleted', code: null, at: now });
      this.storage.removeItem(SESSION_KEY);
      return null; // the demo deletes at once; the server keeps a grace period
    });
  }

  // ----- Company -----

  myCompany(): Promise<Company> {
    return this.run((db) => {
      const c = this.company(db, this.activeMe(db));
      return {
        id: c.id,
        name: c.name,
        policy: { ...c.policy },
        offices: c.offices.map((o) => ({ ...o })),
        pickupZones: c.zones.map((z) => ({ ...z })),
      };
    });
  }

  // ----- Vehicles -----

  listVehicles(): Promise<Vehicle[]> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const c = this.company(db, u);
      return db.vehicles
        .filter((v) => v.ownerId === u.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((v) => this.toVehicle(v, c));
    });
  }

  private checkVehicleFields(input: Partial<VehicleInput>, category: VehicleCategory): FieldError[] {
    const f: FieldError[] = [];
    if (input.make !== undefined && (collapse(input.make).length < 2 || collapse(input.make).length > 40)) {
      f.push({ field: 'make', message: 'Enter the make, for example Maruti Suzuki.' });
    }
    if (input.model !== undefined && (collapse(input.model).length < 1 || collapse(input.model).length > 40)) {
      f.push({ field: 'model', message: 'Enter the model, for example Swift.' });
    }
    if (input.color && collapse(input.color).length > 30)
      f.push({ field: 'color', message: 'Keep this to 30 characters or fewer.' });
    if (input.registrationNumber !== undefined && !isValidPlate(normalizePlate(input.registrationNumber))) {
      f.push({
        field: 'registrationNumber',
        message: 'Enter a valid Indian registration number, for example KA01AB1234.',
      });
    }
    if (input.passengerCapacity !== undefined) {
      const n = input.passengerCapacity;
      if (category === 'TWO_WHEELER' && n !== 1)
        f.push({ field: 'passengerCapacity', message: 'A two-wheeler carries exactly one pillion rider.' });
      if (category === 'CAR' && (!Number.isInteger(n) || n < 1 || n > CAR_MAX_PASSENGERS)) {
        f.push({
          field: 'passengerCapacity',
          message: `A car can carry 1 to ${CAR_MAX_PASSENGERS} passengers besides the driver.`,
        });
      }
    }
    return f;
  }

  createVehicle(input: VehicleInput): Promise<Vehicle> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const c = this.company(db, u);
      if (input.category === 'TWO_WHEELER' && !c.policy.allowTwoWheelers) {
        throw err('TWO_WHEELERS_NOT_ENABLED', "Bike pooling isn't enabled for your company yet.");
      }
      const fields = this.checkVehicleFields(input, input.category);
      if (!input.acceptSafetyRules)
        fields.push({ field: 'acceptSafetyRules', message: 'Accept the safety rules to add a vehicle.' });
      if (fields.length) throw invalid(fields);
      const mine = db.vehicles.filter((v) => v.ownerId === u.id);
      if (mine.length >= MAX_VEHICLES) {
        throw err('VEHICLE_LIMIT_REACHED', `You can add up to ${MAX_VEHICLES} vehicles. Remove one to add another.`);
      }
      const plate = normalizePlate(input.registrationNumber);
      if (mine.some((v) => v.registrationNumber === plate)) {
        throw err('VEHICLE_EXISTS', 'You have already added a vehicle with this registration number.', [
          { field: 'registrationNumber', message: 'You have already added a vehicle with this registration number.' },
        ]);
      }
      const now = this.now().toISOString();
      const row: VehicleRow = {
        id: uuid(),
        ownerId: u.id,
        category: input.category,
        make: collapse(input.make),
        model: collapse(input.model),
        color: input.color && collapse(input.color) ? collapse(input.color) : null,
        registrationNumber: plate,
        passengerCapacity: input.category === 'TWO_WHEELER' ? 1 : input.passengerCapacity,
        verificationStatus: 'SELF_DECLARED',
        verificationNote: null,
        rulesAcceptedAt: now,
        createdAt: now,
      };
      db.vehicles.push(row);
      return this.toVehicle(row, c);
    });
  }

  updateVehicle(id: string, input: Partial<Omit<VehicleInput, 'category' | 'acceptSafetyRules'>>): Promise<Vehicle> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const c = this.company(db, u);
      const v = db.vehicles.find((x) => x.id === id && x.ownerId === u.id);
      if (!v) throw notFound('Vehicle');
      const fields = this.checkVehicleFields(input, v.category);
      if (fields.length) throw invalid(fields);

      const next = {
        make: input.make !== undefined ? collapse(input.make) : v.make,
        model: input.model !== undefined ? collapse(input.model) : v.model,
        registrationNumber:
          input.registrationNumber !== undefined ? normalizePlate(input.registrationNumber) : v.registrationNumber,
        passengerCapacity: input.passengerCapacity ?? v.passengerCapacity,
      };
      const identityChanged =
        next.make !== v.make ||
        next.model !== v.model ||
        next.registrationNumber !== v.registrationNumber ||
        next.passengerCapacity !== v.passengerCapacity;
      if (identityChanged && this.vehicleInUse(db, v.id)) {
        throw err(
          'VEHICLE_IN_USE',
          'This vehicle is part of upcoming rides, so only its colour can change until they are over.',
        );
      }
      if (
        next.registrationNumber !== v.registrationNumber &&
        db.vehicles.some((x) => x.ownerId === u.id && x.registrationNumber === next.registrationNumber)
      ) {
        throw err('VEHICLE_EXISTS', 'You have already added a vehicle with this registration number.', [
          { field: 'registrationNumber', message: 'You have already added a vehicle with this registration number.' },
        ]);
      }
      Object.assign(v, next);
      if (input.color !== undefined) v.color = input.color && collapse(input.color) ? collapse(input.color) : null;
      if (identityChanged && v.verificationStatus !== 'SELF_DECLARED') {
        // A review applies to the vehicle as it was reviewed.
        v.verificationStatus = 'SELF_DECLARED';
        v.verificationNote = null;
      }
      return this.toVehicle(v, c);
    });
  }

  deleteVehicle(id: string): Promise<void> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const v = db.vehicles.find((x) => x.id === id && x.ownerId === u.id);
      if (!v) throw notFound('Vehicle');
      if (this.vehicleInUse(db, v.id)) {
        throw err('VEHICLE_IN_USE', 'This vehicle is part of upcoming rides. Cancel them first, then remove it.');
      }
      db.vehicles = db.vehicles.filter((x) => x !== v);
      for (const r of db.rides.filter((x) => x.vehicleId === v.id)) r.vehicleId = null;
    });
  }

  // ----- Commute -----

  private toCommute(_db: Db, row: CommuteRow, c: SeedCompany): CommutePreference {
    const office = c.offices.find((o) => o.id === row.officeId)!;
    const zone = c.zones.find((z) => z.id === row.zoneId)!;
    return {
      direction: row.direction,
      office: { id: office.id, name: office.name },
      zone: { id: zone.id, name: zone.name },
      startMin: row.startMin,
      endMin: row.endMin,
      weekdays: [...row.weekdays],
      vehiclePreference: row.vehiclePreference,
      maxDetourMin: row.maxDetourMin,
      paused: row.paused,
      approxDistanceKm: distanceKm(zone, office),
    };
  }

  listCommute(): Promise<CommutePreference[]> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const c = this.company(db, u);
      return db.commute
        .filter((x) => x.userId === u.id)
        .sort((a, b) => (a.direction === b.direction ? 0 : a.direction === 'MORNING' ? -1 : 1))
        .map((x) => this.toCommute(db, x, c));
    });
  }

  saveCommute(direction: Direction, input: CommuteInput): Promise<CommutePreference> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const c = this.company(db, u);
      const fields: FieldError[] = [];
      if (!c.offices.some((o) => o.id === input.officeId))
        fields.push({ field: 'officeId', message: "Choose one of your company's offices." });
      if (!c.zones.some((z) => z.id === input.zoneId)) fields.push({ field: 'zoneId', message: 'Choose your area.' });
      const w = windowError(input.startMin, input.endMin);
      if (w) fields.push({ field: 'window', message: w });
      const days = [...new Set(input.weekdays)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
      if (!days.length) fields.push({ field: 'weekdays', message: 'Pick at least one day.' });
      if (input.vehiclePreference === 'TWO_WHEELER' && !c.policy.allowTwoWheelers) {
        fields.push({ field: 'vehiclePreference', message: "Bike pooling isn't enabled for your company yet." });
      }
      if (!Number.isInteger(input.maxDetourMin) || input.maxDetourMin < 0 || input.maxDetourMin > 30) {
        fields.push({ field: 'maxDetourMin', message: 'Choose 0 to 30 minutes.' });
      }
      if (fields.length) throw invalid(fields);
      const existing = db.commute.find((x) => x.userId === u.id && x.direction === direction);
      const row: CommuteRow = { userId: u.id, direction, ...input, weekdays: days, paused: existing?.paused ?? false };
      db.commute = db.commute.filter((x) => x !== existing);
      db.commute.push(row);
      return this.toCommute(db, row, c);
    });
  }

  setCommutePaused(direction: Direction, paused: boolean): Promise<CommutePreference> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const row = db.commute.find((x) => x.userId === u.id && x.direction === direction);
      if (!row) throw err('NOT_FOUND', `You have not set up a ${label(direction)} commute.`);
      row.paused = paused;
      return this.toCommute(db, row, this.company(db, u));
    });
  }

  deleteCommute(direction: Direction): Promise<void> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const before = db.commute.length;
      db.commute = db.commute.filter((x) => !(x.userId === u.id && x.direction === direction));
      if (db.commute.length === before) throw err('NOT_FOUND', `You have not set up a ${label(direction)} commute.`);
    });
  }

  // ----- Rides -----

  searchRides(q: RideSearch): Promise<Ride[]> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const c = this.company(db, u);
      return db.rides
        .filter(
          (r) =>
            r.driverId !== u.id &&
            this.visible(db, r, c) &&
            this.seatsLeft(db, r) > 0 &&
            (!q.direction || r.direction === q.direction) &&
            (!q.date || istDate(new Date(r.departureAt)) === q.date) &&
            (!q.zoneId || r.zoneIds.includes(q.zoneId)),
        )
        .sort((a, b) => a.departureAt.localeCompare(b.departureAt))
        .map((r) => this.toRide(db, r, u.id));
    });
  }

  myRides(scope: 'upcoming' | 'past'): Promise<Ride[]> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const now = this.now().getTime();
      const upcoming = (r: RideRow) => r.status === 'OPEN' && Date.parse(r.departureAt) > now;
      return db.rides
        .filter((r) => r.driverId === u.id && (scope === 'upcoming' ? upcoming(r) : !upcoming(r)))
        .sort((a, b) => (scope === 'upcoming' ? 1 : -1) * a.departureAt.localeCompare(b.departureAt))
        .map((r) => this.toRide(db, r, u.id));
    });
  }

  getRide(id: string): Promise<Ride> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const c = this.company(db, u);
      const r = db.rides.find((x) => x.id === id && x.companyId === c.id);
      const involved =
        r && (r.driverId === u.id || db.bookings.some((b) => b.rideId === r.id && b.passengerId === u.id));
      // A ride you may not see looks exactly like one that does not exist.
      if (!r || (!involved && !this.visible(db, r, c))) throw notFound('Ride');
      return this.toRide(db, r, u.id);
    });
  }

  offerRide(input: RideInput): Promise<Ride> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const c = this.company(db, u);
      if (u.profile.commuteMode !== 'DRIVER' && u.profile.commuteMode !== 'BOTH') {
        throw err('NOT_A_DRIVER', "Choose 'Offer rides' or 'Both' in your profile before offering a ride.");
      }
      const fields: FieldError[] = [];
      const at = new Date(input.departureAt);
      const t = departureError(this.now(), at);
      if (t) fields.push({ field: 'departureAt', message: t });
      const v = db.vehicles.find((x) => x.id === input.vehicleId && x.ownerId === u.id);
      if (!v) fields.push({ field: 'vehicleId', message: 'Choose one of your vehicles.' });
      else if (!Number.isInteger(input.seats) || input.seats < 1 || input.seats > v.passengerCapacity) {
        fields.push({
          field: 'seats',
          message:
            v.passengerCapacity === 1
              ? 'A two-wheeler carries exactly one pillion rider.'
              : `Offer 1 to ${v.passengerCapacity} seats.`,
        });
      }
      if (!c.offices.some((o) => o.id === input.officeId))
        fields.push({ field: 'officeId', message: "Choose one of your company's offices." });
      const zones = [...new Set(input.zoneIds)];
      if (zones.length === 0) fields.push({ field: 'zoneIds', message: 'Choose at least one pickup area.' });
      else if (zones.length > MAX_PICKUP_AREAS)
        fields.push({ field: 'zoneIds', message: `Choose up to ${MAX_PICKUP_AREAS} areas.` });
      else if (zones.some((id) => !c.zones.some((z) => z.id === id)))
        fields.push({ field: 'zoneIds', message: "Choose areas from your company's list." });
      const notes = input.notes ? collapse(input.notes) : null;
      if (notes && notes.length > NOTES_MAX)
        fields.push({ field: 'notes', message: `Keep notes to ${NOTES_MAX} characters.` });
      if (fields.length || !v) throw invalid(fields);

      const reason = this.eligibility(v, c);
      if (reason) {
        throw err(
          'VEHICLE_NOT_ELIGIBLE',
          reason === 'REJECTED'
            ? 'Your company rejected this vehicle.'
            : 'This vehicle cannot be used to offer rides right now.',
        );
      }
      const day = istDate(at);
      if (
        db.rides.some(
          (r) =>
            r.driverId === u.id &&
            r.status === 'OPEN' &&
            r.direction === input.direction &&
            istDate(new Date(r.departureAt)) === day,
        )
      ) {
        throw err(
          'RIDE_EXISTS',
          `You already offer a ${label(input.direction)} ride that day. Cancel it first, or choose another day.`,
        );
      }
      const now = this.now();
      const row: RideRow = {
        id: uuid(),
        companyId: c.id,
        driverId: u.id,
        vehicleId: v.id,
        officeId: input.officeId,
        direction: input.direction,
        departureAt: at.toISOString(),
        seatsOffered: input.seats,
        zoneIds: zones,
        notes,
        status: 'OPEN',
        cancelReason: null,
        createdAt: now.toISOString(),
        demoRequestAt:
          u.coworkerKey === DEMO_REQUESTER ? null : new Date(now.getTime() + DEMO_REQUEST_MS).toISOString(),
      };
      db.rides.push(row);
      return this.toRide(db, row, u.id);
    });
  }

  private ownedOpenRide(db: Db, u: UserRow, id: string): RideRow {
    const r = db.rides.find((x) => x.id === id && x.driverId === u.id);
    if (!r) throw notFound('Ride');
    if (r.status === 'CANCELLED') throw err('INVALID_STATE', 'This ride is cancelled.');
    if (Date.parse(r.departureAt) <= this.now().getTime()) throw err('INVALID_STATE', 'This ride has already left.');
    return r;
  }

  updateRide(id: string, change: { seats?: number; notes?: string | null }): Promise<Ride> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const r = this.ownedOpenRide(db, u, id);
      if (change.seats !== undefined) {
        const v = db.vehicles.find((x) => x.id === r.vehicleId);
        const taken = r.seatsOffered - this.seatsLeft(db, r);
        if (!v) throw invalid([{ field: 'seats', message: 'The vehicle for this ride was removed.' }]);
        if (!Number.isInteger(change.seats) || change.seats < 1 || change.seats > v.passengerCapacity) {
          throw invalid([{ field: 'seats', message: `Offer 1 to ${v.passengerCapacity} seats.` }]);
        }
        if (change.seats < taken) {
          throw invalid([
            {
              field: 'seats',
              message: `${taken} ${taken === 1 ? 'seat is' : 'seats are'} already taken, so you cannot offer fewer.`,
            },
          ]);
        }
        r.seatsOffered = change.seats;
      }
      if (change.notes !== undefined) {
        const notes = change.notes ? collapse(change.notes) : null;
        if (notes && notes.length > NOTES_MAX)
          throw invalid([{ field: 'notes', message: `Keep notes to ${NOTES_MAX} characters.` }]);
        r.notes = notes;
      }
      return this.toRide(db, r, u.id);
    });
  }

  cancelRide(id: string, reason: string | null): Promise<Ride> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const r = this.ownedOpenRide(db, u, id);
      r.status = 'CANCELLED';
      r.cancelReason = reason ? collapse(reason).slice(0, NOTES_MAX) || null : null;
      r.demoRequestAt = null;
      for (const b of db.bookings.filter((x) => x.rideId === r.id && isActiveBooking(x))) b.status = 'CANCELLED';
      return this.toRide(db, r, u.id);
    });
  }

  // ----- Seats -----

  requestSeat(rideId: string, zoneId: string): Promise<Ride> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const c = this.company(db, u);
      if (!u.profile.completed) throw err('PROFILE_INCOMPLETE', 'Finish your profile before asking for a seat.');
      const r = db.rides.find((x) => x.id === rideId && x.companyId === c.id);
      if (!r || !this.visible(db, r, c)) throw notFound('Ride');
      if (r.driverId === u.id) throw err('CONFLICT', 'This is your own ride.');
      if (!r.zoneIds.includes(zoneId))
        throw invalid([{ field: 'zoneId', message: 'Choose one of the areas this ride stops in.' }]);
      if (db.bookings.some((b) => b.rideId === r.id && b.passengerId === u.id && isActiveBooking(b))) {
        throw err('CONFLICT', 'You have already asked for a seat on this ride.');
      }
      const day = istDate(new Date(r.departureAt));
      const clash = db.bookings.some((b) => {
        if (b.passengerId !== u.id || !isActiveBooking(b)) return false;
        const other = db.rides.find((x) => x.id === b.rideId);
        return !!other && other.direction === r.direction && istDate(new Date(other.departureAt)) === day;
      });
      if (clash) throw err('CONFLICT', `You already have a seat on another ${label(r.direction)} ride that day.`);
      if (this.seatsLeft(db, r) <= 0) throw err('NO_SEATS', 'This ride is full.');

      const driver = db.users.find((x) => x.id === r.driverId);
      const now = this.now();
      db.bookings.push({
        id: uuid(),
        rideId: r.id,
        passengerId: u.id,
        zoneId,
        status: 'REQUESTED',
        createdAt: now.toISOString(),
        autoConfirmAt: driver?.coworkerKey ? new Date(now.getTime() + AUTO_CONFIRM_MS).toISOString() : null,
      });
      return this.toRide(db, r, u.id);
    });
  }

  cancelBooking(bookingId: string): Promise<void> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const b = db.bookings.find((x) => x.id === bookingId && x.passengerId === u.id);
      if (!b) throw notFound('Request');
      const r = db.rides.find((x) => x.id === b.rideId);
      if (!isActiveBooking(b)) throw err('INVALID_STATE', 'This request is no longer active.');
      if (r && Date.parse(r.departureAt) <= this.now().getTime())
        throw err('INVALID_STATE', 'This ride has already left.');
      b.status = 'CANCELLED';
      b.autoConfirmAt = null;
    });
  }

  respondToRequest(bookingId: string, accept: boolean): Promise<Ride> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const b = db.bookings.find((x) => x.id === bookingId);
      const r = b ? db.rides.find((x) => x.id === b.rideId && x.driverId === u.id) : undefined;
      if (!b || !r) throw notFound('Request');
      this.ownedOpenRide(db, u, r.id);
      if (b.status !== 'REQUESTED') throw err('INVALID_STATE', 'This request has already been answered or withdrawn.');
      if (accept && this.seatsLeft(db, r) <= 0)
        throw err('NO_SEATS', 'Every seat on this ride is taken. Add a seat first, or decline.');
      b.status = accept ? 'CONFIRMED' : 'DECLINED';
      return this.toRide(db, r, u.id);
    });
  }

  myTrips(scope: 'upcoming' | 'past'): Promise<MyTrip[]> {
    return this.run((db) => {
      const u = this.activeMe(db);
      const now = this.now().getTime();
      const trips: MyTrip[] = [];
      for (const b of db.bookings.filter((x) => x.passengerId === u.id)) {
        const r = db.rides.find((x) => x.id === b.rideId);
        if (!r) continue;
        const upcoming = isActiveBooking(b) && r.status === 'OPEN' && Date.parse(r.departureAt) > now;
        if ((scope === 'upcoming') !== upcoming) continue;
        trips.push({ booking: this.toBooking(db, b), ride: this.toRide(db, r, u.id) });
      }
      return trips.sort(
        (a, b) => (scope === 'upcoming' ? 1 : -1) * a.ride.departureAt.localeCompare(b.ride.departureAt),
      );
    });
  }

  // ----- Features that need the server -----
  // The in-browser demo covers accounts, vehicles, commute and rides. The features below exist only on the server; the
  // demo answers with empty lists, or says plainly that the feature needs the server.

  private needsServer(): never {
    throw err('NOT_AVAILABLE', 'This feature needs the CommuteX server; it is not part of the in-browser demo.');
  }

  keepAccount(): Promise<User> {
    return Promise.reject(err('NOT_AVAILABLE', 'This feature needs the CommuteX server.'));
  }
  async recommendedRides(): Promise<Ride[]> {
    return [];
  }
  async schedules(): Promise<Schedule[]> {
    return [];
  }
  async createSchedule(_input: ScheduleInput): Promise<Schedule> {
    void _input;
    return this.needsServer();
  }
  async setScheduleActive(): Promise<Schedule> {
    return this.needsServer();
  }
  async skipScheduleDay(): Promise<Schedule> {
    return this.needsServer();
  }
  async deleteSchedule(): Promise<void> {
    return this.needsServer();
  }
  async inbox(): Promise<Inbox> {
    return { unread: 0, items: [] };
  }
  async markRead(_ids?: string[]): Promise<void> {
    void _ids;
  }
  async blocks(): Promise<BlockedPerson[]> {
    return [];
  }
  async block(): Promise<void> {
    return this.needsServer();
  }
  async unblock(): Promise<void> {
    return this.needsServer();
  }
  async report(): Promise<void> {
    return this.needsServer();
  }
  async myReports(): Promise<MyReport[]> {
    return [];
  }
  async rate(): Promise<void> {
    return this.needsServer();
  }
  async shareLocation(): Promise<void> {
    return this.needsServer();
  }
  async stopSharing(): Promise<void> {}
  async rideLocations(): Promise<SharedLocation[]> {
    return [];
  }
}
