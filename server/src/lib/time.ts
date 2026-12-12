/** Copy of frontend/src/lib/time.ts (India-time helpers). Keep the two in step. */
/** Everything is shown in India time, whatever the browser's time zone. */
export const IST = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60_000;

const timeFmt = new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true });
const dayFmt = new Intl.DateTimeFormat('en-IN', { timeZone: IST, weekday: 'short', day: 'numeric', month: 'short' });
const longDayFmt = new Intl.DateTimeFormat('en-IN', { timeZone: IST, weekday: 'long', day: 'numeric', month: 'long' });

/** "8:30 am" style, upper-cased: "8:30 AM". */
export const formatTime = (iso: string | Date) => timeFmt.format(new Date(iso)).toUpperCase();

/** The India calendar day of an instant, "YYYY-MM-DD". */
export const istDate = (at: Date) => new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** "Today", "Tomorrow", or "Mon, 24 Nov". */
export function formatDay(iso: string | Date, now = new Date()): string {
  const d = istDate(new Date(iso));
  if (d === istDate(now)) return 'Today';
  if (d === istDate(new Date(now.getTime() + 86_400_000))) return 'Tomorrow';
  return dayFmt.format(new Date(iso));
}

export const formatLongDay = (iso: string | Date) => longDayFmt.format(new Date(iso));

/** The instant for a day ("YYYY-MM-DD") and a time ("HH:mm") in India. */
export const istInstant = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`);

/** "HH:mm" in India for an instant. */
export function istClock(at: Date): string {
  const s = new Date(at.getTime() + IST_OFFSET_MS).toISOString();
  return s.slice(11, 16);
}

/** Minutes after midnight -> "8:30 AM". */
export function clock(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`;
}

/** "8:30 – 9:15 AM", or "11:30 AM – 12:15 PM" across noon. */
export function windowLabel(start: number, end: number): string {
  const a = clock(start);
  const b = clock(end);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} – ${b}` : `${a} – ${b}`;
}

export const toHHMM = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const fromHHMM = (v: string) => {
  const [h, m] = v.split(':').map(Number);
  return h * 60 + m;
};

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const dayName = (iso: number) => DAYS[iso - 1];

/** [1..5] -> "Mon–Fri", all -> "Every day", [6,7] -> "Weekends", else "Mon, Wed, Fri". */
export function weekdaySummary(days: number[]): string {
  const s = [...new Set(days)].sort((a, b) => a - b);
  if (s.length === 0) return 'No days';
  if (s.length === 7) return 'Every day';
  if (s.length === 2 && s[0] === 6 && s[1] === 7) return 'Weekends';
  if (s.length >= 3 && s[s.length - 1] - s[0] === s.length - 1) return `${dayName(s[0])}–${dayName(s[s.length - 1])}`;
  return s.map(dayName).join(', ');
}

/** ISO weekday (1 = Monday) of an India calendar day. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** The next `n` India calendar days starting today, as "YYYY-MM-DD". */
export function nextDays(n: number, now = new Date()): string[] {
  return Array.from({ length: n }, (_, i) => istDate(new Date(now.getTime() + i * 86_400_000)));
}
