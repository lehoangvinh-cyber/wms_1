const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function fixture() {
  const raw = new Map();
  let failWrite = false;
  const context = vm.createContext({Date, localStorage: {
    getItem: k => raw.has(k) ? raw.get(k) : null,
    setItem(k, v) { if (failWrite) throw Error('quota'); raw.set(k, v); }
  }});
  context.window = context;
  for (const name of ['seed', 'core', 'storage']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/' + name + '.js'), 'utf8'), context);
  const {core: C, store: S} = context.KhoBAP;
  S.load(); S.restore(C.empty());
  S.transact('fixture', db => {
    for (const sku of ['AO-S3', 'AO-S5']) C.product(db, {sku, name:'Áo học sinh', category:C.GROUPS[0], size:sku.slice(-1), unit:'Áo', opening:10, minStock:0});
  });
  const move = (lines, extra={}) => S.transact('Tạo phiếu nhiều món', db => C.movement(db, {type:'out', date:'2026-12-20', branch:'Cơ sở A', lines, ...extra}));
  return {C, S, raw, move, failWrite:()=>{failWrite=true;}};
}
test('multiple items share one document, number and delivery; stock tracks each SKU', () => {
  const {C,S,move} = fixture();
  const doc = move([{sku:'AO-S3',qty:2},{sku:'AO-S5',qty:3}]);
  assert.equal(S.get().documents.length,1);
  assert.equal(doc.lines.length,2);
  assert.equal(S.get().movements.length,2);
  assert.ok(S.get().movements.every(m=>m.documentId===doc.id));
  assert.deepEqual(Array.from(C.summary(S.get()),p=>p.current),[8,7]);
  const delivery = S.transact('Giao cả phiếu',db=>C.delivery(db,{documentId:doc.id,branch:'Cơ sở A',date:'2026-12-21',address:'12 Đường A',receiver:'Người nhận'}));
  assert.equal(delivery.documentId,doc.id);
  assert.throws(()=>S.transact('Hủy món',db=>C.cancelMovement(db,doc.lines[1].movementId,'Nhập nhầm')),/giao hàng/);
  const next=move([{sku:'AO-S3',qty:1}]);
  assert.ok(doc.number.endsWith('0001'));
  assert.ok(next.number.endsWith('0002'));
});
test('multi-item inbound prints one receipt and duplicate SKUs sum correctly',()=>{
  const {C,S,move}=fixture();
  const doc=move([{sku:'AO-S3',qty:2},{sku:'AO-S3',qty:3},{sku:'AO-S5',qty:4}],{type:'in',partner:'Xưởng'});
  assert.equal(doc.type,'in');
  assert.equal(S.get().documents.length,1);
  assert.equal(doc.lines.length,3);
  assert.equal(new Set(doc.lines.map(l=>l.movementId)).size,3);
  assert.deepEqual(Array.from(C.summary(S.get()),p=>p.current),[15,14]);
});
test('a bad or insufficient later item rolls back the whole document and branch',()=>{
  const {S,move,raw}=fixture();
  const before=JSON.stringify(S.get()), stored=raw.get(S.KEY);
  for(const line of [{sku:'AO-S5',qty:11},{sku:'MISSING',qty:1},{sku:'AO-S5',qty:1.5},{sku:'AO-S5',qty:0}]) {
    assert.throws(()=>move([{sku:'AO-S3',qty:2},line]));
    assert.equal(JSON.stringify(S.get()),before);
    assert.equal(raw.get(S.KEY),stored);
  }
  assert.throws(()=>move([{sku:'AO-S3',qty:6},{sku:'AO-S3',qty:5}]),/tồn kho âm/);
  assert.equal(JSON.stringify(S.get()),before);
  assert.throws(()=>move([]),/từ 1 đến 200/);
});
test('multi-item backdated outbound respects stock at each historical date',()=>{
  const {C,S,move}=fixture();
  move([{sku:'AO-S3',qty:5},{sku:'AO-S5',qty:5}],{type:'in',partner:'Xưởng',date:'2026-12-25'});
  const before=JSON.stringify(S.get());
  assert.throws(()=>move([{sku:'AO-S3',qty:1},{sku:'AO-S5',qty:11}]),/AO-S5/);
  assert.equal(JSON.stringify(S.get()),before);
  assert.deepEqual(Array.from(C.summary(S.get()),p=>p.current),[15,15]);
});
test('storage failure applies none of the items and keeps document numbering',()=>{
  const e=fixture(),before=JSON.stringify(e.S.get()),stored=e.raw.get(e.S.KEY);
  e.failWrite();
  assert.throws(()=>e.move([{sku:'AO-S3',qty:1},{sku:'AO-S5',qty:1}]),/Không lưu được/);
  assert.equal(JSON.stringify(e.S.get()),before);
  assert.equal(e.raw.get(e.S.KEY),stored);
});
test('partial cancellation, final cancellation and backup preserve all linked items',()=>{
  const {C,S,move}=fixture(),doc=move([{sku:'AO-S3',qty:2},{sku:'AO-S5',qty:3}]);
  S.transact('Hủy một món',db=>C.cancelMovement(db,doc.lines[0].movementId,'Nhập nhầm'));
  assert.equal(S.get().documents[0].status,'active');
  assert.deepEqual(Array.from(C.summary(S.get()),p=>p.current),[10,7]);
  S.transact('Lưu nháp',db=>db.drafts.out={type:'out',date:'2026-12-20',branch:'Cơ sở A',lines:[{sku:'AO-S3',qty:'2'},{sku:'AO-S5',qty:'3'}]});
  const restored=S.parseBackup(S.backup());
  assert.equal(restored.drafts.out.lines.length,2);
  assert.equal(restored.documents[0].lines.length,2);
  assert.equal(restored.movements[0].status,'cancelled');
  S.transact('Hủy món còn lại',db=>C.cancelMovement(db,doc.lines[1].movementId,'Nhập nhầm'));
  assert.equal(S.get().documents[0].status,'cancelled');
  assert.deepEqual(Array.from(C.summary(S.get()),p=>p.current),[10,10]);
});
