import { LockKeyhole, Pencil, Plus, Trash2, UnlockKeyhole } from 'lucide-react';
import { useEffect, useState } from 'react';
import ConfirmDialog from '../../components/admin/ConfirmDialog.jsx';
import Modal from '../../components/admin/Modal.jsx';
import { AdminField } from '../../components/admin/SimpleCrud.jsx';
import { Chips, DataTable, PageHead, SearchBox } from '../../components/admin/ui.jsx';
import { workspaceMenus } from '../../layouts/AppShell.jsx';
import { createManagedUser, deleteManagedUser, listManagedUsers, setManagedUserStatus, updateManagedUser } from '../../services/admin-user-service.js';
import { roleLabels } from '../../context/auth-context.js';
import { registerErrors } from '../../utils/account-validation.js';
import { sortByCodeThenName } from '../../utils/search-priority.js';

const blank = { fullName: '', email: '', phone: '', role: 'SALES' };
const roleOptions = Object.entries(roleLabels);
const assignableRoleOptions = roleOptions.filter(([value]) => value !== 'ADMIN');
const creatableRoleOptions = roleOptions.filter(([value]) => value !== 'ADMIN' && value !== 'CUSTOMER');

// Parse UTC MySQL timestamps explicitly so local display and temporary lock comparisons stay accurate in UTC+7.
function parseUtcTimestamp(value) {
  if (!value) return null;
  const text = String(value).trim();
  const iso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : `${text.replace(' ', 'T')}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Format DB timestamps for the admin table without showing a fabricated date for accounts without a successful login.
function dateTime(value, fallback = 'Chưa đăng nhập') {
  if (!value) return fallback;
  const date = parseUtcTimestamp(value);
  return date ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(date) : value;
}

// USR-01: ADMIN-managed accounts; API rechecks role, ownership-sensitive rules and last-admin protection.
export default function UserAdminPage() {
  const [dialog, setDialog] = useState(null);
  const [target, setTarget] = useState(null);
  const [values, setValues] = useState(blank);
  const [reason, setReason] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => { document.title = 'Người dùng · HomeCare'; }, []);
  useEffect(() => {
    const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    let active = true;
    setResult(null);
    setError('');
    listManagedUsers({ q: query, role, status, page, perPage: 10 })
      .then(data => { if (active) setResult(data); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [query, role, status, page, reload]);

  const edit = dialog === 'edit';
  const isEditingAdmin = edit && target?.role === 'ADMIN';
  const modalRoleOptions = isEditingAdmin
    ? [['ADMIN', roleLabels.ADMIN]]
    : edit
      ? assignableRoleOptions
      : creatableRoleOptions;
  const nextStatus = target?.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
  const openAdd = () => {
    setTarget(null); setValues(blank); setErrors({}); setError(''); setDialog('add');
  };
  const openEdit = user => {
    setTarget(user);
    setValues({ fullName: user.fullName, email: user.email, phone: user.phone, role: user.role });
    setErrors({}); setError(''); setDialog('edit');
  };
  const openStatus = user => {
    setTarget(user); setReason(''); setAdminPassword(''); setError(''); setDialog('status');
  };
  const openDelete = user => {
    setTarget(user); setReason(''); setAdminPassword(''); setError(''); setDialog('delete');
  };
  const closeDialog = () => { if (!busy) { setDialog(null); setTarget(null); setAdminPassword(''); } };
  const field = (name, extra) => ({
    field: { id: `managed-user-${name}`, name, ...extra },
    value: values[name], error: errors[name],
    onChange: value => setValues(current => ({ ...current, [name]: value })),
  });

  async function save(event) {
    event.preventDefault();
    const checked = registerErrors({ ...values, password: 'Validation1', confirmPassword: 'Validation1' });
    delete checked.password;
    delete checked.confirmPassword;
    if (edit && values.email.trim().toLowerCase() === (target?.email || '').toLowerCase()) delete checked.email;
    const allowedRoles = modalRoleOptions.map(([value]) => value);
    if (!allowedRoles.includes(values.role)) {
      checked.role = edit
        ? 'Chỉ được cấp vai trò dưới Quản trị viên.'
        : 'Chỉ được tạo tài khoản nhân viên (Bán hàng, Kho hàng, Kỹ thuật viên).';
    }
    setErrors(checked);
    if (Object.keys(checked).length) return;

    setBusy(true); setError(''); setNotice('');
    const payload = { fullName: values.fullName, email: values.email, phone: values.phone, role: values.role };
    try {
      if (edit) {
        await updateManagedUser(target.id, payload);
        setNotice('Đã cập nhật tài khoản.');
      } else {
        const created = await createManagedUser(payload);
        if (created?.temporaryPasswordSent) {
          setNotice(`Đã tạo tài khoản và gửi mật khẩu tạm tới ${values.email.trim()}. Nhân viên hãy kiểm tra email để đăng nhập và đổi mật khẩu.`);
        } else if (created?.temporaryPassword) {
          setNotice(`Đã tạo tài khoản. SMTP chưa được cấu hình — mật khẩu tạm: ${created.temporaryPassword} (hãy gửi cho nhân viên để đăng nhập và đổi mật khẩu).`);
        } else {
          setNotice('Đã tạo tài khoản nhân viên. Không gửi được email mật khẩu tạm, vui lòng kiểm tra cấu hình SMTP.');
        }
      }
      setDialog(null); setTarget(null);
      setReload(value => value + 1);
    } catch (err) {
      setError(err.message);
      setErrors(err.errors || {});
    } finally { setBusy(false); }
  }

  async function confirmStatus() {
    if (!target) return;
    if (nextStatus === 'DISABLED' && !adminPassword.trim()) {
      setError('Vui lòng nhập mật khẩu quản trị viên để xác nhận khóa.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      await setManagedUserStatus(
        target.id,
        nextStatus,
        nextStatus === 'DISABLED' ? { adminPassword } : {}
      );
      setDialog(null); setTarget(null); setAdminPassword('');
      setNotice(nextStatus === 'DISABLED' ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.');
      setReload(value => value + 1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function confirmDelete() {
    if (!target) return;
    if (!adminPassword.trim()) { setError('Vui lòng nhập mật khẩu quản trị viên để xác nhận xóa.'); return; }
    if (reason.trim().length < 3) { setError('Hãy nhập lý do xóa ít nhất 3 ký tự.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await deleteManagedUser(target.id, { adminPassword, reason: reason.trim() });
      setDialog(null); setTarget(null); setAdminPassword(''); setReason('');
      setNotice('Đã xóa tài khoản (xóa mềm và giải phóng email/SĐT để đăng ký mới).');
      setReload(value => value + 1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const columns = [
    { key: 'user', label: 'Người dùng', width: 'minmax(0, 2fr)', render: user => <div className="ad-name"><span><b>{user.fullName}</b><small className="ad-sub">{user.email}{user.phone ? ` · ${user.phone}` : ''}</small></span></div> },
    { key: 'role', label: 'Vai trò', render: user => <span>{roleLabels[user.role] || user.role}</span> },
    { key: 'status', label: 'Trạng thái', render: user => { const lockEndsAt = parseUtcTimestamp(user.lockedUntil); return <span><span className={`hc-badge ${user.status === 'ACTIVE' ? 'hc-badge--in' : 'hc-badge--out'}`}>{user.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khóa'}</span>{user.status === 'DISABLED' && user.lockReason && <small className="ad-sub">{user.lockReason}</small>}{user.status === 'ACTIVE' && lockEndsAt && lockEndsAt > new Date() && <small className="ad-sub">Khóa đăng nhập tạm đến {dateTime(user.lockedUntil, '—')}</small>}</span>; } },
    { key: 'joined', label: 'Ngày tham gia', render: user => <span>{dateTime(user.createdAt, '—')}</span> },
    { key: 'login', label: 'Đăng nhập gần nhất', render: user => <span>{dateTime(user.lastLoginAt, 'Chưa đăng nhập')}</span> },
    { key: 'actions', label: 'Thao tác', width: '148px', render: user => <span className="ad-acts">
      <button className="hc-button hc-button--outline ad-sm" type="button" aria-label={`Sửa ${user.fullName}`} title="Sửa tài khoản" onClick={() => openEdit(user)}><Pencil size={16} aria-hidden="true" /></button>
      <button className={`hc-button hc-button--outline ad-sm${user.status === 'ACTIVE' ? ' ad-icon--danger' : ''}`} type="button" aria-label={`${user.status === 'ACTIVE' ? 'Khóa' : 'Mở khóa'} ${user.fullName}`} title={user.status === 'ACTIVE' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'} onClick={() => openStatus(user)}>{user.status === 'ACTIVE' ? <LockKeyhole size={16} aria-hidden="true" /> : <UnlockKeyhole size={16} aria-hidden="true" />}</button>
      <button className="hc-button hc-button--outline ad-sm ad-icon--danger" type="button" aria-label={`Xóa ${user.fullName}`} title={user.status === 'DISABLED' ? 'Xóa tài khoản (xóa mềm & giải phóng email/SĐT)' : 'Hãy khóa tài khoản trước khi xóa'} disabled={user.status !== 'DISABLED'} onClick={() => openDelete(user)}><Trash2 size={16} aria-hidden="true" /></button>
    </span> },
  ];

  return <section>
    <PageHead title="Người dùng" subtitle="Quản lý tài khoản và bốn vai trò cố định. Khóa tài khoản không xóa lịch sử giao dịch.">
      <button className="hc-button" type="button" onClick={openAdd}><Plus size={18} aria-hidden="true" />Thêm người dùng</button>
    </PageHead>
    {notice && <p className="hc-success" role="status">{notice}</p>}
    {error && !dialog && <p className="hc-error" role="alert">{error} <button className="hc-button hc-button--outline ad-sm" type="button" onClick={() => setReload(value => value + 1)}>Thử lại</button></p>}
    <div className="ad-filters" role="search">
      <SearchBox label="Tìm người dùng theo mã ID hoặc tên" placeholder="Tìm theo mã ID, tên, email hoặc số điện thoại" value={search} onChange={setSearch} />
      <select className="ad-select" aria-label="Trạng thái tài khoản" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="">Mọi trạng thái</option><option value="ACTIVE">Hoạt động</option><option value="DISABLED">Đã khóa</option>
      </select>
    </div>
    <Chips label="Lọc theo vai trò" options={[[ '', 'Tất cả' ], ...roleOptions]} value={role} onChange={value => { setRole(value); setPage(1); }} />
    <DataTable label="Danh sách người dùng" cols={columns} rows={sortByCodeThenName(result?.items || [], search, user => [user.id], user => [user.fullName, user.email, user.phone])} rowKey={user => user.id} empty={result ? 'Không tìm thấy tài khoản phù hợp.' : error ? 'Không tải được danh sách tài khoản.' : 'Đang tải danh sách tài khoản…'} />
    {result && result.pagination.total > 0 && <footer className="ad-foot ad-users-pagination"><span>{result.pagination.total} tài khoản · Trang {page}/{Math.max(result.pagination.totalPages, 1)}</span><span className="hc-actions"><button className="hc-button hc-button--outline ad-sm" type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Trước</button><button className="hc-button hc-button--outline ad-sm" type="button" disabled={page >= result.pagination.totalPages} onClick={() => setPage(value => value + 1)}>Sau</button></span></footer>}

    {(dialog === 'add' || edit) && <Modal wide title={edit ? 'Sửa người dùng' : 'Thêm người dùng'} description={edit ? 'Cập nhật thông tin và vai trò của tài khoản.' : 'Tạo tài khoản nhân viên nội bộ; hệ thống sẽ tự sinh mật khẩu tạm và gửi qua email.'} onClose={closeDialog}>
      <form className="hc-form" noValidate onSubmit={save}>
        {error && <p className="hc-error" role="alert">{error}</p>}
        <div className="hc-form-grid">
          <AdminField {...field('fullName', { label: 'Họ và tên', required: true, maxLength: 150 })} />
          <AdminField {...field('email', { label: 'Email', type: 'email', required: true, maxLength: 255 })} />
          <AdminField {...field('phone', { label: 'Số điện thoại', type: 'tel', maxLength: 20 })} />
          <AdminField {...field('role', { label: 'Vai trò', type: 'select', options: modalRoleOptions, hidePlaceholder: true, required: true })} disabled={busy || isEditingAdmin} />
        </div>
        {values.role && <fieldset className="hc-fieldset"><legend>Menu của vai trò {roleLabels[values.role]} (chỉ đọc)</legend><ul className="hc-box">{(workspaceMenus[values.role] || []).map(([path, title]) => <li key={path}>{title}</li>)}</ul></fieldset>}
        <div className="hc-form-footer"><span /><span className="hc-actions"><button className="hc-button hc-button--outline" type="button" disabled={busy} onClick={closeDialog}>Hủy</button><button className="hc-button" type="submit" disabled={busy}>{busy ? 'Đang lưu…' : edit ? 'Lưu thay đổi' : 'Tạo tài khoản'}</button></span></div>
      </form>
    </Modal>}

    {dialog === 'status' && target && <ConfirmDialog
      icon={nextStatus === 'DISABLED' ? <LockKeyhole size={24} /> : <UnlockKeyhole size={24} />}
      tone={nextStatus === 'DISABLED' ? 'danger' : 'primary'}
      title={nextStatus === 'DISABLED' ? 'Khóa tài khoản này?' : 'Mở khóa tài khoản này?'}
      description={nextStatus === 'DISABLED' ? 'Tài khoản nhân viên bị khóa sẽ bị ẩn toàn bộ chức năng vận hành (chỉ xem được hồ sơ cá nhân và trang cửa hàng). Nhập mật khẩu quản trị viên để xác nhận.' : 'Người dùng có thể sử dụng lại toàn bộ chức năng theo vai trò sau khi mở khóa.'}
      summary={`${target.fullName} · ${target.email}`}
      detail={nextStatus === 'DISABLED' ? 'Lịch sử, đơn hàng và dữ liệu liên quan được giữ nguyên.' : 'Trạng thái khóa đăng nhập tạm do nhập sai mật khẩu được quản lý riêng.'}
      confirmLabel={nextStatus === 'DISABLED' ? 'Khóa tài khoản' : 'Mở khóa'}
      confirmDisabled={nextStatus === 'DISABLED' && !adminPassword.trim()}
      busy={busy} error={error} onConfirm={confirmStatus} onCancel={closeDialog}
    >
      {nextStatus === 'DISABLED' && (
        <AdminField
          field={{ id: 'managed-user-lock-password', name: 'adminPassword', label: 'Mật khẩu quản trị viên', type: 'password', autoComplete: 'new-password', required: true, maxLength: 200, wide: true }}
          value={adminPassword}
          onChange={setAdminPassword}
        />
      )}
    </ConfirmDialog>}

    {dialog === 'delete' && target && <ConfirmDialog
      title="Xóa tài khoản này?"
      description="Tài khoản sẽ bị xóa mềm và ẩn danh email/SĐT để có thể dùng đăng ký tài khoản mới. Thao tác này không thể hoàn tác."
      summary={`${target.fullName} · ${target.email}`}
      detail="Lịch sử đơn hàng, bảo hành và nhật ký hệ thống vẫn được giữ nguyên."
      confirmLabel="Xóa tài khoản"
      confirmDisabled={!adminPassword.trim() || reason.trim().length < 3}
      busy={busy} error={error} onConfirm={confirmDelete} onCancel={closeDialog}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <AdminField
          field={{ id: 'managed-user-delete-password', name: 'adminPassword', label: 'Mật khẩu quản trị viên', type: 'password', autoComplete: 'new-password', required: true, maxLength: 200, wide: true }}
          value={adminPassword}
          onChange={setAdminPassword}
        />
        <AdminField
          field={{ id: 'managed-user-delete-reason', name: 'reason', label: 'Lý do xóa (bắt buộc)', type: 'textarea', required: true, maxLength: 255, wide: true }}
          value={reason}
          onChange={setReason}
        />
      </div>
    </ConfirmDialog>}
  </section>;
}
