import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi } from '../../api/ApiContext';
import type { Inbox, ReportCategory } from '../../api/types';
import { useUser } from '../../auth/SessionContext';
import { Icon } from '../../components/Icon';
import { inboxChanged } from '../../components/NotificationBell';
import { PageHead } from '../../components/layouts';
import { rideRoute } from '../../components/rides';
import { useToast } from '../../components/Toast';
import {
  Banner,
  Button,
  ButtonLink,
  CardSkeleton,
  Chip,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  SelectField,
  TextAreaField,
} from '../../components/ui';
import { formatDay, formatTime } from '../../lib/time';
import { errorMessage, useAsync } from '../../lib/useAsync';

// ---------- Notifications ----------

const timeAgo = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) return `${Math.round(m / 60)} h ago`;
  return formatDay(iso);
};

export function Notifications() {
  const api = useApi();
  const navigate = useNavigate();
  const data = useAsync<Inbox>(() => api.inbox(), [api]);

  const markAll = async () => {
    await api.markRead();
    inboxChanged();
    data.reload();
  };

  return (
    <div className="page page-narrow">
      <PageHead
        title="Notifications"
        actions={
          data.status === 'ready' && data.data.unread ? (
            <Button variant="secondary" size="sm" onClick={markAll}>
              Mark all as read
            </Button>
          ) : undefined
        }
      />
      {data.status === 'loading' ? <CardSkeleton count={3} height={72} /> : null}
      {data.status === 'error' ? <ErrorState message={data.error} onRetry={data.reload} /> : null}
      {data.status === 'ready' && !data.data.items.length ? (
        <EmptyState icon="inbox" title="Nothing yet">
          Seat requests, confirmations and changes to your rides will appear here.
        </EmptyState>
      ) : null}
      {data.status === 'ready' && data.data.items.length ? (
        <div className="card stack-sm" style={{ padding: 8 }}>
          {data.data.items.map((n) => (
            <button
              key={n.id}
              type="button"
              className="choice"
              style={{ border: 0, background: n.read ? 'transparent' : 'var(--accent-soft)' }}
              onClick={async () => {
                if (!n.read) {
                  await api.markRead([n.id]).catch(() => {});
                  inboxChanged();
                }
                if (n.link) navigate(n.link);
                else data.reload();
              }}
            >
              <span className="grow">
                <strong style={{ display: 'block' }}>{n.title}</strong>
                <span className="small" style={{ display: 'block' }}>
                  {n.body}
                </span>
                <span className="tiny muted">{timeAgo(n.createdAt)}</span>
              </span>
              {!n.read ? <span className="visually-hidden">Unread</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ---------- SOS ----------

export function Sos() {
  const api = useApi();
  const user = useUser();
  const toast = useToast();
  const trips = useAsync(async () => {
    const [riding, driving] = await Promise.all([api.myTrips('upcoming'), api.myRides('upcoming')]);
    return (
      [...riding.filter((t) => t.booking.status === 'CONFIRMED').map((t) => t.ride), ...driving].sort((a, b) =>
        a.departureAt.localeCompare(b.departureAt),
      )[0] ?? null
    );
  }, [api]);
  const ride = trips.status === 'ready' ? trips.data : null;
  const contact = user.profile.emergencyContact;
  const share = ride
    ? `I'm on a CommuteX ride with ${ride.isMine ? 'coworkers' : ride.driver.name} (${user.company.name}), ${formatDay(ride.departureAt).toLowerCase()} at ${formatTime(ride.departureAt)}: ${rideRoute(ride).join(' → ')}.${ride.vehicle ? ` Vehicle: ${ride.vehicle.make} ${ride.vehicle.model}${ride.vehicle.color ? `, ${ride.vehicle.color}` : ''}, plate ending ${ride.vehicle.registrationMasked.slice(-4)}.` : ''}`
    : null;

  return (
    <div className="page page-narrow">
      <PageHead
        title="Emergency"
        subtitle="Get help fast. Please read: CommuteX has no emergency response team and cannot send help."
      />
      <a href="tel:112" className="btn btn-danger btn-lg btn-block" style={{ minHeight: 64, fontSize: 20 }}>
        <Icon name="phone" size={22} /> Call 112 (police, fire, ambulance)
      </a>
      {contact ? (
        <a href={`tel:${contact.phone}`} className="btn btn-secondary btn-lg btn-block">
          <Icon name="phone" size={20} /> Call {contact.name} ({contact.phone})
        </a>
      ) : (
        <Banner tone="warning">
          You have no emergency contact yet. <Link to="/app/account">Add one</Link> so they are one tap away.
        </Banner>
      )}
      {share ? (
        <div className="card stack-sm">
          <strong>Share your trip</strong>
          <p className="muted small">{share}</p>
          <div className="row-wrap">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                try {
                  if (navigator.share) await navigator.share({ title: 'My CommuteX trip', text: share });
                  else {
                    await navigator.clipboard.writeText(share);
                    toast('Trip details copied. Paste them to someone you trust.');
                  }
                } catch {
                  /* the person closed the share sheet */
                }
              }}
            >
              Share trip details
            </Button>
            <ButtonLink to={`/app/rides/${ride!.id}`} variant="ghost" size="sm">
              Open the ride
            </ButtonLink>
          </div>
        </div>
      ) : null}
      <div className="card stack-sm">
        <strong>When it is not an emergency</strong>
        <p className="muted small">
          To report someone&apos;s behaviour or driving, use <strong>Report</strong> on the ride page. Your
          company&apos;s admins review reports; they do not respond in real time.
        </p>
        <ButtonLink to="/app/safety" variant="ghost" size="sm">
          My reports and blocked people
        </ButtonLink>
      </div>
    </div>
  );
}

// ---------- Report dialog (used from the ride page) ----------

const CATEGORIES: { value: ReportCategory; label: string }[] = [
  { value: 'SAFETY', label: 'I felt unsafe' },
  { value: 'UNSAFE_DRIVING', label: 'Unsafe driving' },
  { value: 'HARASSMENT', label: 'Harassment or inappropriate behaviour' },
  { value: 'NO_SHOW', label: "Didn't turn up" },
  { value: 'OTHER', label: 'Something else' },
];

export function ReportDialog({
  open,
  onClose,
  subject,
  rideId,
}: {
  open: boolean;
  onClose(): void;
  subject: { id: string; name: string } | null;
  rideId: string | null;
}) {
  const api = useApi();
  const toast = useToast();
  const [category, setCategory] = useState<ReportCategory>('SAFETY');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      open={open}
      title={subject ? `Report ${subject.name}` : 'Report this ride'}
      confirmLabel="Send report"
      cancelLabel="Cancel"
      busy={busy}
      onCancel={onClose}
      onConfirm={async () => {
        if (details.trim().length < 10) return setError('Tell us a little more (at least 10 characters).');
        setBusy(true);
        setError(null);
        try {
          await api.report({ category, details, subjectUserId: subject?.id ?? null, rideId });
          toast('Report sent. Your company admins will review it.');
          setDetails('');
          onClose();
        } catch (e) {
          setError(errorMessage(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="stack-sm" style={{ color: 'var(--text)' }}>
        <p className="small muted">
          Reports go to your company&apos;s admins, not to the person. If you are in danger, call 112 first.
        </p>
        <SelectField
          label="What happened?"
          name="category"
          value={category}
          onChange={(e) => setCategory(e.target.value as ReportCategory)}
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label="Details"
          name="details"
          maxLength={1000}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          error={error}
        />
      </div>
    </ConfirmDialog>
  );
}

// ---------- My safety: reports and blocked people ----------

export function MySafety() {
  const api = useApi();
  const toast = useToast();
  const data = useAsync(async () => {
    const [reports, blocked] = await Promise.all([api.myReports(), api.blocks()]);
    return { reports, blocked };
  }, [api]);

  return (
    <div className="page page-narrow">
      <PageHead
        title="Safety"
        subtitle="Your reports and the people you have blocked."
        actions={
          <ButtonLink to="/app/sos" variant="danger" icon="phone">
            Emergency
          </ButtonLink>
        }
      />
      <Banner tone="info">
        Blocking someone hides their rides from you and yours from them, and cancels any seat between you. They are not
        told.
      </Banner>
      {data.status === 'loading' ? <CardSkeleton count={2} /> : null}
      {data.status === 'error' ? <ErrorState message={data.error} onRetry={data.reload} /> : null}
      {data.status === 'ready' ? (
        <>
          <section className="card stack-sm">
            <h3>Blocked people</h3>
            {!data.data.blocked.length ? <p className="muted small">You have not blocked anyone.</p> : null}
            {data.data.blocked.map((b) => (
              <div key={b.userId} className="row between">
                <span>{b.name}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    await api.unblock(b.userId);
                    toast(`${b.name} is unblocked.`);
                    data.reload();
                  }}
                >
                  Unblock
                </Button>
              </div>
            ))}
          </section>
          <section className="card stack-sm">
            <h3>My reports</h3>
            {!data.data.reports.length ? <p className="muted small">You have not sent any reports.</p> : null}
            {data.data.reports.map((r) => (
              <div key={r.id} className="stack-sm" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div className="row between">
                  <strong className="small">{CATEGORIES.find((c) => c.value === r.category)?.label}</strong>
                  <Chip tone={r.status === 'RESOLVED' ? 'success' : 'warning'}>
                    {r.status === 'OPEN' ? 'Sent' : r.status === 'IN_REVIEW' ? 'Being reviewed' : 'Resolved'}
                  </Chip>
                </div>
                <p className="small muted">{r.details}</p>
                {r.resolutionNote ? <p className="small">Outcome: {r.resolutionNote}</p> : null}
              </div>
            ))}
          </section>
        </>
      ) : null}
    </div>
  );
}
