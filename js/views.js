(function (K) {
  'use strict';

  const C = K.core,
    U = K.ui,
    E = U.escape,
    N = U.num,
    F = U.fmt,
    A = U.action;
  const names = {
    dashboard: 'Tổng quan',
    inventory: 'Danh mục & tồn kho',
    inbound: 'Nhập kho',
    outbound: 'Xuất kho',
    debts: 'Nợ đồng phục',
    deliveries: 'Giao hàng',
    documents: 'Chứng từ & in A4',
    branches: 'Danh mục cơ sở',
    reports: 'Báo cáo theo kỳ',
    backup: 'Sao lưu & phục hồi',
    admin: 'Quản trị',
    accounts: 'Tài khoản',
    login: 'Đăng nhập'
  };
  const categories = db => Array.from(new Set(db.products.map(p => p.category))).sort();
  const branchOptions = db => db.branches.map(b => ({
    value: b.id,
    label: b.name
  })).sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  const titleCell = (main, sub) => '<div class="cell-title">' + E(main) + '</div><div class="cell-sub">' + E(sub || '') + '</div>';
  const dateRange = (row, f) => (!f.start || row.date >= f.start) && (!f.end || row.date <= f.end);
  function data(tab, db) {
    db = db || K.store.get();
    const f = U.filters(tab),
      productMap = new Map(db.products.map(p => [p.sku, p])),
      docMap = new Map(db.documents.map(d => [d.id, d])),
      branchMap = new Map(db.branches.map(b => [b.id, b]));
    const branch = id => (branchMap.get(id) || {}).name || '';
    if (tab === 'inventory') return C.summary(db).filter(p => U.match(f.q, [p.sku, p.name, p.size, p.category, p.unit]) && (!f.category || p.category === f.category) && (f.status === 'archived' ? p.archived : !p.archived && (!f.status || p.status === f.status)));
    if (tab === 'inbound' || tab === 'outbound') return db.movements.filter(m => m.type === (tab === 'inbound' ? 'in' : 'out')).map(m => ({
      ...m,
      number: (docMap.get(m.documentId) || {}).number || m.id,
      product: productMap.get(m.sku)
    })).filter(m => U.match(f.q, [m.id, m.number, m.sku, m.product.name, m.partner, m.note, branch(m.branchId)]) && (!f.status || m.status === f.status) && (!f.branch || m.branchId === f.branch) && dateRange(m, f)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    if (tab === 'debts') {
      const progress = C.debtProgressMap(db);
      return db.debts.map(d => ({
        ...d,
        ...progress.get(d.id)
      })).filter(d => U.match(f.q, [d.id, d.sku, d.item, d.size, d.person, d.note, branch(d.branchId)]) && (!f.category || d.group === f.category) && (!f.branch || d.branchId === f.branch) && (!f.status || (f.status === 'unmapped' ? !d.sku : d.status === f.status))).sort((a, b) => (a.status === 'settled') - (b.status === 'settled') || a.date.localeCompare(b.date));
    }
    if (tab === 'deliveries') return db.deliveries.filter(d => U.match(f.q, [d.id, d.school, d.address, d.receiver, d.phone, d.backupPhone, d.system, d.uniform, d.note, (docMap.get(d.documentId) || {}).number]) && (!f.status || d.status === f.status) && (!f.branch || d.branchId === f.branch) && dateRange(d, f)).sort((a, b) => b.date.localeCompare(a.date) || C.text(b.createdAt).localeCompare(C.text(a.createdAt)));
    if (tab === 'documents') return db.documents.filter(d => U.match(f.q, [d.number, d.receiver, d.deliverer, d.partner, d.note, branch(d.branchId), ...d.lines.map(l => l.name + ' ' + l.sku)]) && (!f.status || d.status === f.status) && (!f.type || d.type === f.type) && (!f.branch || d.branchId === f.branch) && dateRange(d, f)).sort((a, b) => b.date.localeCompare(a.date) || C.text(b.createdAt).localeCompare(C.text(a.createdAt)));
    if (tab === 'branches') return db.branches.filter(b => U.match(f.q, [b.name, b.address, b.receiver, b.phone, b.system])).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    if (tab === 'reports') {
      if (!f.initialized) {
        f.start = C.date().slice(0, 7) + '-01';
        f.end = C.date();
        f.initialized = true;
      }
      if (!C.validDate(f.start) || !C.validDate(f.end) || f.start > f.end) return [];
      return C.report(db, f.start, f.end, f.category).filter(p => U.match(f.q, [p.sku, p.name, p.size, p.unit]));
    }
    return [];
  }
  function dashboard(db) {
    const sum = C.summary(db),
      live = sum.filter(p => !p.archived),
      low = live.filter(p => p.current <= p.minStock).sort((a, b) => a.current - b.current);
    const progress = C.debtProgressMap(db),
      debts = db.debts.map(d => ({
        ...d,
        ...progress.get(d.id)
      })).filter(d => d.remaining > 0);
    const shipping = db.deliveries.filter(d => ['pending', 'shipping'].includes(d.status));
    const stat = (label, value, note) => '<div class="stat"><div class="stat-label">' + E(label) + '</div><div class="stat-value">' + N(value) + '</div><div class="stat-note">' + E(note) + '</div></div>';
    let html = U.heading('Mỗi chuyển động, đều rõ ràng.', 'Theo dõi tồn kho, xử lý nợ và giao đồng phục tại một nơi.', A('new-in', '↙ Nhập kho') + A('new-out', '↗ Xuất kho', '', 'primary'));
    html += '<div class="stats">' + stat('Mã hàng đang sử dụng', live.length, db.branches.length + ' cơ sở trong danh mục') + stat('Mã hàng đủ tồn', live.filter(p => p.current > p.minStock).length, 'Theo ngưỡng cảnh báo từng sản phẩm') + stat('Khoản nợ chưa trả đủ', debts.length, debts.filter(d => !d.sku).length + ' khoản cần xác định SKU') + stat('Chuyến hàng chờ hoàn tất', shipping.length, db.deliveries.filter(d => d.status === 'delivered').length + ' chuyến đã giao') + '</div>';
    const units = {};
    sum.forEach(p => units[p.unit] = (units[p.unit] || 0) + p.current);
    html += U.panel('Tồn kho theo đơn vị', 'Tách riêng đơn vị tính để tránh cộng lẫn áo, bộ và cái.', '<div class="panel-body">' + (Object.entries(units).map(([unit, n]) => '<span class="unit-chip"><strong>' + N(n) + '</strong> ' + E(unit) + '</span>').join('') || '<p class="subtitle">Kho chưa có sản phẩm.</p>') + '</div>');
    html += '<div class="grid-two">' + U.panel('Cần bổ sung hàng', low.length + ' mã chạm ngưỡng cảnh báo', U.table('dash-stock', low.slice(0, 8), [{
      label: 'Sản phẩm',
      render: p => titleCell(p.name, p.sku)
    }, {
      label: 'Tồn',
      num: true,
      render: p => '<span class="stock ' + p.status + '">' + N(p.current) + '</span>'
    }, {
      label: 'Đơn vị',
      render: p => E(p.unit)
    }, {
      label: 'Trạng thái',
      render: p => U.badge(p.status)
    }], {
      all: true,
      empty: 'Tất cả mặt hàng đang ở mức tồn an toàn.'
    }), '<a href="#inventory" class="button text small">Xem kho →</a>');
    html += U.panel('Nợ đồng phục chờ trả', debts.length + ' khoản chưa trả đủ', U.table('dash-debt', debts.slice(0, 8), [{
      label: 'Người nhận',
      render: d => titleCell(d.person, U.branchName(db, d.branchId))
    }, {
      label: 'Đồng phục',
      render: d => titleCell(d.item, d.sku || 'Cần gắn SKU')
    }, {
      label: 'Còn nợ',
      num: true,
      render: d => N(d.remaining)
    }, {
      label: '',
      render: d => A(d.sku ? 'pay-debt' : 'edit-debt', d.sku ? 'Trả nợ' : 'Gắn SKU', d.id, 'small')
    }], {
      all: true,
      empty: 'Không có khoản nợ chờ trả.'
    }), '<a href="#debts" class="button text small">Quản lý nợ →</a>') + '</div>';
    return html;
  }
  function inventory(db) {
    const tab = 'inventory',
      rows = data(tab, db);
    return U.heading(names[tab], 'SKU là mã duy nhất; mỗi size được quản lý như một mặt hàng.', A('export-csv', 'Xuất CSV', tab) + A('new-product', '+ Thêm mặt hàng', '', 'primary')) + '<div class="filters">' + U.search(tab, 'Tìm SKU, tên hàng, size…') + U.selectFilter(tab, 'category', categories(db), 'Tất cả nhóm hàng') + U.selectFilter(tab, 'status', [{
      value: 'ok',
      label: 'Đủ tồn'
    }, {
      value: 'low',
      label: 'Sắp hết'
    }, {
      value: 'out',
      label: 'Hết hàng'
    }, {
      value: 'archived',
      label: 'Ngừng sử dụng'
    }], 'Tất cả trạng thái') + '</div><section class="panel">' + U.table(tab, rows, [{
      label: 'Mã / Sản phẩm',
      render: p => titleCell(p.name, p.sku)
    }, {
      label: 'Nhóm / Size',
      render: p => titleCell(p.category, p.size ? 'Size ' + p.size : 'Không phân size')
    }, {
      label: 'ĐVT',
      render: p => E(p.unit)
    }, {
      label: 'Tồn đầu',
      num: true,
      render: p => N(p.opening)
    }, {
      label: 'Nhập',
      num: true,
      render: p => N(p.totalIn)
    }, {
      label: 'Xuất',
      num: true,
      render: p => N(p.totalOut)
    }, {
      label: 'Tồn hiện tại',
      num: true,
      render: p => '<span class="stock ' + p.status + '">' + N(p.current) + '</span>'
    }, {
      label: 'Trạng thái',
      render: p => p.archived ? U.badge('cancelled', 'Ngừng sử dụng') : U.badge(p.status)
    }, {
      label: 'Thao tác',
      render: p => '<div class="row-actions">' + A('edit-product', 'Sửa', p.sku) + A('archive-product', p.archived ? 'Mở lại' : 'Ngừng dùng', p.sku) + '</div>'
    }]) + '</section>';
  }
  function movements(db, tab) {
    const incoming = tab === 'inbound',
      rows = data(tab, db);
    return U.heading(names[tab], incoming ? 'Ghi nhận hàng vào kho và lưu lại chứng từ.' : 'Xuất theo SKU; tồn kho và khoản nợ được kiểm tra trước khi lưu.', A('export-csv', 'Xuất CSV', tab) + A(incoming ? 'new-in' : 'new-out', incoming ? '+ Tạo phiếu nhập' : '+ Tạo phiếu xuất', '', 'primary')) + '<div class="filters">' + U.search(tab, 'Tìm mã phiếu, SKU, đối tác…') + U.selectFilter(tab, 'status', [{
      value: 'active',
      label: 'Còn hiệu lực'
    }, {
      value: 'cancelled',
      label: 'Đã hủy'
    }], 'Tất cả trạng thái') + (!incoming ? U.selectFilter(tab, 'branch', branchOptions(db), 'Tất cả cơ sở') : '') + U.dateFilters(tab) + '</div><section class="panel">' + U.table(tab, rows, [{
      label: 'Ngày / Mã phiếu',
      render: m => titleCell(F(m.date), m.number)
    }, {
      label: 'Sản phẩm',
      render: m => titleCell(m.product.name, m.sku)
    }, {
      label: 'SL / ĐVT',
      num: true,
      render: m => '<strong>' + N(m.qty) + '</strong><div class="cell-sub">' + E(m.product.unit) + '</div>'
    }, {
      label: incoming ? 'Nhà cung cấp' : 'Cơ sở nhận',
      render: m => titleCell(m.partner, m.debtId ? 'Trả nợ ' + m.debtId : m.note)
    }, {
      label: 'Trạng thái',
      render: m => U.badge(m.status, m.status === 'active' ? 'Đã ghi kho' : null)
    }, {
      label: 'Thao tác',
      render: m => '<div class="row-actions">' + A('view-document', 'Xem / In', m.documentId) + (m.status === 'active' ? A('cancel-movement', (db.documents.find(d => d.id === m.documentId) || {lines: []}).lines.length > 1 ? 'Hủy món' : 'Hủy phiếu', m.id, 'danger') : '') + '</div>'
    }]) + '</section>';
  }
  function debts(db) {
    const tab = 'debts',
      rows = data(tab, db),
      unmapped = db.debts.filter(d => !d.sku && C.debtProgress(db, d).remaining > 0).length;
    return U.heading(names[tab], 'Trả một phần hoặc toàn bộ; phiếu xuất được liên kết với đúng khoản nợ.', A('export-csv', 'Xuất CSV', tab) + A('new-debt', '+ Ghi nhận nợ', '', 'primary')) + (unmapped ? '<div class="note warning">Có ' + unmapped + ' khoản chưa xác định SKU. Chọn “Sửa / Gắn SKU” để đối chiếu trước khi trả nợ.</div>' : '') + '<div class="filters">' + U.search(tab, 'Tìm người nhận, SKU, tên hàng…') + U.selectFilter(tab, 'category', categories(db), 'Tất cả nhóm hàng') + U.selectFilter(tab, 'branch', branchOptions(db), 'Tất cả cơ sở') + U.selectFilter(tab, 'status', [{
      value: 'pending',
      label: 'Chưa trả'
    }, {
      value: 'partial',
      label: 'Đã trả một phần'
    }, {
      value: 'settled',
      label: 'Đã trả đủ'
    }, {
      value: 'unmapped',
      label: 'Chưa gắn SKU'
    }], 'Tất cả trạng thái') + '</div><section class="panel">' + U.table(tab, rows, [{
      label: 'Người nhận / Cơ sở',
      render: d => titleCell(d.person, U.branchName(db, d.branchId))
    }, {
      label: 'Sản phẩm / SKU',
      render: d => titleCell(d.item, d.sku || 'Chưa gắn SKU')
    }, {
      label: 'Size',
      render: d => E(d.size || '—')
    }, {
      label: 'Ngày ghi nợ',
      render: d => F(d.date)
    }, {
      label: 'Nợ / Đã trả / Còn',
      num: true,
      render: d => '<strong>' + N(d.qty) + ' / ' + N(d.fulfilled) + ' / ' + N(d.remaining) + '</strong>' + (d.legacyFulfilledQty ? '<div class="cell-sub">' + N(d.legacyFulfilledQty) + ' đã trả theo dữ liệu cũ</div>' : '')
    }, {
      label: 'Trạng thái',
      render: d => U.badge(d.sku ? d.status : 'unmapped')
    }, {
      label: 'Thao tác',
      render: d => '<div class="row-actions">' + (d.remaining > 0 && d.sku ? A('pay-debt', 'Trả nợ', d.id) : '') + A('edit-debt', 'Sửa / Gắn SKU', d.id) + A('debt-history', 'Lịch sử', d.id) + '</div>'
    }]) + '</section>';
  }
  function deliveries(db) {
    const tab = 'deliveries',
      rows = data(tab, db);
    return U.heading(names[tab], 'Liên kết chuyến giao với phiếu xuất; theo dõi người nhận và thời điểm hoàn tất.', A('export-csv', 'Xuất CSV', tab) + A('new-delivery', '+ Tạo giao hàng', '', 'primary')) + '<div class="filters">' + U.search(tab, 'Tìm cơ sở, người nhận, điện thoại, phiếu xuất…') + U.selectFilter(tab, 'branch', branchOptions(db), 'Tất cả cơ sở') + U.selectFilter(tab, 'status', [{
      value: 'pending',
      label: 'Chờ giao'
    }, {
      value: 'shipping',
      label: 'Đang giao'
    }, {
      value: 'delivered',
      label: 'Đã giao'
    }, {
      value: 'cancelled',
      label: 'Đã hủy'
    }], 'Tất cả trạng thái') + U.dateFilters(tab) + '</div><section class="panel">' + U.table(tab, rows, [{
      label: 'Cơ sở / Ngày giao',
      render: d => titleCell(d.school, F(d.date))
    }, {
      label: 'Địa chỉ / Người nhận',
      render: d => titleCell(d.address, d.receiver + ' · ' + d.phone) + (d.backupPhone ? '<div class="cell-sub">Dự phòng: ' + E(d.backupPhone) + '</div>' : '')
    }, {
      label: 'Hệ thống / Đồng phục',
      render: d => titleCell(d.system || '—', d.uniform || d.note)
    }, {
      label: 'Phiếu xuất',
      render: d => d.documentId ? A('view-document', (db.documents.find(x => x.id === d.documentId) || {}).number || 'Xem phiếu', d.documentId, 'text small') : U.badge('unmapped', 'Chưa liên kết')
    }, {
      label: 'Trạng thái',
      render: d => U.badge(d.status, d.status === 'pending' ? 'Chờ giao' : null) + (d.deliveredAt ? '<div class="cell-sub">' + E(new Date(d.deliveredAt).toLocaleString('vi-VN')) + '</div>' : '')
    }, {
      label: 'Thao tác',
      render: d => '<div class="row-actions">' + A('edit-delivery', 'Sửa', d.id) + (d.status !== 'cancelled' ? A('delivery-status', 'Trạng thái', d.id) : A('delivery-status', 'Mở lại', d.id)) + '</div>'
    }]) + '</section>';
  }
  function documents(db) {
    const tab = 'documents',
      rows = data(tab, db);
    return U.heading(names[tab], 'Hai mẫu phiếu xuất A4 theo mẫu cũ; phiếu đã lưu lấy đúng số liệu xuất kho.', A('open-print-staff', 'Phiếu xuất Nhân viên (A4)') + A('open-print-student', 'Phiếu xuất Học sinh (A4)') + A('new-out', '+ Tạo phiếu xuất', '', 'primary')) + '<div class="filters">' + U.search(tab, 'Tìm số phiếu, SKU, người nhận…') + U.selectFilter(tab, 'type', [{
      value: 'in',
      label: 'Phiếu nhập'
    }, {
      value: 'out',
      label: 'Phiếu xuất'
    }], 'Tất cả loại phiếu') + U.selectFilter(tab, 'branch', branchOptions(db), 'Tất cả cơ sở') + U.selectFilter(tab, 'status', [{
      value: 'active',
      label: 'Còn hiệu lực'
    }, {
      value: 'cancelled',
      label: 'Đã hủy'
    }], 'Tất cả trạng thái') + U.dateFilters(tab) + '</div><section class="panel">' + U.table(tab, rows, [{
      label: 'Số phiếu / Ngày',
      render: d => titleCell(d.number, F(d.date))
    }, {
      label: 'Loại',
      render: d => U.badge(d.type === 'in' ? 'ok' : 'shipping', d.type === 'in' ? 'Nhập kho' : 'Xuất kho')
    }, {
      label: 'Đối tác / Người nhận',
      render: d => titleCell(d.partner, d.receiver || 'Chưa điền người nhận')
    }, {
      label: 'Nội dung',
      render: d => d.lines.map(l => E(l.sku) + ' × ' + N(l.qty)).join('<br>')
    }, {
      label: 'Trạng thái',
      render: d => U.badge(d.status)
    }, {
      label: 'Thao tác',
      render: d => '<div class="row-actions">' + A('view-document', 'Xem / In A4', d.id) + A('edit-document', 'Thông tin ký', d.id) + (d.type === 'out' && d.status === 'active' ? A('delivery-from-document', 'Giao hàng', d.id) : '') + '</div>'
    }]) + '</section>';
  }
  function branches(db) {
    const tab = 'branches';
    return U.heading(names[tab], 'Một mã cơ sở dùng chung cho nợ, xuất kho và giao hàng. Xuất CSV gồm tất cả các trang theo tìm kiếm hiện tại.', A('export-csv', 'Xuất CSV', tab) + A('new-branch', '+ Thêm cơ sở', '', 'primary')) + '<div class="filters">' + U.search(tab, 'Tìm tên, địa chỉ, người liên hệ…') + '</div><section class="panel">' + U.table(tab, data(tab, db), [{
      label: 'Cơ sở',
      render: b => titleCell(b.name, b.system)
    }, {
      label: 'Địa chỉ',
      render: b => E(b.address || '—')
    }, {
      label: 'Liên hệ',
      render: b => titleCell(b.receiver || '—', b.phone)
    }, {
      label: 'Thao tác',
      render: b => A('edit-branch', 'Sửa', b.id, 'small')
    }]) + '</section>';
  }
  function reports(db) {
    const tab = 'reports',
      rows = data(tab, db),
      f = U.filters(tab),
      valid = C.validDate(f.start) && C.validDate(f.end) && f.start <= f.end;
    let html = U.heading(names[tab], 'Tồn đầu kỳ + nhập trong kỳ − xuất trong kỳ = tồn cuối kỳ.', A('export-csv', 'Xuất báo cáo CSV', tab) + A('print-report', 'In A4', '', 'primary'));
    html += '<div class="filters">' + U.search(tab, 'Tìm SKU hoặc tên sản phẩm…') + U.dateFilters(tab) + U.selectFilter(tab, 'category', categories(db), 'Tất cả nhóm hàng') + '</div>';
    if (!valid) return html + '<div class="note error">Chọn đủ hai ngày hợp lệ; ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</div>';
    html += '<div class="note">Kỳ ' + F(f.start) + ' – ' + F(f.end) + '. Chỉ tính phiếu còn hiệu lực; tồn đầu kỳ gồm tồn ban đầu và các giao dịch trước ngày bắt đầu.</div>';
    const units = {};
    rows.forEach(r => {
      if (!units[r.unit]) units[r.unit] = {
        opening: 0,
        in: 0,
        out: 0,
        closing: 0
      };
      const u = units[r.unit];
      u.opening += r.periodOpening;
      u.in += r.totalIn;
      u.out += r.totalOut;
      u.closing += r.closing;
    });
    html += U.panel('Tổng hợp theo đơn vị tính', 'Số liệu theo bộ lọc hiện tại, trên toàn bộ các trang.', U.table('report-units', Object.entries(units), [{
      label: 'Đơn vị',
      render: r => E(r[0])
    }, {
      label: 'Đầu kỳ',
      num: true,
      render: r => N(r[1].opening)
    }, {
      label: 'Nhập',
      num: true,
      render: r => N(r[1].in)
    }, {
      label: 'Xuất',
      num: true,
      render: r => N(r[1].out)
    }, {
      label: 'Cuối kỳ',
      num: true,
      render: r => '<strong>' + N(r[1].closing) + '</strong>'
    }], {
      all: true
    }));
    html += '<section class="panel">' + U.table(tab, rows, reportColumns()) + '</section>';
    return html;
  }
  function reportColumns() {
    return [{
      label: 'Sản phẩm / SKU',
      render: p => titleCell(p.name, p.sku)
    }, {
      label: 'Nhóm',
      render: p => E(p.category)
    }, {
      label: 'ĐVT',
      render: p => E(p.unit)
    }, {
      label: 'Tồn đầu kỳ',
      num: true,
      render: p => N(p.periodOpening)
    }, {
      label: 'Nhập trong kỳ',
      num: true,
      render: p => N(p.totalIn)
    }, {
      label: 'Xuất trong kỳ',
      num: true,
      render: p => N(p.totalOut)
    }, {
      label: 'Tồn cuối kỳ',
      num: true,
      render: p => '<strong>' + N(p.closing) + '</strong>'
    }];
  }
  function backup(db) {
    const stats = [['Sản phẩm', db.products.length], ['Giao dịch kho', db.movements.length], ['Khoản nợ', db.debts.length], ['Giao hàng', db.deliveries.length], ['Chứng từ', db.documents.length], ['Cơ sở', db.branches.length]];
    let html = U.heading(names.backup, 'Sao lưu toàn bộ dữ liệu, liên kết và phiếu đang lưu nháp.', '');
    if (K.cloud) html += '<div class="note">Phục hồi sẽ thay thế dữ liệu kho dùng chung trên mọi máy. Tài khoản và nhật ký máy chủ được giữ riêng. Tài khoản cũ trong tệp sẽ không được tải lên.</div>';
    else if (K.admin.configured()) html += '<div class="note">Bản sao lưu gồm cấu hình và tài khoản. Khi phục hồi hoặc xóa kho trên trình duyệt đã thiết lập tài khoản, hệ thống giữ các tài khoản hiện tại để bảo toàn quyền truy cập.</div>';
    html += '<div class="grid-two equal">' + U.panel('Sao lưu đầy đủ', 'Tệp JSON dùng để phục hồi trên máy hoặc trình duyệt khác.', '<div class="panel-body"><p class="text-block">Bản sao lưu bao gồm kho, cơ sở, nợ, giao hàng, chứng từ, nhật ký và bản nháp. CSV dành cho đối chiếu số liệu.</p><div class="backup-meta">' + stats.map(([label, n]) => '<div><strong>' + N(n) + '</strong>' + E(label) + '</div>').join('') + '</div><div class="actions">' + A('backup', '↓ Tải bản sao lưu JSON', '', 'primary') + (K.cloud ? '' : A('raw-backup', 'Tải dữ liệu thô')) + '</div><p class="text-block spaced">Phiên bản dữ liệu: 3 · Lần cập nhật: ' + E(db.updatedAt ? new Date(db.updatedAt).toLocaleString('vi-VN') : 'Chưa lưu') + '<br>Lần chỉnh sửa: ' + N(db.revision) + '</p></div>');
    html += U.panel('Phục hồi từ tệp', 'Kiểm tra dữ liệu và xem trước số lượng trước khi thay thế.', '<div class="panel-body"><div class="note warning">Phục hồi sẽ thay thế dữ liệu hiện tại. Ứng dụng tải một bản sao lưu hiện tại trước khi áp dụng.</div><label class="file-drop">Chọn bản sao lưu JSON (tối đa 20 MB)<input id="restore-file" type="file" accept=".json,application/json"></label><div id="restore-preview"><p class="subtitle">Chấp nhận bản sao lưu v3 và dữ liệu JSON theo cấu trúc bản cũ.</p></div></div>') + '</div>';
    if (!K.cloud) html += U.panel('Bảo trì dữ liệu', 'Các thao tác này cần xác nhận.', '<div class="panel-body"><div class="actions">' + A('reset-empty', 'Bắt đầu với kho trống', '', 'danger') + A('restore-demo', 'Nạp lại dữ liệu mẫu') + '</div><p class="text-block spaced">Dữ liệu cũ được giữ ở các khóa lưu trữ cũ. Nếu chuyển file sang địa chỉ khác, trình duyệt có thể không dùng chung vùng lưu; xem hướng dẫn đi kèm để chuyển dữ liệu.</p></div>');
    html += U.panel('Nhật ký gần đây', 'Lưu tối đa 5.000 thao tác trong bản sao lưu.', U.table('audit', db.audit.slice().reverse(), [{
      label: 'Thời điểm',
      render: r => E(new Date(r.at).toLocaleString('vi-VN'))
    }, {
      label: 'Thao tác',
      render: r => E(r.action)
    }]));
    return html;
  }
  function render() {
    const db = K.store.get(),
      tab = U.state.tab;
    K.adminUI.apply();
    if (K.admin.configured() && !K.admin.current()) {
      document.getElementById('header-title').textContent = 'Đăng nhập';
      document.getElementById('main').innerHTML = K.adminUI.loginView();
      U.notices();
      return;
    }
    document.getElementById('header-title').textContent = names[tab] || names.dashboard;
    document.querySelectorAll('[data-nav]').forEach(a => {
      a.classList.toggle('active', a.dataset.nav === tab);
      if (a.dataset.nav === tab) a.setAttribute('aria-current', 'page');else a.removeAttribute('aria-current');
    });
    document.getElementById('save-state').textContent = K.store.isBlocked() ? '● Đang khóa ghi' : (K.cloud ? '● Kho chung · v' : '● Dữ liệu cục bộ · v') + db.revision;
    document.getElementById('save-state').classList.toggle('error', K.store.isBlocked());
    const handlers = {
      dashboard,
      inventory,
      inbound: db => movements(db, 'inbound'),
      outbound: db => movements(db, 'outbound'),
      debts,
      deliveries,
      documents,
      branches,
      reports,
      backup,
      accounts: K.adminUI.accountsView,
      login: K.adminUI.loginView,
      admin: K.adminUI.view
    };
    document.getElementById('main').innerHTML = K.admin.can('view:' + tab) ? (handlers[tab] || dashboard)(db) : U.heading('Không có quyền truy cập', 'Tài khoản hiện tại không được mở mục này.', '<a href="#dashboard" class="button primary">Về tổng quan</a>');
    U.notices();
  }
  K.views = {
    names,
    data,
    render,
    reportColumns,
    titleCell,
    categories
  };
})(globalThis.KhoBAP);
