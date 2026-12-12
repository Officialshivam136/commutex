import type { Types } from 'mongoose';
import { Booking, Ride } from './db/models.js';

/**
 * Seat bookkeeping. MongoDB has no cross-document transaction here (it would need a replica set), so every change is a
 * single conditional update, and a step that depends on another is undone if the other did not happen.
 */

/** Ends a live request or seat. A confirmed seat goes back to the ride. True if this call changed it. */
export async function endBooking(bookingId: Types.ObjectId, status: 'CANCELLED' | 'DECLINED'): Promise<boolean> {
  const before = await Booking.findOneAndUpdate(
    { _id: bookingId, active: true },
    { status, active: false },
    { returnDocument: 'before' },
  );
  if (!before) return false;
  if (before.status === 'CONFIRMED') await Ride.updateOne({ _id: before.rideId }, { $inc: { seatsAvailable: 1 } });
  return true;
}

/**
 * Confirms a request: takes a seat only if one is free and the ride is still open and ahead, then marks the request
 * confirmed. If the request was withdrawn in between, the seat is given back.
 */
export async function confirmBooking(
  bookingId: Types.ObjectId,
  rideId: Types.ObjectId,
  now: Date,
): Promise<'OK' | 'NO_SEATS' | 'GONE'> {
  const seat = await Ride.updateOne(
    { _id: rideId, status: 'OPEN', departureAt: { $gt: now }, seatsAvailable: { $gt: 0 } },
    { $inc: { seatsAvailable: -1 } },
  );
  if (!seat.modifiedCount) return 'NO_SEATS';
  const done = await Booking.updateOne({ _id: bookingId, status: 'REQUESTED', active: true }, { status: 'CONFIRMED' });
  if (!done.modifiedCount) {
    await Ride.updateOne({ _id: rideId }, { $inc: { seatsAvailable: 1 } });
    return 'GONE';
  }
  return 'OK';
}

/** Cancels every live request on a ride (the driver cancelled it, or left). */
export async function endAllOnRide(rideId: Types.ObjectId): Promise<void> {
  await Booking.updateMany({ rideId, active: true }, { status: 'CANCELLED', active: false });
}
