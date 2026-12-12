import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connectDatabase } from './db/connect.js';
import { materializeAllSchedules } from './routes/schedules.js';
import { seedDemo } from './seed.js';
import { purgeDueAccounts } from './services.js';

/**
 * The API as a serverless function (Vercel). There is no long-running process here, so the hourly housekeeping of
 * index.ts runs before the first request after an hour of quiet instead of on a timer.
 */

const HOUR = 60 * 60_000;

async function start() {
  const config = loadConfig();
  await connectDatabase(config);
  return { config, app: createApp(config) };
}

let started: ReturnType<typeof start> | null = null;
let maintainedAt = 0;

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    started ??= start();
    const { config, app } = await started;
    if (Date.now() - maintainedAt > HOUR) {
      maintainedAt = Date.now();
      try {
        if (config.demoSite) await seedDemo(new Date(), { publicDemo: true });
        await materializeAllSchedules();
        await purgeDueAccounts();
      } catch (e) {
        maintainedAt = 0;
        console.error('[maintenance]', e instanceof Error ? e.stack : String(e));
      }
    }
    app(req, res);
  } catch (e) {
    started = null;
    console.error('[start]', e instanceof Error ? e.stack : String(e));
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'The demo is starting up. Please try again.' } }));
  }
}
