import { getJourneyBySlugForPage } from '../../src/lib/journeyServer';
import { getPublishedArticleBySlug } from '../../src/lib/articleQuery.server';
import { contentReviewKey } from '../../src/lib/analytics/contentReview.server';

// Read-only. Run with credentials scoped to the intended public catalog.
async function main() {
  const [kind, slug] = process.argv.slice(2);
  if (!slug || !['journey', 'inspiration'].includes(kind)) throw new Error('Usage: tsx scripts/analytics/content-review.ts <journey|inspiration> <slug>');
  const record = kind === 'journey' ? await getJourneyBySlugForPage(slug) : await getPublishedArticleBySlug(slug);
  if (!record) throw new Error('No published record resolved.');
  console.log(JSON.stringify({ record, reviewKey: contentReviewKey(kind === 'journey' ? 'journey' : 'inspiration', record) }, null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
