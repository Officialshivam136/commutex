import type { CommuteXApi, DemoControls } from './api';
import {
  ApiError,
  type BlockedPerson,
  type Inbox,
  type MyReport,
  type ReportCategory,
  type Schedule,
  type ScheduleInput,
  type SharedLocation,
  type Company,
  type CommuteInput,
  type CommutePreference,
  type Direction,
  type MyTrip,
  type ProfileUpdate,
  type Ride,
  type RideInput,
  type RideSearch,
  type User,
  type Vehicle,
  type VehicleInput,
} from './types';

interface ErrorBody {
  error?: { code?: string; message?: string; fields?: { field: string; message: string }[] };
}

/**
 * The website talking to the CommuteX server (server/). The session lives in an httpOnly cookie the browser sends by
 * itself, so no token is ever handled by page scripts. Every changing request carries the X-Requested-With header the
 * server requires (its guard against cross-site request forgery).
 */
export class HttpApi implements CommuteXApi {
  private readonly base: string;

  constructor(base = '/api') {
    this.base = base;
  }

  /** Raw request, for the admin client. */
  request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return this.call<T>(method, path, body);
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, {
        method,
        credentials: 'same-origin',
        headers: {
          'X-Requested-With': 'commutex',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError('NETWORK_ERROR', "Can't reach CommuteX. Check your connection and try again.");
    }
    if (res.status === 204) return undefined as T;
    const data = (await res.json().catch(() => null)) as (T & ErrorBody) | null;
    if (!res.ok) {
      const e = data?.error;
      throw new ApiError(
        e?.code ?? 'UNKNOWN',
        e?.message ?? 'Something went wrong. Please try again.',
        e?.fields ?? [],
      );
    }
    return data as T;
  }

