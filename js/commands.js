(function (K) {
  'use strict';
  const C = K.core;
  K.command = function (kind, input) {
    const command = (permission, action, run) => ({ permission, action, run });
    switch (kind) {
      case 'settings-reset': {
        return command('settings', 'Đặt lại cấu hình mặc định', (db) => {
          db.settings = {
            ...C.DEFAULT_SETTINGS,
          };
        });
      }
      case 'archive': {
        const id = input;
        return command('manage', 'Đổi trạng thái sản phẩm ' + id, (db) => C.archiveProduct(db, id));
      }
      case 'delete-debt': {
        const id = input;
        return command('manage', 'Xóa khoản nợ nhập nhầm ' + id, (db) => {
          const d = db.debts.find((d) => d.id === id);
          C.fail(
            d && !d.legacyFulfilledQty && !db.movements.some((m) => m.debtId === id),
            'Khoản nợ có lịch sử trả hàng nên cần được giữ lại.',
          );
          db.debts = db.debts.filter((d) => d.id !== id);
        });
      }
      case 'draft': {
        const raw = input;
        return command('manage', 'Lưu nháp phiếu ' + raw.type, (db) => {
          C.fail(['in', 'out'].includes(raw.type), 'Loại nháp không hợp lệ.');
          db.drafts[raw.type] = raw;
        });
      }
      case 'product': {
        const raw = input;
        return command('manage', 'Lưu mặt hàng ' + raw.sku, (db) => C.product(db, raw));
      }
      case 'movement': {
        const { type, raw } = input;
        return command(
          'manage',
          type === 'payment' ? 'Xuất trả nợ ' + raw.debtId : 'Tạo phiếu ' + raw.type,
          (db) => {
            const doc = C.movement(db, raw);
            if (type === 'movement') delete db.drafts[raw.type];
            return doc;
          },
        );
      }
      case 'debt': {
        const raw = input;
        return command('manage', 'Lưu khoản nợ ' + raw.person, (db) => C.debt(db, raw));
      }
      case 'delivery': {
        const raw = input;
        return command('delivery', 'Lưu giao hàng ' + raw.branch, (db) => C.delivery(db, raw));
      }
      case 'delivery-status': {
        const raw = input;
        return command('delivery', 'Đổi trạng thái giao hàng ' + raw.id + ' → ' + raw.status, (db) => {
          const d = C.deliveryStatus(db, raw.id, raw.status);
          d.statusHistory = d.statusHistory || [];
          d.statusHistory.push({
            status: raw.status,
            note: C.text(raw.statusNote),
            at: new Date().toISOString(),
          });
        });
      }
      case 'cancel': {
        const raw = input;
        return command('manage', 'Hủy phiếu ' + raw.id + ': ' + raw.reason, (db) =>
          C.cancelMovement(db, raw.id, raw.reason),
        );
      }
      case 'document': {
        const raw = input;
        return command('manage', 'Cập nhật thông tin ký ' + raw.id, (db) => {
          const d = db.documents.find((d) => d.id === raw.id);
          C.fail(d, 'Không tìm thấy chứng từ.');
          d.receiver = C.text(raw.receiver);
          d.deliverer = C.text(raw.deliverer);
          d.note = C.text(raw.note);
        });
      }
      case 'branch': {
        const raw = input;
        return command('manage', 'Lưu cơ sở ' + raw.name, (db) => {
          const name = C.text(raw.name);
          C.fail(name, 'Tên cơ sở không được trống.');
          C.fail(
            !db.branches.some((b) => b.id !== raw.id && C.fold(b.name) === C.fold(name)),
            'Tên cơ sở đã tồn tại.',
          );
          const b = raw.id ? db.branches.find((b) => b.id === raw.id) : C.branch(db, name);
          C.fail(b, 'Không tìm thấy cơ sở.');
          Object.assign(b, {
            name,
            system: C.text(raw.system),
            address: C.text(raw.address),
            receiver: C.text(raw.receiver),
            phone: C.text(raw.phone),
            backupPhone: C.text(raw.backupPhone),
          });
          db.deliveries
            .filter((d) => d.branchId === b.id)
            .forEach((d) => {
              d.school = name;
            });
        });
      }
      case 'print': {
        const data = input;
        return command('manage', 'Cập nhật mẫu in ' + data.documentId, (db) => {
          const doc = db.documents.find((x) => x.id === data.documentId && x.type === 'out');
          C.fail(doc, 'Không tìm thấy phiếu xuất.');
          doc.receiver = data.receiver;
          if (data.kind === 'student') doc.deliverer = data.deliverer;
          const meta = {
            template: data.kind,
            company: C.text(data.company),
            keeper: C.text(data.keeper),
            roles: {},
            notes: {},
            colors: {},
          };
          data.rows.forEach((r) => {
            C.fail(
              doc.lines.some((l) => l.movementId === r.id),
              'Dòng phiếu đã thay đổi.',
            );
            meta.roles[r.id] = C.text(r.role);
            meta.notes[r.id] = C.text(r.note);
            if (r.color) meta.colors[r.id] = r.color;
          });
          doc.printForm = meta;
        });
      }
      case 'print-draft': {
        const data = input;
        return command('manage', 'Lưu nháp mẫu in ' + data.kind, (db) => {
          db.drafts['print-' + data.kind] = K.validateDraft(data);
        });
      }
      default:
        throw Error('Thao tác không hợp lệ.');
    }
  };
  K.execute = (kind, input) => {
    if (K.cloud) return K.cloud.execute(kind, input);
    const op = K.command(kind, input);
    return K.store.transact(op.action, op.run, op.permission === 'settings' ? 'admin' : op.permission);
  };
})(globalThis.KhoBAP);
