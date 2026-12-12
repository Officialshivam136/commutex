import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Config } from '../config.js';
import { Code, Company, Session, User, type CompanyDoc, type UserDoc } from '../db/models.js';
import { cookieOptions, parse, SESSION_COOKIE } from '../http.js';
import {
  hashPassword,
  keyedHash,
  needsRehash,
  newToken,
  safeEqual,
  sixDigitCode,
  verifyPassword,
} from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import { buildLimits } from '../lib/limits.js';
import { isCommonPassword } from '../lib/passwords.js';
import { emailError, passwordOk } from '../lib/rules.js';
import type { Mailer } from '../mail.js';
import { notifyAdmins } from '../services.js';
import { toUser } from '../views.js';

const CODE_TTL_MS = 15 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const MAX_CODE_ATTEMPTS = 5;
const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 15 * 60_000;

const emailSchema = z
  .string({ error: 'Enter your work email.' })
  .transform((s) => s.trim().toLowerCase())
  .refine((s) => !emailError(s), { message: 'Enter a valid email address.' });
const codeSchema = z
  .string({ error: 'Enter the 6-digit code.' })
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code.');
const passwordSchema = z.string({ error: 'Enter a password.' }).min(1, 'Enter a password.').max(200);

const weak = () =>
  new AppError(400, 'WEAK_PASSWORD', 'Choose a stronger password.', [
    {
      field: 'password',
      message:
        'Use at least 10 characters, not a commonly used password, not just one or two repeated characters, and not your email name.',
    },
  ]);
const expired = () => new AppError(400, 'CODE_EXPIRED', 'That code has expired. Ask for a new one.');

