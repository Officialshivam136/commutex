import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { AdminApi } from './api/adminApi';
import { ApiProvider } from './api/ApiContext';
import { DemoApi, type KeyValueStore } from './api/demo/demoApi';
import { DEMO_PASSWORD } from './api/demo/seed';
import type { HttpApi } from './api/httpApi';
import type { Inbox, Schedule, ScheduleInput, User } from './api/types';
import { SessionProvider } from './auth/SessionContext';
import { ToastProvider } from './components/Toast';

function memory(): KeyValueStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

/** The in-browser demo, with the server-only features answered by test doubles. */
class TestApi extends DemoApi {
  box: Inbox = { unread: 0, items: [] };
  markedRead: (string[] | undefined)[] = [];
  created: ScheduleInput[] = [];
  pendingDeletion = false;
  role: User['role'] = 'EMPLOYEE';

  override async currentUser() {
    const u = await super.currentUser();
    if (!u) return u;
    return {
      ...u,
      role: this.role,
      ...(this.pendingDeletion
        ? { status: 'DELETION_PENDING' as const, deletionScheduledFor: '2026-12-01T06:00:00.000Z' }
        : {}),
    };
  }
  override async inbox() {
    return this.box;
  }
  override async markRead(ids?: string[]) {
    this.markedRead.push(ids);
    this.box = { unread: 0, items: this.box.items.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)) };
  }
  override async keepAccount() {
    this.pendingDeletion = false;
    return (await this.currentUser())!;
  }
  override async createSchedule(input: ScheduleInput): Promise<Schedule> {
    this.created.push(input);
    return {
      id: 's1',
      ...input,
      office: { id: input.officeId, name: 'Office' },
      areas: [],
      active: true,
      skipDates: [],
      ridesCreated: 6,
    };
  }
}

let api: TestApi;

function renderAt(path: string, admin: AdminApi | null = null) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ApiProvider api={api} demo={api} admin={admin}>
        <SessionProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </SessionProvider>
      </ApiProvider>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  api = new TestApi({ storage: memory() });
  await api.login('priya@acme.test', DEMO_PASSWORD);
});

describe('notifications', () => {
  it('shows the unread count, opens the linked page and marks it read', async () => {
    const user = userEvent.setup();
    api.box = {
      unread: 1,
      items: [
        {
          id: 'n1',
          type: 'SEAT_CONFIRMED',
          title: 'Your seat is confirmed',
          body: 'Rahul confirmed your seat.',
          link: '/app/rides',
          read: false,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    renderAt('/app/notifications');
    expect(await screen.findByRole('link', { name: /notifications, 1 unread/i })).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /your seat is confirmed/i }));
    expect(api.markedRead).toEqual([['n1']]);
    expect(await screen.findByRole('heading', { name: 'My rides' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('link', { name: /unread/i })).not.toBeInTheDocument());
  });
});

describe('emergency', () => {
  it('puts 112 first and never claims CommuteX sends help', async () => {
    renderAt('/app/sos');
    const call = await screen.findByRole('link', { name: /call 112/i });
    expect(call).toHaveAttribute('href', 'tel:112');
    expect(screen.getByText(/has no emergency response team and cannot send help/i)).toBeInTheDocument();
  });
});

describe('account deletion grace period', () => {
  it('a person with a scheduled deletion is held on one page until they keep or leave', async () => {
    const user = userEvent.setup();
    api.pendingDeletion = true;
    renderAt('/app/find');
    expect(await screen.findByRole('heading', { name: /scheduled for deletion/i })).toBeInTheDocument();
    expect(screen.getByText(/1 December 2026/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /keep my account/i }));
    expect(await screen.findByRole('heading', { level: 1, name: /^hi, priya/i })).toBeInTheDocument();
  });
});

describe('weekly rides', () => {
  it('offering a ride every week creates a schedule for the chosen days', async () => {
    const user = userEvent.setup();
    renderAt('/app/offer');
    await user.click(await screen.findByRole('checkbox', { name: /repeat every week/i }));
    expect(screen.queryByRole('combobox', { name: /^day$/i })).not.toBeInTheDocument();
    const days = screen.getByText('On these days').parentElement!;
    for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
      const b = within(days).getByRole('button', { name: d });
      if (b.getAttribute('aria-pressed') === 'true') await user.click(b);
    }
    await user.click(within(days).getByRole('button', { name: 'Tue' }));
    await user.click(within(days).getByRole('button', { name: 'Thu' }));
    await user.click(screen.getByRole('button', { name: /indiranagar/i }));
    await user.click(screen.getByRole('button', { name: /offer every week/i }));
    await waitFor(() => expect(api.created).toHaveLength(1));
    expect(api.created[0]).toMatchObject({ direction: 'MORNING', weekdays: [2, 4], zoneIds: [expect.any(String)] });
    expect(api.created[0].time).toMatch(/^\d{2}:\d{2}$/);
    expect(await screen.findByText(/6 upcoming rides are open/i)).toBeInTheDocument();
  });
});

