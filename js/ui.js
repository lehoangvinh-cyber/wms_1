(function (K) {
  'use strict';

  const C = K.core;
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
  const num = n => Number(n || 0).toLocaleString('vi-VN');
  const fmt = value => C.validDate(value) ? value.slice(8, 10) + '/' + value.slice(5, 7) + '/' + value.slice(0, 4) : escape(value || '—');
  const labels = {
    ok: 'Đủ tồn',
    low: 'Sắp hết',
    out: 'Hết hàng',
    pending: 'Chờ xử lý',
    partial: 'Đã trả một phần',
    settled: 'Đã trả đủ',
    shipping: 'Đang giao',
    delivered: 'Đã giao',
    cancelled: 'Đã hủy',
    unmapped: 'Chưa gắn SKU',
    active: 'Còn hiệu lực'
  };
  const badge = (status, label) => '<span class="badge ' + escape(status) + '">' + escape(label || labels[status] || status) + '</span>';
  const action = (name, label, id, style) => {
    if (K.admin && !['close-modal', 'close-menu', 'confirm', 'dismiss-notice', 'logout', 'change-password'].includes(name) && !K.admin.can(K.admin.actionPermission(name))) return '';
    return '<button type="button" class="button ' + (style || '') + '" data-action="' + escape(name) + '"' + (id ? ' data-id="' + escape(id) + '"' : '') + '>' + escape(label) + '</button>';
  };
  function toast(message, error) {
    const el = document.createElement('div');
    el.className = 'toast' + (error ? ' error' : '');
    el.textContent = message;
    document.getElementById('toasts').appendChild(el);
    setTimeout(() => el.remove(), error ? 10000 : 5000);
  }
  function modal(title, html) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-content').innerHTML = html;
    const el = document.getElementById('modal');
    el.classList.remove('wide-modal');
    if (!el.open) el.showModal();
    const focus = el.querySelector('#modal-content input:not([type="hidden"]):not([readonly]),#modal-content select,#modal-content textarea,#modal-content button');
    if (focus) focus.focus({
      preventScroll: true
    });
  }
  function close() {
    document.getElementById('modal').close();
    document.getElementById('modal-content').innerHTML = '';
  }
  const option = (value, label, selected) => '<option value="' + escape(value) + '"' + (String(value) === String(selected) ? ' selected' : '') + '>' + escape(label) + '</option>';
  const match = (query, values) => !query || C.fold(values.join(' ')).includes(C.fold(query));
  const state = {
    tab: 'dashboard',
    filters: {},
    pages: {},
    sizes: {},
    pendingImport: null,
    pendingConfirm: null
  };
  function filters(tab) {
    if (!state.filters[tab]) state.filters[tab] = {
      q: '',
      status: '',
      category: '',
      branch: '',
      start: '',
      end: ''
    };
    return state.filters[tab];
  }
  function search(tab, placeholder) {
    return '<input class="search" type="search" aria-label="' + escape(placeholder || 'Tìm kiếm') + '" placeholder="' + escape(placeholder || 'Tìm mã, tên hàng…') + '" data-filter="q" data-tab="' + tab + '" value="' + escape(filters(tab).q) + '">';
  }
  function selectFilter(tab, key, items, first) {
    return '<select aria-label="' + escape(first) + '" data-filter="' + key + '" data-tab="' + tab + '">' + option('', first, filters(tab)[key]) + items.map(item => option(item.value == null ? item : item.value, item.label == null ? item : item.label, filters(tab)[key])).join('') + '</select>';
  }
  function dateFilters(tab) {
    const f = filters(tab);
    return '<label>Từ <input type="date" aria-label="Từ ngày" data-filter="start" data-tab="' + tab + '" value="' + escape(f.start) + '"></label><label>Đến <input type="date" aria-label="Đến ngày" data-filter="end" data-tab="' + tab + '" value="' + escape(f.end) + '"></label>';
  }
  function table(tab, rows, columns, config) {
    const opts = config || {},
      size = state.sizes[tab] || C.settings(K.store.get()).pageSize,
      total = rows.length;
    const pages = Math.max(1, Math.ceil(total / size));
    let page = Math.min(state.pages[tab] || 1, pages);
    state.pages[tab] = page;
    const view = opts.all ? rows : rows.slice((page - 1) * size, page * size);
    let html = '<div class="table-scroll"><table><thead><tr>' + columns.map(c => '<th' + (c.num ? ' class="num"' : '') + '>' + escape(c.label) + '</th>').join('') + '</tr></thead><tbody>';
    html += view.length ? view.map(row => '<tr>' + columns.map(c => '<td' + (c.num ? ' class="num"' : '') + '>' + c.render(row) + '</td>').join('') + '</tr>').join('') : '<tr><td colspan="' + columns.length + '"><div class="empty">' + escape(opts.empty || 'Không có dữ liệu phù hợp. Thử đổi bộ lọc hoặc thêm bản ghi mới.') + '</div></td></tr>';
    html += '</tbody></table></div>';
    if (!opts.all) html += '<div class="pagination"><span>' + num(total) + ' bản ghi · ' + (total ? num((page - 1) * size + 1) + '–' + num(Math.min(page * size, total)) : '0') + '</span><div class="actions"><label>Số dòng <select aria-label="Số dòng mỗi trang" data-page-size="' + tab + '">' + [10, 25, 50, 100].map(n => option(n, n, size)).join('') + '</select></label><button class="button small" data-page="' + (page - 1) + '" data-tab="' + tab + '" ' + (page === 1 ? 'disabled' : '') + '>← Trước</button><span>' + page + ' / ' + pages + '</span><button class="button small" data-page="' + (page + 1) + '" data-tab="' + tab + '" ' + (page === pages ? 'disabled' : '') + '>Sau →</button></div></div>';
    return html;
  }
  const heading = (title, description, buttons) => '<div class="page-head"><div><div class="eyebrow">QUẢN LÝ VẬN HÀNH</div><h1>' + escape(title) + '</h1><p class="subtitle">' + escape(description) + '</p></div><div class="actions">' + (buttons || '') + '</div></div>';
  const panel = (title, subtitle, body, extra) => '<section class="panel"><div class="panel-head"><div><h3>' + escape(title) + '</h3>' + (subtitle ? '<p>' + escape(subtitle) + '</p>' : '') + '</div>' + (extra || '') + '</div>' + body + '</section>';
  function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], {
      type: type || 'application/json;charset=utf-8'
    }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function csv(name, headers, rows) {
    const cell = value => {
      let s = String(value == null ? '' : value);
      if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    download(name, String.fromCharCode(0xFEFF) + [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
  }
  function confirm(title, message, callback) {
    state.pendingConfirm = callback;
    modal(title, '<div class="form-body"><p class="confirm-copy">' + escape(message) + '</p><div class="form-error" id="form-error" role="alert"></div></div><div class="form-footer">' + action('close-modal', 'Quay lại') + action('confirm', 'Xác nhận', '', 'primary') + '</div>');
  }
  const branchName = (db, id) => (db.branches.find(b => b.id === id) || {}).name || '—';
  function notices() {
    const items = K.store.notices;
    document.getElementById('notices').innerHTML = items.map((n, i) => '<div class="notice ' + (K.store.isBlocked() ? 'error' : '') + '"><p>' + escape(n) + '</p><button class="icon-button" data-action="dismiss-notice" data-id="' + i + '" aria-label="Ẩn thông báo">×</button></div>').join('');
  }
  K.ui = {
    escape,
    num,
    fmt,
    badge,
    action,
    toast,
    modal,
    close,
    option,
    match,
    state,
    filters,
    search,
    selectFilter,
    dateFilters,
    table,
    heading,
    panel,
    download,
    csv,
    confirm,
    branchName,
    notices
  };
})(globalThis.KhoBAP);
