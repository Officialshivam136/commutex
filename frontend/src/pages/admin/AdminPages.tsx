import { useState, type FormEvent, type ReactNode } from 'react';
import { NavLink, Navigate, Outlet } from 'react-router-dom';
import { useAdminApi } from '../../api/ApiContext';
import type { AdminApi } from '../../api/adminApi';
import type {
  AdminCompany,
  AdminPerson,
  AdminPlace,
  AdminReport,
  AdminVehicle,
  Page,
  ReportCategory,
  UserStatus,
} from '../../api/types';
import { useUser } from '../../auth/SessionContext';
import { InteractiveMap } from '../../components/InteractiveMap';
import { PageHead } from '../../components/layouts';
import { useToast } from '../../components/Toast';
import {
  Banner,
  Button,
  CardSkeleton,
  Chip,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  SelectField,
  TextAreaField,
  TextField,
} from '../../components/ui';
import { formatLongDay, formatTime } from '../../lib/time';
import { errorMessage, useAsync } from '../../lib/useAsync';

const when = (iso: string) => `${formatLongDay(iso)}, ${formatTime(iso)}`;

/** The admin client; pages under the shell only render once it exists. */
function useAdmin(): AdminApi {
  const a = useAdminApi();
  if (!a) throw new Error('Admin pages need the CommuteX server.');
  return a;
}

/** Runs one admin action with a busy key, a toast on success, and an error message on failure. */
function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>, done: string, after?: () => void) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      toast(done);
      after?.();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, run, setError };
}

function Pager<T>({ page, onPage }: { page: Page<T>; onPage(n: number): void }) {
  const pages = Math.max(1, Math.ceil(page.total / page.pageSize));
  if (pages === 1) return null;
  return (
    <div className="row" style={{ justifyContent: 'center' }}>
      <Button size="sm" variant="secondary" disabled={page.page <= 1} onClick={() => onPage(page.page - 1)}>
        Previous
      </Button>
      <span className="small muted">
        Page {page.page} of {pages}
      </span>
      <Button size="sm" variant="secondary" disabled={page.page >= pages} onClick={() => onPage(page.page + 1)}>
        Next
      </Button>
    </div>
  );
}

function Loading<T>({ state, children }: { state: ReturnType<typeof useAsync<T>>; children(data: T): ReactNode }) {
  if (state.status === 'loading') return <CardSkeleton count={2} />;
  if (state.status === 'error') return <ErrorState message={state.error} onRetry={state.reload} />;
  return <>{children(state.data)}</>;
}

// ---------- Shell ----------

export function AdminShell() {
  const user = useUser();
  const admin = useAdminApi();
  const isAdmin = user.role === 'COMPANY_ADMIN' || user.role === 'PLATFORM_ADMIN';
  if (!isAdmin) return <Navigate to="/app" replace />;
  const tabs: [string, string][] = [
    ['/admin', 'Overview'],
    ['/admin/people', 'People'],
    ['/admin/vehicles', 'Vehicles'],
    ['/admin/places', 'Places and policy'],
    ['/admin/reports', 'Reports'],
    ['/admin/audit', 'Audit log'],
  ];
  if (user.role === 'PLATFORM_ADMIN') tabs.push(['/admin/companies', 'All companies']);
  return (
    <div className="page">
      <PageHead
        title="Company admin"
        subtitle={`${user.company.name}. You see work details only: never home addresses or anyone's trips.`}
      />
      {admin ? (
        <>
          <nav className="admin-tabs" aria-label="Admin sections">
            {tabs.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/admin'} className={({ isActive }) => (isActive ? 'active' : '')}>
                {label}
              </NavLink>
            ))}
          </nav>
          <Outlet />
        </>
      ) : (
        <EmptyState icon="settings" title="Admin needs the CommuteX server">
          The in-browser demo has no admin tools. Run the site with the server to manage your company.
        </EmptyState>
      )}
    </div>
  );
}

// ---------- Overview ----------

