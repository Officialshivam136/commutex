import { useId } from 'react';
import type { VehicleCategory } from '../api/types';

/** Original vector drawings of a hatchback and a scooter, tinted with the vehicle's colour. No photos, no brands. */

const PAINT: [RegExp, string][] = [
  [/white|pearl/i, '#f4f5f7'],
  [/silver/i, '#c3c8cf'],
  [/grey|gray/i, '#7d8590'],
  [/black/i, '#2b2f36'],
  [/red|maroon/i, '#d64545'],
  [/blue|navy/i, '#3b6fd8'],
  [/green/i, '#2f9e6e'],
  [/yellow/i, '#f2c230'],
  [/orange/i, '#f08a2c'],
  [/brown|bronze/i, '#8a5a3c'],
  [/beige|gold|champagne/i, '#d8c08e'],
];

/** A colour for the drawing from what the owner typed ("Pearl white", "Grey"...), or the brand green. */
export function paintFor(color: string | null | undefined): string {
  if (!color) return '#16a37b';
  return PAINT.find(([re]) => re.test(color))?.[1] ?? '#16a37b';
}

const darker = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.round(v * 0.72));
  return `#${((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0')}`;
};

function Wheel({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g className="wheel">
      <circle cx={cx} cy={cy} r={r} fill="#1f2328" />
      <circle cx={cx} cy={cy} r={r * 0.55} fill="#aeb4bd" />
      <path
        d={`M${cx - r * 0.5} ${cy}H${cx + r * 0.5}M${cx} ${cy - r * 0.5}V${cy + r * 0.5}`}
        stroke="#6b7280"
        strokeWidth={2}
      />
      <circle cx={cx} cy={cy} r={r * 0.15} fill="#4b5563" />
    </g>
  );
}

/** The car as an SVG group in a 200 x 90 box, for use inside other drawings. */
export function CarShape({ paint }: { paint: string }) {
  const shade = darker(paint);
  return (
    <g>
      <ellipse cx={102} cy={84} rx={86} ry={4} fill="#000" opacity={0.12} />
      <path
        d="M14 62Q14 48 28 46L58 43L78 23Q84 17 95 17H136Q147 17 153 25L167 43L181 46Q191 48 191 60V66Q191 71 186 71H19Q14 71 14 66Z"
        fill={paint}
        stroke={shade}
        strokeWidth={2}
      />
      <path d="M16 60H189" stroke={shade} strokeWidth={1.5} opacity={0.5} />
      <path d="M84 25Q88 21 95 21H114V43H66Z" fill="#a9d4f5" opacity={0.92} />
      <path d="M120 21H136Q143 21 148 27L160 43H120Z" fill="#a9d4f5" opacity={0.92} />
      <path d="M90 24L80 40" stroke="#fff" strokeWidth={3} opacity={0.45} strokeLinecap="round" />
      <path d="M117 21V68M70 46V66" stroke={shade} strokeWidth={1.5} opacity={0.7} />
      <rect x={124} y={49} width={10} height={3} rx={1.5} fill={shade} />
      <rect x={92} y={49} width={10} height={3} rx={1.5} fill={shade} />
      <path d="M181 50H189V56H183Q181 56 181 54Z" fill="#ffe27a" />
      <path d="M16 51H22V57H16Z" fill="#e5484d" />
      <Wheel cx={52} cy={70} r={14} />
      <Wheel cx={155} cy={70} r={14} />
    </g>
  );
}

/** The scooter as an SVG group in a 200 x 90 box. */
export function ScooterShape({ paint }: { paint: string }) {
  const shade = darker(paint);
  return (
    <g>
      <ellipse cx={100} cy={86} rx={80} ry={3.5} fill="#000" opacity={0.12} />
      <path d="M140 18L156 58" stroke="#4b5563" strokeWidth={5} strokeLinecap="round" />
      <path d="M128 16H150" stroke="#1f2328" strokeWidth={5} strokeLinecap="round" />
      <path d="M144 26Q164 30 166 50Q150 46 146 34Z" fill={paint} stroke={shade} strokeWidth={2} />
      <path
        d="M34 56Q36 40 58 38L88 37Q96 37 98 44L104 58H134L142 40L150 44L140 66H40Q32 66 34 56Z"
        fill={paint}
        stroke={shade}
        strokeWidth={2}
      />
      <path d="M50 37Q52 28 64 28H90Q96 28 96 34V37H50Z" fill="#2b2f36" />
      <path d="M150 30H158" stroke="#ffe27a" strokeWidth={4} strokeLinecap="round" />
      <Wheel cx={56} cy={70} r={15} />
      <Wheel cx={152} cy={70} r={15} />
    </g>
  );
}