describe('company admin', () => {
  it('is only for admins', async () => {
    renderAt('/admin');
    expect(await screen.findByRole('heading', { level: 1, name: /^hi, priya/i })).toBeInTheDocument();
  });

  it('verifying a vehicle needs the checks confirmed and an insurance date, and sends both', async () => {
    const user = userEvent.setup();
    api.role = 'COMPANY_ADMIN';
    let verified: unknown = null;
    const request = vi.fn(async (method: string, path: string, body?: unknown): Promise<unknown> => {
      if (path === '/admin/overview')
        return {
          company: { id: 'c', name: 'Acme' },
          people: { active: 1, waitingForApproval: 0, suspended: 0 },
          vehiclesToReview: 1,
          openReports: 0,
          last30Days: { ridesOffered: 0, seatsShared: 0, carKmAvoided: 0, co2KgAvoided: 0 },
          areas: [],
          areasNote: '',
        };
      if (path.startsWith('/admin/vehicles?'))
        return {
          page: 1,
          pageSize: 25,
          total: 1,
          items: [
            {
              id: 'v1',
              category: 'CAR',
              make: 'Honda',
              model: 'City',
              color: null,
              registrationMasked: '••••••4521',
              passengerCapacity: 4,
              status: 'SELF_DECLARED',
              note: null,
              owner: { id: 'u', name: 'Rahul', email: 'rahul@acme.test' },
            },
          ],
        };
      if (method === 'POST' && path === '/admin/vehicles/v1/verify') {
        verified = body;
        return { id: 'v1', status: 'VERIFIED' };
      }
      throw new Error();
    });
    renderAt('/admin/vehicles', new AdminApi({ request } as unknown as HttpApi));
    await user.click(await screen.findByRole('button', { name: 'Verify' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Verify' }));
    expect(await within(dialog).findByText(/confirm you checked the driver/i)).toBeInTheDocument();
    expect(verified).toBeNull();

    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('button', { name: 'Verify' }));
    expect(await within(dialog).findByText(/enter the last day the insurance is valid/i)).toBeInTheDocument();
    expect(verified).toBeNull();

    const date = dialog.querySelector('input[type="date"]') as HTMLInputElement;
    await user.type(date, '2027-03-31');
    await user.click(within(dialog).getByRole('button', { name: 'Verify' }));
    await waitFor(() =>
      expect(verified).toEqual({ documentsChecked: true, insuranceValidUntil: '2027-03-31', note: null }),
    );
  });

  it('shows the overview and reveals a full plate only on request', async () => {
    const user = userEvent.setup();
    api.role = 'COMPANY_ADMIN';
    const request = vi.fn(async (_method: string, path: string): Promise<unknown> => {
      if (path === '/admin/overview')
        return {
          company: { id: 'c', name: 'Acme' },
          people: { active: 12, waitingForApproval: 2, suspended: 0 },
          vehiclesToReview: 1,
          openReports: 0,
          last30Days: { ridesOffered: 30, seatsShared: 45, carKmAvoided: 600, co2KgAvoided: 72 },
          areas: [],
          areasNote: 'Areas appear once at least 5 people rode from them.',
        };
      if (path.startsWith('/admin/vehicles?'))
        return {
          page: 1,
          pageSize: 25,
          total: 1,
          items: [
            {
              id: 'v1',
              category: 'CAR',
              make: 'Honda',
              model: 'City',
              color: null,
              registrationMasked: '••••••4521',
              passengerCapacity: 4,
              status: 'SELF_DECLARED',
              note: null,
              owner: { id: 'u', name: 'Rahul', email: 'rahul@acme.test' },
            },
          ],
        };
      if (path === '/admin/vehicles/v1/registration') return { registrationNumber: 'KA03MN4521' };
      throw new Error(`unexpected ${path}`);
    });
    const admin = new AdminApi({ request } as unknown as HttpApi);
    renderAt('/admin', admin);
    expect(await screen.findByText('Waiting for approval')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Vehicles' }));
    expect(await screen.findByText('••••••4521')).toBeInTheDocument();
    expect(screen.queryByText('KA03MN4521')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /show full number/i }));
    expect(await screen.findByText('KA03MN4521')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('GET', '/admin/vehicles/v1/registration');
  });
});
