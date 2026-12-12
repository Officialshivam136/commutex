import { useState } from 'react';
import { useApi } from '../api/ApiContext';
import type { Schedule } from '../api/types';
import { formatDay, istInstant, isoWeekday, nextDays, weekdaySummary } from '../lib/time';
import { errorMessage, useAsync } from '../lib/useAsync';
import { Icon } from './Icon';
import { useToast } from './Toast';
import { Banner, Button, Chip, ConfirmDialog } from './ui';

const to12h = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

function ScheduleCard({ s, onChange }: { s: Schedule; onChange(): void }) {
  const api = useApi();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const upcoming = nextDays(14).filter((d) => s.weekdays.includes(isoWeekday(d)) && !s.skipDates.includes(d));
  const [skipDay, setSkipDay] = useState('');

  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      toast(done);
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card stack-sm">
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div>
          <strong>
            {to12h(s.time)} · {s.direction === 'MORNING' ? 'to the office' : 'from the office'}
          </strong>
          <div className="small muted">
            {weekdaySummary(s.weekdays)} · {s.seats} {s.seats === 1 ? 'seat' : 'seats'} ·{' '}
            {s.areas.map((a) => a.name).join(' → ')}
          </div>
        </div>
        {s.active ? (
          <Chip tone="success" icon="repeat">
            Weekly
          </Chip>
        ) : (
          <Chip tone="warning" icon="pause">
            Paused
          </Chip>
        )}
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {s.skipDates.length ? (
        <p className="tiny muted">Skipping: {s.skipDates.map((d) => formatDay(istInstant(d, '12:00'))).join(', ')}</p>
      ) : null}
      <div className="row-wrap">
        <Button
          size="sm"
          variant="secondary"
          icon={s.active ? 'pause' : 'play'}
          loading={busy === 'active'}
          onClick={() =>
            run(
              'active',
              () => api.setScheduleActive(s.id, !s.active),
              s.active ? 'Paused. No new rides will open.' : 'Resumed.',
            )
          }
        >
          {s.active ? 'Pause' : 'Resume'}
        </Button>
        {s.active && upcoming.length ? (
          <span className="row" style={{ gap: 6 }}>
            <select
              className="input"
              aria-label="Day to skip"
              value={skipDay}
              onChange={(e) => setSkipDay(e.target.value)}
              style={{ width: 'auto', minHeight: 34 }}
            >
              <option value="">Skip a day…</option>
              {upcoming.map((d) => (
                <option key={d} value={d}>
                  {formatDay(istInstant(d, '12:00'))}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="ghost"
              disabled={!skipDay}
              loading={busy === 'skip'}
              onClick={() =>
                run(
                  'skip',
                  () => api.skipScheduleDay(s.id, skipDay),
                  'That day is skipped. Anyone with a seat that day has been told.',
                ).then(() => setSkipDay(''))
              }
            >
              Skip
            </Button>
          </span>
        ) : null}
        <Button size="sm" variant="danger-ghost" icon="trash" onClick={() => setRemoving(true)}>
          Stop
        </Button>
      </div>
      <ConfirmDialog
        open={removing}
        title="Stop this weekly ride?"
        confirmLabel="Stop weekly ride"
        danger
        busy={busy === 'remove'}
        onCancel={() => setRemoving(false)}
        onConfirm={() =>
          run('remove', () => api.deleteSchedule(s.id), 'Weekly ride stopped.').then(() => setRemoving(false))
        }
      >
        Upcoming rides from it are cancelled and anyone with a seat is told. You can offer it again any time.
      </ConfirmDialog>
    </div>
  );
}

/** The driver's repeating rides, on the Driving tab of My rides. */
export function WeeklyRides({ onChange }: { onChange(): void }) {
  const api = useApi();
  const data = useAsync(() => api.schedules(), [api]);
  if (data.status !== 'ready' || !data.data.length) return null;
  return (
    <section className="stack-sm" aria-labelledby="weekly-title">
      <div className="row">
        <Icon name="repeat" size={18} />
        <h2 id="weekly-title" style={{ fontSize: 18 }}>
          Weekly rides
        </h2>
      </div>
      <div className="grid-2">
        {data.data.map((s) => (
          <ScheduleCard
            key={s.id}
            s={s}
            onChange={() => {
              data.reload();
              onChange();
            }}
          />
        ))}
      </div>
    </section>
  );
}
