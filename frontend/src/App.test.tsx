import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ApiProvider } from './api/ApiContext';
import { DemoApi, type KeyValueStore } from './api/demo/demoApi';
import { DEMO_PASSWORD } from './api/demo/seed';
import { SessionProvider } from './auth/SessionContext';
import { ToastProvider } from './components/Toast';

function memory(): KeyValueStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

let api: DemoApi;

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ApiProvider api={api} demo={api}>
        <SessionProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </SessionProvider>
      </ApiProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  api = new DemoApi({ storage: memory() });
});

describe('public website', () => {
  it('explains the product and leads to sign-up', async () => {
    const user = userEvent.setup();
    renderAt('/');
    expect(
      screen.getByRole('heading', { level: 1, name: /your daily commute, shared with trusted coworkers/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/areas, not addresses/i)).toBeInTheDocument();
    await user.click(screen.getAllByRole('link', { name: /get started/i })[0]);
    expect(await screen.findByRole('heading', { name: /create your account/i })).toBeInTheDocument();
  });

  it('is honest about safety: no emergency team, 112, no background checks', () => {
    renderAt('/safety');
    expect(screen.getByText(/does not run an emergency response team/i)).toBeInTheDocument();
    expect(screen.getAllByText(/112/).length).toBeGreaterThan(0);
    expect(screen.getByText(/we do not run background checks/i)).toBeInTheDocument();
  });

  it('shows a friendly page for unknown addresses', () => {
    renderAt('/no-such-page');
    expect(screen.getByRole('heading', { name: /wrong turn/i })).toBeInTheDocument();
  });
});

describe('guards', () => {
  it('sends a signed-out visitor to sign in, and back after', async () => {
    const user = userEvent.setup();
    renderAt('/app/find');
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/work email/i), 'meera@acme.test');
    await user.type(screen.getByLabelText(/^password$/i), DEMO_PASSWORD);
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(await screen.findByRole('heading', { name: /find a ride/i })).toBeInTheDocument();
  });

  it('a wrong password is reported without saying which part was wrong', async () => {
    const user = userEvent.setup();
    renderAt('/login');
    await user.type(await screen.findByLabelText(/work email/i), 'meera@acme.test');
    await user.type(screen.getByLabelText(/^password$/i), 'Not-The-Password-1');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(await screen.findByText(/email or password is incorrect/i)).toBeInTheDocument();
  });
});

