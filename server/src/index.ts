import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connectDatabase } from './db/connect.js';
import { materializeAllSchedules } from './routes/schedules.js';
import { FcmPusher, setPusher } from './push.js';
import { seedDemo } from './seed.js';
import { purgeDueAccounts } from './services.js';

const config = loadConfig();
const disconnect = await connectDatabase(config);

// In development the sample company and coworkers are (re)created on start, with rides for the coming weekdays.
if (config.env === 'development' && process.env.SEED !== 'off') {
  const r = await seedDemo();
  console.log(`[seed] ${r.company}: ${r.users} sample people, ${r.rides} upcoming sample rides`);
}

// Hourly housekeeping: weekly schedules create their coming rides; accounts past their deletion grace period are removed.
async function housekeeping() {
  try {
    const rides = await materializeAllSchedules();
    const purged = await purgeDueAccounts();
    if (rides || purged)
      console.log(
        JSON.stringify({
          t: new Date().toISOString(),
          level: 'info',
          job: 'housekeeping',
          ridesCreated: rides,
          accountsDeleted: purged,
        }),
      );
  } catch (e) {
    console.error(
      JSON.stringify({
        t: new Date().toISOString(),
        level: 'error',
        job: 'housekeeping',
        error: e instanceof Error ? e.stack : String(e),
      }),
    );
  }
}
await housekeeping();
const timer = setInterval(() => void housekeeping(), 60 * 60_000);

if (config.fcmServiceAccountJson) {
  setPusher(new FcmPusher(config.fcmServiceAccountJson));
  console.log('[push] Firebase Cloud Messaging is on');
} else if (config.env === 'production') {
  console.warn('[push] FCM_SERVICE_ACCOUNT_JSON is not set: phones will get no push notifications');
}

const app = createApp(config);
const server = app.listen(config.port, () =>
  console.log(`[api] CommuteX API on http://localhost:${config.port}/api (${config.env})`),
);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    clearInterval(timer);
    server.close();
    void disconnect().finally(() => process.exit(0));
  });
}
