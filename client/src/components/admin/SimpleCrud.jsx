import { Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { uploadImage } from '../../services/catalog-service.js';
import { formatMoneyInput, parseMoneyInput } from '../../utils/money-input.js';
import DateField from '../common/DateField.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import Modal from './Modal.jsx';
import { DataTable, EmptyCard } from './ui.jsx';

// Ô nhập theo cấu hình; ảnh tải lên qua API rồi điền URL tuyệt đối vào trường; type 'money' giữ giá trị chuỗi DECIMAL và hiển thị 1.500,5 ₫.
export function AdminField({ field, value, onChange, error, disabled }) {
  const id = field.id || `admin-${field.name}`;
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const common = { id, name: field.name, disabled: disabled || uploading, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined };
  async function upload(file) {
    if (!file) return;
    setUploading(true); setUploadError('');
    try { onChange(await uploadImage(file, field.uploadType)); }
    catch (err) { setUploadError(err.message); }
    finally { setUploading(false); }
  }
  if (field.type === 'checkbox') return <label className="hc-check"><input type="checkbox" {...common} checked={Boolean(value)} onChange={event => onChange(event.target.checked)} />{field.label}</label>;
  return <div className={`hc-field${field.wide ? ' hc-field--wide' : ''}`}><label htmlFor={id}>{field.label}{field.required && <span aria-label="bắt buộc"> *</span>}</label>
    {field.type === 'select' ? <select {...common} value={value ?? ''} onChange={event => onChange(event.target.value)}>{!field.hidePlaceholder && <option value="">{field.placeholder || '— Chọn —'}</option>}{field.options.map(([optionValue, label]) => <option key={optionValue} value={optionValue}>{label}</option>)}</select>
      : field.type === 'money' ? <span className="hc-sufw"><input {...common} type="text" inputMode="decimal" autoComplete="off" maxLength={18} value={formatMoneyInput(value)} onChange={event => onChange(parseMoneyInput(event.target.value))} /><span aria-hidden="true">₫</span></span>
      : field.type === 'textarea' ? <textarea {...common} rows={3} value={value ?? ''} onChange={event => onChange(event.target.value)} maxLength={field.maxLength} />
      : field.type === 'date' || field.type === 'datetime-local' ? <DateField {...common} withTime={field.type === 'datetime-local'} min={field.min} max={field.max} value={value ?? ''} onChange={onChange} />
      : <input {...common} type={field.type === 'image' ? 'url' : field.type || 'text'} value={value ?? ''} onChange={event => onChange(event.target.value)} maxLength={field.maxLength} inputMode={field.inputMode} autoComplete={field.autoComplete} />}
    {field.type === 'image' && <><input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Tải ảnh cho ${field.label}`} disabled={disabled || uploading} onChange={event => upload(event.target.files?.[0])} />{uploading && <span className="hc-muted" role="status">Đang tải ảnh…</span>}{uploadError && <span className="hc-field-error" role="alert">{uploadError}</span>}{value && <img className="hc-thumb" src={value} alt="" />}</>}
    {field.hint && !error && <small className="hc-field-hint">{field.hint}</small>}
    {error && <p className="hc-field-error" id={`${id}-error`}>{error}</p>}
  </div>;
}

// Danh sách + form tạo/sửa + xóa mềm cho một collection catalog; không giữ dữ liệu giả khi API lỗi.
export default function SimpleCrud({ title, service, fields, columns, toPayload = values => values, empty, adding }) {
  const blank = Object.fromEntries(fields.map(field => [field.name, field.type === 'checkbox' ? true : '']));
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [values, setValues] = useState(blank);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [removing, setRemoving] = useState(null);

  useEffect(() => {
    let active = true;
    setItems(null); setError('');
    service.list().then(data => { if (active) setItems(data); }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [service, attempt]);

  useEffect(() => { if (adding) edit(null); }, [adding]); // nút "Thêm" ở tiêu đề trang

  function edit(item) {
    setEditing(item?.id ?? 'new');
    setValues(item ? Object.fromEntries(fields.map(field => [field.name, field.type === 'checkbox' ? Boolean(Number(item[field.name])) : (field.type === 'datetime-local' ? (item[field.name] || '').slice(0, 16).replace(' ', 'T') : item[field.name] ?? '')])) : blank);
    setErrors({}); setNotice(''); setError('');
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const missing = Object.fromEntries(fields.filter(field => field.required && !String(values[field.name] ?? '').trim()).map(field => [field.name, `${field.label} bắt buộc.`]));
    setErrors(missing);
    if (Object.keys(missing).length) { document.getElementById(`admin-${Object.keys(missing)[0]}`)?.focus(); return; }
    setBusy(true); setError('');
    try {
      await service.save(editing === 'new' ? null : editing, toPayload(values));
      setNotice(editing === 'new' ? `Đã thêm ${title.toLowerCase()}.` : 'Đã lưu thay đổi.');
      setEditing(null); setAttempt(current => current + 1);
    } catch (err) { setError(err.message); setErrors(err.errors || {}); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (busy) return;
    setBusy(true); setError('');
    try { await service.remove(removing.id); setNotice('Đã ngừng sử dụng.'); setRemoving(null); setAttempt(current => current + 1); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const cols = [...columns.map(([key, label, render], index) => ({ key, label, width: index === 0 ? 'minmax(0, 1.6fr)' : undefined, render: item => render ? render(item) : item[key] })),
    { key: 'actions', label: 'Thao tác', width: '110px', render: item => <div className="ad-acts"><button className="hc-button hc-button--outline ad-icon" type="button" aria-label={`Sửa ${item[columns[0][0]]}`} disabled={busy} onClick={() => edit(item)}><Pencil size={18} aria-hidden="true" /></button><button className="hc-button hc-button--outline ad-icon ad-icon--danger" type="button" aria-label={`Ngừng dùng ${item[columns[0][0]]}`} disabled={busy} onClick={() => { setError(''); setRemoving(item); }}><Trash2 size={18} aria-hidden="true" /></button></div> }];

  return <>
    {notice && <p className="hc-success" role="status">{notice}</p>}
    {error && editing === null && !removing && <p className="hc-error" role="alert">{error} {!items && <button className="hc-text-button" type="button" onClick={() => setAttempt(current => current + 1)}>Thử lại</button>}</p>}
    {editing !== null && <Modal title={editing === 'new' ? `Thêm ${title.toLowerCase()}` : `Sửa ${title.toLowerCase()} #${editing}`} onClose={() => setEditing(null)}><form className="hc-form" noValidate onSubmit={save}>
      {error && <p className="hc-error" role="alert">{error}</p>}
      <div className="hc-form-grid">{fields.map(field => <AdminField key={field.name} field={field} value={values[field.name]} error={errors[field.name]} disabled={busy} onChange={value => { setValues(current => ({ ...current, [field.name]: value })); setErrors(current => ({ ...current, [field.name]: '' })); }} />)}</div>
      <div className="hc-form-footer"><button className="hc-button hc-button--outline" type="button" disabled={busy} onClick={() => setEditing(null)}>Hủy</button><button className="hc-button" type="submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button></div>
    </form></Modal>}
    {removing && <ConfirmDialog title={`Ngừng sử dụng ${title.toLowerCase()} này?`} description="Dữ liệu được xóa mềm, lịch sử giữ nguyên." summary={String(removing[columns[0][0]])} confirmLabel="Ngừng sử dụng" busy={busy} error={error} onConfirm={remove} onCancel={() => { setRemoving(null); setError(''); }} />}
    {!items && !error && <p className="hc-muted" role="status">Đang tải…</p>}
    {items?.length === 0 && <EmptyCard>{empty}</EmptyCard>}
    {items?.length > 0 && <DataTable label={`Danh sách ${title.toLowerCase()}`} cols={cols} rows={items} rowKey={item => item.id} />}
  </>;
}
