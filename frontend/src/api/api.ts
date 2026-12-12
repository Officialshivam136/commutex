import type {
  BlockedPerson,
  Inbox,
  MyReport,
  ReportCategory,
  Schedule,
  ScheduleInput,
  SharedLocation,
  Company,
  CommuteInput,
  CommutePreference,
  Direction,
  MyTrip,
  ProfileUpdate,
  Ride,
  RideInput,
  RideSearch,
  User,
  Vehicle,
  VehicleInput,
} from './types';

/**
 * Everything the website asks of a backend. Screens depend only on this interface, so the in-browser demo
 * implementation can be replaced by an HTTP client for the real server without touching any screen.
 * Every method rejects with ApiError on failure.
 */
export interface CommuteXApi {
  // Session
  currentUser(): Promise<User | null>;
  register(email: string, password: string): Promise<void>;
  verifyEmail(email: string, code: string): Promise<User>;
  resendCode(email: string): Promise<void>;
  login(email: string, password: string): Promise<User>;
  logout(): Promise<void>;
  forgotPassword(email: string): Promise<void>;
  resetPassword(email: string, code: string, newPassword: string): Promise<void>;

  // Profile
  updateProfile(update: ProfileUpdate): Promise<User>;
  setPhoto(dataUrl: string | null): Promise<User>;
  /** Schedules deletion; returns when it will happen (null if immediate). Signs this browser out. */
  deleteAccount(password: string): Promise<string | null>;
  /** Cancels a scheduled deletion ("Keep my account"). */
  keepAccount(): Promise<User>;

  // Company
  myCompany(): Promise<Company>;

  // Vehicles
  listVehicles(): Promise<Vehicle[]>;
  createVehicle(input: VehicleInput): Promise<Vehicle>;
  updateVehicle(id: string, input: Partial<Omit<VehicleInput, 'category' | 'acceptSafetyRules'>>): Promise<Vehicle>;
  deleteVehicle(id: string): Promise<void>;

  // Commute preferences
  listCommute(): Promise<CommutePreference[]>;
  saveCommute(direction: Direction, input: CommuteInput): Promise<CommutePreference>;
  setCommutePaused(direction: Direction, paused: boolean): Promise<CommutePreference>;
  deleteCommute(direction: Direction): Promise<void>;

  // Rides
  searchRides(query: RideSearch): Promise<Ride[]>;
  myRides(scope: 'upcoming' | 'past'): Promise<Ride[]>;
  getRide(id: string): Promise<Ride>;
  offerRide(input: RideInput): Promise<Ride>;
  updateRide(id: string, change: { seats?: number; notes?: string | null }): Promise<Ride>;
  cancelRide(id: string, reason: string | null): Promise<Ride>;

  // Seats
  requestSeat(rideId: string, zoneId: string): Promise<Ride>;
  cancelBooking(bookingId: string): Promise<void>;
  respondToRequest(bookingId: string, accept: boolean): Promise<Ride>;
  myTrips(scope: 'upcoming' | 'past'): Promise<MyTrip[]>;

  // Matching and weekly rides
  recommendedRides(): Promise<Ride[]>;
  schedules(): Promise<Schedule[]>;
  createSchedule(input: ScheduleInput): Promise<Schedule>;
  setScheduleActive(id: string, active: boolean): Promise<Schedule>;
  skipScheduleDay(id: string, date: string): Promise<Schedule>;
  deleteSchedule(id: string): Promise<void>;

  // Notifications
  inbox(): Promise<Inbox>;
  markRead(ids?: string[]): Promise<void>;

  // Safety
  blocks(): Promise<BlockedPerson[]>;
  block(userId: string): Promise<void>;
  unblock(userId: string): Promise<void>;
  report(input: {
    category: ReportCategory;
    details: string;
    subjectUserId?: string | null;
    rideId?: string | null;
  }): Promise<void>;
  myReports(): Promise<MyReport[]>;
  rate(rideId: string, rateeId: string, score: number, comment?: string | null): Promise<void>;
  shareLocation(rideId: string, at: { lat: number; lng: number; accuracyM: number | null }): Promise<void>;
  stopSharing(rideId: string): Promise<void>;
  rideLocations(rideId: string): Promise<SharedLocation[]>;
}

/**
 * Extra controls for trying the site without real email: the in-browser demo ('browser'), or a development server that
 * keeps the codes it would have sent ('devServer'). Absent in production.
 */
export interface DemoControls {
  /** 'sharedDemo' is the public showcase: a real server on sample data that every visitor shares. */
  kind: 'browser' | 'devServer' | 'sharedDemo';
  /** The latest code "emailed" to this address, as the demo inbox shows it. */
  lastCode(email: string): Promise<string | null>;
  /** Forget everything stored in this browser and start again from the sample data (in-browser demo only). */
  reset?(): void;
}
