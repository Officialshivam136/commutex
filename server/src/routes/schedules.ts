import { Router } from 'express';
import { z } from 'zod';
import {
  Company,
  Ride,
  Schedule,
  Vehicle,
  isDuplicate,
  type CompanyDoc,
  type ScheduleDoc,
  type VehicleDoc,
} from '../db/models.js';
import { companyOf, objectId, parse, requireActive } from '../http.js';
import { AppError, conflict, invalid, notFound, type FieldError } from '../lib/errors.js';
import { collapse, MAX_PICKUP_AREAS, NOTES_MAX } from '../lib/rules.js';
import { istInstant, isoWeekday, nextDays } from '../lib/time.js';
import { cancelRides } from '../services.js';
import { eligibility, findActiveOffice, findActiveZone, findOffice, findZone } from '../views.js';

/** Rides are created this many days ahead from each weekly schedule. */
export const SCHEDULE_HORIZON_DAYS = 14;

/**
 * Creates the rides a schedule calls for over the coming two weeks: on its weekdays, not on skipped days, not too soon,
 * and not where the driver already has an open ride that direction and day (the database's unique index decides).
 * Returns how many were created.
 */
export async function materializeSchedule(s: ScheduleDoc, now = new Date()): Promise<number> {
  if (!s.active) return 0;
  const vehicle = await Vehicle.findById(s.vehicleId).lean<VehicleDoc>();
  const company = await Company.findById(s.companyId).lean<CompanyDoc>();
  if (!vehicle || !company || eligibility(vehicle, company)) return 0;
  let created = 0;
  for (const date of nextDays(SCHEDULE_HORIZON_DAYS, now)) {
    if (!s.weekdays.includes(isoWeekday(date)) || s.skipDates.includes(date)) continue;
    const at = istInstant(date, s.time);
    if (at.getTime() <= now.getTime() + 15 * 60_000) continue;
    try {
      await Ride.create({
        companyId: s.companyId,
        driverId: s.driverId,
        vehicleId: s.vehicleId,
        officeId: s.officeId,
        direction: s.direction,
        departureAt: at,
        departureDate: date,
        seatsOffered: Math.min(s.seats, vehicle.passengerCapacity),
        seatsAvailable: Math.min(s.seats, vehicle.passengerCapacity),
        zoneIds: s.zoneIds,
        notes: s.notes,
        scheduleId: s._id,
      });
      created++;
    } catch (e) {
      if (!isDuplicate(e)) throw e;
    }
  }
  return created;
}

/** Keeps every active schedule's rides topped up (run hourly by the server). */
export async function materializeAllSchedules(now = new Date()): Promise<number> {
  let total = 0;
  for (const s of await Schedule.find({ active: true }).lean<ScheduleDoc[]>())
    total += await materializeSchedule(s, now);
  return total;
}

/** Cancels a schedule's future rides (optionally only one day), telling anyone who had a seat. */
async function cancelScheduledRides(scheduleId: unknown, reason: string, date?: string) {
  return cancelRides(date ? { scheduleId, departureDate: date } : { scheduleId }, reason);
}

function toSchedule(s: ScheduleDoc, c: CompanyDoc) {
  return {
    id: String(s._id),
    direction: s.direction,
    time: s.time,
    weekdays: [...s.weekdays],
    seats: s.seats,
    vehicleId: String(s.vehicleId),
    office: { id: String(s.officeId), name: findOffice(c, s.officeId)?.name ?? 'Office' },
    areas: s.zoneIds.map((z) => ({ id: String(z), name: findZone(c, z)?.name ?? 'Area' })),
    notes: s.notes,
    active: s.active,
    skipDates: [...s.skipDates].sort(),
  };
}

