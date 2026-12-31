(function (K) {
  'use strict';

  const GROUPS = ['Đồng phục Học sinh', 'Đồng phục Nhân viên'];
  const DEFAULT_SETTINGS = Object.freeze({
    appName: 'KhoBAP',
    organization: 'QUẢN LÝ KHO ĐỒNG PHỤC',
    warehouse: 'Kho đồng phục',
    address: '',
    phone: '',
    defaultDeliverer: '',
    defaultReceiver: '',
    defaultMinStock: 5,
    pageSize: 10,
    uiFont: 'Arial',
    fontSize: 15,
    printFont: 'Times New Roman'
  });
  const settings = db => ({
    ...DEFAULT_SETTINGS,
    ...(db.settings || {})
  });
  const fail = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const text = value => String(value == null ? '' : value).trim();
  const fold = value => text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const date = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const uid = prefix => prefix + '-' + (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
  const copy = obj => JSON.parse(JSON.stringify(obj));
  const validDate = value => {
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value || '')) return false;
    const d = new Date(value + 'T12:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
  };
  function integer(value, label, min) {
    const n = typeof value === 'number' ? value : Number(text(value));
    fail(text(value) !== '' && Number.isSafeInteger(n) && n >= (min == null ? 1 : min), label + ' phải là số nguyên ' + ((min || 0) === 0 ? 'không âm.' : 'lớn hơn 0.'));
    return n;
  }
  function empty() {
    return {
      schemaVersion: 3,
      revision: 0,
      updatedAt: new Date().toISOString(),
      products: [],
      branches: [],
      movements: [],
      debts: [],
      deliveries: [],
      documents: [],
      audit: [],
      settings: {
        ...DEFAULT_SETTINGS
      },
      drafts: {},
      meta: {}
    };
  }
  const activeMovements = db => db.movements.filter(m => m.status === 'active');
  function summary(db, end) {
    const totals = new Map(db.products.map(p => [p.sku, {
      ...p,
      totalIn: 0,
      totalOut: 0,
      current: p.opening
    }]));
    activeMovements(db).filter(m => !end || m.date <= end).forEach(m => {
      const p = totals.get(m.sku);
      if (!p) return;
      p[m.type === 'in' ? 'totalIn' : 'totalOut'] += m.qty;
      p.current += (m.type === 'in' ? 1 : -1) * m.qty;
    });
    return Array.from(totals.values()).map(p => ({
      ...p,
      status: p.current <= 0 ? 'out' : p.current <= p.minStock ? 'low' : 'ok'
    }));
  }
  function debtProgress(db, debt) {
    const fulfilled = (debt.legacyFulfilledQty || 0) + activeMovements(db).filter(m => m.type === 'out' && m.debtId === debt.id).reduce((s, m) => s + m.qty, 0);
    return {
      fulfilled,
      remaining: debt.qty - fulfilled,
      status: fulfilled >= debt.qty ? 'settled' : fulfilled > 0 ? 'partial' : 'pending'
    };
  }
  function debtProgressMap(db) {
    const paid = new Map();
    activeMovements(db).filter(m => m.type === 'out' && m.debtId).forEach(m => paid.set(m.debtId, (paid.get(m.debtId) || 0) + m.qty));
    return new Map(db.debts.map(d => {
      const fulfilled = (d.legacyFulfilledQty || 0) + (paid.get(d.id) || 0);
      return [d.id, {
        fulfilled,
        remaining: d.qty - fulfilled,
        status: fulfilled >= d.qty ? 'settled' : fulfilled > 0 ? 'partial' : 'pending'
      }];
    }));
  }
  function report(db, start, end, category) {
    fail(validDate(start) && validDate(end) && start <= end, 'Khoảng ngày báo cáo không hợp lệ.');
    const rows = new Map(db.products.filter(p => !category || p.category === category).map(p => [p.sku, {
      ...p,
      periodOpening: p.opening,
      totalIn: 0,
      totalOut: 0,
      closing: 0
    }]));
    activeMovements(db).forEach(m => {
      const row = rows.get(m.sku);
      if (!row || m.date > end) return;
      if (m.date < start) row.periodOpening += m.type === 'in' ? m.qty : -m.qty;else row[m.type === 'in' ? 'totalIn' : 'totalOut'] += m.qty;
    });
    return Array.from(rows.values()).map(row => ({
      ...row,
      closing: row.periodOpening + row.totalIn - row.totalOut
    }));
  }
  function validate(db) {
    fail(db && typeof db === 'object' && db.schemaVersion === 3, 'Phiên bản dữ liệu không được hỗ trợ (cần phiên bản 3).');
    fail(Number.isSafeInteger(db.revision) && db.revision >= 0, 'Phiên bản cập nhật dữ liệu không hợp lệ.');
    const config = settings(db);
    if (db.settings != null) fail(typeof db.settings === 'object' && !Array.isArray(db.settings), 'Cấu hình quản trị không hợp lệ.');
    ['appName', 'organization', 'warehouse', 'address', 'phone', 'defaultDeliverer', 'defaultReceiver'].forEach(key => fail(typeof config[key] === 'string' && config[key].length <= 300, 'Thông tin cấu hình không hợp lệ: ' + key));
    fail(text(config.appName) && text(config.organization) && text(config.warehouse), 'Tên ứng dụng, đơn vị và kho không được trống.');
    fail(['Arial', 'Times New Roman'].includes(config.uiFont) && ['Arial', 'Times New Roman'].includes(config.printFont), 'Font chữ cấu hình không được hỗ trợ.');
    fail([14, 15, 16, 18].includes(config.fontSize) && [10, 25, 50, 100].includes(config.pageSize), 'Cỡ chữ hoặc số dòng mặc định không hợp lệ.');
    fail(Number.isSafeInteger(config.defaultMinStock) && config.defaultMinStock >= 0, 'Ngưỡng cảnh báo mặc định không hợp lệ.');
    ['products', 'branches', 'movements', 'debts', 'deliveries', 'documents', 'audit'].forEach(key => fail(Array.isArray(db[key]) && db[key].length <= 100000, 'Danh sách ' + key + ' không hợp lệ hoặc quá lớn.'));
    const isText = value => typeof value === 'string';
    const timestamp = value => isText(value) && Number.isFinite(Date.parse(value));
    const unique = (rows, key, label) => {
      const ids = new Set();
      rows.forEach(row => {
        fail(row && typeof row === 'object' && isText(row[key]) && text(row[key]) && !ids.has(row[key]), label + ' bị trùng hoặc thiếu mã.');
        ids.add(row[key]);
      });
      return ids;
    };
    const skus = unique(db.products, 'sku', 'Sản phẩm');
    const branchIds = unique(db.branches, 'id', 'Cơ sở');
    const debtIds = unique(db.debts, 'id', 'Khoản nợ');
    const docIds = unique(db.documents, 'id', 'Chứng từ');
    const moveIds = unique(db.movements, 'id', 'Phiếu kho');
    unique(db.deliveries, 'id', 'Giao hàng');
    const docMap = new Map(db.documents.map(d => [d.id, d]));
    const debtMap = new Map(db.debts.map(d => [d.id, d]));
    const moveMap = new Map(db.movements.map(m => [m.id, m]));
    db.products.forEach(p => {
      fail(/^[A-Z0-9][A-Z0-9._-]{0,79}$/.test(p.sku), 'SKU chỉ gồm chữ A-Z, số, dấu chấm, gạch dưới và gạch ngang (tối đa 80 ký tự).');
      fail(isText(p.name) && isText(p.category) && isText(p.unit) && isText(p.size) && text(p.name) && text(p.category) && text(p.unit), 'Sản phẩm thiếu hoặc sai kiểu tên, nhóm, size, đơn vị tính.');
      integer(p.opening, 'Tồn đầu', 0);
      integer(p.minStock, 'Ngưỡng cảnh báo', 0);
      fail(typeof p.opening === 'number' && typeof p.minStock === 'number', 'Số liệu sản phẩm phải có kiểu số.');
    });
    db.branches.forEach(b => fail(isText(b.name) && text(b.name), 'Cơ sở thiếu tên hoặc sai kiểu dữ liệu.'));
    const checkBranch = id => fail(!id || branchIds.has(id), 'Không tìm thấy cơ sở liên kết.');
    db.movements.forEach(m => {
      fail(skus.has(m.sku), 'Phiếu kho tham chiếu SKU không tồn tại: ' + m.sku);
      fail(['in', 'out'].includes(m.type) && ['active', 'cancelled'].includes(m.status) && validDate(m.date), 'Phiếu kho có ngày, loại hoặc trạng thái không hợp lệ.');
      fail(timestamp(m.createdAt), 'Phiếu kho thiếu thời điểm tạo hợp lệ.');
      integer(m.qty, 'Số lượng phiếu');
      fail(typeof m.qty === 'number', 'Số lượng phiếu phải có kiểu số.');
      checkBranch(m.branchId);
      fail(m.type !== 'out' || branchIds.has(m.branchId), 'Phiếu xuất thiếu mã cơ sở nhận.');
      fail(!m.debtId || debtIds.has(m.debtId), 'Phiếu xuất tham chiếu khoản nợ không tồn tại.');
      fail(!m.documentId || docIds.has(m.documentId), 'Phiếu kho tham chiếu chứng từ không tồn tại.');
      if (m.debtId) {
        const d = debtMap.get(m.debtId);
        fail(m.type === 'out' && m.sku === d.sku && m.branchId === d.branchId, 'SKU/cơ sở phiếu xuất không khớp khoản nợ.');
      }
      if (m.documentId) {
        const d = docMap.get(m.documentId);
        fail(d.type === m.type && d.date === m.date && d.lines.some(l => l.movementId === m.id), 'Phiếu kho và chứng từ không khớp.');
      }
    });
    const balances = new Map(db.products.map(p => [p.sku, p.opening]));
    activeMovements(db).slice().sort((a, b) => a.date.localeCompare(b.date) || text(a.createdAt).localeCompare(text(b.createdAt)) || a.id.localeCompare(b.id)).forEach(m => {
      const n = balances.get(m.sku) + (m.type === 'in' ? m.qty : -m.qty);
      fail(Number.isSafeInteger(n) && n >= 0, 'Thao tác làm tồn kho âm hoặc vượt giới hạn số tại SKU ' + m.sku + ' ngày ' + m.date + '.');
      balances.set(m.sku, n);
    });
    const progress = debtProgressMap(db);
    db.debts.forEach(d => {
      integer(d.qty, 'Số lượng nợ');
      integer(d.legacyFulfilledQty || 0, 'Số đã trả cũ', 0);
      fail(typeof d.qty === 'number' && Number.isSafeInteger(d.legacyFulfilledQty || 0), 'Số lượng nợ phải có kiểu số.');
      fail(!d.sku || skus.has(d.sku), 'Khoản nợ tham chiếu SKU không tồn tại.');
      fail(validDate(d.date) && text(d.person) && text(d.item), 'Khoản nợ thiếu ngày, người nhận hoặc tên hàng.');
      checkBranch(d.branchId);
      fail(branchIds.has(d.branchId), 'Khoản nợ thiếu mã cơ sở.');
      fail(progress.get(d.id).remaining >= 0, 'Số đã trả vượt quá số lượng nợ.');
    });
    db.documents.forEach(d => {
      fail(['in', 'out'].includes(d.type) && validDate(d.date) && Array.isArray(d.lines) && d.lines.length > 0 && ['active', 'cancelled'].includes(d.status), 'Chứng từ không hợp lệ.');
      checkBranch(d.branchId);
      fail(d.type !== 'out' || branchIds.has(d.branchId), 'Chứng từ xuất thiếu mã cơ sở.');
      fail(isText(d.number) && text(d.number) && timestamp(d.createdAt), 'Chứng từ thiếu số phiếu hoặc thời điểm tạo hợp lệ.');
      const lineIds = new Set();
      if (d.printForm != null) {
        const meta=d.printForm;
        fail(d.type==='out' && meta && typeof meta==='object' && !Array.isArray(meta) && ['staff','student'].includes(meta.template),'Cấu hình mẫu phiếu xuất không hợp lệ.');
        ['company','keeper'].forEach(key=>fail(typeof meta[key]==='string' && meta[key].length<=300,'Thông tin mẫu in không hợp lệ.'));
        ['roles','notes','colors'].forEach(key=>{
          fail(meta[key] && typeof meta[key]==='object' && !Array.isArray(meta[key]),'Dữ liệu dòng mẫu in không hợp lệ.');
          Object.entries(meta[key]).forEach(([id,value])=>fail(d.lines.some(l=>l.movementId===id) && typeof value==='string' && value.length<=500 && (key!=='colors'||['blue','white'].includes(value)),'Dòng mẫu in không khớp phiếu xuất hoặc loại áo không hợp lệ.'));
        });
      }
      d.lines.forEach(l => {
        const m = moveMap.get(l.movementId);
        fail(moveIds.has(l.movementId) && !lineIds.has(l.movementId) && m.documentId === d.id && m.sku === l.sku && m.qty === l.qty, 'Dòng chứng từ không khớp phiếu kho.');
        fail(isText(l.name) && isText(l.unit) && isText(l.size) && (!l.category || isText(l.category)), 'Dòng chứng từ thiếu thông tin sản phẩm.');
        lineIds.add(l.movementId);
      });
      fail(d.status === (d.lines.every(l => moveMap.get(l.movementId).status === 'cancelled') ? 'cancelled' : 'active'), 'Trạng thái chứng từ không khớp phiếu kho.');
    });
    db.deliveries.forEach(d => {
      fail(['pending', 'shipping', 'delivered', 'cancelled'].includes(d.status) && validDate(d.date) && text(d.school) && text(d.address) && text(d.receiver), 'Giao hàng thiếu thông tin hoặc sai trạng thái.');
      checkBranch(d.branchId);
      fail(branchIds.has(d.branchId), 'Giao hàng thiếu mã cơ sở.');
      fail(!d.deliveredAt || timestamp(d.deliveredAt), 'Thời điểm hoàn tất giao hàng không hợp lệ.');
      fail(!d.documentId || docIds.has(d.documentId) && docMap.get(d.documentId).type === 'out', 'Giao hàng phải liên kết phiếu xuất hợp lệ.');
      if (d.documentId && d.status !== 'cancelled') fail(docMap.get(d.documentId).status === 'active', 'Giao hàng còn hiệu lực không thể liên kết phiếu xuất đã hủy.');
    });
    const liveDocs = db.deliveries.filter(d => d.documentId && d.status !== 'cancelled').map(d => d.documentId);
    fail(new Set(liveDocs).size === liveDocs.length, 'Một phiếu xuất chỉ được có một giao hàng còn hiệu lực.');
    fail(db.drafts && typeof db.drafts === 'object' && !Array.isArray(db.drafts), 'Dữ liệu lưu nháp không hợp lệ.');
    db.audit.forEach(row => fail(row && isText(row.action) && timestamp(row.at), 'Nhật ký thao tác không hợp lệ.'));
    return db;
  }
  function branch(db, raw) {
    const name = text(raw);
    fail(name, 'Vui lòng nhập cơ sở.');
    let found = db.branches.find(b => fold(b.name) === fold(name));
    if (!found) {
      found = {
        id: uid('CS'),
        name,
        address: '',
        receiver: '',
        phone: ''
      };
      db.branches.push(found);
    }
    return found;
  }
  const bySku = (db, sku) => {
    const p = db.products.find(p => p.sku === sku);
    fail(p, 'Không tìm thấy SKU.');
    return p;
  };
  function product(db, raw) {
    const sku = text(raw.sku).toUpperCase();
    const old = db.products.find(p => p.sku === (raw.editSku || sku));
    fail(!raw.editSku || old, 'Mặt hàng đã bị thay đổi.');
    fail(raw.editSku || !old, 'SKU đã tồn tại.');
    const record = {
      ...(old || {}),
      sku: old ? old.sku : sku,
      name: text(raw.name),
      category: text(raw.category),
      unit: text(raw.unit),
      size: text(raw.size),
      opening: integer(raw.opening, 'Tồn đầu', 0),
      minStock: integer(raw.minStock, 'Ngưỡng cảnh báo', 0),
      archived: old ? !!old.archived : false
    };
    fail(record.name && record.category && record.unit, 'Điền đầy đủ thông tin sản phẩm.');
    if (old && (old.size !== record.size || old.unit !== record.unit)) fail(!db.movements.some(m => m.sku === old.sku) && !db.debts.some(d => d.sku === old.sku), 'Sản phẩm đã có lịch sử kho hoặc nợ. Hãy tạo SKU mới nếu đổi size hoặc đơn vị tính.');
    if (old) db.products[db.products.indexOf(old)] = record;else db.products.push(record);
    return record;
  }
  function archiveProduct(db, sku) {
    const p = bySku(db, sku);
    p.archived = !p.archived;
    return p;
  }
  function movement(db, raw) {
    fail(validDate(raw.date), 'Ngày phiếu không hợp lệ.');
    fail(['in', 'out'].includes(raw.type), 'Loại phiếu không hợp lệ.');
    const lines = raw.lines == null ? [{sku: raw.sku, qty: raw.qty}] : raw.lines;
    fail(Array.isArray(lines) && lines.length > 0 && lines.length <= 200, 'Phiếu cần từ 1 đến 200 món.');
    const items = lines.map((line, i) => {
      fail(line && typeof line === 'object', 'Món ' + (i + 1) + ' không hợp lệ.');
      const p = bySku(db, line.sku);
      fail(!p.archived, 'Sản phẩm đã ngừng sử dụng: ' + p.sku);
      return {p, qty: integer(line.qty, 'Số lượng món ' + (i + 1))};
    });
    const b = raw.branchId ? db.branches.find(b => b.id === raw.branchId) : raw.branch ? branch(db, raw.branch) : null;
    fail(raw.type !== 'out' || b, 'Phiếu xuất cần chọn cơ sở.');
    fail(raw.type !== 'in' || text(raw.partner), 'Vui lòng nhập nhà cung cấp.');
    let debt = null;
    if (raw.debtId) {
      fail(items.length === 1, 'Mỗi lần trả nợ chỉ áp dụng cho một khoản nợ và đúng SKU.');
      const {p, qty} = items[0];
      debt = db.debts.find(d => d.id === raw.debtId);
      fail(debt && debt.sku === p.sku && debt.branchId === b.id, 'Khoản nợ không khớp sản phẩm hoặc cơ sở.');
      fail(qty <= debtProgress(db, debt).remaining, 'Số trả vượt quá số còn nợ.');
    }
    const documentId = uid('CT');
    const createdAt = new Date().toISOString();
    const common = {
      type: raw.type,
      date: raw.date,
      partner: raw.type === 'in' ? text(raw.partner) : b.name,
      branchId: b ? b.id : '',
      note: text(raw.note),
      status: 'active',
      debtId: debt ? debt.id : '',
      documentId,
      createdAt
    };
    const moves = items.map(({p, qty}) => ({...common, id: uid(raw.type === 'in' ? 'NK' : 'XK'), sku: p.sku, qty}));
    db.movements.push(...moves);
    const prefix = (raw.type === 'in' ? 'NK' : 'XK') + '-' + raw.date.replace(/-/g, '') + '-';
    let sequence = db.documents.filter(d => d.type === raw.type && d.date === raw.date).length + 1;
    while (db.documents.some(d => d.number === prefix + String(sequence).padStart(4, '0'))) sequence++;
    const doc = {
      id: documentId,
      number: prefix + String(sequence).padStart(4, '0'),
      type: raw.type,
      date: raw.date,
      branchId: common.branchId,
      receiver: text(raw.receiver) || (debt ? debt.person : ''),
      deliverer: text(raw.deliverer),
      partner: common.partner,
      note: common.note,
      status: 'active',
      createdAt,
      lines: items.map(({p, qty}, i) => ({
        movementId: moves[i].id,
        sku: p.sku,
        name: p.name,
        size: p.size,
        category: p.category,
        unit: p.unit,
        qty
      }))
    };
    db.documents.push(doc);
    return doc;
  }
  function cancelMovement(db, id, reason) {
    fail(text(reason), 'Vui lòng nhập lý do hủy.');
    const m = db.movements.find(m => m.id === id);
    fail(m && m.status === 'active', 'Phiếu không tồn tại hoặc đã hủy.');
    fail(!db.deliveries.some(d => d.documentId === m.documentId && d.status !== 'cancelled'), 'Hãy hủy giao hàng liên kết trước khi hủy phiếu xuất.');
    m.status = 'cancelled';
    m.cancelReason = text(reason);
    m.cancelledAt = new Date().toISOString();
    const doc = db.documents.find(d => d.id === m.documentId);
    if (doc && doc.lines.every(l => db.movements.find(m => m.id === l.movementId).status === 'cancelled')) doc.status = 'cancelled';
    return m;
  }
  function debt(db, raw) {
    const old = raw.id ? db.debts.find(d => d.id === raw.id) : null;
    fail(!raw.id || old, 'Không tìm thấy khoản nợ.');
    const p = bySku(db, raw.sku);
    const b = branch(db, raw.branch);
    fail(!p.archived || old && old.sku === p.sku, 'Sản phẩm đã ngừng sử dụng.');
    const record = {
      ...(old || {}),
      id: old ? old.id : uid('NO'),
      sku: p.sku,
      item: p.name,
      size: p.size,
      group: p.category,
      branchId: b.id,
      date: raw.date,
      person: text(raw.person),
      qty: integer(raw.qty, 'Số lượng nợ'),
      note: text(raw.note),
      legacyFulfilledQty: old ? old.legacyFulfilledQty || 0 : 0
    };
    fail(validDate(record.date) && record.person, 'Điền ngày và người nhận hợp lệ.');
    if (old) {
      fail(!(activeMovements(db).some(m => m.debtId === old.id) || old.sku && old.legacyFulfilledQty > 0) || old.sku === p.sku && old.branchId === b.id, 'Không đổi SKU/cơ sở của khoản nợ đã xuất hàng; hãy hủy phiếu liên kết trước.');
      db.debts[db.debts.indexOf(old)] = record;
    } else db.debts.push(record);
    return record;
  }
  function delivery(db, raw) {
    const old = raw.id ? db.deliveries.find(d => d.id === raw.id) : null;
    fail(!raw.id || old, 'Không tìm thấy giao hàng.');
    const doc = raw.documentId ? db.documents.find(d => d.id === raw.documentId && d.type === 'out' && d.status === 'active') : null;
    fail(!raw.documentId || doc, 'Phiếu xuất liên kết không hợp lệ.');
    if (old && old.status === 'delivered') fail(old.documentId === (raw.documentId || ''), 'Hãy mở lại giao hàng trước khi đổi phiếu xuất.');
    const b = branch(db, raw.branch);
    if (doc) fail(doc.branchId === b.id, 'Cơ sở giao hàng phải khớp phiếu xuất.');
    const record = {
      ...(old || {}),
      id: old ? old.id : uid('GH'),
      documentId: doc ? doc.id : '',
      branchId: b.id,
      school: b.name,
      system: text(raw.system),
      date: raw.date,
      address: text(raw.address),
      receiver: text(raw.receiver),
      phone: text(raw.phone),
      backupPhone: text(raw.backupPhone),
      uniform: text(raw.uniform),
      note: text(raw.note),
      status: old ? old.status : 'pending',
      createdAt: old ? old.createdAt : new Date().toISOString()
    };
    fail(validDate(record.date) && record.address && record.receiver, 'Điền ngày, địa chỉ và người nhận hợp lệ.');
    if (old) db.deliveries[db.deliveries.indexOf(old)] = record;else db.deliveries.push(record);
    return record;
  }
  function deliveryStatus(db, id, status) {
    const d = db.deliveries.find(d => d.id === id);
    fail(d, 'Không tìm thấy giao hàng.');
    fail(['pending', 'shipping', 'delivered', 'cancelled'].includes(status), 'Trạng thái không hợp lệ.');
    d.status = status;
    d.deliveredAt = status === 'delivered' ? new Date().toISOString() : null;
    return d;
  }
  K.core = {
    GROUPS,
    DEFAULT_SETTINGS,
    settings,
    fail,
    text,
    fold,
    date,
    uid,
    copy,
    validDate,
    integer,
    empty,
    summary,
    debtProgress,
    debtProgressMap,
    report,
    validate,
    branch,
    product,
    archiveProduct,
    movement,
    cancelMovement,
    debt,
    delivery,
    deliveryStatus
  };
  const C = K.core;
  function validateDraft(data){
    C.fail(['staff','student'].includes(data.kind)&&C.validDate(data.date)&&Array.isArray(data.rows)&&data.rows.length>0&&data.rows.length<=200,'Mẫu phiếu in không hợp lệ.');
    ['company','branch','deliverer','receiver','keeper'].forEach(key=>C.fail(typeof data[key]==='string'&&data[key].length<=300,'Thông tin phiếu in quá dài hoặc không hợp lệ.'));
    data.rows.forEach(r=>{C.fail(r&&typeof r==='object','Dòng phiếu in không hợp lệ.');['person','role','size','note','name','code','unit'].forEach(key=>C.fail(typeof r[key]==='string'&&r[key].length<=500,'Nội dung dòng in không hợp lệ.'));(data.kind==='staff'?['blue','white']:['qty']).forEach(key=>{if(r[key]!=='')C.integer(r[key],'Số lượng in',0);});});return data;
  }
  K.validateDraft = validateDraft;
})(globalThis.KhoBAP = globalThis.KhoBAP || {});
