import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const { web, release } = JSON.parse(await fs.readFile('release/latest.json', 'utf8'));
const files = await fs.readdir(web, { recursive: true });
assert(!files.some(f => /\.(php|env)$/.test(f)));
for (const file of ['index.html', 'thank-you/index.html']) {
  const html = await fs.readFile(path.join(web, file), 'utf8');
  assert(html.includes('GTM-NS9GJ7VZ'));
  assert(!/(?:src|href)="\/(?:images|brand|brochure|_next)\//.test(html));
  console.log(file, html.match(/<link rel="canonical"[^>]+>/)?.[0]);
}
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.txt': 'text/plain', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.pdf': 'application/pdf' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    assert(url.pathname.startsWith('/ashok-heights/'));
    let file = path.join(web, decodeURIComponent(url.pathname.slice('/ashok-heights/'.length)));
    if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html');
    res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
    res.end(await fs.readFile(file));
  } catch { res.statusCode = 404; res.end('Not found'); }
});
await new Promise(resolve => server.listen(3188, '127.0.0.1', resolve));
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
try {
  const page = await browser.newPage();
  // The static export navigates with a full reload, so retain the GTM events across pages for QA.
  await page.addInitScript(() => {
    const layer = window.dataLayer = window.dataLayer || [];
    const originalPush = layer.push.bind(layer);
    layer.push = (...items) => {
      const history = JSON.parse(sessionStorage.getItem('qa_gtm_events') || '[]');
      for (const item of items) {
        if (['form_submit', 'thank_you_view', 'generate_lead'].includes(item.event)) history.push(item.event);
      }
      sessionStorage.setItem('qa_gtm_events', JSON.stringify(history));
      return originalPush(...items);
    };
  });
  const missing = [];
  const errors = [];
  page.on('response', res => { if (res.url().startsWith('http://127.0.0.1:3188') && res.status() >= 400) missing.push(res.url()); });
  page.on('pageerror', error => errors.push(error.message));
  // Keep tests local: capture GTM's loader, mock the lead response, never send a test lead.
  let gtm = 0;
  await page.route('https://www.googletagmanager.com/**', route => { gtm++; return route.fulfill({ body: '', contentType: 'application/javascript' }); });
  await page.route('https://www.google.com/maps/**', route => route.fulfill({ body: '' }));
  let submissions = 0;
  let submittedPayload;
  await page.route('https://subhamgroup.com/api/ashok-height/lead.php', route => {
    submissions++;
    submittedPayload = route.request().postDataJSON();
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('http://127.0.0.1:3188/ashok-heights/', { waitUntil: 'networkidle' });
  // Simulate a returning visitor arriving with campaign tags after an untagged visit.
  const attribution = { utm_source: 'facebook', utm_medium: 'paid_social', utm_campaign: 'ashok_launch', utm_term: '3bhk', utm_content: 'creative_a', gclid: 'qa_google_click', fbclid: 'qa_meta_click' };
  await page.goto(`http://127.0.0.1:3188/ashok-heights/?${new URLSearchParams(attribution)}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const priceText = await page.locator('#floor-plans .starting-prices').textContent();
  for (const value of ['983 sqft', '1,474–1,890 sqft', '2,082 sqft', '₹65 Lakh', '₹94 Lakh – ₹1.23 Crore', '₹1.31 Crore']) assert(priceText.includes(value));
  await page.locator('#enquire').scrollIntoViewIfNeeded();
  const form = page.locator('#enquire form').first();
  await form.locator('input[name="name"]').fill('Local QA Test');
  await form.locator('input[name="phone"]').fill('9876543210');
  await form.locator('select[name="configuration"]').selectOption('3 BHK');
  const budget = form.locator('select[name="budget"]');
  await budget.selectOption('₹94 Lakh – ₹1.23 Crore');
  const pin = form.locator('input[name="pincode"]');
  if (await pin.count()) await pin.fill('781029');
  await form.locator('input[type="checkbox"]').check();
  await form.locator('button[type="submit"]').click();
  await page.waitForURL('**/ashok-heights/thank-you');
  await page.waitForTimeout(1000);
  const events = await page.evaluate(() => window.dataLayer.filter(x => x.event).map(x => ({ event: x.event, path: x.page_path })));
  assert.equal(submissions, 1);
  assert.equal(submittedPayload.budget, '₹94 Lakh – ₹1.23 Crore');
  for (const [key, value] of Object.entries(attribution)) {
    assert.equal(submittedPayload[key], value);
    assert.equal(submittedPayload.meta[key], value);
  }
  assert.equal(events.filter(x => x.event === 'generate_lead').length, 1);
  assert.equal(events.filter(x => x.event === 'thank_you_view').length, 1);
  assert(events.some(x => x.event === 'generate_lead' && x.path === '/ashok-heights/thank-you'));
  const trackingHistory = await page.evaluate(() => JSON.parse(sessionStorage.getItem('qa_gtm_events')));
  assert.deepEqual(trackingHistory, ['form_submit', 'thank_you_view', 'generate_lead']);
  await page.reload({ waitUntil: 'networkidle' });
  const repeated = await page.evaluate(() => window.dataLayer.filter(x => x.event === 'generate_lead').length);
  assert.equal(repeated, 0);
  await page.screenshot({ path: path.join(release, 'thank-you-preview.png'), fullPage: true });
  assert.deepEqual(missing, []);
  assert.deepEqual(errors, []);
  assert(gtm >= 2);
  const report = { passed: true, mockedLeadRequests: submissions, thankYouUrl: page.url(), gtmLoaderRequests: gtm, events, missingLocalAssets: missing, browserErrors: errors, note: 'Lead API and GTM responses mocked; no real lead sent. Live GTM tag publication and backend delivery require a production check.' };
  await fs.writeFile(path.join(release, 'QA-REPORT.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { await browser.close(); server.close(); }
