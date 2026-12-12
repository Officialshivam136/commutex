import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApi } from '../../api/ApiContext';
import type { Company, Vehicle, VehicleCategory } from '../../api/types';
import { useUser } from '../../auth/SessionContext';
import { Icon } from '../../components/Icon';
import { VehicleArt } from '../../components/Illustrations';
import { PageHead } from '../../components/layouts';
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
  Segmented,
  Stepper,
  TextField,
} from '../../components/ui';
import {
  CAR_MAX_PASSENGERS,
  collapse,
  ineligibleMessage,
  MAX_VEHICLES,
  plateError,
  normalizePlate,
  safetyRules,
} from '../../lib/rules';
import { errorMessage, fieldErrors, useAsync } from '../../lib/useAsync';

export function VehicleStatus({ v, company }: { v: Vehicle; company: string }) {
  if (v.verificationStatus === 'VERIFIED')
    return (
      <Chip tone="success" icon="verified">
        Verified by {company}
      </Chip>
    );
  if (v.verificationStatus === 'REJECTED') return <Chip tone="danger">Rejected</Chip>;
  return <Chip icon="edit">Self-declared</Chip>;
}

export function Vehicles() {
  const api = useApi();
  const user = useUser();
  const toast = useToast();
  const data = useAsync(() => api.listVehicles(), [api]);
  const [removing, setRemoving] = useState<Vehicle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="page page-narrow">
      <PageHead
        title="My vehicles"
        subtitle="The car or bike you commute in. You need one to offer rides, not to find them."
        back={{ to: '/app/account', label: 'Account' }}
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {data.status === 'loading' ? <CardSkeleton count={2} /> : null}
      {data.status === 'error' ? <ErrorState message={data.error} onRetry={data.reload} /> : null}
      {data.status === 'ready' && !data.data.length ? (
        <EmptyState
          icon="car"
          title="No vehicles yet"
          action={
            <ButtonLink to="/app/vehicles/new" icon="plus">
              Add a vehicle
            </ButtonLink>
          }
        >
          Add the car or two-wheeler you drive to the office if you want to offer seats to coworkers.
        </EmptyState>
      ) : null}
      {data.status === 'ready' && data.data.length ? (
        <>
          {data.data.map((v) => (
            <div key={v.id} className="card stack">
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <span className="vehicle-thumb">
                  <VehicleArt category={v.category} color={v.color} width={96} />
                </span>
                <div className="grow">
                  <h3>
                    {v.make} {v.model}
                  </h3>
                  <p className="muted small">{[v.registrationNumber, v.color].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="row">
                  <ButtonLink to={`/app/vehicles/${v.id}/edit`} variant="secondary" size="sm" icon="edit">
                    Edit
                  </ButtonLink>
                  <Button
                    variant="danger-ghost"
                    size="sm"
                    onClick={() => setRemoving(v)}
                    aria-label={`Remove ${v.make} ${v.model}`}
                  >
                    Remove
                  </Button>
                </div>
              </div>
              <div className="row-wrap">
                <Chip icon="seat">
                  {v.category === 'TWO_WHEELER'
                    ? '1 pillion rider'
                    : `${v.passengerCapacity} passenger ${v.passengerCapacity === 1 ? 'seat' : 'seats'}`}
                </Chip>
                <VehicleStatus v={v} company={user.company.name} />
              </div>
              {v.verificationStatus === 'REJECTED' && v.verificationNote ? (
                <p className="small muted">Reason: {v.verificationNote}</p>
              ) : null}
              {!v.eligibleForRides && v.ineligibleReason ? (
                <Banner tone="warning">{ineligibleMessage(v.ineligibleReason)}</Banner>
              ) : null}
            </div>
          ))}
          {data.data.length < MAX_VEHICLES ? (
            <div>
              <ButtonLink to="/app/vehicles/new" variant="secondary" icon="plus">
                Add another vehicle
              </ButtonLink>
            </div>
          ) : (
            <p className="muted small">You have reached the limit of {MAX_VEHICLES} vehicles.</p>
          )}
        </>
      ) : null}
      <ConfirmDialog
        open={!!removing}
        title={removing ? `Remove ${removing.make} ${removing.model}?` : ''}
        confirmLabel="Remove"
        danger
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          setBusy(true);
          setError(null);
          try {
            await api.deleteVehicle(removing.id);
            toast('Vehicle removed.');
            data.reload();
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
            setRemoving(null);
          }
        }}
      >
        You can add it again later. A vehicle that is part of upcoming rides cannot be removed.
      </ConfirmDialog>
    </div>
  );
}

export function VehicleForm() {
  const { id } = useParams();
  const api = useApi();
  const data = useAsync(async () => {
    const [company, vehicles] = await Promise.all([api.myCompany(), api.listVehicles()]);
    return { company, vehicle: id ? (vehicles.find((v) => v.id === id) ?? null) : null };
  }, [api, id]);

  if (data.status === 'loading') {
    return (
      <div className="page page-narrow">
        <CardSkeleton count={1} height={420} />
      </div>
    );
  }
  if (data.status === 'error') {
    return (
      <div className="page page-narrow">
        <ErrorState message={data.error} onRetry={data.reload} />
      </div>
    );
  }
  if (id && !data.data.vehicle) {
    return (
      <div className="page page-narrow">
        <EmptyState
          icon="car"
          title="Vehicle not found"
          action={<ButtonLink to="/app/vehicles">Back to my vehicles</ButtonLink>}
        >
          It may have been removed.
        </EmptyState>
      </div>
    );
  }
  return <VehicleFormInner company={data.data.company} vehicle={data.data.vehicle} />;
}