describe('a new employee', () => {
  it('signs up, verifies, sets up a profile and lands on home with next steps', async () => {
    const user = userEvent.setup();
    renderAt('/register');
    await user.type(await screen.findByLabelText(/work email/i), 'dana@gmail.com');
    await user.type(screen.getByLabelText(/^password$/i), 'Sunrise-Commute-42');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findAllByText(/isn't on commutex yet/i)).not.toHaveLength(0);

    await user.clear(screen.getByLabelText(/work email/i));
    await user.type(screen.getByLabelText(/work email/i), 'dana@acme.test');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByRole('heading', { name: /check your email/i })).toBeInTheDocument();

    const code = (await api.lastCode('dana@acme.test'))!;
    // A wrong code first, typed; then the right one pasted (as phone autofill does).
    const field = screen.getByLabelText(/verification code/i);
    await user.type(field, code === '000000' ? '111111' : '000000');
    expect(await screen.findByText(/that code isn't right/i)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/verification code/i));
    await user.click(screen.getByLabelText(/verification code/i));
    await user.paste(` ${code.slice(0, 3)} ${code.slice(3)} `);

    expect(await screen.findByRole('heading', { name: /set up your profile/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByText(/enter your full name/i)).toBeInTheDocument();
    expect(screen.getByText(/choose how you want to use commutex/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/full name/i), 'Dana Rao');
    await user.click(screen.getByRole('radio', { name: /offer rides/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));

    expect(await screen.findByRole('heading', { name: /hi, dana/i })).toBeInTheDocument();
    expect(await screen.findByText(/set up your commute/i)).toBeInTheDocument();
    expect(screen.getByText(/add your vehicle/i)).toBeInTheDocument();
    expect(screen.getByText(/add an emergency contact/i)).toBeInTheDocument();
    expect(screen.getAllByText(/approved by acme technologies/i).length).toBeGreaterThan(0);
  });
});

describe('riding and driving', () => {
  async function signIn(email: string) {
    await api.login(email, DEMO_PASSWORD);
  }

  it('a rider finds a ride and asks for a seat', async () => {
    const user = userEvent.setup();
    // A fresh rider (the sample rider Meera already has requests that would clash).
    await api.register('ravi@acme.test', 'Sunrise-Commute-42');
    await api.verifyEmail('ravi@acme.test', (await api.lastCode('ravi@acme.test'))!);
    await api.updateProfile({ fullName: 'Ravi Kumar', commuteMode: 'PASSENGER' });
    renderAt('/app/find');
    const cards = await screen.findAllByRole('link', { name: /'s ride,/i });
    await user.click(cards[0]);
    const ask = await screen.findByRole('button', { name: /ask for a seat/i });
    expect(screen.getByLabelText(/where should they pick you up/i)).toBeInTheDocument();
    await user.click(ask);
    expect(await screen.findByText(/waiting for the driver/i)).toBeInTheDocument();
  });

  it('a driver sees a waiting request and accepts it', async () => {
    const user = userEvent.setup();
    await signIn('priya@acme.test');
    renderAt('/app/rides');
    await user.click(await screen.findByRole('tab', { name: /driving/i }));
    const withRequest = await screen.findAllByText(/1 request/i);
    await user.click(withRequest[0]);
    const accept = await screen.findByRole('button', { name: /^accept$/i });
    await user.click(accept);
    expect(await screen.findByText(/meera pillai is confirmed/i)).toBeInTheDocument();
    expect(screen.getAllByText(/seat confirmed/i).length).toBeGreaterThan(0);
  });

  it('adding a vehicle checks the fields and the safety rules first', async () => {
    const user = userEvent.setup();
    await signIn('meera@acme.test');
    await api.updateProfile({ commuteMode: 'BOTH' });
    renderAt('/app/vehicles/new');
    await user.click(await screen.findByRole('button', { name: /add vehicle/i }));
    expect(screen.getByText(/enter the make/i)).toBeInTheDocument();
    expect(screen.getByText(/enter the registration number/i)).toBeInTheDocument();
    expect(screen.getByText(/accept the safety rules/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/^make$/i), 'Hyundai');
    await user.type(screen.getByLabelText(/^model$/i), 'i20');
    await user.type(screen.getByLabelText(/registration number/i), 'ka 03 xy 4455');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /add vehicle/i }));
    expect(await screen.findByRole('heading', { name: /my vehicles/i })).toBeInTheDocument();
    const card = (await screen.findByText(/hyundai i20/i)).closest('.card') as HTMLElement;
    expect(within(card).getByText(/KA03XY4455/)).toBeInTheDocument();
    expect(within(card).getByText(/self-declared/i)).toBeInTheDocument();
  });

  it('setting up a commute needs an area', async () => {
    const user = userEvent.setup();
    await signIn('meera@acme.test');
    renderAt('/app/commute/morning');
    await user.click(await screen.findByRole('button', { name: /save commute/i }));
    expect(screen.getByText(/choose your area/i)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/where do you start/i), 'Koramangala');
    await act(async () => {
      await user.click(screen.getByRole('button', { name: /save commute/i }));
    });
    expect(await screen.findByText(/koramangala to acme tech park/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/mon–fri/i)).toBeInTheDocument());
  });
});

describe('installing the app', () => {
  it('gives the steps and a link, then offers one-tap install when the browser allows it', async () => {
    const user = userEvent.setup();
    renderAt('/install');
    expect(screen.getByRole('heading', { level: 1, name: /install commutex/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /\/install$/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /install app/i })).not.toBeInTheDocument();

    const prompt = vi.fn(async () => {});
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event('beforeinstallprompt'), {
          prompt,
          userChoice: Promise.resolve({ outcome: 'accepted' }),
        }),
      );
    });
    await user.click(screen.getByRole('button', { name: /install app/i }));
    expect(prompt).toHaveBeenCalledOnce();
  });
});
