(function (K) {
  'use strict';

  const C = K.core,
    KEY = 'khobap_database_v3',
    OLD = ['khobap_inventory_v2', 'khobap_debts_v1', 'khobap_deliveries_v2'];
  let db = null,
    fingerprint = null,
    blocked = false;
  const notices = [];
  const signature = raw => raw == null ? null : raw;
  const inferredSize = p => C.text(p.size) || (C.text(p.name).match(/Size[ ]+([A-Za-z0-9]+)/i) || [])[1] || '';
  function migrate(legacy) {
    C.fail(legacy && legacy.inventory && Array.isArray(legacy.inventory.products) && Array.isArray(legacy.inventory.inbound) && Array.isArray(legacy.inventory.outbound) && Array.isArray(legacy.debts) && Array.isArray(legacy.deliveries), 'Dữ liệu cũ không đúng cấu trúc.');
    const result = C.empty();
    result.meta = {
      migratedAt: new Date().toISOString(),
      source: 'legacy-v2'
    };
    const skuMap = new Map();
    result.products = legacy.inventory.products.map(p => {
      const sku = C.text(p.sku).toUpperCase();
      skuMap.set(p.sku, sku);
      return {
        ...p,
        sku,
        name: C.text(p.name).replace(/[ ]*[(]nợ [0-9]+[)]/gi, ''),
        size: inferredSize(p),
        opening: C.integer(p.opening, 'Tồn đầu', 0),
        minStock: p.minStock == null ? 5 : C.integer(p.minStock, 'Ngưỡng cảnh báo', 0),
        archived: !!p.archived
      };
    });
    const seedMap = {
      'D-01': 'HS-THUN-BTX-S4',
      'D-02': 'HS-QUAN-BTX-S4',
      'D-03': 'HS-THUN-BTX-S5',
      'D-04': 'HS-QUAN-BTX-S5',
      'D-05': 'HS-THUN-BTX-S5',
      'D-06': 'HS-QUAN-BTX-S5',
      'D-07': 'HS-CARO-BTX-S2',
      'D-08': 'HS-CARO-BTX-S3',
      'D-09': 'HS-TD-VS-S3',
      'D-10': 'HS-TD-VS-S4',
      'D-11': 'HS-THUN-BTX-S5',
      'D-12': 'HS-VAY-BTX-S5',
      'D-13': 'HS-TD-VS-S4',
      'D-14': 'HS-TD-VS-S3',
      'D-15': 'HS-CARO-BTX-S2'
    };
    result.debts = legacy.debts.map(d => {
      const b = C.branch(result, d.branch || 'Chưa xác định');
      const normalized = C.fold(d.item).replace(/[^a-z0-9]/g, '');
      const matches = result.products.filter(p => C.fold(p.category) === C.fold(d.group) && C.fold(inferredSize(p)) === C.fold(C.text(d.size).replace(/^size[ ]*/i, '')) && C.fold(p.name).replace(/[^a-z0-9]/g, '') === normalized);
      const seed = K.seed.debts.find(s => s.id === d.id && s.item === d.item && s.size === d.size && s.person === d.person);
      const candidate = d.sku ? skuMap.get(d.sku) || d.sku : seed ? seedMap[d.id] : matches.length === 1 ? matches[0].sku : null;
      const p = result.products.find(p => p.sku === candidate && (!d.group || C.fold(p.category) === C.fold(d.group)) && (!d.size || C.fold(p.size) === C.fold(C.text(d.size).replace(/^size[ ]*/i, ''))));
      return {
        ...d,
        id: C.text(d.id) || C.uid('NO'),
        sku: p ? p.sku : null,
        item: p ? p.name : C.text(d.item),
        size: p ? p.size : C.text(d.size),
        group: p ? p.category : C.text(d.group),
        branchId: b.id,
        qty: C.integer(d.qty, 'Số lượng nợ'),
        legacyFulfilledQty: d.status === 'settled' ? C.integer(d.qty, 'Số lượng đã trả') : 0,
        legacyStatus: d.status || 'pending'
      };
    });
    ['inbound', 'outbound'].forEach(key => legacy.inventory[key].forEach(raw => {
      const sku = skuMap.get(raw.sku) || raw.sku;
      const p = result.products.find(p => p.sku === sku);
      C.fail(p, 'Dữ liệu cũ có phiếu tham chiếu SKU không tồn tại: ' + sku);
      const b = key === 'outbound' ? C.branch(result, raw.target || 'Chưa xác định') : null;
      const id = C.text(raw.id) || C.uid(key === 'inbound' ? 'NK' : 'XK');
      const documentId = C.uid('CT');
      const m = {
        ...raw,
        id,
        sku,
        type: key === 'inbound' ? 'in' : 'out',
        qty: C.integer(raw.qty, 'Số lượng phiếu'),
        date: raw.date,
        partner: C.text(raw.source || raw.target),
        branchId: b ? b.id : '',
        documentId,
        debtId: '',
        status: 'active',
        createdAt: raw.createdAt || raw.date + 'T00:00:00.000Z'
      };
      const debtReference = (C.text(raw.note).match(/^Trả nợ (.+)$/) || [])[1];
      const linked = result.debts.find(d => d.id === debtReference && d.sku === sku && d.legacyStatus === 'settled');
      if (linked && linked.legacyFulfilledQty >= m.qty) {
        m.debtId = linked.id;
        m.branchId = linked.branchId;
        linked.legacyFulfilledQty -= m.qty;
      }
      result.movements.push(m);
      result.documents.push({
        id: documentId,
        number: id,
        type: m.type,
        date: m.date,
        branchId: m.branchId,
        receiver: linked ? linked.person : '',
        deliverer: '',
        partner: m.partner,
        note: m.note || '',
        status: 'active',
        createdAt: m.createdAt,
        lines: [{
          movementId: id,
          sku,
          name: p.name,
          size: p.size,
          category: p.category,
          unit: p.unit,
          qty: m.qty
        }]
      });
    }));
    result.deliveries = legacy.deliveries.map(d => {
      const b = C.branch(result, d.school || 'Chưa xác định');
      if (!b.address) Object.assign(b, {
        address: C.text(d.address),
        receiver: C.text(d.receiver),
        phone: C.text(d.phone)
      });
      return {
        ...d,
        id: C.text(d.id) || C.uid('GH'),
        documentId: '',
        branchId: b.id,
        school: b.name,
        system: C.text(d.system),
        backupPhone: C.text(d.backupPhone),
        uniform: C.text(d.uniform),
        date: d.date || C.date(),
        address: C.text(d.address),
        receiver: C.text(d.receiver),
        phone: C.text(d.phone),
        note: C.text(d.note),
        status: d.status || 'pending',
        createdAt: d.createdAt || new Date().toISOString()
      };
    });
    C.validate(result);
    return result;
  }
  function load() {
    blocked = false;
    notices.length = 0;
    let raw;
    try {
      raw = localStorage.getItem(KEY);
      fingerprint = signature(raw);
      if (raw !== null) {
        db = C.validate(JSON.parse(raw));
        return db;
      }
      const values = OLD.map(k => localStorage.getItem(k));
      if (values.some(v => v !== null)) {
        db = migrate({
          inventory: values[0] === null ? {
            products: [],
            inbound: [],
            outbound: []
          } : JSON.parse(values[0]),
          debts: values[1] === null ? [] : JSON.parse(values[1]),
          deliveries: values[2] === null ? [] : JSON.parse(values[2])
        });
        notices.push('Đã đọc dữ liệu bản cũ. Dữ liệu gốc được giữ nguyên; bản mới sẽ lưu khi bạn thực hiện thao tác đầu tiên.');
      } else {
        db = migrate(C.copy(K.seed));
        db.meta = {
          demo: true,
          createdAt: new Date().toISOString()
        };
        notices.push('Đang dùng dữ liệu mẫu ban đầu. Bạn có thể sao lưu hoặc xóa để bắt đầu với kho trống.');
      }
      return db;
    } catch (error) {
      db = C.empty();
      blocked = true;
      notices.push('Không thể đọc dữ liệu: ' + error.message + ' Dữ liệu hiện có chưa bị ghi đè. Vào Sao lưu để tải dữ liệu thô và khôi phục bản hợp lệ.');
      return db;
    }
  }
  function persist(candidate, options) {
    const opts = options || {};
    C.fail(!blocked || opts.recovery, 'Đang khóa ghi để bảo vệ dữ liệu lỗi. Hãy dùng chức năng phục hồi.');
    C.validate(candidate);
    const current = localStorage.getItem(KEY);
    C.fail(signature(current) === fingerprint, 'Dữ liệu đã thay đổi ở tab khác. Hãy tải lại trang trước khi tiếp tục.');
    const next = C.copy(candidate);
    next.revision = (db ? db.revision : 0) + 1;
    next.updatedAt = new Date().toISOString();
    const serialized = JSON.stringify(next);
    try {
      localStorage.setItem(KEY, serialized);
    } catch (error) {
      throw new Error('Không lưu được dữ liệu. Có thể trình duyệt đã hết dung lượng hoặc đang chặn lưu trữ. Thao tác chưa được áp dụng.');
    }
    db = next;
    fingerprint = serialized;
    blocked = false;
    return db;
  }
  function transact(action, fn, permission) {
    C.fail(!K.cloud, 'Thao tác cần được lưu qua máy chủ.');
    if (K.admin) K.admin.require(permission || 'manage');
    const next = C.copy(db);
    const result = fn(next);
    next.audit.push({
      id: C.uid('LOG'),
      action,
      actor: K.admin ? K.admin.actor() : 'Cục bộ',
      at: new Date().toISOString()
    });
    if (next.audit.length > 5000) next.audit = next.audit.slice(-5000);
    persist(next);
    return result;
  }
  function parseBackup(value) {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    let data;
    if (parsed && parsed.raw && parsed[KEY]) data = JSON.parse(parsed[KEY]);else if (parsed && parsed.format === 'KhoBAP-backup') {
      C.fail(parsed.formatVersion === 1, 'Phiên bản tệp sao lưu chưa được hỗ trợ.');
      data = parsed.database;
    } else if (parsed && parsed.schemaVersion === 3) data = parsed;else if (parsed && parsed.inventory) data = migrate(parsed);else if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.inbound) && Array.isArray(parsed.outbound)) data = migrate({
      inventory: parsed,
      debts: [],
      deliveries: []
    });else if (parsed && Object.prototype.hasOwnProperty.call(parsed, OLD[0])) {
      const read = (key, fallback) => parsed[key] == null ? fallback : typeof parsed[key] === 'string' ? JSON.parse(parsed[key]) : parsed[key];
      data = migrate({
        inventory: read(OLD[0], {
          products: [],
          inbound: [],
          outbound: []
        }),
        debts: read(OLD[1], []),
        deliveries: read(OLD[2], [])
      });
    } else throw new Error('Không nhận diện được tệp sao lưu KhoBAP.');
    return C.validate(C.copy(data));
  }
  const backup = () => ({
    format: 'KhoBAP-backup',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    database: C.copy(db)
  });
  function restore(data) {
    if (K.admin) K.admin.require('admin');
    const next = C.copy(C.validate(data));
    if (db && db.admin && db.admin.users.length) next.admin = C.copy(db.admin);
    next.audit.push({
      id: C.uid('LOG'),
      action: 'Phục hồi dữ liệu từ bản sao lưu',
      actor: K.admin ? K.admin.actor() : 'Cục bộ',
      at: new Date().toISOString()
    });
    persist(next, {
      recovery: true
    });
    return db;
  }
  function rawBackup() {
    const result = {
      exportedAt: new Date().toISOString(),
      raw: true
    };
    [KEY, ...OLD].forEach(k => {
      try {
        result[k] = localStorage.getItem(k);
      } catch (e) {
        result[k] = 'Không đọc được: ' + e.message;
      }
    });
    return result;
  }
  K.store = {
    KEY,
    OLD,
    load: () => K.cloud ? K.cloud.get() : load(),
    get: () => K.cloud ? K.cloud.get() : db,
    isBlocked: () => blocked,
    notices,
    transact,
    parseBackup,
    backup: () => K.cloud ? { ...backup(), database: C.copy(K.cloud.get()) } : backup(),
    restore: data => K.cloud ? K.cloud.restore(data) : restore(data),
    rawBackup,
    migrate,
    hasConflict: () => signature(localStorage.getItem(KEY)) !== fingerprint
  };
})(globalThis.KhoBAP);