function VehicleFormInner({ company, vehicle }: { company: Company; vehicle: Vehicle | null }) {
  const api = useApi();
  const user = useUser();
  const navigate = useNavigate();
  const toast = useToast();
  const editing = !!vehicle;
  const [category, setCategory] = useState<VehicleCategory>(vehicle?.category ?? 'CAR');
  const [make, setMake] = useState(vehicle?.make ?? '');
  const [model, setModel] = useState(vehicle?.model ?? '');
  const [color, setColor] = useState(vehicle?.color ?? '');
  const [plate, setPlate] = useState(vehicle?.registrationNumber ?? '');
  const [seats, setSeats] = useState(vehicle?.passengerCapacity ?? 3);
  const [accepted, setAccepted] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState<Record<string, string>>({});
  const allowBikes = company.policy.allowTwoWheelers;

  const local = {
    make: collapse(make).length < 2 ? 'Enter the make, for example Maruti Suzuki.' : null,
    model: collapse(model).length < 1 ? 'Enter the model, for example Swift.' : null,
    color: collapse(color).length > 30 ? 'Keep this to 30 characters or fewer.' : null,
    plate: plateError(plate),
    rules: !editing && !accepted ? 'Accept the safety rules to add a vehicle.' : null,
  };
  const shown = (k: keyof typeof local, serverKey: string) =>
    (submitted ? local[k] : null) ?? server[serverKey] ?? null;
  const reviewed = vehicle && vehicle.verificationStatus !== 'SELF_DECLARED';
  const capacity = category === 'TWO_WHEELER' ? 1 : seats;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    setServer({});
    if (Object.values(local).some(Boolean)) return;
    setBusy(true);
    try {
      if (vehicle) {
        await api.updateVehicle(vehicle.id, {
          make,
          model,
          color: collapse(color) || null,
          registrationNumber: normalizePlate(plate),
          passengerCapacity: capacity,
        });
        toast('Vehicle saved.');
      } else {
        await api.createVehicle({
          category,
          make,
          model,
          color: collapse(color) || null,
          registrationNumber: normalizePlate(plate),
          passengerCapacity: capacity,
          acceptSafetyRules: accepted,
        });
        toast('Vehicle added.');
      }
      navigate('/app/vehicles');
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
        title={editing ? 'Edit vehicle' : 'Add a vehicle'}
        back={{ to: '/app/vehicles', label: 'My vehicles' }}
      />
      <form className="card stack-lg" onSubmit={submit} noValidate>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <div className="vehicle-stage vehicle-stage-lg" aria-hidden="true">
          <VehicleArt key={category} category={category} color={color} width={260} />
        </div>
        {editing ? (
          <div>
            <Chip icon={category === 'CAR' ? 'car' : 'bike'}>{category === 'CAR' ? 'Car' : 'Two-wheeler'}</Chip>
          </div>
        ) : (
          <div className="field">
            <span className="field-label">Vehicle type</span>
            <Segmented
              label="Vehicle type"
              value={category}
              onChange={setCategory}
              options={[
                { value: 'CAR', label: 'Car' },
                { value: 'TWO_WHEELER', label: 'Two-wheeler', disabled: !allowBikes },
              ]}
            />
            {!allowBikes ? (
              <span className="field-help">Bike pooling isn&apos;t enabled by {company.name} yet.</span>
            ) : null}
          </div>
        )}
        <div className="grid-2" style={{ gap: 16 }}>
          <TextField
            label="Make"
            name="make"
            placeholder="Maruti Suzuki"
            value={make}
            onChange={(e) => setMake(e.target.value)}
            error={shown('make', 'make')}
          />
          <TextField
            label="Model"
            name="model"
            placeholder="Swift"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            error={shown('model', 'model')}
          />
        </div>
        <TextField
          label="Colour (optional)"
          name="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          help="Helps your coworkers recognise the vehicle."
          error={shown('color', 'color')}
        />
        <TextField
          label="Registration number"
          name="registrationNumber"
          placeholder="KA01AB1234"
          autoCapitalize="characters"
          autoComplete="off"
          value={plate}
          onChange={(e) => setPlate(e.target.value.toUpperCase())}
          help="Coworkers see only the last four characters."
          error={shown('plate', 'registrationNumber')}
        />
        {category === 'CAR' ? (
          <div className="row between" style={{ flexWrap: 'wrap' }}>
            <div>
              <strong>Passenger seats</strong>
              <p className="muted small">How many coworkers you can carry, not counting yourself.</p>
            </div>
            <Stepper label="Passenger seats" value={seats} min={1} max={CAR_MAX_PASSENGERS} onChange={setSeats} />
          </div>
        ) : (
          <Banner tone="info">A two-wheeler carries exactly one pillion rider.</Banner>
        )}
        {server.passengerCapacity ? <span className="field-error">{server.passengerCapacity}</span> : null}
        {reviewed ? (
          <Banner tone="warning">
            Changing the registration number, make, model or seats means {user.company.name} will need to review this
            vehicle again.
          </Banner>
        ) : null}
        {!editing ? (
          <div className="stack-sm">
            <div className="card stack-sm" style={{ background: 'var(--surface-2)', boxShadow: 'none' }}>
              <strong>Safety rules</strong>
              <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {safetyRules(category).map((r) => (
                  <li key={r} className="list-line">
                    <Icon name="check" size={16} /> {r}
                  </li>
                ))}
              </ul>
            </div>
            <label className="check">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
              <span>
                I understand and will follow these rules
                {shown('rules', 'acceptSafetyRules') ? (
                  <span className="field-error" style={{ display: 'block' }}>
                    {shown('rules', 'acceptSafetyRules')}
                  </span>
                ) : null}
              </span>
            </label>
          </div>
        ) : null}
        <Button type="submit" size="lg" block loading={busy}>
          {editing ? 'Save changes' : 'Add vehicle'}
        </Button>
      </form>
    </div>
  );
}
