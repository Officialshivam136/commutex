import { useEffect, useRef, useState } from 'react';
import { useApi } from '../api/ApiContext';
import type { Ride, SharedLocation } from '../api/types';
import { ReportDialog } from '../pages/app/SafetyPages';
import { Icon } from './Icon';
import { InteractiveMap } from './InteractiveMap';
import { useToast } from './Toast';
import { Banner, Button, ConfirmDialog, TextAreaField } from './ui';
import { errorMessage } from '../lib/useAsync';

const SHARE_BEFORE_MS = 30 * 60_000;
const SHARE_AFTER_MS = 3 * 60 * 60_000;
const RATE_WITHIN_MS = 7 * 24 * 60 * 60_000;
const SEND_EVERY_MS = 30_000;

/** The other people on this ride, as the viewer may see them: the driver for a confirmed rider, confirmed riders for the driver. */
export function otherPeople(ride: Ride): { id: string; name: string }[] {
  if (ride.isMine)
    return ride.requests
      .filter((b) => b.status === 'CONFIRMED')
      .map((b) => ({ id: b.passenger.id, name: b.passenger.name }));
  if (ride.myBooking?.status === 'CONFIRMED') return [{ id: ride.driver.id, name: ride.driver.name }];
  return [];
}

const isParticipant = (ride: Ride) => ride.isMine || ride.myBooking?.status === 'CONFIRMED';

/** "★ 4.6 · 12 ratings", shown only once there are enough ratings to mean something (the server decides). */
export function DriverRating({ ride }: { ride: Ride }) {
  const r = ride.driver.rating;
  if (!r) return null;
  return (
    <span className="small muted row" style={{ gap: 4, display: 'inline-flex' }}>
      <span style={{ color: '#e2a400' }}>
        <Icon name="star" size={14} />
      </span>
      {r.average.toFixed(1)} · {r.count} ratings
    </span>
  );
}

// ---------- Rating ----------

function Stars({ value, onChange, label }: { value: number; onChange(v: number): void; label: string }) {
  return (
    <div className="stars" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
          className={`star-btn ${n <= value ? 'on' : ''}`}
          onClick={() => onChange(n)}
        >
          <Icon name="star" size={24} />
        </button>
      ))}
    </div>
  );
}

