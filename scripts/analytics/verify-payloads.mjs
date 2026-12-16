// Run only against a local live-mode fixture build using G-KSQATEST01.
// The browser cannot resolve external hosts. Only the Node-side loopback fetch makes a connection.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';

const local = new URL(process.argv[2]).origin;
assert.equal(new URL(local).hostname, '127.0.0.1');
const script = await readFile(process.argv[3]);
const id = 'G-KSQATEST01';
assert.ok(script.includes(id), 'Supply the vendor script downloaded for the synthetic ID.');
const origin = 'https://www.korascale.com';
const googleTag = 'https://www.googletagmanager.com/gtag/js?id=' + id;
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND'] });
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const packets = [];
  const unexpected = [];
  let loads = 0;
  await context.route('**/*', async route => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.origin === origin) {
      if (req.method() === 'POST' && u.pathname === '/api/inquiries') {
        return route.fulfill({ status: 201, json: { success: true, submissionId: 'KS-20261216-WIRE01', notificationStatus: 'skipped' } });
      }
      if (req.method() !== 'GET' && req.method() !== 'HEAD') return route.abort();
      const response = await route.fetch({ url: local + u.pathname + u.search, maxRedirects: 0 });
      return route.fulfill({ response });
    }
    if (req.url() === googleTag) {
      loads++;
      assert.equal((await req.allHeaders()).referer, undefined);
      return route.fulfill({ contentType: 'application/javascript', body: script });
    }
    if (['www.google-analytics.com', 'region1.google-analytics.com', 'analytics.google.com'].includes(u.hostname) && u.pathname === '/g/collect') {
      const body = req.postData() ?? '';
      const headers = await req.allHeaders();
      for (const line of body.split('\n')) {
        const params = Object.fromEntries([...u.searchParams, ...new URLSearchParams(line)]);
        packets.push({ params, raw: JSON.stringify([req.url(), body, headers]) });
      }
      return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    // Page-owned presentation assets are also intercepted. A tag-frame request
    // to any of these hosts is unexpected and fails the check.
    const pageAsset = req.frame() === req.frame().page().mainFrame() && req.method() === 'GET' &&
      ((u.hostname === 'api.mapbox.com' && req.resourceType() === 'stylesheet') ||
       (u.hostname === 'fonts.googleapis.com' && u.pathname === '/css2' && req.resourceType() === 'stylesheet') ||
       (u.hostname === 'images.unsplash.com' && req.resourceType() === 'image'));
    if (!pageAsset) unexpected.push(u.origin + u.pathname);
    return route.abort();
  });
  const page = await context.newPage();
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const settle = () => page.waitForTimeout(1800); // GA may batch before sendBeacon.
  await page.goto(origin + '/contact?email=wire-patient%40example.invalid&utm_medium=email&utm_campaign=2026q4-cn-museums#QA999999',
    { referer: 'https://search.naver.com/search?query=wire-patient' });
  await click('Decline analytics');
  await settle();
  assert.ok(!(await context.cookies()).some(c => c.name.startsWith('ksga')));
  assert.equal(loads, 0);
  assert.equal(packets.length, 0);
  await click('Analytics cookie settings');
  await click('Allow analytics');
  await page.waitForFunction(() => document.cookie.includes('ksga'));
  const form = page.locator('form.inquiry-form');
  await form.getByLabel(/^Name/).fill('Wire Patient');
  await form.getByLabel(/^Email/).fill('wire-patient@example.invalid');
  await form.getByLabel(/^Subject/).fill('Private medical subject');
  await form.getByLabel(/^Message/).fill('Passport QA999999 phone 15555551234');
  await click('Send Message');
  await page.getByText('Message Received', { exact: true }).waitFor();
  await settle();
  const names = () => packets.map(p => p.params.en);
  for (let i = 0; i < 20 && !names().includes('generate_lead'); i++) await page.waitForTimeout(500);
  assert.deepEqual(names(), ['page_view', 'inquiry_start', 'generate_lead']);
  for (const { params } of packets) {
    assert.equal(params.tid, id);
    assert.equal(params.dl, origin + '/contact?utm_medium=email&utm_campaign=2026q4-cn-museums');
    assert.equal(params.dr, 'https://search.naver.com/');
  }
  const size = packets.length;
  for (const path of ['/journeys/qa-quiet-walk', '/inspirations/china-travel-planning/qa-city-notes', '/solutions/healthcare-access-china']) {
    await page.goto(origin + path);
    await settle();
    assert.equal(await page.locator('iframe[title="Analytics"]').count(), 0);
    assert.equal(packets.length, size, 'unexpected collection on excluded page or teardown');
  }
  await page.locator('footer a[href="/support"]').click();
  await page.waitForURL('**/support');
  for (let i = 0; i < 24 && packets.length === size; i++) await page.waitForTimeout(500);
  const last = packets.at(-1).params;
  assert.equal(last.en, 'page_view');
  assert.equal(last.dl, origin + '/support');
  const cookies = (await context.cookies()).filter(c => c.name.startsWith('ksga'));
  assert.ok(cookies.length > 0);
  await click('Analytics cookie settings');
  await click('Decline analytics');
  await page.locator('footer a[href="/faq"]').click();
  await page.waitForTimeout(6500);
  assert.deepEqual(names(), ['page_view', 'inquiry_start', 'generate_lead', 'page_view']);
  assert.equal((await context.cookies()).filter(c => c.name.startsWith('ksga')).length, 0);
  assert.equal(loads, 2);
  assert.deepEqual(unexpected, []);
  for (const { raw } of packets) {
    const decoded = decodeURIComponent(raw.replaceAll('+', ' '));
    assert.doesNotMatch(decoded, /wire.patient|example\.invalid|qa999999|15555551234|private medical|ks-20261216|qa-quiet-walk|qa-city-notes|healthcare-access|api\/analytics\/frame/i);
  }
  console.log(JSON.stringify({ vendorSHA256: createHash('sha256').update(script).digest('hex'),
    events: names(), cookieNames: cookies.map(c => c.name), deliveredToGoogle: 0 }));
} finally { await browser.close(); }
