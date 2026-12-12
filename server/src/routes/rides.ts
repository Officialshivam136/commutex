import { Router } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { confirmBooking, endAllOnRide, endBooking } from '../bookings.js';
import {
  Block,
  Booking,
  Commute,
  Ride,
  User,
  Vehicle,
  isDuplicate,
  type CommuteDoc,
  type BookingDoc,
  type CompanyDoc,
  type RideDoc,
  type VehicleDoc,
} from '../db/models.js';
import { companyOf, objectId, parse, requireActive } from '../http.js';
import { AppError, conflict, fieldError, invalid, notFound, type FieldError } from '../lib/errors.js';
import { collapse, departureError, MAX_PICKUP_AREAS, NOTES_MAX } from '../lib/rules.js';
import { matchRide, MIN_SCORE } from '../lib/matching.js';
import { formatDay, formatTime, fromHHMM, istClock, istDate, isoWeekday } from '../lib/time.js';
import type { Mailer } from '../mail.js';
import { blockedBetween, blockedPeople, notify } from '../services.js';
import { eligibility, findActiveOffice, findActiveZone, findZone, rideView, rideViews } from '../views.js';

const label = (d: string) => (d === 'MORNING' ? 'morning' : 'evening');
const invalidState = (message: string) => new AppError(409, 'INVALID_STATE', message);
const SEARCH_LIMIT = 100;

const notes = z
  .string()
  .max(NOTES_MAX * 2)
  .nullable()
  .optional()
  .transform((s) => (s == null ? s : collapse(s) || null))
  .refine((s) => !s || s.length <= NOTES_MAX, { message: `Keep notes to ${NOTES_MAX} characters.` });

/** Rides a coworker may see and join right now: open, ahead, a driver in good standing, a vehicle the company allows. */
async function filterVisible(rides: RideDoc[], company: CompanyDoc, viewerId?: Types.ObjectId): Promise<RideDoc[]> {
  if (!rides.length) return [];
  // People who blocked each other never see each other's rides.
  const blocked = viewerId ? await blockedPeople(viewerId) : new Set<string>();
  const [drivers, vehicles] = await Promise.all([
    User.find({ _id: { $in: rides.map((r) => r.driverId) }, status: 'ACTIVE' }, { _id: 1 }).lean(),
    Vehicle.find({ _id: { $in: rides.map((r) => r.vehicleId).filter(Boolean) } }).lean<VehicleDoc[]>(),
  ]);
  const activeDrivers = new Set(drivers.map((d) => String(d._id)));
  const okVehicles = new Set(vehicles.filter((v) => eligibility(v, company) === null).map((v) => String(v._id)));
  const now = Date.now();
  return rides.filter(
    (r) =>
      r.status === 'OPEN' &&
      r.departureAt.getTime() > now &&
      activeDrivers.has(String(r.driverId)) &&
      !!r.vehicleId &&
      okVehicles.has(String(r.vehicleId)) &&
      !blocked.has(String(r.driverId)),
  );
}

const when = (r: RideDoc) => `${formatDay(r.departureAt).toLowerCase()} at ${formatTime(r.departureAt)}`;

