import { Router } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';
import {
  AuditLog,
  Booking,
  Company,
  Report,
  Ride,
  Schedule,
  Session,
  User,
  Vehicle,
  isDuplicate,
  type CompanyDoc,
  type UserDoc,
  type VehicleDoc,
} from '../db/models.js';
import { objectId, parse, requireAdmin, requirePlatformAdmin } from '../http.js';
import { AppError, conflict, invalid, notFound, type FieldError } from '../lib/errors.js';
import { collapse, distanceKm, maskPlate } from '../lib/rules.js';
import type { Mailer } from '../mail.js';
import { audit, cancelRides, endParticipation, notify } from '../services.js';
import { findOffice, findZone } from '../views.js';

/** Statistics about places are shown only when at least this many different people are behind them. */
export const MIN_GROUP_SIZE = 5;
const PAGE = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const place = z.object({
  name: z.string().transform(collapse).pipe(z.string().min(2, 'Enter a name.').max(60)),
  lat: z.number().min(6, 'That is not in India.').max(37.5, 'That is not in India.'),
  lng: z.number().min(68, 'That is not in India.').max(97.5, 'That is not in India.'),
});

/** What an admin may see about a person: never phone numbers, emergency contacts, home areas or trips. */
function personRow(u: UserDoc) {
  return {
    id: String(u._id),
    name: u.profile?.fullName ?? null,
    email: u.email,
    designation: u.profile?.designation ?? null,
    role: u.role ?? 'EMPLOYEE',
    status: u.status,
    emailVerified: u.emailVerified,
    suspensionReason: u.suspensionReason ?? null,
    joinedAt: (u as unknown as { createdAt: Date }).createdAt.toISOString(),
  };
}

function adminCompany(c: CompanyDoc) {
  return {
    id: String(c._id),
    name: c.name,
    status: c.status,
    domains: c.domains,
    verificationPolicy: c.verificationPolicy,
    policy: {
      allowTwoWheelers: !!c.policy?.allowTwoWheelers,
      requireVehicleVerification: !!c.policy?.requireVehicleVerification,
    },
    offices: c.offices.map((o) => ({
      id: String(o._id),
      name: o.name,
      address: o.address ?? null,
      lat: o.lat,
      lng: o.lng,
      isActive: o.isActive !== false,
    })),
    zones: c.zones.map((z) => ({
      id: String(z._id),
      name: z.name,
      lat: z.lat,
      lng: z.lng,
      isActive: z.isActive !== false,
    })),
  };
}

