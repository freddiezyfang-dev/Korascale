import { inspect } from 'node:util';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { sql, cookie } = vi.hoisted(() => ({ sql: vi.fn(), cookie: vi.fn() }));
vi.mock('pg', () => ({ Pool: class { query = sql; } }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: cookie }) }));

import { GET, HEAD, POST } from './route';
import { PATCH } from './[id]/route';

const id = 'd87c17ac-603f-4251-b758-af48704bca11';
const personal = {
  customerName: 'Name-Canary', customerEmail: 'mail-canary@example.invalid',
  customerPhone: 'Phone-Canary', specialRequests: 'Notes-Canary', departureCity: 'City-Canary',
  firstTimeChina: 'Visit-Canary', traveledDevelopingRegions: 'Travel-Canary',
  whatMattersMost: 'Preference-Canary', journeyTitle: 'Title-Canary',
};
const body = { ...personal, journeyId: 'fixture-journey', journeySlug: 'fixture-slug',
  selectedDate: '2030-03-15', finalPrice: '100.50', userId: 'Client-Identity-Canary',
  extra: 'Extra-Canary', status: 'PROCESSED' };
const diagnostics = [...Object.values(personal), body.extra, body.userId, 'Driver-Detail-Canary', 'Connection-Canary'];

function session(role: string, extra = {}) {
  cookie.mockReturnValue({ value: 'synthetic-session' });
  sql.mockResolvedValueOnce({ rows: [{ id: 'verified-account', name: personal.customerName,
    email: personal.customerEmail, role, expires_at: '2099-01-01', revoked_at: null,
    last_used_at: new Date().toISOString(), ...extra }] });
}

function request(method: string, search = '', payload?: string) {
  return new NextRequest('https://fixture.invalid/api/bookings' + search, {
    method, headers: { origin: 'https://fixture.invalid', host: 'fixture.invalid' }, body: payload,
  });
}

function submit(value: unknown = body) {
  return POST(request('POST', '', JSON.stringify(value)));
}

async function expectRead(response: Response, status: number, method: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  if (method === 'HEAD') expect(await response.text()).toBe('');
}

beforeEach(() => {
  sql.mockReset().mockRejectedValue(new Error('Unexpected fixture query: Driver-Detail-Canary'));
  cookie.mockReset();
  vi.stubEnv('NEON_POSTGRES_URL', 'postgres://Connection-Canary@fixture.invalid/fixture');
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});

afterEach(() => {
  try {
    const output = ['log', 'info', 'warn', 'error', 'debug'].map(level =>
      inspect(vi.mocked(console[level as 'log']).mock.calls, { depth: null })).join('\n');
    for (const marker of diagnostics) expect(output).not.toContain(marker);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  }
});

describe.each([{ method: 'GET', read: GET }, { method: 'HEAD', read: HEAD }])('$method authorization', ({ method, read }) => {
  it.each(['', '?id=' + id])('rejects a missing cookie before any database access (%s)', async search => {
    await expectRead(await read(request(method, search)), 401, method);
    expect(sql).not.toHaveBeenCalled();
  });

  it.each(['user', 'staff', 'unrecognized'])('denies a session without the explicit admin role (%s)', async role => {
    session(role);
    await expectRead(await read(request(method, '?id=' + id)), 403, method);
    expect(sql).toHaveBeenCalledTimes(1);
    expect(sql.mock.calls[0][0]).toContain('FROM admin_sessions');
  });

  it.each([{ expires_at: '2000-01-01' }, { expires_at: 'invalid' }, { revoked_at: '2026-01-01' }])(
    'rejects expired, unverifiable or revoked sessions', async fields => {
      session('admin', fields);
      await expectRead(await read(request(method)), 401, method);
      expect(sql).toHaveBeenCalledTimes(1);
    });

  it('rejects an unknown session token before reading bookings', async () => {
    cookie.mockReturnValue({ value: 'unknown-synthetic-session' });
    sql.mockResolvedValueOnce({ rows: [] });
    await expectRead(await read(request(method)), 401, method);
    expect(sql).toHaveBeenCalledTimes(1);
    expect(sql.mock.calls[0][0]).toContain('FROM admin_sessions');
  });

  it('denies access when the cookie store is unavailable', async () => {
    cookie.mockImplementation(() => { throw new Error(personal.customerEmail); });
    await expectRead(await read(request(method)), 500, method);
    expect(sql).not.toHaveBeenCalled();
  });

  it('fails closed when session storage fails', async () => {
    cookie.mockReturnValue({ value: 'synthetic-session' });
    const response = await read(request(method));
    await expectRead(response, 500, method);
    if (method === 'GET') expect(await response.json()).toEqual({ error: 'Unable to load bookings' });
    expect(sql).toHaveBeenCalledTimes(1);
    expect(sql.mock.calls[0][0]).toContain('FROM admin_sessions');
  });
});

