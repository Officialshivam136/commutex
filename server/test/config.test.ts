import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const good = { NODE_ENV: 'production', MONGODB_URI: 'mongodb://db/commutex', TOKEN_SECRET: 'x'.repeat(48) };

describe('configuration', () => {
  it('runs in development with nothing set, and treats blank values as unset', () => {
    const c = loadConfig({ TOKEN_SECRET: '', PORT: '', MAIL_DRIVER: '' });
    expect(c).toMatchObject({
      env: 'development',
      port: 4000,
      mongoUri: '',
      mailDriver: 'console',
      cookieSecure: false,
      rateLimit: true,
    });
    expect(c.tokenSecret.length).toBeGreaterThanOrEqual(32);
  });

  it('refuses to start production without a database, a real secret, or real email', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/MONGODB_URI[\s\S]*TOKEN_SECRET[\s\S]*MAIL_DRIVER/);
    expect(() => loadConfig({ ...good, TOKEN_SECRET: 'short' })).toThrow(/TOKEN_SECRET/);
    expect(() => loadConfig({ ...good, RATE_LIMIT: 'off' })).toThrow(/Rate limiting/);
    // Codes printed to a log are not email: production needs SMTP, and the site's address for links in mail.
    expect(() => loadConfig(good)).toThrow(/MAIL_DRIVER=console/);
    expect(() => loadConfig({ ...good, MAIL_DRIVER: 'smtp' })).toThrow(/SMTP_URL[\s\S]*APP_URL/);
  });

  it('starts in production once database, secret, SMTP and address are set', () => {
    const c = loadConfig({
      ...good,
      MAIL_DRIVER: 'smtp',
      SMTP_URL: 'smtps://u:p@smtp.example.com:465',
      APP_URL: 'https://commute.example.com',
      WEB_DIST: 'web',
    });
    expect(c).toMatchObject({
      env: 'production',
      mailDriver: 'smtp',
      cookieSecure: true,
      rateLimit: true,
      deletionGraceDays: 7,
    });
    // Express only sends files by absolute path, so a relative WEB_DIST is resolved at start-up.
    expect(c.webDist).toMatch(/[\\/]web$/);
    expect(c.webDist!.startsWith('web')).toBe(false);
  });

  it('allows map tiles from OpenStreetMap by default, or from the configured https origins', () => {
    expect(loadConfig({}).mapTileOrigins).toEqual(['https://tile.openstreetmap.org']);
    expect(
      loadConfig({ MAP_TILE_ORIGINS: 'https://tiles.example.com, https://*.tiles.example.com' }).mapTileOrigins,
    ).toEqual(['https://tiles.example.com', 'https://*.tiles.example.com']);
    expect(() => loadConfig({ MAP_TILE_ORIGINS: "http://tiles.example.com; script-src 'unsafe-inline'" })).toThrow(
      /MAP_TILE_ORIGINS/,
    );
  });

  it('rejects an unknown mail driver', () => {
    expect(() => loadConfig({ MAIL_DRIVER: 'carrier-pigeon' })).toThrow(/not supported/);
  });
});
