const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
require('../js/core.js');
require('../js/commands.js');
const load = (file) => fs.readFileSync(__dirname + '/../supabase/' + file, 'utf8');
const id = () => crypto.randomUUID();
const [admin, warehouse, delivery, viewer] = [id(), id(), id(), id()];
const date = '2026-12-30';
const product = (sku) => ({
  sku,
  name: sku,
  category: 'Áo',
  size: 'M',
  unit: 'Cái',
  minStock: 0,
  opening: 5,
});
const issue = (qty) => ({
  type: 'movement',
  raw: {
    date,
    type: 'out',
    branch: 'Cơ sở 1',
    lines: [
      { sku: 'A', qty },
      { sku: 'B', qty: 1 },
    ],
  },
});

test('Kho trực tuyến với PostgreSQL', async (t) => {
  const sql = new PGlite();
  t.after(() => sql.close());
  const { dispatch, handler } = await import('../supabase/warehouse.mjs');
  await sql.exec(
    'create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);',
  );
  await sql.exec(load('migrations/202612310001_warehouse.sql'));
  await sql.query("insert into auth.users values ($1,'admin@users.khobap.invalid',now())", [admin]);
  await sql.exec(load('bootstrap.sql').replace('REPLACE_WITH_AUTH_USER_UUID', admin));
  for (const [actor, role] of [
    [warehouse, 'warehouse'],
    [viewer, 'viewer'],
    [delivery, 'delivery'],
  ]) {
    await sql.query('insert into auth.users(id) values ($1)', [actor]);
    await sql.query('insert into khobap.profiles values ($1,$2,$2,$2,true)', [actor, role]);
  }
  await sql.exec('set role authenticated');
  await assert.rejects(sql.query('select public.kb_read($1)', [admin]), /permission denied/);
  await assert.rejects(sql.query('select * from khobap.profiles'), /permission denied/);
  await sql.exec('reset role; set role service_role');
  const client = {
    rpc: async (name, p) => {
      const read = name === 'kb_read';
      try {
        const q = read
          ? 'select public.kb_read($1,$2) as value'
          : 'select public.kb_write($1,$2,$3,$4,$5) as value';
        const args = read
          ? [p.p_actor, p.p_since]
          : [p.p_actor, p.p_revision, p.p_kind, p.p_action, JSON.stringify(p.p_data)];
        return { data: (await sql.query(q, args)).rows[0].value };
      } catch (error) {
        return { error };
      }
    },
  };
  const run = (actor, kind = 'read', input, revision) => dispatch(client, actor, { kind, input, revision });
  await t.test('Không có phiên hoặc thiếu quyền', async () => {
    const res = await handler(client)(new Request('https://local.test/', { method: 'POST' }));
    assert.equal(res.status, 401);
    await assert.rejects(run(id()), /khóa/);
    await assert.rejects(run(viewer, 'product', product('A'), 0), /quyền/);
    await assert.rejects(run(delivery, 'movement', issue(1), 0), /quyền/);
    await assert.rejects(run(warehouse, 'settings', {}, 0), /quản trị/);
    assert.deepEqual((await run(viewer)).users, []);
  });
  await run(warehouse, 'product', product('A'), 0);
  await run(warehouse, 'product', product('B'), 1);
  await t.test('Hai máy xuất cùng lúc, chỉ một phiếu hai món được ghi', async () => {
    const results = await Promise.allSettled([
      run(warehouse, 'movement', issue(4), 2),
      run(admin, 'movement', issue(4), 2),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(results.find((r) => r.status === 'rejected').reason.status, 409);
    const { database: db } = await run(admin);
    assert.equal(db.revision, 3);
    assert.equal(db.documents.length, 1);
    assert.equal(db.documents[0].lines.length, 2);
    assert.equal(db.movements.length, 2);
    assert.deepEqual(
      KhoBAP.core.summary(db).map((p) => p.current),
      [1, 4],
    );
    await assert.rejects(run(warehouse, 'movement', issue(2), 3), /âm/);
    assert.equal((await run(admin)).database.audit.length, 3);
    assert.equal((await run(warehouse)).database.audit.length, 0);
    assert.equal((await run(viewer, 'read', null, 3)).database, undefined);
  });
  await t.test('PostgreSQL từ chối tồn âm và phục hồi toàn bộ giao dịch lỗi', async () => {
    const db = (await run(admin)).database;
    db.products[0].opening = 0;
    const { error } = await client.rpc('kb_write', {
      p_actor: admin,
      p_revision: 3,
      p_action: 'restore',
      p_kind: 'restore',
      p_data: db,
    });
    assert.match(error.message, /NEGATIVE_STOCK/);
    assert.equal((await run(admin)).database.products[0].opening, 5);
    assert.equal((await run(admin)).database.documents.length, 1);
  });
  await t.test('Khóa tài khoản và phục hồi kho vẫn giữ quản trị viên', async () => {
    await assert.rejects(run(admin, 'toggle', { id: admin }, 3), /tự khóa/);
    await run(admin, 'toggle', { id: viewer }, 3);
    await assert.rejects(run(viewer), /khóa/);
    const restored = await run(admin, 'restore', KhoBAP.core.empty(), 4);
    assert.equal(restored.database.movements.length, 0);
    assert.equal(restored.database.audit.length, 5);
    assert.equal(restored.users.length, 4);
  });
  await t.test('Trả nợ, liên kết giao hàng và hủy từng dòng', async () => {
    await run(warehouse, 'product', product('A'), 5);
    const debt = await run(warehouse, 'debt', {sku:'A',branch:'Cơ sở 1',person:'Thử nghiệm',qty:3,date}, 6);
    const payment = await run(warehouse,'movement',{type:'payment',raw:{
      date,type:'out',sku:'A',qty:2,debtId:debt.result.id,branchId:debt.result.branchId,
    }},7);
    const shipment = await run(delivery,'delivery',{
      date,branch:'Cơ sở 1',documentId:payment.result.id,address:'Kho A',receiver:'Người nhận',
    },8);
    assert.deepEqual(shipment.database.debts, []);
    const cancel={id:payment.result.lines[0].movementId,reason:'Thử nghiệm'};
    await assert.rejects(run(warehouse,'cancel',cancel,9),/giao hàng/);
    await run(delivery,'delivery-status',{id:shipment.result.id,status:'cancelled'},9);
    const last = await run(warehouse,'cancel',cancel,10);
    assert.equal(KhoBAP.core.debtProgress(last.database,last.database.debts[0]).remaining,3);
    assert.equal(KhoBAP.core.summary(last.database)[0].current,5);
  });
});