export function rideRoutes(mailer?: Mailer): Router {
  const router = Router();

  /** A ride of the caller's company, or 404. */
  async function rideInCompany(rawId: unknown, companyId: Types.ObjectId): Promise<RideDoc> {
    const r = await Ride.findOne({ _id: objectId(rawId), companyId }).lean<RideDoc>();
    if (!r) throw notFound('Ride not found.');
    return r;
  }

  /** The caller's own ride that is still open and ahead. */
  async function ownOpenRide(rawId: unknown, driverId: Types.ObjectId): Promise<RideDoc> {
    const r = await Ride.findOne({ _id: objectId(rawId), driverId }).lean<RideDoc>();
    if (!r) throw notFound('Ride not found.');
    if (r.status === 'CANCELLED') throw invalidState('This ride is cancelled.');
    if (r.departureAt.getTime() <= Date.now()) throw invalidState('This ride has already left.');
    return r;
  }

  router.get('/rides', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const q = parse(
      z.object({
        direction: z.enum(['MORNING', 'EVENING']).optional(),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-11-24.')
          .optional(),
        zoneId: z.string().optional(),
      }),
      req.query,
    );
    const filter: Record<string, unknown> = {
      companyId: user.companyId,
      status: 'OPEN',
      departureAt: { $gt: new Date() },
      seatsAvailable: { $gt: 0 },
      driverId: { $ne: user._id },
    };
    if (q.direction) filter.direction = q.direction;
    if (q.date) filter.departureDate = q.date;
    if (q.zoneId) {
      const zone = findZone(company, q.zoneId);
      if (!zone) return res.json([]);
      filter.zoneIds = zone._id;
    }
    const rides = await Ride.find(filter).sort({ departureAt: 1, _id: 1 }).limit(SEARCH_LIMIT).lean<RideDoc[]>();
    res.json(await rideViews(await filterVisible(rides, company, user._id), company, String(user._id)));
  });

  router.get('/rides/mine', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const { scope } = parse(z.object({ scope: z.enum(['upcoming', 'past']).default('upcoming') }), req.query);
    const now = new Date();
    const upcoming = { status: 'OPEN' as const, departureAt: { $gt: now } };
    const rides = await Ride.find(
      scope === 'upcoming' ? { driverId: user._id, ...upcoming } : { driverId: user._id, $nor: [upcoming] },
    )
      .sort({ departureAt: scope === 'upcoming' ? 1 : -1 })
      .limit(SEARCH_LIMIT)
      .lean<RideDoc[]>();
    res.json(await rideViews(rides, company, String(user._id), now));
  });

  /** Rides in the coming week that suit the person's usual commute, best first, with the reasons. */
  router.get('/rides/recommended', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const prefs = await Commute.find({ userId: user._id, paused: false }).lean<CommuteDoc[]>();
    if (!prefs.length) return res.json([]);
    const now = new Date();
    const candidates = await Ride.find({
      companyId: user.companyId,
      status: 'OPEN',
      departureAt: { $gt: now, $lt: new Date(now.getTime() + 7 * 86_400_000) },
      seatsAvailable: { $gt: 0 },
      driverId: { $ne: user._id },
      direction: { $in: prefs.map((p) => p.direction) },
    })
      .sort({ departureAt: 1 })
      .limit(300)
      .lean<RideDoc[]>();
    const visible = await filterVisible(candidates, company, user._id);
    const mine = new Set(
      (await Booking.find({ passengerId: user._id, active: true }, { rideId: 1 }).lean()).map((b) => String(b.rideId)),
    );
    const vehicles = new Map(
      (await Vehicle.find({ _id: { $in: visible.map((r) => r.vehicleId) } }, { category: 1 }).lean()).map((v) => [
        String(v._id),
        v.category,
      ]),
    );
    const place = (p: { _id: unknown; lat: number; lng: number }) => ({ id: String(p._id), lat: p.lat, lng: p.lng });
    const scored: { ride: RideDoc; score: number; reasons: string[] }[] = [];
    for (const r of visible) {
      if (mine.has(String(r._id))) continue;
      const pref = prefs.find((p) => p.direction === r.direction);
      const office = company.offices.find((o) => String(o._id) === String(r.officeId));
      const prefZone = company.zones.find((z) => String(z._id) === String(pref?.zoneId));
      const prefOffice = company.offices.find((o) => String(o._id) === String(pref?.officeId));
      if (!pref || !office || !prefZone || !prefOffice) continue;
      const m = matchRide(
        {
          direction: pref.direction,
          zone: place(prefZone),
          office: place(prefOffice),
          startMin: pref.startMin,
          endMin: pref.endMin,
          weekdays: pref.weekdays,
          vehiclePreference: pref.vehiclePreference,
          paused: pref.paused,
        },
        {
          direction: r.direction,
          departureMin: fromHHMM(istClock(r.departureAt)),
          weekday: isoWeekday(r.departureDate),
          zones: r.zoneIds
            .map((z) => company.zones.find((x) => String(x._id) === String(z)))
            .filter((z): z is NonNullable<typeof z> => !!z)
            .map(place),
          office: place(office),
          vehicleCategory: (vehicles.get(String(r.vehicleId)) ?? 'CAR') as 'CAR' | 'TWO_WHEELER',
        },
      );
      if (m && m.score >= MIN_SCORE) scored.push({ ride: r, score: m.score, reasons: m.reasons });
    }
    scored.sort((a, b) => b.score - a.score || a.ride.departureAt.getTime() - b.ride.departureAt.getTime());
    const top = scored.slice(0, 20);
    const views = await rideViews(
      top.map((t) => t.ride),
      company,
      String(user._id),
      now,
    );
    res.json(views.map((v, i) => ({ ...v, match: { score: top[i].score, reasons: top[i].reasons } })));
  });

  router.get('/rides/:id', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const ride = await rideInCompany(req.params.id, user.companyId);
    // A driver who blocked this person wins over any earlier request: they can no longer open the ride by its address.
    // (Someone who did the blocking keeps their own ride history.)
    if (await Block.exists({ blockerId: ride.driverId, blockedId: user._id })) throw notFound('Ride not found.');
    const involved =
      String(ride.driverId) === String(user._id) || (await Booking.exists({ rideId: ride._id, passengerId: user._id }));
    // A ride you are not part of and cannot join looks exactly like one that does not exist.
    if (!involved && !(await filterVisible([ride], company, user._id)).length) throw notFound('Ride not found.');
    res.json(await rideView(ride, company, String(user._id)));
  });

  router.post('/rides', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const mode = user.profile?.commuteMode;
    if (mode !== 'DRIVER' && mode !== 'BOTH') {
      throw new AppError(403, 'NOT_A_DRIVER', "Choose 'Offer rides' or 'Both' in your profile before offering a ride.");
    }
    const body = parse(
      z
        .object({
          direction: z.enum(['MORNING', 'EVENING']),
          officeId: z.string(),
          vehicleId: z.string(),
          departureAt: z.iso.datetime({ offset: true, message: 'Choose a valid date and time.' }),
          seats: z.number().int(),
          zoneIds: z.array(z.string()).max(10),
          notes,
        })
        .strict(),
      req.body,
    );
    const fields: FieldError[] = [];
    const at = new Date(body.departureAt);
    const t = departureError(new Date(), at);
    if (t) fields.push({ field: 'departureAt', message: t });
    const vehicle = /^[a-f\d]{24}$/i.test(body.vehicleId)
      ? await Vehicle.findOne({ _id: body.vehicleId, ownerId: user._id }).lean<VehicleDoc>()
      : null;
    if (!vehicle) fields.push({ field: 'vehicleId', message: 'Choose one of your vehicles.' });
    else if (body.seats < 1 || body.seats > vehicle.passengerCapacity) {
      fields.push({
        field: 'seats',
        message:
          vehicle.passengerCapacity === 1
            ? 'A two-wheeler carries exactly one pillion rider.'
            : `Offer 1 to ${vehicle.passengerCapacity} seats.`,
      });
    }
    const office = findActiveOffice(company, body.officeId);
    if (!office) fields.push({ field: 'officeId', message: "Choose one of your company's offices." });
    const zoneIds = [...new Set(body.zoneIds)];
    const zones = zoneIds.map((id) => findActiveZone(company, id));
    if (!zoneIds.length) fields.push({ field: 'zoneIds', message: 'Choose at least one pickup area.' });
    else if (zoneIds.length > MAX_PICKUP_AREAS)
      fields.push({ field: 'zoneIds', message: `Choose up to ${MAX_PICKUP_AREAS} areas.` });
    else if (zones.some((z) => !z))
      fields.push({ field: 'zoneIds', message: "Choose areas from your company's list." });
    if (fields.length || !vehicle) throw invalid(fields);

    const reason = eligibility(vehicle, company);
    if (reason) {
      throw conflict(
        'VEHICLE_NOT_ELIGIBLE',
        reason === 'REJECTED'
          ? 'Your company rejected this vehicle.'
          : 'This vehicle cannot be used to offer rides right now.',
      );
    }
    try {
      const ride = await Ride.create({
        companyId: user.companyId,
        driverId: user._id,
        vehicleId: vehicle._id,
        officeId: office!._id,
        direction: body.direction,
        departureAt: at,
        departureDate: istDate(at),
        seatsOffered: body.seats,
        seatsAvailable: body.seats,
        zoneIds: zones.map((z) => z!._id),
        notes: body.notes ?? null,
      });
      res.status(201).json(await rideView(ride.toObject() as RideDoc, company, String(user._id)));
    } catch (e) {
      if (isDuplicate(e))
        throw conflict(
          'RIDE_EXISTS',
          `You already offer a ${label(body.direction)} ride that day. Cancel it first, or choose another day.`,
        );
      throw e;
    }
  });

  router.patch('/rides/:id', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const ride = await ownOpenRide(req.params.id, user._id);
    const body = parse(z.object({ seats: z.number().int().optional(), notes }).strict(), req.body);
    if (body.seats !== undefined && body.seats !== ride.seatsOffered) {
      const vehicle = ride.vehicleId ? await Vehicle.findById(ride.vehicleId).lean<VehicleDoc>() : null;
      if (!vehicle) throw fieldError('seats', 'The vehicle for this ride was removed.');
      if (body.seats < 1 || body.seats > vehicle.passengerCapacity)
        throw fieldError('seats', `Offer 1 to ${vehicle.passengerCapacity} seats.`);
      // Seats already taken stay taken. Checked and applied in one update, so a booking landing now cannot be lost.
      const r = await Ride.updateOne(
        {
          _id: ride._id,
          status: 'OPEN',
          $expr: { $gte: [body.seats, { $subtract: ['$seatsOffered', '$seatsAvailable'] }] },
        },
        [
          {
            $set: {
              seatsAvailable: { $add: ['$seatsAvailable', { $subtract: [body.seats, '$seatsOffered'] }] },
              seatsOffered: body.seats,
            },
          },
        ],
        // Mongoose 9 asks for this before it accepts an update written as a pipeline.
        { updatePipeline: true },
      );
      if (!r.modifiedCount) {
        const taken = ride.seatsOffered - ride.seatsAvailable;
        throw fieldError(
          'seats',
          `${taken} ${taken === 1 ? 'seat is' : 'seats are'} already taken, so you cannot offer fewer.`,
        );
      }
    }
    if (body.notes !== undefined) await Ride.updateOne({ _id: ride._id }, { notes: body.notes });
    const fresh = await Ride.findById(ride._id).lean<RideDoc>();
    res.json(await rideView(fresh!, company, String(user._id)));
  });

  router.post('/rides/:id/cancel', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const ride = await ownOpenRide(req.params.id, user._id);
    const { reason } = parse(z.object({ reason: notes }).strict(), req.body ?? {});
    const r = await Ride.updateOne(
      { _id: ride._id, status: 'OPEN' },
      { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason ?? null },
    );
    if (!r.modifiedCount) throw invalidState('This ride is already cancelled.');
    const riders = await Booking.find({ rideId: ride._id, active: true }, { passengerId: 1 }).lean();
    await endAllOnRide(ride._id);
    for (const r of riders) {
      await notify(
        r.passengerId,
        {
          type: 'RIDE_CANCELLED',
          title: 'Your ride was cancelled',
          body: `The ${label(ride.direction)} ride ${when(ride)} was cancelled by the driver.${reason ? ` Reason: ${reason}` : ''}`,
          link: `/app/rides/${ride._id}`,
        },
        mailer,
      );
    }
    const fresh = await Ride.findById(ride._id).lean<RideDoc>();
    res.json(await rideView(fresh!, company, String(user._id)));
  });

  // ---------- Seats ----------

  router.post('/rides/:id/requests', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    if (!user.profile?.fullName || !user.profile?.commuteMode) {
      throw new AppError(403, 'PROFILE_INCOMPLETE', 'Finish your profile before asking for a seat.');
    }
    const ride = await rideInCompany(req.params.id, user.companyId);
    if (!(await filterVisible([ride], company, user._id)).length) throw notFound('Ride not found.');
    if (String(ride.driverId) === String(user._id)) throw conflict('CONFLICT', 'This is your own ride.');
    if (await blockedBetween(user._id, ride.driverId)) throw notFound('Ride not found.');
    const { zoneId } = parse(z.object({ zoneId: z.string() }).strict(), req.body);
    if (!ride.zoneIds.some((z) => String(z) === zoneId))
      throw fieldError('zoneId', 'Choose one of the areas this ride stops in.');
    if (ride.seatsAvailable <= 0) throw conflict('NO_SEATS', 'This ride is full.');
    try {
      await Booking.create({
        companyId: user.companyId,
        rideId: ride._id,
        driverId: ride.driverId,
        passengerId: user._id,
        zoneId,
        direction: ride.direction,
        departureDate: ride.departureDate,
      });
    } catch (e) {
      if (isDuplicate(e)) {
        const sameRide = (e as { keyPattern?: Record<string, number> }).keyPattern?.rideId;
        throw conflict(
          'CONFLICT',
          sameRide
            ? 'You have already asked for a seat on this ride.'
            : `You already have a seat on another ${label(ride.direction)} ride that day.`,
        );
      }
      throw e;
    }
    await notify(ride.driverId, {
      type: 'SEAT_REQUESTED',
      title: 'New seat request',
      body: `${user.profile?.fullName ?? 'A coworker'} asked for a seat on your ${label(ride.direction)} ride ${when(ride)}.`,
      link: `/app/rides/${ride._id}`,
    });
    res.status(201).json(await rideView(ride, company, String(user._id)));
  });

  router.post('/bookings/:id/cancel', async (req, res) => {
    const user = requireActive(req);
    const booking = await Booking.findOne({ _id: objectId(req.params.id), passengerId: user._id }).lean<BookingDoc>();
    if (!booking) throw notFound('Request not found.');
    const ride = await Ride.findById(booking.rideId).lean<RideDoc>();
    if (ride && ride.departureAt.getTime() <= Date.now()) throw invalidState('This ride has already left.');
    if (!(await endBooking(booking._id, 'CANCELLED'))) throw invalidState('This request is no longer active.');
    if (ride) {
      await notify(booking.driverId, {
        type: 'SEAT_RELEASED',
        title: booking.status === 'CONFIRMED' ? 'A rider gave up their seat' : 'A seat request was withdrawn',
        body: `${user.profile?.fullName ?? 'A coworker'} is no longer coming on your ${label(ride.direction)} ride ${when(ride)}.`,
        link: `/app/rides/${ride._id}`,
      });
    }
    res.status(204).end();
  });

  router.post('/bookings/:id/respond', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const booking = await Booking.findOne({ _id: objectId(req.params.id), driverId: user._id }).lean<BookingDoc>();
    if (!booking) throw notFound('Request not found.');
    const ride = await ownOpenRide(String(booking.rideId), user._id);
    const { accept } = parse(z.object({ accept: z.boolean() }).strict(), req.body);
    if (booking.status !== 'REQUESTED') throw invalidState('This request has already been answered or withdrawn.');
    if (accept) {
      const result = await confirmBooking(booking._id, ride._id, new Date());
      if (result === 'NO_SEATS')
        throw conflict('NO_SEATS', 'Every seat on this ride is taken. Add a seat first, or decline.');
      if (result === 'GONE') throw invalidState('This request was withdrawn a moment ago.');
    } else if (!(await endBooking(booking._id, 'DECLINED'))) {
      throw invalidState('This request was withdrawn a moment ago.');
    }
    await notify(
      booking.passengerId,
      accept
        ? {
            type: 'SEAT_CONFIRMED',
            title: 'Your seat is confirmed',
            body: `${user.profile?.fullName ?? 'The driver'} confirmed your seat on the ${label(ride.direction)} ride ${when(ride)}.`,
            link: `/app/rides/${ride._id}`,
          }
        : {
            type: 'SEAT_DECLINED',
            title: 'Seat request declined',
            body: `Your request for the ${label(ride.direction)} ride ${when(ride)} was declined. Try another ride.`,
            link: '/app/find',
          },
      accept ? mailer : undefined,
    );
    const fresh = await Ride.findById(ride._id).lean<RideDoc>();
    res.json(await rideView(fresh!, company, String(user._id)));
  });

  router.get('/trips', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const { scope } = parse(z.object({ scope: z.enum(['upcoming', 'past']).default('upcoming') }), req.query);
    const now = new Date();
    const bookings = await Booking.find({ passengerId: user._id })
      .sort({ createdAt: -1 })
      .limit(SEARCH_LIMIT)
      .lean<BookingDoc[]>();
    const rides = await Ride.find({ _id: { $in: bookings.map((b) => b.rideId) } }).lean<RideDoc[]>();
    const views = new Map((await rideViews(rides, company, String(user._id), now)).map((v) => [v.id, v]));
    const rideById = new Map(rides.map((r) => [String(r._id), r]));
    const trips = bookings
      .map((b) => {
        const r = rideById.get(String(b.rideId));
        const view = views.get(String(b.rideId));
        if (!r || !view) return null;
        const upcoming = b.active && r.status === 'OPEN' && r.departureAt.getTime() > now.getTime();
        if ((scope === 'upcoming') !== upcoming) return null;
        const own =
          view.myBooking && view.myBooking.id === String(b._id)
            ? view.myBooking
            : { ...view.myBooking!, id: String(b._id), status: b.status };
        return { booking: own, ride: view };
      })
      .filter((t): t is NonNullable<typeof t> => !!t && !!t.booking);
    trips.sort((a, b) => (scope === 'upcoming' ? 1 : -1) * a.ride.departureAt.localeCompare(b.ride.departureAt));
    res.json(trips);
  });

  return router;
}
