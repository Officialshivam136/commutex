import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi } from '../../api/ApiContext';
import { useSession, useUser } from '../../auth/SessionContext';
import { Icon, type IconName } from '../../components/Icon';
import { AuthLayout, PageHead } from '../../components/layouts';
import { PhotoSection, ProfileForm, VerificationChips } from '../../components/profile';
import { RideCard } from '../../components/rides';
import { WeeklyRides } from '../../components/WeeklyRides';
import { useToast } from '../../components/Toast';
import {
  Avatar,
  Button,
  ButtonLink,
  CardSkeleton,
  ConfirmDialog,
  ErrorState,
  PasswordField,
} from '../../components/ui';
import { formatLongDay } from '../../lib/time';
import { errorMessage, useAsync } from '../../lib/useAsync';

// ---------- First-time profile ----------

export function ProfileSetup() {
  const user = useUser();
  const navigate = useNavigate();
  return (
    <AuthLayout>
      <div className="stack-sm">
        <h1 style={{ fontSize: 30 }}>Let&apos;s set up your profile</h1>
        <p className="muted">Coworkers at {user.company.name} see your name and role when you ride together.</p>
      </div>
      <ProfileForm initial={user.profile} submitLabel="Continue" onSaved={() => navigate('/app', { replace: true })} />
    </AuthLayout>
  );
}

// ---------- Dashboard ----------

function Nudge({
  to,
  icon,
  title,
  body,
  tone,
}: {
  to: string;
  icon: IconName;
  title: string;
  body: string;
  tone?: 'warning';
}) {
  return (
    <Link to={to} className="card card-link row" style={{ alignItems: 'center' }}>
      <span
        className="tile-icon"
        style={tone === 'warning' ? { background: 'var(--warning-soft)', color: 'var(--warning)' } : undefined}
      >
        <Icon name={icon} size={20} />
      </span>
      <div className="grow">
        <strong>{title}</strong>
        <p className="muted small">{body}</p>
      </div>
      <Icon name="chevronRight" size={18} />
    </Link>
  );
}

