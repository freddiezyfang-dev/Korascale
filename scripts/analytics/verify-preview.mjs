// Run against a local build with NEXT_PUBLIC_GA_MODE=mock.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:3000').origin;
assert.ok(['localhost', '127.0.0.1'].includes(new URL(origin).hostname), 'Use a loopback mock build.');
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const tagRequests = [];
  let attempts = 0;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (/google-analytics|googletagmanager/.test(url.hostname)) tagRequests.push(url.hostname);
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/inquiries') {
      attempts++;
      return route.fulfill({ status: attempts === 1 ? 500 : 201, json: attempts === 1 ?
        { success: false, error: 'Preview persistence failure' } :
        { success: true, submissionId: 'KS-20261215-PREV01', notificationStatus: 'skipped' } });
    }
    if (route.request().method() !== 'GET' && route.request().method() !== 'HEAD') return route.abort();
    return route.continue();
  });
  await context.addInitScript(() => {
    window.mockEvents = [];
    window.addEventListener('korascale:ga-mock', e => window.mockEvents.push(e.detail));
  });
  const page = await context.newPage();
  const names = () => page.evaluate(() => window.mockEvents.map(e => e.name));
  const click = name => page.getByRole('button', { name, exact: true }).click();
  await page.goto(origin + '/solutions/corporate-travel?email=private%40example.com');
  await click('Decline analytics');
  assert.deepEqual(await names(), []);
  await click('Analytics cookie settings');
  await click('Allow analytics');
  assert.deepEqual(await names(), ['page_view', 'view_business_service']);
  await page.locator('main button').first().click();
  assert.equal((await names()).at(-1), 'click_request_proposal');
  await page.keyboard.press('Escape');
  await page.locator('footer a[href="/contact"]').click();
  await page.getByRole('button', { name: 'Send Message' }).waitFor();
  assert.deepEqual(await names(), ['page_view', 'view_business_service', 'click_request_proposal', 'page_view']);
  const form = page.locator('form.inquiry-form');
  await click('Send Message');
  assert.equal(attempts, 0);
  assert.ok(!(await names()).includes('inquiry_start'));
  await form.getByLabel(/^Name/).fill('Example Traveler');
  await form.getByLabel(/^Email/).fill('private@example.com');
  await form.getByLabel(/^Subject/).fill('Private subject');
  await form.getByLabel(/^Message/).fill('Private message ZX1234567');
  await click('Send Message');
  await form.getByRole('alert').filter({ hasText: 'Something went wrong' }).waitFor();
  assert.equal(attempts, 1);
  assert.ok(!(await names()).includes('generate_lead'));
  await click('Send Message');
  await page.getByText('Message Received', { exact: true }).waitFor();
  const sent = await names();
  assert.equal(sent.filter(n => n === 'generate_lead').length, 1);
  assert.equal(sent.filter(n => n === 'inquiry_start').length, 1);
  // Run the actual delegated contact listener while keeping external apps closed.
  for (const selector of ['a[href^="mailto:"]', 'a[href^="https://wa.me/"]']) {
    await page.locator(selector).first().evaluate(a => {
      a.addEventListener('click', e => e.preventDefault(), { once: true });
      a.click();
    });
  }
  assert.deepEqual((await names()).slice(-2), ['contact_email', 'contact_whatsapp']);
  const all = JSON.stringify(await page.evaluate(() => window.mockEvents));
  for (const privateValue of ['private@example', 'Example Traveler', 'Private subject', 'ZX1234567', 'KS-20261215', 'wa.me', 'mailto:']) {
    assert.ok(!all.includes(privateValue));
  }
  const other = await context.newPage();
  await other.goto(origin + '/support');
  await other.getByRole('button', { name: 'Analytics cookie settings' }).waitFor();
  const count = (await names()).length;
  await click('Analytics cookie settings');
  await click('Decline analytics');
  await page.locator('footer a[href="/faq"]').click();
  await page.waitForURL('**/faq');
  assert.equal((await names()).length, count);
  await other.locator('footer a[href="/faq"]').click();
  await other.waitForURL('**/faq');
  assert.deepEqual(await other.evaluate(() => window.mockEvents.map(e => e.name)), ['page_view']);
  assert.deepEqual(tagRequests, []);
  console.log('Mock browser verification passed. No Google requests or real inquiry submissions.');
} finally {
  await browser.close();
}
