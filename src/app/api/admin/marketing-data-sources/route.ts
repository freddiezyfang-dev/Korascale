import { NextResponse } from 'next/server';

import { enforceAdminRead } from '@/lib/auth/requireAdmin.server';
import { listMarketingDataSources } from '@/lib/marketingHub/sourceRegistry.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
	const headers = { 'Cache-Control': 'private, no-store' };
	try {
		const guard = await enforceAdminRead();
		if (!guard.ok) {
			guard.response.headers.set('Cache-Control', headers['Cache-Control']);
			return guard.response;
		}

		const sources = await listMarketingDataSources();
		return NextResponse.json({ ok: true, sources }, { headers });
	} catch {
		return NextResponse.json(
			{ ok: false, error: 'REGISTRY_UNAVAILABLE' },
			{ status: 503, headers }
		);
	}
}
