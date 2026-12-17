import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyticsMode, openTransport } from './transport';
import { initialReferrer } from './referrals';
import { pageLocation, resolvePage, SITE_ORIGIN } from './pages';
import { clearAnalyticsCookies, CONSENT_KEY } from './consent';
import { submitInquiryClient } from '@/components/inquiries/submitInquiryClient';
import { chooseAnalytics, inquiryClick, onInquiryCreated, registerCatalogItem, syncAnalytics } from './client';

const preview = 'https://review.vercel.app';
const intent = 'general_contact';
const payload = { intent, sourceType: 'contact', channel: 'form', name: 'Example Traveler',
  phone: '15555551234', email: 'private@example.com', message: 'Passport ZX1234567' } as const;

describe('environment and reporting contract', () => {
  it('requires every production gate and restricts mock mode to nonproduction hosts', () => {
    const id = 'G-TESTONLY';
    expect(analyticsMode(SITE_ORIGIN, 'production', 'live', id, 'production')).toEqual({ kind: 'google', id });
    for (const [host, env, mode, stream, build] of [
      [preview, 'production', 'live', id, 'production'], [SITE_ORIGIN, 'preview', 'live', id, 'production'],
      [SITE_ORIGIN, 'production', 'live', id, 'development'], [SITE_ORIGIN, 'production', 'live', 'bad', 'production'],
      [SITE_ORIGIN, 'production', '', id, 'production'], [SITE_ORIGIN, 'preview', 'mock', id, 'production'],
    ]) expect(analyticsMode(host, env, mode, stream, build as 'production')).toBeUndefined();
    expect(analyticsMode(preview, 'preview', 'mock', id)).toEqual({ kind: 'mock' });
  });

  it('keeps only approved UTM values and drops arbitrary URLs, duplicate values and tenant identifiers', () => {
    const raw = '?utm_source=newsletter&utm_campaign=winter&utm_term=ZX1234567&utm_medium=email&utm_medium=sms&email=private%40example.com&gclid=123';
    expect(pageLocation('/contact', raw, 'newsletter,winter,email,sms')).toBe(SITE_ORIGIN + '/contact?utm_source=newsletter&utm_campaign=winter');
    expect(initialReferrer('https://name.google.com/personal?email=private')).toBe('');
    expect(initialReferrer('https://name.example.com/')).toBe('');
  });

  it('requires a resolved catalog record, valid public path and an evidence-backed business unit', () => {
    expect(resolvePage('/journeys/alice')).toBeUndefined();
    const article = { kind: 'inspiration', reviewed: true, slug: 'china-guide', category: 'china-travel-planning', id: 'public-1' } as const;
    expect(resolvePage('/inspirations/china-travel-planning/china-guide', article)).toMatchObject({ business_unit: 'unknown', content_id: 'public-1' });
    expect(resolvePage('/journeys/plateau', { kind: 'journey', reviewed: true, slug: 'plateau', journeyType: 'Group Tours', region: payload.name, id: payload.email })).toEqual({
      path: '/journeys/plateau', page_type: 'journey', business_unit: 'unknown', content_type: 'journey', content_slug: 'plateau',
    });
    for (const path of ['/admin', '/guest-portal', '/checkout', '/booking/test', '/auth/login', '/inspirations/%', '/solutions/healthcare-access-china']) {
      expect(resolvePage(path)).toBeUndefined();
    }
  });
});

