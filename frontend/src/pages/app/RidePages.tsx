import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/ApiContext';
import type { Company, Direction, Ride, Vehicle } from '../../api/types';
import { useUser } from '../../auth/SessionContext';
import { Icon } from '../../components/Icon';
import { PageHead } from '../../components/layouts';
import { BookingChip, RideCard, RideStateChip, RouteLine, SeatDots, rideRoute } from '../../components/rides';
import { DriverRating, LiveLocation, RatePanel, ReportBlock } from '../../components/rideExtras';
import { InteractiveMap, type MapPoint } from '../../components/InteractiveMap';
import { VehicleArt } from '../../components/Illustrations';
import { useToast } from '../../components/Toast';
import {
  Avatar,
  Banner,
  Button,
  ButtonLink,
  CardSkeleton,
  Chip,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Segmented,
  SelectField,
  Stepper,
  TextAreaField,
  TextField,
} from '../../components/ui';
import {
  departureError,
  distanceKm,
  ineligibleMessage,
  MAX_PICKUP_AREAS,
  NOTES_MAX,
  suggestedContribution,
} from '../../lib/rules';
import { dayName, formatDay, formatLongDay, formatTime, istClock, istInstant, nextDays, toHHMM } from '../../lib/time';
import { errorMessage, fieldErrors, useAsync } from '../../lib/useAsync';

const dayLabel = (date: string) => formatDay(istInstant(date, '12:00'));

// ---------- Find ----------

