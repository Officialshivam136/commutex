import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpApi } from './httpApi';
import { ApiError } from './types';

function respond(status: number, body?: unknown) {
  return vi.fn(
    async () =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('HttpApi', () => {
  it('sends JSON with the anti-forgery header and the session cookie, and unwraps the user', async () => {
    const fetchMock = respond(200, { user: { id: 'u1', email: 'a@acme.test' } });
    vi.stubGlobal('fetch', fetchMock);
    const user = await new HttpApi('/api').login('a@acme.test', 'pw');
    expect(user).toMatchObject({ id: 'u1' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/auth/login');
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin' });
    expect(init.headers).toMatchObject({ 'X-Requested-With': 'commutex', 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body as string)).toEqual({ email: 'a@acme.test', password: 'pw' });
  });

  it('turns the server error envelope into an ApiError with field messages', async () => {
    vi.stubGlobal(
      'fetch',
      respond(400, {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Some fields need attention.',
          fields: [{ field: 'seats', message: 'Offer 1 to 3 seats.' }],
        },
      }),
    );
    const e = await new HttpApi()
      .offerRide({
        direction: 'MORNING',
        officeId: 'o',
        vehicleId: 'v',
        departureAt: '2026-11-25T03:00:00.000Z',
        seats: 9,
        zoneIds: ['z'],
        notes: null,
      })
      .catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe('VALIDATION_FAILED');
    expect((e as ApiError).messageFor('seats')).toBe('Offer 1 to 3 seats.');
  });

  it('reports being offline as a network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await expect(new HttpApi().currentUser()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('builds search queries and lower-case commute paths', async () => {
    const fetchMock = respond(200, []);
    vi.stubGlobal('fetch', fetchMock);
    const api = new HttpApi('/api');
    await api.searchRides({ direction: 'EVENING', zoneId: 'z1' });
    await api.setCommutePaused('MORNING', true);
    const urls = fetchMock.mock.calls.map((c) => (c as unknown as [string])[0]);
    expect(urls).toEqual(['/api/rides?direction=EVENING&zoneId=z1', '/api/commute/morning']);
  });

  it('treats 204 as success with no body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    await expect(new HttpApi().logout()).resolves.toBeUndefined();
  });
});