it('serves a bounded staff queue with only the approved summary projection', async () => {
  session('admin');
  const summary = { id, customer_name: personal.customerName, journey_slug: body.journeySlug,
    journey_title: personal.journeyTitle, selected_date: body.selectedDate, adults: 2,
    children: 0, final_price: '100.50', status: 'REQUESTED', submitted_at: '2026-01-01' };
  sql.mockResolvedValueOnce({ rows: Array.from({ length: 51 }, () => summary) });
  const response = await GET(request('GET', '?page=1'));
  await expectRead(response, 200, 'GET');
  expect(await response.json()).toEqual({ bookings: Array(50).fill(summary), hasMore: true });
  expect(sql).toHaveBeenCalledTimes(2);
  const [select, params] = sql.mock.calls[1];
  expect(select.match(/SELECT([\s\S]+?)FROM bookings/)[1].split(',').map((s: string) => s.trim()))
    .toEqual(Object.keys(summary));
  expect(params).toEqual([51, 50]);
});

it('reads contact and preferences for one selected record after role verification', async () => {
  session('admin');
  const detail = { id, customer_email: personal.customerEmail, special_requests: personal.specialRequests };
  sql.mockResolvedValueOnce({ rows: [detail] });
  const response = await GET(request('GET', '?id=' + id));
  await expectRead(response, 200, 'GET');
  expect(await response.json()).toEqual({ bookings: [detail] });
  expect(sql.mock.calls[1][0]).toContain('WHERE id = $1');
  expect(sql.mock.calls[1][0]).not.toMatch(/user_id|created_at|\*/);
  expect(sql.mock.calls[1][1]).toEqual([id]);
});

it('permits staff HEAD without querying bookings or serializing a record', async () => {
  session('admin');
  await expectRead(await HEAD(request('HEAD')), 200, 'HEAD');
  expect(sql).toHaveBeenCalledTimes(1);
  expect(sql.mock.calls[0][0]).toContain('FROM admin_sessions');
});

it.each(['?id=', '?id=invalid', '?page=-1', '?page=0.5', '?page=1e100'])('rejects invalid staff selection %s', async search => {
  session('admin');
  await expectRead(await GET(request('GET', search)), 400, 'GET');
  expect(sql).toHaveBeenCalledTimes(1);
});

it('returns a generic private error on a booking SELECT failure', async () => {
  session('admin');
  const response = await GET(request('GET'));
  await expectRead(response, 500, 'GET');
  expect(await response.json()).toEqual({ error: 'Unable to load bookings' });
});

it.each([false, true])('creates a receipt without trusting submitted identity or status (session %s)', async signedIn => {
  if (signedIn) session('user');
  sql.mockResolvedValueOnce({ rows: [{ id, status: 'REQUESTED', submitted_at: '2030-01-01' }] });
  const response = await submit();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ id, status: 'REQUESTED', submittedAt: '2030-01-01' });
  const [insert, params] = sql.mock.calls[sql.mock.calls.length - 1];
  expect(insert).toContain("'REQUESTED'");
  expect(params).toEqual([signedIn ? 'verified-account' : null, personal.customerName, personal.customerEmail,
    personal.customerPhone, body.journeyId, body.journeySlug, personal.journeyTitle, body.selectedDate,
    2, 0, 100.5, personal.specialRequests, personal.firstTimeChina, personal.traveledDevelopingRegions,
    personal.whatMattersMost, personal.departureCity]);
  expect(console.info).toHaveBeenCalledWith({ event: 'booking.submit', outcome: 'created' });
});

it.each([null, [], { ...body, customerName: '' }, { ...body, finalPrice: -1 },
  { ...body, finalPrice: 'NaN' }, { ...body, children: 1.2 }, { ...body, adults: -3 }])(
  'rejects an invalid submission before insertion', async invalid => {
    const response = await submit(invalid);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Invalid booking submission' });
    expect(sql).not.toHaveBeenCalled();
  });

it('rejects malformed JSON without logging it', async () => {
  const response = await POST(request('POST', '', '{' + personal.specialRequests));
  expect(response.status).toBe(400);
  expect(sql).not.toHaveBeenCalled();
});

it.each(['driver failure','missing receipt','identity lookup failure'])('hides submission internals on %s', async reason => {
  if (reason === 'driver failure') {
    sql.mockRejectedValueOnce(Object.assign(new Error(personal.customerEmail), {
      detail: personal.customerName, hint: personal.specialRequests, stack: personal.customerPhone,
    }));
  }
  if (reason === 'missing receipt') sql.mockResolvedValueOnce({ rows: [] });
  if (reason === 'identity lookup failure') cookie.mockReturnValue({ value: 'synthetic-session' });
  const response = await submit();
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'Failed to create booking' });
  expect(sql).toHaveBeenCalledTimes(1);
  if (reason === 'identity lookup failure') expect(sql.mock.calls[0][0]).toContain('FROM admin_sessions');
  expect(console.error).toHaveBeenCalledWith({ event: 'booking.submit', outcome: 'failed' });
});

it('keeps driver errors with submitted data out of status-update logs and responses', async () => {
  session('admin');
  sql.mockRejectedValueOnce(new Error(personal.specialRequests));
  const response = await PATCH(request('PATCH', '', JSON.stringify({ status: 'PROCESSED' })), { params: Promise.resolve({ id }) });
  expect(response.status).toBe(500);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toEqual({ error: 'Failed to update booking' });
});