function RateOne({ ride, person, onDone }: { ride: Ride; person: { id: string; name: string }; onDone(): void }) {
  const api = useApi();
  const toast = useToast();
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="stack-sm" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
      <strong className="small">{person.name}</strong>
      <Stars value={score} onChange={setScore} label={`Rate ${person.name}`} />
      {score ? (
        <>
          <TextAreaField
            label="Anything to add? (optional, only admins see it)"
            name={`comment-${person.id}`}
            maxLength={300}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <div>
            <Button
              size="sm"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await api.rate(ride.id, person.id, score, comment.trim() || null);
                  toast(`Thanks. Your rating for ${person.name} is saved.`);
                  onDone();
                } catch (e) {
                  setError(errorMessage(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Save rating
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** After the ride has left (for 7 days), participants can rate each other once. */
export function RatePanel({ ride, onRated }: { ride: Ride; onRated(): void }) {
  const left = new Date(ride.departureAt).getTime();
  const now = Date.now();
  if (ride.state === 'CANCELLED' || now < left || now > left + RATE_WITHIN_MS || !isParticipant(ride)) return null;
  const todo = otherPeople(ride).filter((p) => !(ride.ratedIds ?? []).includes(p.id));
  if (!otherPeople(ride).length) return null;
  return (
    <div className="card stack-sm">
      <h3>How was the ride?</h3>
      {todo.length ? (
        <>
          <p className="muted small">
            Ratings are private. People only see a driver&apos;s average once they have at least 3.
          </p>
          {todo.map((p) => (
            <RateOne key={p.id} ride={ride} person={p} onDone={onRated} />
          ))}
        </>
      ) : (
        <p className="muted small">Thanks, you have rated everyone on this ride.</p>
      )}
    </div>
  );
}

// ---------- Live location ----------

/**
 * Location sharing for one ride, only after the person turns it on, only from 30 minutes before departure until
 * 3 hours after, and only while this page is open. Leaving the page or pressing Stop deletes the shared position.
 */
export function LiveLocation({ ride }: { ride: Ride }) {
  const api = useApi();
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [others, setOthers] = useState<SharedLocation[]>([]);
  const [mine, setMine] = useState<{ lat: number; lng: number } | null>(null);
  const watch = useRef<number | null>(null);
  const lastSent = useRef(0);

  const dep = new Date(ride.departureAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const inWindow = ride.state !== 'CANCELLED' && now >= dep - SHARE_BEFORE_MS && now <= dep + SHARE_AFTER_MS;
  const participant = isParticipant(ride) && otherPeople(ride).length > 0;

  const stop = (silent = false) => {
    if (watch.current !== null) navigator.geolocation?.clearWatch(watch.current);
    watch.current = null;
    lastSent.current = 0;
    setSharing(false);
    setMine(null);
    if (!silent) void api.stopSharing(ride.id).catch(() => {});
  };

  // Stop sharing when leaving the page or when the window closes.
  useEffect(
    () => () => {
      if (watch.current !== null) {
        navigator.geolocation?.clearWatch(watch.current);
        void api.stopSharing(ride.id).catch(() => {});
      }
    },
    [api, ride.id],
  );
  useEffect(() => {
    if (!inWindow && watch.current !== null) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inWindow]);

  // Others' positions, every 20 seconds while in the window.
  useEffect(() => {
    if (!inWindow || !participant) return;
    let live = true;
    const load = () =>
      api
        .rideLocations(ride.id)
        .then((l) => live && setOthers(l))
        .catch(() => {});
    void load();
    const t = setInterval(load, 20_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [api, ride.id, inWindow, participant]);

  if (!participant || !inWindow) return null;

  const start = () => {
    setError(null);
    if (!navigator.geolocation) return setError('This browser cannot share location.');
    setSharing(true);
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        setMine({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        const t = Date.now();
        if (t - lastSent.current < SEND_EVERY_MS) return;
        lastSent.current = t;
        api
          .shareLocation(ride.id, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: Math.round(pos.coords.accuracy),
          })
          .catch((e) => {
            setError(errorMessage(e));
            stop(true);
          });
      },
      (e) => {
        setError(
          e.code === e.PERMISSION_DENIED
            ? 'Location permission was refused. You can allow it in your browser settings.'
            : 'Could not get your location.',
        );
        stop(true);
      },
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 },
    );
  };

  const shown = others.filter((o) => o.userId !== (ride.isMine ? ride.driver.id : ride.myBooking?.passenger.id));

  return (
    <div className="card stack-sm">
      <div className="row">
        <Icon name="pin" size={18} />
        <h3>Live location</h3>
      </div>
      <p className="small muted">
        Share where you are with the people on this ride only, until 3 hours after departure. It stops when you leave
        this page or press Stop, and the position is deleted. Your company admins cannot see it.
      </p>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {sharing ? (
        <div className="row-wrap">
          <span className="small" role="status">
            Sharing your location…
          </span>
          <Button size="sm" variant="secondary" onClick={() => stop()}>
            Stop sharing
          </Button>
        </div>
      ) : (
        <div>
          <Button size="sm" variant="secondary" icon="pin" onClick={start}>
            Share my location for this ride
          </Button>
        </div>
      )}
      {shown.length || (sharing && mine) ? (
        <InteractiveMap
          height={220}
          label="Map of where the people on this ride are, from their last shared position."
          points={[
            ...shown.map((o) => ({
              id: o.userId,
              lat: o.lat,
              lng: o.lng,
              label: `${o.name}, ${Math.max(0, Math.round((Date.now() - new Date(o.updatedAt).getTime()) / 60_000))} min ago`,
              kind: 'person' as const,
            })),
            ...(sharing && mine ? [{ id: 'me', lat: mine.lat, lng: mine.lng, label: 'You', kind: 'me' as const }] : []),
          ]}
        />
      ) : null}
      {shown.length ? (
        <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {shown.map((o) => (
            <li key={o.userId} className="row between small">
              <span>
                <strong>{o.name}</strong> · updated{' '}
                {Math.max(0, Math.round((Date.now() - new Date(o.updatedAt).getTime()) / 60_000))} min ago
              </span>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${o.lat.toFixed(5)},${o.lng.toFixed(5)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open in Maps
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small muted">No one else on this ride is sharing right now.</p>
      )}
    </div>
  );
}

// ---------- Report and block ----------

export function ReportBlock({ ride, onBlocked }: { ride: Ride; onBlocked(): void }) {
  const api = useApi();
  const toast = useToast();
  const people = ride.isMine ? otherPeople(ride) : [{ id: ride.driver.id, name: ride.driver.name }];
  const [reporting, setReporting] = useState<{ id: string; name: string } | null | undefined>(undefined);
  const [blocking, setBlocking] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!people.length) return null;
  return (
    <>
      <div className="stack-sm">
        {people.map((p) => (
          <div key={p.id} className="row-wrap">
            <Button size="sm" variant="ghost" icon="flag" onClick={() => setReporting(p)}>
              Report {p.name.split(' ')[0]}
            </Button>
            <Button size="sm" variant="ghost" icon="slash" onClick={() => setBlocking(p)}>
              Block {p.name.split(' ')[0]}
            </Button>
          </div>
        ))}
      </div>
      <ReportDialog
        open={reporting !== undefined}
        onClose={() => setReporting(undefined)}
        subject={reporting ?? null}
        rideId={ride.id}
      />
      <ConfirmDialog
        open={!!blocking}
        title={`Block ${blocking?.name ?? ''}?`}
        confirmLabel="Block"
        cancelLabel="Cancel"
        danger
        busy={busy}
        onCancel={() => setBlocking(null)}
        onConfirm={async () => {
          if (!blocking) return;
          setBusy(true);
          try {
            await api.block(blocking.id);
            toast(`${blocking.name} is blocked. You won't see each other's rides.`);
            setBlocking(null);
            onBlocked();
          } catch (e) {
            toast(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        You won&apos;t see each other&apos;s rides, and any seat between you is cancelled. They are not told. You can
        unblock them from Safety.
      </ConfirmDialog>
    </>
  );
}
