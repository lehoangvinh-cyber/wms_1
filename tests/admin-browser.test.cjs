const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  pathToFileURL
} = require('node:url');
const {
  chromium
} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
test('Quản trị và font chữ trên trình duyệt', async t => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_PATH ? {
      executablePath: process.env.BROWSER_PATH
    } : {})
  });
  const page = await browser.newPage({
    viewport: {
      width: 1440,
      height: 1000
    },
    acceptDownloads: true
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const url = process.env.KHOBAP_URL || pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
  const nav = async tab => {
    await page.locator('a[data-nav="' + tab + '"]').click();
    await page.waitForFunction(tab => KhoBAP.ui.state.tab === tab, tab);
  };
  const fill = async (values, scope = '#modal') => {
    for (const [key, value] of Object.entries(values)) {
      const el = page.locator(scope + ' [name="' + key + '"]');
      if ((await el.evaluate(e => e.tagName)) === 'SELECT') await el.selectOption(String(value));else await el.fill(String(value));
    }
  };
  const submit = async () => {
    await page.locator('#modal button[type="submit"]').click();
    await page.waitForFunction(() => !document.querySelector('#modal form')?.dataset.busy);
  };
  const login = async (username, password) => {
    await fill({
      username,
      password
    }, '#main form');
    await page.locator('#main form button[type="submit"]').click();
    await page.waitForFunction(() => !document.querySelector('#main form[data-form="login"]')?.dataset.busy);
  };
  const logout = () => page.locator('#account-menu [data-action="logout"]').click();
  try {
    await page.goto(url + '#admin');
    await page.waitForSelector('h1');
    await t.test('Arial mặc định, tùy chọn cỡ chữ và cấu hình được lưu', async () => {
      assert.match(await page.locator('body').evaluate(el => getComputedStyle(el).fontFamily), /^Arial/);
      await fill({
        organization: 'ĐƠN VỊ TIẾNG VIỆT',
        warehouse: 'Kho kiểm thử',
        address: '123 Đường Mới',
        defaultDeliverer: 'Nguyễn Ánh Hồng',
        defaultReceiver: 'Người nhận',
        uiFont: 'Times New Roman',
        fontSize: 16,
        pageSize: 25,
        defaultMinStock: 7
      }, '#main form[data-form="settings"]');
      await page.locator('form[data-form="settings"] button[type="submit"]').click();
      await page.waitForFunction(() => KhoBAP.store.get().settings.uiFont === 'Times New Roman');
      assert.match(await page.locator('body').evaluate(el => getComputedStyle(el).fontFamily), /Times New Roman/);
      await fill({
        uiFont: 'Arial'
      }, '#main form[data-form="settings"]');
      await page.locator('form[data-form="settings"] button[type="submit"]').click();
      await page.waitForFunction(() => KhoBAP.store.get().settings.uiFont === 'Arial');
      await nav('inventory');
      assert.equal(await page.locator('#main tbody tr').count(), 25);
      await page.locator('[data-action="new-product"]').click();
      assert.equal(await page.locator('#modal [name="minStock"]').inputValue(), '7');
      await page.locator('#modal .modal-head [data-action="close-modal"]').click();
      await nav('outbound');
      await page.locator('[data-action="new-out"]').click();
      assert.equal(await page.locator('#modal [name="deliverer"]').inputValue(), 'Nguyễn Ánh Hồng');
      await page.locator('#modal .modal-head [data-action="close-modal"]').click();
      await nav('admin');
    });
    await t.test('Thiết lập quản trị viên không có mật khẩu mặc định', async () => {
      await page.locator('[data-action="new-user"]').click();
      await fill({
        username: 'admin.test',
        name: 'Quản trị kiểm thử',
        password: 'Admin-Test-2026!',
        confirmPassword: 'Admin-Test-2026!'
      });
      await submit();
      await page.waitForFunction(() => KhoBAP.admin.current()?.role === 'admin');
      assert.equal(await page.locator('#account-menu').innerText().then(s => s.includes('Quản trị kiểm thử')), true);
    });
    await t.test('Tạo tài khoản cho ba vai trò và ghi nhận người thao tác', async () => {
      for (const [role, name] of [['viewer', 'Người xem'], ['delivery', 'Giao hàng'], ['warehouse', 'Kho']]) {
        await page.locator('[data-action="new-user"]').click();
        await fill({
          username: role + '.test',
          name,
          role,
          password: 'Test-Password-2026!',
          confirmPassword: 'Test-Password-2026!'
        });
        await submit();
      }
      assert.equal(await page.evaluate(() => KhoBAP.admin.users().length), 4);
      assert.ok(await page.evaluate(() => KhoBAP.store.get().audit.some(r => (r.actor || '').includes('admin.test'))));
      const download = page.waitForEvent('download');
      await page.locator('[data-action="export-audit"]').click();
      assert.match((await download).suggestedFilename(), /nhat-ky/);
    });
    await t.test('Đăng nhập sai bị chặn; chỉ xem không có quyền sửa hoặc quản trị', async () => {
      await logout();
      assert.match(await page.locator('#main h1').innerText(), /Đăng nhập/);
      await login('viewer.test', 'sai-mat-khau');
      assert.match(await page.locator('#form-error').innerText(), /không đúng/);
      await login('viewer.test', 'Test-Password-2026!');
      await nav('inventory');
      assert.equal(await page.locator('[data-action="new-product"]').count(), 0);
      assert.equal(await page.locator('[data-nav="admin"]').isVisible(), false);
      const message = await page.evaluate(() => {
        try {
          KhoBAP.store.transact('Thử sửa', db => db.products = []);
          return '';
        } catch (e) {
          return e.message;
        }
      });
      assert.match(message, /không có quyền/);
      await page.evaluate(() => {
        location.hash = 'admin';
      });
      await page.waitForFunction(() => KhoBAP.ui.state.tab === 'admin');
      assert.match(await page.locator('#main h1').innerText(), /Không có quyền/);
    });
    await t.test('Người dùng chỉ xem tự đổi mật khẩu được', async () => {
      await page.locator('[data-action="change-password"]').click();
      await fill({
        currentPassword: 'Test-Password-2026!',
        password: 'Changed-Password-2026!',
        confirmPassword: 'Changed-Password-2026!'
      });
      await submit();
      await logout();
      await login('viewer.test', 'Changed-Password-2026!');
      assert.equal(await page.evaluate(() => KhoBAP.admin.current()?.role), 'viewer');
    });
    await t.test('Nhân viên giao hàng chỉ cập nhật giao hàng', async () => {
      await logout();
      await login('delivery.test', 'Test-Password-2026!');
      await nav('deliveries');
      assert.equal(await page.locator('[data-action="new-delivery"]').count(), 1);
      assert.equal(await page.locator('[data-nav="inventory"]').isVisible(), false);
      await page.locator('[data-action="new-delivery"]').click();
      await fill({
        branch: 'Cơ sở giao thử',
        date: '2026-12-30',
        address: '456 Đường Mới',
        receiver: 'Người nhận giao hàng'
      });
      await submit();
      assert.ok(await page.evaluate(() => KhoBAP.store.get().deliveries.some(d => d.school === 'Cơ sở giao thử')));
      await nav('documents');
      assert.equal(await page.locator('[data-action="new-out"]').count(), 0);
    });
    await t.test('Nhân viên kho được thêm hàng, không có quyền sao lưu tài khoản', async () => {
      await logout();
      await login('warehouse.test', 'Test-Password-2026!');
      await nav('inventory');
      assert.equal(await page.locator('[data-action="new-product"]').count(), 1);
      assert.equal(await page.locator('[data-nav="backup"]').isVisible(), false);
      assert.equal(await page.locator('[data-nav="admin"]').isVisible(), false);
      await page.locator('[data-action="new-product"]').click();
      await fill({
        sku: 'ADMIN-TEST',
        name: 'Sản phẩm kiểm thử',
        category: 'Đồng phục Học sinh',
        unit: 'Áo',
        size: '5',
        opening: 0,
        minStock: 7
      });
      await submit();
      assert.ok(await page.evaluate(() => KhoBAP.store.get().products.some(p => p.sku === 'ADMIN-TEST')));
    });
    await t.test('Khóa tài khoản chặn đăng nhập, giữ ít nhất một quản trị viên', async () => {
      await logout();
      await login('admin.test', 'Admin-Test-2026!');
      await nav('admin');
      const id = await page.evaluate(() => KhoBAP.admin.users().find(u => u.role === 'warehouse').id);
      await page.locator('[data-action="toggle-user"][data-id="' + id + '"]').click();
      await logout();
      await login('warehouse.test', 'Test-Password-2026!');
      assert.match(await page.locator('#form-error').innerText(), /không đúng/);
      await login('admin.test', 'Admin-Test-2026!');
      const adminId = await page.evaluate(() => KhoBAP.admin.current().id);
      await page.locator('[data-action="edit-user"][data-id="' + adminId + '"]').click();
      await fill({
        role: 'viewer'
      });
      await page.locator('#modal button[type="submit"]').click();
      await page.waitForFunction(() => !document.querySelector('#modal form')?.dataset.busy);
      assert.match(await page.locator('#form-error').innerText(), /ít nhất một quản trị/);
      await page.locator('#modal .modal-head [data-action="close-modal"]').click();
    });
    await t.test('Cấu hình in đúng đơn vị và vẫn giữ tài khoản sau tải lại', async () => {
      const html = await page.evaluate(() => {
        const doc = KhoBAP.store.transact('Nhập thử', db => KhoBAP.core.movement(db, {
          type: 'in',
          sku: 'HS-BALO-VS',
          qty: 1,
          date: '2026-12-30',
          partner: 'Xưởng'
        }));
        return KhoBAP.forms.documentHTML(doc);
      });
      assert.match(html, /ĐƠN VỊ TIẾNG VIỆT/);
      assert.match(html, /Kho kiểm thử/);
      assert.match(html, /123 Đường Mới/);
      await page.reload();
      assert.match(await page.locator('#main h1').innerText(), /Đăng nhập/);
      await login('admin.test', 'Admin-Test-2026!');
      assert.equal(await page.evaluate(() => KhoBAP.store.get().settings.organization), 'ĐƠN VỊ TIẾNG VIỆT');
    });
    await t.test('Quản trị trên màn hình điện thoại không tràn trang', async () => {
      await page.setViewportSize({
        width: 390,
        height: 844
      });
      await page.waitForTimeout(250);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator('#menu-button').click();
      await page.locator('a[data-nav="admin"]').click();
      assert.ok(await page.locator('form[data-form="settings"]').isVisible());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
