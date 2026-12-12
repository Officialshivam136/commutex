import { Link } from 'react-router-dom';
import type { Booking, BookingStatus, Ride } from '../api/types';
import { formatDay, formatTime } from '../lib/time';
import { Icon } from './Icon';
import { VehicleArt } from './Illustrations';
import { Avatar, Chip } from './ui';

export function SeatDots({ total, free }: { total: number; free: number }) {
  return (
    <span className="seat-dots" aria-label={`${free} of ${total} seats free`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i < total - free ? 'taken' : ''} />
      ))}
    </span>
  );
}

export function rideRoute(r: Ride): string[] {
  return r.direction === 'MORNING'
    ? [...r.areas.map((a) => a.name), r.office.name]
    : [r.office.name, ...r.areas.map((a) => a.name)];
}

export function RouteLine({ ride }: { ride: Ride }) {
  const stops = rideRoute(ride);
  return (
    <div className="route" aria-label={`Route: ${stops.join(', then ')}`}>
      {stops.map((s, i) => {
        const isOffice =
          (ride.direction === 'MORNING' && i === stops.length - 1) || (ride.direction === 'EVENING' && i === 0);
        return (
          <div key={`${s}-${i}`} className={`route-stop ${i === stops.length - 1 ? 'end' : ''}`}>
            {isOffice ? <strong>{s}</strong> : s}
          </div>
        );
      })}
    </div>
  );
}

const bookingChip: Record<BookingStatus, { label: string; tone?: 'success' | 'warning' | 'danger' | 'info' }> = {
  REQUESTED: { label: 'Requested', tone: 'warning' },
  CONFIRMED: { label: 'Seat confirmed', tone: 'success' },
  DECLINED: { label: 'Declined', tone: 'danger' },
  CANCELLED: { label: 'Cancelled' },
};

export function BookingChip({ booking }: { booking: Booking }) {
  const c = bookingChip[booking.status];
  return <Chip tone={c.tone}>{c.label}</Chip>;
}

export function RideStateChip({ ride }: { ride: Ride }) {
  if (ride.state === 'CANCELLED') return <Chip tone="danger">Cancelled</Chip>;
  if (ride.state === 'DEPARTED') return <Chip>Departed</Chip>;
  if (ride.seatsAvailable === 0) return <Chip tone="info">Full</Chip>;
  return (
    <Chip tone="success">
      {ride.seatsAvailable} {ride.seatsAvailable === 1 ? 'seat' : 'seats'} left
    </Chip>
  );
}

/** One ride in a list. Links to the ride's page. */
export function RideCard({ ride, booking }: { ride: Ride; booking?: Booking | null }) {
  const b = booking ?? (ride.isMine ? null : ride.myBooking);
  const pending = ride.isMine ? ride.requests.filter((r) => r.status === 'REQUESTED').length : 0;
  return (
    <Link
      to={`/app/rides/${ride.id}`}
      className="card card-link stack"
      aria-label={`${ride.isMine ? 'Your' : `${ride.driver.name}'s`} ride, ${formatDay(ride.departureAt)} at ${formatTime(ride.departureAt)}`}
    >
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div className="row">
          <Avatar name={ride.driver.name} photoUrl={ride.driver.photoUrl} size={42} />
          <div>
            <strong>{ride.isMine ? 'You are driving' : ride.driver.name}</strong>
            <div className="muted small">
              {ride.isMine
                ? ride.vehicle
                  ? `${ride.vehicle.make} ${ride.vehicle.model}`
                  : 'Vehicle removed'
                : (ride.driver.designation ?? 'Coworker')}
            </div>
          </div>
        </div>
        <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
          {b ? <BookingChip booking={b} /> : <RideStateChip ride={ride} />}
          {pending > 0 ? (
            <Chip tone="warning" icon="users">
              {pending} {pending === 1 ? 'request' : 'requests'}
            </Chip>
          ) : null}
        </div>
      </div>
      <div className="row between" style={{ alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' }}>{formatTime(ride.departureAt)}</div>
          <div className="muted small">
            {formatDay(ride.departureAt)} ·{' '}
            {ride.direction === 'MORNING' ? 'Morning, to the office' : 'Evening, from the office'}
          </div>
        </div>
        <div className="stack-sm" style={{ alignItems: 'flex-end' }}>
          <SeatDots total={ride.seatsOffered} free={ride.seatsAvailable} />
          {!ride.isMine ? <span className="small muted">Suggested share ₹{ride.suggestedContribution}</span> : null}
        </div>
      </div>
      <div className="row small muted" style={{ gap: 6, alignItems: 'flex-start' }}>
        <Icon name="route" size={16} />
        <span className="grow">{rideRoute(ride).join(' → ')}</span>
      </div>
      {ride.vehicle && !ride.isMine ? (
        <div className="row small muted" style={{ gap: 8 }}>
          <VehicleArt category={ride.vehicle.category} color={ride.vehicle.color} width={58} />
          <span>
            {ride.vehicle.make} {ride.vehicle.model}
            {ride.vehicle.color ? ` · ${ride.vehicle.color}` : ''}
          </span>
        </div>
      ) : null}
    </Link>
  );
}
