import { NextRequest, NextResponse } from 'next/server';
import { enforceAdminRead } from '@/lib/auth/requireAdmin.server';
import { getAuthenticatedUser } from '@/lib/auth/session.server';
import { query } from '@/lib/db';

export const dynamic = 'force-dynamic';

const privateHeaders = { 'Cache-Control': 'private, no-store' };
const pageSize = 50;
const bookingId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invalidSubmission() {
  console.info({ event: 'booking.submit', outcome: 'invalid' });
  return NextResponse.json({ error: 'Invalid booking submission' }, { status: 400, headers: privateHeaders });
}

function numeric(value: unknown) {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
}

export async function POST(request: NextRequest) {
  let body;
  try {
    body = await request.json();
  } catch {
    return invalidSubmission();
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalidSubmission();

  const { customerName, customerEmail, journeyId, journeySlug, selectedDate } = body;
  const required = [customerName, customerEmail, journeyId, journeySlug, selectedDate];
  const optional = [body.customerPhone, body.journeyTitle, body.specialRequests, body.firstTimeChina,
    body.traveledDevelopingRegions, body.whatMattersMost, body.departureCity];
  const adults = numeric(body.adults ?? 2);
  const children = numeric(body.children ?? 0);
  const finalPrice = numeric(body.finalPrice);
  if (required.some(v => typeof v !== 'string' || !v.trim()) ||
      optional.some(v => v != null && typeof v !== 'string') ||
      !Number.isSafeInteger(adults) || adults < 1 || !Number.isSafeInteger(children) || children < 0 ||
      !Number.isFinite(finalPrice) || finalPrice < 0) {
    return invalidSubmission();
  }

  try {
    // Public requests may omit a session. Only a verified session can link an account.
    const user = await getAuthenticatedUser();
    const { rows } = await query(
      `INSERT INTO bookings (
        user_id, customer_name, customer_email, customer_phone,
        journey_id, journey_slug, journey_title, selected_date,
        adults, children, final_price, special_requests,
        first_time_china, traveled_developing_regions, what_matters_most,
        departure_city, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10, $11, $12, $13, $14, $15, $16, 'REQUESTED')
      RETURNING id, status, submitted_at`,
      [user?.id ?? null, customerName, customerEmail, body.customerPhone || null,
        journeyId, journeySlug, body.journeyTitle || null, selectedDate, adults, children,
        finalPrice, body.specialRequests || null, body.firstTimeChina || null,
        body.traveledDevelopingRegions || null, body.whatMattersMost || null, body.departureCity || null]
    );
    if (!rows[0]) throw new Error('Missing booking receipt');
    console.info({ event: 'booking.submit', outcome: 'created' });
    return NextResponse.json({ id: rows[0].id, status: rows[0].status, submittedAt: rows[0].submitted_at },
      { headers: privateHeaders });
  } catch {
    console.error({ event: 'booking.submit', outcome: 'failed' });
    return NextResponse.json({ error: 'Failed to create booking' }, { status: 500, headers: privateHeaders });
  }
}

async function readBookings(request: NextRequest, head: boolean) {
  function reply(status: number, data?: unknown) {
    const init = { status, headers: privateHeaders };
    return head ? new Response(null, init) : NextResponse.json(data, init);
  }

  try {
    const guard = await enforceAdminRead();
    if (!guard.ok) return reply(guard.response.status, await guard.response.json());

    const params = request.nextUrl.searchParams;
    const id = params.get('id');
    const page = Number(params.get('page') ?? 0);
    if ((id !== null && !bookingId.test(id)) || !Number.isSafeInteger(page * pageSize) ||
        !Number.isInteger(page) || page < 0) {
      return reply(400, { error: 'Invalid booking selection' });
    }
    if (head) return reply(200);

    if (id !== null) {
      const { rows } = await query(
        `SELECT id, customer_name, customer_email, customer_phone, journey_id, journey_slug,
                journey_title, selected_date, adults, children, final_price, special_requests,
                first_time_china, traveled_developing_regions, what_matters_most, departure_city,
                status, submitted_at, processed_at
         FROM bookings WHERE id = $1`, [id]);
      return reply(200, { bookings: rows });
    }

    const { rows } = await query(
      `SELECT id, customer_name, journey_slug, journey_title, selected_date, adults, children,
              final_price, status, submitted_at
       FROM bookings ORDER BY submitted_at DESC, id DESC LIMIT $1 OFFSET $2`,
      [pageSize + 1, page * pageSize]);
    return reply(200, { bookings: rows.slice(0, pageSize), hasMore: rows.length > pageSize });
  } catch {
    console.error({ event: 'booking.read', outcome: 'failed' });
    return reply(500, { error: 'Unable to load bookings' });
  }
}

export function GET(request: NextRequest) {
  return readBookings(request, false);
}

export function HEAD(request: NextRequest) {
  return readBookings(request, true);
}
