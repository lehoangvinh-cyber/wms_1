(function (K) {
  'use strict';

  const C = K.core,
    U = K.ui,
    E = U.escape,
    A = U.action;
  const hidden = (name, value) => '<input type="hidden" name="' + name + '" value="' + E(value) + '">';
  const field = (label, control, full, hint) => '<label class="field' + (full ? ' full' : '') + '"><span>' + E(label) + '</span>' + control + (hint ? '<small>' + E(hint) + '</small>' : '') + '</label>';
  const input = (name, value, attrs) => '<input name="' + name + '" value="' + E(value) + '" ' + (attrs || 'type="text"') + '>';
  const textarea = (name, value) => '<textarea name="' + name + '" rows="3">' + E(value || '') + '</textarea>';
  function productOptions(db, selected, blank) {
    return (blank ? U.option('', '— Chọn đúng SKU / size —', selected) : '') + db.products.filter(p => !p.archived || p.sku === selected).map(p => U.option(p.sku, p.sku + ' · ' + p.name + ' · ' + (p.size ? 'Size ' + p.size : p.unit), selected)).join('');
  }
  const branchList = db => '<datalist id="branch-options">' + db.branches.map(b => '<option value="' + E(b.name) + '"></option>').join('') + '</datalist>';
  function form(type, title, fields, extra, saveLabel) {
    U.modal(title, '<form data-form="' + type + '"><div class="form-body"><div class="form-error" id="form-error" role="alert"></div><div class="form-grid">' + fields + '</div></div><div class="form-footer">' + (extra || '') + A('close-modal', 'Hủy') + '<button class="button primary" type="submit">' + E(saveLabel || 'Lưu thông tin') + '</button></div></form>');
  }
  function product(sku) {
    const db = K.store.get(),
      p = db.products.find(p => p.sku === sku) || {
        sku: '',
        name: '',
        category: C.GROUPS[0],
        unit: 'Cái',
        size: '',
        opening: 0,
        minStock: C.settings(db).defaultMinStock
      };
    const fields = hidden('editSku', sku || '') + field('Mã SKU *', input('sku', p.sku, 'required maxlength="80" pattern="[A-Za-z0-9][A-Za-z0-9._-]{0,79}" ' + (sku ? 'readonly' : '')), false, 'Một mã cho một sản phẩm / size. Mã đã tạo không đổi.') + field('Nhóm hàng *', input('category', p.category, 'required list="category-options" maxlength="150"')) + field('Tên hàng hóa *', input('name', p.name, 'required maxlength="300"'), true) + field('Size', input('size', p.size || '', 'maxlength="40" placeholder="VD: 4, XL"')) + field('Đơn vị tính *', input('unit', p.unit, 'required maxlength="40"')) + field('Tồn ban đầu *', input('opening', p.opening, 'type="number" min="0" step="1" required'), false, 'Thay đổi sẽ được kiểm tra với toàn bộ lịch sử kho.') + field('Ngưỡng cảnh báo *', input('minStock', p.minStock, 'type="number" min="0" step="1" required')) + '<datalist id="category-options">' + K.views.categories(db).map(c => '<option value="' + E(c) + '"></option>').join('') + '</datalist>';
    form('product', sku ? 'Sửa mặt hàng' : 'Thêm mặt hàng', fields);
  }
  function movement(type) {
    const db = K.store.get(),
      draft = db.drafts[type] || {},
      incoming = type === 'in';
    const lines = Array.isArray(draft.lines) && draft.lines.length ? draft.lines.slice(0, 200) : [{sku: draft.sku || '', qty: draft.qty || ''}];
    const fields = hidden('type', type) + field('Ngày phiếu *', input('date', draft.date || C.date(), 'type="date" required')) + (incoming ? field('Nhà cung cấp *', input('partner', draft.partner || '', 'required maxlength="250"')) : field('Cơ sở nhận *', input('branch', draft.branch || '', 'required list="branch-options" maxlength="150"'))) + field(incoming ? 'Người giao' : 'Người nhận', input(incoming ? 'deliverer' : 'receiver', draft[incoming ? 'deliverer' : 'receiver'] || C.settings(db)[incoming ? 'defaultDeliverer' : 'defaultReceiver'], 'maxlength="150"')) + field(incoming ? 'Người nhận / Thủ kho' : 'Người giao / Thủ kho', input(incoming ? 'receiver' : 'deliverer', draft[incoming ? 'receiver' : 'deliverer'] || C.settings(db)[incoming ? 'defaultReceiver' : 'defaultDeliverer'], 'maxlength="150"')) + '<section class="field full movement-items"><div class="movement-items-heading"><strong>Hàng hóa trên phiếu</strong>' + A('add-movement-line', '+ Thêm món', '', 'small') + '</div><p class="muted">Mỗi món chọn đúng SKU / size và số lượng. Tất cả được lưu chung một số phiếu.</p><div id="movement-lines">' + lines.map((line, i) => movementLine(db, line || {}, i)).join('') + '</div></section>' + field('Ghi chú chung', textarea('note', draft.note), true) + branchList(db);
    form('movement', incoming ? 'Tạo phiếu nhập kho' : 'Tạo phiếu xuất kho', fields, A('save-draft', 'Lưu nháp'), incoming ? 'Ghi nhận nhập kho' : 'Ghi nhận xuất kho');
    document.querySelectorAll('[data-movement-line] select[name="sku"]').forEach(movementHint);
  }
  function movementLine(db, line, i) {
    const id = C.uid('LINE');
    return '<div class="movement-line" data-movement-line id="' + E(id) + '"><div class="movement-items-heading"><strong data-line-label>Món ' + (i + 1) + '</strong>' + A('remove-movement-line', 'Xóa món', id, 'small danger') + '</div><div class="form-grid">' + field('Sản phẩm / SKU *', '<select name="sku" required data-change="movement-sku">' + productOptions(db, line.sku, true) + '</select>') + field('Số lượng *', input('qty', line.qty == null ? '' : line.qty, 'type="number" min="1" step="1" required')) + '</div><div class="movement-stock muted" aria-live="polite">Chọn SKU để xem tồn hiện tại.</div></div>';
  }
  function movementData(form) {
    const raw = Object.fromEntries(new FormData(form));
    raw.lines = Array.from(form.querySelectorAll('[data-movement-line]'), row => ({sku: row.querySelector('[name="sku"]').value, qty: row.querySelector('[name="qty"]').value}));
    return raw;
  }
  function addMovementLine() {
    const list = document.getElementById('movement-lines');
    C.fail(list && list.children.length < 200, 'Tối đa 200 món trên một phiếu.');
    list.insertAdjacentHTML('beforeend', movementLine(K.store.get(), {}, list.children.length));
    list.lastElementChild.querySelector('select').focus();
  }
  function removeMovementLine(id) {
    const list = document.getElementById('movement-lines'), row = document.getElementById(id);
    C.fail(list && row && row.parentElement === list, 'Không tìm thấy món trên phiếu.');
    C.fail(list.children.length > 1, 'Giữ ít nhất một món trên phiếu.');
    row.remove();
    Array.from(list.children).forEach((item, i) => item.querySelector('[data-line-label]').textContent = 'Món ' + (i + 1));
  }
  function movementHint(select) {
    const row = select.closest('[data-movement-line]');
    if (!row) return;
    const p = C.summary(K.store.get()).find(p => p.sku === select.value),
      el = row.querySelector('.movement-stock');
    el.textContent = p ? 'Tồn hiện tại: ' + U.num(p.current) + ' ' + p.unit + (p.size ? ' · Size ' + p.size : '') + ' · ' + p.name : 'Chọn SKU để xem tồn hiện tại.';
  }
  function debt(id) {
    const db = K.store.get(),
      d = db.debts.find(d => d.id === id) || {
        date: C.date(),
        person: '',
        qty: 1,
        note: ''
      };
    const fields = hidden('id', id || '') + field('Người nhận *', input('person', d.person, 'required maxlength="150"')) + field('Cơ sở *', input('branch', d.branchId ? U.branchName(db, d.branchId) : '', 'required list="branch-options" maxlength="150"')) + field('SKU / Size cần giao *', '<select name="sku" required>' + productOptions(db, d.sku, true) + '</select>', true, d.sku ? '' : 'Dữ liệu cũ chưa gắn mã: ' + (d.item || '') + ' · ' + (d.size || '')) + field('Ngày ghi nợ *', input('date', d.date, 'type="date" required')) + field('Tổng số lượng nợ *', input('qty', d.qty, 'type="number" min="1" step="1" required')) + field('Ghi chú', textarea('note', d.note), true) + branchList(db);
    form('debt', id ? 'Sửa / Gắn SKU khoản nợ' : 'Ghi nhận nợ đồng phục', fields, id ? A('delete-debt', 'Xóa khoản nhập nhầm', id, 'danger') : '');
  }
  function payDebt(id) {
    const db = K.store.get(),
      d = db.debts.find(d => d.id === id);
    C.fail(d && d.sku, 'Cần chọn đúng SKU cho khoản nợ trước.');
    const progress = C.debtProgress(db, d),
      p = C.summary(db).find(p => p.sku === d.sku);
    C.fail(progress.remaining > 0, 'Khoản nợ đã được trả đủ.');
    const fields = hidden('type', 'out') + hidden('sku', d.sku) + hidden('branchId', d.branchId) + hidden('debtId', id) + field('Người nhận', input('receiver', d.person, 'readonly')) + field('Cơ sở', input('branch', U.branchName(db, d.branchId), 'readonly')) + field('Sản phẩm / SKU', input('productLabel', d.sku + ' · ' + d.item + ' · Size ' + (d.size || '—'), 'readonly'), true) + field('Ngày trả *', input('date', C.date(), 'type="date" required')) + field('Số lượng trả lần này *', input('qty', Math.min(progress.remaining, Math.max(1, p.current)), 'type="number" min="1" step="1" max="' + progress.remaining + '" required')) + field('Người giao / Thủ kho', input('deliverer', C.settings(db).defaultDeliverer, 'maxlength="150"'), true) + field('Ghi chú', textarea('note', 'Trả nợ ' + d.id), true) + '<div class="field full"><div class="note">Còn nợ: ' + U.num(progress.remaining) + ' ' + E(p.unit) + ' · Tồn hiện tại: ' + U.num(p.current) + ' ' + E(p.unit) + '. Phiếu xuất và chứng từ sẽ được tạo cùng lúc.</div></div>';
    form('payment', 'Trả nợ đúng SKU', fields, '', 'Tạo phiếu xuất trả nợ');
  }
  function delivery(id, documentId) {
    const db = K.store.get(),
      old = db.deliveries.find(d => d.id === id),
      doc = db.documents.find(d => d.id === (old ? old.documentId : documentId));
    const b = db.branches.find(b => b.id === (old ? old.branchId : doc ? doc.branchId : ''));
    const d = old || {
      date: C.date(),
      documentId: documentId || '',
      school: b ? b.name : '',
      address: b ? b.address : '',
      receiver: doc && doc.receiver ? doc.receiver : b ? b.receiver : '',
      phone: b ? b.phone : '',
      backupPhone: b ? b.backupPhone : '',
      system: b ? b.system : '',
      uniform: doc ? doc.lines.filter(l => db.movements.some(m => m.id === l.movementId && m.status === 'active')).map(l => l.name + (l.size ? ' (Size ' + l.size + ')' : '') + ' × ' + l.qty).join('; ') : '',
      note: ''
    };
    const assigned = new Set(db.deliveries.filter(x => x.id !== id && x.status !== 'cancelled').map(x => x.documentId));
    const options = U.option('', '— Chưa liên kết phiếu xuất —', d.documentId) + db.documents.filter(x => x.type === 'out' && x.status === 'active' && !assigned.has(x.id)).map(x => U.option(x.id, x.number + ' · ' + U.branchName(db, x.branchId) + ' · ' + U.fmt(x.date), d.documentId)).join('');
    const fields = hidden('id', id || '') + field('Phiếu xuất liên kết', '<select name="documentId" data-change="delivery-document">' + options + '</select>', true, 'Có thể lưu địa chỉ chưa có phiếu xuất; khi gắn phiếu, cơ sở phải trùng khớp.') + field('Cơ sở / Trường *', input('branch', d.school, 'required list="branch-options" maxlength="150" data-change="delivery-branch"')) + field('Ngày giao dự kiến *', input('date', d.date, 'type="date" required')) + field('Hệ thống trường', input('system', d.system || '', 'maxlength="200"')) + field('Người nhận *', input('receiver', d.receiver, 'required maxlength="150"')) + field('Địa chỉ *', input('address', d.address, 'required maxlength="600"'), true) + field('Điện thoại', input('phone', d.phone, 'type="tel" maxlength="50"')) + field('Điện thoại dự phòng', input('backupPhone', d.backupPhone || '', 'type="tel" maxlength="50"')) + field('Đồng phục / Nội dung hàng', input('uniform', d.uniform || '', 'maxlength="1000"'), true) + field('Ghi chú', textarea('note', d.note), true) + branchList(db);
    form('delivery', id ? 'Sửa thông tin giao hàng' : 'Tạo giao hàng', fields);
  }
  function branch(id) {
    const db = K.store.get(),
      b = db.branches.find(b => b.id === id) || {};
    form('branch', id ? 'Sửa cơ sở' : 'Thêm cơ sở', hidden('id', id || '') + field('Tên cơ sở *', input('name', b.name || '', 'required maxlength="150"')) + field('Hệ thống trường', input('system', b.system || '', 'maxlength="200"')) + field('Địa chỉ', input('address', b.address || '', 'maxlength="600"'), true) + field('Người liên hệ', input('receiver', b.receiver || '', 'maxlength="150"')) + field('Điện thoại', input('phone', b.phone || '', 'type="tel" maxlength="50"')) + field('Điện thoại dự phòng', input('backupPhone', b.backupPhone || '', 'type="tel" maxlength="50"')));
  }
  function documentHTML(doc) {
    if (doc.type === 'out') return K.printForms.render(K.printForms.fromDocument(doc));
    const db = K.store.get(),
      groupSet = new Set(doc.lines.map(l => l.category || (db.products.find(p => p.sku === l.sku) || {}).category));
    const suffix = groupSet.size === 1 ? ' ' + Array.from(groupSet)[0].toUpperCase() : '';
    const units = {};
    const rows = doc.lines.map((l, i) => {
      const m = db.movements.find(m => m.id === l.movementId),
        cancelled = m && m.status === 'cancelled';
      if (!cancelled) units[l.unit] = (units[l.unit] || 0) + l.qty;
      return '<tr><td>' + String(i + 1) + '</td><td>' + E(l.name) + (cancelled ? ' (ĐÃ HỦY)' : '') + '</td><td>' + E(l.sku) + '</td><td>' + E(l.size || '—') + '</td><td>' + E(l.unit) + '</td><td class="right">' + U.num(l.qty) + '</td></tr>';
    }).join('');
    const shipments = db.deliveries.filter(d => d.documentId === doc.id && d.status !== 'cancelled');
    return '<article class="print-preview">' + (doc.status === 'cancelled' ? '<div class="print-watermark">CHỨNG TỪ ĐÃ HỦY</div>' : '') + '<p><strong>' + E(C.settings(db).organization) + '</strong><br>' + E(C.settings(db).warehouse) + (C.settings(db).address ? '<br>' + E(C.settings(db).address) : '') + (C.settings(db).phone ? '<br>Điện thoại: ' + E(C.settings(db).phone) : '') + '</p><h1>PHIẾU ' + (doc.type === 'in' ? 'NHẬP KHO' : 'XUẤT KHO') + E(suffix) + '</h1><div class="print-meta">Số phiếu: <strong>' + E(doc.number) + '</strong><br>Ngày: ' + U.fmt(doc.date) + '<br>' + (doc.type === 'in' ? 'Nhà cung cấp' : 'Cơ sở nhận') + ': ' + E(doc.partner) + '<br>Người giao: ' + E(doc.deliverer || '........................................') + '<br>Người nhận: ' + E(doc.receiver || '........................................') + (shipments.length ? '<br>Giao hàng: ' + shipments.map(d => E(d.id) + ' — ' + E(d.address) + ' — ' + E(d.status === 'delivered' ? 'Đã giao' : d.status === 'shipping' ? 'Đang giao' : 'Chờ giao')).join('; ') : '') + '</div><table><thead><tr><th>STT</th><th>Tên hàng hóa</th><th>SKU</th><th>Size</th><th>ĐVT</th><th>SL</th></tr></thead><tbody>' + rows + '</tbody></table><div class="print-meta"><strong>Tổng theo đơn vị: ' + Object.entries(units).map(([u, n]) => U.num(n) + ' ' + E(u)).join('; ') + '</strong><br>Ghi chú: ' + E(doc.note || '') + '</div><div class="print-signs"><div><strong>Người giao</strong><small>(Ký, ghi rõ họ tên)</small><p style="margin-top:70px">' + E(doc.deliverer || '') + '</p></div><div><strong>Người nhận</strong><small>(Ký, ghi rõ họ tên)</small><p style="margin-top:70px">' + E(doc.receiver || '') + '</p></div><div><strong>Thủ kho</strong><small>(Ký, ghi rõ họ tên)</small></div></div><p class="tiny muted">Số liệu được lấy từ chứng từ đã lưu trong KhoBAP.</p></article>';
  }
  function documentView(id) {
    const d = K.store.get().documents.find(d => d.id === id);
    C.fail(d, 'Không tìm thấy chứng từ.');
    U.modal('Chứng từ / ' + d.number, '<div class="form-footer">' + A('edit-document', 'Thông tin ký', id) + (d.type === 'out' ? A('edit-print-form', 'Chỉnh mẫu in', id) : '') + A('print-document', 'In A4', id, 'primary') + (d.type === 'out' && d.status === 'active' ? A('delivery-from-document', 'Tạo / Xem giao hàng', id) : '') + '</div><div class="legacy-preview-scroll">' + documentHTML(d) + '</div>');
    if (d.type === 'out') document.getElementById('modal').classList.add('wide-modal');
  }
  function editDocument(id) {
    const d = K.store.get().documents.find(d => d.id === id);
    C.fail(d, 'Không tìm thấy chứng từ.');
    form('document', 'Thông tin trên phiếu in', hidden('id', id) + field('Người giao', input('deliverer', d.deliverer, 'maxlength="150"')) + field('Người nhận', input('receiver', d.receiver, 'maxlength="150"')) + field('Ghi chú', textarea('note', d.note), true));
  }
  function status(id) {
    const d = K.store.get().deliveries.find(d => d.id === id);
    C.fail(d, 'Không tìm thấy giao hàng.');
    form('delivery-status', 'Cập nhật trạng thái giao hàng', hidden('id', id) + field('Trạng thái', '<select name="status">' + [['pending', 'Chờ giao'], ['shipping', 'Đang giao'], ['delivered', 'Đã giao'], ['cancelled', 'Đã hủy']].map(([v, l]) => U.option(v, l, d.status)).join('') + '</select>', true) + field('Ghi chú cập nhật', textarea('statusNote', ''), true));
  }
  function cancelMovement(id) {
    const m = K.store.get().movements.find(m => m.id === id);
    C.fail(m, 'Không tìm thấy phiếu.');
    const doc = K.store.get().documents.find(d => d.id === m.documentId), multi = doc && doc.lines.length > 1;
    form('cancel-movement', (multi ? 'Hủy món ' + m.sku + ' trên phiếu ' + doc.number : 'Hủy phiếu ' + m.id), hidden('id', id) + '<div class="field full"><div class="note warning">' + (multi ? 'Chỉ hủy món ' + E(m.sku) + ', số lượng ' + U.num(m.qty) + '. Các món khác trên phiếu được giữ lại. ' : '') + 'Tồn kho sẽ được tính lại. Phiếu có giao hàng còn hiệu lực hoặc việc hủy làm tồn âm sẽ bị chặn. Lịch sử phiếu được giữ lại.</div></div>' + field('Lý do hủy *', '<textarea name="reason" required maxlength="1000"></textarea>', true), '', multi ? 'Xác nhận hủy món' : 'Xác nhận hủy phiếu');
  }
  function debtHistory(id) {
    const db = K.store.get(),
      d = db.debts.find(d => d.id === id);
    C.fail(d, 'Không tìm thấy khoản nợ.');
    const rows = db.movements.filter(m => m.debtId === id);
    U.modal('Lịch sử trả nợ / ' + d.person, '<div class="form-body">' + (d.legacyFulfilledQty ? '<div class="note warning">Có ' + U.num(d.legacyFulfilledQty) + ' sản phẩm đã trả theo dữ liệu cũ, không có phiếu xuất đối chiếu. Số này được giữ riêng để bảo toàn lịch sử.</div>' : '') + U.table('debt-history', rows, [{
      label: 'Ngày',
      render: m => U.fmt(m.date)
    }, {
      label: 'SKU',
      render: m => E(m.sku)
    }, {
      label: 'SL',
      num: true,
      render: m => U.num(m.qty)
    }, {
      label: 'Trạng thái',
      render: m => U.badge(m.status)
    }, {
      label: 'Phiếu',
      render: m => A('view-document', 'Xem / In', m.documentId, 'small')
    }], {
      all: true
    }) + '</div>');
  }
  K.forms = {
    product,
    movement,
    movementData,
    addMovementLine,
    removeMovementLine,
    movementHint,
    debt,
    payDebt,
    delivery,
    branch,
    documentHTML,
    documentView,
    editDocument,
    status,
    cancelMovement,
    debtHistory
  };
})(globalThis.KhoBAP);