export function Dashboard() {
  const api = useApi();
  const user = useUser();
  const data = useAsync(async () => {
    const [vehicles, commute, trips, offering, nearby] = await Promise.all([
      api.listVehicles(),
      api.listCommute(),
      api.myTrips('upcoming'),
      api.myRides('upcoming'),
      api.searchRides({}),
    ]);
    return { vehicles, commute, trips, offering, nearby };
  }, [api]);

  const firstName = (user.profile.fullName ?? '').split(' ')[0] || 'there';
  const drives = user.profile.commuteMode === 'DRIVER' || user.profile.commuteMode === 'BOTH';
  const rides = user.profile.commuteMode === 'PASSENGER' || user.profile.commuteMode === 'BOTH';

  return (
    <div className="page">
      <div className="row between" style={{ flexWrap: 'wrap', gap: 16 }}>
        <div className="stack-sm">
          <h1 style={{ fontSize: 'clamp(26px, 3vw, 32px)' }}>Hi, {firstName}</h1>
          <VerificationChips
            emailVerified={user.emailVerified}
            companyApproved={user.companyApproved}
            companyName={user.company.name}
          />
        </div>
        <div className="row-wrap">
          {rides ? (
            <ButtonLink to="/app/find" icon="search">
              Find a ride
            </ButtonLink>
          ) : null}
          {drives ? (
            <ButtonLink to="/app/offer" variant={rides ? 'secondary' : 'primary'} icon="plus">
              Offer a ride
            </ButtonLink>
          ) : null}
        </div>
      </div>

      {data.status === 'loading' ? <CardSkeleton count={3} height={96} /> : null}
      {data.status === 'error' ? <ErrorState message={data.error} onRetry={data.reload} /> : null}
      {data.status === 'ready' ? (
        <>
          {(() => {
            const nudges = [];
            if (!data.data.commute.length) {
              nudges.push(
                <Nudge
                  key="c"
                  to="/app/commute"
                  icon="route"
                  title="Set up your commute"
                  body="Tell us your area, office and usual times, and we will show rides that suit you."
                />,
              );
            }
            if (drives && !data.data.vehicles.length) {
              nudges.push(
                <Nudge
                  key="v"
                  to="/app/vehicles/new"
                  icon="car"
                  title="Add your vehicle"
                  body="You said you will offer rides. Add the car or bike you commute in."
                />,
              );
            }
            if (!user.profile.emergencyContact) {
              nudges.push(
                <Nudge
                  key="e"
                  to="/app/account"
                  icon="phone"
                  title="Add an emergency contact"
                  body="Takes a minute, and you can change it any time."
                  tone="warning"
                />,
              );
            }
            return nudges.length ? <div className="stack">{nudges}</div> : null;
          })()}

          {data.data.trips.length || data.data.offering.length ? (
            <section className="stack">
              <div className="row between">
                <h2 style={{ fontSize: 20 }}>Coming up</h2>
                <Link to="/app/rides" className="small">
                  All my rides
                </Link>
              </div>
              <div className="grid-2">
                {[
                  ...data.data.trips.map((t) => ({
                    at: t.ride.departureAt,
                    el: <RideCard key={`t-${t.booking.id}`} ride={t.ride} booking={t.booking} />,
                  })),
                  ...data.data.offering.map((r) => ({
                    at: r.departureAt,
                    el: <RideCard key={`o-${r.id}`} ride={r} />,
                  })),
                ]
                  .sort((a, b) => a.at.localeCompare(b.at))
                  .slice(0, 4)
                  .map((x) => x.el)}
              </div>
            </section>
          ) : null}

          {rides ? (
            <section className="stack">
              <div className="row between">
                <h2 style={{ fontSize: 20 }}>Rides leaving soon</h2>
                <Link to="/app/find" className="small">
                  See all
                </Link>
              </div>
              {data.data.nearby.length ? (
                <div className="grid-2">
                  {data.data.nearby.slice(0, 4).map((r) => (
                    <RideCard key={r.id} ride={r} />
                  ))}
                </div>
              ) : (
                <div className="card muted">
                  No coworker is offering a ride right now. Check back later, or offer one yourself.
                </div>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

// ---------- My rides ----------

export function MyRides() {
  const api = useApi();
  const user = useUser();
  const drives = user.profile.commuteMode !== 'PASSENGER';
  const [tab, setTab] = useState<'trips' | 'offering'>('trips');
  const [scope, setScope] = useState<'upcoming' | 'past'>('upcoming');
  const data = useAsync(
    async () =>
      tab === 'trips' ? { trips: await api.myTrips(scope), rides: [] } : { trips: [], rides: await api.myRides(scope) },
    [api, tab, scope],
  );

  return (
    <div className="page">
      <PageHead title="My rides" subtitle="Seats you have asked for, and rides you offer." />
      <div className="row-wrap between">
        <div className="segmented" role="tablist" aria-label="Rides">
          <button
            role="tab"
            aria-selected={tab === 'trips'}
            aria-pressed={tab === 'trips'}
            onClick={() => setTab('trips')}
          >
            Riding
          </button>
          {drives ? (
            <button
              role="tab"
              aria-selected={tab === 'offering'}
              aria-pressed={tab === 'offering'}
              onClick={() => setTab('offering')}
            >
              Driving
            </button>
          ) : null}
        </div>
        <div className="segmented" aria-label="When">
          <button aria-pressed={scope === 'upcoming'} onClick={() => setScope('upcoming')}>
            Upcoming
          </button>
          <button aria-pressed={scope === 'past'} onClick={() => setScope('past')}>
            Past
          </button>
        </div>
      </div>
      {data.status === 'loading' ? <CardSkeleton /> : null}
      {data.status === 'error' ? <ErrorState message={data.error} onRetry={data.reload} /> : null}
      {data.status === 'ready' && tab === 'trips' ? (
        data.data.trips.length ? (
          <div className="grid-2">
            {data.data.trips.map((t) => (
              <RideCard key={t.booking.id} ride={t.ride} booking={t.booking} />
            ))}
          </div>
        ) : (
          <div className="card state">
            <div className="state-icon">
              <Icon name="seat" size={26} />
            </div>
            <h3>{scope === 'upcoming' ? 'No upcoming trips' : 'No past trips yet'}</h3>
            <p className="muted">
              {scope === 'upcoming'
                ? 'Find a coworker going your way and ask for a seat.'
                : 'Trips you take will appear here.'}
            </p>
            {scope === 'upcoming' ? <ButtonLink to="/app/find">Find a ride</ButtonLink> : null}
          </div>
        )
      ) : null}
      {tab === 'offering' && scope === 'upcoming' ? <WeeklyRides onChange={data.reload} /> : null}
      {data.status === 'ready' && tab === 'offering' ? (
        data.data.rides.length ? (
          <div className="grid-2">
            {data.data.rides.map((r) => (
              <RideCard key={r.id} ride={r} />
            ))}
          </div>
        ) : (
          <div className="card state">
            <div className="state-icon">
              <Icon name="car" size={26} />
            </div>
            <h3>{scope === 'upcoming' ? 'You are not offering any rides' : 'No past rides yet'}</h3>
            <p className="muted">
              {scope === 'upcoming'
                ? 'Have empty seats on your way in? Offer them to coworkers.'
                : 'Rides you offer will appear here.'}
            </p>
            {scope === 'upcoming' ? <ButtonLink to="/app/offer">Offer a ride</ButtonLink> : null}
          </div>
        )
      ) : null}
    </div>
  );
}

// ---------- Account ----------

export function Account() {
  const user = useUser();
  const api = useApi();
  const { setUser, signOut } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const p = user.profile;
  const modeLabel = { DRIVER: 'Offers rides', PASSENGER: 'Finds rides', BOTH: 'Offers and finds rides' }[
    p.commuteMode ?? 'BOTH'
  ];

  return (
    <div className="page page-narrow">
      <PageHead title="Account" />
      <div className="card row" style={{ flexWrap: 'wrap' }}>
        <Avatar name={p.fullName ?? user.email} photoUrl={p.photoUrl} size={64} approved={user.companyApproved} />
        <div className="stack-sm grow">
          <h2 style={{ fontSize: 22 }}>{p.fullName}</h2>
          <span className="muted small">
            {[p.designation, user.company.name].filter(Boolean).join(' · ')} · {user.email}
          </span>
          <VerificationChips
            emailVerified={user.emailVerified}
            companyApproved={user.companyApproved}
            companyName={user.company.name}
          />
        </div>
      </div>

      <PhotoSection />

      {editing ? (
        <div className="card stack">
          <div className="row between">
            <h3>Edit profile</h3>
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
          <ProfileForm
            initial={p}
            submitLabel="Save changes"
            onSaved={() => {
              setEditing(false);
              toast('Profile saved.');
            }}
          />
        </div>
      ) : (
        <div className="card stack">
          <div className="row between">
            <h3>Profile</h3>
            <Button variant="secondary" size="sm" icon="edit" onClick={() => setEditing(true)}>
              Edit
            </Button>
          </div>
          <dl className="kv">
            <dt>How you commute</dt>
            <dd>{modeLabel}</dd>
            <dt>Phone</dt>
            <dd>{p.phone ?? <span className="muted">Not added</span>}</dd>
            <dt>Emergency contact</dt>
            <dd>
              {p.emergencyContact ? (
                `${p.emergencyContact.name}, ${p.emergencyContact.phone}`
              ) : (
                <span className="muted">Not added</span>
              )}
            </dd>
          </dl>
          <p className="muted small">
            Your phone number and emergency contact are never shown to coworkers or your company.
          </p>
        </div>
      )}

      <div className="card stack-sm">
        {[
          ['/app/commute', 'route', 'My commute'],
          ['/app/vehicles', 'car', 'My vehicles'],
          ['/app/notifications', 'bell', 'Notifications'],
          ['/app/safety', 'shield', 'Safety: reports and blocked people'],
          ...(user.role === 'COMPANY_ADMIN' || user.role === 'PLATFORM_ADMIN'
            ? [['/admin', 'settings', 'Company admin']]
            : []),
          ['/privacy', 'eyeOff', 'Privacy notice'],
          ['/terms', 'list', 'Terms of use'],
        ].map(([to, icon, label]) => (
          <Link key={to} to={to} className="side-link">
            <Icon name={icon as IconName} size={19} /> <span className="grow">{label}</span>{' '}
            <Icon name="chevronRight" size={16} />
          </Link>
        ))}
        <button
          type="button"
          className="side-link"
          style={{ border: 0, background: 'none', cursor: 'pointer', width: '100%' }}
          onClick={async () => {
            await signOut();
            navigate('/');
          }}
        >
          <Icon name="logout" size={19} />{' '}
          <span className="grow" style={{ textAlign: 'left' }}>
            Sign out
          </span>
        </button>
      </div>

      <div className="card stack-sm">
        <h3>Delete account</h3>
        <p className="muted small">
          This removes your profile, photo, vehicles and commute, and cancels rides you offer and seats you hold. You
          have 7 days to change your mind.
        </p>
        <div>
          <Button variant="danger-ghost" icon="trash" onClick={() => setDeleting(true)}>
            Delete my account
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={deleting}
        title="Delete your account?"
        confirmLabel="Delete account"
        danger
        busy={busy}
        onCancel={() => {
          setDeleting(false);
          setPassword('');
          setDeleteError(null);
        }}
        onConfirm={async () => {
          setBusy(true);
          setDeleteError(null);
          try {
            const when = await api.deleteAccount(password);
            setUser(null);
            toast(
              when
                ? `Your account will be deleted on ${formatLongDay(when)}. Sign in before then to keep it.`
                : 'Your account has been deleted.',
            );
            navigate('/', { replace: true });
          } catch (err) {
            setDeleteError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="stack-sm">
          <p>
            You will be signed out and your rides and seats are cancelled now. Everything else is deleted after a 7-day
            grace period; sign in before then to keep your account. Enter your password to confirm.
          </p>
          <PasswordField
            label="Password"
            name="delete-password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={deleteError}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
