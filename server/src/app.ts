import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { z } from 'zod';
import type { Config } from './config.js';
import { Outbox } from './db/models.js';
import { loadSession, parse, requireAppHeader } from './http.js';
import { AppError } from './lib/errors.js';
import { Mailer } from './mail.js';
import { accountRoutes } from './routes/account.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';
import { rideRoutes } from './routes/rides.js';
import { buildLimits } from './lib/limits.js';
import { deviceRoutes } from './routes/devices.js';
import { safetyRoutes } from './routes/safety.js';
import { scheduleRoutes } from './routes/schedules.js';

export function createApp(config: Config) {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // Map tiles come from the tile server (OpenStreetMap unless MAP_TILE_ORIGINS says otherwise).
          imgSrc: ["'self'", 'data:', 'blob:', ...config.mapTileOrigins],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          connectSrc: ["'self'"],
        },
      },
    }),
  );
  // Every request gets an id (or keeps a sane one from the proxy), returned in X-Request-Id and in error bodies, and one
  // JSON log line, so a user's "it failed" can be matched to the server log.
  app.use((req, res, next) => {
    const incoming = req.get('x-request-id');
    const requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    res.locals.requestId = requestId;
    res.set('X-Request-Id', requestId);
    const started = process.hrtime.bigint();
    if (config.env !== 'test') {
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - started) / 1e6;
        console.log(
          JSON.stringify({
            t: new Date().toISOString(),
            level: res.statusCode >= 500 ? 'error' : 'info',
            requestId,
            method: req.method,
            path: req.path,
            status: res.statusCode,
            ms: Math.round(ms),
            user: req.user ? String(req.user._id) : undefined,
          }),
        );
      });
    }
    next();
  });
  app.use(cookieParser());
  // Photos arrive as a data URL (at most ~300 KB of JPEG); everything else is small.
  app.use('/api/me/photo', express.json({ limit: '600kb' }));
  app.use(express.json({ limit: '50kb' }));

  const api = express.Router();
  const limits = buildLimits(config.rateLimit);
  api.use(limits.perAddress);
  api.use(requireAppHeader);
  api.use(loadSession(config));
  api.use(limits.perPerson);

  api.get('/health', (_req, res) => {
    const up = mongoose.connection.readyState === 1;
    // 503 while the database is unreachable, so load balancers and container health checks stop sending traffic.
    res.status(up ? 200 : 503).json({ status: up ? 'ok' : 'degraded', database: up ? 'up' : 'down' });
  });

  const mailer = new Mailer(config);
  api.use('/auth', authRoutes(config, mailer));
  api.use(accountRoutes(config));
  api.use(rideRoutes(mailer));
  api.use(scheduleRoutes());
  api.use(safetyRoutes());
  api.use(deviceRoutes());
  api.use(adminRoutes(mailer));

  // Development and the public demo only: the latest code "emailed" to an address, so sign-up can be tried without real email.
  if (config.env !== 'production' || config.demoSite) {
    api.get('/dev/outbox', async (req, res) => {
      const { email } = parse(z.object({ email: z.string().transform((s) => s.trim().toLowerCase()) }), req.query);
      const last = await Outbox.findOne({ to: email, code: { $ne: null } })
        .sort({ createdAt: -1 })
        .lean();
      res.json({ code: last?.code ?? null });
    });
  }

  api.use((_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Not found.')));
  app.use('/api', (_req, res, next) => {
    // Answers hold personal data: never store them in browser or proxy caches.
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', api);

  // In production the same server can serve the built website (one origin, so cookies just work).
  if (config.webDist && existsSync(path.join(config.webDist, 'index.html'))) {
    app.use(express.static(config.webDist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(config.webDist!, 'index.html')));
  }

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    void _next;
    if (err instanceof AppError) {
      res.status(err.status).json({
        error: { code: err.code, message: err.message, ...(err.fields.length ? { fields: err.fields } : {}) },
        requestId: res.locals.requestId,
      });
      return;
    }
    const status = (err as { status?: number; type?: string }).status;
    if (status === 413) {
      res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'That upload is too large.' } });
      return;
    }
    if (status === 400 && (err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: 'The request body is not valid JSON.' } });
      return;
    }
    // Never leak internals to the client.
    console.error(
      JSON.stringify({
        t: new Date().toISOString(),
        level: 'error',
        requestId: res.locals.requestId,
        method: req.method,
        path: req.path,
        error: err instanceof Error ? err.stack : String(err),
      }),
    );
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again.' },
      requestId: res.locals.requestId,
    });
  });

  return app;
}