describe('consented event delivery', () => {
  const browser = new EventTarget() as EventTarget & { location: URL };
  const events: { name: string; params: Record<string, string> }[] = [];
  browser.addEventListener('korascale:ga-mock', event => events.push((event as CustomEvent).detail));

  beforeEach(() => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', { setItem: storage.set.bind(storage), getItem: storage.get.bind(storage) });
    vi.stubGlobal('document', { referrer: '', cookie: '' });
    browser.location = new URL('/contact?email=private%40example.com', preview);
    vi.stubGlobal('window', browser);
    vi.stubEnv('NEXT_PUBLIC_GA_MODE', 'mock');
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'preview');
    events.length = 0;
    chooseAnalytics('denied');
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('keeps analytics disabled when consent storage is inaccessible', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); },
    });
    expect(chooseAnalytics('granted')).toBe(false);
    syncAnalytics();
    inquiryClick('custom_journey', 'hero');
    expect(events).toHaveLength(0);
  });

  it('expires only the cookies owned by this tag', () => {
    const writes: string[] = [];
    vi.stubGlobal('document', {
      get cookie() { return 'ksga_ga=first; essential_session=keep; ksga_ga_TEST=second'; },
      set cookie(value: string) { writes.push(value); },
    });
    clearAnalyticsCookies();
    expect(writes).toHaveLength(4);
    expect(writes.every(v => v.startsWith('ksga_ga') && v.includes('Max-Age=0'))).toBe(true);
    expect(writes.filter(v => v.includes('Domain=www.korascale.com'))).toHaveLength(2);
  });

  it('drops denied interactions and deduplicates rerenders, query edits and detail views across navigation', () => {
    syncAnalytics();
    inquiryClick('custom_journey', 'hero');
    expect(events).toHaveLength(0);
    chooseAnalytics('granted');
    browser.location.search = '?q=personal';
    syncAnalytics();
    browser.location.pathname = '/journeys/plateau';
    const detach = registerCatalogItem({ kind: 'journey', reviewed: true, slug: 'plateau', journeyType: 'Deep Discovery', region: 'Southwest China' });
    syncAnalytics();
    syncAnalytics();
    inquiryClick('journey_request', 'journey_detail');
    expect(events[2].params).toMatchObject({ destination: 'Southwest China', business_unit: 'leisure' });
    detach();
    browser.location.pathname = '/solutions/corporate-travel';
    syncAnalytics();
    inquiryClick('corporate_visit', 'corporate_bottom');
    browser.location.pathname = '/contact';
    syncAnalytics();
    expect(events.map(e => e.name)).toEqual(['page_view', 'page_view', 'view_journey', 'click_plan_trip',
      'page_view', 'view_business_service', 'click_request_proposal', 'page_view']);
    expect(events.at(-1)?.params.page_referrer).toBe(SITE_ORIGIN + '/solutions/corporate-travel');
  });

  it('stops on a reclassified record at the same path and drops its pending receipt', () => {
    browser.location.pathname = '/journeys/city-notes';
    const item = { kind: 'journey', slug: 'city-notes' } as const;
    registerCatalogItem({ ...item, reviewed: true });
    chooseAnalytics('granted');
    const receipt = onInquiryCreated('journey_request');
    const remove = registerCatalogItem({ ...item, reviewed: false });
    syncAnalytics();
    receipt('KS-20261216-ABC001');
    inquiryClick('journey_request', 'journey_detail');
    remove();
    browser.location.pathname = '/contact';
    syncAnalytics();
    expect(events.map(e => e.name)).toEqual(['page_view', 'view_journey', 'page_view']);
    expect(events.at(-1)?.params.page_referrer).toBe('');
  });

  it('discards in-flight conversions on withdrawal, expiry or a changed page', () => {
    const preConsent = onInquiryCreated(intent);
    chooseAnalytics('granted');
    preConsent('KS-20261215-EARLY1');
    const old = onInquiryCreated(intent);
    chooseAnalytics('denied');
    chooseAnalytics('granted');
    old('KS-20261215-STALE1');
    const pending = onInquiryCreated(intent);
    browser.location.pathname = '/admin';
    pending('KS-20261215-STALE2');
    syncAnalytics();
    browser.location.pathname = '/contact';
    syncAnalytics();
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ choice: 'granted', expires: 0 }));
    onInquiryCreated(intent)('KS-20261215-STALE3');
    expect(events.filter(e => e.name === 'generate_lead')).toHaveLength(0);
  });

  it('counts confirmed receipts once independently of notification delivery and strips customer data', async () => {
    chooseAnalytics('granted');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const reply = (status: number, data: unknown) => fetch.mockResolvedValueOnce(Response.json(data, { status }));
    const success = { success: true, submissionId: 'KS-20261215-ABC123', notificationStatus: 'failed' };
    for (const [status, body, honeypot] of [
      [400, { success: false, errors: { email: 'invalid' } }, ''],
      [500, { success: false, error: 'failed' }, ''],
      [201, { ...success, notificationStatus: 'skipped' }, 'bot'],
      [201, { ...success, submissionId: '' }, ''],
    ] as const) {
      reply(status, body);
      await submitInquiryClient(payload, honeypot);
    }
    fetch.mockRejectedValueOnce(new Error('offline'));
    await submitInquiryClient(payload, '');
    expect(events.filter(e => e.name === 'generate_lead')).toHaveLength(0);
    for (const notificationStatus of ['failed', 'sent', 'skipped']) {
      reply(201, { ...success, notificationStatus });
      await submitInquiryClient(payload, '');
    }
    reply(201, { ...success, submissionId: 'KS-20261215-ABC124', notificationStatus: 'skipped' });
    await submitInquiryClient(payload, '');
    expect(events.filter(e => e.name === 'generate_lead')).toHaveLength(2);
    for (const value of [payload.name, payload.phone, payload.email, payload.message, 'KS-20261215', '?email']) {
      expect(JSON.stringify(events)).not.toContain(value);
    }
  });
});

it('initializes the isolated tag once with manual pageviews, then disables and removes it', () => {
  const script: Record<string, string> = {};
  const appendChild = vi.fn();
  const win = {} as { dataLayer: IArguments[]; 'ga-disable-G-TESTONLY': boolean };
  const frame = { contentDocument: { head: { appendChild }, createElement: () => script }, contentWindow: win,
    remove: vi.fn(), onload: null as (() => void) | null };
  vi.stubGlobal('document', { createElement: () => frame, body: { appendChild: vi.fn() } });
  try {
    const adapter = openTransport({ kind: 'google', id: 'G-TESTONLY' }, () => true);
    adapter.event('page_view', { page_location: SITE_ORIGIN, page_title: 'home', page_referrer: '' });
    frame.onload!();
    const commands = win.dataLayer.map(args => Array.from(args));
    expect(commands.filter(args => args[0] === 'event')).toHaveLength(1);
    const config = commands.find(args => args[0] === 'config');
    expect(commands[1]).toEqual(['set', config?.[2]]);
    expect(commands[1][1]).toMatchObject({ send_page_view: false, cookie_prefix: 'ksga', cookie_domain: 'www.korascale.com' });
    expect(commands[2][0]).toBe('js');
    expect(commands).toContainEqual(['config', 'G-TESTONLY', expect.objectContaining({ send_page_view: false, allow_google_signals: false })]);
    expect(commands[0][2]).toMatchObject({ analytics_storage: 'granted', ad_user_data: 'denied' });
    expect(script.referrerPolicy).toBe('no-referrer');
    expect(appendChild).toHaveBeenCalledTimes(1);
    adapter.close();
    expect(win['ga-disable-G-TESTONLY']).toBe(true);
    expect(frame.remove).toHaveBeenCalled();
    expect(win.dataLayer).toHaveLength(0);
  } finally { vi.unstubAllGlobals(); }
});