  private get = <T>(path: string) => this.call<T>('GET', path);
  private send = <T>(method: string, path: string, body: unknown = {}) => this.call<T>(method, path, body);
  private qs = (q: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1]));
    const s = p.toString();
    return s ? `?${s}` : '';
  };
  private dir = (d: Direction) => d.toLowerCase();

  // Session
  async currentUser() {
    return (await this.get<{ user: User | null }>('/auth/me')).user;
  }
  async register(email: string, password: string) {
    await this.send('POST', '/auth/register', { email, password });
  }
  async verifyEmail(email: string, code: string) {
    return (await this.send<{ user: User }>('POST', '/auth/verify-email', { email, code })).user;
  }
  async resendCode(email: string) {
    await this.send('POST', '/auth/resend-code', { email });
  }
  async login(email: string, password: string) {
    return (await this.send<{ user: User }>('POST', '/auth/login', { email, password })).user;
  }
  async logout() {
    await this.send('POST', '/auth/logout');
  }
  async forgotPassword(email: string) {
    await this.send('POST', '/auth/forgot-password', { email });
  }
  async resetPassword(email: string, code: string, newPassword: string) {
    await this.send('POST', '/auth/reset-password', { email, code, newPassword });
  }

  // Profile
  async updateProfile(update: ProfileUpdate) {
    return (await this.send<{ user: User }>('PATCH', '/me', update)).user;
  }
  async setPhoto(dataUrl: string | null) {
    return dataUrl
      ? (await this.send<{ user: User }>('PUT', '/me/photo', { dataUrl })).user
      : (await this.call<{ user: User }>('DELETE', '/me/photo')).user;
  }
  async deleteAccount(password: string) {
    return (await this.send<{ deletionScheduledFor: string }>('POST', '/me/delete', { password })).deletionScheduledFor;
  }
  async keepAccount() {
    return (await this.send<{ user: User }>('POST', '/me/keep')).user;
  }

  // Company
  myCompany = () => this.get<Company>('/company');

  // Vehicles
  listVehicles = () => this.get<Vehicle[]>('/vehicles');
  createVehicle = (input: VehicleInput) => this.send<Vehicle>('POST', '/vehicles', input);
  updateVehicle = (id: string, input: Partial<Omit<VehicleInput, 'category' | 'acceptSafetyRules'>>) =>
    this.send<Vehicle>('PATCH', `/vehicles/${encodeURIComponent(id)}`, input);
  async deleteVehicle(id: string) {
    await this.call('DELETE', `/vehicles/${encodeURIComponent(id)}`);
  }

  // Commute
  listCommute = () => this.get<CommutePreference[]>('/commute');
  saveCommute = (direction: Direction, input: CommuteInput) =>
    this.send<CommutePreference>('PUT', `/commute/${this.dir(direction)}`, input);
  setCommutePaused = (direction: Direction, paused: boolean) =>
    this.send<CommutePreference>('PATCH', `/commute/${this.dir(direction)}`, { paused });
  async deleteCommute(direction: Direction) {
    await this.call('DELETE', `/commute/${this.dir(direction)}`);
  }

  // Rides
  searchRides = (q: RideSearch) =>
    this.get<Ride[]>(`/rides${this.qs({ direction: q.direction, date: q.date, zoneId: q.zoneId })}`);
  myRides = (scope: 'upcoming' | 'past') => this.get<Ride[]>(`/rides/mine?scope=${scope}`);
  getRide = (id: string) => this.get<Ride>(`/rides/${encodeURIComponent(id)}`);
  offerRide = (input: RideInput) => this.send<Ride>('POST', '/rides', input);
  updateRide = (id: string, change: { seats?: number; notes?: string | null }) =>
    this.send<Ride>('PATCH', `/rides/${encodeURIComponent(id)}`, change);
  cancelRide = (id: string, reason: string | null) =>
    this.send<Ride>('POST', `/rides/${encodeURIComponent(id)}/cancel`, { reason });

  // Seats
  requestSeat = (rideId: string, zoneId: string) =>
    this.send<Ride>('POST', `/rides/${encodeURIComponent(rideId)}/requests`, { zoneId });
  async cancelBooking(bookingId: string) {
    await this.send('POST', `/bookings/${encodeURIComponent(bookingId)}/cancel`);
  }
  respondToRequest = (bookingId: string, accept: boolean) =>
    this.send<Ride>('POST', `/bookings/${encodeURIComponent(bookingId)}/respond`, { accept });
  myTrips = (scope: 'upcoming' | 'past') => this.get<MyTrip[]>(`/trips?scope=${scope}`);

  // Matching and weekly rides
  recommendedRides = () => this.get<Ride[]>('/rides/recommended');
  schedules = () => this.get<Schedule[]>('/schedules');
  createSchedule = (input: ScheduleInput) => this.send<Schedule>('POST', '/schedules', input);
  setScheduleActive = (id: string, active: boolean) =>
    this.send<Schedule>('PATCH', `/schedules/${encodeURIComponent(id)}`, { active });
  skipScheduleDay = (id: string, date: string) =>
    this.send<Schedule>('POST', `/schedules/${encodeURIComponent(id)}/skip`, { date });
  async deleteSchedule(id: string) {
    await this.call('DELETE', `/schedules/${encodeURIComponent(id)}`);
  }

  // Notifications
  inbox = () => this.get<Inbox>('/notifications');
  async markRead(ids?: string[]) {
    await this.send('POST', '/notifications/read', ids ? { ids } : {});
  }

  // Safety
  blocks = () => this.get<BlockedPerson[]>('/blocks');
  async block(userId: string) {
    await this.send('POST', '/blocks', { userId });
  }
  async unblock(userId: string) {
    await this.call('DELETE', `/blocks/${encodeURIComponent(userId)}`);
  }
  async report(input: {
    category: ReportCategory;
    details: string;
    subjectUserId?: string | null;
    rideId?: string | null;
  }) {
    await this.send('POST', '/reports', input);
  }
  myReports = () => this.get<MyReport[]>('/reports/mine');
  async rate(rideId: string, rateeId: string, score: number, comment?: string | null) {
    await this.send('POST', `/rides/${encodeURIComponent(rideId)}/ratings`, {
      rateeId,
      score,
      comment: comment ?? null,
    });
  }
  async shareLocation(rideId: string, at: { lat: number; lng: number; accuracyM: number | null }) {
    await this.send('PUT', `/rides/${encodeURIComponent(rideId)}/location`, at);
  }
  async stopSharing(rideId: string) {
    await this.call('DELETE', `/rides/${encodeURIComponent(rideId)}/location`);
  }
  rideLocations = (rideId: string) => this.get<SharedLocation[]>(`/rides/${encodeURIComponent(rideId)}/locations`);
}

/** In development the server keeps the codes it would have emailed; this reads the latest one for the sign-up screens. */
export function devServerControls(base = '/api'): DemoControls {
  return {
    kind: 'devServer',
    async lastCode(email: string) {
      try {
        const res = await fetch(`${base}/dev/outbox?email=${encodeURIComponent(email)}`, {
          credentials: 'same-origin',
        });
        if (!res.ok) return null;
        return ((await res.json()) as { code: string | null }).code;
      } catch {
        return null;
      }
    },
  };
}
