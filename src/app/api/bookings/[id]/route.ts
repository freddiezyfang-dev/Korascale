import { NextRequest, NextResponse } from 'next/server';
import { enforceAdminWrite } from '@/lib/auth/requireAdmin.server';
import { query } from '@/lib/db';

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await enforceAdminWrite(request);
    if (!guard.ok) {
      guard.response.headers.set('Cache-Control', 'private, no-store');
      return guard.response;
    }

    const { id } = await context.params;
    const body = await request.json();
    const { status } = body;

    if (!status) {
      return reply({ error: 'Missing status' }, 400);
    }

    if (status === 'PROCESSED' || status === '已处理') {
      const { rows } = await query(
        `UPDATE bookings SET status = 'PROCESSED', processed_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING id, status, processed_at`,
        [id]
      );
      if (rows.length === 0) {
        return reply({ error: 'Booking not found' }, 404);
      }
      return reply(rows[0]);
    }

    const { rows } = await query(
      `UPDATE bookings SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING id, status`,
      [String(status), id]
    );
    if (rows.length === 0) {
      return reply({ error: 'Booking not found' }, 404);
    }
    return reply(rows[0]);
  } catch {
    console.error({ event: 'booking.update', outcome: 'failed' });
    return reply({ error: 'Failed to update booking' }, 500);
  }
}
