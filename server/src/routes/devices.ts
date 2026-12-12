import { Router } from 'express';
import { z } from 'zod';
import { DeviceToken } from '../db/models.js';
import { parse, requireActive } from '../http.js';

/** Phones register their push token here after sign-in and remove it on sign-out. */
export function deviceRoutes(): Router {
  const router = Router();

  router.put('/devices', async (req, res) => {
    const user = requireActive(req);
    const body = parse(
      z.object({ token: z.string().min(20).max(4096), platform: z.enum(['android', 'ios']) }).strict(),
      req.body,
    );
    // One token belongs to one person: signing in as someone else on the same phone moves it.
    await DeviceToken.findOneAndUpdate(
      { token: body.token },
      { userId: user._id, platform: body.platform, updatedAt: new Date() },
      { upsert: true },
    );
    res.status(204).end();
  });

  router.delete('/devices', async (req, res) => {
    const user = requireActive(req);
    const body = parse(z.object({ token: z.string().min(20).max(4096) }).strict(), req.body);
    await DeviceToken.deleteOne({ token: body.token, userId: user._id });
    res.status(204).end();
  });

  return router;
}