export function FindRides() {
  const api = useApi();
  const [params, setParams] = useSearchParams();
  const direction = (params.get('direction') as Direction | null) ?? undefined;
  const date = params.get('date') ?? undefined;
  const zoneId = params.get('zone') ?? undefined;
  const company = useAsync(() => api.myCompany(), [api]);
  const rides = useAsync(() => api.searchRides({ direction, date, zoneId }), [api, direction, date, zoneId]);
  const days = useMemo(() => nextDays(8), []);

  const set = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  return (
    <div className="page">
      <PageHead title="Find a ride" subtitle="Coworkers offering seats on their way to and from the office." />
      <div className="card filters">
        <div className="field" style={{ flex: '0 0 auto', minWidth: 0 }}>
          <span className="field-label">Direction</span>
          <Segmented
            label="Direction"
            value={direction ?? 'ANY'}
            onChange={(v) => set('direction', v === 'ANY' ? undefined : v)}
            options={[
              { value: 'ANY', label: 'Any' },
              { value: 'MORNING', label: 'To office' },
              { value: 'EVENING', label: 'From office' },
            ]}
          />
        </div>
        <SelectField
          label="Day"
          name="day"
          value={date ?? ''}
          onChange={(e) => set('date', e.target.value || undefined)}
        >
          <option value="">Any day</option>
          {days.map((d) => (
            <option key={d} value={d}>
              {dayLabel(d)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Area"
          name="zone"
          value={zoneId ?? ''}
          onChange={(e) => set('zone', e.target.value || undefined)}
        >
          <option value="">Any area</option>
          {company.status === 'ready'
            ? company.data.pickupZones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))
            : null}
        </SelectField>
      </div>
      {company.status === 'ready' && rides.status === 'ready' ? (
        <details className="card map-card" open>
          <summary>
            <Icon name="pin" size={16} /> Map of areas{zoneId ? '' : ' (tap a pin to see rides from there)'}
          </summary>
          <InteractiveMap
            height={250}
            label="Map of pickup areas with the number of rides passing through each. Tap one to show only its rides."
            onPointClick={(id) => {
              if (company.data.pickupZones.some((z) => z.id === id)) set('zone', id === zoneId ? undefined : id);
            }}
            points={[
              ...company.data.pickupZones.map((z) => {
                const n = rides.data.filter((r) => r.areas.some((a) => a.id === z.id)).length;
                return {
                  id: z.id,
                  lat: z.lat,
                  lng: z.lng,
                  label: `${z.name}: ${n} ${n === 1 ? 'ride' : 'rides'}`,
                  kind: 'zone' as const,
                  badge: zoneId && z.id !== zoneId ? '' : String(n),
                  active: z.id === zoneId,
                };
              }),
              ...company.data.offices.map((o) => ({
                id: `office-${o.id}`,
                lat: o.lat,
                lng: o.lng,
                label: o.name,
                kind: 'office' as const,
              })),
            ]}
          />
        </details>
      ) : null}
      {!direction && !date && !zoneId ? <Recommended /> : null}
      {rides.status === 'loading' ? <CardSkeleton count={4} height={170} /> : null}
      {rides.status === 'error' ? <ErrorState message={rides.error} onRetry={rides.reload} /> : null}
      {rides.status === 'ready' ? (
        rides.data.length ? (
          <>
            <p className="muted small" aria-live="polite">
              {rides.data.length} {rides.data.length === 1 ? 'ride' : 'rides'} with seats free
            </p>
            <div className="grid-2">
              {rides.data.map((r) => (
                <RideCard key={r.id} ride={r} />
              ))}
            </div>
          </>
        ) : (
          <EmptyState
            icon="search"
            title="No rides match"
            action={
              direction || date || zoneId ? (
                <Button variant="secondary" onClick={() => setParams({}, { replace: true })}>
                  Clear filters
                </Button>
              ) : (
                <ButtonLink to="/app/offer">Offer a ride</ButtonLink>
              )
            }
          >
            {direction || date || zoneId
              ? 'Try another day or area, or clear the filters.'
              : 'No coworker is offering a ride with free seats right now.'}
          </EmptyState>
        )
      ) : null}
    </div>
  );
}

/** Rides that suit the person's saved commute, best first, with the reasons. Hidden when there is nothing to suggest. */
function Recommended() {
  const api = useApi();
  const recs = useAsync(() => api.recommendedRides(), [api]);
  if (recs.status !== 'ready' || !recs.data.length) return null;
  return (
    <section className="stack-sm" aria-labelledby="recommended-title">
      <div className="row">
        <Icon name="sparkle" size={18} />
        <h2 id="recommended-title" style={{ fontSize: 18 }}>
          Suits your commute
        </h2>
      </div>
      <div className="grid-2">
        {recs.data.slice(0, 4).map((r) => (
          <div key={r.id} className="stack-sm">
            <RideCard ride={r} />
            {r.match ? (
              <p className="tiny muted" style={{ margin: '0 4px' }}>
                {r.match.score}% match · {r.match.reasons.join(' · ')}
              </p>
            ) : null}
          </div>
        ))}
      </div>
      <h2 style={{ fontSize: 18, marginTop: 8 }}>All rides</h2>
    </section>
  );
}

// ---------- Offer ----------

export function OfferRide() {
  const api = useApi();
  const user = useUser();
  const data = useAsync(async () => {
    const [company, vehicles, commute] = await Promise.all([api.myCompany(), api.listVehicles(), api.listCommute()]);
    return { company, vehicles, commute };
  }, [api]);

  if (user.profile.commuteMode === 'PASSENGER') {
    return (
      <div className="page page-narrow">
        <PageHead title="Offer a ride" />
        <EmptyState
          icon="car"
          title="You told us you find rides"
          action={<ButtonLink to="/app/account">Change in your profile</ButtonLink>}
        >
          To offer rides, choose &ldquo;Offer rides&rdquo; or &ldquo;Both&rdquo; in your profile.
        </EmptyState>
      </div>
    );
  }
  if (data.status === 'loading')
    return (
      <div className="page page-narrow">
        <CardSkeleton count={1} height={520} />
      </div>
    );
  if (data.status === 'error')
    return (
      <div className="page page-narrow">
        <ErrorState message={data.error} onRetry={data.reload} />
      </div>
    );
  const eligible = data.data.vehicles.filter((v) => v.eligibleForRides);
  if (!eligible.length) {
    return (
      <div className="page page-narrow">
        <PageHead title="Offer a ride" />
        <EmptyState
          icon="car"
          title={data.data.vehicles.length ? 'None of your vehicles can be used yet' : 'Add your vehicle first'}
          action={
            <ButtonLink to={data.data.vehicles.length ? '/app/vehicles' : '/app/vehicles/new'}>
              {data.data.vehicles.length ? 'See my vehicles' : 'Add a vehicle'}
            </ButtonLink>
          }
        >
          {data.data.vehicles.length && data.data.vehicles[0].ineligibleReason
            ? ineligibleMessage(data.data.vehicles[0].ineligibleReason)
            : 'Coworkers need to know what to look out for at pickup.'}
        </EmptyState>
      </div>
    );
  }
  return <OfferForm company={data.data.company} vehicles={eligible} defaults={data.data.commute} />;
}

function OfferForm({
  company,
  vehicles,
  defaults,
}: {
  company: Company;
  vehicles: Vehicle[];
  defaults: Awaited<ReturnType<ReturnType<typeof useApi>['listCommute']>>;
}) {
  const api = useApi();
  const navigate = useNavigate();
  const toast = useToast();
  const days = useMemo(() => nextDays(14), []);
  const pref = (d: Direction) => defaults.find((p) => p.direction === d);
  const [direction, setDirection] = useState<Direction>('MORNING');
  const [date, setDate] = useState(() => {
    const now = new Date();
    return istClock(now) > '08:00' ? days[1] : days[0];
  });
  const [time, setTime] = useState(toHHMM(pref('MORNING')?.startMin ?? 510));
  const [officeId, setOfficeId] = useState(pref('MORNING')?.office.id ?? company.offices[0]?.id ?? '');
  const [vehicleId, setVehicleId] = useState(vehicles[0].id);
  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? vehicles[0];
  const [seats, setSeats] = useState(Math.min(3, vehicle.passengerCapacity));
  const [zones, setZones] = useState<string[]>(pref('MORNING') ? [pref('MORNING')!.zone.id] : []);
  const [notes, setNotes] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [weekdays, setWeekdays] = useState<number[]>(() => pref('MORNING')?.weekdays ?? [1, 2, 3, 4, 5]);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState<Record<string, string>>({});

  useEffect(() => {
    setSeats((s) => Math.min(Math.max(s, 1), vehicle.passengerCapacity));
  }, [vehicle.passengerCapacity]);

  const changeDirection = (d: Direction) => {
    setDirection(d);
    const p = pref(d);
    setTime(toHHMM(p?.startMin ?? (d === 'MORNING' ? 510 : 1080)));
    if (p) {
      setZones([p.zone.id]);
      setWeekdays(p.weekdays);
    }
  };

  const at = istInstant(date, time || '00:00');
  const local = {
    departureAt: repeat ? (time ? null : 'Choose a time.') : departureError(new Date(), at),
    weekdays: repeat && !weekdays.length ? 'Choose at least one day.' : null,
    zones: zones.length ? null : 'Choose at least one pickup area.',
    notes: notes.trim().length > NOTES_MAX ? `Keep notes to ${NOTES_MAX} characters.` : null,
  };
  const office = company.offices.find((o) => o.id === officeId);
  const firstZone = company.pickupZones.find((z) => z.id === zones[0]);
  const estimate =
    office && firstZone ? suggestedContribution(distanceKm(firstZone, office), vehicle.category, seats) : null;

  const toggleZone = (id: string) =>
    setZones((zs) => (zs.includes(id) ? zs.filter((z) => z !== id) : zs.length >= MAX_PICKUP_AREAS ? zs : [...zs, id]));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    setServer({});
    if (Object.values(local).some(Boolean)) return;
    setBusy(true);
    try {
      if (repeat) {
        const s = await api.createSchedule({
          direction,
          officeId,
          vehicleId,
          time,
          weekdays,
          seats,
          zoneIds: zones,
          notes: notes.trim() || null,
        });
        toast(
          s.ridesCreated
            ? `Weekly ride saved. ${s.ridesCreated} upcoming ${s.ridesCreated === 1 ? 'ride is' : 'rides are'} open for requests.`
            : 'Weekly ride saved. Rides open up to two weeks ahead.',
        );
        navigate('/app/rides');
        return;
      }
      const ride = await api.offerRide({
        direction,
        officeId,
        vehicleId,
        departureAt: at.toISOString(),
        seats,
        zoneIds: zones,
        notes: notes.trim() || null,
      });
      toast('Your ride is live. Coworkers can now ask for a seat.');
      navigate(`/app/rides/${ride.id}`);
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
      <PageHead title="Offer a ride" subtitle="Share the empty seats on your way to or from the office." />
      <form className="card stack-lg" onSubmit={submit} noValidate>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <div className="field">
          <span className="field-label">Direction</span>
          <Segmented
            label="Direction"
            value={direction}
            onChange={changeDirection}
            options={[
              { value: 'MORNING', label: 'To the office' },
              { value: 'EVENING', label: 'From the office' },
            ]}
          />
        </div>
        <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
          <span>
            <strong>Repeat every week</strong>
            <span className="field-help" style={{ display: 'block' }}>
              We open each ride up to two weeks ahead. You can pause, skip a day or stop from My rides.
            </span>
          </span>
        </label>
        {repeat ? (
          <div className="field">
            <span className="field-label">On these days</span>
            <div className="day-chips">
              {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                <button
                  key={d}
                  type="button"
                  className="day-chip"
                  aria-pressed={weekdays.includes(d)}
                  onClick={() => setWeekdays((w) => (w.includes(d) ? w.filter((x) => x !== d) : [...w, d].sort()))}
                >
                  {dayName(d)}
                </button>
              ))}
            </div>
            {((submitted ? local.weekdays : null) ?? server.weekdays) ? (
              <span className="field-error">{(submitted ? local.weekdays : null) ?? server.weekdays}</span>
            ) : null}
          </div>
        ) : null}
        <div className="grid-2" style={{ gap: 16 }}>
          {!repeat ? (
            <SelectField label="Day" name="date" value={date} onChange={(e) => setDate(e.target.value)}>
              {days.map((d) => (
                <option key={d} value={d}>
                  {dayLabel(d)}
                </option>
              ))}
            </SelectField>
          ) : null}
          <TextField
            label={direction === 'MORNING' ? 'Leaving the first pickup at' : 'Leaving the office at'}
            name="time"
            type="time"
            step={300}
            value={time}
            onChange={(e) => setTime(e.target.value)}
            help="India Standard Time"
            error={(submitted ? local.departureAt : null) ?? server.departureAt ?? server.time}
          />
        </div>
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
        ) : null}
        <div className="field">
          <span className="field-label">
            {direction === 'MORNING'
              ? 'Pickup areas, in the order you pass them'
              : 'Drop-off areas, in the order you pass them'}
          </span>
          <span className="field-help">
            Choose up to {MAX_PICKUP_AREAS}. Areas are neighbourhoods; agree the exact spot with your riders.
          </span>
          <div className="day-chips" style={{ marginTop: 6 }}>
            {company.pickupZones.map((z) => {
              const i = zones.indexOf(z.id);
              return (
                <button
                  key={z.id}
                  type="button"
                  className="day-chip"
                  aria-pressed={i >= 0}
                  onClick={() => toggleZone(z.id)}
                  disabled={i < 0 && zones.length >= MAX_PICKUP_AREAS}
                >
                  {i >= 0 ? `${i + 1}. ` : ''}
                  {z.name}
                </button>
              );
            })}
          </div>
          {((submitted ? local.zones : null) ?? server.zoneIds) ? (
            <span className="field-error">{(submitted ? local.zones : null) ?? server.zoneIds}</span>
          ) : null}
        </div>
        <div className="grid-2" style={{ gap: 16, alignItems: 'end' }}>
          <SelectField
            label="Vehicle"
            name="vehicle"
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            error={server.vehicleId}
          >
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.make} {v.model} ({v.registrationNumber})
              </option>
            ))}
          </SelectField>
          <div className="field">
            <span className="field-label">Seats on offer</span>
            {vehicle.passengerCapacity === 1 ? (
              <span className="field-help">One pillion seat</span>
            ) : (
              <Stepper label="Seats" value={seats} min={1} max={vehicle.passengerCapacity} onChange={setSeats} />
            )}
            {server.seats ? <span className="field-error">{server.seats}</span> : null}
          </div>
        </div>
        <TextAreaField
          label="Notes for riders (optional)"
          name="notes"
          maxLength={NOTES_MAX + 20}
          placeholder="Leaving from the main gate. No large luggage, please."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          help={`${notes.trim().length}/${NOTES_MAX}`}
          error={(submitted ? local.notes : null) ?? server.notes}
        />
        {estimate ? (
          <Banner tone="info">
            Riders will see a suggested share of about <strong>₹{estimate}</strong> each for fuel. It is a guide only;
            settle it directly. CommuteX takes no money.
          </Banner>
        ) : null}
        <Button type="submit" size="lg" block loading={busy}>
          {repeat ? 'Offer every week' : 'Offer ride'}
        </Button>
      </form>
    </div>
  );
}

