const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
require('../js/core.js');
require('../js/commands.js');

test('Trang web trực tuyến sử dụng Supabase SDK với dịch vụ giả lập', async (t) => {
  const url = 'https://fixture.supabase.co';
  const html = execFileSync(process.execPath, ['cloud-build.cjs', '--stdout'], {
    encoding: 'utf8',
    maxBuffer: 2000000,
    env: { ...process.env, SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_testonly' },
  });
  assert.ok(!html.includes('SUPABASE_SERVICE_ROLE_KEY'));
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_PATH || undefined,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(4500);
  const db = KhoBAP.core.empty(),
    user = { id: crypto.randomUUID(), name: 'Kho thử', username: 'admin', role: 'admin', active: true };
  for (const sku of ['A', 'B'])
    KhoBAP.core.product(db, { sku, name: sku, unit: 'Áo', category: 'Test', opening: 0, minStock: 0 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (req.url() === 'https://app.test/') return route.fulfill({ contentType: 'text/html', body: html });
    if (!req.url().startsWith(url + '/')) return route.abort();
    if (req.url().includes('/auth/v1/token'))
      return route.fulfill({
        json: {
          user,
          access_token: 'test-only',
          refresh_token: 'test-only',
          token_type: 'bearer',
          expires_in: 3600,
        },
      });
    if (req.url().includes('/auth/v1/logout')) return route.fulfill({ status: 204 });
    if (req.url().includes('/functions/v1/warehouse')) {
      const { kind, input, revision } = req.postDataJSON();
      assert.equal(req.headers().authorization, 'Bearer test-only');
      let result;
      if (kind !== 'read') {
        if (revision !== db.revision)
          return route.fulfill({ status: 409, json: { message: 'Kho đã thay đổi' } });
        result = KhoBAP.command(kind, input).run(db);
        db.revision++;
      }
      return route.fulfill({ json: { user, users: [user], database: db, revision: db.revision, result } });
    }
    return route.abort();
  });
  await page.goto('https://app.test/');
  assert.deepEqual(errors, []);
  assert.equal(await page.locator('header').isVisible(), false);
  await page.fill('[name=username]', 'admin');
  await page.fill('[name=password]', 'Test-Only-123');
  await page.click('[data-form=login] button');
  await page.click('[data-action=new-in]');
  await page.fill('[name=partner]', 'Xưởng');
  await page.click('[data-action=add-movement-line]');
  for (const [i, sku] of ['A', 'B'].entries()) {
    const line = page.locator('[data-movement-line]').nth(i);
    await line.locator('[name=sku]').selectOption(sku);
    await line.locator('[name=qty]').fill('2');
  }
  db.revision++;
  await page.click('#modal button[type=submit]');
  await page.getByText('Kho đã thay đổi', { exact: true }).waitFor();
  assert.equal(await page.locator('[data-movement-line]').count(), 2);
  assert.equal(db.documents.length, 0);
  await page.click('#modal .modal-head button');
  await page.getByText('Cập nhật kho', { exact: true }).click();
  await page.getByText('● Kho chung · v1', { exact: true }).waitFor();
  await page.click('[data-action=new-in]');
  await page.fill('[name=partner]', 'Xưởng');
  await page.selectOption('#modal [name=sku]', 'A');
  await page.fill('#modal [name=qty]', '2');
  await page.click('#modal button[type=submit]');
  await page.waitForSelector('#modal .print-preview');
  assert.equal(db.documents.length, 1);
  await page.click('#modal .modal-head button');
  await page.click('[data-action=logout]');
  await page.waitForSelector('[data-form=login]');
  assert.equal(await page.evaluate(() => localStorage.getItem('khobap_database_v3')), null);
  assert.deepEqual(errors, []);
});
