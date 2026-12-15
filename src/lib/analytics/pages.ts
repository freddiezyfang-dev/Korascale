import { isCanonicalCategorySlug } from '@/lib/articleCategories';
import { isValidJourneyTypeSlug } from '@/config/journeyTypeRoutes';

export const SITE_ORIGIN = 'https://www.korascale.com';
export type BusinessUnit = 'business' | 'leisure' | 'unknown';
export type Page = {
  path: string;
  page_type: string;
  business_unit: BusinessUnit;
  content_type?: 'journey' | 'inspiration' | 'business_service';
  content_id?: string;
  content_slug?: string;
  destination?: string;
};

export type CatalogItem = {
  kind: 'journey' | 'inspiration' | 'place' | 'destination';
  slug: string;
  category?: string;
  id?: string;
  region?: string;
  journeyType?: string;
};

const publicPages = new Set([
  '/', '/journeys', '/inspirations', '/destinations', '/accommodations', '/about',
  '/contact', '/faq', '/support', '/links', '/search', '/currency', '/language',
  '/payment-methods', '/terms-and-conditions', '/privacy-policy', '/solutions', '/plan-your-journey',
]);
const services = ['/solutions/corporate-travel', '/solutions/corporate-travel-experiences'];
const regions = ['Southwest China', 'Northwest&Northern Frontier', 'North China', 'South China', 'East&Central China'];
const catalogSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function resolvePage(path: string, item?: CatalogItem): Page | undefined {
  if (publicPages.has(path)) {
    return { path, page_type: path.slice(1).replaceAll('-', '_') || 'home',
      business_unit: path === '/plan-your-journey' ? 'leisure' : 'unknown' };
  }
  if (services.includes(path)) {
    return { path, page_type: 'business_service', business_unit: 'business',
      content_type: 'business_service', content_slug: path.split('/')[2] };
  }

  const [, section, slug, type] = path.split('/');
  if (path === '/journeys/type/' + type && isValidJourneyTypeSlug(type)) {
    return { path, page_type: 'journey_type', business_unit: 'unknown' };
  }
  if (section === 'inspirations' && catalogSlug.test(slug) && path === '/inspirations/' + slug && isCanonicalCategorySlug(slug)) {
    return { path, page_type: 'inspiration_category', business_unit: 'unknown' };
  }
  if (path === '/destinations/sichuan') {
    return { path, page_type: 'destination', destination: 'sichuan', business_unit: 'unknown' };
  }
  // Dynamic pages supply catalog metadata only after resolving a published record.
  if (!item || item.slug.length > 100 || !catalogSlug.test(item.slug)) return;
  const { kind, category } = item;
  if (kind === 'place' || kind === 'destination') {
    const prefix = kind === 'place' ? '/places/' : '/destinations/';
    if (path === prefix + item.slug) return { path, page_type: kind, destination: item.slug, business_unit: 'unknown' };
    return;
  }
  const expected = kind === 'journey' ? '/journeys/' + item.slug :
    category && catalogSlug.test(category) && isCanonicalCategorySlug(category) && '/inspirations/' + category + '/' + item.slug;
  if (path !== expected) return;
  return {
    path, page_type: kind, content_type: kind, content_slug: item.slug,
    business_unit: kind === 'journey' && ['Deep Discovery', 'Explore Together', 'Signature Journeys'].includes(item.journeyType ?? '') ? 'leisure' : 'unknown',
    ...(item.id && /^[a-zA-Z0-9_-]{1,80}$/.test(item.id) ? { content_id: item.id } : {}),
    ...(item.region && regions.includes(item.region) ? { destination: item.region } : {}),
  };
}

const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_id', 'utm_content', 'utm_term',
  'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic'];

// Campaign values must come from the marketer's public taxonomy. A name or
// passport number can match a perfectly valid slug, so syntax alone is insufficient.
export function pageLocation(path: string, query: string, approvedTokens = '') {
  const input = new URLSearchParams(query);
  const approved = new Set(['google', 'bing', 'instagram', 'facebook', 'linkedin', 'tiktok',
    'newsletter', 'email', 'cpc', 'social', 'paid_social', 'organic', 'referral',
    ...approvedTokens.split(',').map(s => s.trim()).filter(Boolean)]);
  const url = new URL(path, SITE_ORIGIN);
  for (const key of utmKeys) {
    const values = input.getAll(key);
    if (values.length === 1 && approved.has(values[0]) && /^[\w.-]{1,100}$/.test(values[0])) {
      url.searchParams.set(key, values[0]);
    }
  }
  return url.href;
}

export function initialReferrer(raw: string) {
  try {
    const url = new URL(raw);
    // Only pass public referral domains. Discard paths, queries and tenant subdomains.
    const sources = ['google.com', 'bing.com', 'instagram.com', 'facebook.com', 'linkedin.com', 'tiktok.com', 'baidu.com'];
    const host = sources.find(domain => url.hostname === domain || url.hostname.endsWith('.' + domain));
    return host ? 'https://' + host + '/' : '';
  } catch { return ''; }
}
