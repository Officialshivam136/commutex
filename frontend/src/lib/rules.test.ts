import { describe, expect, it } from 'vitest';
import {
  departureError,
  distanceKm,
  isValidPlate,
  maskPlate,
  nameError,
  normalizePlate,
  passwordChecks,
  passwordOk,
  phoneError,
  suggestedContribution,
  windowError,
} from './rules';
import { clock, formatDay, formatTime, istDate, istInstant, weekdaySummary, windowLabel } from './time';

describe('registration numbers (same table the backend tests use)', () => {
  it('normalises case, spaces, dashes and dots', () => {
    expect(normalizePlate('ka 01-ab 1234')).toBe('KA01AB1234');
    expect(normalizePlate(' KA.01.AB.1234 ')).toBe('KA01AB1234');
    expect(normalizePlate('ＫＡ０１ＡＢ１２３４')).toBe('KA01AB1234');
  });
  it.each(['KA01AB1234', 'MH12DE1433', 'DL1CAB1234', 'TN09B1234', 'KA011234', '22BH1234AA', '21BH0001A'])(
    'accepts %s',
    (p) => {
      expect(isValidPlate(p)).toBe(true);
    },
  );
  it.each([
    '',
    'KA',
    'KA1234',
    'ABC1234',
    'KA01AB123',
    'KA01AB12345',
    '12345678',
    'KA01AB123X',
    'K@01AB1234',
    '22BH1234',
    '22BH1234ABC',
    'XX00BH1234A',
  ])('rejects %p', (p) => expect(isValidPlate(p)).toBe(false));
  it('masks all but the last four characters', () => {
    expect(maskPlate('KA01AB1234')).toBe('••••••1234');
    expect(maskPlate('ABC')).toBe('ABC');
  });
});

describe('passwords', () => {
  it('needs length, variety and no email name', () => {
    expect(passwordOk('Sunrise-Commute-42', 'priya@acme.test')).toBe(true);
    expect(passwordOk('short', 'priya@acme.test')).toBe(false);
    expect(passwordOk('aaaaaaaaaaaa', 'priya@acme.test')).toBe(false);
    expect(passwordOk('priya-is-great-1', 'priya@acme.test')).toBe(false);
    expect(passwordChecks('', 'a@b.co').every((c) => !c.met)).toBe(true);
  });
});

describe('profile fields', () => {
  it('checks names and phone numbers', () => {
    expect(nameError('Priya Sharma')).toBeNull();
    expect(nameError("D'Souza-Rao Jr.")).toBeNull();
    expect(nameError('P')).toMatch(/full name/);
    expect(nameError('R2D2')).toMatch(/letters/);
    expect(phoneError('')).toBeNull();
    expect(phoneError('+91 98123-45678')).toBeNull();
    expect(phoneError('12345')).toMatch(/10 to 15/);
  });
});

describe('time in India', () => {
  it('formats any instant in India time', () => {
    expect(formatTime('2026-11-24T03:00:00Z')).toBe('8:30 AM');
    expect(formatTime('2026-11-24T12:30:00Z')).toBe('6:00 PM');
  });
  it('knows which India day an instant falls on', () => {
    expect(istDate(new Date('2026-11-18T18:29:59Z'))).toBe('2026-11-18');
    expect(istDate(new Date('2026-11-18T18:30:00Z'))).toBe('2026-11-19');
    expect(istInstant('2026-11-24', '08:30').toISOString()).toBe('2026-11-24T03:00:00.000Z');
  });
  it('says today and tomorrow', () => {
    const now = new Date('2026-11-24T04:00:00Z');
    expect(formatDay('2026-11-24T12:00:00Z', now)).toBe('Today');
    expect(formatDay('2026-11-25T03:00:00Z', now)).toBe('Tomorrow');
    expect(formatDay('2026-11-27T03:00:00Z', now)).toMatch(/Fri/);
  });
  it('describes windows and days', () => {
    expect(clock(510)).toBe('8:30 AM');
    expect(clock(0)).toBe('12:00 AM');
    expect(windowLabel(510, 555)).toBe('8:30 – 9:15 AM');
    expect(windowLabel(690, 735)).toBe('11:30 AM – 12:15 PM');
    expect(weekdaySummary([1, 2, 3, 4, 5])).toBe('Mon–Fri');
    expect(weekdaySummary([6, 7])).toBe('Weekends');
    expect(weekdaySummary([1, 3, 5])).toBe('Mon, Wed, Fri');
    expect(weekdaySummary([1, 2, 3, 4, 5, 6, 7])).toBe('Every day');
  });
  it('checks commute windows and departure times', () => {
    expect(windowError(510, 525)).toBeNull();
    expect(windowError(510, 520)).toMatch(/15 minutes/);
    expect(windowError(420, 601)).toMatch(/3 hours/);
    const now = new Date('2026-11-24T04:00:00Z');
    expect(departureError(now, new Date(now.getTime() + 5 * 60_000))).toMatch(/10 minutes/);
    expect(departureError(now, new Date(now.getTime() + 60 * 60_000))).toBeNull();
    expect(departureError(now, new Date(now.getTime() + 31 * 86_400_000))).toMatch(/30 days/);
  });
});

describe('cost estimate', () => {
  it('uses straight-line distance and splits between driver and seats, rounded to ₹5', () => {
    const km = distanceKm({ lat: 12.9784, lng: 77.6408 }, { lat: 12.9258, lng: 77.6762 });
    expect(km).toBeGreaterThan(6);
    expect(km).toBeLessThan(8);
    const car = suggestedContribution(km, 'CAR', 3);
    expect(car % 5).toBe(0);
    expect(suggestedContribution(km, 'CAR', 1)).toBeGreaterThan(car);
    expect(suggestedContribution(km, 'TWO_WHEELER', 1)).toBeLessThan(suggestedContribution(km, 'CAR', 1));
    expect(suggestedContribution(0, 'CAR', 6)).toBe(10);
  });
});

describe('where sign-in returns you', async () => {
  const { safeNext } = await import('../components/layouts');
  it('only ever to a page inside the app', () => {
    expect(safeNext('/app/find')).toBe('/app/find');
    expect(safeNext('/app?x=1')).toBe('/app?x=1');
    expect(safeNext('/app')).toBe('/app');
    expect(safeNext('/admin/people')).toBe('/admin/people');
    for (const bad of [
      null,
      '',
      'https://evil.example',
      '//evil.example/app',
      '/apps',
      '/administrator',
      '/login',
      'javascript:alert(1)',
    ]) {
      expect(safeNext(bad)).toBe('/app');
    }
  });
});