export function authRoutes(config: Config, mailer: Mailer): Router {
  const router = Router();

  const limits = buildLimits(config.rateLimit);

  const codeHash = (email: string, purpose: string, code: string) =>
    keyedHash(config.tokenSecret, `${email}:${purpose}:${code}`);

  async function issueCode(email: string, purpose: 'VERIFY' | 'RESET') {
    const code = sixDigitCode();
    const now = new Date();
    await Code.findOneAndUpdate(
      { email, purpose },
      {
        codeHash: codeHash(email, purpose, code),
        attempts: 0,
        issuedAt: now,
        expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      },
      { upsert: true },
    );
    await mailer.send(
      email,
      purpose === 'VERIFY' ? 'Your CommuteX verification code' : 'Reset your CommuteX password',
      `Your code is ${code}. It expires in 15 minutes. If you did not ask for it, ignore this email.`,
      code,
    );
  }

  /** Counts the attempt before comparing, so guesses are limited even when requests race. */
  async function consumeCode(email: string, purpose: 'VERIFY' | 'RESET', code: string) {
    const row = await Code.findOneAndUpdate(
      { email, purpose, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_CODE_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' },
    );
    if (!row) {
      const exists = await Code.exists({ email, purpose, expiresAt: { $gt: new Date() } });
      throw exists ? new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Ask for a new code.') : expired();
    }
    if (!safeEqual(row.codeHash, codeHash(email, purpose, code))) {
      const left = MAX_CODE_ATTEMPTS - row.attempts;
      throw left > 0
        ? new AppError(
            400,
            'INVALID_CODE',
            `That code isn't right. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`,
          )
        : new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Ask for a new code.');
    }
    // Single use: only the request that deletes it may proceed.
    const { deletedCount } = await Code.deleteOne({ _id: row._id });
    if (!deletedCount) throw expired();
  }

  async function startSession(req: Request, res: Response, user: UserDoc) {
    const token = newToken();
    const now = new Date();
    await Session.create({
      tokenHash: keyedHash(config.tokenSecret, token),
      userId: user._id,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + config.sessionDays * 86_400_000),
      userAgent: req.get('user-agent')?.slice(0, 200) ?? null,
    });
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions(config), maxAge: config.sessionDays * 86_400_000 });
  }

  const userResponse = async (user: UserDoc) => {
    const company = await Company.findById(user.companyId).lean<CompanyDoc>();
    return toUser(user, company!);
  };

  router.get('/me', async (req, res) => {
    res.json({ user: req.user ? await userResponse(req.user) : null });
  });

  router.post('/register', limits.mail, async (req, res) => {
    const body = parse(z.object({ email: emailSchema, password: passwordSchema }).strict(), req.body);
    const company = await Company.findOne({ domains: body.email.split('@')[1] }).lean<CompanyDoc>();
    if (!company) {
      throw new AppError(422, 'COMPANY_NOT_SUPPORTED', "Your company isn't on CommuteX yet.", [
        { field: 'email', message: "Your company isn't on CommuteX yet." },
      ]);
    }
    if (!passwordOk(body.password, body.email) || isCommonPassword(body.password)) throw weak();

    const existing = await User.findOne({ email: body.email });
    if (existing?.emailVerified) {
      // Same answer as for a new address, so nobody can find out who has an account. The owner is told instead.
      await mailer.send(
        body.email,
        'Someone tried to sign up with your email',
        'If this was you, sign in or reset your password.',
      );
    } else {
      const passwordHash = await hashPassword(body.password);
      if (existing) await User.updateOne({ _id: existing._id }, { passwordHash });
      else await User.create({ companyId: company._id, email: body.email, passwordHash });
      await issueCode(body.email, 'VERIFY');
    }
    res.status(202).json({ message: 'If that address can join, we have sent it a code.' });
  });

  router.post('/resend-code', limits.mail, async (req, res) => {
    const { email } = parse(z.object({ email: emailSchema }), req.body);
    const user = await User.findOne({ email });
    if (user && !user.emailVerified) {
      const last = await Code.findOne({ email, purpose: 'VERIFY' });
      if (last && Date.now() - last.issuedAt.getTime() < RESEND_COOLDOWN_MS) {
        throw new AppError(429, 'RATE_LIMITED', 'Please wait a minute before asking for another code.');
      }
      await issueCode(email, 'VERIFY');
    }
    res.status(202).json({ message: 'If that address is waiting for a code, we have sent a new one.' });
  });

  router.post('/verify-email', ...limits.credentials, async (req, res) => {
    const body = parse(z.object({ email: emailSchema, code: codeSchema }), req.body);
    const user = await User.findOne({ email: body.email });
    if (!user || user.emailVerified) throw expired();
    await consumeCode(body.email, 'VERIFY', body.code);
    const company = await Company.findById(user.companyId).lean<CompanyDoc>();
    user.emailVerified = true;
    // A verified mailbox counts as proof of employment only where the company has chosen that policy.
    if (company?.verificationPolicy === 'DOMAIN_EMAIL') {
      user.companyApproved = true;
      user.status = 'ACTIVE';
    } else {
      user.status = 'PENDING_APPROVAL';
      await notifyAdmins(user.companyId, {
        type: 'APPROVAL_NEEDED',
        title: 'Someone is waiting for approval',
        body: `${user.email} verified their email and is waiting for you to approve them.`,
        link: '/admin/people?status=PENDING_APPROVAL',
      });
    }
    await user.save();
    await startSession(req, res, user as UserDoc);
    res.json({ user: await userResponse(user as UserDoc) });
  });

  router.post('/login', ...limits.credentials, async (req, res) => {
    const body = parse(z.object({ email: emailSchema, password: passwordSchema }), req.body);
    const user = await User.findOne({ email: body.email });
    if (user?.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new AppError(
        429,
        'ACCOUNT_LOCKED',
        'Too many wrong passwords. Try again in 15 minutes, or reset your password.',
      );
    }
    const ok = await verifyPassword(body.password, user?.passwordHash);
    if (!user || !ok) {
      if (user) {
        const failed = user.failedLogins + 1;
        await User.updateOne(
          { _id: user._id },
          failed >= MAX_FAILED_LOGINS
            ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) }
            : { failedLogins: failed },
        );
      }
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    // The right password is in hand: if the stored hash was made with a lower cost, upgrade it now.
    if (needsRehash(user.passwordHash))
      await User.updateOne({ _id: user._id }, { passwordHash: await hashPassword(body.password) });
    if (!user.emailVerified) throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Verify your work email to continue.');
    if (user.status === 'SUSPENDED') {
      throw new AppError(
        403,
        'ACCOUNT_SUSPENDED',
        'Your account has been suspended by your company. Contact your company admin.',
      );
    }
    const company = await Company.findById(user.companyId, { status: 1 }).lean();
    if (company?.status === 'SUSPENDED' && user.role !== 'PLATFORM_ADMIN') {
      throw new AppError(403, 'COMPANY_NOT_AVAILABLE', 'CommuteX is not available for your company right now.');
    }
    await User.updateOne({ _id: user._id }, { failedLogins: 0, lockedUntil: null });
    await startSession(req, res, user as UserDoc);
    res.json({ user: await userResponse(user as UserDoc) });
  });

  router.post('/logout', async (req, res) => {
    if (req.sessionId) await Session.deleteOne({ _id: req.sessionId });
    res.clearCookie(SESSION_COOKIE, cookieOptions(config));
    res.status(204).end();
  });

  router.post('/forgot-password', limits.mail, async (req, res) => {
    const { email } = parse(z.object({ email: emailSchema }), req.body);
    const user = await User.findOne({ email });
    if (user?.emailVerified) await issueCode(email, 'RESET');
    res.status(202).json({ message: 'If that address has an account, we have sent it a code.' });
  });

  router.post('/reset-password', ...limits.credentials, async (req, res) => {
    const body = parse(z.object({ email: emailSchema, code: codeSchema, newPassword: passwordSchema }), req.body);
    const user = await User.findOne({ email: body.email });
    if (!user) throw expired();
    if (!passwordOk(body.newPassword, body.email) || isCommonPassword(body.newPassword)) throw weak();
    await consumeCode(body.email, 'RESET', body.code);
    await User.updateOne(
      { _id: user._id },
      { passwordHash: await hashPassword(body.newPassword), failedLogins: 0, lockedUntil: null },
    );
    // Whoever knew the old password is signed out everywhere.
    await Session.deleteMany({ userId: user._id });
    res.clearCookie(SESSION_COOKIE, cookieOptions(config));
    res.status(204).end();
  });

  return router;
}
