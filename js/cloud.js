(function (K) {
  'use strict';
  const C = K.core;
  const client = globalThis.supabase.createClient(K.config.url, K.config.key, {
    auth: { persistSession: false, detectSessionInUrl: false, autoRefreshToken: true },
  });
  let db = C.empty(),
    user = null,
    users = [],
    generation = 0,
    busy = false,
    polling = false;
  const email = (name) => C.text(name).toLowerCase() + '@users.khobap.invalid';
  const status = (text) => {
    document.getElementById('save-state').textContent = text;
  };
  function clear() {
    generation++;
    db = C.empty();
    user = null;
    users = [];
    K.store.notices.length = 0;
    Object.assign(K.ui.state, {
      filters: {},
      pages: {},
      sizes: {},
      pendingImport: null,
      pendingConfirm: null,
      tab: 'login',
    });
    K.ui.close();
    for (const id of ['print-area', 'modal-content', 'toasts']) document.getElementById(id).replaceChildren();
    history.replaceState(null, '', '#login');
    K.views.render();
  }
  async function request(kind, input, revision) {
    const version = generation;
    const { data, error } = await client.functions.invoke('warehouse', { body: { kind, input, revision } });
    C.fail(version === generation, 'Phiên đăng nhập đã thay đổi.');
    if (error) {
      const res = error.context;
      const info = await res?.json?.().catch(() => null);
      if (res?.status === 401 || (res?.status === 403 && kind === 'read')) clear();
      throw Error(
        info?.message || 'Không xác nhận được kết quả. Kiểm tra kết nối và cập nhật kho trước khi thử lại.',
      );
    }
    C.fail(data?.user && Number.isSafeInteger(data.revision), 'Phản hồi máy chủ không hợp lệ.');
    return data;
  }
  function apply(data) {
    db = C.validate(data.database);
    user = data.user;
    users = data.users;
    status('● Kho chung · v' + db.revision);
  }
  async function refresh() {
    if (!user || busy || polling || document.hidden) return;
    polling = true;
    const current = db;
    try {
      const data = await request('read', null, db.revision);
      if (!data.database || busy || current !== db) {
        if (current === db && !busy) status('● Kho chung · v' + db.revision);
        return;
      }
      const changedRole = data.user.role !== user.role;
      if (
        !changedRole &&
        (document.getElementById('modal').open ||
          K.ui.state.pendingImport ||
          ['admin', 'backup'].includes(K.ui.state.tab))
      ) {
        status('● Kho đã đổi · Cập nhật');
        return;
      }
      if (changedRole) {
        K.ui.close();
        K.ui.state.pendingImport = null;
      }
      apply(data);
      K.views.render();
    } catch (e) {
      if (user) status('● Cần cập nhật kho');
    } finally {
      polling = false;
    }
  }
  async function execute(kind, input) {
    C.fail(user && !busy, 'Đang lưu hoặc chưa đăng nhập.');
    busy = true;
    status('● Đang lưu…');
    try {
      const data = await request(kind, input, db.revision);
      apply(data);
      return data.result;
    } catch (e) {
      status('● Kiểm tra lại kho');
      throw e;
    } finally {
      busy = false;
    }
  }
  const accounts = {
    users: () => users,
    async login(username, password) {
      const { error } = await client.auth.signInWithPassword({ email: email(username), password });
      C.fail(
        !error,
        error?.status === 429
          ? 'Đăng nhập quá nhiều lần. Vui lòng thử lại sau.'
          : 'Không thể đăng nhập. Kiểm tra tài khoản, mật khẩu và kết nối.',
      );
      try {
        apply(await request('read'));
      } catch (e) {
        await client.auth.signOut({ scope: 'local' });
        throw e;
      }
    },
    async logout() {
      clear();
      await client.auth.signOut({ scope: 'local' });
    },
    saveUser: (raw) =>
      execute('user', {
        id: raw.id,
        username: raw.username,
        name: raw.name,
        role: raw.role,
        password: raw.password,
      }),
    toggle: (id) => execute('toggle', { id }),
    async changePassword(currentPassword, password) {
      C.fail(user && password.length >= 10 && password.length <= 128, 'Mật khẩu cần từ 10 đến 128 ký tự.');
      const login = await client.auth.signInWithPassword({
        email: email(user.username),
        password: currentPassword,
      });
      C.fail(!login.error && login.data.user.id === user.id, 'Mật khẩu hiện tại không đúng.');
      const result = await client.auth.updateUser({ password });
      C.fail(!result.error, 'Không đổi được mật khẩu. Vui lòng thử lại.');
    },
  };
  function start() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button small';
    button.textContent = 'Cập nhật kho';
    button.onclick = async () => {
      if (!user || busy || document.getElementById('modal').open) return;
      if (
        ['admin', 'backup'].includes(K.ui.state.tab) &&
        !confirm('Cập nhật kho sẽ bỏ các thay đổi chưa lưu trên trang này. Tiếp tục?')
      )
        return;
      busy = true;
      try {
        apply(await request('read'));
        K.ui.state.pendingImport = null;
        K.views.render();
      } catch (e) {
        K.ui.toast(e.message, true);
      } finally {
        busy = false;
      }
    };
    document.getElementById('save-state').after(button);
    document.querySelector('.sidebar-bottom p').textContent = 'Kho dùng chung · Supabase';
    document.querySelector('.sidebar-bottom .version').textContent = 'TRỰC TUYẾN';
    setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && user) clear();
    });
  }
  K.cloud = {
    start,
    accounts,
    current: () => user,
    get: () => db,
    execute,
    restore: (data) => {
      const { admin, audit, meta, ...warehouse } = C.validate(C.copy(data));
      return execute('restore', warehouse);
    },
  };
})(globalThis.KhoBAP);
