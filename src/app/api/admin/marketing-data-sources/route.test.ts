import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth/session.server', () => ({ getAuthenticatedUser: vi.fn() }));
vi.mock('@/lib/marketingHub/sourceRegistry.server', () => ({ listMarketingDataSources: vi.fn() }));

import { getAuthenticatedUser } from '@/lib/auth/session.server';
import { listMarketingDataSources } from '@/lib/marketingHub/sourceRegistry.server';
import * as route from './route';

const admin = { id: 'test', email: '', name: '', isAdmin: true, role: 'admin' };

describe('admin marketing registry', () => {
	beforeEach(() => vi.mocked(getAuthenticatedUser).mockResolvedValue(admin));
	afterEach(() => vi.resetAllMocks());

	it.each([
		[null, 401],
		[{ ...admin, isAdmin: false, role: 'user' }, 403],
	] as const)('enforces the admin guard before reading the registry (%s)', async (user, status) => {
		vi.mocked(getAuthenticatedUser).mockResolvedValue(user);
		const response = await route.GET();
		expect(response.status).toBe(status);
		expect(response.headers.get('Cache-Control')).toContain('no-store');
		expect(listMarketingDataSources).not.toHaveBeenCalled();
	});

	it('returns a private list to an admin, including disabled sources', async () => {
		const sources = [{ source_id: 'google_trends', enabled: false }];
		vi.mocked(listMarketingDataSources).mockResolvedValue(sources);
		const response = await route.GET();
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true, sources });
		expect(response.headers.get('Cache-Control')).toBe('private, no-store');
	});

	it('returns a generic unavailable response on a database failure', async () => {
		vi.mocked(listMarketingDataSources).mockRejectedValue(new Error('private connection details'));
		const response = await route.GET();
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({ ok: false, error: 'REGISTRY_UNAVAILABLE' });
	});

	it('only exports the GET handler and route configuration', () => {
		expect(Object.keys(route).sort()).toEqual(['GET', 'dynamic', 'runtime']);
	});
});
