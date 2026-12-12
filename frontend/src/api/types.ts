/** Shapes the website works with. The demo data layer produces them today; a real backend will return the same. */

export type CommuteMode = 'DRIVER' | 'PASSENGER' | 'BOTH';
export type UserStatus = 'PENDING_EMAIL' | 'PENDING_APPROVAL' | 'ACTIVE' | 'SUSPENDED' | 'DELETION_PENDING';
export type Role = 'EMPLOYEE' | 'COMPANY_ADMIN' | 'PLATFORM_ADMIN';
export type Direction = 'MORNING' | 'EVENING';
export type VehicleCategory = 'CAR' | 'TWO_WHEELER';
export type VerificationStatus = 'SELF_DECLARED' | 'VERIFIED' | 'REJECTED';
export type VehiclePreference = 'ANY' | 'CAR' | 'TWO_WHEELER';
export type IneligibleReason = 'REJECTED' | 'TWO_WHEELERS_DISABLED' | 'VERIFICATION_REQUIRED' | 'INSURANCE_EXPIRED';
export type RideState = 'OPEN' | 'DEPARTED' | 'CANCELLED';
export type BookingStatus = 'REQUESTED' | 'CONFIRMED' | 'DECLINED' | 'CANCELLED';

export interface NamedRef {
  id: string;
  name: string;
}

export interface EmergencyContact {
  name: string;
  phone: string;
}

export interface Profile {
  fullName: string | null;
  designation: string | null;
  commuteMode: CommuteMode | null;
  phone: string | null;
  emergencyContact: EmergencyContact | null;
  /** Data URL of the cropped photo, or null. */
  photoUrl: string | null;
  showPhoto: boolean;
  completed: boolean;
}

export interface User {
  id: string;
  email: string;
  status: UserStatus;
  role?: Role;
  /** Set while an account deletion waits out its grace period. */
  deletionScheduledFor?: string | null;
  emailVerified: boolean;
  companyApproved: boolean;
  company: NamedRef;
  profile: Profile;
  createdAt: string;
}

export interface ProfileUpdate {
  fullName?: string;
  designation?: string | null;
  commuteMode?: CommuteMode;
  phone?: string | null;
  emergencyContact?: EmergencyContact | null;
  showPhoto?: boolean;
}

export interface Office {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
}

/** A neighbourhood people start from. Never an address. */
export interface PickupZone {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface Company {
  id: string;
  name: string;
  policy: { allowTwoWheelers: boolean; requireVehicleVerification: boolean };
  offices: Office[];
  pickupZones: PickupZone[];
}

export interface Vehicle {
  id: string;
  category: VehicleCategory;
  make: string;
  model: string;
  color: string | null;
  registrationNumber: string;
  /** Passengers besides the driver. */
  passengerCapacity: number;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  eligibleForRides: boolean;
  ineligibleReason: IneligibleReason | null;
  /** Last valid day of the insurance the company recorded (YYYY-MM-DD). */
  insuranceValidUntil?: string | null;
  rulesAcceptedAt: string;
}

export interface VehicleInput {
  category: VehicleCategory;
  make: string;
  model: string;
  color: string | null;
  registrationNumber: string;
  passengerCapacity: number;
  acceptSafetyRules: boolean;
}

export interface CommutePreference {
  direction: Direction;
  office: NamedRef;
  zone: NamedRef;
  /** Minutes after midnight, India time. */
  startMin: number;
  endMin: number;
  weekdays: number[];
  vehiclePreference: VehiclePreference;
  maxDetourMin: number;
  paused: boolean;
  approxDistanceKm: number;
}

export interface CommuteInput {
  officeId: string;
  zoneId: string;
  startMin: number;
  endMin: number;
  weekdays: number[];
  vehiclePreference: VehiclePreference;
  maxDetourMin: number;
}

export interface RatingSummary {
  average: number;
  count: number;
}

export interface RideDriver {
  /** Shown only once there are at least 3 ratings. */
  rating?: RatingSummary | null;
  id: string;
  name: string;
  designation: string | null;
  photoUrl: string | null;
}

export interface RideVehicle {
  category: VehicleCategory;
  make: string;
  model: string;
  color: string | null;
  /** Only the last four characters are visible. */
  registrationMasked: string;
  verification: VerificationStatus;
}

export interface Booking {
  id: string;
  rideId: string;
  passenger: { id: string; name: string; designation: string | null; photoUrl: string | null };
  zone: NamedRef;
  status: BookingStatus;
  createdAt: string;
}

export interface Ride {
  id: string;
  direction: Direction;
  state: RideState;
  departureAt: string;
  seatsOffered: number;
  seatsAvailable: number;
  notes: string | null;
  office: NamedRef;
  /** Pickup areas in route order (drop-off areas for an evening ride). */
  areas: NamedRef[];
  driver: RideDriver;
  vehicle: RideVehicle | null;
  isMine: boolean;
  approxDistanceKm: number;
  /** Suggested share of running costs per passenger, in rupees. An estimate; no money passes through CommuteX. */
  suggestedContribution: number;
  /** The caller's own request on this ride, if any (latest). */
  myBooking: Booking | null;
  /** Only for the driver: everyone who asked for a seat. */
  requests: Booking[];
  cancelReason: string | null;
  /** People the viewer has already rated for this ride. */
  ratedIds?: string[];
  /** Present on recommended rides: how well it suits your usual commute. */
  match?: { score: number; reasons: string[] };
}

export interface RideInput {
  direction: Direction;
  officeId: string;
  vehicleId: string;
  /** ISO instant. */
  departureAt: string;
  seats: number;
  zoneIds: string[];
  notes: string | null;
}

export interface RideSearch {
  direction?: Direction;
  /** YYYY-MM-DD, India calendar day. */
  date?: string;
  zoneId?: string;
}

export interface MyTrip {
  booking: Booking;
  ride: Ride;
}

export interface FieldError {
  field: string;
  message: string;
}

/** Every failure the screens handle. Screens branch on `code`, never on the message. */
export class ApiError extends Error {
  readonly code: string;
  readonly fieldErrors: FieldError[];

