import { WHATSAPP_URL } from '@/lib/contactChannels';
import { INQUIRY_INTENTS, type InquiryIntent } from '@/lib/inquiries/types';
import { isValidSubmissionIdFormat } from '@/lib/inquiries/submissionId';
import { clearAnalyticsCookies, readConsent, saveConsent, type Choice } from './consent';
import { initialReferrer } from './referrals';
import { pageLocation, resolvePage, SITE_ORIGIN, type CatalogItem, type Page } from './pages';
import { analyticsMode, openTransport, type EventName, type Parameters, type Transport } from './transport';

let catalog: CatalogItem | undefined;
let transport: Transport | undefined;
let current: Page | undefined;
let pageParams: Parameters = {};
let deniedInMemory = false;
let firstConsentedView = true;
const leads = new Set<string>();
export const PAGE_READY = 'korascale:analytics-page';

export function registerCatalogItem(item: CatalogItem) {
  catalog = item;
  window.dispatchEvent(new Event(PAGE_READY));
  return () => {
    if (catalog !== item) return;
    catalog = undefined;
    // A replacement marker may register during this same commit (including Strict Mode).
    queueMicrotask(() => {
      if (!catalog && typeof window !== 'undefined') window.dispatchEvent(new Event(PAGE_READY));
    });
  };
}

function availablePage() {
  if (typeof window === 'undefined' || !analyticsMode(window.location.origin)) return;
  return resolvePage(window.location.pathname, catalog);
}

function permitted() {
  return !deniedInMemory && readConsent()?.choice === 'granted';
}

function stop() {
  transport?.close();
  transport = undefined;
  current = undefined;
  pageParams = {};
}

export function chooseAnalytics(choice: Choice) {
  deniedInMemory = choice === 'denied';
  const saved = saveConsent(choice);
  if (!saved) deniedInMemory = true;
  syncAnalytics();
  return saved;
}

export function refreshStoredConsent() {
  deniedInMemory = false;
}

export function syncAnalytics() {
  const mode = analyticsMode(window.location.origin);
  if (!mode) return false;
  const next = resolvePage(window.location.pathname, catalog);
  const allowed = permitted();
  if (!next || !allowed) {
    stop();
    if (!allowed && mode.kind === 'google') clearAnalyticsCookies();
    return Boolean(next);
  }
  if (current?.path === next.path) return true;
  const { path, ...context } = next;
  const page_referrer = current ? SITE_ORIGIN + current.path : firstConsentedView ? initialReferrer(document.referrer) : '';
  firstConsentedView = false;
  current = next;
  pageParams = { ...context, site_language: 'en', page_title: next.page_type, page_referrer,
    page_location: pageLocation(path, window.location.search, process.env.NEXT_PUBLIC_GA_UTM_VALUES) };
  transport ??= openTransport(mode, () => Boolean(availablePage()) && permitted());
  transport.event('page_view', pageParams);
  if (next.content_type) transport.event(`view_${next.content_type}`, pageParams);
  return true;
}

function emit(name: EventName, extra: Parameters) {
  if (!transport || !current || !permitted() || current.path !== window.location.pathname) return false;
  transport.event(name, { ...pageParams, ...extra });
  return true;
}

function inquiryParams(intent: InquiryIntent) {
  const business_unit = intent === 'corporate_visit' ? 'business' :
    intent === 'custom_journey' ? 'leisure' : intent === 'journey_request' ? current?.business_unit ?? 'unknown' : 'unknown';
  return { inquiry_type: intent, business_unit };
}

export function inquiryStart(intent: InquiryIntent) {
  return INQUIRY_INTENTS.includes(intent) && emit('inquiry_start', inquiryParams(intent));
}

// Keep the submission reference local. Ignore responses arriving after withdrawal
// or navigation, and never backfill a form submitted without consent.
export function onInquiryCreated(intent: InquiryIntent) {
  const startedOn = current;
  const activeTransport = transport;
  return (id: string) => {
    if (!startedOn || current !== startedOn || transport !== activeTransport ||
        !INQUIRY_INTENTS.includes(intent) || !isValidSubmissionIdFormat(id) || leads.has(id)) return;
    if (emit('generate_lead', inquiryParams(intent))) leads.add(id);
  };
}

export function inquiryClick(intent: 'custom_journey' | 'corporate_visit' | 'journey_request',
  location: 'page_end' | 'hero' | 'article' | 'corporate_hero' | 'corporate_bottom' | 'journey_detail' | 'planning' | 'navigation' | 'content' | 'footer') {
  emit(intent === 'corporate_visit' ? 'click_request_proposal' : 'click_plan_trip',
    { ...inquiryParams(intent), cta_location: location });
}

export function trackPublicLink(event: MouseEvent) {
  if (!transport || !(event.target instanceof Element)) return;
  const anchor = event.target.closest('a');
  if (!anchor) return;
  const location = anchor.closest('footer') ? 'footer' : anchor.closest('header,nav') ? 'navigation' : 'content';
  if (anchor.protocol === 'mailto:') emit('contact_email', { cta_location: location });
  else if (anchor.origin + anchor.pathname === WHATSAPP_URL) emit('contact_whatsapp', { cta_location: location });
  else if (anchor.origin === window.location.origin && anchor.pathname === '/plan-your-journey') {
    inquiryClick('custom_journey', location);
  }
}
