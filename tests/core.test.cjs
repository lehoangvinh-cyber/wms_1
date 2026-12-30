const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sourceRoot = path.join(__dirname, '..');
function env(initial = {}) {
  const raw = new Map(Object.entries(initial));
  let failWrite = false;
  const storage = {
    getItem: k => raw.has(k) ? raw.get(k) : null,
    setItem(k, v) {
      if (failWrite) throw Error('quota');
      raw.set(k, v);
    }
  };
  const context = vm.createContext({
    console,
    Date,
    localStorage: storage
  });
  context.window = context;
  for (const file of ['seed', 'core', 'storage']) vm.runInContext(fs.readFileSync(path.join(sourceRoot, 'js', file + '.js'), 'utf8'), context, {
    filename: file + '.js'
  });
  const {
    core: C,
    store: S
  } = context.KhoBAP;
  S.load();
  return {
    C,
    S,
    raw,
    context,
    failWrite: () => {
      failWrite = true;
    }
  };
}
function fixture(e) {
  const {
    C,
    S
  } = e;
  S.restore(C.empty());
  S.transact('fixture', db => {
    C.product(db, {
      sku: 'AO-S3',
      name: 'Áo xanh',
      category: 'Đồng phục Học sinh',
      size: '3',
      unit: 'Áo',
      opening: 0,
      minStock: 5
    });
    C.product(db, {
      sku: 'AO-S5',
      name: 'Áo xanh',
      category: 'Đồng phục Học sinh',
      size: '5',
      unit: 'Áo',
      opening: 0,
      minStock: 5
    });
    C.branch(db, 'Cơ sở A');
  });
  return e;
}
function incoming(e, sku, qty, date = '2026-12-01') {
  return e.S.transact('nhập', db => e.C.movement(db, {
    type: 'in',
    sku,
    qty,
    date,
    partner: 'Xưởng'
  }));
}
function outgoing(e, sku, qty, date = '2026-12-10', extra = {}) {
  return e.S.transact('xuất', db => e.C.movement(db, {
    type: 'out',
    sku,
    qty,
    date,
    branch: 'Cơ sở A',
    receiver: 'A',
    ...extra
  }));
}
test('default migration retains 29 products, 15 debts, 19 deliveries with correct SKUs', () => {
  const {
    S,
    C
  } = env();
  const db = S.get();
  assert.equal(db.products.length, 29);
  assert.equal(db.debts.length, 15);
  assert.equal(db.deliveries.length, 19);
  assert.equal(db.debts.filter(d => !d.sku).length, 0);
  assert.equal(C.validate(db), db);
});
test('empty legacy deliveries stay empty', () => {
  const e = env({
    khobap_deliveries_v2: '[]'
  });
  assert.equal(e.S.get().deliveries.length, 0);
  assert.equal(e.S.get().products.length, 0);
});
test('empty v3 database remains empty after reload', () => {
  const e = env();
  e.S.restore(e.C.empty());
  e.S.load();
  assert.equal(e.S.get().deliveries.length, 0);
  assert.equal(e.S.get().products.length, 0);
});
test('malformed storage is preserved and write-protected', () => {
  const raw = '{broken';
  const e = env({
    khobap_database_v3: raw
  });
  assert.equal(e.S.isBlocked(), true);
  assert.equal(e.raw.get(e.S.KEY), raw);
  assert.throws(() => e.S.transact('x', () => {}), /khóa ghi/);
});
test('invalid legacy shapes do not get replaced with defaults', () => {
  const e = env({
    khobap_inventory_v2: 'null'
  });
  assert.equal(e.S.isBlocked(), true);
  assert.equal(e.raw.get('khobap_inventory_v2'), 'null');
});
test('storage failure rolls back product changes and revision', () => {
  const e = fixture(env());
  const before = JSON.stringify(e.S.get());
  e.failWrite();
  assert.throws(() => e.S.transact('fail', db => db.products[0].name = 'CHANGED'), /Không lưu được/);
  assert.equal(JSON.stringify(e.S.get()), before);
});
test('stale tab cannot overwrite a newer database', () => {
  const e = env();
  e.raw.set(e.S.KEY, JSON.stringify({
    ...e.S.get(),
    revision: 99
  }));
  assert.throws(() => e.S.transact('stale', () => {}), /tab khác/);
});
test('outbound needs exact SKU and does not substitute another size', () => {
  const e = fixture(env());
  incoming(e, 'AO-S3', 10);
  assert.throws(() => outgoing(e, 'AO-S5', 2), /tồn kho âm/);
  assert.equal(e.C.summary(e.S.get())[0].current, 10);
});
test('cannot cancel receipt when its stock has been issued', () => {
  const e = fixture(env());
  const doc = incoming(e, 'AO-S3', 10);
  outgoing(e, 'AO-S3', 8);
  assert.throws(() => e.S.transact('cancel', db => e.C.cancelMovement(db, doc.lines[0].movementId, 'Nhập sai')), /tồn kho âm/);
  assert.equal(e.C.summary(e.S.get())[0].current, 2);
});
test('backdated outbound cannot create negative historical stock', () => {
  const e = fixture(env());
  incoming(e, 'AO-S3', 10, '2026-12-10');
  assert.throws(() => outgoing(e, 'AO-S3', 2, '2026-12-01'), /tồn kho âm/);
});
test('cannot reduce opening stock below historical consumption', () => {
  const e = fixture(env());
  e.S.transact('opening', db => db.products[0].opening = 10);
  outgoing(e, 'AO-S3', 8);
  assert.throws(() => e.S.transact('edit', db => db.products[0].opening = 5), /tồn kho âm/);
});
test('quantities reject NaN, fractions, zero, infinity, unsafe integers', () => {
  const e = fixture(env());
  for (const qty of [NaN, 1.5, 0, -1, Infinity, Number.MAX_SAFE_INTEGER + 1, '']) assert.throws(() => incoming(e, 'AO-S3', qty), /số nguyên/);
});
test('SKU canonicalization and allowed characters', () => {
  const e = fixture(env());
  e.S.transact('sku', db => e.C.product(db, {
    sku: ' ab-01 ',
    name: 'Test',
    category: 'G',
    unit: 'Cái',
    opening: 0,
    minStock: 1
  }));
  assert.ok(e.S.get().products.some(p => p.sku === 'AB-01'));
  assert.throws(() => e.S.transact('bad', db => e.C.product(db, {
    sku: "A'B",
    name: 'Test',
    category: 'G',
    unit: 'Cái',
    opening: 0,
    minStock: 1
  })), /SKU chỉ/);
});
test('partial debt payment creates linked outbound, document, and remaining balance', () => {
  const e = fixture(env());
  incoming(e, 'AO-S5', 10);
  const d = e.S.transact('debt', db => e.C.debt(db, {
    sku: 'AO-S5',
    branch: 'Cơ sở A',
    person: 'Học sinh',
    qty: 5,
    date: '2026-12-01'
  }));
  const doc = outgoing(e, 'AO-S5', 2, '2026-12-10', {
    debtId: d.id
  });
  const state = e.S.get();
  assert.equal(e.C.debtProgress(state, state.debts[0]).remaining, 3);
  assert.equal(state.movements.at(-1).debtId, d.id);
  assert.equal(state.movements.at(-1).documentId, doc.id);
  assert.equal(doc.lines[0].sku, 'AO-S5');
  assert.throws(() => outgoing(e, 'AO-S5', 4, '2026-12-11', {
    debtId: d.id
  }), /vượt quá/);
  assert.throws(() => outgoing(e, 'AO-S3', 1, '2026-12-11', {
    debtId: d.id
  }), /không khớp/);
});
test('cancelling debt payment restores remaining balance', () => {
  const e = fixture(env());
  incoming(e, 'AO-S5', 5);
  const d = e.S.transact('debt', db => e.C.debt(db, {
    sku: 'AO-S5',
    branch: 'Cơ sở A',
    person: 'Học sinh',
    qty: 2,
    date: '2026-12-01'
  }));
  const doc = outgoing(e, 'AO-S5', 2, '2026-12-10', {
    debtId: d.id
  });
  e.S.transact('cancel', db => e.C.cancelMovement(db, doc.lines[0].movementId, 'Nhập nhầm'));
  assert.equal(e.C.debtProgress(e.S.get(), e.S.get().debts[0]).remaining, 2);
  assert.equal(e.S.get().documents.at(-1).status, 'cancelled');
});
test('delivery edits retain structured and extra fields', () => {
  const e = env();
  const before = e.C.copy(e.S.get().deliveries[0]);
  e.S.transact('edit delivery', db => e.C.delivery(db, {
    ...before,
    branch: before.school,
    address: 'Địa chỉ mới'
  }));
  const after = e.S.get().deliveries[0];
  assert.equal(after.system, before.system);
  assert.equal(after.uniform, before.uniform);
  assert.equal(after.backupPhone, before.backupPhone);
  assert.equal(after.address, 'Địa chỉ mới');
});
test('delivery link must use same branch as outbound', () => {
  const e = fixture(env());
  incoming(e, 'AO-S3', 3);
  const doc = outgoing(e, 'AO-S3', 1);
  assert.throws(() => e.S.transact('ship', db => e.C.delivery(db, {
    documentId: doc.id,
    branch: 'Cơ sở B',
    date: '2026-12-10',
    address: 'A',
    receiver: 'B'
  })), /Cơ sở giao hàng/);
});
test('linked delivery blocks cancellation until shipment cancelled', () => {
  const e = fixture(env());
  incoming(e, 'AO-S3', 3);
  const doc = outgoing(e, 'AO-S3', 1);
  const ship = e.S.transact('ship', db => e.C.delivery(db, {
    documentId: doc.id,
    branch: 'Cơ sở A',
    date: '2026-12-10',
    address: 'A',
    receiver: 'B'
  }));
  assert.throws(() => e.S.transact('cancel', db => e.C.cancelMovement(db, doc.lines[0].movementId, 'Sai')), /hủy giao hàng/);
  e.S.transact('cancel ship', db => e.C.deliveryStatus(db, ship.id, 'cancelled'));
  e.S.transact('cancel move', db => e.C.cancelMovement(db, doc.lines[0].movementId, 'Sai'));
  assert.equal(e.C.summary(e.S.get())[0].current, 3);
  assert.throws(() => e.S.transact('reopen', db => e.C.deliveryStatus(db, ship.id, 'pending')), /đã hủy/);
});
test('no two live deliveries for the same outbound', () => {
  const e = fixture(env());
  incoming(e, 'AO-S3', 3);
  const doc = outgoing(e, 'AO-S3', 1);
  const raw = {
    documentId: doc.id,
    branch: 'Cơ sở A',
    date: '2026-12-10',
    address: 'A',
    receiver: 'B'
  };
  e.S.transact('ship', db => e.C.delivery(db, raw));
  assert.throws(() => e.S.transact('ship twice', db => e.C.delivery(db, raw)), /một giao hàng/);
});
test('period report carries earlier movements and excludes later ones', () => {
  const e = fixture(env());
  incoming(e, 'AO-S3', 10, '2026-11-30');
  outgoing(e, 'AO-S3', 2, '2026-12-01');
  incoming(e, 'AO-S3', 5, '2026-12-15');
  outgoing(e, 'AO-S3', 1, '2027-01-01');
  const r = e.C.report(e.S.get(), '2026-12-01', '2026-12-31')[0];
  assert.equal(r.periodOpening, 10);
  assert.equal(r.totalIn, 5);
  assert.equal(r.totalOut, 2);
  assert.equal(r.closing, 13);
});
test('period report ignores cancelled movements and includes boundaries', () => {
  const e = fixture(env());
  incoming(e, 'AO-S3', 10, '2026-12-01');
  const d = outgoing(e, 'AO-S3', 2, '2026-12-31');
  e.S.transact('cancel', db => e.C.cancelMovement(db, d.lines[0].movementId, 'Sai'));
  const r = e.C.report(e.S.get(), '2026-12-01', '2026-12-31')[0];
  assert.equal(r.totalIn, 10);
  assert.equal(r.totalOut, 0);
  assert.equal(r.closing, 10);
});
test('date validation rejects impossible calendar dates', () => {
  const e = env();
  assert.equal(e.C.validDate('2026-02-30'), false);
  assert.equal(e.C.validDate('2028-02-29'), true);
  assert.throws(() => e.C.report(e.S.get(), '2026-12-31', '2026-12-01'), /Khoảng ngày/);
});
test('full backup roundtrip preserves links, drafts, and metadata', () => {
  const e = fixture(env());
  incoming(e, 'AO-S3', 10);
  const doc = outgoing(e, 'AO-S3', 2);
  e.S.transact('draft', db => db.drafts.out = {
    sku: 'AO-S5',
    qty: '3'
  });
  const parsed = e.S.parseBackup(JSON.stringify(e.S.backup()));
  assert.equal(parsed.documents.at(-1).id, doc.id);
  assert.equal(parsed.drafts.out.qty, '3');
  const fresh = env();
  fresh.S.restore(parsed);
  assert.equal(fresh.C.summary(fresh.S.get())[0].current, 8);
});
test('restoring corrupt backups cannot alter current state', () => {
  const e = env();
  const before = JSON.stringify(e.S.get());
  const backup = e.S.backup();
  backup.database.products.push(backup.database.products[0]);
  assert.throws(() => e.S.parseBackup(backup), /trùng/);
  assert.equal(JSON.stringify(e.S.get()), before);
});
test('unknown backup versions are rejected', () => {
  const e = env();
  assert.throws(() => e.S.parseBackup({
    format: 'KhoBAP-backup',
    formatVersion: 999,
    database: e.S.get()
  }), /Phiên bản tệp/);
});
test('raw v3 backup can recover exact database', () => {
  const e = fixture(env());
  incoming(e, 'AO-S3', 7);
  const parsed = e.S.parseBackup(e.S.rawBackup());
  assert.equal(e.C.summary(parsed)[0].current, 7);
});
test('legacy custom debts stay unmapped when match is ambiguous', () => {
  const e = env();
  const legacy = e.C.copy(e.context.KhoBAP.seed);
  legacy.debts = [{
    id: 'CUSTOM',
    group: 'Đồng phục Học sinh',
    branch: 'A',
    date: '2026-12-01',
    item: 'Áo xanh',
    size: '5',
    qty: 1,
    person: 'A',
    status: 'pending'
  }];
  const db = e.S.migrate(legacy);
  assert.equal(db.debts[0].sku, null);
});
test('legacy settled debts without stock evidence retain external fulfillment', () => {
  const e = env();
  const legacy = e.C.copy(e.context.KhoBAP.seed);
  legacy.debts[0].status = 'settled';
  const db = e.S.migrate(legacy);
  assert.equal(e.C.debtProgress(db, db.debts[0]).remaining, 0);
  assert.equal(db.movements.length, 0);
});
test('search normalization supports Vietnamese without accents', () => {
  const e = env();
  assert.equal(e.C.fold('Đồng phục Học sinh'), 'dong phuc hoc sinh');
});
test('document numbers are readable and never reused after cancellation', () => {
  const e = fixture(env());
  const d1 = incoming(e, 'AO-S3', 2);
  e.S.transact('cancel', db => e.C.cancelMovement(db, d1.lines[0].movementId, 'Sai'));
  const d2 = incoming(e, 'AO-S3', 3);
  assert.equal(d1.number, 'NK-20261201-0001');
  assert.equal(d2.number, 'NK-20261201-0002');
});
test('size and unit are immutable after stock history exists', () => {
  const e = fixture(env());
  incoming(e, 'AO-S3', 1);
  const old = e.S.get().products[0];
  for (const patch of [{
    size: '5'
  }, {
    unit: 'Bộ'
  }]) assert.throws(() => e.S.transact('variant', db => e.C.product(db, {
    ...old,
    ...patch,
    editSku: old.sku
  })), /SKU mới/);
});
test('malformed audit entries are rejected before restore', () => {
  const e = env();
  const data = e.C.copy(e.S.get());
  data.audit = [null];
  assert.throws(() => e.S.parseBackup(data), /Nhật ký/);
});
test('missing branch references are rejected', () => {
  const e = env();
  const data = e.C.copy(e.S.get());
  data.debts[0].branchId = '';
  assert.throws(() => e.S.parseBackup(data), /thiếu mã cơ sở/);
});
test('legacy sample mapping never overrides a changed size', () => {
  const e = env();
  const legacy = e.C.copy(e.context.KhoBAP.seed);
  legacy.inventory.products.find(p => p.sku === 'HS-THUN-BTX-S4').name = 'Áo Size 9';
  const data = e.S.migrate(legacy);
  assert.equal(data.debts[0].sku, null);
  assert.equal(data.debts[0].size, 'Size 4');
});
