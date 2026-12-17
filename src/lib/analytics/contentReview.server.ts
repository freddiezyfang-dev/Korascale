import { createHash } from 'node:crypto';

// Bind the editorial decision to the entire resolved public record. A new body,
// itinerary, category or slug under an existing ID needs a fresh review.
export function contentReviewKey(kind: 'journey' | 'inspiration', record: object) {
  const snapshot = JSON.stringify(record, (_key, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
  return kind + ':' + createHash('sha256').update(snapshot).digest('hex');
}

export function isContentReviewed(kind: 'journey' | 'inspiration', record: object, approvals = process.env.GA_REVIEWED_CONTENT ?? '') {
  return Boolean(approvals) && approvals.split(',').map(s => s.trim()).includes(contentReviewKey(kind, record));
}
