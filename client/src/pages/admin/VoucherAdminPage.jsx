import { Pencil, Plus, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useId, useState } from 'react';
import Modal from '../../components/admin/Modal.jsx';
import { AdminField } from '../../components/admin/SimpleCrud.jsx';
import { Chips, DataTable, PageHead } from '../../components/admin/ui.jsx';
import { formatPrice } from '../../data.js';
import { createVoucher, listVoucherUsages, listVouchers, updateVoucher, voucherPayload } from '../../services/voucher-service.js';
import { toMoneyValue } from '../../utils/money-input.js';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const blank = () => ({ code: '', type: 'percent', value: '', max: '', minOrder: '', limit: '', perUser: '', start: today(), end: '', active: true });
const statusInfo = { RUNNING: ['Đang chạy', 'hc-badge--in'], UPCOMING: ['Sắp diễn ra', 'hc-badge--warn'], ENDED: ['Đã kết thúc', 'hc-badge--mute'], INACTIVE: ['Đã tắt', 'hc-badge--out'] };
const digits = value => value.replace(/\D/g, '');
const dateTime = value => new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
const day = value => value.split('-').reverse().join('/');
const usageColumns = [
  { key: 'time', label: 'Thời gian', width: '130px', render: row => dateTime(row.usedAt) },
  { key: 'code', label: 'Mã voucher', render: row => <span className="ad-strong">{row.code}</span> },
  { key: 'order', label: 'Đơn hàng', width: 'minmax(0, 1.5fr)', title: row => row.orderCode, render: row => row.orderCode },
  { key: 'customer', label: 'Khách hàng', width: 'minmax(0, 1.2fr)', title: row => row.customerName, render: row => row.customerName },
  { key: 'amount', label: 'Số tiền giảm', render: row => formatPrice(Number(row.discountAmount)) },
  { key: 'status', label: 'Trạng thái', width: '150px', title: row => row.released ? 'Đơn đã hủy; lượt voucher được hoàn lại và không tính vào giới hạn sử dụng.' : 'Lượt này đang được tính vào giới hạn sử dụng voucher.', render: row => <span className={`hc-badge ${row.released ? 'hc-badge--mute' : 'hc-badge--info'}`}>{row.released ? 'Đã hoàn lượt' : 'Đang tính lượt'}</span> },
];

// Kiểm tra trực tiếp khi nhập để hỗ trợ người dùng; backend luôn kiểm lại.
function voucherErrors(v) {
  const errors = {};
  if (v.code && !/^[A-Z0-9_-]{3,50}$/.test(v.code)) errors.code = 'Mã gồm 3–50 ký tự: chữ hoa, số, gạch ngang hoặc gạch dưới.';
  if (v.type === 'percent' && v.value && (Number(v.value) < 1 || Number(v.value) > 100)) errors.value = 'Mức giảm theo % từ 1 đến 100.';
  if (v.type === 'amount' && v.value && !/^[1-9]/.test(v.value)) errors.value = 'Mức giảm phải lớn hơn 0.';
  if (v.limit && Number(v.limit) < 1) errors.limit = 'Tổng lượt dùng tối thiểu là 1.';
  if (v.perUser && Number(v.perUser) < 1) errors.perUser = 'Lượt tối đa mỗi khách tối thiểu là 1.';
  if (v.start && v.end && v.end < v.start) errors.end = 'Ngày kết thúc phải sau ngày bắt đầu.';
  return errors;
}

// Lỗi theo trường từ API (tên trường API) → tên ô trên biểu mẫu.
const apiFieldMap = { code: 'code', discountType: 'type', discountValue: 'value', maxDiscount: 'max', minOrderAmount: 'minOrder', usageLimit: 'limit', perCustomerLimit: 'perUser', startsOn: 'start', endsOn: 'end', isActive: 'active' };
const toForm = v => ({ code: v.code, type: v.discountType === 'PERCENT' ? 'percent' : 'amount', value: toMoneyValue(v.discountValue), max: toMoneyValue(v.maxDiscount), minOrder: toMoneyValue(v.minOrderAmount) === '0' ? '' : toMoneyValue(v.minOrderAmount), limit: v.usageLimit === null ? '' : String(v.usageLimit), perUser: v.perCustomerLimit === null ? '' : String(v.perCustomerLimit), start: v.startsOn, end: v.endsOn, active: v.isActive });

