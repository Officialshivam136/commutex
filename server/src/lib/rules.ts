export type VehicleCategory = 'CAR' | 'TWO_WHEELER';
export type IneligibleReason = 'REJECTED' | 'TWO_WHEELERS_DISABLED' | 'VERIFICATION_REQUIRED' | 'INSURANCE_EXPIRED';

/**
 * The business rules. The website keeps a copy (frontend/src/lib/rules.ts) for instant feedback; this one is the authority.
 * Both are tested against the same tables, so keep them in step.
 */

export const MAX_VEHICLES = 5;
export const CAR_MAX_PASSENGERS = 6;
export const MAX_PICKUP_AREAS = 4;
export const NOTES_MAX = 140;
export const MIN_LEAD_MINUTES = 10;
export const MAX_ADVANCE_DAYS = 30;
export const MIN_WINDOW = 15;
export const MAX_WINDOW = 180;

// ---------- Text ----------

/** Trim and collapse inner whitespace. */
export const collapse = (s: string) => s.trim().replace(/\s+/g, ' ');

// ---------- Email and password ----------

export function emailError(raw: string): string | null {
  const v = raw.trim();
  if (!v) return 'Enter your work email.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter a valid email address.';
  return null;
}

export interface PasswordCheck {
  label: string;
  met: boolean;
}

export function passwordChecks(password: string, email: string): PasswordCheck[] {
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  const lower = password.toLowerCase();
  return [
    { label: 'At least 10 characters', met: password.length >= 10 },
    { label: 'Not made of one or two repeated characters', met: password.length > 0 && new Set(password).size > 2 },
    {
      label: 'Does not contain your email name',
      met: password.length > 0 && (local.length < 3 || !lower.includes(local)),
    },
  ];
}

export const passwordOk = (password: string, email: string) => passwordChecks(password, email).every((c) => c.met);

// ---------- Profile ----------

export function nameError(raw: string): string | null {
  const v = collapse(raw);
  if (v.length < 2) return 'Enter your full name.';
  if (v.length > 80) return 'Keep your name to 80 characters or fewer.';
  if (!/^[\p{L}\p{M}' .-]+$/u.test(v)) return 'Use letters, spaces, apostrophes, dots and hyphens only.';
  return null;
}

/** Digits with an optional leading +, ignoring spaces, dashes and brackets. */
export const normalizePhone = (raw: string) => raw.replace(/[\s\-()]/g, '');

export function phoneError(raw: string): string | null {
  const v = normalizePhone(raw);
  if (!v) return null;
  return /^\+?\d{10,15}$/.test(v) ? null : 'Enter 10 to 15 digits, optionally starting with +.';
}

// ---------- Vehicles ----------

const STANDARD_PLATE = /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/;
const BH_PLATE = /^\d{2}BH\d{4}[A-Z]{1,2}$/;

/** Upper case, without spaces, dashes or dots: "ka 01-ab 1234" and "KA01AB1234" are the same plate. */
export const normalizePlate = (raw: string) =>
  raw
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\s\-.]/g, '');

export const isValidPlate = (normalized: string) => STANDARD_PLATE.test(normalized) || BH_PLATE.test(normalized);

export function plateError(raw: string): string | null {
  const v = normalizePlate(raw);
  if (!v) return 'Enter the registration number.';
  return isValidPlate(v) ? null : 'Enter a valid Indian registration number, for example KA01AB1234.';
}

export const maskPlate = (normalized: string) => '•'.repeat(Math.max(normalized.length - 4, 0)) + normalized.slice(-4);

export function safetyRules(category: VehicleCategory): string[] {
  const common = [
    'I will follow traffic laws and drive safely.',
    'I understand CommuteX does not check these things. I am responsible for them.',
  ];
  return category === 'CAR'
    ? [
        "I hold a valid driving licence, and this vehicle's registration and insurance are valid.",
        'I will carry no more passengers than the number I entered, and everyone will wear a seat belt.',
        ...common,
      ]
    : [
        "I hold a valid licence, and this vehicle's registration and insurance are valid.",
        'I will carry only one pillion passenger, and both of us will wear helmets.',
        ...common,
      ];
}

export function ineligibleMessage(reason: IneligibleReason): string {
  switch (reason) {
    case 'REJECTED':
      return 'Your company rejected this vehicle. Correct its details to have it reviewed again.';
    case 'TWO_WHEELERS_DISABLED':
      return "Bike pooling isn't enabled by your company, so this vehicle can't be used to offer rides.";
    case 'VERIFICATION_REQUIRED':
      return 'Your company needs to verify this vehicle before you can offer rides with it.';
    case 'INSURANCE_EXPIRED':
      return 'The insurance your company recorded for this vehicle has expired. Give your company the renewed policy so they can verify it again.';
  }
}

// ---------- Commute ----------

export function windowError(startMin: number, endMin: number): string | null {
  const len = endMin - startMin;
  if (len < MIN_WINDOW) return 'Leave a window of at least 15 minutes (the end must be after the start).';
  if (len > MAX_WINDOW) return 'Keep the window to 3 hours or less.';
  return null;
}

// ---------- Rides ----------

export function departureError(now: Date, at: Date): string | null {
  if (Number.isNaN(at.getTime())) return 'Choose a valid date and time.';
  if (at.getTime() < now.getTime() + MIN_LEAD_MINUTES * 60_000)
    return `Choose a time at least ${MIN_LEAD_MINUTES} minutes from now.`;
  if (at.getTime() > now.getTime() + MAX_ADVANCE_DAYS * 86_400_000)
    return `You can offer rides up to ${MAX_ADVANCE_DAYS} days ahead.`;
  return null;
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/** Rough running cost per km in rupees (fuel and upkeep), used only for a suggested contribution. */
const COST_PER_KM: Record<VehicleCategory, number> = { CAR: 9, TWO_WHEELER: 3 };

/**
 * A suggested share of the trip's running cost for one passenger: the cost split between the driver and the seats on offer,
 * rounded to ₹5. An estimate only; CommuteX takes no money and charges no commission.
 */
export function suggestedContribution(km: number, category: VehicleCategory, seatsOffered: number): number {
  const roadKm = km * 1.35; // roads are longer than straight lines
  const share = (roadKm * COST_PER_KM[category]) / (seatsOffered + 1);
  return Math.max(10, Math.round(share / 5) * 5);
}
