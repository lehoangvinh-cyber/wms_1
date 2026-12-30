const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {
  pathToFileURL
} = require('node:url');
const {
  chromium
} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
test('KhoBAP: kiểm thử trên trình duyệt', async t => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_PATH ? {
      executablePath: process.env.BROWSER_PATH
    } : {})
  });
  const context = await browser.newContext({
    viewport: {
      width: 1440,
      height: 1000
    },
    acceptDownloads: true
  });
  const page = await context.newPage();
  const errors = [],
    network = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => {
    if (/^https?:/.test(r.url())) network.push(r.url());
  });
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'khobap-test-'));
  const url = process.env.KHOBAP_URL || pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
  const nav = async tab => {
    await page.locator('a[data-nav="' + tab + '"]').click();
    await page.waitForFunction(tab => KhoBAP.ui.state.tab === tab, tab);
  };
  const fill = async values => {
    for (const [key, value] of Object.entries(values)) {
      const el = page.locator('#modal [name="' + key + '"]');
      if ((await el.evaluate(e => e.tagName)) === 'SELECT') await el.selectOption(String(value));else await el.fill(String(value));
    }
  };
  const submit = () => page.locator('#modal button[type="submit"]').click();
  const close = () => page.locator('#modal .modal-head [data-action="close-modal"]').click();
  let debtId, docId, shipId, backupText;
  try {
    await page.goto(url);
    await page.waitForSelector('h1');
    await t.test('Tất cả màn hình mở được, không tải tài nguyên mạng', async () => {
      for (const tab of ['inventory', 'inbound', 'outbound', 'debts', 'deliveries', 'documents', 'branches', 'reports', 'backup']) {
        await nav(tab);
        assert.ok(await page.locator('h1').innerText());
      }
      assert.deepEqual(network, []);
    });
    await t.test('Phân trang và tìm kiếm không dấu', async () => {
      await nav('inventory');
      assert.equal(await page.locator('#main tbody tr').count(), 10);
      await page.getByRole('button', {
        name: 'Sau →',
        exact: true
      }).click();
      assert.match(await page.locator('.pagination').innerText(), /11–20/);
      await page.locator('input[data-filter="q"]').fill('non hoc sinh');
      await page.waitForTimeout(250);
      assert.match(await page.locator('#main tbody').innerText(), /HS-NON-VS/);
      assert.equal(await page.locator('#main tbody tr').count(), 1);
    });
    await t.test('Tạo sản phẩm và nhập kho sinh phiếu in', async () => {
      await page.locator('[data-action="new-product"]').click();
      await fill({
        sku: 'TEST-S5',
        name: 'Áo kiểm thử Size 5',
        category: 'Đồng phục Học sinh',
        size: '5',
        unit: 'Áo',
        opening: 0,
        minStock: 2
      });
      await submit();
      assert.ok(await page.evaluate(() => KhoBAP.store.get().products.some(p => p.sku === 'TEST-S5')));
      await nav('inbound');
      await page.locator('[data-action="new-in"]').click();
      await fill({
        sku: 'TEST-S5',
        date: '2026-12-01',
        qty: 10,
        partner: 'Xưởng thử',
        receiver: 'Thủ kho'
      });
      await submit();
      await page.waitForSelector('#modal .print-preview');
      assert.match(await page.locator('#modal .print-preview').innerText(), /TEST-S5/);
      await close();
    });
    await t.test('Trả nợ từng phần liên kết phiếu xuất và giao hàng', async () => {
      await nav('debts');
      await page.locator('[data-action="new-debt"]').click();
      await fill({
        sku: 'TEST-S5',
        date: '2026-12-01',
        qty: 5,
        branch: 'Cơ sở TEST',
        person: 'Học sinh TEST'
      });
      await submit();
      debtId = await page.evaluate(() => KhoBAP.store.get().debts.find(d => d.person === 'Học sinh TEST').id);
      await page.locator('[data-action="pay-debt"][data-id="' + debtId + '"]').click();
      await fill({
        date: '2026-12-02',
        qty: 2,
        deliverer: 'Thủ kho'
      });
      await submit();
      await page.waitForSelector('#modal .print-preview');
      docId = await page.evaluate(() => KhoBAP.store.get().documents.at(-1).id);
      assert.equal(await page.evaluate(id => KhoBAP.core.debtProgress(KhoBAP.store.get(), KhoBAP.store.get().debts.find(d => d.id === id)).remaining, debtId), 3);
      await page.locator('#modal [data-action="delivery-from-document"]').click();
      await fill({
        address: '123 Đường thử',
        system: 'Hệ thống TEST',
        phone: '0900000001',
        backupPhone: '0900000002',
        uniform: 'Áo Size 5 × 2'
      });
      await submit();
      shipId = await page.evaluate(() => KhoBAP.store.get().deliveries.at(-1).id);
      assert.equal(await page.evaluate(id => KhoBAP.store.get().deliveries.find(d => d.id === id).documentId, shipId), docId);
    });
    await t.test('Sửa giao hàng không mất trường hệ thống/đồng phục/điện thoại dự phòng', async () => {
      await nav('deliveries');
      await page.locator('input[data-filter="q"]').fill('Cơ sở TEST');
      await page.waitForTimeout(250);
      await page.locator('[data-action="edit-delivery"][data-id="' + shipId + '"]').click();
      await fill({
        address: '456 Đường mới'
      });
      await submit();
      const d = await page.evaluate(id => KhoBAP.store.get().deliveries.find(d => d.id === id), shipId);
      assert.equal(d.system, 'Hệ thống TEST');
      assert.equal(d.uniform, 'Áo Size 5 × 2');
      assert.equal(d.backupPhone, '0900000002');
      assert.equal(d.address, '456 Đường mới');
    });
    await t.test('Bản in và báo cáo theo kỳ dùng đúng số liệu', async () => {
      await page.locator('[data-action="view-document"][data-id="' + docId + '"]').click();
      await page.evaluate(() => {
        window.print = () => window.printed = true;
      });
      await page.locator('#modal [data-action="print-document"]').click();
      assert.equal(await page.evaluate(() => window.printed), true);
      assert.match(await page.locator('#print-area').textContent(), /TEST-S5/);
      await close();
      await nav('reports');
      await page.locator('input[data-filter="start"]').fill('2026-12-01');
      await page.locator('input[data-filter="end"]').fill('2026-12-31');
      await page.locator('input[data-filter="q"]').fill('TEST-S5');
      await page.waitForTimeout(250);
      const rows = await page.evaluate(() => KhoBAP.views.data('reports'));
      assert.equal(rows.length, 1);
      assert.equal(rows[0].closing, 8);
      const download = page.waitForEvent('download');
      await page.locator('[data-action="export-csv"]').click();
      await (await download).saveAs(path.join(work, 'report.csv'));
      const csv = await fs.readFile(path.join(work, 'report.csv'), 'utf8');
      assert.match(csv, /TEST-S5/);
      assert.ok(csv.includes(String.fromCharCode(13, 10)));
    });
    await t.test('Hủy phiếu bị chặn khi còn giao hàng; hủy đúng thứ tự hoàn lại tồn và nợ', async () => {
      await nav('outbound');
      const id = await page.evaluate(id => KhoBAP.store.get().movements.find(m => m.documentId === id).id, docId);
      await page.locator('[data-action="cancel-movement"][data-id="' + id + '"]').click();
      await fill({
        reason: 'Nhập nhầm'
      });
      await submit();
      assert.match(await page.locator('#form-error').innerText(), /hủy giao hàng/);
      await close();
      await nav('deliveries');
      await page.locator('[data-action="delivery-status"][data-id="' + shipId + '"]').click();
      await fill({
        status: 'cancelled',
        statusNote: 'Giao thử'
      });
      await submit();
      await nav('outbound');
      await page.locator('[data-action="cancel-movement"][data-id="' + id + '"]').click();
      await fill({
        reason: 'Nhập nhầm'
      });
      await submit();
      assert.equal(await page.evaluate(id => KhoBAP.core.debtProgress(KhoBAP.store.get(), KhoBAP.store.get().debts.find(d => d.id === id)).remaining, debtId), 5);
    });
    await t.test('Sao lưu thật, xem trước phục hồi, chặn tệp lỗi', async () => {
      await nav('backup');
      let download = page.waitForEvent('download');
      await page.locator('[data-action="backup"]').click();
      await (await download).saveAs(path.join(work, 'backup.json'));
      backupText = await fs.readFile(path.join(work, 'backup.json'), 'utf8');
      assert.equal(JSON.parse(backupText).format, 'KhoBAP-backup');
      await page.locator('#restore-file').setInputFiles({
        name: 'bad.json',
        mimeType: 'application/json',
        buffer: Buffer.from('bad')
      });
      await page.waitForFunction(() => document.querySelector('#restore-preview').textContent.includes('Tệp không hợp lệ'));
      assert.equal(await page.locator('[data-action="apply-import"]').count(), 0);
      await page.locator('#restore-file').setInputFiles({
        name: 'backup.json',
        mimeType: 'application/json',
        buffer: Buffer.from(backupText)
      });
      await page.waitForSelector('[data-action="apply-import"]');
      await page.locator('[data-action="apply-import"]').click();
      download = page.waitForEvent('download');
      await page.locator('[data-action="confirm"]').click();
      await download;
      assert.equal(await page.evaluate(() => KhoBAP.store.get().products.length), 30);
    });
    await t.test('Lỗi lưu trình duyệt giữ nguyên dữ liệu và biểu mẫu', async () => {
      await nav('inventory');
      await page.locator('[data-action="new-product"]').click();
      await fill({
        sku: 'QUOTA-FAIL',
        name: 'Không được lưu',
        category: 'Test',
        size: '',
        unit: 'Cái',
        opening: 0,
        minStock: 0
      });
      await page.evaluate(() => {
        window.realSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function () {
          throw Error('quota');
        };
        document.getElementById('toasts').innerHTML = '';
      });
      await submit();
      assert.match(await page.locator('#form-error').innerText(), /Không lưu được/);
      assert.equal(await page.evaluate(() => KhoBAP.store.get().products.some(p => p.sku === 'QUOTA-FAIL')), false);
      assert.equal(await page.locator('#toasts .toast:not(.error)').count(), 0);
      await page.evaluate(() => Storage.prototype.setItem = window.realSetItem);
      await close();
    });
    await t.test('Lưu nháp tồn tại sau tải lại', async () => {
      await nav('outbound');
      await page.locator('[data-action="new-out"]').click();
      await fill({
        sku: 'TEST-S5',
        qty: 3,
        branch: 'Cơ sở TEST',
        note: 'Bản nháp E2E'
      });
      await page.locator('[data-action="save-draft"]').click();
      await page.reload();
      await page.locator('[data-action="new-out"]').click();
      assert.equal(await page.locator('#modal [name="note"]').inputValue(), 'Bản nháp E2E');
      await close();
    });
    await t.test('Dashboard vẫn cập nhật nợ khi mọi mặt hàng đủ tồn', async () => {
      await page.evaluate(() => KhoBAP.store.transact('fixture đủ tồn', db => db.products.forEach(p => {
        p.opening += 20;
        p.minStock = 0;
      })));
      await nav('dashboard');
      assert.match(await page.locator('#main').innerText(), /Tất cả mặt hàng đang ở mức tồn an toàn/);
      assert.ok(await page.locator('#main').getByRole('button', {
        name: 'Trả nợ',
        exact: true
      }).count());
    });
    await t.test('Điện thoại không tràn trang và menu đóng được', async () => {
      await page.setViewportSize({
        width: 390,
        height: 844
      });
      await page.locator('#menu-button').click();
      assert.equal(await page.locator('body').evaluate(el => el.classList.contains('menu-open')), true);
      await page.locator('a[data-nav="deliveries"]').click();
      assert.equal(await page.locator('body').evaluate(el => el.classList.contains('menu-open')), false);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator('[data-action="new-delivery"]').click();
      assert.ok(await page.locator('#modal').evaluate(el => el.getBoundingClientRect().right <= innerWidth));
      await close();
      await page.setViewportSize({
        width: 1440,
        height: 1000
      });
    });
    await t.test('Xóa kho và tải lại không làm dữ liệu mẫu xuất hiện lại', async () => {
      await nav('backup');
      await page.locator('[data-action="reset-empty"]').click();
      const download = page.waitForEvent('download');
      await page.locator('[data-action="confirm"]').click();
      await download;
      await page.reload();
      assert.equal(await page.evaluate(() => KhoBAP.store.get().products.length), 0);
      assert.equal(await page.evaluate(() => KhoBAP.store.get().deliveries.length), 0);
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