export function adminRoutes(mailer: Mailer): Router {
  const router = Router();

  const company = async (companyId: Types.ObjectId) => {
    const c = await Company.findById(companyId).lean<CompanyDoc>();
    if (!c) throw notFound('Company not found.');
    return c;
  };
  const personInCompany = async (rawId: unknown, companyId: Types.ObjectId) => {
    const u = await User.findOne({ _id: objectId(rawId), companyId });
    if (!u) throw notFound('Person not found.');
    return u;
  };

  // ---------- Overview and statistics ----------

  router.get('/admin/overview', async (req, res) => {
    const { companyId } = requireAdmin(req);
    const c = await company(companyId);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const now = new Date();
    const [byStatus, vehiclesToReview, openReports, ridesOffered, rides] = await Promise.all([
      User.aggregate<{ _id: string; n: number }>([
        { $match: { companyId } },
        { $group: { _id: '$status', n: { $sum: 1 } } },
      ]),
      Vehicle.countDocuments({ companyId, verificationStatus: 'SELF_DECLARED' }),
      Report.countDocuments({ companyId, status: { $ne: 'RESOLVED' } }),
      Ride.countDocuments({ companyId, departureAt: { $gte: since, $lte: now } }),
      Ride.find({ companyId, status: 'OPEN', departureAt: { $gte: since, $lte: now } }, { _id: 1, officeId: 1 }).lean(),
    ]);
    const shared = await Booking.find(
      { rideId: { $in: rides.map((r) => r._id) }, status: 'CONFIRMED' },
      { passengerId: 1, zoneId: 1, rideId: 1 },
    ).lean();
    const officeOf = new Map(rides.map((r) => [String(r._id), r.officeId]));
    let km = 0;
    for (const b of shared) {
      const zone = findZone(c, b.zoneId);
      const office = findOffice(c, officeOf.get(String(b.rideId))!);
      if (zone && office) km += distanceKm(zone, office) * 1.35;
    }
    // Per-area use, only where enough different people are involved that nobody can be singled out.
    const perZone = new Map<string, Set<string>>();
    for (const b of shared) {
      const key = String(b.zoneId);
      if (!perZone.has(key)) perZone.set(key, new Set());
      perZone.get(key)!.add(String(b.passengerId));
    }
    const areas = [...perZone.entries()]
      .filter(([, people]) => people.size >= MIN_GROUP_SIZE)
      .map(([zoneId, people]) => ({ area: findZone(c, zoneId)?.name ?? 'Area', riders: people.size }))
      .sort((a, b) => b.riders - a.riders);
    const statuses = Object.fromEntries(byStatus.map((s) => [s._id, s.n]));
    res.json({
      company: { id: String(c._id), name: c.name },
      people: {
        active: statuses.ACTIVE ?? 0,
        waitingForApproval: statuses.PENDING_APPROVAL ?? 0,
        suspended: statuses.SUSPENDED ?? 0,
      },
      vehiclesToReview,
      openReports,
      last30Days: {
        ridesOffered,
        seatsShared: shared.length,
        // Rough: road distance ~1.35 x straight line; 0.12 kg CO2 per car-km avoided. An estimate, labelled as such.
        carKmAvoided: Math.round(km),
        co2KgAvoided: Math.round(km * 0.12),
      },
      areas,
      areasNote: `Areas appear only when at least ${MIN_GROUP_SIZE} different people rode from them, so no one can be identified.`,
    });
  });

  // ---------- People ----------

  router.get('/admin/people', async (req, res) => {
    const { companyId } = requireAdmin(req);
    const q = parse(
      PAGE.extend({
        status: z.enum(['PENDING_EMAIL', 'PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DELETION_PENDING']).optional(),
        search: z.string().max(80).optional(),
      }),
      req.query,
    );
    const filter: Record<string, unknown> = { companyId };
    if (q.status) filter.status = q.status;
    if (q.search?.trim()) {
      const re = new RegExp(escapeRegex(q.search.trim()), 'i');
      filter.$or = [{ email: re }, { 'profile.fullName': re }];
    }
    const [items, total] = await Promise.all([
      User.find(filter)
        .sort({ createdAt: -1 })
        .skip((q.page - 1) * q.pageSize)
        .limit(q.pageSize)
        .lean<UserDoc[]>(),
      User.countDocuments(filter),
    ]);
    res.json({ items: items.map(personRow), page: q.page, pageSize: q.pageSize, total });
  });

  router.post('/admin/people/:id/approve', async (req, res) => {
    const { user: admin, companyId } = requireAdmin(req);
    const u = await personInCompany(req.params.id, companyId);
    if (u.status !== 'PENDING_APPROVAL')
      throw new AppError(409, 'INVALID_STATE', 'Only people waiting for approval can be approved.');
    u.status = 'ACTIVE';
    u.companyApproved = true;
    await u.save();
    await audit({
      actorId: admin._id,
      companyId,
      action: 'USER_APPROVED',
      targetType: 'user',
      targetId: String(u._id),
    });
    const c = await company(companyId);
    await notify(
      u._id,
      {
        type: 'APPROVED',
        title: `You're approved by ${c.name}`,
        body: 'You can now find and offer rides on CommuteX.',
        link: '/app',
      },
      mailer,
    );
    res.json(personRow(u as UserDoc));
  });

  router.post('/admin/people/:id/suspend', async (req, res) => {
    const { user: admin, companyId } = requireAdmin(req);
    const { reason } = parse(
      z
        .object({ reason: z.string().transform(collapse).pipe(z.string().min(3, 'Give a short reason.').max(300)) })
        .strict(),
      req.body,
    );
    const u = await personInCompany(req.params.id, companyId);
    if (String(u._id) === String(admin._id)) throw new AppError(409, 'INVALID_STATE', 'You cannot suspend yourself.');
    if (u.role === 'PLATFORM_ADMIN' && admin.role !== 'PLATFORM_ADMIN')
      throw new AppError(403, 'FORBIDDEN', 'Only a platform admin can do that.');
    if (u.status === 'SUSPENDED') throw new AppError(409, 'INVALID_STATE', 'This person is already suspended.');
    u.status = 'SUSPENDED';
    u.suspensionReason = reason;
    await u.save();
    // Takes effect at once: every session ends and every ride ahead is cancelled.
    await Session.deleteMany({ userId: u._id });
    await endParticipation(u._id, 'The driver is no longer available.', mailer);
    await audit({
      actorId: admin._id,
      companyId,
      action: 'USER_SUSPENDED',
      targetType: 'user',
      targetId: String(u._id),
      reason,
    });
    await mailer.send(
      u.email,
      'Your CommuteX account was suspended',
      `Your company suspended your CommuteX account. Reason: ${reason}\n\nContact your company admin if you think this is a mistake.`,
    );
    res.json(personRow(u as UserDoc));
  });

  router.post('/admin/people/:id/reinstate', async (req, res) => {
    const { user: admin, companyId } = requireAdmin(req);
    const u = await personInCompany(req.params.id, companyId);
    if (u.status !== 'SUSPENDED') throw new AppError(409, 'INVALID_STATE', 'Only suspended people can be reinstated.');
    // Back to the furthest step they had reached; reinstating never grants an approval that was not given.
    u.status = !u.emailVerified ? 'PENDING_EMAIL' : u.companyApproved ? 'ACTIVE' : 'PENDING_APPROVAL';
    u.suspensionReason = null;
    await u.save();
    await audit({
      actorId: admin._id,
      companyId,
      action: 'USER_REINSTATED',
      targetType: 'user',
      targetId: String(u._id),
    });
    res.json(personRow(u as UserDoc));
  });

  router.post('/admin/people/:id/role', async (req, res) => {
    const { user: admin, companyId } = requireAdmin(req);
    const { role } = parse(z.object({ role: z.enum(['EMPLOYEE', 'COMPANY_ADMIN']) }).strict(), req.body);
    const u = await personInCompany(req.params.id, companyId);
    if (String(u._id) === String(admin._id))
      throw new AppError(409, 'INVALID_STATE', 'You cannot change your own role.');
    if (u.role === 'PLATFORM_ADMIN') throw new AppError(403, 'FORBIDDEN', 'Platform admins are managed separately.');
    if (u.status !== 'ACTIVE') throw new AppError(409, 'INVALID_STATE', 'Only active members can be made admins.');
    u.role = role;
    await u.save();
    await audit({
      actorId: admin._id,
      companyId,
      action: role === 'COMPANY_ADMIN' ? 'ADMIN_GRANTED' : 'ADMIN_REVOKED',
      targetType: 'user',
      targetId: String(u._id),
    });
    res.json(personRow(u as UserDoc));
  });

  // ---------- Vehicles ----------

  router.get('/admin/vehicles', async (req, res) => {
    const { companyId } = requireAdmin(req);
    const q = parse(PAGE.extend({ status: z.enum(['SELF_DECLARED', 'VERIFIED', 'REJECTED']).optional() }), req.query);
    const filter: Record<string, unknown> = { companyId };
    if (q.status) filter.verificationStatus = q.status;
    const [items, total] = await Promise.all([
      Vehicle.find(filter)
        .sort({ createdAt: -1 })
        .skip((q.page - 1) * q.pageSize)
        .limit(q.pageSize)
        .lean<VehicleDoc[]>(),
      Vehicle.countDocuments(filter),
    ]);
    const owners = new Map(
      (await User.find({ _id: { $in: items.map((v) => v.ownerId) } }, { email: 1, profile: 1 }).lean()).map((u) => [
        String(u._id),
        u,
      ]),
    );
    res.json({
      items: items.map((v) => ({
        id: String(v._id),
        category: v.category,
        make: v.make,
        model: v.model,
        color: v.color,
        // Lists show only the last four characters. The full number is one audited click away.
        registrationMasked: maskPlate(v.registrationNumber),
        passengerCapacity: v.passengerCapacity,
        status: v.verificationStatus,
        note: v.verificationNote,
        documentsCheckedAt: v.documentsCheckedAt ? v.documentsCheckedAt.toISOString() : null,
        insuranceValidUntil: v.insuranceValidUntil
          ? new Date(v.insuranceValidUntil.getTime() + 330 * 60_000).toISOString().slice(0, 10)
          : null,
        owner: {
          id: String(v.ownerId),
          name: owners.get(String(v.ownerId))?.profile?.fullName ?? null,
          email: owners.get(String(v.ownerId))?.email ?? '',
        },
      })),
      page: q.page,
      pageSize: q.pageSize,
      total,
    });
  });

  router.get('/admin/vehicles/:id/registration', async (req, res) => {
    const { user: admin, companyId } = requireAdmin(req);
    const v = await Vehicle.findOne({ _id: objectId(req.params.id), companyId }).lean<VehicleDoc>();
    if (!v) throw notFound('Vehicle not found.');
    await audit({
      actorId: admin._id,
      companyId,
      action: 'VEHICLE_REGISTRATION_VIEWED',
      targetType: 'vehicle',
      targetId: String(v._id),
    });
    res.json({ registrationNumber: v.registrationNumber });
  });

  async function review(req: Parameters<Parameters<typeof router.post>[1]>[0], status: 'VERIFIED' | 'REJECTED') {
    const { user: admin, companyId } = requireAdmin(req);
    const { note, documentsChecked, insuranceValidUntil } = parse(
      z
        .object({
          note: z.string().transform(collapse).pipe(z.string().max(300)).nullable().optional(),
          documentsChecked: z.boolean().optional(),
          insuranceValidUntil: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-03-31.')
            .optional(),
        })
        .strict(),
      req.body ?? {},
    );
    if (status === 'REJECTED' && !note)
      throw invalid([{ field: 'note', message: 'Say why, so the owner can fix it.' }]);
    const set: Record<string, unknown> = { verificationStatus: status, verificationNote: note || null };
    if (status === 'VERIFIED') {
      // Verifying means the admin looked at the driver's licence, the registration certificate and the insurance.
      const problems: FieldError[] = [];
      if (documentsChecked !== true)
        problems.push({
          field: 'documentsChecked',
          message: "Confirm you checked the driver's licence, the registration certificate and the insurance.",
        });
      const until = insuranceValidUntil ? new Date(`${insuranceValidUntil}T00:00:00+05:30`) : null;
      const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
      if (!until || Number.isNaN(until.getTime()))
        problems.push({ field: 'insuranceValidUntil', message: 'Enter the last day the insurance is valid.' });
      else if (insuranceValidUntil! < today)
        problems.push({ field: 'insuranceValidUntil', message: 'That date has passed: the insurance has expired.' });
      else if (until.getTime() - Date.now() > 3 * 366 * 86_400_000)
        problems.push({ field: 'insuranceValidUntil', message: 'That is more than three years away. Check the date.' });
      if (problems.length) throw invalid(problems);
      set.documentsCheckedAt = new Date();
      set.documentsCheckedById = admin._id;
      set.insuranceValidUntil = until;
    } else {
      set.documentsCheckedAt = null;
      set.documentsCheckedById = null;
      set.insuranceValidUntil = null;
    }
    const v = await Vehicle.findOneAndUpdate({ _id: objectId(req.params.id), companyId }, set, {
      returnDocument: 'after',
    }).lean<VehicleDoc>();
    if (!v) throw notFound('Vehicle not found.');
    if (status === 'REJECTED') {
      // A vehicle the company could not verify must not carry anyone: cancel its rides ahead and pause its weekly rides.
      await cancelRides({ vehicleId: v._id }, 'The company could not verify the vehicle for this ride.', mailer);
      await Schedule.updateMany({ vehicleId: v._id }, { active: false });
    }
    await audit({
      actorId: admin._id,
      companyId,
      action: status === 'VERIFIED' ? 'VEHICLE_VERIFIED' : 'VEHICLE_REJECTED',
      targetType: 'vehicle',
      targetId: String(v._id),
      reason: note ?? null,
    });
    await notify(
      v.ownerId,
      status === 'VERIFIED'
        ? {
            type: 'VEHICLE_VERIFIED',
            title: 'Your vehicle was verified',
            body: `Your company verified your ${v.make} ${v.model}.`,
            link: '/app/vehicles',
          }
        : {
            type: 'VEHICLE_REJECTED',
            title: 'Your vehicle needs attention',
            body: `Your company could not verify your ${v.make} ${v.model}: ${note}`,
            link: '/app/vehicles',
          },
      mailer,
    );
    return v;
  }

  router.post('/admin/vehicles/:id/verify', async (req, res) => {
    const v = await review(req, 'VERIFIED');
    res.json({ id: String(v._id), status: v.verificationStatus });
  });
  router.post('/admin/vehicles/:id/reject', async (req, res) => {
    const v = await review(req, 'REJECTED');
    res.json({ id: String(v._id), status: v.verificationStatus });
  });

  // ---------- Company settings and places ----------

  router.get('/admin/company', async (req, res) => {
    res.json(adminCompany(await company(requireAdmin(req).companyId)));
  });

  router.patch('/admin/company', async (req, res) => {
    const { user: admin, companyId } = requireAdmin(req);
    const body = parse(
      z
        .object({
          name: z.string().transform(collapse).pipe(z.string().min(2).max(80)).optional(),
          verificationPolicy: z.enum(['DOMAIN_EMAIL', 'ADMIN_APPROVAL']).optional(),
          allowTwoWheelers: z.boolean().optional(),
          requireVehicleVerification: z.boolean().optional(),
        })
        .strict(),
      req.body,
    );
    const set: Record<string, unknown> = {};
    if (body.name) set.name = body.name;
    if (body.verificationPolicy) set.verificationPolicy = body.verificationPolicy;
    if (body.allowTwoWheelers !== undefined) set['policy.allowTwoWheelers'] = body.allowTwoWheelers;
    if (body.requireVehicleVerification !== undefined)
      set['policy.requireVehicleVerification'] = body.requireVehicleVerification;
    const c = await Company.findByIdAndUpdate(companyId, { $set: set }, { returnDocument: 'after' }).lean<CompanyDoc>();
    await audit({
      actorId: admin._id,
      companyId,
      action: 'COMPANY_SETTINGS_CHANGED',
      targetType: 'company',
      targetId: String(companyId),
      reason: JSON.stringify(body),
    });
    res.json(adminCompany(c!));
  });

  for (const kind of ['offices', 'zones'] as const) {
    const schema = kind === 'offices' ? place.extend({ address: z.string().max(200).nullable().optional() }) : place;
    router.post(`/admin/${kind}`, async (req, res) => {
      const { user: admin, companyId } = requireAdmin(req);
      const body = parse(schema.strict(), req.body);
      const c = await company(companyId);
      if ((c[kind] as { name: string }[]).some((p) => p.name.toLowerCase() === body.name.toLowerCase())) {
        throw invalid([{ field: 'name', message: 'There is already a place with this name.' }]);
      }
      const updated = await Company.findByIdAndUpdate(
        companyId,
        { $push: { [kind]: body } },
        { returnDocument: 'after' },
      ).lean<CompanyDoc>();
      await audit({
        actorId: admin._id,
        companyId,
        action: `${kind === 'offices' ? 'OFFICE' : 'ZONE'}_ADDED`,
        targetType: kind,
        reason: body.name,
      });
      res.status(201).json(adminCompany(updated!));
    });
    router.patch(`/admin/${kind}/:id`, async (req, res) => {
      const { user: admin, companyId } = requireAdmin(req);
      const body = parse(schema.partial().extend({ isActive: z.boolean().optional() }).strict(), req.body);
      const set: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(body)) set[`${kind}.$.${k}`] = v;
      const updated = await Company.findOneAndUpdate(
        { _id: companyId, [`${kind}._id`]: objectId(req.params.id) },
        { $set: set },
        { returnDocument: 'after' },
      ).lean<CompanyDoc>();
      if (!updated) throw notFound('Place not found.');
      await audit({
        actorId: admin._id,
        companyId,
        action: `${kind === 'offices' ? 'OFFICE' : 'ZONE'}_CHANGED`,
        targetType: kind,
        targetId: String(req.params.id),
        reason: JSON.stringify(body),
      });
      res.json(adminCompany(updated));
    });
  }

  // ---------- Safety reports ----------

  router.get('/admin/reports', async (req, res) => {
    const { companyId } = requireAdmin(req);
    const q = parse(PAGE.extend({ status: z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED']).optional() }), req.query);
    const filter: Record<string, unknown> = { companyId };
    if (q.status) filter.status = q.status;
    const [items, total] = await Promise.all([
      Report.find(filter)
        .sort({ createdAt: -1 })
        .skip((q.page - 1) * q.pageSize)
        .limit(q.pageSize)
        .lean(),
      Report.countDocuments(filter),
    ]);
    const ids = items.flatMap((r) => [r.reporterId, r.subjectUserId].filter(Boolean));
    const people = new Map(
      (await User.find({ _id: { $in: ids } }, { email: 1, profile: 1 }).lean()).map((u) => [String(u._id), u]),
    );
    const who = (id: unknown) =>
      id
        ? {
            id: String(id),
            name: people.get(String(id))?.profile?.fullName ?? null,
            email: people.get(String(id))?.email ?? null,
          }
        : null;
    res.json({
      items: items.map((r) => ({
        id: String(r._id),
        category: r.category,
        details: r.details,
        status: r.status,
        resolutionNote: r.resolutionNote,
        reporter: who(r.reporterId),
        subject: who(r.subjectUserId),
        rideId: r.rideId ? String(r.rideId) : null,
        createdAt: (r as unknown as { createdAt: Date }).createdAt.toISOString(),
      })),
      page: q.page,
      pageSize: q.pageSize,
      total,
    });
  });

  router.patch('/admin/reports/:id', async (req, res) => {
    const { user: admin, companyId } = requireAdmin(req);
    const body = parse(
      z
        .object({
          status: z.enum(['IN_REVIEW', 'RESOLVED']),
          resolutionNote: z.string().transform(collapse).pipe(z.string().max(500)).nullable().optional(),
        })
        .strict(),
      req.body,
    );
    if (body.status === 'RESOLVED' && !body.resolutionNote)
      throw invalid([{ field: 'resolutionNote', message: 'Say what was done.' }]);
    const r = await Report.findOneAndUpdate(
      { _id: objectId(req.params.id), companyId },
      {
        status: body.status,
        resolutionNote: body.resolutionNote ?? null,
        resolvedById: body.status === 'RESOLVED' ? admin._id : null,
      },
      { returnDocument: 'after' },
    ).lean();
    if (!r) throw notFound('Report not found.');
    await audit({
      actorId: admin._id,
      companyId,
      action: `REPORT_${body.status}`,
      targetType: 'report',
      targetId: String(r._id),
      reason: body.resolutionNote ?? null,
    });
    if (body.status === 'RESOLVED') {
      await notify(r.reporterId, {
        type: 'REPORT_RESOLVED',
        title: 'Your report was reviewed',
        body: body.resolutionNote!,
        link: '/app/safety',
      });
    }
    res.json({ id: String(r._id), status: r.status });
  });

  // ---------- Audit log ----------

  router.get('/admin/audit', async (req, res) => {
    const { companyId } = requireAdmin(req);
    const q = parse(PAGE, req.query);
    const [items, total] = await Promise.all([
      AuditLog.find({ companyId })
        .sort({ createdAt: -1 })
        .skip((q.page - 1) * q.pageSize)
        .limit(q.pageSize)
        .lean(),
      AuditLog.countDocuments({ companyId }),
    ]);
    const actors = new Map(
      (await User.find({ _id: { $in: items.map((a) => a.actorId) } }, { email: 1 }).lean()).map((u) => [
        String(u._id),
        u.email,
      ]),
    );
    res.json({
      items: items.map((a) => ({
        id: String(a._id),
        action: a.action,
        actor: a.actorId ? (actors.get(String(a.actorId)) ?? 'Former admin') : 'Operator (command line)',
        targetType: a.targetType,
        targetId: a.targetId,
        reason: a.reason,
        createdAt: a.createdAt.toISOString(),
      })),
      page: q.page,
      pageSize: q.pageSize,
      total,
    });
  });

  // ---------- Platform: companies ----------

  router.get('/platform/companies', async (req, res) => {
    requirePlatformAdmin(req);
    const rows = await Company.find().sort({ name: 1 }).lean<CompanyDoc[]>();
    const counts = new Map(
      (
        await User.aggregate<{ _id: Types.ObjectId; n: number }>([
          { $match: { status: 'ACTIVE' } },
          { $group: { _id: '$companyId', n: { $sum: 1 } } },
        ])
      ).map((c) => [String(c._id), c.n]),
    );
    res.json(
      rows.map((c) => ({
        id: String(c._id),
        name: c.name,
        status: c.status,
        domains: c.domains,
        verificationPolicy: c.verificationPolicy,
        activeMembers: counts.get(String(c._id)) ?? 0,
      })),
    );
  });

  router.post('/platform/companies', async (req, res) => {
    const admin = requirePlatformAdmin(req);
    const body = parse(
      z
        .object({
          name: z.string().transform(collapse).pipe(z.string().min(2).max(80)),
          domain: z
            .string()
            .transform((s) => s.trim().toLowerCase())
            .pipe(z.string().regex(/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Enter a domain like acme.com.')),
          verificationPolicy: z.enum(['DOMAIN_EMAIL', 'ADMIN_APPROVAL']).default('ADMIN_APPROVAL'),
        })
        .strict(),
      req.body,
    );
    try {
      const c = await Company.create({
        name: body.name,
        domains: [body.domain],
        verificationPolicy: body.verificationPolicy,
      });
      await audit({
        actorId: admin._id,
        companyId: c._id,
        action: 'COMPANY_CREATED',
        targetType: 'company',
        targetId: String(c._id),
        reason: body.domain,
      });
      res.status(201).json(adminCompany(c.toObject() as CompanyDoc));
    } catch (e) {
      if (isDuplicate(e))
        throw conflict('CONFLICT', 'Another company already uses that domain.', [
          { field: 'domain', message: 'Another company already uses that domain.' },
        ]);
      throw e;
    }
  });

  router.patch('/platform/companies/:id', async (req, res) => {
    const admin = requirePlatformAdmin(req);
    const body = parse(
      z
        .object({
          status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
          addDomain: z
            .string()
            .transform((s) => s.trim().toLowerCase())
            .pipe(z.string().regex(/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Enter a domain like acme.com.'))
            .optional(),
          removeDomain: z.string().optional(),
        })
        .strict(),
      req.body,
    );
    const id = objectId(req.params.id);
    const update: Record<string, unknown> = {};
    if (body.status) update.$set = { status: body.status };
    if (body.addDomain) update.$addToSet = { domains: body.addDomain };
    if (body.removeDomain) update.$pull = { domains: body.removeDomain };
    try {
      const c = await Company.findByIdAndUpdate(id, update, { returnDocument: 'after' }).lean<CompanyDoc>();
      if (!c) throw notFound('Company not found.');
      if (body.status === 'SUSPENDED')
        await Session.deleteMany({
          userId: {
            $in: (await User.find({ companyId: id, role: { $ne: 'PLATFORM_ADMIN' } }, { _id: 1 }).lean()).map(
              (u) => u._id,
            ),
          },
        });
      await audit({
        actorId: admin._id,
        companyId: id,
        action: 'COMPANY_CHANGED',
        targetType: 'company',
        targetId: String(id),
        reason: JSON.stringify(body),
      });
      res.json(adminCompany(c));
    } catch (e) {
      if (isDuplicate(e)) throw conflict('CONFLICT', 'Another company already uses that domain.');
      throw e;
    }
  });

  /** Makes an existing, active member of a company its admin (the first admin of a new company is set up this way). */
  router.post('/platform/companies/:id/admins', async (req, res) => {
    const admin = requirePlatformAdmin(req);
    const { email } = parse(
      z.object({ email: z.string().transform((s) => s.trim().toLowerCase()) }).strict(),
      req.body,
    );
    const u = await User.findOne({ email, companyId: objectId(req.params.id), status: 'ACTIVE' });
    if (!u)
      throw notFound('No active member of that company has this email. They need to sign up (and be approved) first.');
    if (u.role !== 'PLATFORM_ADMIN') u.role = 'COMPANY_ADMIN';
    await u.save();
    await audit({
      actorId: admin._id,
      companyId: u.companyId,
      action: 'ADMIN_GRANTED',
      targetType: 'user',
      targetId: String(u._id),
    });
    res.json(personRow(u as UserDoc));
  });

  return router;
}
