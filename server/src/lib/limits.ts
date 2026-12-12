import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { rateLimit, type Options } from 'express-rate-limit';
import { AppError } from './errors.js';

/**
 * Rate limits, designed for how CommuteX is really used: everyone at a company reaches the server from the same office
 * address, so a limit per address alone would let a handful of busy people (or one attacker) lock out the whole office.
 *
 *  - Signed-in traffic is limited per PERSON.
 *  - Guessing at credentials (sign-in, codes, password reset) counts only FAILED attempts per address; a successful
 *    sign-in costs nothing, so a morning rush of 200 people signing in is fine. Accounts are also locked after 5 wrong
 *    passwords, which is what stops guessing one account.
 *  - Endpoints that send email (sign-up, resend, forgot password) count every call per address, so nobody can use them
 *    to flood an inbox.
 *  - Harmless session checks (/auth/me, /auth/logout) have no strict limit: every page load calls them.
 */
const pass: RequestHandler = (_req, _res, next) => next();

function limiter(options: Partial<Options>, message: string): RequestHandler {
  return rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req: Request, _res: Response, next: NextFunction) => next(new AppError(429, 'RATE_LIMITED', message)),
    ...options,
  });
}

export function buildLimits(enabled: boolean) {
  if (!enabled) return { perAddress: pass, perPerson: pass, credentials: [pass], mail: pass };
  return {
    /** A very high ceiling per address, before any database work: stops floods, not busy offices. */
    perAddress: limiter({ windowMs: 60_000, limit: 3000 }, 'Too many requests. Please slow down.'),
    /** Per signed-in person. Runs after the session is known. */
    perPerson: limiter(
      {
        windowMs: 60_000,
        limit: 300,
        // Only signed-in traffic: signed-out traffic is covered by the per-address ceiling and the endpoint limiters.
        skip: (req: Request) => !req.user,
        keyGenerator: (req: Request) => `user:${String(req.user?._id)}`,
      },
      'Too many requests. Please slow down.',
    ),
    /**
     * Sign-in, code entry, password reset: failed attempts only. Two layers: a few failures per address AND account (so one
     * person hammering a colleague's account cannot lock the office out), and a higher ceiling per address (password
     * spraying across many accounts).
     */
    credentials: [
      limiter(
        {
          windowMs: 15 * 60_000,
          limit: 10,
          skipSuccessfulRequests: true,
          keyGenerator: (req: Request) =>
            `${req.ip ?? 'unknown'}|${String((req.body as { email?: unknown } | undefined)?.email ?? '')
              .toLowerCase()
              .slice(0, 254)}`,
        },
        'Too many attempts. Please wait a few minutes.',
      ),
      limiter(
        { windowMs: 15 * 60_000, limit: 300, skipSuccessfulRequests: true },
        'Too many attempts. Please wait a few minutes.',
      ),
    ],
    /** Sign-up, resend code, forgot password: each one sends an email. */
    mail: limiter({ windowMs: 15 * 60_000, limit: 20 }, 'Too many attempts. Please wait a few minutes.'),
  };
}
