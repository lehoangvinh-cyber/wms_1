(function (K) {
  'use strict';

  const C = K.core,
    U = K.ui,
    S = K.store,
    V = K.views,
    F = K.forms;
  let searchTimer;
  function error(error) {
    const box = document.getElementById('form-error') || document.getElementById('settings-error');
    if (box) {
      box.textContent = error.message || String(error);
      box.scrollIntoView({
        block: 'nearest'
      });
    } else U.toast(error.message || String(error), true);
  }
  function saved(message) {
    U.close();
    V.render();
    U.toast(message);
  }
  function backup(raw) {
    K.admin.require('admin');
    const value = raw ? S.rawBackup() : S.backup();
    U.download('KhoBAP-' + (raw ? 'du-lieu-tho-' : 'sao-luu-') + C.date() + '-' + Date.now() + '.json', JSON.stringify(value, null, 2));
  }
  function exportCSV(tab) {
    K.admin.require('view:' + tab);
    const db = S.get(),
      rows = V.data(tab),
      day = C.date();
    let headers, values;
    if (tab === 'inventory') {
      headers = ['SKU', 'Tên hàng', 'Nhóm', 'Size', 'ĐVT', 'Tồn ban đầu', 'Nhập', 'Xuất', 'Tồn hiện tại', 'Ngưỡng cảnh báo', 'Ngừng dùng'];
      values = rows.map(p => [p.sku, p.name, p.category, p.size, p.unit, p.opening, p.totalIn, p.totalOut, p.current, p.minStock, p.archived ? 'Có' : 'Không']);
    } else if (tab === 'inbound' || tab === 'outbound') {
      headers = ['Số phiếu', 'Ngày', 'SKU', 'Tên hàng', 'Số lượng', 'ĐVT', 'Đối tác', 'Ghi chú', 'Trạng thái', 'Mã nợ', 'Mã chứng từ'];
      values = rows.map(m => [m.number, m.date, m.sku, m.product.name, m.qty, m.product.unit, m.partner, m.note, m.status, m.debtId, m.documentId]);
    } else if (tab === 'debts') {
      headers = ['Mã nợ', 'Cơ sở', 'Người nhận', 'Ngày', 'SKU', 'Tên hàng', 'Size', 'Tổng nợ', 'Đã trả', 'Còn nợ', 'Trạng thái', 'Ghi chú'];
      values = rows.map(d => [d.id, U.branchName(db, d.branchId), d.person, d.date, d.sku, d.item, d.size, d.qty, d.fulfilled, d.remaining, d.status, d.note]);
    } else if (tab === 'deliveries') {
      headers = ['Mã giao hàng', 'Hệ thống', 'Cơ sở', 'Ngày giao', 'Địa chỉ', 'Người nhận', 'Điện thoại', 'Điện thoại dự phòng', 'Đồng phục', 'Ghi chú', 'Trạng thái', 'Chứng từ', 'Hoàn tất lúc'];
      values = rows.map(d => [d.id, d.system, d.school, d.date, d.address, d.receiver, d.phone, d.backupPhone, d.uniform, d.note, d.status, d.documentId, d.deliveredAt]);
    } else if (tab === 'branches') {
      headers = ['Mã cơ sở', 'Tên cơ sở', 'Hệ thống', 'Địa chỉ', 'Người nhận / liên hệ', 'Điện thoại', 'Điện thoại dự phòng'];
      values = rows.map(b => [b.id, b.name, b.system, b.address, b.receiver, b.phone, b.backupPhone]);
    } else if (tab === 'reports') {
      const f = U.filters(tab);
      C.fail(C.validDate(f.start) && C.validDate(f.end) && f.start <= f.end, 'Khoảng ngày báo cáo không hợp lệ.');
      headers = ['SKU', 'Tên hàng', 'Nhóm', 'Size', 'ĐVT', 'Từ ngày', 'Đến ngày', 'Tồn đầu kỳ', 'Nhập trong kỳ', 'Xuất trong kỳ', 'Tồn cuối kỳ'];
      values = rows.map(p => [p.sku, p.name, p.category, p.size, p.unit, f.start, f.end, p.periodOpening, p.totalIn, p.totalOut, p.closing]);
    } else return;
    U.csv('KhoBAP-' + tab + '-' + day + '.csv', headers, values);
    U.toast('Đã xuất ' + rows.length + ' dòng theo bộ lọc hiện tại, gồm tất cả các trang.');
  }
  function printDocument(id) {
    K.admin.require('view:documents');
    const doc = S.get().documents.find(d => d.id === id);
    C.fail(doc, 'Không tìm thấy chứng từ.');
    if (doc.type === 'out') K.printForms.assertPrintable(K.printForms.fromDocument(doc));
    document.getElementById('print-area').innerHTML = F.documentHTML(doc);
    window.print();
  }
  function printReport() {
    K.admin.require('view:reports');
    const f = U.filters('reports');
    C.fail(C.validDate(f.start) && C.validDate(f.end) && f.start <= f.end, 'Khoảng ngày báo cáo không hợp lệ.');
    const rows = V.data('reports');
    document.getElementById('print-area').innerHTML = '<article class="print-preview"><h1>BÁO CÁO NHẬP — XUẤT — TỒN</h1><p>Kỳ ' + U.fmt(f.start) + ' – ' + U.fmt(f.end) + '</p><p>Nhóm: ' + U.escape(f.category || 'Tất cả') + ' · Tìm kiếm: ' + U.escape(f.q || 'Không lọc') + '</p>' + U.table('print-report', rows, V.reportColumns(), {
      all: true
    }) + '<p class="spaced">Chỉ gồm phiếu còn hiệu lực. Đơn vị tính được thể hiện riêng theo từng dòng.</p></article>';
    window.print();
  }
  function importConfirm() {
    const data = U.state.pendingImport;
    C.fail(data, 'Chưa chọn bản sao lưu hợp lệ.');
    U.confirm('Phục hồi dữ liệu', 'Thay thế dữ liệu hiện tại bằng ' + data.products.length + ' sản phẩm, ' + data.movements.length + ' giao dịch, ' + data.debts.length + ' khoản nợ và ' + data.deliveries.length + ' giao hàng? Một bản sao lưu hiện tại sẽ được tải trước khi áp dụng.', () => {
      backup(S.isBlocked());
      S.restore(data);
      U.state.pendingImport = null;
      S.notices.length = 0;
      S.notices.push('Đã phục hồi dữ liệu. Hãy kiểm tra tồn kho và các chứng từ quan trọng.');
      V.render();
      U.toast('Phục hồi thành công.');
    });
  }
  const actions = {
    'open-print-staff': () => K.printForms.open('staff'),
    'open-print-student': () => K.printForms.open('student'),
    'edit-print-form': id => { const doc=S.get().documents.find(d=>d.id===id); C.fail(doc,'Không tìm thấy phiếu xuất.'); K.printForms.open(K.printForms.fromDocument(doc).kind,id); },
    'preview-print-form': () => K.printForms.refresh(),
    'add-print-row': () => K.printForms.addRow(),
    'remove-print-row': index => K.printForms.removeRow(index),
    'print-old-form': () => K.printForms.printCurrent(),
    'new-user': () => K.adminUI.userForm(),
    'create-account': () => K.adminUI.userForm(),
    'edit-user': id => K.adminUI.userForm(id),
    'toggle-user': id => {
      K.admin.toggle(id);
      V.render();
      U.toast('Đã cập nhật trạng thái tài khoản.');
    },
    'change-password': () => K.adminUI.passwordForm(),
    'logout': () => {
      K.admin.logout();
      U.close();
      V.render();
      document.getElementById('print-area').innerHTML = '';
      U.toast('Đã đăng xuất.');
    },
    'export-audit': () => K.adminUI.exportAudit(),
    'reset-settings': () => U.confirm('Đặt lại cấu hình', 'Khôi phục font Arial, cỡ 15 và các mặc định của ứng dụng? Tài khoản và dữ liệu kho được giữ nguyên.', () => {
      S.transact('Đặt lại cấu hình mặc định', db => {
        db.settings = {
          ...C.DEFAULT_SETTINGS
        };
      }, 'admin');
      U.state.sizes = {};
      U.state.pages = {};
      V.render();
      U.toast('Đã đặt lại cấu hình.');
    }),
    'close-menu': () => {
      document.body.classList.remove('menu-open');
      document.getElementById('menu-button').setAttribute('aria-expanded', 'false');
    },
    'close-modal': () => {
      U.state.pendingConfirm = null;
      U.close();
    },
    'new-product': () => F.product(),
    'edit-product': id => F.product(id),
    'archive-product': id => {
      const p = S.get().products.find(p => p.sku === id);
      C.fail(p, 'Không tìm thấy mặt hàng.');
      U.confirm(p.archived ? 'Mở lại sản phẩm' : 'Ngừng sử dụng sản phẩm', (p.archived ? 'Cho phép tạo phiếu mới với ' : 'Ngừng tạo phiếu mới với ') + p.sku + '? Lịch sử và số liệu tồn vẫn được giữ.', () => {
        S.transact('Đổi trạng thái sản phẩm ' + id, db => C.archiveProduct(db, id));
        V.render();
        U.toast('Đã cập nhật trạng thái sản phẩm.');
      });
    },
    'new-in': () => F.movement('in'),
    'new-out': () => F.movement('out'),
    'add-movement-line': () => F.addMovementLine(),
    'remove-movement-line': id => F.removeMovementLine(id),
    'new-debt': () => F.debt(),
    'edit-debt': id => F.debt(id),
    'pay-debt': id => F.payDebt(id),
    'debt-history': id => F.debtHistory(id),
    'delete-debt': id => U.confirm('Xóa khoản nợ nhập nhầm', 'Chỉ xóa được khoản chưa trả và chưa có phiếu kho liên kết. Xác nhận xóa khoản này?', () => {
      S.transact('Xóa khoản nợ nhập nhầm ' + id, db => {
        const d = db.debts.find(d => d.id === id);
        C.fail(d && !d.legacyFulfilledQty && !db.movements.some(m => m.debtId === id), 'Khoản nợ có lịch sử trả hàng nên cần được giữ lại.');
        db.debts = db.debts.filter(d => d.id !== id);
      });
      V.render();
      U.toast('Đã xóa khoản nợ nhập nhầm.');
    }),
    'new-delivery': () => F.delivery(),
    'edit-delivery': id => F.delivery(id),
    'delivery-status': id => F.status(id),
    'delivery-from-document': id => {
      const found = S.get().deliveries.find(d => d.documentId === id && d.status !== 'cancelled');
      if (found) F.delivery(found.id);else F.delivery('', id);
    },
    'view-document': id => F.documentView(id),
    'edit-document': id => F.editDocument(id),
    'print-document': id => printDocument(id),
    'cancel-movement': id => F.cancelMovement(id),
    'new-branch': () => F.branch(),
    'edit-branch': id => F.branch(id),
    'export-csv': tab => exportCSV(tab),
    'print-report': () => printReport(),
    'backup': () => {
      C.fail(!S.isBlocked(), 'Dữ liệu đang bị khóa do lỗi. Hãy tải dữ liệu thô để bảo toàn bản hiện tại.');
      backup(false);
      U.toast('Đã tạo bản sao lưu JSON đầy đủ.');
    },
    'raw-backup': () => {
      backup(true);
      U.toast('Đã tạo tệp dữ liệu thô.');
    },
    'apply-import': () => importConfirm(),
    'reset-empty': () => U.confirm('Bắt đầu với kho trống', 'Toàn bộ sản phẩm, phiếu kho, nợ, giao hàng và chứng từ trong bản mới sẽ được thay bằng kho trống. Một bản sao lưu hiện tại sẽ được tải trước. Dữ liệu ở các khóa bản cũ được giữ nguyên.', () => {
      backup(S.isBlocked());
      const next = C.empty();
      next.settings = C.copy(C.settings(S.get()));
      S.restore(next);
      S.notices.length = 0;
      V.render();
      U.toast('Đã bắt đầu với kho trống.');
    }),
    'restore-demo': () => U.confirm('Nạp dữ liệu mẫu', 'Thay thế dữ liệu hiện tại bằng danh mục và dữ liệu mẫu của source ban đầu? Một bản sao lưu hiện tại sẽ được tải trước.', () => {
      const data = S.migrate(C.copy(K.seed));
      data.settings = C.copy(C.settings(S.get()));
      data.meta.demo = true;
      backup(S.isBlocked());
      S.restore(data);
      S.notices.length = 0;
      S.notices.push('Đang dùng dữ liệu mẫu.');
      V.render();
      U.toast('Đã nạp dữ liệu mẫu.');
    }),
    'dismiss-notice': id => {
      S.notices.splice(Number(id), 1);
      U.notices();
    },
    'confirm': () => {
      const cb = U.state.pendingConfirm;
      C.fail(cb, 'Thao tác xác nhận đã hết hạn.');
      cb();
      U.state.pendingConfirm = null;
      U.close();
    },
    'save-draft': () => {
      const form = document.querySelector('#modal form');
      C.fail(form && form.dataset.form === 'movement', 'Không tìm thấy phiếu đang soạn.');
      const raw = F.movementData(form);
      S.transact('Lưu nháp phiếu ' + raw.type, db => {
        db.drafts[raw.type] = raw;
      });
      U.toast('Đã lưu nháp; bạn có thể đóng trang và tiếp tục sau.');
      V.render();
    }
  };
  async function submit(form) {
    const type = form.dataset.form,
      raw = type === 'movement' ? F.movementData(form) : Object.fromEntries(new FormData(form));
    const box = document.getElementById('form-error');
    if (box) box.textContent = '';
    if (type === 'login') {
      await K.admin.login(raw.username, raw.password);
      form.reset();
      if (U.state.tab === 'login' || !K.admin.can('view:' + U.state.tab)) {
        U.state.tab = 'dashboard';
        history.replaceState(null, '', '#dashboard');
      }
      V.render();
      U.toast('Đăng nhập thành công.');
      return;
    }
    if (type === 'admin-user') {
      K.admin.require('admin');
      C.fail(raw.password === raw.confirmPassword, 'Hai mật khẩu không khớp.');
      await K.admin.saveUser(raw);
      saved('Đã lưu tài khoản.');
      return;
    }
    if (type === 'change-password') {
      const user = K.admin.current();
      C.fail(user, 'Vui lòng đăng nhập.');
      C.fail(raw.password === raw.confirmPassword, 'Hai mật khẩu mới không khớp.');
      await K.admin.changePassword(raw.currentPassword, raw.password);
      saved('Đã đổi mật khẩu.');
      return;
    }
    if (type === 'settings') {
      K.admin.saveSettings(raw);
      U.state.sizes = {};
      U.state.pages = {};
      V.render();
      U.toast('Đã lưu cấu hình và cập nhật giao diện.');
      return;
    }
    K.admin.require(['delivery', 'delivery-status'].includes(type) ? 'delivery' : 'manage');
    if (type === 'legacy-print') { K.printForms.save(form); V.render(); return; }
    if (type === 'product') {
      S.transact('Lưu mặt hàng ' + raw.sku, db => C.product(db, raw));
      saved('Đã lưu mặt hàng.');
    } else if (type === 'movement' || type === 'payment') {
      const doc = S.transact(type === 'payment' ? 'Xuất trả nợ ' + raw.debtId : 'Tạo phiếu ' + raw.type, db => {
        const doc = C.movement(db, raw);
        if (type === 'movement') delete db.drafts[raw.type];
        return doc;
      });
      U.close();
      V.render();
      U.toast('Đã lưu phiếu và cập nhật tồn kho.');
      F.documentView(doc.id);
    } else if (type === 'debt') {
      S.transact('Lưu khoản nợ ' + raw.person, db => C.debt(db, raw));
      saved('Đã lưu khoản nợ.');
    } else if (type === 'delivery') {
      S.transact('Lưu giao hàng ' + raw.branch, db => C.delivery(db, raw), 'delivery');
      saved('Đã lưu thông tin giao hàng.');
    } else if (type === 'delivery-status') {
      S.transact('Đổi trạng thái giao hàng ' + raw.id + ' → ' + raw.status, db => {
        const d = C.deliveryStatus(db, raw.id, raw.status);
        d.statusHistory = d.statusHistory || [];
        d.statusHistory.push({
          status: raw.status,
          note: C.text(raw.statusNote),
          at: new Date().toISOString()
        });
      }, 'delivery');
      saved('Đã cập nhật trạng thái giao hàng.');
    } else if (type === 'cancel-movement') {
      S.transact('Hủy phiếu ' + raw.id + ': ' + raw.reason, db => C.cancelMovement(db, raw.id, raw.reason));
      saved('Đã hủy phiếu; tồn kho và số còn nợ đã được tính lại.');
    } else if (type === 'document') {
      S.transact('Cập nhật thông tin ký ' + raw.id, db => {
        const d = db.documents.find(d => d.id === raw.id);
        C.fail(d, 'Không tìm thấy chứng từ.');
        d.receiver = C.text(raw.receiver);
        d.deliverer = C.text(raw.deliverer);
        d.note = C.text(raw.note);
      });
      U.close();
      V.render();
      U.toast('Đã lưu thông tin phiếu in.');
      F.documentView(raw.id);
    } else if (type === 'branch') {
      S.transact('Lưu cơ sở ' + raw.name, db => {
        const name = C.text(raw.name);
        C.fail(name, 'Tên cơ sở không được trống.');
        C.fail(!db.branches.some(b => b.id !== raw.id && C.fold(b.name) === C.fold(name)), 'Tên cơ sở đã tồn tại.');
        const b = raw.id ? db.branches.find(b => b.id === raw.id) : C.branch(db, name);
        C.fail(b, 'Không tìm thấy cơ sở.');
        Object.assign(b, {
          name,
          system: C.text(raw.system),
          address: C.text(raw.address),
          receiver: C.text(raw.receiver),
          phone: C.text(raw.phone),
          backupPhone: C.text(raw.backupPhone)
        });
        db.deliveries.filter(d => d.branchId === b.id).forEach(d => {
          d.school = name;
        });
      });
      saved('Đã lưu cơ sở.');
    }
  }
  let importToken = 0;
  async function importFile(file) {
    const token = ++importToken;
    C.fail(file && file.size <= 20 * 1024 * 1024, 'Chọn tệp JSON không quá 20 MB.');
    U.state.pendingImport = null;
    const parsed = S.parseBackup(await file.text());
    if (token !== importToken || U.state.tab !== 'backup') return;
    U.state.pendingImport = parsed;
    const unresolved = parsed.debts.filter(d => !d.sku).length;
    document.getElementById('restore-preview').innerHTML = '<div class="note">Tệp hợp lệ: ' + parsed.products.length + ' sản phẩm · ' + parsed.movements.length + ' giao dịch · ' + parsed.debts.length + ' khoản nợ · ' + parsed.deliveries.length + ' giao hàng · ' + parsed.documents.length + ' chứng từ.' + (unresolved ? '<br>' + unresolved + ' khoản nợ cần xác định SKU.' : '') + '</div>' + U.action('apply-import', 'Phục hồi bản này', '', 'primary');
  }
  function changed(target) {
    const form = target.closest('form');
    if (!form) return;
    if (target.dataset.change === 'movement-sku') F.movementHint(target);
    if (target.dataset.change === 'delivery-document') {
      const db = S.get(),
        doc = db.documents.find(d => d.id === target.value),
        b = doc && db.branches.find(b => b.id === doc.branchId);
      if (b) {
        form.elements.branch.value = b.name;
        form.elements.address.value = b.address || form.elements.address.value;
        form.elements.phone.value = b.phone || form.elements.phone.value;
        form.elements.backupPhone.value = b.backupPhone || '';
        form.elements.system.value = b.system || '';
        form.elements.receiver.value = doc.receiver || b.receiver || form.elements.receiver.value;
        form.elements.uniform.value = doc.lines.filter(l => db.movements.some(m => m.id === l.movementId && m.status === 'active')).map(l => l.name + (l.size ? ' (Size ' + l.size + ')' : '') + ' × ' + l.qty).join('; ');
      }
    }
    if (target.dataset.change === 'delivery-branch') {
      const b = S.get().branches.find(b => C.fold(b.name) === C.fold(target.value));
      if (b) ['address', 'receiver', 'phone', 'backupPhone', 'system'].forEach(k => {
        if (b[k] && !form.elements[k].value) form.elements[k].value = b[k];
      });
    }
  }
  function updateFilter(target) {
    const tab = target.dataset.tab,
      key = target.dataset.filter;
    U.filters(tab)[key] = target.value;
    U.state.pages[tab] = 1;
    const redraw = () => {
      const focusKey = key,
        selection = target.selectionStart;
      V.render();
      const replacement = document.querySelector('[data-filter="' + focusKey + '"][data-tab="' + tab + '"]');
      if (replacement) {
        replacement.focus();
        if (replacement.type === 'search' && selection != null) replacement.setSelectionRange(selection, selection);
      }
    };
    clearTimeout(searchTimer);
    if (target.type === 'search') searchTimer = setTimeout(redraw, 160);else redraw();
  }
  function route() {
    clearTimeout(searchTimer);
    const next = location.hash.slice(1) || 'dashboard';
    U.state.tab = V.names[next] ? next : 'dashboard';
    document.body.classList.remove('menu-open');
    document.getElementById('menu-button').setAttribute('aria-expanded', 'false');
    U.close();
    V.render();
  }
  document.addEventListener('click', event => {
    const action = event.target.closest('[data-action]'),
      page = event.target.closest('[data-page]');
    if (event.target.closest('[data-nav]')) actions['close-menu']();
    try {
      if (action) {
        event.preventDefault();
        C.fail(actions[action.dataset.action], 'Thao tác chưa được hỗ trợ.');
        if (!['close-modal', 'close-menu', 'confirm', 'dismiss-notice', 'logout', 'change-password'].includes(action.dataset.action)) K.admin.require(K.admin.actionPermission(action.dataset.action));
        actions[action.dataset.action](action.dataset.id || '');
      } else if (page) {
        U.state.pages[page.dataset.tab] = Number(page.dataset.page);
        V.render();
      }
    } catch (e) {
      error(e);
    }
  });
  document.addEventListener('submit', event => {
    if (event.target.matches('[data-form]')) {
      event.preventDefault();
      const form = event.target;
      if (form.dataset.busy) return;
      form.dataset.busy = 'true';
      const buttons = Array.from(form.querySelectorAll('button'));
      buttons.forEach(b => b.disabled = true);
      submit(form).catch(error).finally(() => {
        delete form.dataset.busy;
        buttons.forEach(b => b.disabled = false);
      });
    }
  });
  document.addEventListener('input', event => {
    if (event.target.matches('input[data-filter]')) try {
      updateFilter(event.target);
    } catch (e) {
      error(e);
    }
  });
  document.addEventListener('change', event => {
    const t = event.target;
    try {
      if (t.id === 'restore-file') {
        U.state.pendingImport = null;
        document.getElementById('restore-preview').textContent = 'Đang kiểm tra tệp…';
        if (!t.files[0]) {
          document.getElementById('restore-preview').textContent = 'Chưa chọn tệp.';
          return;
        }
        importFile(t.files[0]).catch(e => {
          const preview = document.getElementById('restore-preview');
          if (preview) {
            preview.textContent = 'Tệp không hợp lệ: ' + e.message;
            U.toast(e.message, true);
          }
        });
      } else if (t.matches('select[data-filter]')) updateFilter(t);else if (t.dataset.pageSize) {
        U.state.sizes[t.dataset.pageSize] = Number(t.value);
        U.state.pages[t.dataset.pageSize] = 1;
        V.render();
      } else if (t.dataset.change) changed(t);
    } catch (e) {
      error(e);
    }
  });
  document.getElementById('menu-button').addEventListener('click', () => {
    const open = document.body.classList.toggle('menu-open');
    document.getElementById('menu-button').setAttribute('aria-expanded', String(open));
  });
  document.getElementById('modal').addEventListener('cancel', () => {
    U.state.pendingConfirm = null;
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('storage', event => {
    if (event.key === S.KEY) {
      S.notices.push('Dữ liệu đã đổi ở tab khác. Tải lại trang trước khi sửa tiếp để tránh ghi đè.');
      U.notices();
      document.getElementById('save-state').textContent = '● Cần tải lại trang';
      document.getElementById('save-state').classList.add('error');
    }
  });
  window.addEventListener('afterprint', () => {
    document.getElementById('print-area').innerHTML = '';
  });
  S.load();
  route();
  K.app = {
    submit,
    exportCSV,
    importFile,
    printDocument,
    printReport,
    actions,
    route
  };
})(globalThis.KhoBAP);
