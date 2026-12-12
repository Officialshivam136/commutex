import { createHmac } from 'node:crypto';
import path from 'node:path';

/** Configuration from environment variables, validated once at start-up. See .env.example. */

export interface Config {
  env: 'development' | 'test' | 'production';
  port: number;
  /** Empty in development means "start an embedded MongoDB" (see index.ts). */
  mongoUri: string;
  /** Secret mixed into stored hashes of session tokens and email codes. */
  tokenSecret: string;
  cookieSecure: boolean;
  sessionDays: number;
  /** Days between asking to delete an account and its removal. */
  deletionGraceDays: number;
  /** SMTP connection URL when mailDriver is smtp, e.g. smtps://user:pass@smtp.example.com:465 */
  smtpUrl: string;
  mailFrom: string;
  /** Public address of the website, used in email links. */
  appUrl: string;
  /** 'console' prints mail to the log (and keeps a development inbox); 'smtp' sends real email through SMTP_URL. */
  mailDriver: 'console' | 'smtp';
  rateLimit: boolean;
  trustProxy: boolean;
  /** Firebase service-account key (JSON text) for push notifications to phones; empty means push is off. */
  fcmServiceAccountJson: string;
  /** Origins the website may load map tiles from (Content-Security-Policy img-src). */
  mapTileOrigins: string[];
  /** Folder with the built website, served by this server in production (optional). */
  webDist: string | null;
  /**
   * A public showcase on sample data (DEMO_SITE=on): no email is sent, sign-up codes for the made-up demo domain are
   * shown on screen, and the sample accounts are restored regularly. Never set it where real people sign up.
   */
  demoSite: boolean;
}

const DEV_SECRET = 'dev-only-secret-change-me-in-production-0123456789';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mode = env.NODE_ENV === 'production' ? 'production' : env.NODE_ENV === 'test' ? 'test' : 'development';
  const demoSite = env.DEMO_SITE === 'on';
  // A demo needs nothing but a database: its secret comes from the connection string, which holds a password.
  const tokenSecret =
    env.TOKEN_SECRET ||
    (demoSite && env.MONGODB_URI
      ? createHmac('sha256', env.MONGODB_URI).update('commutex-demo-token').digest('hex')
      : mode === 'production'
        ? ''
        : DEV_SECRET);
  const mailDriver = (env.MAIL_DRIVER || 'console') as Config['mailDriver'];

  const problems: string[] = [];
  if (mode === 'production') {
    if (!env.MONGODB_URI) problems.push('MONGODB_URI is required in production.');
    if (tokenSecret.length < 32 || tokenSecret === DEV_SECRET)
      problems.push('TOKEN_SECRET must be a random string of at least 32 characters.');
    if (mailDriver === 'console' && !demoSite)
      problems.push(
        'MAIL_DRIVER=console prints sign-up codes to the log; configure a real email provider for production.',
      );
    if (env.RATE_LIMIT === 'off') problems.push('Rate limiting cannot be switched off in production.');
  }
  if (mailDriver !== 'console' && mailDriver !== 'smtp')
    problems.push(`MAIL_DRIVER "${mailDriver}" is not supported (use console or smtp).`);
  if (demoSite && mailDriver !== 'console') problems.push('DEMO_SITE=on never sends email: leave MAIL_DRIVER unset.');
  if (mailDriver === 'smtp' && !env.SMTP_URL) problems.push('MAIL_DRIVER=smtp needs SMTP_URL.');
  const mapTileOrigins = (env.MAP_TILE_ORIGINS || 'https://tile.openstreetmap.org')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const o of mapTileOrigins)
    if (!/^https:\/\/[a-z0-9.*-]+(:\d+)?$/i.test(o))
      problems.push(`MAP_TILE_ORIGINS: "${o}" is not an https origin like https://tiles.example.com.`);
  if (mode === 'production' && !env.APP_URL)
    problems.push('APP_URL (the public address of the website) is required in production.');
  if (problems.length) throw new Error(`Invalid configuration:\n- ${problems.join('\n- ')}`);

  return {
    env: mode,
    port: Number(env.PORT || 4000),
    mongoUri: env.MONGODB_URI ?? '',
    tokenSecret,
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : mode === 'production',
    sessionDays: Number(env.SESSION_DAYS || 30),
    deletionGraceDays: Number(env.DELETION_GRACE_DAYS || 7),
    smtpUrl: env.SMTP_URL || '',
    mailFrom: env.MAIL_FROM || 'CommuteX <no-reply@commutex.local>',
    appUrl: env.APP_URL || 'http://localhost:5173',
    mailDriver,
    rateLimit: env.RATE_LIMIT !== 'off',
    trustProxy: env.TRUST_PROXY === 'true',
    fcmServiceAccountJson: env.FCM_SERVICE_ACCOUNT_JSON || '',
    mapTileOrigins,
    // Resolved now: Express can only send files by absolute path.
    webDist: env.WEB_DIST ? path.resolve(env.WEB_DIST) : null,
    demoSite,
  };
}
