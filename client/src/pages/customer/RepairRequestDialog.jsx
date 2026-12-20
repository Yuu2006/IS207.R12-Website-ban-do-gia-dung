import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ImagePlus, X } from 'lucide-react';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { TermMeter } from '../../components/warranty/WarrantyParts.jsx';
import { imageRules, methodLabels, newIdempotencyKey, readApiError, slotOptions, validateImages } from '../../components/warranty/warranty-labels.js';
import DateField from '../../components/common/DateField.jsx';
import { listAddresses } from '../../services/user-service.js';
import { warrantyService } from '../../services/warranty-service.js';

// Giờ Việt Nam: ngày hôm nay và hạn chót chọn lịch (khớp quy tắc server: không quá khứ, tối đa 3 tháng).
const vietnamToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const addMonths = (date, months) => { const [y, m, d] = date.split('-').map(Number); const result = new Date(Date.UTC(y, m - 1 + months, d)); return result.toISOString().slice(0, 10); };
const emptyForm = { description: '', method: 'ONSITE', preferredDate: '', preferredSlot: 'MORNING', addressId: '', acceptPaidRepair: false };

// WAR-03: gửi yêu cầu bảo hành cho một thiết bị. Dữ liệu đã nhập được giữ khi lỗi; nút gửi khóa khi đang gửi.
export default function RepairRequestDialog({ warranty, onClose, onCreated }) {
  const [form, setForm] = useState(emptyForm);
  const [files, setFiles] = useState([]);
  const [addresses, setAddresses] = useState({ status: 'loading', items: [] });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const idempotencyKey = useRef(newIdempotencyKey());
  const uploaded = useRef(new Map()); // file → đường dẫn đã tải, tránh tải lại ảnh khi gửi lại sau lỗi
  const expired = warranty.status === 'EXPIRED';
  const today = vietnamToday();
  const preview = useMemo(() => files.map(file => ({ file, url: URL.createObjectURL(file) })), [files]);
  useEffect(() => () => preview.forEach(item => URL.revokeObjectURL(item.url)), [preview]);

  useEffect(() => {
    let active = true;
    listAddresses().then(data => {
      if (!active) return;
      const items = Array.isArray(data) ? data : [];
      setAddresses({ status: 'ready', items });
      const preferred = items.find(item => item.isDefault) || items[0];
      if (preferred) setForm(current => current.addressId ? current : { ...current, addressId: String(preferred.id) });
    }).catch(() => active && setAddresses({ status: 'error', items: [] }));
    return () => { active = false; };
  }, []);

  const set = (key, value) => { setForm(current => ({ ...current, [key]: value })); setErrors(current => ({ ...current, [key]: undefined })); };

  function addFiles(event) {
    const chosen = [...event.target.files];
    event.target.value = '';
    const problem = validateImages(chosen, files.length);
    if (problem) { setErrors(current => ({ ...current, images: problem })); return; }
    setErrors(current => ({ ...current, images: undefined }));
    setFiles(current => [...current, ...chosen]);
  }

  // Kiểm tra sớm để báo từng trường; server vẫn kiểm tra lại toàn bộ.
  function validate() {
    const found = {};
    const text = form.description.trim();
    if (text.length < 20 || text.length > 2000) found.description = 'Mô tả lỗi cần từ 20 đến 2000 ký tự.';
    if (!form.preferredDate) found.preferredDate = 'Chọn ngày mong muốn.';
    else if (form.preferredDate < today) found.preferredDate = 'Ngày mong muốn không được ở trong quá khứ.';
    else if (form.preferredDate > addMonths(today, 3)) found.preferredDate = 'Chỉ đặt lịch trong vòng 3 tháng tới.';
    if (form.method === 'ONSITE' && !form.addressId) found.addressId = 'Chọn địa chỉ để kỹ thuật viên đến sửa.';
    if (expired && !form.acceptPaidRepair) found.acceptPaidRepair = 'Phiếu đã hết hạn, cần đồng ý sửa chữa tính phí để gửi yêu cầu.';
    return found;
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const found = validate();
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length) { document.getElementById(`wr-${Object.keys(found)[0]}`)?.focus(); return; }
    setBusy(true);
    try {
      // Tải ảnh trước; lỗi giữa chừng thì không gửi yêu cầu để khách không tưởng ảnh đã được gửi.
      const images = [];
      for (const file of files) {
        if (!uploaded.current.has(file)) uploaded.current.set(file, await warrantyService.uploadImage(file));
        images.push(uploaded.current.get(file));
      }
      const result = await warrantyService.createRequest({
        warrantyId: warranty.id, description: form.description.trim(), method: form.method, preferredDate: form.preferredDate, preferredSlot: form.preferredSlot,
        ...(form.method === 'ONSITE' ? { addressId: form.addressId } : {}), images, ...(expired ? { acceptPaidRepair: true } : {}),
      }, idempotencyKey.current);
      onCreated(result.request);
    } catch (error) {
      const { message, code, fields, extra } = readApiError(error);
      setErrors(fields);
      if (code === 'REQUEST_ALREADY_OPEN' && extra.requestId) { setFormError(`${message} Mã yêu cầu: ${extra.requestCode}.`); onCreated(null, extra.requestId); return; }
      setFormError(message);
    } finally { setBusy(false); }
  }

  const fieldError = key => errors[key] ? <p className="wr-field__error" id={`wr-${key}-error`} role="alert">{errors[key]}</p> : null;
  const aria = key => ({ 'aria-invalid': Boolean(errors[key]), 'aria-describedby': errors[key] ? `wr-${key}-error` : undefined });
  const count = form.description.trim().length;

  return <Dialog title="Yêu cầu bảo hành" subtitle={warranty.productName} className="ds-dialog--md" onClose={busy ? undefined : onClose}
    footer={<div className="wr-actions" style={{ padding: '12px 24px 20px', width: '100%' }}>
      <button type="button" className="wr-btn wr-btn--outline" onClick={onClose} disabled={busy}>Đóng</button>
      <button type="submit" form="wr-request-form" className="wr-btn" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi yêu cầu'}</button>
    </div>}>
    <form id="wr-request-form" className="wr-form" onSubmit={submit} noValidate>
      <TermMeter term={warranty} />
      {expired && <div className="wr-check"><input id="wr-acceptPaidRepair" type="checkbox" checked={form.acceptPaidRepair} onChange={event => set('acceptPaidRepair', event.target.checked)} {...aria('acceptPaidRepair')} />
        <label htmlFor="wr-acceptPaidRepair"><b>Phiếu đã hết hạn.</b> Tôi hiểu việc sửa chữa sẽ <b>tính phí</b>. Cửa hàng sẽ gửi báo giá để tôi xác nhận trước khi sửa, thanh toán tiền mặt khi nhận lại thiết bị.</label></div>}
      {fieldError('acceptPaidRepair')}
      {formError && <p className="wr-alert wr-alert--error" role="alert"><AlertTriangle size={16} aria-hidden="true" />{formError}</p>}

      <div className="wr-field"><div className="wr-field__row"><label htmlFor="wr-description">Mô tả lỗi <span aria-hidden="true">*</span></label><span className="wr-field__count" aria-live="off">{count}/2000</span></div>
        <textarea id="wr-description" value={form.description} onChange={event => set('description', event.target.value)} maxLength={2000} placeholder="Ví dụ: máy giặt rung mạnh và phát tiếng ồn khi vắt, xuất hiện từ hôm qua…" {...aria('description')} />
        {fieldError('description') || <span className="wr-field__hint">{count < 20 ? `Cần thêm ít nhất ${20 - count} ký tự để kỹ thuật viên hiểu lỗi.` : 'Mô tả càng chi tiết, việc chẩn đoán càng nhanh.'}</span>}</div>

      <fieldset className="wr-field"><legend>Hình thức xử lý</legend>
        <div className="wr-choice">{Object.entries(methodLabels).map(([value, label]) => <label key={value}><input type="radio" name="method" value={value} checked={form.method === value} onChange={() => set('method', value)} /><b>{label}</b>
          <small>{value === 'ONSITE' ? 'Kỹ thuật viên đến địa chỉ của bạn theo lịch hẹn.' : 'Bạn mang thiết bị tới cửa hàng vào ngày đã hẹn.'}</small></label>)}</div></fieldset>

      {form.method === 'ONSITE' && <div className="wr-field"><label htmlFor="wr-addressId">Địa chỉ sửa chữa <span aria-hidden="true">*</span></label>
        <select id="wr-addressId" value={form.addressId} onChange={event => set('addressId', event.target.value)} disabled={addresses.status !== 'ready'} {...aria('addressId')}>
          <option value="">{addresses.status === 'loading' ? 'Đang tải địa chỉ…' : addresses.items.length ? 'Chọn địa chỉ' : 'Chưa có địa chỉ nào'}</option>
          {addresses.items.map(item => <option key={item.id} value={item.id}>{item.recipientName} · {item.addressLine}, {item.province}</option>)}</select>
        {fieldError('addressId') || (addresses.status === 'error' ? <p className="wr-field__error">Không tải được sổ địa chỉ. Hãy đóng và thử lại.</p>
          : addresses.status === 'ready' && !addresses.items.length ? <span className="wr-field__hint">Bạn chưa có địa chỉ. <a href="/addresses">Thêm địa chỉ nhận hàng</a> rồi quay lại, hoặc chọn mang máy tới cửa hàng.</span> : null)}</div>}

      <div className="wr-grid-2">
        <div className="wr-field"><label htmlFor="wr-preferredDate">Ngày mong muốn <span aria-hidden="true">*</span></label>
          <DateField id="wr-preferredDate" min={today} max={addMonths(today, 3)} value={form.preferredDate} onChange={value => set('preferredDate', value)} {...aria('preferredDate')} />{fieldError('preferredDate')}</div>
        <div className="wr-field"><label htmlFor="wr-preferredSlot">Khung giờ</label>
          <select id="wr-preferredSlot" value={form.preferredSlot} onChange={event => set('preferredSlot', event.target.value)}>{slotOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
      </div>

      <div className="wr-field"><span className="wr-label" id="wr-images-label">Ảnh minh họa lỗi <small className="wr-muted">(không bắt buộc, tối đa {imageRules.maxFiles} ảnh JPG/PNG/WebP, mỗi ảnh ≤ 5MB)</small></span>
        <div className="wr-uploads" aria-labelledby="wr-images-label">
          {preview.map(({ file, url }, index) => <div className="wr-upload" key={`${file.name}-${index}`}><img src={url} alt={`Ảnh ${index + 1}: ${file.name}`} /><button type="button" aria-label={`Bỏ ảnh ${file.name}`} disabled={busy} onClick={() => setFiles(current => current.filter((_, position) => position !== index))}><X size={14} aria-hidden="true" /></button></div>)}
          {files.length < imageRules.maxFiles && <label className="wr-upload wr-upload--add"><ImagePlus size={20} aria-hidden="true" /><span>Thêm ảnh</span><input id="wr-images" type="file" accept={imageRules.types.join(',')} multiple onChange={addFiles} disabled={busy} /></label>}
        </div>{fieldError('images')}</div>
    </form>
  </Dialog>;
}
