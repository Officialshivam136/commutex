import type { Types } from 'mongoose';
import { endAllOnRide, endBooking } from './bookings.js';
import {
  AuditLog,
  Block,
  Booking,
  Code,
  Commute,
  LocationShare,
  Notification,
  Photo,
  Rating,
  Ride,
  Schedule,
  Session,
  User,
  Vehicle,
} from './db/models.js';
import type { Mailer } from './mail.js';
import { pushToUser } from './push.js';

type Id = Types.ObjectId | string;

export async function audit(entry: {
  actorId: Id;
  companyId: Id | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  reason?: string | null;
}): Promise<void> {
  await AuditLog.create({ ...entry, targetId: entry.targetId ?? null, reason: entry.reason ?? null });
}

/** In-app notification, plus an email copy for the events people should not miss. */
export async function notify(
  userId: Id,
  n: { type: string; title: string; body: string; link?: string | null },
  mailer?: Mailer,
): Promise<void> {
  await Notification.create({ userId, type: n.type, title: n.title, body: n.body, link: n.link ?? null });
  void pushToUser(userId, { title: n.title, body: n.body, link: n.link ?? null });
  if (mailer) {
    const user = await User.findById(userId, { email: 1, status: 1 }).lean();
    if (user && user.status !== 'SUSPENDED')
      await mailer.send(user.email, n.title, `${n.body}\n\nOpen CommuteX to see the details.`);
  }
}

/** Notifies every admin of a company (used for new people waiting for approval, and new safety reports). */
export async function notifyAdmins(
  companyId: Id,
  n: { type: string; title: string; body: string; link?: string | null },
): Promise<void> {
  const admins = await User.find({ companyId, role: 'COMPANY_ADMIN', status: 'ACTIVE' }, { _id: 1 }).lean();
  await Promise.all(admins.map((a) => notify(a._id, n)));
}

/** True if either person has blocked the other. Blocks work both ways so neither sees nor rides with the other. */
export async function blockedBetween(a: Id, b: Id): Promise<boolean> {
  return !!(await Block.exists({
    $or: [
      { blockerId: a, blockedId: b },
      { blockerId: b, blockedId: a },
    ],
  }));
}

/** Everyone this person has blocked or been blocked by. */
export async function blockedPeople(userId: Id): Promise<Set<string>> {
  const rows = await Block.find({ $or: [{ blockerId: userId }, { blockedId: userId }] }).lean();
  return new Set(rows.map((r) => (String(r.blockerId) === String(userId) ? String(r.blockedId) : String(r.blockerId))));
}

/** Cancels the open, future rides matching the filter, ends every seat on them, and tells the riders why. */
export async function cancelRides(filter: Record<string, unknown>, reason: string, mailer?: Mailer): Promise<number> {
  const now = new Date();
  const rides = await Ride.find({ ...filter, status: 'OPEN', departureAt: { $gt: now } });
  for (const ride of rides) {
    await Ride.updateOne({ _id: ride._id }, { status: 'CANCELLED', cancelledAt: now, cancelReason: reason });
    const riders = await Booking.find({ rideId: ride._id, active: true }, { passengerId: 1 }).lean();
    await endAllOnRide(ride._id);
    for (const r of riders) {
      await notify(
        r.passengerId,
        {
          type: 'RIDE_CANCELLED',
          title: 'A ride you were on was cancelled',
          body: reason,
          link: `/app/rides/${ride._id}`,
        },
        mailer,
      );
    }
  }
  return rides.length;
}

/**
 * Takes someone out of every ride ahead: their open rides are cancelled (riders are told), their weekly schedules stop,
 * and their seats are given back. Used when an account is suspended or deleted.
 */
export async function endParticipation(userId: Id, reason: string, mailer?: Mailer): Promise<void> {
  await cancelRides({ driverId: userId }, reason, mailer);
  await Schedule.updateMany({ driverId: userId }, { active: false });
  for (const b of await Booking.find({ passengerId: userId, active: true })) await endBooking(b._id, 'CANCELLED');
  await LocationShare.deleteMany({ userId });
}

/** Removes a person for good (after the deletion grace period). Rides stay as history, without their vehicle. */
export async function purgeUser(userId: Id): Promise<void> {
  const user = await User.findById(userId);
  if (!user) return;
  await endParticipation(userId, 'The driver closed their account.');
  await Promise.all([
    Vehicle.deleteMany({ ownerId: userId }),
    Commute.deleteMany({ userId }),
    Photo.deleteMany({ userId }),
    Session.deleteMany({ userId }),
    Code.deleteMany({ email: user.email }),
    Schedule.deleteMany({ driverId: userId }),
    Notification.deleteMany({ userId }),
    Rating.deleteMany({ raterId: userId }),
  ]);
  await Ride.updateMany({ driverId: userId }, { vehicleId: null });
  await User.deleteOne({ _id: userId });
}

/** Deletes accounts whose grace period has ended. Returns how many. */
export async function purgeDueAccounts(now = new Date()): Promise<number> {
  const due = await User.find({ status: 'DELETION_PENDING', deletionScheduledFor: { $lte: now } }, { _id: 1 }).lean();
  for (const u of due) await purgeUser(u._id);
  return due.length;
}