function VoucherCard({ voucher, onEdit }) {
  const [label, tone] = statusInfo[voucher.status];
  const amount = voucher.discountType === 'PERCENT' ? `Giảm ${toMoneyValue(voucher.discountValue)}%${voucher.maxDiscount ? `, tối đa ${formatPrice(Number(voucher.maxDiscount))}` : ''}` : `Giảm ${formatPrice(Number(voucher.discountValue))}`;
  return <article className="hc-card ad-card ad-voucher">
    <div className="ad-card-head"><div><h2>{voucher.code}</h2><span className="ad-sub">{amount}</span></div><span className={`hc-badge ${tone}`}>{label}</span></div>
    <dl className="ad-voucher-meta">
      <div><dt>Đơn tối thiểu</dt><dd>{Number(voucher.minOrderAmount) > 0 ? formatPrice(Number(voucher.minOrderAmount)) : 'Không'}</dd></div>
      <div><dt>Đã dùng</dt><dd>{voucher.usedCount}{voucher.usageLimit !== null ? ` / ${voucher.usageLimit}` : ' (không giới hạn)'}</dd></div>
      <div><dt>Mỗi khách</dt><dd>{voucher.perCustomerLimit ?? 'Không giới hạn'}</dd></div>
      <div><dt>Thời hạn</dt><dd>{day(voucher.startsOn)} – {day(voucher.endsOn)}</dd></div>
    </dl>
    <button className="hc-button hc-button--outline" type="button" onClick={() => onEdit(voucher)}><Pencil size={16} aria-hidden="true" />Sửa / bật tắt</button>
  </article>;
}

