(function (K) {
  'use strict';

  const C = K.core,
    S = K.store;
  const roles = {
    admin: 'Quản trị viên',
    warehouse: 'Nhân viên kho',
    delivery: 'Nhân viên giao hàng',
    viewer: 'Chỉ xem'
  };
  let session = null,
    loginBusy = false;
  const attempts = new Map();
  const users = db => ((db || S.get()).admin || {
    users: []
  }).users;
  const configured = () => !!K.cloud || users().length > 0;
  const current = () => K.cloud ? K.cloud.current() : session ? users().find(u => u.id === session.id && u.active && u.password.hash === session.hash) || null : null;
  function can(permission) {
    if (!configured()) return true;
    const u = current();
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (permission === 'admin') return false;
    if (permission === 'manage') return u.role === 'warehouse';
    if (permission === 'delivery') return ['warehouse', 'delivery'].includes(u.role);
    if (permission.startsWith('view:')) {
      const tab = permission.slice(5);
      if (['admin', 'backup', 'accounts'].includes(tab)) return false;
      if (tab === 'login') return true;
      return u.role !== 'delivery' || ['dashboard', 'deliveries', 'documents', 'branches'].includes(tab);
    }
    return permission === 'read';
  }
  function requirePermission(permission) {
    C.fail(can(permission), configured() && !current() ? 'Vui lòng đăng nhập để tiếp tục.' : 'Tài khoản của bạn không có quyền thực hiện thao tác này.');
  }
  const actor = () => current() ? current().name + ' (' + current().username + ')' : configured() ? 'Chưa đăng nhập' : 'Cục bộ';
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const bytes = value => Uint8Array.from(value.match(/../g), h => parseInt(h, 16));
  const passwordValue = value => {
    C.fail(typeof value === 'string' && value.length >= 10 && value.length <= 128, 'Mật khẩu cần từ 10 đến 128 ký tự.');
    return value;
  };
  async function derive(value, salt, iterations) {
    C.fail(globalThis.crypto && crypto.subtle, 'Trình duyệt chưa hỗ trợ bảo vệ mật khẩu. Hãy mở bằng Edge hoặc Chrome.');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(value), 'PBKDF2', false, ['deriveBits']);
    return hex(new Uint8Array(await crypto.subtle.deriveBits({
      name: 'PBKDF2',
      salt: bytes(salt),
      iterations,
      hash: 'SHA-256'
    }, key, 256)));
  }
  async function hashPassword(value) {
    passwordValue(value);
    const salt = hex(crypto.getRandomValues(new Uint8Array(16))),
      iterations = 600000;
    return {
      algorithm: 'PBKDF2-SHA256',
      iterations,
      salt,
      hash: await derive(value, salt, iterations)
    };
  }
  function validate(db) {
    if (db.admin == null) return;
    C.fail(db.admin && typeof db.admin === 'object' && Array.isArray(db.admin.users) && db.admin.users.length <= 100, 'Danh sách tài khoản không hợp lệ.');
    const ids = new Set(),
      names = new Set();
    db.admin.users.forEach(u => {
      C.fail(u && typeof u.id === 'string' && u.id && !ids.has(u.id), 'Tài khoản thiếu hoặc trùng mã.');
      ids.add(u.id);
      C.fail(typeof u.username === 'string' && /^[a-z0-9][a-z0-9._-]{2,39}$/.test(u.username) && !names.has(u.username), 'Tên đăng nhập phải duy nhất, từ 3–40 ký tự a-z, số, dấu chấm, gạch ngang hoặc gạch dưới.');
      names.add(u.username);
      C.fail(typeof u.name === 'string' && C.text(u.name) && u.name.length <= 150 && Object.hasOwn(roles, u.role) && typeof u.active === 'boolean', 'Thông tin hoặc vai trò tài khoản không hợp lệ.');
      const p = u.password;
      C.fail(p && p.algorithm === 'PBKDF2-SHA256' && p.iterations === 600000 && /^[a-f0-9]{32}$/.test(p.salt) && /^[a-f0-9]{64}$/.test(p.hash), 'Thông tin bảo vệ mật khẩu không hợp lệ.');
    });
    C.fail(!db.admin.users.length || db.admin.users.some(u => u.active && u.role === 'admin'), 'Cần giữ ít nhất một quản trị viên đang hoạt động.');
  }
  const validateData = C.validate;
  C.validate = db => {
    validateData(db);
    validate(db);
    return db;
  };
  async function saveUser(raw) {
    requirePermission('admin');
    const snapshot = S.get().revision,
      first = !configured(),
      old = users().find(u => u.id === raw.id);
    C.fail(!raw.id || old, 'Không tìm thấy tài khoản.');
    C.fail(!first || raw.role === 'admin', 'Tài khoản đầu tiên phải là quản trị viên.');
    const username = C.text(raw.username).toLowerCase(),
      name = C.text(raw.name),
      role = raw.role;
    C.fail(/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username), 'Tên đăng nhập cần 3–40 ký tự a-z, số, dấu chấm, gạch ngang hoặc gạch dưới.');
    C.fail(name && name.length <= 150 && Object.hasOwn(roles, role), 'Điền họ tên và chọn vai trò hợp lệ.');
    C.fail(!users().some(u => u.id !== raw.id && u.username === username), 'Tên đăng nhập đã tồn tại.');
    const password = raw.password ? await hashPassword(raw.password) : old ? old.password : null;
    C.fail(password, 'Vui lòng đặt mật khẩu.');
    C.fail(S.get().revision === snapshot, 'Dữ liệu đã đổi trong khi lưu tài khoản. Vui lòng thử lại.');
    const record = {
      ...(old || {}),
      id: old ? old.id : C.uid('USER'),
      username,
      name,
      role,
      active: old ? old.active : true,
      password,
      createdAt: old ? old.createdAt : new Date().toISOString()
    };
    S.transact((first ? 'Thiết lập quản trị viên đầu tiên: ' : 'Lưu tài khoản: ') + username, db => {
      db.admin = db.admin || {
        users: []
      };
      if (old) db.admin.users[db.admin.users.findIndex(u => u.id === old.id)] = record;else db.admin.users.push(record);
    }, 'admin');
    if (first || session && session.id === record.id) session = {
      id: record.id,
      hash: record.password.hash
    };
    return record;
  }
  function toggle(id) {
    requirePermission('admin');
    const u = users().find(u => u.id === id);
    C.fail(u, 'Không tìm thấy tài khoản.');
    C.fail(!current() || current().id !== id, 'Không thể khóa tài khoản đang đăng nhập.');
    S.transact((u.active ? 'Khóa tài khoản: ' : 'Mở tài khoản: ') + u.username, db => {
      const x = db.admin.users.find(x => x.id === id);
      x.active = !x.active;
    }, 'admin');
  }
  async function login(username, password) {
    C.fail(!loginBusy, 'Đang xử lý đăng nhập.');
    const key = C.text(username).toLowerCase(),
      previous = attempts.get(key) || {
        count: 0,
        until: 0
      };
    C.fail(Date.now() >= previous.until, 'Đã nhập sai nhiều lần. Vui lòng chờ 30 giây rồi thử lại.');
    C.fail(typeof password === 'string' && password.length <= 128, 'Thông tin đăng nhập không đúng.');
    loginBusy = true;
    try {
      const user = users().find(u => u.username === key && u.active);
      const params = user ? user.password : {
        salt: '00000000000000000000000000000000',
        iterations: 600000
      };
      const hash = await derive(password, params.salt, params.iterations);
      if (!user || hash !== user.password.hash) {
        const count = previous.count + 1;
        attempts.set(key, {
          count,
          until: count >= 5 ? Date.now() + 30000 : 0
        });
        throw new Error('Tên đăng nhập hoặc mật khẩu không đúng.');
      }
      const fresh = users().find(u => u.id === user.id && u.active && u.password.hash === hash);
      C.fail(fresh, 'Tài khoản đã thay đổi. Vui lòng đăng nhập lại.');
      session = {
        id: user.id,
        hash
      };
      attempts.delete(key);
      try {
        S.transact('Đăng nhập: ' + user.username, () => {}, 'read');
      } catch (e) {
        session = null;
        throw e;
      }
      return current();
    } finally {
      loginBusy = false;
    }
  }
  function logout() {
    if (current()) {
      try {
        S.transact('Đăng xuất: ' + current().username, () => {}, 'read');
      } catch (e) {
        console.warn('Không ghi được nhật ký đăng xuất.');
      }
    }
    session = null;
  }
  async function changePassword(oldValue, newValue) {
    const user = current();
    C.fail(user, 'Vui lòng đăng nhập.');
    passwordValue(newValue);
    const check = await derive(oldValue, user.password.salt, user.password.iterations);
    C.fail(check === user.password.hash, 'Mật khẩu hiện tại không đúng.');
    const password = await hashPassword(newValue);
    C.fail(current() && current().id === user.id && current().password.hash === user.password.hash, 'Phiên đăng nhập đã thay đổi. Vui lòng thử lại.');
    S.transact('Đổi mật khẩu tài khoản: ' + user.username, db => {
      const u = db.admin.users.find(u => u.id === user.id);
      u.password = password;
    }, 'read');
    session = {
      id: user.id,
      hash: password.hash
    };
  }
  function actionPermission(name) {
    if (name === 'create-account') return 'admin';
    if (['add-movement-line', 'remove-movement-line'].includes(name)) return 'manage';
    if (['open-print-staff','open-print-student','edit-print-form','add-print-row','remove-print-row'].includes(name)) return 'manage';
    if (['new-delivery', 'edit-delivery', 'delivery-status', 'delivery-from-document'].includes(name)) return 'delivery';
    if (['backup', 'raw-backup', 'apply-import', 'reset-empty', 'restore-demo', 'new-user', 'edit-user', 'toggle-user', 'reset-settings', 'export-audit'].includes(name)) return 'admin';
    if (['new-product', 'edit-product', 'archive-product', 'new-in', 'new-out', 'new-debt', 'edit-debt', 'pay-debt', 'delete-debt', 'cancel-movement', 'new-branch', 'edit-branch', 'edit-document', 'save-draft'].includes(name)) return 'manage';
    return 'read';
  }
  function saveSettings(raw) {
    requirePermission('admin');
    if (K.cloud) return K.cloud.execute('settings', raw);
    S.transact('Cập nhật cấu hình hệ thống', db => {
      const config = {
        ...C.settings(db)
      };
      ['appName', 'organization', 'warehouse', 'address', 'phone', 'defaultDeliverer', 'defaultReceiver', 'uiFont', 'printFont'].forEach(k => config[k] = C.text(raw[k]));
      ['fontSize', 'pageSize', 'defaultMinStock'].forEach(k => config[k] = Number(raw[k]));
      db.settings = config;
    }, 'admin');
  }
  K.admin = {
    roles,
    users,
    configured,
    current,
    can,
    require: requirePermission,
    actor,
    validate,
    saveUser,
    toggle,
    login,
    logout,
    changePassword,
    actionPermission,
    saveSettings,
    ...(K.cloud ? K.cloud.accounts : {})
  };
})(globalThis.KhoBAP);
