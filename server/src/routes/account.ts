import type { Types } from 'mongoose';
import { createHash } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { Config } from '../config.js';
import {
  Commute,
  Photo,
  Ride,
  Session,
  User,
  Vehicle,
  isDuplicate,
  type CommuteDoc,
  type UserDoc,
  type VehicleDoc,
} from '../db/models.js';
import { companyOf, cookieOptions, objectId, parse, requireActive, requireUser, SESSION_COOKIE } from '../http.js';
import { verifyPassword } from '../lib/crypto.js';
import { endParticipation } from '../services.js';
import { AppError, conflict, invalid, notFound, type FieldError } from '../lib/errors.js';
import {
  CAR_MAX_PASSENGERS,
  collapse,
  isValidPlate,
  MAX_VEHICLES,
  nameError,
  normalizePhone,
  normalizePlate,
  phoneError,
  windowError,
} from '../lib/rules.js';
import { toCommute, toCompany, toUser, toVehicle, findActiveOffice, findActiveZone } from '../views.js';

const VEHICLE_RULES_VERSION = '2026-11';
const MAX_PHOTO_BYTES = 300 * 1024;
const text = (max: number) => z.string().max(max * 2);

/** Width and height from a JPEG's start-of-frame marker. */
function jpegSize(b: Buffer): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** True if the JPEG carries an Exif block (camera data, possibly GPS). The website re-encodes photos, which removes it. */
function hasExif(b: Buffer): boolean {
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xff) {
    const marker = b[i + 1];
    if (marker === 0xda) return false; // image data starts; no more metadata segments
    const len = b.readUInt16BE(i + 2);
    if (marker === 0xe1 && b.toString('latin1', i + 4, i + 10).startsWith('Exif')) return true;
    i += 2 + len;
  }
  return false;
}

