import { SITE_ORIGIN } from './pages';

export type EventName = 'page_view' | 'view_journey' | 'view_inspiration' | 'view_business_service' |
  'view_case_study' | 'click_plan_trip' | 'click_request_proposal' | 'inquiry_start' |
  'generate_lead' | 'contact_whatsapp' | 'contact_email';
export type Parameters = Record<string, string>;
export type Mode = { kind: 'google'; id: string } | { kind: 'mock' };
export type Transport = { event(name: EventName, params: Parameters): void; close(): void };

export function analyticsMode(origin: string, env = process.env.NEXT_PUBLIC_VERCEL_ENV,
  mode = process.env.NEXT_PUBLIC_GA_MODE, id = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
  nodeEnv = process.env.NODE_ENV): Mode | undefined {
  if (env === 'production' && nodeEnv === 'production' && origin === SITE_ORIGIN &&
      mode === 'live' && id && /^G-[A-Z0-9]{4,20}$/.test(id)) return { kind: 'google', id };
  if (mode === 'mock' && env !== 'production' && origin !== SITE_ORIGIN) return { kind: 'mock' };
}

export function openTransport(mode: Mode, allowed: () => boolean): Transport {
  if (mode.kind === 'mock') {
    return { event(name, params) {
      window.dispatchEvent(new CustomEvent('korascale:ga-mock', { detail: { name, params } }));
    }, close() {} };
  }

  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.title = 'Analytics';
  frame.referrerPolicy = 'no-referrer';
  const pending: { name: EventName; params: Parameters }[] = [];
  let send: Transport['event'] | undefined;
  let tagWindow: (Window & { dataLayer: IArguments[]; gtag: (...args: unknown[]) => void }) | null = null;

  frame.onload = () => {
    if (!allowed() || !pending.length || !frame.contentWindow || !frame.contentDocument) return;
    const doc = frame.contentDocument;
    const win = frame.contentWindow as NonNullable<typeof tagWindow>;
    tagWindow = win;
    win.dataLayer = [];
    // gtag.js consumes arguments objects from its own window's dataLayer.
    win.gtag = function () {
      // eslint-disable-next-line prefer-rest-params -- Google's command protocol expects IArguments.
      win.dataLayer.push(arguments);
    };
    win.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied',
      ad_user_data: 'denied', ad_personalization: 'denied' });
    // Destination initialization can precede the per-ID config in this isolated frame.
    const settings = { send_page_view: false, allow_google_signals: false,
      allow_ad_personalization_signals: false, cookie_prefix: 'ksga', cookie_domain: 'www.korascale.com',
      cookie_path: '/', cookie_update: false, cookie_expires: 15552000 };
    win.gtag('set', settings);
    win.gtag('js', new Date());
    const { page_location, page_referrer, page_title } = pending[0].params;
    win.gtag('set', { page_location, page_referrer, page_title });
    win.gtag('config', mode.id, settings);
    send = (name, params) => {
      if (name === 'page_view') {
        win.gtag('set', { page_location: params.page_location, page_referrer: params.page_referrer, page_title: params.page_title });
      }
      win.gtag('event', name, { ...params, send_to: mode.id });
    };
    for (const { name, params } of pending.splice(0)) send(name, params);
    const script = doc.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + mode.id;
    doc.head.appendChild(script);
  };
  frame.src = '/api/analytics/frame';
  document.body.appendChild(frame);
  return {
    event(name, params) {
      if (send) send(name, params);
      else pending.push({ name, params });
    },
    close() {
      frame.onload = null;
      if (tagWindow) {
        Reflect.set(tagWindow, 'ga-disable-' + mode.id, true);
        tagWindow.dataLayer.length = 0;
      }
      pending.length = 0;
      frame.remove();
    },
  };
}
