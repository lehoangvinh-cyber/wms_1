// The entry point imports the same core and command implementations as the browser.
const K = globalThis.KhoBAP;
const C = K.core;
const conflict = 'Kho đã thay đổi trên máy khác. Đóng biểu mẫu và cập nhật kho trước khi lưu lại.';
class Problem extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function check(ok, message, status) {
  if (!ok) throw new Problem(message, status);
}
function visible(snapshot) {
  if (snapshot.user.role === 'delivery' && snapshot.database) {
    snapshot.database.debts = [];
    for (const m of snapshot.database.movements) m.debtId = '';
  }
  return snapshot;
}
async function rpc(client, name, args) {
  const { data, error } = await client.rpc(name, args);
  if (!error) return data;
  if (error.code === 'P0002' || error.message === 'FORBIDDEN')
    throw new Problem('Tài khoản đã bị khóa hoặc chưa được cấp quyền.', 403);
  if (error.message === 'STALE_REVISION') throw new Problem(conflict, 409);
  if (error.message === 'SELF_LOCK') throw new Problem('Không thể tự khóa hoặc hạ quyền quản trị.');
  if (error.code === '23505') throw new Problem('Trùng tên tài khoản, mã hoặc số phiếu.');
  if (error.message === 'NEGATIVE_STOCK') throw new Problem('Không thể lưu vì tồn kho sẽ âm.');
  throw new Problem('Máy chủ không thể xử lý dữ liệu. Hãy kiểm tra lại kho.', 500);
}
async function profile(client, snapshot, kind, raw, write) {
  check(snapshot.user.role === 'admin', 'Chỉ quản trị viên được quản lý tài khoản.', 403);
  const old = snapshot.users.find((u) => u.id === raw.id);
  check(old || (!raw.id && kind === 'user'), 'Không tìm thấy tài khoản.');
  if (kind === 'toggle') {
    await write('profile', (old.active ? 'Khóa ' : 'Mở khóa ') + old.username, {
      ...old,
      active: !old.active,
    });
    return;
  }
  const username = old?.username || C.text(raw.username).toLowerCase();
  const name = C.text(raw.name),
    role = raw.role;
  check(
    /^[a-z0-9][a-z0-9._-]{2,39}$/.test(username) &&
      name &&
      name.length <= 150 &&
      ['admin', 'viewer', 'delivery', 'warehouse'].includes(role),
    'Thông tin tài khoản không hợp lệ.',
  );
  const password = raw.password;
  if (!old || password)
    check(
      typeof password === 'string' && password.length >= 10 && password.length <= 128,
      'Mật khẩu cần từ 10 đến 128 ký tự.',
    );
  let id = old?.id;
  if (!old) {
    const created = await client.auth.admin.createUser({
      email: username + '@users.khobap.invalid',
      password,
      email_confirm: true,
    });
    check(
      !created.error && created.data.user,
      'Không tạo được tài khoản. Kiểm tra tên đăng nhập và mật khẩu.',
    );
    id = created.data.user.id;
  }
  try {
    await write('profile', 'Lưu tài khoản ' + username, {
      id,
      username,
      name,
      role,
      active: old?.active ?? true,
    });
  } catch (e) {
    // Only undo a fresh Auth record after an explicit rejected transaction.
    if (!old && e instanceof Problem && e.status < 500) await client.auth.admin.deleteUser(id);
    throw e;
  }
  if (old && password) {
    const { error } = await client.auth.admin.updateUserById(id, { password });
    check(
      !error,
      'Đã lưu thông tin tài khoản nhưng chưa đổi được mật khẩu. Hãy cập nhật kho và thử lại.',
      409,
    );
  }
}
export async function dispatch(client, actor, body) {
  const { kind, input, revision } = body;
  const read = (p_since = null) => rpc(client, 'kb_read', { p_actor: actor, p_since });
  if (kind === 'read') return visible(await read(revision ?? null));
  const snapshot = await read();
  check(snapshot.revision === revision, conflict, 409);
  const write = (p_kind, p_action, p_data) =>
    rpc(client, 'kb_write', { p_actor: actor, p_revision: revision, p_kind, p_action, p_data });
  const role = snapshot.user.role;
  let result;
  if (kind === 'user' || kind === 'toggle') await profile(client, snapshot, kind, input, write);
  else {
    let db = snapshot.database;
    let permission, action;
    try {
      if (kind === 'restore' || kind === 'settings') {
        check(role === 'admin', 'Cần quyền quản trị.', 403);
        permission = kind;
        if (kind === 'restore') {
          db = { ...input, settings: C.settings(input), audit: [] };
          delete db.admin;
          action = 'Phục hồi kho từ bản sao lưu';
        } else {
          const config = C.settings(db);
          for (const name of Object.keys(C.DEFAULT_SETTINGS))
            config[name] =
              typeof C.DEFAULT_SETTINGS[name] === 'number' ? Number(input[name]) : C.text(input[name]);
          db.settings = config;
          action = 'Cập nhật cấu hình';
        }
      } else {
        const branchCount = db.branches.length;
        const op = K.command(kind, input);
        ({ permission, action } = op);
        check(
          role === 'admin' ||
            (role === 'warehouse' && ['manage', 'delivery'].includes(permission)) ||
            (role === 'delivery' && permission === 'delivery'),
          'Không có quyền thực hiện thao tác.',
          403,
        );
        result = op.run(db);
        if (permission === 'delivery' && db.branches.length !== branchCount && kind === 'delivery') {
          // A delivery-only operator may select existing locations only.
          check(role !== 'delivery', 'Hãy chọn một cơ sở đã có trong danh mục.');
          permission = 'manage';
        }
      }
      C.validate(db);
      for (const key of ['staff', 'student']) {
        const draft = db.drafts['print-' + key];
        if (draft != null) {
          check(draft.kind === key && !draft.documentId, 'Bản nháp in không hợp lệ.');
          K.validateDraft(draft);
        }
      }
    } catch (e) {
      if (e instanceof Problem) throw e;
      throw new Problem(e instanceof TypeError ? 'Dữ liệu không hợp lệ.' : e.message);
    }
    await write(permission, action, { ...db, audit: [] });
  }
  return { ...visible(await read()), result };
}
export function handler(client) {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
  };
  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
      check(request.method === 'POST' && token, 'Vui lòng đăng nhập.', 401);
      const { data, error } = await client.auth.getUser(token);
      check(!error && data?.user?.id, 'Phiên đăng nhập hết hạn.', 401);
      const answer = await dispatch(client, data.user.id, await request.json());
      return Response.json(answer, { headers });
    } catch (e) {
      return Response.json(
        {
          message:
            e instanceof Problem ? e.message : 'Không xác nhận được kết quả. Hãy cập nhật kho để kiểm tra.',
        },
        { headers, status: e instanceof Problem ? e.status : 500 },
      );
    }
  };
}
