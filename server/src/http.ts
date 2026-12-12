import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import type { Config } from './config.js';
import { Company, Session, User, type CompanyDoc, type UserDoc } from './db/models.js';
import { keyedHash } from './lib/crypto.js';
import { AppError, notFound } from './lib/errors.js';

export const SESSION_COOKIE = 'cx_session';

declare module 'express-serve-static-core' {
  interface Request {
    user?: UserDoc;
    sessionId?: string;
  }
}

/** Validates a request body or query; problems come back as field errors the website shows next to the field. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const fields = r.error.issues.map((i) => ({ field: i.path.join('.') || 'body', message: i.message }));
  throw new AppError(400, 'VALIDATION_FAILED', 'Some fields need attention.', fields);
}

/** A 24-hex-character MongoDB id, or a 404 (an id that cannot exist is reported like one that does not). */
export function objectId(raw: unknown): mongoose.Types.ObjectId {
  if (typeof raw !== 'string' || !mongoose.isValidObjectId(raw) || raw.length !== 24) throw notFound();
  return new mongoose.Types.ObjectId(raw);
}

/**
 * Cross-site request forgery guard. Changing requests must carry the X-Requested-With header the website sends; a page on
 * another site cannot add it without a CORS preflight, which this server never approves. The session cookie is also
 * SameSite=Lax.
 */
export function requireAppHeader(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('x-requested-with') === 'commutex') return next();
  next(new AppError(403, 'FORBIDDEN', 'This request must come from the CommuteX website.'));
}

/** Reads the session cookie, if any, and attaches the signed-in user. */
export function loadSession(config: Config) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || !token) return next();
    const session = await Session.findOne({ tokenHash: keyedHash(config.tokenSecret, token) });
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      res.clearCookie(SESSION_COOKIE, cookieOptions(config));
      return next();
    }
    const user = await User.findById(session.userId);
    // A suspended person's sessions are removed when suspended; this also covers one created in a race.
    if (!user || user.status === 'SUSPENDED') {
      await Session.deleteOne({ _id: session._id });
      res.clearCookie(SESSION_COOKIE, cookieOptions(config));
      return next();
    }
    req.user = user as UserDoc;
    req.sessionId = String(session._id);
    // Note use at most every few minutes, so busy pages do not write on every request.
    if (Date.now() - session.lastUsedAt.getTime() > 5 * 60_000) {
      await Session.updateOne({ _id: session._id }, { lastUsedAt: new Date() });
    }
    next();
  };
}

export function cookieOptions(config: Config) {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax' as const,
    path: '/',
  };
}

export function requireUser(req: Request): UserDoc {
  if (!req.user) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in again.');
  return req.user;
}

/** Feature routes are for active members only. */
export function requireActive(req: Request): UserDoc {
  const u = requireUser(req);
  if (u.status !== 'ACTIVE') throw new AppError(403, 'ACCOUNT_NOT_ACTIVE', 'Your account is not active.');
  return u;
}

/** Company admins act on their own company; platform admins may act on any (passing ?companyId=). */
export function requireAdmin(req: Request): { user: UserDoc; companyId: mongoose.Types.ObjectId } {
  const u = requireActive(req);
  if (u.role === 'COMPANY_ADMIN') return { user: u, companyId: u.companyId as mongoose.Types.ObjectId };
  if (u.role === 'PLATFORM_ADMIN') {
    const q = req.query.companyId;
    return {
      user: u,
      companyId:
        typeof q === 'string' && mongoose.isValidObjectId(q)
          ? new mongoose.Types.ObjectId(q)
          : (u.companyId as mongoose.Types.ObjectId),
    };
  }
  throw new AppError(403, 'FORBIDDEN', 'This is for company admins.');
}

export function requirePlatformAdmin(req: Request): UserDoc {
  const u = requireActive(req);
  if (u.role !== 'PLATFORM_ADMIN') throw new AppError(403, 'FORBIDDEN', 'This is for CommuteX platform admins.');
  return u;
}

export async function companyOf(user: UserDoc): Promise<CompanyDoc> {
  const c = await Company.findById(user.companyId).lean<CompanyDoc>();
  if (!c) throw notFound('Company not found.');
  return c;
}