export function VehicleArt({
  category,
  color,
  width = 120,
  title,
}: {
  category: VehicleCategory;
  color: string | null;
  width?: number;
  /** When given, the drawing is announced; otherwise it is decorative. */
  title?: string;
}) {
  const paint = paintFor(color);
  return (
    <svg
      className="vehicle-art"
      viewBox="0 0 200 90"
      width={width}
      height={(width * 90) / 200}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {category === 'CAR' ? <CarShape paint={paint} /> : <ScooterShape paint={paint} />}
    </svg>
  );
}

/**
 * An animated street: the office on the right, cars and a scooter driving in. Decorative; the motion stops for
 * people who ask their system for reduced motion.
 */
export function CommuteScene({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      className={`commute-scene ${className ?? ''}`}
      viewBox="0 0 600 260"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id={`sky${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--scene-sky-top, #dff3ea)" />
          <stop offset="1" stopColor="var(--scene-sky-bottom, #f6fbf8)" />
        </linearGradient>
        <clipPath id={`clip${id}`}>
          <rect width="600" height="260" rx="24" />
        </clipPath>
      </defs>
      <g clipPath={`url(#clip${id})`}>
        <rect width="600" height="260" fill={`url(#sky${id})`} />
        <circle className="scene-sun" cx="92" cy="62" r="26" fill="#ffd36b" opacity="0.9" />
        <g className="scene-cloud" opacity="0.9">
          <ellipse cx="230" cy="52" rx="34" ry="11" fill="#fff" />
          <ellipse cx="252" cy="44" rx="22" ry="12" fill="#fff" />
        </g>
        {/* skyline */}
        <g fill="var(--scene-city, #b9dccd)">
          <rect x="20" y="110" width="40" height="80" rx="3" />
          <rect x="66" y="90" width="30" height="100" rx="3" />
          <rect x="102" y="120" width="46" height="70" rx="3" />
          <rect x="160" y="100" width="28" height="90" rx="3" />
          <rect x="196" y="128" width="50" height="62" rx="3" />
          <rect x="254" y="108" width="34" height="82" rx="3" />
          <rect x="296" y="124" width="44" height="66" rx="3" />
        </g>
        {/* the office */}
        <g>
          <rect x="420" y="48" width="140" height="142" rx="6" fill="var(--scene-office, #0f8a65)" />
          <rect x="460" y="34" width="60" height="18" rx="4" fill="var(--scene-office, #0f8a65)" />
          {Array.from({ length: 5 }).flatMap((_, r) =>
            Array.from({ length: 5 }).map((__, c) => (
              <rect
                key={`${r}-${c}`}
                className={(r + c) % 3 === 0 ? 'scene-window lit' : 'scene-window'}
                x={434 + c * 25}
                y={62 + r * 22}
                width="15"
                height="12"
                rx="2"
              />
            )),
          )}
          <rect x="476" y="160" width="28" height="30" rx="3" fill="#e6f5ef" />
        </g>
        {/* road */}
        <rect y="190" width="600" height="70" fill="var(--scene-road, #3a4048)" />
        <path className="scene-lane" d="M0 226H600" stroke="#f5f6f7" strokeWidth="4" strokeDasharray="26 22" />
        <rect y="186" width="600" height="6" fill="var(--scene-kerb, #cfd6dd)" />
        {/* traffic, driving to the office */}
        <g className="scene-drive scene-drive-1">
          <g transform="translate(0 176) scale(0.55)">
            <CarShape paint="#f4f5f7" />
          </g>
        </g>
        <g className="scene-drive scene-drive-2">
          <g transform="translate(0 196) scale(0.5)">
            <ScooterShape paint="#f2c230" />
          </g>
        </g>
        <g className="scene-drive scene-drive-3">
          <g transform="translate(0 200) scale(0.6)">
            <CarShape paint="#3b6fd8" />
          </g>
        </g>
      </g>
    </svg>
  );
}
