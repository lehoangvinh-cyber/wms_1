const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  webcrypto
} = require('node:crypto');
function env(initial = {}) {
  const values = new Map(Object.entries(initial));
  let failWrite = false;
  const context = vm.createContext({
    console,
    Date,
    TextEncoder,
    crypto: webcrypto,
    localStorage: {
      getItem: key => values.get(key) || null,
      setItem(key, value) {
        if (failWrite) throw Error('quota');
        values.set(key, value);
      }
    }
  });
  context.window = context;
  for (const file of ['seed', 'core', 'storage', 'admin']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', file + '.js'), 'utf8'), context);
  const {
    core: C,
    store: S,
    admin: M
  } = context.KhoBAP;
  S.load();
  return {
    C,
    S,
    M,
    values,
    failWrite: () => failWrite = true
  };
}
const adminRaw = {
  username: 'admin.test',
  name: 'Quản trị kiểm thử',
  role: 'admin',
  password: 'Admin-Test-2026!'
};
test('settings upgrade works on existing v3 backup without settings', () => {
  const e = env();
  const old = e.C.copy(e.S.get());
  delete old.settings;
  assert.equal(e.C.settings(e.C.validate(old)).uiFont, 'Arial');
  assert.equal(e.C.settings(old).printFont, 'Times New Roman');
});
test('invalid typography settings are rejected', () => {
  const e = env();
  for (const patch of [{
    uiFont: 'Injected-font'
  }, {
    fontSize: 50
  }, {
    pageSize: 1
  }, {
    defaultMinStock: -1
  }]) {
    const data = e.C.copy(e.S.get());
    data.settings = {
      ...e.C.DEFAULT_SETTINGS,
      ...patch
    };
    assert.throws(() => e.C.validate(data));
  }
});
test('accounts, roles, self-service and restore retain expected access', async () => {
  const {
    C,
    S,
    M
  } = env();
  assert.equal(M.configured(), false);
  assert.equal(M.can('admin'), true);
  const admin = await M.saveUser(adminRaw);
  assert.equal(M.current().username, 'admin.test');
  assert.notEqual(S.get().admin.users[0].password.hash, adminRaw.password);
  assert.equal(JSON.stringify(S.backup()).includes(adminRaw.password), false);
  const viewer = await M.saveUser({
    username: 'viewer.test',
    name: 'Chỉ xem',
    role: 'viewer',
    password: 'Viewer-Test-2026!'
  });
  const delivery = await M.saveUser({
    username: 'delivery.test',
    name: 'Giao hàng',
    role: 'delivery',
    password: 'Delivery-Test-2026!'
  });
  const warehouse = await M.saveUser({
    username: 'warehouse.test',
    name: 'Kho',
    role: 'warehouse',
    password: 'Warehouse-Test-2026!'
  });
  assert.throws(() => M.toggle(admin.id), /đang đăng nhập/);
  await assert.rejects(() => M.saveUser({
    ...admin,
    role: 'viewer',
    password: ''
  }), /ít nhất một quản trị/);
  await assert.rejects(() => M.saveUser({
    username: 'viewer.test',
    name: 'Trùng',
    role: 'viewer',
    password: 'New-Test-2026!'
  }), /tồn tại/);
  M.logout();
  assert.equal(M.can('read'), false);
  assert.throws(() => S.transact('bypass', () => {}), /đăng nhập/);
  await assert.rejects(() => M.login('admin.test', 'sai mat khau'), /không đúng/);
  await M.login('viewer.test', 'Viewer-Test-2026!');
  assert.equal(M.can('view:reports'), true);
  assert.equal(M.can('admin'), false);
  assert.equal(M.can('manage'), false);
  assert.equal(M.can('delivery'), false);
  assert.throws(() => S.transact('edit', db => db.products = []), /không có quyền/);
  assert.throws(() => S.restore(C.empty()), /không có quyền/);
  await assert.rejects(() => M.saveUser({
    ...viewer,
    role: 'admin'
  }), /không có quyền/);
  await M.changePassword('Viewer-Test-2026!', 'Viewer-Changed-2026!');
  assert.equal(M.current().id, viewer.id);
  M.logout();
  await assert.rejects(() => M.login('viewer.test', 'Viewer-Test-2026!'), /không đúng/);
  await M.login('viewer.test', 'Viewer-Changed-2026!');
  M.logout();
  await M.login('delivery.test', 'Delivery-Test-2026!');
  assert.equal(M.can('delivery'), true);
  assert.equal(M.can('manage'), false);
  assert.equal(M.can('view:inventory'), false);
  assert.equal(M.can('view:documents'), true);
  M.logout();
  await M.login('warehouse.test', 'Warehouse-Test-2026!');
  assert.equal(M.can('manage'), true);
  assert.equal(M.can('admin'), false);
  M.logout();
  await M.login('admin.test', adminRaw.password);
  M.toggle(delivery.id);
  M.logout();
  await assert.rejects(() => M.login('delivery.test', 'Delivery-Test-2026!'), /không đúng/);
  await M.login('admin.test', adminRaw.password);
  const settings = {
    ...C.DEFAULT_SETTINGS,
    organization: 'ĐƠN VỊ KIỂM THỬ',
    pageSize: 25
  };
  M.saveSettings(settings);
  assert.equal(S.get().settings.organization, settings.organization);
  const empty = C.empty();
  S.restore(empty);
  assert.equal(S.get().admin.users.length, 4);
  assert.equal(M.current().id, admin.id);
  assert.ok(S.get().audit.at(-1).actor.includes('admin.test'));
  const backup = S.backup();
  S.load();
  assert.equal(M.current().id, admin.id);
  assert.equal(S.parseBackup(backup).admin.users.length, 4);
});
test('invalid account records cannot enter through backup', async () => {
  const {
    C,
    S,
    M
  } = env();
  await M.saveUser(adminRaw);
  const bad = C.copy(S.get());
  bad.admin.users[0].password.iterations = 1;
  assert.throws(() => S.parseBackup(bad), /bảo vệ mật khẩu/);
});
test('failed first-admin write never activates authentication', async () => {
  const e = env();
  e.failWrite();
  await assert.rejects(() => e.M.saveUser(adminRaw), /Không lưu được/);
  assert.equal(e.M.configured(), false);
  assert.equal(e.M.current(), null);
});