  constructor(code: string, message: string, fieldErrors: FieldError[] = []) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.fieldErrors = fieldErrors;
  }

  messageFor(field: string): string | undefined {
    return this.fieldErrors.find((f) => f.field === field)?.message;
  }
}

// ---------- Notifications, safety, schedules ----------

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

export interface Inbox {
  unread: number;
  items: AppNotification[];
}

export interface BlockedPerson {
  userId: string;
  name: string;
  since: string;
}

export type ReportCategory = 'SAFETY' | 'HARASSMENT' | 'UNSAFE_DRIVING' | 'NO_SHOW' | 'OTHER';

export interface MyReport {
  id: string;
  category: ReportCategory;
  details: string;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
  resolutionNote: string | null;
  createdAt: string;
}

export interface SharedLocation {
  userId: string;
  name: string;
  lat: number;
  lng: number;
  accuracyM: number | null;
  updatedAt: string;
}

export interface Schedule {
  id: string;
  direction: Direction;
  /** "HH:mm" India time. */
  time: string;
  weekdays: number[];
  seats: number;
  vehicleId: string;
  office: NamedRef;
  areas: NamedRef[];
  notes: string | null;
  active: boolean;
  skipDates: string[];
  ridesCreated?: number;
}

export interface ScheduleInput {
  direction: Direction;
  officeId: string;
  vehicleId: string;
  time: string;
  weekdays: number[];
  seats: number;
  zoneIds: string[];
  notes: string | null;
}

// ---------- Admin ----------

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface AdminPerson {
  id: string;
  name: string | null;
  email: string;
  designation: string | null;
  role: Role;
  status: UserStatus;
  emailVerified: boolean;
  suspensionReason: string | null;
  joinedAt: string;
}

export interface AdminVehicle {
  id: string;
  category: VehicleCategory;
  make: string;
  model: string;
  color: string | null;
  registrationMasked: string;
  passengerCapacity: number;
  status: VerificationStatus;
  note: string | null;
  documentsCheckedAt?: string | null;
  insuranceValidUntil?: string | null;
  owner: { id: string; name: string | null; email: string };
}

export interface AdminPlace {
  id: string;
  name: string;
  lat: number;
  lng: number;
  isActive: boolean;
  address?: string | null;
}

export interface AdminCompany {
  id: string;
  name: string;
  status: 'ACTIVE' | 'SUSPENDED';
  domains: string[];
  verificationPolicy: 'DOMAIN_EMAIL' | 'ADMIN_APPROVAL';
  policy: { allowTwoWheelers: boolean; requireVehicleVerification: boolean };
  offices: AdminPlace[];
  zones: AdminPlace[];
}

export interface AdminOverview {
  company: NamedRef;
  people: { active: number; waitingForApproval: number; suspended: number };
  vehiclesToReview: number;
  openReports: number;
  last30Days: { ridesOffered: number; seatsShared: number; carKmAvoided: number; co2KgAvoided: number };
  areas: { area: string; riders: number }[];
  areasNote: string;
}

export interface AdminReport {
  id: string;
  category: ReportCategory;
  details: string;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
  resolutionNote: string | null;
  reporter: { id: string; name: string | null; email: string | null } | null;
  subject: { id: string; name: string | null; email: string | null } | null;
  rideId: string | null;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  actor: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  createdAt: string;
}

export interface PlatformCompany {
  id: string;
  name: string;
  status: 'ACTIVE' | 'SUSPENDED';
  domains: string[];
  verificationPolicy: 'DOMAIN_EMAIL' | 'ADMIN_APPROVAL';
  activeMembers: number;
}