export function accountRoutes(config: Config): Router {
  const router = Router();

  // ---------- Profile ----------

  router.patch('/me', async (req, res) => {
    const user = requireUser(req);
    const body = parse(
      z
        .object({
          fullName: text(80).optional(),
          designation: text(80).nullable().optional(),
          commuteMode: z.enum(['DRIVER', 'PASSENGER', 'BOTH']).optional(),
          phone: text(20).nullable().optional(),
          emergencyContact: z
            .object({ name: text(80), phone: text(20) })
            .nullable()
            .optional(),
          showPhoto: z.boolean().optional(),
        })
        .strict(),
      req.body,
    );
    const fields: FieldError[] = [];
    if (body.fullName !== undefined && nameError(body.fullName))
      fields.push({ field: 'fullName', message: nameError(body.fullName)! });
    if (body.designation && collapse(body.designation).length > 80)
      fields.push({ field: 'designation', message: 'Keep this to 80 characters or fewer.' });
    if (body.phone && phoneError(body.phone)) fields.push({ field: 'phone', message: phoneError(body.phone)! });
    if (body.emergencyContact) {
      if (nameError(body.emergencyContact.name))
        fields.push({ field: 'emergencyContact.name', message: 'Enter their name.' });
      const p = body.emergencyContact.phone.trim()
        ? phoneError(body.emergencyContact.phone)
        : 'Enter their phone number.';
      if (p) fields.push({ field: 'emergencyContact.phone', message: p });
    }
    if (fields.length) throw invalid(fields);

    const set: Record<string, unknown> = {};
    if (body.fullName !== undefined) set['profile.fullName'] = collapse(body.fullName);
    if (body.designation !== undefined)
      set['profile.designation'] = body.designation ? collapse(body.designation) : null;
    if (body.commuteMode !== undefined) set['profile.commuteMode'] = body.commuteMode;
    if (body.phone !== undefined) set['profile.phone'] = body.phone ? normalizePhone(body.phone) : null;
    if (body.emergencyContact !== undefined) {
      set['profile.emergencyContact'] = body.emergencyContact
        ? { name: collapse(body.emergencyContact.name), phone: normalizePhone(body.emergencyContact.phone) }
        : null;
    }
    if (body.showPhoto !== undefined) set['profile.showPhoto'] = body.showPhoto;
    const updated = await User.findByIdAndUpdate(user._id, { $set: set }, { returnDocument: 'after' });
    res.json({ user: toUser(updated as UserDoc, await companyOf(user)) });
  });

  router.put('/me/photo', async (req, res) => {
    const user = requireUser(req);
    const { dataUrl } = parse(z.object({ dataUrl: z.string().max(600_000) }), req.body);
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!m) throw new AppError(415, 'INVALID_IMAGE', 'Upload the photo as a JPEG.');
    const bytes = Buffer.from(m[1], 'base64');
    if (bytes.length > MAX_PHOTO_BYTES) throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'That photo is too large.');
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff)
      throw new AppError(415, 'INVALID_IMAGE', 'That file is not a JPEG image.');
    const size = jpegSize(bytes);
    if (!size || Math.min(size.width, size.height) < 64)
      throw new AppError(422, 'INVALID_IMAGE', 'That photo is too small. Use one at least 64 pixels wide.');
    if (hasExif(bytes))
      throw new AppError(
        422,
        'INVALID_IMAGE',
        'That photo still has camera data in it. Upload it through the website, which removes it.',
      );
    const etag = createHash('sha256').update(bytes).digest('hex');
    await Photo.findOneAndUpdate(
      { userId: user._id },
      { data: bytes, contentType: 'image/jpeg', etag },
      { upsert: true },
    );
    const updated = await User.findByIdAndUpdate(user._id, { photoEtag: etag }, { returnDocument: 'after' });
    res.json({ user: toUser(updated as UserDoc, await companyOf(user)) });
  });

  router.delete('/me/photo', async (req, res) => {
    const user = requireUser(req);
    await Photo.deleteOne({ userId: user._id });
    const updated = await User.findByIdAndUpdate(user._id, { photoEtag: null }, { returnDocument: 'after' });
    res.json({ user: toUser(updated as UserDoc, await companyOf(user)) });
  });

  router.get('/users/:id/photo', async (req, res) => {
    const viewer = requireActive(req);
    const target = await User.findOne({ _id: objectId(req.params.id), companyId: viewer.companyId });
    const self = target && String(target._id) === String(viewer._id);
    // Someone else's photo only while they are active and have chosen to show it; otherwise it does not exist.
    if (!target || !target.photoEtag || (!self && (target.status !== 'ACTIVE' || target.profile?.showPhoto === false)))
      throw notFound();
    const photo = await Photo.findOne({ userId: target._id });
    if (!photo) throw notFound();
    res.set({ 'Content-Type': photo.contentType, 'Cache-Control': 'private, max-age=86400', ETag: `"${photo.etag}"` });
    if (req.get('if-none-match') === `"${photo.etag}"`) return res.status(304).end();
    res.send(photo.data);
  });

  /**
   * Schedules deletion after a grace period. Every browser is signed out and everything ahead is cancelled now; signing
   * in again before the date offers "Keep my account". After the date the account and its data are removed.
   */
  router.post('/me/delete', async (req, res) => {
    const user = requireUser(req);
    const { password } = parse(z.object({ password: z.string().max(200) }), req.body);
    if (!(await verifyPassword(password, user.passwordHash))) {
      throw new AppError(403, 'INVALID_CREDENTIALS', 'That password is not correct.', [
        { field: 'password', message: 'That password is not correct.' },
      ]);
    }
    const when = new Date(Date.now() + config.deletionGraceDays * 86_400_000);
    await endParticipation(user._id, 'The driver closed their account.');
    await User.updateOne({ _id: user._id }, { status: 'DELETION_PENDING', deletionScheduledFor: when });
    await Session.deleteMany({ userId: user._id });
    res.clearCookie(SESSION_COOKIE, cookieOptions(config));
    res.status(202).json({ deletionScheduledFor: when.toISOString() });
  });

  router.post('/me/keep', async (req, res) => {
    const user = requireUser(req);
    if (user.status !== 'DELETION_PENDING')
      throw new AppError(409, 'INVALID_STATE', 'Your account is not scheduled for deletion.');
    const updated = await User.findByIdAndUpdate(
      user._id,
      { status: user.companyApproved ? 'ACTIVE' : 'PENDING_APPROVAL', deletionScheduledFor: null },
      { returnDocument: 'after' },
    );
    res.json({ user: toUser(updated as UserDoc, await companyOf(user)) });
  });

  // ---------- Company ----------

  router.get('/company', async (req, res) => {
    res.json(toCompany(await companyOf(requireActive(req))));
  });

  // ---------- Vehicles ----------

  const vehicleFields = z.object({
    make: text(40).optional(),
    model: text(40).optional(),
    color: text(30).nullable().optional(),
    registrationNumber: text(20).optional(),
    passengerCapacity: z.number().int().optional(),
  });

  function checkVehicle(input: z.infer<typeof vehicleFields>, category: 'CAR' | 'TWO_WHEELER'): FieldError[] {
    const f: FieldError[] = [];
    if (input.make !== undefined && (collapse(input.make).length < 2 || collapse(input.make).length > 40))
      f.push({ field: 'make', message: 'Enter the make, for example Maruti Suzuki.' });
    if (input.model !== undefined && (collapse(input.model).length < 1 || collapse(input.model).length > 40))
      f.push({ field: 'model', message: 'Enter the model, for example Swift.' });
    if (input.color && collapse(input.color).length > 30)
      f.push({ field: 'color', message: 'Keep this to 30 characters or fewer.' });
    if (input.registrationNumber !== undefined && !isValidPlate(normalizePlate(input.registrationNumber))) {
      f.push({
        field: 'registrationNumber',
        message: 'Enter a valid Indian registration number, for example KA01AB1234.',
      });
    }
    const n = input.passengerCapacity;
    if (n !== undefined && category === 'TWO_WHEELER' && n !== 1)
      f.push({ field: 'passengerCapacity', message: 'A two-wheeler carries exactly one pillion rider.' });
    if (n !== undefined && category === 'CAR' && (n < 1 || n > CAR_MAX_PASSENGERS)) {
      f.push({
        field: 'passengerCapacity',
        message: `A car can carry 1 to ${CAR_MAX_PASSENGERS} passengers besides the driver.`,
      });
    }
    return f;
  }

  const plateTaken = () =>
    conflict('VEHICLE_EXISTS', 'You have already added a vehicle with this registration number.', [
      { field: 'registrationNumber', message: 'You have already added a vehicle with this registration number.' },
    ]);
  const inUse = (vehicleId: Types.ObjectId) =>
    Ride.exists({ vehicleId, status: 'OPEN', departureAt: { $gt: new Date() } });

  router.get('/vehicles', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const rows = await Vehicle.find({ ownerId: user._id, companyId: user.companyId })
      .sort({ createdAt: 1 })
      .lean<VehicleDoc[]>();
    res.json(rows.map((v) => toVehicle(v, company)));
  });

  router.post('/vehicles', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const body = parse(
      vehicleFields
        .extend({
          category: z.enum(['CAR', 'TWO_WHEELER']),
          make: text(40),
          model: text(40),
          registrationNumber: text(20),
          passengerCapacity: z.number().int(),
          acceptSafetyRules: z.boolean(),
        })
        .strict(),
      req.body,
    );
    if (body.category === 'TWO_WHEELER' && !company.policy?.allowTwoWheelers) {
      throw new AppError(403, 'TWO_WHEELERS_NOT_ENABLED', "Bike pooling isn't enabled for your company yet.");
    }
    const fields = checkVehicle(body, body.category);
    if (!body.acceptSafetyRules)
      fields.push({ field: 'acceptSafetyRules', message: 'Accept the safety rules to add a vehicle.' });
    if (fields.length) throw invalid(fields);
    if ((await Vehicle.countDocuments({ ownerId: user._id })) >= MAX_VEHICLES) {
      throw conflict('VEHICLE_LIMIT_REACHED', `You can add up to ${MAX_VEHICLES} vehicles. Remove one to add another.`);
    }
    try {
      const v = await Vehicle.create({
        companyId: user.companyId,
        ownerId: user._id,
        category: body.category,
        make: collapse(body.make),
        model: collapse(body.model),
        color: body.color && collapse(body.color) ? collapse(body.color) : null,
        registrationNumber: normalizePlate(body.registrationNumber),
        passengerCapacity: body.category === 'TWO_WHEELER' ? 1 : body.passengerCapacity,
        rulesAcceptedAt: new Date(),
        rulesVersion: VEHICLE_RULES_VERSION,
      });
      res.status(201).json(toVehicle(v.toObject() as VehicleDoc, company));
    } catch (e) {
      if (isDuplicate(e)) throw plateTaken();
      throw e;
    }
  });

  router.patch('/vehicles/:id', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const v = await Vehicle.findOne({ _id: objectId(req.params.id), ownerId: user._id });
    if (!v) throw notFound('Vehicle not found.');
    const body = parse(vehicleFields.strict(), req.body);
    const fields = checkVehicle(body, v.category);
    if (fields.length) throw invalid(fields);
    const next = {
      make: body.make !== undefined ? collapse(body.make) : v.make,
      model: body.model !== undefined ? collapse(body.model) : v.model,
      registrationNumber:
        body.registrationNumber !== undefined ? normalizePlate(body.registrationNumber) : v.registrationNumber,
      passengerCapacity: body.passengerCapacity ?? v.passengerCapacity,
    };
    const identityChanged =
      next.make !== v.make ||
      next.model !== v.model ||
      next.registrationNumber !== v.registrationNumber ||
      next.passengerCapacity !== v.passengerCapacity;
    if (identityChanged && (await inUse(v._id))) {
      throw conflict(
        'VEHICLE_IN_USE',
        'This vehicle is part of upcoming rides, so only its colour can change until they are over.',
      );
    }
    Object.assign(v, next);
    if (body.color !== undefined) v.color = body.color && collapse(body.color) ? collapse(body.color) : null;
    if (identityChanged && v.verificationStatus !== 'SELF_DECLARED') {
      // A review applies to the vehicle as it was reviewed.
      v.verificationStatus = 'SELF_DECLARED';
      v.verificationNote = null;
      // The documents were checked for the old details: they must be checked again.
      v.documentsCheckedAt = null;
      v.documentsCheckedById = null;
      v.insuranceValidUntil = null;
    }
    try {
      await v.save();
    } catch (e) {
      if (isDuplicate(e)) throw plateTaken();
      throw e;
    }
    res.json(toVehicle(v.toObject() as VehicleDoc, company));
  });

  router.delete('/vehicles/:id', async (req, res) => {
    const user = requireActive(req);
    const v = await Vehicle.findOne({ _id: objectId(req.params.id), ownerId: user._id });
    if (!v) throw notFound('Vehicle not found.');
    if (await inUse(v._id))
      throw conflict('VEHICLE_IN_USE', 'This vehicle is part of upcoming rides. Cancel them first, then remove it.');
    await Vehicle.deleteOne({ _id: v._id });
    await Ride.updateMany({ vehicleId: v._id }, { vehicleId: null });
    res.status(204).end();
  });

  // ---------- Commute ----------

  const directionParam = (raw: unknown) => {
    const d = typeof raw === 'string' ? raw.toUpperCase() : '';
    if (d !== 'MORNING' && d !== 'EVENING') throw notFound();
    return d as 'MORNING' | 'EVENING';
  };

  router.get('/commute', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const rows = await Commute.find({ userId: user._id }).lean<CommuteDoc[]>();
    rows.sort((a, b) => (a.direction === b.direction ? 0 : a.direction === 'MORNING' ? -1 : 1));
    res.json(rows.map((r) => toCommute(r, company)));
  });

  router.put('/commute/:direction', async (req, res) => {
    const user = requireActive(req);
    const company = await companyOf(user);
    const direction = directionParam(req.params.direction);
    const body = parse(
      z
        .object({
          officeId: z.string(),
          zoneId: z.string(),
          startMin: z.number().int().min(0).max(1439),
          endMin: z.number().int().min(0).max(1439),
          weekdays: z.array(z.number().int().min(1).max(7)).max(7),
          vehiclePreference: z.enum(['ANY', 'CAR', 'TWO_WHEELER']),
          maxDetourMin: z.number().int().min(0, 'Choose 0 to 30 minutes.').max(30, 'Choose 0 to 30 minutes.'),
        })
        .strict(),
      req.body,
    );
    const fields: FieldError[] = [];
    const office = findActiveOffice(company, body.officeId);
    const zone = findActiveZone(company, body.zoneId);
    if (!office) fields.push({ field: 'officeId', message: "Choose one of your company's offices." });
    if (!zone) fields.push({ field: 'zoneId', message: 'Choose your area.' });
    const w = windowError(body.startMin, body.endMin);
    if (w) fields.push({ field: 'window', message: w });
    const days = [...new Set(body.weekdays)].sort((a, b) => a - b);
    if (!days.length) fields.push({ field: 'weekdays', message: 'Pick at least one day.' });
    if (body.vehiclePreference === 'TWO_WHEELER' && !company.policy?.allowTwoWheelers) {
      fields.push({ field: 'vehiclePreference', message: "Bike pooling isn't enabled for your company yet." });
    }
    if (fields.length) throw invalid(fields);
    const row = await Commute.findOneAndUpdate(
      { userId: user._id, direction },
      {
        $set: {
          companyId: user.companyId,
          officeId: office!._id,
          zoneId: zone!._id,
          startMin: body.startMin,
          endMin: body.endMin,
          weekdays: days,
          vehiclePreference: body.vehiclePreference,
          maxDetourMin: body.maxDetourMin,
        },
        $setOnInsert: { paused: false },
      },
      { upsert: true, returnDocument: 'after' },
    ).lean<CommuteDoc>();
    res.json(toCommute(row!, company));
  });

  router.patch('/commute/:direction', async (req, res) => {
    const user = requireActive(req);
    const direction = directionParam(req.params.direction);
    const { paused } = parse(z.object({ paused: z.boolean() }).strict(), req.body);
    const row = await Commute.findOneAndUpdate(
      { userId: user._id, direction },
      { paused },
      { returnDocument: 'after' },
    ).lean<CommuteDoc>();
    if (!row) throw notFound(`You have not set up a ${direction.toLowerCase()} commute.`);
    res.json(toCommute(row, await companyOf(user)));
  });

  router.delete('/commute/:direction', async (req, res) => {
    const user = requireActive(req);
    const direction = directionParam(req.params.direction);
    const { deletedCount } = await Commute.deleteOne({ userId: user._id, direction });
    if (!deletedCount) throw notFound(`You have not set up a ${direction.toLowerCase()} commute.`);
    res.status(204).end();
  });

  return router;
}
