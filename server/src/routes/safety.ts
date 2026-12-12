import { Router } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { endBooking } from '../bookings.js';
import {
  Block,
  Booking,
  LocationShare,
  Notification,
  Rating,
  Report,
  Ride,
  User,
  isDuplicate,
  type RideDoc,
} from '../db/models.js';
import { objectId, parse, requireActive, requireUser } from '../http.js';
import { AppError, conflict, notFound } from '../lib/errors.js';
import { collapse } from '../lib/rules.js';
import { notifyAdmins } from '../services.js';

/** Live location may be shared from 30 minutes before departure until 3 hours after. */
const SHARE_BEFORE_MS = 30 * 60_000;
const SHARE_AFTER_MS = 3 * 3600_000;
/** Ratings are possible for a week after the ride. */
const RATE_WITHIN_MS = 7 * 86_400_000;
const REPORTS_PER_DAY = 10;

/** The driver and everyone with a confirmed seat. */
async function participants(ride: RideDoc): Promise<string[]> {
  const riders = await Booking.find({ rideId: ride._id, status: 'CONFIRMED' }, { passengerId: 1 }).lean();
  return [String(ride.driverId), ...riders.map((b) => String(b.passengerId))];
}

export function safetyRoutes(): Router {
  const router = Router();

  // ---------- Notifications ----------

  router.get('/notifications', async (req, res) => {
    const user = requireUser(req);
    const [items, unread] = await Promise.all([
      Notification.find({ userId: user._id }).sort({ createdAt: -1 }).limit(50).lean(),
      Notification.countDocuments({ userId: user._id, readAt: null }),
    ]);
    res.json({
      unread,
      items: items.map((n) => ({
        id: String(n._id),
        type: n.type,
        title: n.title,
        body: n.body,
        link: n.link,
        read: !!n.readAt,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  });

  router.post('/notifications/read', async (req, res) => {
    const user = requireUser(req);
    const { ids } = parse(z.object({ ids: z.array(z.string()).max(100).optional() }).strict(), req.body ?? {});
    const filter: Record<string, unknown> = { userId: user._id, readAt: null };
    if (ids) filter._id = { $in: ids.filter((i) => /^[a-f\d]{24}$/i.test(i)) };
    await Notification.updateMany(filter, { readAt: new Date() });
    res.status(204).end();
  });

  // ---------- Blocking ----------

  router.get('/blocks', async (req, res) => {
    const user = requireActive(req);
    const rows = await Block.find({ blockerId: user._id }).sort({ createdAt: -1 }).lean();
    const people = await User.find({ _id: { $in: rows.map((r) => r.blockedId) } }, { profile: 1 }).lean();
    const name = new Map(people.map((p) => [String(p._id), p.profile?.fullName ?? 'Coworker']));
    res.json(
      rows.map((r) => ({
        userId: String(r.blockedId),
        name: name.get(String(r.blockedId)) ?? 'Former coworker',
        since: r.createdAt.toISOString(),
      })),
    );
  });

  router.post('/blocks', async (req, res) => {
    const user = requireActive(req);
    const { userId } = parse(z.object({ userId: z.string() }).strict(), req.body);
    const target = await User.findOne({ _id: objectId(userId), companyId: user.companyId });
    if (!target || String(target._id) === String(user._id)) throw notFound('Person not found.');
    try {
      await Block.create({ blockerId: user._id, blockedId: target._id });
    } catch (e) {
      if (!isDuplicate(e)) throw e;
    }
    // Any seat between the two of them, either way round, is cancelled. The other person is not told why.
    const theirRides = await Ride.find({ driverId: target._id, status: 'OPEN' }, { _id: 1 }).lean();
    const myRides = await Ride.find({ driverId: user._id, status: 'OPEN' }, { _id: 1 }).lean();
    const shared = await Booking.find({
      active: true,
      $or: [
        { passengerId: user._id, rideId: { $in: theirRides.map((r) => r._id) } },
        { passengerId: target._id, rideId: { $in: myRides.map((r) => r._id) } },
      ],
    });
    for (const b of shared) await endBooking(b._id, 'CANCELLED');
    res.status(201).json({ userId: String(target._id) });
  });

  router.delete('/blocks/:userId', async (req, res) => {
    const user = requireActive(req);
    await Block.deleteOne({ blockerId: user._id, blockedId: objectId(req.params.userId) });
    res.status(204).end();
  });

  // ---------- Reports ----------

  router.post('/reports', async (req, res) => {
    const user = requireActive(req);
    const body = parse(
      z
        .object({
          category: z.enum(['SAFETY', 'HARASSMENT', 'UNSAFE_DRIVING', 'NO_SHOW', 'OTHER']),
          details: z
            .string()
            .transform(collapse)
            .pipe(z.string().min(10, 'Tell us a little more (at least 10 characters).').max(1000)),
          subjectUserId: z.string().nullable().optional(),
          rideId: z.string().nullable().optional(),
        })
        .strict(),
      req.body,
    );
    const since = new Date(Date.now() - 86_400_000);
    if ((await Report.countDocuments({ reporterId: user._id, createdAt: { $gt: since } })) >= REPORTS_PER_DAY) {
      throw new AppError(
        429,
        'RATE_LIMITED',
        'You have sent a lot of reports today. If this is urgent, contact your company directly.',
      );
    }
    let subject: Types.ObjectId | null = null;
    if (body.subjectUserId) {
      const s = await User.findOne({ _id: objectId(body.subjectUserId), companyId: user.companyId }, { _id: 1 });
      if (!s) throw notFound('Person not found.');
      subject = s._id as Types.ObjectId;
    }
    let ride: Types.ObjectId | null = null;
    if (body.rideId) {
      const r = await Ride.findOne({ _id: objectId(body.rideId), companyId: user.companyId }, { _id: 1 });
      if (!r) throw notFound('Ride not found.');
      ride = r._id as Types.ObjectId;
    }
    const report = await Report.create({
      companyId: user.companyId,
      reporterId: user._id,
      subjectUserId: subject,
      rideId: ride,
      category: body.category,
      details: body.details,
    });
    await notifyAdmins(user.companyId, {
      type: 'REPORT_RECEIVED',
      title: 'New safety report',
      body: 'Someone sent a report that needs your attention.',
      link: `/admin/reports`,
    });
    res.status(201).json({ id: String(report._id), status: report.status });
  });

  router.get('/reports/mine', async (req, res) => {
    const user = requireActive(req);
    const rows = await Report.find({ reporterId: user._id }).sort({ createdAt: -1 }).limit(50).lean();
    res.json(
      rows.map((r) => ({
        id: String(r._id),
        category: r.category,
        details: r.details,
        status: r.status,
        resolutionNote: r.resolutionNote,
        createdAt: (r as unknown as { createdAt: Date }).createdAt.toISOString(),
      })),
    );
  });

  // ---------- Ratings ----------

  router.post('/rides/:id/ratings', async (req, res) => {
    const user = requireActive(req);
    const ride = await Ride.findOne({ _id: objectId(req.params.id), companyId: user.companyId }).lean<RideDoc>();
    if (!ride) throw notFound('Ride not found.');
    const body = parse(
      z
        .object({
          rateeId: z.string(),
          score: z.number().int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.'),
          comment: z.string().max(300).nullable().optional(),
        })
        .strict(),
      req.body,
    );
    const now = Date.now();
    if (ride.status !== 'OPEN' || ride.departureAt.getTime() > now)
      throw new AppError(409, 'INVALID_STATE', 'You can rate a ride once it has happened.');
    if (now - ride.departureAt.getTime() > RATE_WITHIN_MS)
      throw new AppError(409, 'INVALID_STATE', 'Ratings are open for a week after the ride.');
    const people = await participants(ride);
    if (!people.includes(String(user._id)) || !people.includes(body.rateeId) || body.rateeId === String(user._id)) {
      throw notFound('You can only rate people you shared this ride with.');
    }
    try {
      await Rating.create({
        rideId: ride._id,
        raterId: user._id,
        rateeId: body.rateeId,
        score: body.score,
        comment: body.comment ? collapse(body.comment) || null : null,
      });
    } catch (e) {
      if (isDuplicate(e)) throw conflict('CONFLICT', 'You have already rated this person for this ride.');
      throw e;
    }
    res.status(201).json({ ok: true });
  });

  // ---------- Live location, during a trip, by choice ----------

  async function sharingRide(rawId: unknown, userId: Types.ObjectId) {
    const ride = await Ride.findOne({ _id: objectId(rawId) }).lean<RideDoc>();
    if (!ride) throw notFound('Ride not found.');
    const people = await participants(ride);
    if (!people.includes(String(userId))) throw notFound('Ride not found.');
    return { ride, people };
  }

  router.put('/rides/:id/location', async (req, res) => {
    const user = requireActive(req);
    const { ride } = await sharingRide(req.params.id, user._id);
    const body = parse(
      z
        .object({
          lat: z.number().min(-90).max(90),
          lng: z.number().min(-180).max(180),
          accuracyM: z.number().min(0).max(100_000).nullable().optional(),
        })
        .strict(),
      req.body,
    );
    const now = Date.now();
    const start = ride.departureAt.getTime() - SHARE_BEFORE_MS;
    const end = ride.departureAt.getTime() + SHARE_AFTER_MS;
    if (ride.status !== 'OPEN' || now < start || now > end) {
      throw new AppError(
        409,
        'INVALID_STATE',
        'Location can only be shared from 30 minutes before the ride until 3 hours after it leaves.',
      );
    }
    await LocationShare.findOneAndUpdate(
      { rideId: ride._id, userId: user._id },
      {
        lat: body.lat,
        lng: body.lng,
        accuracyM: body.accuracyM ?? null,
        updatedAt: new Date(),
        expiresAt: new Date(end),
      },
      { upsert: true },
    );
    res.status(204).end();
  });

  router.delete('/rides/:id/location', async (req, res) => {
    const user = requireActive(req);
    await LocationShare.deleteOne({ rideId: objectId(req.params.id), userId: user._id });
    res.status(204).end();
  });

  router.get('/rides/:id/locations', async (req, res) => {
    const user = requireActive(req);
    const { ride, people } = await sharingRide(req.params.id, user._id);
    const fresh = new Date(Date.now() - 15 * 60_000);
    const rows = await LocationShare.find({
      rideId: ride._id,
      userId: { $in: people },
      updatedAt: { $gt: fresh },
    }).lean();
    const users = await User.find({ _id: { $in: rows.map((r) => r.userId) } }, { profile: 1 }).lean();
    const name = new Map(users.map((u) => [String(u._id), u.profile?.fullName ?? 'Coworker']));
    res.json(
      rows.map((r) => ({
        userId: String(r.userId),
        name: String(r.userId) === String(user._id) ? 'You' : (name.get(String(r.userId)) ?? 'Coworker'),
        lat: r.lat,
        lng: r.lng,
        accuracyM: r.accuracyM,
        updatedAt: r.updatedAt.toISOString(),
      })),
    );
  });

  return router;
}