// ---------- One ride ----------

/** The ride's areas and office on a map, in the order the car passes them. */
function RouteMap({ ride, company }: { ride: Ride; company: Company }) {
  const points = useMemo(() => {
    const office = company.offices.find((o) => o.id === ride.office.id);
    const stops: MapPoint[] = ride.areas
      .map((a, i) => {
        const z = company.pickupZones.find((p) => p.id === a.id);
        return z
          ? {
              id: a.id,
              lat: z.lat,
              lng: z.lng,
              label: a.name,
              kind: 'zone' as const,
              badge: String(i + 1),
              active: ride.myBooking?.zone.id === a.id,
            }
          : null;
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
    const end: MapPoint[] = office
      ? [{ id: `office-${office.id}`, lat: office.lat, lng: office.lng, label: office.name, kind: 'office' }]
      : [];
    return ride.direction === 'MORNING' ? [...stops, ...end] : [...end, ...stops];
  }, [ride, company]);
  if (points.length < 2) return null;
  return (
    <InteractiveMap
      route
      points={points}
      height={230}
      label={`Map of the route: ${rideRoute(ride).join(', then ')}.`}
    />
  );
}

export function RideDetail() {
  const { id = '' } = useParams();
  const api = useApi();
  const user = useUser();
  const toast = useToast();
  const navigate = useNavigate();
  const data = useAsync(() => api.getRide(id), [api, id]);
  const company = useAsync(() => api.myCompany(), [api]);
  const [zone, setZone] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [seatEdit, setSeatEdit] = useState<number | null>(null);
  const ride = data.status === 'ready' ? data.data : null;

  // Seat requests and answers arrive while the page is open; check again every few seconds while the ride is open.
  useEffect(() => {
    if (!ride || ride.state !== 'OPEN') return;
    const t = setInterval(() => data.reload(), 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ride?.id, ride?.state]);

  useEffect(() => {
    if (ride && !zone && ride.areas.length) setZone(ride.areas[0].id);
  }, [ride, zone]);

  const act = async (key: string, fn: () => Promise<Ride | void>, done: string) => {
    setBusy(key);
    setError(null);
    try {
      const r = await fn();
      if (r) data.setData(r);
      else data.reload();
      toast(done);
    } catch (err) {
      setError(errorMessage(err));
      data.reload();
    } finally {
      setBusy(null);
    }
  };

  if (data.status === 'loading')
    return (
      <div className="page">
        <CardSkeleton count={2} height={220} />
      </div>
    );
  if (data.status === 'error' || !ride) {
    return (
      <div className="page">
        <EmptyState icon="route" title="Ride not found" action={<ButtonLink to="/app/find">Find a ride</ButtonLink>}>
          It may have been cancelled, filled up, or it has already left.
        </EmptyState>
      </div>
    );
  }

  const active = ride.myBooking && (ride.myBooking.status === 'REQUESTED' || ride.myBooking.status === 'CONFIRMED');
  const pending = ride.requests.filter((r) => r.status === 'REQUESTED');
  const answered = ride.requests.filter((r) => r.status !== 'REQUESTED');
  const shareText = `I'm riding with ${ride.isMine ? 'coworkers' : ride.driver.name} (${user.company.name}) ${formatDay(ride.departureAt).toLowerCase()} at ${formatTime(ride.departureAt)}: ${rideRoute(ride).join(' → ')}.${ride.vehicle ? ` Vehicle: ${ride.vehicle.make} ${ride.vehicle.model}${ride.vehicle.color ? `, ${ride.vehicle.color}` : ''}, plate ending ${ride.vehicle.registrationMasked.slice(-4)}.` : ''}`;

  return (
    <div className="page">
      <PageHead
        back={{
          to: ride.isMine || ride.myBooking ? '/app/rides' : '/app/find',
          label: ride.isMine || ride.myBooking ? 'My rides' : 'Find a ride',
        }}
        title={`${formatTime(ride.departureAt)} · ${formatDay(ride.departureAt)}`}
        subtitle={`${formatLongDay(ride.departureAt)} · ${ride.direction === 'MORNING' ? 'Morning, to the office' : 'Evening, from the office'}`}
        actions={
          <div className="row-wrap">
            {ride.myBooking && !ride.isMine ? <BookingChip booking={ride.myBooking} /> : <RideStateChip ride={ride} />}
          </div>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {ride.state === 'CANCELLED' ? (
        <Banner tone="warning" title="This ride was cancelled">
          {ride.cancelReason ?? 'The driver cancelled it.'}
        </Banner>
      ) : null}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="stack">
          <div className="card stack">
            <h3>Route</h3>
            <RouteLine ride={ride} />
            {company.status === 'ready' ? <RouteMap ride={ride} company={company.data} /> : null}
            <p className="muted small">
              About {ride.approxDistanceKm.toFixed(1)} km in a straight line from the first area to the office. Agree
              the exact pickup spot together.
            </p>
            {ride.notes ? (
              <div className="banner banner-info">
                <Icon name="info" size={18} className="banner-icon" />
                <span>{ride.notes}</span>
              </div>
            ) : null}
          </div>

          <div className="card stack">
            <h3>{ride.isMine ? 'Your vehicle' : 'Driver and vehicle'}</h3>
            {!ride.isMine ? (
              <div className="row">
                <Avatar name={ride.driver.name} photoUrl={ride.driver.photoUrl} size={52} approved />
                <div>
                  <strong>{ride.driver.name}</strong>
                  <div className="muted small">
                    {ride.driver.designation ?? 'Coworker'} · {user.company.name}
                  </div>
                  <DriverRating ride={ride} />
                </div>
              </div>
            ) : null}
            {ride.vehicle ? (
              <div className="stack-sm">
                <div className="vehicle-stage">
                  <VehicleArt category={ride.vehicle.category} color={ride.vehicle.color} width={220} />
                </div>
                <div className="list-line">
                  <Icon name={ride.vehicle.category === 'CAR' ? 'car' : 'bike'} size={16} />
                  {ride.vehicle.make} {ride.vehicle.model}
                  {ride.vehicle.color ? ` · ${ride.vehicle.color}` : ''} · plate {ride.vehicle.registrationMasked}
                </div>
                <div>
                  {ride.vehicle.verification === 'VERIFIED' ? (
                    <Chip tone="success" icon="verified">
                      Vehicle verified by {user.company.name}
                    </Chip>
                  ) : (
                    <Chip icon="edit">Self-declared by the driver</Chip>
                  )}
                </div>
              </div>
            ) : (
              <p className="muted">The vehicle has been removed from the driver&apos;s account.</p>
            )}
          </div>
        </div>

        <div className="stack">
          {ride.isMine ? (
            <>
              <div className="card stack">
                <div className="row between">
                  <h3>Seats</h3>
                  <SeatDots total={ride.seatsOffered} free={ride.seatsAvailable} />
                </div>
                <p className="muted small">
                  {ride.seatsOffered - ride.seatsAvailable} confirmed, {ride.seatsAvailable} free of {ride.seatsOffered}
                  .
                </p>
                {ride.state === 'OPEN' ? (
                  seatEdit === null ? (
                    <div>
                      <Button variant="secondary" size="sm" onClick={() => setSeatEdit(ride.seatsOffered)}>
                        Change seats
                      </Button>
                    </div>
                  ) : (
                    <div className="row-wrap">
                      <Stepper label="Seats" value={seatEdit} min={1} max={6} onChange={setSeatEdit} />
                      <Button
                        size="sm"
                        loading={busy === 'seats'}
                        onClick={() =>
                          act('seats', () => api.updateRide(ride.id, { seats: seatEdit }), 'Seats updated.').then(() =>
                            setSeatEdit(null),
                          )
                        }
                      >
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setSeatEdit(null)}>
                        Cancel
                      </Button>
                    </div>
                  )
                ) : null}
              </div>

              <div className="card stack">
                <h3>Requests</h3>
                {!ride.requests.length ? (
                  <p className="muted">No one has asked for a seat yet. Coworkers see this ride in Find a ride.</p>
                ) : null}
                {pending.map((b) => (
                  <div key={b.id} className="row" style={{ flexWrap: 'wrap' }}>
                    <Avatar name={b.passenger.name} photoUrl={b.passenger.photoUrl} size={40} />
                    <div className="grow" style={{ minWidth: 150 }}>
                      <strong>{b.passenger.name}</strong>
                      <div className="muted small">
                        {b.passenger.designation ?? 'Coworker'} · pickup in {b.zone.name}
                      </div>
                    </div>
                    <div className="row">
                      <Button
                        size="sm"
                        loading={busy === `a-${b.id}`}
                        onClick={() =>
                          act(`a-${b.id}`, () => api.respondToRequest(b.id, true), `${b.passenger.name} is confirmed.`)
                        }
                      >
                        Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy !== null}
                        onClick={() => act(`d-${b.id}`, () => api.respondToRequest(b.id, false), 'Request declined.')}
                      >
                        Decline
                      </Button>
                    </div>
                  </div>
                ))}
                {answered.map((b) => (
                  <div key={b.id} className="row">
                    <Avatar name={b.passenger.name} photoUrl={b.passenger.photoUrl} size={36} />
                    <div className="grow">
                      <span>{b.passenger.name}</span>
                      <div className="muted small">Pickup in {b.zone.name}</div>
                    </div>
                    <BookingChip booking={b} />
                  </div>
                ))}
              </div>

              {ride.state === 'OPEN' ? (
                <Button variant="danger-ghost" icon="x" onClick={() => setCancelOpen(true)}>
                  Cancel this ride
                </Button>
              ) : null}
            </>
          ) : (
            <div className="card stack">
              <div className="row between">
                <h3>Your seat</h3>
                <span className="muted small">Suggested share ₹{ride.suggestedContribution}</span>
              </div>
              {active && ride.myBooking ? (
                <>
                  {ride.myBooking.status === 'REQUESTED' ? (
                    <Banner tone="info" title="Waiting for the driver">
                      You asked for a seat with pickup in {ride.myBooking.zone.name}. {ride.driver.name} will confirm or
                      decline.
                    </Banner>
                  ) : (
                    <Banner tone="success" title="Your seat is confirmed">
                      Pickup in {ride.myBooking.zone.name}. Agree the exact spot with {ride.driver.name.split(' ')[0]}.
                    </Banner>
                  )}
                  {ride.state === 'OPEN' ? (
                    <Button variant="danger-ghost" onClick={() => setWithdrawOpen(true)}>
                      {ride.myBooking.status === 'REQUESTED' ? 'Withdraw request' : 'Give up my seat'}
                    </Button>
                  ) : null}
                </>
              ) : ride.state !== 'OPEN' ? (
                <p className="muted">This ride is no longer taking requests.</p>
              ) : ride.seatsAvailable === 0 ? (
                <p className="muted">This ride is full.</p>
              ) : (
                <>
                  {ride.myBooking?.status === 'DECLINED' ? (
                    <Banner tone="warning">The driver declined your last request for this ride.</Banner>
                  ) : null}
                  <SelectField
                    label="Where should they pick you up?"
                    name="pickup"
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                  >
                    {ride.areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </SelectField>
                  <Button
                    size="lg"
                    block
                    icon="seat"
                    loading={busy === 'request'}
                    onClick={() => act('request', () => api.requestSeat(ride.id, zone), 'Request sent.')}
                  >
                    Ask for a seat
                  </Button>
                  <p className="muted small">
                    The suggested share covers fuel and upkeep. Settle it with the driver directly; CommuteX handles no
                    payments.
                  </p>
                </>
              )}
            </div>
          )}

          <RatePanel ride={ride} onRated={data.reload} />
          <LiveLocation ride={ride} />

          <div className="card stack-sm">
            <div className="row">
              <Icon name="shield" size={18} />
              <h3>Safety</h3>
            </div>
            <a href="tel:112" className="btn btn-danger btn-sm">
              <Icon name="phone" size={16} /> Emergency: call 112
            </a>
            <p className="small muted">CommuteX has no emergency team and cannot send help.</p>
            {user.profile.emergencyContact ? (
              <a className="btn btn-secondary btn-sm" href={`tel:${user.profile.emergencyContact.phone}`}>
                <Icon name="phone" size={16} /> Call {user.profile.emergencyContact.name}
              </a>
            ) : (
              <Link to="/app/account" className="small">
                Add an emergency contact
              </Link>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shareText);
                  toast('Trip details copied. Paste them to someone you trust.');
                } catch {
                  window.prompt('Copy these trip details:', shareText);
                }
              }}
            >
              Copy trip details to share
            </Button>
            <ReportBlock
              ride={ride}
              onBlocked={() => navigate(ride.isMine ? `/app/rides/${ride.id}` : '/app/find', { replace: true })}
            />
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this ride?"
        confirmLabel="Cancel ride"
        cancelLabel="Keep ride"
        danger
        busy={busy === 'cancel'}
        onCancel={() => setCancelOpen(false)}
        onConfirm={async () => {
          await act(
            'cancel',
            () => api.cancelRide(ride.id, reason.trim() || null),
            'Ride cancelled. Your riders have been told.',
          );
          setCancelOpen(false);
          navigate('/app/rides');
        }}
      >
        <div className="stack-sm">
          <p>Everyone who asked for a seat will see that it is cancelled.</p>
          <TextField
            label="Reason (optional)"
            name="reason"
            value={reason}
            maxLength={NOTES_MAX}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={withdrawOpen}
        title={ride.myBooking?.status === 'CONFIRMED' ? 'Give up your seat?' : 'Withdraw your request?'}
        confirmLabel={ride.myBooking?.status === 'CONFIRMED' ? 'Give up seat' : 'Withdraw'}
        danger
        busy={busy === 'withdraw'}
        onCancel={() => setWithdrawOpen(false)}
        onConfirm={async () => {
          if (ride.myBooking)
            await act(
              'withdraw',
              () => api.cancelBooking(ride.myBooking!.id),
              'Done. The driver can see the seat is free.',
            );
          setWithdrawOpen(false);
        }}
      >
        Please let the driver know if it is close to departure.
      </ConfirmDialog>
    </div>
  );
}