export function AdminOverviewPage() {
  const admin = useAdmin();
  const data = useAsync(() => admin.overview(), [admin]);
  return (
    <Loading state={data}>
      {(o) => (
        <>
          <div className="stat-grid">
            <div className="card stat">
              <strong>{o.people.active}</strong>
              <span className="small muted">Active members</span>
            </div>
            <div className="card stat">
              <strong>{o.people.waitingForApproval}</strong>
              <span className="small muted">Waiting for approval</span>
            </div>
            <div className="card stat">
              <strong>{o.vehiclesToReview}</strong>
              <span className="small muted">Vehicles to review</span>
            </div>
            <div className="card stat">
              <strong>{o.openReports}</strong>
              <span className="small muted">Open reports</span>
            </div>
          </div>
          <div className="card stack-sm">
            <h3>Last 30 days</h3>
            <div className="stat-grid">
              <div>
                <strong style={{ fontSize: 22 }}>{o.last30Days.ridesOffered}</strong>
                <div className="small muted">Rides offered</div>
              </div>
              <div>
                <strong style={{ fontSize: 22 }}>{o.last30Days.seatsShared}</strong>
                <div className="small muted">Seats shared</div>
              </div>
              <div>
                <strong style={{ fontSize: 22 }}>{o.last30Days.carKmAvoided.toLocaleString('en-IN')} km</strong>
                <div className="small muted">Car travel avoided (estimate)</div>
              </div>
              <div>
                <strong style={{ fontSize: 22 }}>{o.last30Days.co2KgAvoided.toLocaleString('en-IN')} kg</strong>
                <div className="small muted">CO₂ avoided (estimate)</div>
              </div>
            </div>
          </div>
          <div className="card stack-sm">
            <h3>Riders by area</h3>
            <p className="small muted">{o.areasNote}</p>
            {o.areas.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Area</th>
                      <th>Riders</th>
                    </tr>
                  </thead>
                  <tbody>
                    {o.areas.map((a) => (
                      <tr key={a.area}>
                        <td>{a.area}</td>
                        <td>{a.riders}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="small muted">No area has enough riders to show yet.</p>
            )}
          </div>
        </>
      )}
    </Loading>
  );
}

// ---------- People ----------

const STATUS_LABEL: Record<UserStatus, string> = {
  PENDING_EMAIL: 'Email not verified',
  PENDING_APPROVAL: 'Waiting for approval',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  DELETION_PENDING: 'Leaving (deletion scheduled)',
};

export function AdminPeoplePage() {
  const admin = useAdmin();
  const me = useUser();
  const [status, setStatus] = useState<UserStatus | ''>('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [pageNo, setPageNo] = useState(1);
  const data = useAsync(
    () => admin.people({ status: status || undefined, search: query || undefined, page: pageNo }),
    [admin, status, query, pageNo],
  );
  const { busy, error, run } = useAction();
  const [suspending, setSuspending] = useState<AdminPerson | null>(null);
  const [reason, setReason] = useState('');

  return (
    <div className="stack">
      <form
        className="card filters"
        onSubmit={(e) => {
          e.preventDefault();
          setPageNo(1);
          setQuery(search.trim());
        }}
      >
        <SelectField
          label="Status"
          name="status"
          value={status}
          onChange={(e) => {
            setPageNo(1);
            setStatus(e.target.value as UserStatus | '');
          }}
        >
          <option value="">Everyone</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </SelectField>
        <TextField label="Name or email" name="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="field" style={{ alignSelf: 'end', flex: '0 0 auto' }}>
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </div>
      </form>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Loading state={data}>
        {(page) =>
          page.items.length ? (
            <div className="card stack-sm">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Person</th>
                      <th>Status</th>
                      <th>Role</th>
                      <th>Joined</th>
                      <th>
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.items.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.name ?? 'No name yet'}</strong>
                          <div className="tiny muted">{p.email}</div>
                          {p.designation ? <div className="tiny muted">{p.designation}</div> : null}
                        </td>
                        <td>
                          <Chip
                            tone={p.status === 'ACTIVE' ? 'success' : p.status === 'SUSPENDED' ? 'danger' : 'warning'}
                          >
                            {STATUS_LABEL[p.status]}
                          </Chip>
                          {p.suspensionReason ? <div className="tiny muted">{p.suspensionReason}</div> : null}
                        </td>
                        <td className="small">
                          {p.role === 'EMPLOYEE' ? 'Member' : p.role === 'COMPANY_ADMIN' ? 'Admin' : 'Platform admin'}
                        </td>
                        <td className="small">{formatLongDay(p.joinedAt)}</td>
                        <td>
                          <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
                            {p.status === 'PENDING_APPROVAL' ? (
                              <Button
                                size="sm"
                                loading={busy === `ap-${p.id}`}
                                onClick={() =>
                                  run(
                                    `ap-${p.id}`,
                                    () => admin.approve(p.id),
                                    `${p.name ?? p.email} can now use CommuteX.`,
                                    data.reload,
                                  )
                                }
                              >
                                Approve
                              </Button>
                            ) : null}
                            {p.status === 'SUSPENDED' ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                loading={busy === `re-${p.id}`}
                                onClick={() =>
                                  run(`re-${p.id}`, () => admin.reinstate(p.id), 'Reinstated.', data.reload)
                                }
                              >
                                Reinstate
                              </Button>
                            ) : null}
                            {p.id !== me.id &&
                            p.role !== 'PLATFORM_ADMIN' &&
                            (p.status === 'ACTIVE' || p.status === 'PENDING_APPROVAL') ? (
                              <Button size="sm" variant="danger-ghost" onClick={() => setSuspending(p)}>
                                Suspend
                              </Button>
                            ) : null}
                            {p.id !== me.id && p.status === 'ACTIVE' && p.role !== 'PLATFORM_ADMIN' ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                loading={busy === `ro-${p.id}`}
                                onClick={() =>
                                  run(
                                    `ro-${p.id}`,
                                    () =>
                                      admin.setRole(p.id, p.role === 'COMPANY_ADMIN' ? 'EMPLOYEE' : 'COMPANY_ADMIN'),
                                    p.role === 'COMPANY_ADMIN' ? 'No longer an admin.' : 'Now a company admin.',
                                    data.reload,
                                  )
                                }
                              >
                                {p.role === 'COMPANY_ADMIN' ? 'Remove admin' : 'Make admin'}
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={page} onPage={setPageNo} />
            </div>
          ) : (
            <EmptyState icon="users" title="No one here">
              No one matches.
            </EmptyState>
          )
        }
      </Loading>
      <ConfirmDialog
        open={!!suspending}
        title={`Suspend ${suspending?.name ?? suspending?.email ?? ''}?`}
        confirmLabel="Suspend"
        cancelLabel="Cancel"
        danger
        busy={busy === 'suspend'}
        onCancel={() => setSuspending(null)}
        onConfirm={async () => {
          if (!suspending || reason.trim().length < 3) return;
          const ok = await run(
            'suspend',
            () => admin.suspend(suspending.id, reason.trim()),
            'Suspended. Their rides and seats are cancelled.',
            data.reload,
          );
          if (ok) {
            setSuspending(null);
            setReason('');
          }
        }}
      >
        <div className="stack-sm">
          <p>
            They are signed out at once, their rides and seats are cancelled, and they cannot sign in until reinstated.
            This is recorded in the audit log.
          </p>
          <TextField
            label="Reason (they will see it)"
            name="suspend-reason"
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}

// ---------- Vehicles ----------

export function AdminVehiclesPage() {
  const admin = useAdmin();
  const [status, setStatus] = useState('SELF_DECLARED');
  const [pageNo, setPageNo] = useState(1);
  const data = useAsync(() => admin.vehicles({ status: status || undefined, page: pageNo }), [admin, status, pageNo]);
  const { busy, error, run, setError } = useAction();
  const [plates, setPlates] = useState<Record<string, string>>({});
  const [rejecting, setRejecting] = useState<AdminVehicle | null>(null);
  const [note, setNote] = useState('');
  const [verifying, setVerifying] = useState<AdminVehicle | null>(null);
  const [checked, setChecked] = useState(false);
  const [until, setUntil] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);

  return (
    <div className="stack">
      <div className="card filters">
        <SelectField
          label="Show"
          name="vstatus"
          value={status}
          onChange={(e) => {
            setPageNo(1);
            setStatus(e.target.value);
          }}
        >
          <option value="SELF_DECLARED">To review</option>
          <option value="VERIFIED">Verified</option>
          <option value="REJECTED">Rejected</option>
          <option value="">All vehicles</option>
        </SelectField>
      </div>
      <Banner tone="info">
        Check the registration certificate in person before verifying. Showing a full number plate is recorded in the
        audit log.
      </Banner>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Loading state={data}>
        {(page) =>
          page.items.length ? (
            <div className="card stack-sm">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Vehicle</th>
                      <th>Owner</th>
                      <th>Plate</th>
                      <th>Status</th>
                      <th>
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.items.map((v) => (
                      <tr key={v.id}>
                        <td>
                          <strong>
                            {v.make} {v.model}
                          </strong>
                          <div className="tiny muted">
                            {v.category === 'CAR' ? 'Car' : 'Two-wheeler'}
                            {v.color ? ` · ${v.color}` : ''} · {v.passengerCapacity}{' '}
                            {v.passengerCapacity === 1 ? 'seat' : 'seats'}
                          </div>
                        </td>
                        <td className="small">
                          {v.owner.name ?? 'No name yet'}
                          <div className="tiny muted">{v.owner.email}</div>
                        </td>
                        <td className="small">
                          <code>{plates[v.id] ?? v.registrationMasked}</code>
                          {!plates[v.id] ? (
                            <div>
                              <button
                                type="button"
                                className="link-btn tiny"
                                style={{
                                  border: 0,
                                  background: 'none',
                                  padding: 0,
                                  color: 'var(--accent-text)',
                                  cursor: 'pointer',
                                  textDecoration: 'underline',
                                }}
                                onClick={async () => {
                                  try {
                                    const r = await admin.registration(v.id);
                                    setPlates((p) => ({ ...p, [v.id]: r.registrationNumber }));
                                  } catch (e) {
                                    setError(errorMessage(e));
                                  }
                                }}
                              >
                                Show full number
                              </button>
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <Chip
                            tone={v.status === 'VERIFIED' ? 'success' : v.status === 'REJECTED' ? 'danger' : 'warning'}
                          >
                            {v.status === 'SELF_DECLARED'
                              ? 'Self-declared'
                              : v.status === 'VERIFIED'
                                ? 'Verified'
                                : 'Rejected'}
                          </Chip>
                          {v.note ? <div className="tiny muted">{v.note}</div> : null}
                          {v.status === 'VERIFIED' && v.insuranceValidUntil ? (
                            <div className="tiny muted">Insurance valid until {v.insuranceValidUntil}</div>
                          ) : null}
                        </td>
                        <td>
                          <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
                            {v.status !== 'VERIFIED' ? (
                              <Button size="sm" loading={busy === `v-${v.id}`} onClick={() => setVerifying(v)}>
                                Verify
                              </Button>
                            ) : null}
                            {v.status !== 'REJECTED' ? (
                              <Button size="sm" variant="danger-ghost" onClick={() => setRejecting(v)}>
                                Reject
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={page} onPage={setPageNo} />
            </div>
          ) : (
            <EmptyState icon="car" title="Nothing here">
              {status === 'SELF_DECLARED' ? 'No vehicles are waiting for review.' : 'No vehicles match.'}
            </EmptyState>
          )
        }
      </Loading>
      <ConfirmDialog
        open={!!verifying}
        title={`Verify ${verifying?.make ?? ''} ${verifying?.model ?? ''}?`}
        confirmLabel="Verify"
        cancelLabel="Cancel"
        busy={busy === 'verify'}
        onCancel={() => {
          setVerifying(null);
          setVerifyError(null);
        }}
        onConfirm={async () => {
          if (!verifying) return;
          if (!checked)
            return setVerifyError(
              "Confirm you checked the driver's licence, the registration certificate and the insurance.",
            );
          if (!until) return setVerifyError('Enter the last day the insurance is valid.');
          setVerifyError(null);
          const ok = await run(
            'verify',
            () => admin.verifyVehicle(verifying.id, { documentsChecked: true, insuranceValidUntil: until }),
            'Vehicle verified. It can offer rides until the insurance runs out.',
            data.reload,
          );
          if (ok) {
            setVerifying(null);
            setChecked(false);
            setUntil('');
          }
        }}
      >
        <div className="stack-sm" style={{ color: 'var(--text)' }}>
          <p className="small muted">
            Verified means <strong>you</strong> looked at these, in person or from a copy. CommuteX does not check them.
          </p>
          <label className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              style={{ marginTop: 4 }}
            />
            <span>
              I have checked the driver&apos;s <strong>driving licence</strong>, the vehicle&apos;s{' '}
              <strong>registration certificate</strong> and its <strong>insurance</strong>, and they are valid.
            </span>
          </label>
          <TextField
            label="Insurance valid until (last day)"
            name="insurance-until"
            type="date"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
            help="Rides with this vehicle stop automatically after this day, until you verify it again."
            error={verifyError}
          />
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={!!rejecting}
        title="Reject this vehicle?"
        confirmLabel="Reject"
        cancelLabel="Cancel"
        danger
        busy={busy === 'reject'}
        onCancel={() => setRejecting(null)}
        onConfirm={async () => {
          if (!rejecting || note.trim().length < 3) return;
          const ok = await run(
            'reject',
            () => admin.rejectVehicle(rejecting.id, note.trim()),
            'Vehicle rejected. Its open rides are cancelled.',
            data.reload,
          );
          if (ok) {
            setRejecting(null);
            setNote('');
          }
        }}
      >
        <div className="stack-sm">
          <p>The owner can no longer offer rides in it. Tell them why so they can fix it.</p>
          <TextField
            label="Reason (the owner sees it)"
            name="reject-note"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}

// ---------- Places and policy ----------

function PlaceList({
  kind,
  company,
  onChange,
}: {
  kind: 'offices' | 'zones';
  company: AdminCompany;
  onChange(c: AdminCompany): void;
}) {
  const admin = useAdmin();
  const { busy, error, run } = useAction();
  const places: AdminPlace[] = kind === 'offices' ? company.offices : company.zones;
  const [name, setName] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [address, setAddress] = useState('');

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const la = Number(lat);
    const ln = Number(lng);
    let saved: AdminCompany | null = null;
    const ok = await run(
      'add',
      async () => {
        if (!name.trim() || !lat || !lng || Number.isNaN(la) || Number.isNaN(ln))
          throw new Error('Enter a name and the latitude and longitude (for example 12.9716 and 77.5946).');
        saved = await admin.addPlace(kind, {
          name: name.trim(),
          lat: la,
          lng: ln,
          ...(kind === 'offices' ? { address: address.trim() || null } : {}),
        });
      },
      kind === 'offices' ? 'Office added.' : 'Area added.',
    );
    if (ok && saved) {
      onChange(saved);
      setName('');
      setLat('');
      setLng('');
      setAddress('');
    }
  };

  return (
    <div className="card stack-sm">
      <h3>{kind === 'offices' ? 'Offices' : 'Pickup areas'}</h3>
      <p className="small muted">
        {kind === 'offices'
          ? 'Where people commute to.'
          : 'Neighbourhoods people start from. Keep them broad (a locality, not a street) so no one’s home can be guessed.'}
      </p>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {places.map((p) => (
          <li key={p.id} className="row between">
            <span>
              <strong className="small">{p.name}</strong>
              {!p.isActive ? <span className="tiny muted"> · hidden</span> : null}
              <div className="tiny muted">
                {p.lat.toFixed(4)}, {p.lng.toFixed(4)}
                {p.address ? ` · ${p.address}` : ''}
              </div>
            </span>
            <Button
              size="sm"
              variant="ghost"
              loading={busy === p.id}
              onClick={() =>
                run(
                  p.id,
                  async () => onChange(await admin.updatePlace(kind, p.id, { isActive: !p.isActive })),
                  p.isActive ? 'Hidden from new rides.' : 'Shown again.',
                )
              }
            >
              {p.isActive ? 'Hide' : 'Show'}
            </Button>
          </li>
        ))}
      </ul>
      <form className="stack-sm" onSubmit={add} style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
        <strong className="small">Add {kind === 'offices' ? 'an office' : 'an area'}</strong>
        <span className="tiny muted">Click the map to place it, or type the latitude and longitude.</span>
        <InteractiveMap
          height={240}
          label={`Map of the ${kind === 'offices' ? 'offices' : 'pickup areas'}. Click to choose the position of a new one.`}
          onPick={(at) => {
            setLat(String(at.lat));
            setLng(String(at.lng));
          }}
          points={[
            ...places.map((p) => ({
              id: p.id,
              lat: p.lat,
              lng: p.lng,
              label: p.isActive ? p.name : `${p.name} (hidden)`,
              kind: kind === 'offices' ? ('office' as const) : ('zone' as const),
            })),
            ...(lat && lng && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
              ? [
                  {
                    id: 'picked',
                    lat: Number(lat),
                    lng: Number(lng),
                    label: name.trim() || 'New place',
                    kind: 'picked' as const,
                    badge: '+',
                  },
                ]
              : []),
          ]}
        />
        <TextField
          label="Name"
          name={`${kind}-name`}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="grid-2" style={{ gap: 12 }}>
          <TextField
            label="Latitude"
            name={`${kind}-lat`}
            inputMode="decimal"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
          />
          <TextField
            label="Longitude"
            name={`${kind}-lng`}
            inputMode="decimal"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
          />
        </div>
        {kind === 'offices' ? (
          <TextField
            label="Address (optional)"
            name="office-address"
            value={address}
            maxLength={200}
            onChange={(e) => setAddress(e.target.value)}
          />
        ) : null}
        <div>
          <Button type="submit" size="sm" loading={busy === 'add'}>
            Add
          </Button>
        </div>
      </form>
    </div>
  );
}

export function AdminPlacesPage() {
  const admin = useAdmin();
  const data = useAsync(() => admin.company(), [admin]);
  const { busy, error, run } = useAction();
  return (
    <Loading state={data}>
      {(c) => (
        <div className="stack">
          <div className="card stack-sm">
            <h3>Joining and vehicles</h3>
            {error ? <Banner tone="error">{error}</Banner> : null}
            <p className="small muted">Email domains: {c.domains.join(', ')}</p>
            <SelectField
              label="Who can join"
              name="policy"
              value={c.verificationPolicy}
              disabled={busy !== null}
              onChange={(e) => {
                const v = e.target.value as AdminCompany['verificationPolicy'];
                void run(
                  'policy',
                  async () => data.setData(await admin.updateCompany({ verificationPolicy: v })),
                  'Saved.',
                );
              }}
              help="A work email shows someone can receive mail at your domain, not that they still work for you. Approving each person is safer."
            >
              <option value="ADMIN_APPROVAL">An admin approves each new person</option>
              <option value="DOMAIN_EMAIL">Anyone who verifies a work email</option>
            </SelectField>
            <label className="row" style={{ gap: 8 }}>
              <input
                type="checkbox"
                checked={c.policy.allowTwoWheelers}
                disabled={busy !== null}
                onChange={(e) =>
                  void run(
                    '2w',
                    async () => data.setData(await admin.updateCompany({ allowTwoWheelers: e.target.checked })),
                    'Saved.',
                  )
                }
              />
              <span>Allow two-wheeler rides</span>
            </label>
            <label className="row" style={{ gap: 8 }}>
              <input
                type="checkbox"
                checked={c.policy.requireVehicleVerification}
                disabled={busy !== null}
                onChange={(e) =>
                  void run(
                    'vv',
                    async () =>
                      data.setData(await admin.updateCompany({ requireVehicleVerification: e.target.checked })),
                    'Saved.',
                  )
                }
              />
              <span>Only vehicles an admin has verified can offer rides</span>
            </label>
          </div>
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <PlaceList kind="offices" company={c} onChange={data.setData} />
            <PlaceList kind="zones" company={c} onChange={data.setData} />
          </div>
        </div>
      )}
    </Loading>
  );
}

// ---------- Reports ----------

const CATEGORY: Record<ReportCategory, string> = {
  SAFETY: 'Felt unsafe',
  UNSAFE_DRIVING: 'Unsafe driving',
  HARASSMENT: 'Harassment',
  NO_SHOW: "Didn't turn up",
  OTHER: 'Other',
};

export function AdminReportsPage() {
  const admin = useAdmin();
  const [status, setStatus] = useState('OPEN');
  const [pageNo, setPageNo] = useState(1);
  const data = useAsync(() => admin.reports({ status: status || undefined, page: pageNo }), [admin, status, pageNo]);
  const { busy, error, run } = useAction();
  const [resolving, setResolving] = useState<AdminReport | null>(null);
  const [note, setNote] = useState('');

  return (
    <div className="stack">
      <div className="card filters">
        <SelectField
          label="Show"
          name="rstatus"
          value={status}
          onChange={(e) => {
            setPageNo(1);
            setStatus(e.target.value);
          }}
        >
          <option value="OPEN">New</option>
          <option value="IN_REVIEW">Being reviewed</option>
          <option value="RESOLVED">Resolved</option>
          <option value="">All reports</option>
        </SelectField>
      </div>
      <Banner tone="info">
        Reports are not an emergency service. If someone may be in danger, tell them to call 112.
      </Banner>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Loading state={data}>
        {(page) =>
          page.items.length ? (
            <div className="stack-sm">
              {page.items.map((r) => (
                <div key={r.id} className="card stack-sm">
                  <div className="row between">
                    <strong>{CATEGORY[r.category]}</strong>
                    <Chip tone={r.status === 'RESOLVED' ? 'success' : 'warning'}>
                      {r.status === 'OPEN' ? 'New' : r.status === 'IN_REVIEW' ? 'Being reviewed' : 'Resolved'}
                    </Chip>
                  </div>
                  <p className="small">{r.details}</p>
                  <p className="tiny muted">
                    From {r.reporter ? `${r.reporter.name ?? r.reporter.email}` : 'a deleted account'}
                    {r.subject ? ` · about ${r.subject.name ?? r.subject.email}` : ''} · {when(r.createdAt)}
                  </p>
                  {r.resolutionNote ? <p className="small">Outcome: {r.resolutionNote}</p> : null}
                  {r.status !== 'RESOLVED' ? (
                    <div className="row-wrap">
                      {r.status === 'OPEN' ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === `ir-${r.id}`}
                          onClick={() =>
                            run(
                              `ir-${r.id}`,
                              () => admin.updateReport(r.id, 'IN_REVIEW'),
                              'Marked as being reviewed.',
                              data.reload,
                            )
                          }
                        >
                          Start review
                        </Button>
                      ) : null}
                      <Button size="sm" onClick={() => setResolving(r)}>
                        Resolve
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
              <Pager page={page} onPage={setPageNo} />
            </div>
          ) : (
            <EmptyState icon="flag" title="No reports">
              Nothing to review here.
            </EmptyState>
          )
        }
      </Loading>
      <ConfirmDialog
        open={!!resolving}
        title="Resolve this report"
        confirmLabel="Resolve"
        cancelLabel="Cancel"
        busy={busy === 'resolve'}
        onCancel={() => setResolving(null)}
        onConfirm={async () => {
          if (!resolving) return;
          const ok = await run(
            'resolve',
            () => admin.updateReport(resolving.id, 'RESOLVED', note.trim()),
            'Report resolved. The person who sent it can see the outcome.',
            data.reload,
          );
          if (ok) {
            setResolving(null);
            setNote('');
          }
        }}
      >
        <TextAreaField
          label="Outcome (the person who reported sees this)"
          name="resolution"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </ConfirmDialog>
    </div>
  );
}

// ---------- Audit ----------

const ACTION_LABEL: Record<string, string> = {
  USER_APPROVED: 'Approved a person',
  USER_SUSPENDED: 'Suspended a person',
  USER_REINSTATED: 'Reinstated a person',
  ROLE_CHANGED: 'Changed a role',
  VEHICLE_REGISTRATION_VIEWED: 'Viewed a full number plate',
  VEHICLE_VERIFIED: 'Verified a vehicle',
  VEHICLE_REJECTED: 'Rejected a vehicle',
  COMPANY_UPDATED: 'Changed company settings',
  REPORT_UPDATED: 'Updated a report',
};

export function AdminAuditPage() {
  const admin = useAdmin();
  const [pageNo, setPageNo] = useState(1);
  const data = useAsync(() => admin.audit(pageNo), [admin, pageNo]);
  return (
    <Loading state={data}>
      {(page) =>
        page.items.length ? (
          <div className="card stack-sm">
            <p className="small muted">
              Every admin action and every full number plate shown is recorded here. Entries cannot be edited.
            </p>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Who</th>
                    <th>What</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((a) => (
                    <tr key={a.id}>
                      <td className="small">{when(a.createdAt)}</td>
                      <td className="small">{a.actor}</td>
                      <td className="small">
                        {ACTION_LABEL[a.action] ?? a.action.replace(/_/g, ' ').toLowerCase()}
                        <div className="tiny muted">
                          {a.targetType}
                          {a.targetId ? ` ${a.targetId.slice(-6)}` : ''}
                        </div>
                      </td>
                      <td className="small">{a.reason ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} onPage={setPageNo} />
          </div>
        ) : (
          <EmptyState icon="list" title="Nothing recorded yet">
            Admin actions will appear here.
          </EmptyState>
        )
      }
    </Loading>
  );
}

// ---------- Platform: all companies ----------

export function PlatformCompaniesPage() {
  const admin = useAdmin();
  const user = useUser();
  const data = useAsync(() => admin.companies(), [admin]);
  const { busy, error, run } = useAction();
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [policy, setPolicy] = useState<'ADMIN_APPROVAL' | 'DOMAIN_EMAIL'>('ADMIN_APPROVAL');
  const [adminEmail, setAdminEmail] = useState<Record<string, string>>({});
  const [newDomain, setNewDomain] = useState<Record<string, string>>({});

  if (user.role !== 'PLATFORM_ADMIN') return <Navigate to="/admin" replace />;

  return (
    <div className="stack">
      {error ? <Banner tone="error">{error}</Banner> : null}
      <form
        className="card stack-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run(
            'create',
            () =>
              admin.createCompany({
                name: name.trim(),
                domain: domain.trim().toLowerCase(),
                verificationPolicy: policy,
              }),
            'Company added.',
            data.reload,
          );
          if (ok) {
            setName('');
            setDomain('');
          }
        }}
      >
        <h3>Add a company</h3>
        <div className="grid-2" style={{ gap: 12 }}>
          <TextField
            label="Company name"
            name="c-name"
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label="Email domain"
            name="c-domain"
            placeholder="example.com"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
          />
        </div>
        <SelectField
          label="Who can join"
          name="c-policy"
          value={policy}
          onChange={(e) => setPolicy(e.target.value as typeof policy)}
        >
          <option value="ADMIN_APPROVAL">An admin approves each new person</option>
          <option value="DOMAIN_EMAIL">Anyone who verifies a work email</option>
        </SelectField>
        <p className="small muted">
          Then add the company&apos;s first admin below. They set up offices and pickup areas.
        </p>
        <div>
          <Button type="submit" size="sm" loading={busy === 'create'}>
            Add company
          </Button>
        </div>
      </form>
      <Loading state={data}>
        {(companies) => (
          <div className="stack-sm">
            {companies.map((c) => (
              <div key={c.id} className="card stack-sm">
                <div className="row between">
                  <div>
                    <strong>{c.name}</strong>
                    <div className="tiny muted">
                      {c.domains.join(', ')} · {c.activeMembers} active ·{' '}
                      {c.verificationPolicy === 'ADMIN_APPROVAL' ? 'admin approval' : 'work email'}
                    </div>
                  </div>
                  <Chip tone={c.status === 'ACTIVE' ? 'success' : 'danger'}>
                    {c.status === 'ACTIVE' ? 'Active' : 'Suspended'}
                  </Chip>
                </div>
                <div className="row-wrap" style={{ alignItems: 'end' }}>
                  <TextField
                    label="Make someone admin (their email)"
                    name={`admin-${c.id}`}
                    type="email"
                    value={adminEmail[c.id] ?? ''}
                    onChange={(e) => setAdminEmail((m) => ({ ...m, [c.id]: e.target.value }))}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy === `ga-${c.id}`}
                    onClick={() =>
                      run(
                        `ga-${c.id}`,
                        () => admin.grantAdmin(c.id, (adminEmail[c.id] ?? '').trim()),
                        'They are now an admin of this company.',
                        () => setAdminEmail((m) => ({ ...m, [c.id]: '' })),
                      )
                    }
                  >
                    Make admin
                  </Button>
                </div>
                <div className="row-wrap" style={{ alignItems: 'end' }}>
                  <TextField
                    label="Add an email domain"
                    name={`domain-${c.id}`}
                    value={newDomain[c.id] ?? ''}
                    onChange={(e) => setNewDomain((m) => ({ ...m, [c.id]: e.target.value }))}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy === `ad-${c.id}`}
                    onClick={() =>
                      run(
                        `ad-${c.id}`,
                        () =>
                          admin.updatePlatformCompany(c.id, {
                            addDomain: (newDomain[c.id] ?? '').trim().toLowerCase(),
                          }),
                        'Domain added.',
                        () => {
                          setNewDomain((m) => ({ ...m, [c.id]: '' }));
                          data.reload();
                        },
                      )
                    }
                  >
                    Add domain
                  </Button>
                </div>
                <div>
                  <Button
                    size="sm"
                    variant={c.status === 'ACTIVE' ? 'danger-ghost' : 'secondary'}
                    loading={busy === `st-${c.id}`}
                    disabled={c.id === user.company.id}
                    onClick={() =>
                      run(
                        `st-${c.id}`,
                        () =>
                          admin.updatePlatformCompany(c.id, { status: c.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' }),
                        c.status === 'ACTIVE'
                          ? 'Company suspended. Its members are signed out.'
                          : 'Company reactivated.',
                        data.reload,
                      )
                    }
                  >
                    {c.status === 'ACTIVE' ? 'Suspend company' : 'Reactivate company'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Loading>
    </div>
  );
}