// PROMO-01 / ADM-PRO-01: ADMIN tạo, sửa, bật/tắt voucher; mã không đổi sau khi tạo; không xóa để giữ lịch sử đơn.
export default function VoucherAdminPage() {
  const [vouchers, setVouchers] = useState(null);
  const [usages, setUsages] = useState([]);
  const [filter, setFilter] = useState('');
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(null);
  const [values, setValues] = useState(blank);
  const [apiErrors, setApiErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const uid = useId();

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [list, recent] = await Promise.all([listVouchers(), listVoucherUsages()]);
      setVouchers(list.items); setUsages(recent.items);
    } catch (error) { setLoadError(error.message); setVouchers(current => current ?? []); }
  }, []);
  useEffect(() => { document.title = 'Voucher · HomeCare'; load(); }, [load]);

  const errors = { ...voucherErrors(values), ...apiErrors };
  const update = (name, value) => { setValues(current => ({ ...current, [name]: value })); setApiErrors(current => ({ ...current, [name]: undefined })); };
  const field = (name, extra = {}) => ({ field: { id: `${uid}-${name}`, name, ...extra }, value: values[name], error: errors[name], onChange: value => update(name, value) });
  const percent = values.type === 'percent';
  const isNew = editing === 'new';
  const open = editing !== null;
  const missing = !values.value || !values.start || !values.end || (isNew && !values.code);
  const hasErrors = Object.values(voucherErrors(values)).some(Boolean);

  function start(voucher) { setEditing(voucher ?? 'new'); setValues(voucher ? toForm(voucher) : blank()); setApiErrors({}); setFormError(''); setNotice(''); }

  async function save(event) {
    event.preventDefault();
    if (saving || missing || hasErrors) return;
    setSaving(true); setFormError(''); setApiErrors({});
    try {
      if (isNew) await createVoucher(voucherPayload(values));
      else await updateVoucher(editing.id, voucherPayload(values, { includeCode: false }));
      setNotice(isNew ? `Đã tạo voucher ${values.code}.` : `Đã cập nhật voucher ${editing.code}.`);
      setEditing(null);
      await load();
    } catch (error) {
      setFormError(error.message);
      setApiErrors(Object.fromEntries(Object.entries(error.errors || {}).map(([key, message]) => [apiFieldMap[key] || key, message])));
    } finally { setSaving(false); }
  }

  const shown = (vouchers || []).filter(voucher => !filter || voucher.status === filter);
  return <section>
    <PageHead title="Voucher" subtitle="Thiết lập mã giảm giá, điều kiện áp dụng và thời hạn. Mỗi đơn chỉ áp dụng một voucher.">
      <button className="hc-button hc-button--outline" type="button" onClick={load}><RefreshCw size={16} aria-hidden="true" />Làm mới</button>
      <button className="hc-button" type="button" onClick={() => start(null)}><Plus size={18} aria-hidden="true" />Tạo voucher</button>
    </PageHead>
    {notice && <p className="hc-success" role="status">{notice}</p>}
    {loadError && <p className="hc-error" role="alert">{loadError} <button className="hc-text-button" type="button" onClick={load}>Thử lại</button></p>}
    <Chips label="Lọc theo trạng thái voucher" options={[['', 'Tất cả'], ['RUNNING', 'Đang chạy'], ['UPCOMING', 'Sắp diễn ra'], ['ENDED', 'Đã kết thúc'], ['INACTIVE', 'Đã tắt']]} value={filter} onChange={setFilter} disabled={!vouchers} />
    <section className="ad-vouchers" aria-label="Danh sách voucher" aria-busy={!vouchers}>
      {!vouchers ? <div className="hc-card ad-empty" role="status"><p>Đang tải voucher…</p></div>
        : shown.length ? shown.map(voucher => <VoucherCard key={voucher.id} voucher={voucher} onEdit={start} />)
          : <div className="hc-card ad-empty"><p>{filter ? 'Không có voucher ở trạng thái này.' : 'Chưa có voucher. Bấm “Tạo voucher” để thêm mã đầu tiên.'}</p></div>}
    </section>
    <section className="hc-card ad-card" aria-labelledby="voucher-usage-title">
      <h2 className="ad-card-title" id="voucher-usage-title">Lượt sử dụng gần đây</h2>
      <p className="hc-muted">Đã hoàn lượt: đơn đã hủy, lượt voucher được trả lại và không còn tính vào giới hạn sử dụng. Số tiền giảm được giữ để tra cứu lịch sử.</p>
      <DataTable bare label="Lượt sử dụng voucher gần đây" cols={usageColumns} rows={usages} rowKey={row => row.id} nowrap minCol={90} empty="Chưa có đơn nào dùng voucher." />
    </section>
    {open && <Modal wide title={isNew ? 'Tạo voucher' : `Sửa voucher ${editing.code}`} description="Thiết lập mã giảm giá, điều kiện áp dụng và thời hạn (theo giờ Việt Nam)." onClose={() => !saving && setEditing(null)}>
      <form className="hc-form" noValidate onSubmit={save}>
        {formError && <p className="hc-error" role="alert">{formError}</p>}
        <AdminField {...field('code', { label: 'Mã voucher', required: true, maxLength: 50 })} disabled={!isNew} onChange={value => update('code', value.toUpperCase().replace(/\s/g, ''))} />
        <fieldset className="hc-fieldset"><legend>Loại giảm giá <span aria-hidden="true">*</span></legend>
          <div className="hc-form-grid">{[['percent', 'Giảm theo %'], ['amount', 'Giảm số tiền']].map(([type, label]) => <label className="hc-seg" key={type}><input type="radio" name={`${uid}-type`} value={type} checked={values.type === type} onChange={() => setValues(current => ({ ...current, type, value: '', max: '' }))} />{label}</label>)}</div></fieldset>
        <div className="hc-form-grid">
          {percent ? <div className="hc-field"><label htmlFor={`${uid}-value`}>Mức giảm <span aria-label="bắt buộc">*</span></label><span className="hc-sufw"><input id={`${uid}-value`} inputMode="numeric" autoComplete="off" maxLength={3} aria-invalid={Boolean(errors.value)} aria-describedby={errors.value ? `${uid}-value-error` : undefined} value={values.value} onChange={event => update('value', digits(event.target.value))} /><span aria-hidden="true">%</span></span>{errors.value && <p className="hc-field-error" id={`${uid}-value-error`}>{errors.value}</p>}</div>
            : <AdminField {...field('value', { label: 'Mức giảm', type: 'money', required: true })} />}
          {percent && <AdminField {...field('max', { label: 'Giảm tối đa', type: 'money' })} />}
          <AdminField {...field('minOrder', { label: 'Đơn tối thiểu', type: 'money' })} />
          <AdminField {...field('limit', { label: 'Tổng lượt dùng', inputMode: 'numeric', maxLength: 9 })} onChange={value => update('limit', digits(value))} />
          <AdminField {...field('perUser', { label: 'Lượt tối đa mỗi khách', inputMode: 'numeric', maxLength: 9 })} onChange={value => update('perUser', digits(value))} />
          <AdminField {...field('start', { label: 'Ngày bắt đầu', type: 'date', required: true })} />
          <AdminField {...field('end', { label: 'Ngày kết thúc', type: 'date', required: true })} />
        </div>
        <AdminField {...field('active', { label: 'Kích hoạt (tắt để ngừng nhận mã ngay)', type: 'checkbox' })} />
        <div className="hc-form-footer"><span className="hc-muted">{!isNew && editing.usedCount > 0 ? `Đã dùng ${editing.usedCount} lượt; đơn cũ giữ nguyên số tiền đã giảm.` : ''}</span><span className="hc-actions"><button className="hc-button hc-button--outline" type="button" disabled={saving} onClick={() => setEditing(null)}>Hủy</button><button className="hc-button" type="submit" disabled={saving || missing || hasErrors}>{saving ? 'Đang lưu…' : isNew ? 'Tạo voucher' : 'Lưu thay đổi'}</button></span></div>
      </form>
    </Modal>}
  </section>;
}
