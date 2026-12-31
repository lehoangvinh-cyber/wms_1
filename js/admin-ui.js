(function (K) {
  'use strict';

  const C = K.core,
    U = K.ui,
    S = K.store,
    M = K.admin,
    E = U.escape,
    A = U.action;
  const input = (name, value, attrs) => '<input name="' + name + '" value="' + E(value) + '" ' + (attrs || 'type="text"') + '>';
  const field = (label, control, full) => '<label class="field' + (full ? ' full' : '') + '"><span>' + E(label) + '</span>' + control + '</label>';
  const select = (name, items, value) => '<select name="' + name + '">' + items.map(item => U.option(item.value == null ? item : item.value, item.label == null ? item : item.label, value)).join('') + '</select>';
  const roleHelp = {
    admin: 'Quản lý tài khoản, cấu hình, sao lưu/phục hồi và toàn bộ nghiệp vụ.',
    warehouse: 'Thêm/sửa hàng, nhập/xuất, nợ, cơ sở, giao hàng, chứng từ và báo cáo.',
    delivery: 'Xem tổng quan, cơ sở, chứng từ; tạo/sửa và cập nhật giao hàng.',
    viewer: 'Xem dữ liệu nghiệp vụ, báo cáo, xuất CSV và in; không sửa dữ liệu.'
  };
  function apply() {
    const config = C.settings(S.get()),
      root = document.documentElement;
    root.style.setProperty('--ui-font', config.uiFont === 'Arial' ? 'Arial, Helvetica, sans-serif' : '"Times New Roman", Times, serif');
    root.style.setProperty('--ui-size', config.fontSize + 'px');
    root.style.setProperty('--text-scale', config.fontSize / 14);
    root.style.setProperty('--print-font', config.printFont === 'Arial' ? 'Arial, Helvetica, sans-serif' : '"Times New Roman", Times, serif');
    document.getElementById('brand-name').textContent = config.appName;
    document.getElementById('brand-description').textContent = config.organization;
    document.title = config.appName + ' — Quản lý kho & giao hàng';
    document.querySelector('#shell > footer').textContent = config.appName + ' · Nhập đúng mã, xuất đúng hàng.';
    const user = M.current(),
      menu = document.getElementById('account-menu');
    menu.innerHTML = user ? '<span class="account-label">' + E(user.name) + '<small>' + E(M.roles[user.role]) + '</small></span>' + (M.can('admin') ? '<a href="#accounts" class="button small">Tài khoản</a>' + A('create-account', 'Tạo tài khoản', '', 'small') : '') + A('change-password', 'Đổi mật khẩu', '', 'small') + A('logout', 'Đăng xuất', '', 'small') : '<a href="#login" class="button small">Đăng nhập</a>' + (!M.configured() ? A('create-account', 'Tạo tài khoản', '', 'small primary') : '');
    document.querySelectorAll('[data-nav]').forEach(el => {
      el.hidden = !M.can('view:' + el.dataset.nav);
    });
    document.getElementById('header-backup').hidden = !M.can('admin');
    document.body.classList.toggle('auth-locked', M.configured() && !user);
    document.body.classList.toggle('auth-screen', !user && (M.configured() || U.state.tab === 'login'));
  }
  function settingsForm() {
    const x = C.settings(S.get());
    const fields = field('Tên ứng dụng *', input('appName', x.appName, 'required maxlength="40"')) + field('Đơn vị / Công ty *', input('organization', x.organization, 'required maxlength="150"')) + field('Tên kho *', input('warehouse', x.warehouse, 'required maxlength="150"')) + field('Điện thoại đơn vị', input('phone', x.phone, 'type="tel" maxlength="50"')) + field('Địa chỉ', input('address', x.address, 'maxlength="300"'), true) + field('Người giao / Thủ kho mặc định', input('defaultDeliverer', x.defaultDeliverer, 'maxlength="150"')) + field('Người nhận mặc định', input('defaultReceiver', x.defaultReceiver, 'maxlength="150"')) + field('Font giao diện', select('uiFont', ['Arial', 'Times New Roman'], x.uiFont)) + field('Cỡ chữ giao diện', select('fontSize', [14, 15, 16, 18], x.fontSize)) + field('Font chứng từ A4', select('printFont', ['Times New Roman', 'Arial'], x.printFont)) + field('Số dòng mặc định', select('pageSize', [10, 25, 50, 100], x.pageSize)) + field('Ngưỡng cảnh báo cho sản phẩm mới', input('defaultMinStock', x.defaultMinStock, 'type="number" min="0" max="1000000" step="1" required'));
    return '<form data-form="settings"><div class="panel-body"><div class="form-error" id="settings-error" role="alert"></div><div class="form-grid">' + fields + '</div><div class="font-sample"><strong>Chữ tiếng Việt chuẩn</strong><p>Quản lý kho · Nhập xuất tồn · Đồng phục học sinh · Nguyễn Ánh Hồng</p><span>Ă Â Ê Ô Ơ Ư Đ · ă â ê ô ơ ư đ · 0123456789</span></div><p class="text-block">Ngưỡng mới áp dụng khi thêm sản phẩm. Tồn kho và chứng từ đã lưu được giữ nguyên. Đổi số dòng sẽ đặt lại phân trang.</p></div><div class="form-footer">' + A('reset-settings', 'Đặt lại cấu hình mặc định') + '<button type="submit" class="button primary">Lưu cấu hình</button></div></form>';
  }
  function userForm(id) {
    M.require('admin');
    const u = M.users().find(u => u.id === id),
      first = !M.configured();
    const fields = '<input type="hidden" name="id" value="' + E(id || '') + '">' + field('Họ tên *', input('name', u ? u.name : '', 'required maxlength="150" autocomplete="name"')) + field('Tên đăng nhập *', input('username', u ? u.username : '', (u && K.cloud ? 'readonly ' : '') + 'required minlength="3" maxlength="40" pattern="[a-z0-9][a-z0-9._-]{2,39}" autocomplete="username"')) + field('Vai trò', select('role', Object.entries(M.roles).filter(([role]) => !first || role === 'admin').map(([value, label]) => ({
      value,
      label
    })), u ? u.role : first ? 'admin' : 'warehouse'), true) + field(u ? 'Mật khẩu mới (bỏ trống để giữ)' : 'Mật khẩu *', input('password', '', 'type="password" minlength="10" maxlength="128" autocomplete="new-password" ' + (!u ? 'required' : ''))) + field('Nhập lại mật khẩu', input('confirmPassword', '', 'type="password" minlength="10" maxlength="128" autocomplete="new-password" ' + (!u ? 'required' : '')));
    U.modal(first ? 'Thiết lập quản trị viên đầu tiên' : u ? 'Sửa tài khoản' : 'Thêm tài khoản', '<form data-form="admin-user"><div class="form-body"><div class="form-error" id="form-error" role="alert"></div><div class="form-grid">' + fields + '</div><p class="text-block spaced">Mật khẩu tối thiểu 10 ký tự. Hãy giữ tài khoản quản trị để có thể cấu hình và phục hồi hệ thống.</p></div><div class="form-footer">' + A('close-modal', 'Hủy') + '<button type="submit" class="button primary">' + (first ? 'Tạo quản trị viên' : 'Lưu tài khoản') + '</button></div></form>');
  }
  function passwordForm() {
    C.fail(M.current(), 'Vui lòng đăng nhập.');
    U.modal('Đổi mật khẩu', '<form data-form="change-password"><div class="form-body"><div class="form-error" id="form-error" role="alert"></div><div class="form-grid">' + field('Mật khẩu hiện tại *', input('currentPassword', '', 'type="password" autocomplete="current-password" required'), true) + field('Mật khẩu mới *', input('password', '', 'type="password" autocomplete="new-password" minlength="10" maxlength="128" required')) + field('Nhập lại mật khẩu mới *', input('confirmPassword', '', 'type="password" autocomplete="new-password" minlength="10" maxlength="128" required')) + '</div></div><div class="form-footer">' + A('close-modal', 'Hủy') + '<button type="submit" class="button primary">Đổi mật khẩu</button></div></form>');
  }
  function loginView() {
    if (!M.configured()) return '<section class="login-panel panel"><div class="panel-body"><div class="eyebrow">' + E(C.settings(S.get()).appName) + '</div><h1>Đăng nhập hệ thống</h1><p class="text-block">Chưa có tài khoản. Tạo tài khoản quản trị đầu tiên để bắt đầu đăng nhập và quản lý người dùng.</p>' + A('new-user', 'Tạo tài khoản quản trị', '', 'primary spaced') + '</div></section>';
    const user = M.current();
    if (user) return '<section class="login-panel panel"><div class="panel-body"><h1>Tài khoản đang đăng nhập</h1><p class="text-block"><strong>' + E(user.name) + '</strong><br>' + E(user.username) + ' · ' + E(M.roles[user.role]) + '</p><a href="#dashboard" class="button primary spaced">Vào hệ thống</a></div></section>';
    return '<section class="login-panel panel"><div class="panel-body"><div class="eyebrow">' + E(C.settings(S.get()).appName) + '</div><h1>Đăng nhập hệ thống</h1><p class="text-block">' + (K.cloud ? 'Dùng tài khoản kho do quản trị viên cấp.' : 'Dùng tài khoản được quản trị viên tạo trên trình duyệt này.') + '</p><form data-form="login"><div class="form-error" id="form-error" role="alert"></div><div class="form-grid">' + field('Tên đăng nhập', input('username', '', 'required autocomplete="username" maxlength="40"'), true) + field('Mật khẩu', input('password', '', 'type="password" required autocomplete="current-password" maxlength="128"'), true) + '</div><button type="submit" class="button primary spaced">Đăng nhập</button></form><p class="text-block spaced">Quên mật khẩu: nhờ một quản trị viên khác đặt lại. ' + (K.cloud ? 'Chủ dự án có thể đặt lại mật khẩu trong Supabase Auth.' : 'Nếu chỉ có một quản trị viên, cần bản sao lưu hoặc hỗ trợ khôi phục dữ liệu cục bộ.') + '</p></div></section>';
  }
  function accountsPanel() {
    return U.panel('Tài khoản & phân quyền', M.configured() ? M.users().length + ' tài khoản · ' + M.users().filter(u => u.active).length + ' đang hoạt động' : 'Chưa bật đăng nhập. Tạo quản trị viên đầu tiên để bật quản lý truy cập.', M.configured() ? U.table('admin-users', M.users(), [{
      label: 'Họ tên / Đăng nhập',
      render: u => K.views.titleCell(u.name, u.username)
    }, {
      label: 'Vai trò',
      render: u => U.badge('shipping', M.roles[u.role])
    }, {
      label: 'Trạng thái',
      render: u => U.badge(u.active ? 'ok' : 'cancelled', u.active ? 'Hoạt động' : 'Đã khóa')
    }, {
      label: 'Thao tác',
      render: u => '<div class="row-actions">' + A('edit-user', 'Sửa / Đặt mật khẩu', u.id) + (!M.current() || M.current().id !== u.id ? A('toggle-user', u.active ? 'Khóa' : 'Mở khóa', u.id) : U.badge('ok', 'Đang đăng nhập')) + '</div>'
    }]) : '<div class="panel-body"><p class="text-block">Tự đặt tên đăng nhập và mật khẩu; ứng dụng không tạo mật khẩu mặc định.</p>' + A('new-user', 'Thiết lập quản trị viên', '', 'primary') + '</div>', M.configured() ? A('new-user', '+ Thêm tài khoản', '', 'primary') : '');
  }
  function accountsView() {
    M.require('admin');
    return U.heading('Tài khoản', 'Tạo tài khoản, chọn vai trò, đặt lại mật khẩu và khóa hoặc mở khóa tài khoản.') + accountsPanel();
  }
  function view(db) {
    M.require('admin');
    const f = U.filters('admin-log');
    const logs = db.audit.filter(r => U.match(f.q, [r.action, r.actor || 'Cục bộ']) && (!f.start || r.at.slice(0, 10) >= f.start) && (!f.end || r.at.slice(0, 10) <= f.end)).slice().reverse();
    let html = U.heading('Quản trị hệ thống', 'Tài khoản, vai trò, cấu hình và lịch sử hoạt động.', A('backup', 'Sao lưu toàn bộ'));
    if (!K.cloud) html += '<div class="note">Tài khoản và quyền được áp dụng trong bản offline này. Dữ liệu vẫn lưu trên trình duyệt hiện tại; bảo vệ nhiều người dùng trên nhiều máy cần máy chủ.</div>';
    html += accountsPanel();
    html += U.panel('Các vai trò', 'Quyền áp dụng cho cả nút thao tác và khi lưu dữ liệu.', '<div class="panel-body role-grid">' + Object.entries(roleHelp).map(([role, description]) => '<div><strong>' + E(M.roles[role]) + '</strong><p>' + E(description) + '</p></div>').join('') + '</div>');
    html += U.panel('Cấu hình đơn vị & giao diện', 'Áp dụng cho màn hình, mặc định biểu mẫu và thông tin trên bản in.', settingsForm());
    html += U.panel('Nhật ký hoạt động', 'Lưu tối đa 5.000 thao tác; dữ liệu cũ chưa có người thao tác sẽ hiển thị “Cục bộ”.', '<div class="panel-body filters admin-log-filters">' + U.search('admin-log', 'Tìm thao tác hoặc tài khoản…') + U.dateFilters('admin-log') + '</div>' + U.table('admin-log', logs, [{
      label: 'Thời điểm',
      render: r => E(new Date(r.at).toLocaleString('vi-VN'))
    }, {
      label: 'Người thao tác',
      render: r => E(r.actor || 'Cục bộ')
    }, {
      label: 'Nội dung',
      render: r => E(r.action)
    }]), A('export-audit', 'Xuất nhật ký CSV'));
    return html;
  }
  function exportAudit() {
    M.require('admin');
    const f = U.filters('admin-log');
    const rows = S.get().audit.filter(r => U.match(f.q, [r.action, r.actor || 'Cục bộ']) && (!f.start || r.at.slice(0, 10) >= f.start) && (!f.end || r.at.slice(0, 10) <= f.end)).slice().reverse();
    U.csv('KhoBAP-nhat-ky-' + C.date() + '.csv', ['Thời điểm', 'Người thao tác', 'Nội dung'], rows.map(r => [r.at, r.actor || 'Cục bộ', r.action]));
    U.toast('Đã xuất ' + rows.length + ' dòng nhật ký.');
  }
  K.adminUI = {
    apply,
    view,
    userForm,
    passwordForm,
    loginView,
    accountsView,
    exportAudit
  };
})(globalThis.KhoBAP);