export function scheduleRoutes(): Router {
  const router = Router();

  router.get('/schedules', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const rows = await Schedule.find({ driverId: user._id }).sort({ direction: 1 }).lean<ScheduleDoc[]>();
    res.json(rows.map((s) => toSchedule(s, company)));
  });

  router.post('/schedules', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    if (user.profile?.commuteMode !== 'DRIVER' && user.profile?.commuteMode !== 'BOTH') {
      throw new AppError(403, 'NOT_A_DRIVER', "Choose 'Offer rides' or 'Both' in your profile before offering rides.");
    }
    const body = parse(
      z
        .object({
          direction: z.enum(['MORNING', 'EVENING']),
          officeId: z.string(),
          vehicleId: z.string(),
          time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 08:30.'),
          weekdays: z.array(z.number().int().min(1).max(7)).max(7),
          seats: z.number().int(),
          zoneIds: z.array(z.string()).max(10),
          notes: z
            .string()
            .max(NOTES_MAX * 2)
            .nullable()
            .optional(),
        })
        .strict(),
      req.body,
    );
    const fields: FieldError[] = [];
    const vehicle = /^[a-f\d]{24}$/i.test(body.vehicleId)
      ? await Vehicle.findOne({ _id: body.vehicleId, ownerId: user._id }).lean<VehicleDoc>()
      : null;
    if (!vehicle) fields.push({ field: 'vehicleId', message: 'Choose one of your vehicles.' });
    else if (body.seats < 1 || body.seats > vehicle.passengerCapacity)
      fields.push({ field: 'seats', message: `Offer 1 to ${vehicle.passengerCapacity} seats.` });
    if (!findActiveOffice(company, body.officeId))
      fields.push({ field: 'officeId', message: "Choose one of your company's offices." });
    const days = [...new Set(body.weekdays)].sort((a, b) => a - b);
    if (!days.length) fields.push({ field: 'weekdays', message: 'Pick at least one day.' });
    const zoneIds = [...new Set(body.zoneIds)];
    if (!zoneIds.length || zoneIds.length > MAX_PICKUP_AREAS || zoneIds.some((z) => !findActiveZone(company, z))) {
      fields.push({ field: 'zoneIds', message: `Choose 1 to ${MAX_PICKUP_AREAS} of your company's pickup areas.` });
    }
    const notes = body.notes ? collapse(body.notes) || null : null;
    if (notes && notes.length > NOTES_MAX)
      fields.push({ field: 'notes', message: `Keep notes to ${NOTES_MAX} characters.` });
    if (fields.length || !vehicle) throw invalid(fields);
    if (eligibility(vehicle, company))
      throw conflict('VEHICLE_NOT_ELIGIBLE', 'This vehicle cannot be used to offer rides right now.');
    let s;
    try {
      s = await Schedule.create({
        companyId: user.companyId,
        driverId: user._id,
        vehicleId: vehicle._id,
        officeId: body.officeId,
        direction: body.direction,
        time: body.time,
        weekdays: days,
        seats: body.seats,
        zoneIds,
        notes,
      });
    } catch (e) {
      if (isDuplicate(e))
        throw conflict(
          'SCHEDULE_EXISTS',
          `You already have a weekly ${body.direction === 'MORNING' ? 'morning' : 'evening'} ride. Change or remove it first.`,
        );
      throw e;
    }
    const created = await materializeSchedule(s.toObject() as ScheduleDoc);
    res.status(201).json({ ...toSchedule(s.toObject() as ScheduleDoc, company), ridesCreated: created });
  });

  router.patch('/schedules/:id', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const s = await Schedule.findOne({ _id: objectId(req.params.id), driverId: user._id });
    if (!s) throw notFound('Schedule not found.');
    const { active } = parse(z.object({ active: z.boolean() }).strict(), req.body);
    s.active = active;
    await s.save();
    // Pausing stops new rides; rides already created stay until the driver cancels them (riders may be counting on them).
    const created = active ? await materializeSchedule(s.toObject() as ScheduleDoc) : 0;
    res.json({ ...toSchedule(s.toObject() as ScheduleDoc, company), ridesCreated: created });
  });

  router.post('/schedules/:id/skip', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const s = await Schedule.findOne({ _id: objectId(req.params.id), driverId: user._id });
    if (!s) throw notFound('Schedule not found.');
    const { date } = parse(
      z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-11-24.') }).strict(),
      req.body,
    );
    if (!s.skipDates.includes(date)) s.skipDates.push(date);
    s.skipDates = s.skipDates.filter((d) => d >= new Date().toISOString().slice(0, 10));
    await s.save();
    await cancelScheduledRides(s._id, 'The driver is not going that day.', date);
    res.json(toSchedule(s.toObject() as ScheduleDoc, company));
  });

  router.delete('/schedules/:id', async (req, res) => {
    const user = requireActive(req);
    const s = await Schedule.findOne({ _id: objectId(req.params.id), driverId: user._id });
    if (!s) throw notFound('Schedule not found.');
    await cancelScheduledRides(s._id, 'The driver stopped this weekly ride.');
    await Schedule.deleteOne({ _id: s._id });
    res.status(204).end();
  });

  return router;
}
