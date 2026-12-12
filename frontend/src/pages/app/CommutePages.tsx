import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApi } from '../../api/ApiContext';
import type { Company, CommutePreference, Direction, VehiclePreference } from '../../api/types';
import { useUser } from '../../auth/SessionContext';
import { Icon } from '../../components/Icon';
import { InteractiveMap } from '../../components/InteractiveMap';
import { PageHead } from '../../components/layouts';
import { useToast } from '../../components/Toast';
import {
  Banner,
  Button,
  ButtonLink,
  CardSkeleton,
  Chip,
  ConfirmDialog,
  ErrorState,
  Segmented,
  SelectField,
  TextField,
} from '../../components/ui';
import { windowError } from '../../lib/rules';
import { dayName, fromHHMM, toHHMM, weekdaySummary, windowLabel } from '../../lib/time';
import { errorMessage, fieldErrors, useAsync } from '../../lib/useAsync';

const DIRS: { d: Direction; title: string; subtitle: string; icon: 'sun' | 'moon' }[] = [
  { d: 'MORNING', title: 'Morning commute', subtitle: 'Home area to office', icon: 'sun' },
  { d: 'EVENING', title: 'Evening commute', subtitle: 'Office to home area', icon: 'moon' },
];

export function Commute() {
  const api = useApi();
  const user = useUser();
  const toast = useToast();
  const data = useAsync(async () => {
    const [company, prefs] = await Promise.all([api.myCompany(), api.listCommute()]);
    return { company, prefs };
  }, [api]);
  const drives = user.profile.commuteMode !== 'PASSENGER';
  const [error, setError] = useState<string | null>(null);

  const togglePause = async (p: CommutePreference) => {
    setError(null);
    try {
      await api.setCommutePaused(p.direction, !p.paused);
      toast(p.paused ? 'Commute resumed.' : 'Commute paused.');
      data.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="page page-narrow">
      <PageHead
        title="My commute"
        subtitle="When and from where you usually travel. We use it to suggest rides on your route."
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {data.status === 'loading' ? <CardSkeleton count={2} height={170} /> : null}
      {data.status === 'error' ? <ErrorState message={data.error} onRetry={data.reload} /> : null}
      {data.status === 'ready'
        ? DIRS.map(({ d, title, subtitle, icon }) => {
            const p = data.data.prefs.find((x) => x.direction === d);
            return (
              <div key={d} className="card stack">
                <div className="row">
                  <span className="tile-icon">
                    <Icon name={icon} size={20} />
                  </span>
                  <div className="grow">
                    <h3>{title}</h3>
                    <p className="muted small">{subtitle}</p>
                  </div>
                  {p ? <Chip tone={p.paused ? 'warning' : 'success'}>{p.paused ? 'Paused' : 'Active'}</Chip> : null}
                </div>
                {p ? (
                  <>
                    <div className="stack-sm">
                      <div className="list-line">
                        <Icon name="pin" size={16} />
                        {d === 'MORNING'
                          ? `${p.zone.name} to ${p.office.name}`
                          : `${p.office.name} to ${p.zone.name}`}{' '}
                        · about {p.approxDistanceKm.toFixed(1)} km
                      </div>
                      <div className="list-line">
                        <Icon name="clock" size={16} /> Leave {windowLabel(p.startMin, p.endMin)}
                      </div>
                      <div className="list-line">
                        <Icon name="calendar" size={16} /> {weekdaySummary(p.weekdays)}
                      </div>
                      {p.vehiclePreference !== 'ANY' ? (
                        <div className="list-line">
                          <Icon name="car" size={16} /> Prefer {p.vehiclePreference === 'CAR' ? 'cars' : 'bikes'}
                        </div>
                      ) : null}
                      {drives ? (
                        <div className="list-line">
                          <Icon name="route" size={16} /> Detour up to {p.maxDetourMin} min when driving
                        </div>
                      ) : null}
                    </div>
                    <div className="row-wrap">
                      <ButtonLink to={`/app/commute/${d.toLowerCase()}`} variant="secondary" size="sm" icon="edit">
                        Edit
                      </ButtonLink>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={p.paused ? 'play' : 'pause'}
                        onClick={() => togglePause(p)}
                      >
                        {p.paused ? 'Resume' : 'Pause'}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="row between" style={{ flexWrap: 'wrap' }}>
                    <p className="muted">Not set up yet.</p>
                    <ButtonLink to={`/app/commute/${d.toLowerCase()}`} variant="secondary" size="sm">
                      Set up {title.toLowerCase()}
                    </ButtonLink>
                  </div>
                )}
              </div>
            );
          })
        : null}
      <p className="muted small">
        Times are in India Standard Time. We use your area, never your address, to find coworkers going your way.
      </p>
    </div>
  );
}

export function CommuteEditor() {
  const { direction: raw } = useParams();
  const direction: Direction = raw === 'evening' ? 'EVENING' : 'MORNING';
  const api = useApi();
  const data = useAsync(async () => {
    const [company, prefs] = await Promise.all([api.myCompany(), api.listCommute()]);
    return { company, existing: prefs.find((p) => p.direction === direction) ?? null };
  }, [api, direction]);

  if (data.status === 'loading')
    return (
      <div className="page page-narrow">
        <CardSkeleton count={1} height={480} />
      </div>
    );
  if (data.status === 'error')
    return (
      <div className="page page-narrow">
        <ErrorState message={data.error} onRetry={data.reload} />
      </div>
    );
  return (
    <CommuteEditorForm
      key={direction}
      direction={direction}
      company={data.data.company}
      existing={data.data.existing}
    />
  );
}

function CommuteEditorForm({
  direction,
  company,
  existing,
}: {
  direction: Direction;
  company: Company;
  existing: CommutePreference | null;
}) {
  const api = useApi();
  const user = useUser();
  const navigate = useNavigate();
  const toast = useToast();
  const morning = direction === 'MORNING';
  const [officeId, setOfficeId] = useState(existing?.office.id ?? company.offices[0]?.id ?? '');
  const [zoneId, setZoneId] = useState(existing?.zone.id ?? '');
  const [start, setStart] = useState(existing?.startMin ?? (morning ? 510 : 1050));
  const [end, setEnd] = useState(existing?.endMin ?? (morning ? 570 : 1110));
  const [days, setDays] = useState<number[]>(existing?.weekdays ?? [1, 2, 3, 4, 5]);
  const [pref, setPref] = useState<VehiclePreference>(existing?.vehiclePreference ?? 'ANY');
  const [detour, setDetour] = useState(existing?.maxDetourMin ?? 10);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState<Record<string, string>>({});
  const drives = user.profile.commuteMode !== 'PASSENGER';

  if (!company.offices.length || !company.pickupZones.length) {
    return (
      <div className="page page-narrow">
        <PageHead title="Not available yet" back={{ to: '/app/commute', label: 'My commute' }} />
        <Banner tone="warning">
          {company.name} hasn&apos;t set up an office and pickup areas yet. Ask your company admin.
        </Banner>
      </div>
    );
  }

  const local = {
    zone: zoneId ? null : 'Choose your area.',
    window: windowError(start, end),
    days: days.length ? null : 'Pick at least one day.',
  };
  const windowMsg = server.window ?? (submitted || end - start < 15 || end - start > 180 ? local.window : null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    setServer({});
    if (Object.values(local).some(Boolean)) return;
    setBusy(true);
    try {
      await api.saveCommute(direction, {
        officeId,
        zoneId,
        startMin: start,
        endMin: end,
        weekdays: days,
        vehiclePreference: pref,
        maxDetourMin: detour,
      });
      toast(`${morning ? 'Morning' : 'Evening'} commute saved.`);
      navigate('/app/commute');
    } catch (err) {
      const f = fieldErrors(err);
      setServer(f);
      if (!Object.keys(f).length) setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page page-narrow">
      <PageHead
        title={`${morning ? 'Morning' : 'Evening'} commute`}
        subtitle={morning ? 'Home area to office' : 'Office to home area'}
        back={{ to: '/app/commute', label: 'My commute' }}
      />
      <form className="card stack-lg" onSubmit={submit} noValidate>
        {error ? <Banner tone="error">{error}</Banner> : null}
        {company.offices.length > 1 ? (
          <SelectField
            label="Office"
            name="office"
            value={officeId}
            onChange={(e) => setOfficeId(e.target.value)}
            error={server.officeId}
          >
            {company.offices.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </SelectField>
        ) : (
          <div className="list-line">
            <Icon name="building" size={18} />{' '}
            <span>
              Office: <strong>{company.offices[0].name}</strong>
            </span>
          </div>
        )}
        <SelectField
          label={morning ? 'Where do you start?' : 'Where do you get dropped off?'}
          name="zone"
          value={zoneId}
          onChange={(e) => setZoneId(e.target.value)}
          help="Pick a neighbourhood, not an address."
          error={(submitted ? local.zone : null) ?? server.zoneId}
        >
          <option value="" disabled>
            Choose an area
          </option>
          {company.pickupZones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </SelectField>
        <InteractiveMap
          label={`Map of ${company.name}'s pickup areas and office. Tap an area's pin to choose it.`}
          height={240}
          onPointClick={(id) => {
            if (company.pickupZones.some((z) => z.id === id)) setZoneId(id);
          }}
          points={[
            ...company.pickupZones.map((z) => ({
              id: z.id,
              lat: z.lat,
              lng: z.lng,
              label: z.name,
              kind: 'zone' as const,
              active: z.id === zoneId,
              badge: z.id === zoneId ? '✓' : '',
            })),
            ...company.offices
              .filter((o) => o.id === officeId)
              .map((o) => ({ id: `office-${o.id}`, lat: o.lat, lng: o.lng, label: o.name, kind: 'office' as const })),
          ]}
        />
        <p className="tiny muted" style={{ marginTop: -8 }}>
          Tap a pin on the map or choose from the list. Pins mark neighbourhoods, not homes.
        </p>
        <div className="stack-sm">
          <strong>{morning ? 'When can you leave home?' : 'When can you leave the office?'}</strong>
          <div className="grid-2" style={{ gap: 16 }}>
            <TextField
              label="Earliest"
              name="start"
              type="time"
              step={300}
              value={toHHMM(start)}
              onChange={(e) => e.target.value && setStart(fromHHMM(e.target.value))}
            />
            <TextField
              label="Latest"
              name="end"
              type="time"
              step={300}
              value={toHHMM(end)}
              onChange={(e) => e.target.value && setEnd(fromHHMM(e.target.value))}
            />
          </div>
          {windowMsg ? (
            <span className="field-error" role="alert">
              {windowMsg}
            </span>
          ) : (
            <span className="field-help">Leave {windowLabel(start, end)} · India Standard Time</span>
          )}
        </div>
        <div className="field">
          <span className="field-label">Which days?</span>
          <div className="day-chips">
            {[1, 2, 3, 4, 5, 6, 7].map((d) => (
              <button
                key={d}
                type="button"
                className="day-chip"
                aria-pressed={days.includes(d)}
                onClick={() => setDays((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d].sort()))}
              >
                {dayName(d)}
              </button>
            ))}
          </div>
          {((submitted ? local.days : null) ?? server.weekdays) ? (
            <span className="field-error">{(submitted ? local.days : null) ?? server.weekdays}</span>
          ) : null}
        </div>
        <div className="field">
          <span className="field-label">Vehicle preference</span>
          <Segmented
            label="Vehicle preference"
            value={pref}
            onChange={setPref}
            options={[
              { value: 'ANY', label: 'Any' },
              { value: 'CAR', label: 'Car' },
              { value: 'TWO_WHEELER', label: 'Bike', disabled: !company.policy.allowTwoWheelers },
            ]}
          />
          {server.vehiclePreference ? <span className="field-error">{server.vehiclePreference}</span> : null}
        </div>
        {drives ? (
          <div className="field">
            <label className="field-label" htmlFor="detour">
              Longest detour you would accept: {detour} min
            </label>
            <input
              id="detour"
              type="range"
              min={0}
              max={30}
              step={5}
              value={detour}
              onChange={(e) => setDetour(Number(e.target.value))}
              style={{ accentColor: 'var(--accent)' }}
            />
            <span className="field-help">How far out of your way you will go to pick someone up when you drive.</span>
          </div>
        ) : null}
        <Button type="submit" size="lg" block loading={busy}>
          {existing ? 'Save changes' : 'Save commute'}
        </Button>
        {existing ? (
          <Button variant="danger-ghost" block onClick={() => setRemoving(true)} disabled={busy}>
            Remove this commute
          </Button>
        ) : null}
      </form>
      <p className="small muted">
        <Link to="/app/commute">Back to my commute</Link>
      </p>
      <ConfirmDialog
        open={removing}
        title={`Remove your ${morning ? 'morning' : 'evening'} commute?`}
        confirmLabel="Remove"
        danger
        onCancel={() => setRemoving(false)}
        onConfirm={async () => {
          try {
            await api.deleteCommute(direction);
            toast('Commute removed.');
            navigate('/app/commute');
          } catch (err) {
            setError(errorMessage(err));
            setRemoving(false);
          }
        }}
      >
        You can set it up again at any time.
      </ConfirmDialog>
    </div>
  );
}
