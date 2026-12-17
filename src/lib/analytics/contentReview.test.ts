import { expect, it } from 'vitest';
import { isContentReviewed, contentReviewKey } from './contentReview.server';
import { resolvePage } from './pages';

it.each(['journey', 'inspiration'] as const)('requires review of the exact %s content snapshot', kind => {
  const publicRecord = { id: 'public-1', slug: 'city-guide', body: [{ text: 'Museum visit.' }] };
  const key = contentReviewKey(kind, publicRecord);
  expect(isContentReviewed(kind, publicRecord, '')).toBe(false);
  expect(isContentReviewed(kind, { body: publicRecord.body, slug: publicRecord.slug, id: publicRecord.id }, key)).toBe(true);
  const changed = { ...publicRecord, body: [{ text: 'Synthetic treatment itinerary.' }] };
  expect(isContentReviewed(kind, changed, key)).toBe(false);
  const category = 'china-travel-planning';
  const path = kind === 'journey' ? '/journeys/city-guide' : '/inspirations/' + category + '/city-guide';
  expect(resolvePage(path, { kind, slug: changed.slug, category })).toBeUndefined();
  expect(resolvePage(path, { kind, slug: changed.slug, category, reviewed: false })).toBeUndefined();
});
