import { useCallback, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CarShape } from './Illustrations';

const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** How long the success moment stays before moving on: short, so it never feels like a wait. */
function holdMs(): number {
  if (import.meta.env.MODE === 'test') return 0;
  return reducedMotion() ? 350 : 1100;
}

function SuccessOverlay({ title, body }: { title: string; body?: string }) {
  return (
    <div className="celebrate" role="status" aria-live="assertive">
      <div className="celebrate-card">
        <svg className="celebrate-check" viewBox="0 0 52 52" aria-hidden="true">
          <circle className="celebrate-check-ring" cx="26" cy="26" r="23" />
          <path className="celebrate-check-tick" d="M15 27l7 7 15-16" />
        </svg>
        <strong className="celebrate-title">{title}</strong>
        {body ? <span className="celebrate-body">{body}</span> : null}
        <svg className="celebrate-road" viewBox="0 0 300 50" aria-hidden="true">
          <path d="M0 44H300" stroke="currentColor" strokeWidth="2" strokeDasharray="10 8" opacity="0.35" />
          <g className="celebrate-car">
            <g transform="translate(0 2) scale(0.42)">
              <CarShape paint="#16a37b" />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}

/**
 * A short success moment (tick drawing in, a car driving off) before moving on after sign-in, sign-up and similar.
 * `await celebrate(...)` resolves when it is time to navigate.
 */
export function useCelebration(): [ReactNode, (title: string, body?: string) => Promise<void>] {
  const [shown, setShown] = useState<{ title: string; body?: string } | null>(null);
  const celebrate = useCallback((title: string, body?: string) => {
    const ms = holdMs();
    if (!ms) return Promise.resolve();
    setShown({ title, body });
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        resolve();
        // Hide again in case this page stays (it normally unmounts when we navigate).
        setTimeout(() => setShown(null), 50);
      }, ms),
    );
  }, []);
  // Rendered at the page root: an animated ancestor would otherwise trap the fixed overlay inside it.
  return [
    shown ? createPortal(<SuccessOverlay title={shown.title} body={shown.body} />, document.body) : null,
    celebrate,
  ];
}
