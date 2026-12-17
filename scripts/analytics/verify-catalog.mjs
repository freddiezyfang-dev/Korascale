// Requires the four published synthetic records in fixtures.sql and mock analytics.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:4143').origin;
const local = ['127.0.0.1', 'localhost'].includes(new URL(origin).hostname);
assert.ok(local || (origin.endsWith('.vercel.app') && process.env.QA_ISOLATED_PREVIEW_ORIGIN === origin),
  'Confirm the exact hosted fixture deployment and database isolation first.');
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const events = [];
  const google = [];
  let receipt;
  let submissions = 0;
  await context.exposeBinding('captureEvent', (_, event) => events.push(event));
  await context.addInitScript(() => window.addEventListener('korascale:ga-mock', e => window.captureEvent(e.detail)));
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) {
      if (/google-analytics|googletagmanager/.test(url.hostname)) google.push(url.hostname);
      return route.abort();
    }
    if (request.method() === 'POST' && url.pathname === '/api/inquiries') {
      assert.equal(request.postDataJSON().email, 'fixture@example.invalid');
      submissions++;
      if (receipt) return route.fulfill({ status: 201, json: receipt });
      const response = await route.fetch({ maxRedirects: 0 });
      assert.equal(response.status(), 201);
      receipt = await response.json();
      assert.equal(receipt.success, true);
      assert.equal(receipt.notificationStatus, 'skipped');
      return route.fulfill({ response });
    }
    if (!['GET', 'HEAD'].includes(request.method())) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const article = '/inspirations/china-travel-planning/qa-city-guide';
  const journey = '/journeys/qa-museum-walk';
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const count = name => events.filter(e => e.name === name).length;
  async function expectViews(start, ...names) {
    await page.waitForFunction(() => document.readyState !== 'loading');
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.deepEqual(events.slice(start).map(e => e.name), names);
  }
  await page.goto(origin + journey + '?utm_campaign=2026q4-cn-museums&utm_medium=email&email=canary#private',
    { referer: 'https://www.sungrowpower.com/en/qa?invite=canary' });
  await click('Decline analytics');
  assert.deepEqual(events, []);
  await click('Analytics cookie settings');
  await click('Allow analytics');
  await expectViews(0, 'page_view', 'view_journey');
  assert.equal(events[0].params.page_referrer, 'https://www.sungrowpower.com/');
  assert.equal(events[0].params.page_location, 'https://www.korascale.com' + journey + '?utm_medium=email&utm_campaign=2026q4-cn-museums');
  const cta = page.getByTestId('tourism-page-cta').getByRole('button').first();
  await cta.click();
  assert.equal(events.at(-1).name, 'click_plan_trip');
  assert.equal(events.at(-1).params.cta_location, 'page_end');
  await page.keyboard.press('Escape');
  let start = events.length;
  await page.locator('footer a[href="/contact"]').click();
  await page.waitForURL('**/contact');
  await expectViews(start, 'page_view');
  start = events.length;
  await page.goBack();
  await page.getByRole('button', { name: 'Analytics cookie settings' }).waitFor();
  await expectViews(start, 'page_view', 'view_journey');
  start = events.length;
  await page.goForward();
  await page.waitForURL('**/contact');
  await expectViews(start, 'page_view');
  async function submit() {
    const form = page.locator('form.inquiry-form');
    await form.getByLabel(/^Name/).fill('Fixture Canary');
    await form.getByLabel(/^Email/).fill('fixture@example.invalid');
    await form.getByLabel(/^Subject/).fill('Synthetic inquiry');
    await form.getByLabel(/^Message/).fill('Synthetic passport QA000000');
    await click('Send Message');
    await page.getByText('Message Received', { exact: true }).waitFor();
  }
  await submit();
  assert.equal(count('generate_lead'), 1);
  await page.locator('footer a[href="/faq"]').click();
  await page.waitForURL('**/faq');
  await page.locator('footer a[href="/contact"]').click();
  await submit();
  assert.equal(submissions, 2);
  assert.equal(count('generate_lead'), 1);
  assert.equal(count('inquiry_start'), 2);
  start = events.length;
  await page.goto(origin + '/inspirations/wrong-category/qa-city-guide');
  await page.waitForURL('**' + article);
  await page.getByRole('button', { name: 'Analytics cookie settings' }).waitFor();
  await expectViews(start, 'page_view', 'view_inspiration');
  assert.equal(events.at(-1).params.content_slug, 'qa-city-guide');
  await page.getByTestId('tourism-page-cta').getByRole('button').click();
  assert.equal(events.at(-1).params.cta_location, 'page_end');
  await page.keyboard.press('Escape');
  start = events.length;
  await page.locator('a[href$="/qa-city-notes"]:visible').first().click();
  await page.waitForURL('**/qa-city-notes');
  await expectViews(start);
  await page.locator('footer a[href="/support"]').click();
  await page.waitForURL('**/support');
  await expectViews(start, 'page_view');
  assert.equal(events.at(-1).params.page_referrer, '');
  for (const path of ['/journeys/qa-quiet-walk', '/solutions/healthcare-access-china']) {
    start = events.length;
    await page.goto(origin + path);
    await expectViews(start);
  }
  const second = await context.newPage();
  await second.goto(origin + journey);
  await second.getByRole('button', { name: 'Analytics cookie settings' }).waitFor();
  await page.goto(origin + article);
  await click('Analytics cookie settings');
  await click('Decline analytics');
  start = events.length;
  await second.locator('footer a[href="/contact"]').click();
  await second.waitForURL('**/contact');
  await page.locator('footer a[href="/support"]').click();
  await page.waitForURL('**/support');
  await expectViews(start);
  assert.deepEqual(google, []);
  assert.doesNotMatch(JSON.stringify(events), /canary|QA000000|example\.invalid|qa-quiet-walk|qa-city-notes|healthcare-access|KS-\d/i);
  console.log('Passed published fixture navigation, canonicalization, CTA, consent, attribution and receipt replay. One synthetic inquiry persisted.');
} finally { await browser.close(); }
