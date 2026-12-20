import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { Card, Chips, DataTable, PageHead, SearchBox } from '../../components/admin/ui.jsx';
import { Gallery, QuoteBox, StatusBadge, TermMeter, Timeline } from '../../components/warranty/WarrantyParts.jsx';
import { actionLabels, confirmHints, decisionLabels, formatDate, formatDateTime, formatMoney, methodLabels, readApiError, requestStatusLabels, slotLabels, slotOptions } from '../../components/warranty/warranty-labels.js';
import { useAuth } from '../../context/auth-context.js';
import { API_URL } from '../../services/http-client.js';
import { warrantyService } from '../../services/warranty-service.js';
import { sortByCodeThenName } from '../../utils/search-priority.js';
import DateField from '../../components/common/DateField.jsx';
import './warranty.css';

const copy = {
  SALES: { title: 'Yêu cầu bảo hành', subtitle: 'Tiếp nhận, phân công kỹ thuật viên, báo giá và xác nhận trả máy.', empty: 'Chưa có yêu cầu nào khớp bộ lọc.' },
  ADMIN: { title: 'Yêu cầu bảo hành', subtitle: 'Theo dõi toàn bộ phiếu và số liệu xử lý. Quản lý tài khoản kỹ thuật viên tại mục Người dùng.', empty: 'Chưa có yêu cầu nào khớp bộ lọc.' },
  TECHNICIAN: { title: 'Việc của tôi', subtitle: 'Các yêu cầu được giao cho bạn: chẩn đoán, ghi nhật ký và hoàn tất.', empty: 'Hiện chưa có việc nào được giao cho bạn.' },
  WAREHOUSE: { title: 'Đổi máy bảo hành', subtitle: 'Xuất kho máy thay thế và nhận lại máy lỗi cho các yêu cầu đổi máy.', empty: 'Chưa có yêu cầu đổi máy nào.' },
};
const quickFilters = {
  SALES: [['', 'Tất cả'], ['SUBMITTED', 'Chờ tiếp nhận'], ['ACCEPTED', 'Chờ phân công'], ['OUT_OF_WARRANTY', 'Chờ báo giá'], ['COMPLETED', 'Chờ trả máy']],
  TECHNICIAN: [['', 'Tất cả'], ['ASSIGNED', 'Chờ bắt đầu'], ['DIAGNOSING', 'Đang chẩn đoán'], ['REPAIRING', 'Đang sửa'], ['COMPLETED', 'Đã xong']],
  WAREHOUSE: [['', 'Tất cả'], ['REPLACING', 'Chờ xuất kho'], ['COMPLETED', 'Đã đổi'], ['RETURNED', 'Đã trả']],
};
quickFilters.ADMIN = quickFilters.SALES;
const emptyFilters = { status: '', q: '', from: '', to: '', technicianId: '' };
const todayVietnam = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
// Tổng xem trước chỉ để người nhập dễ kiểm tra; số liệu chính thức do server cộng.
const previewTotal = lines => lines.reduce((sum, line) => sum + (/^\d{1,9}$/.test(line.amount.trim()) ? Number(line.amount.trim()) : 0), 0);

// Biểu mẫu cho một thao tác của nhân viên; chỉ hiện sau khi bấm một nút hợp lệ do server liệt kê.
function ActionForm({ request, kind, technicians, busy, error, fieldErrors, onSubmit, onCancel }) {
  const fromAssigned = request.status === 'ASSIGNED';
  const [values, setValues] = useState({
    note: '', diagnosis: '', technicianId: request.technician?.id || '', appointmentDate: request.appointment?.date || request.preferred.date || todayVietnam(),
    appointmentSlot: request.appointment?.slot || request.preferred.slot || 'MORNING', minutes: '',
    lines: [{ description: '', amount: '' }],
  });
  const set = (key, value) => setValues(current => ({ ...current, [key]: value }));
  const setLine = (index, key, value) => setValues(current => ({ ...current, lines: current.lines.map((line, position) => position === index ? { ...line, [key]: value } : line) }));
  const id = name => `wr-act-${name}`;
  const err = key => fieldErrors[key] ? <p className="wr-field__error" role="alert">{fieldErrors[key]}</p> : null;
  const to = kind.to;

  function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (kind.type === 'quote') onSubmit({ lines: values.lines.map(line => ({ description: line.description.trim(), amount: line.amount.trim() })), note: values.note.trim() || undefined });
    else if (kind.type === 'worklog') onSubmit({ note: values.note.trim(), ...(values.minutes ? { minutes: Number(values.minutes) } : {}) });
    else onSubmit({
      to, note: values.note.trim() || undefined,
      ...(to === 'ASSIGNED' ? { technicianId: values.technicianId, appointmentDate: values.appointmentDate, appointmentSlot: values.appointmentSlot } : {}),
      ...(['IN_WARRANTY', 'OUT_OF_WARRANTY'].includes(to) ? { diagnosis: values.diagnosis.trim() } : {}),
    });
  }

  const title = kind.type === 'quote' ? 'Gửi báo giá cho khách' : kind.type === 'worklog' ? 'Ghi nhật ký công việc' : to === 'ASSIGNED' && fromAssigned ? 'Đổi kỹ thuật viên / lịch hẹn' : actionLabels[to];
  const total = previewTotal(values.lines);
  return <form className="wr-action-form" onSubmit={submit} noValidate aria-label={title}>
    <h4>{title}</h4>
    {kind.type === 'transition' && confirmHints[to] && <p className="wr-field__hint" style={{ margin: 0 }}>{confirmHints[to]}</p>}
    {to === 'ASSIGNED' && <>
      <div className="wr-field"><label htmlFor={id('tech')}>Kỹ thuật viên <span aria-hidden="true">*</span></label>
        <select id={id('tech')} value={values.technicianId} onChange={event => set('technicianId', event.target.value)} aria-invalid={Boolean(fieldErrors.technicianId)}>
          <option value="">Chọn kỹ thuật viên</option>{technicians.map(item => <option key={item.id} value={item.id}>{item.fullName} · {item.openJobs} việc đang giữ</option>)}</select>{err('technicianId')}
        {!technicians.length && <span className="wr-field__hint">Chưa có kỹ thuật viên nào. Quản trị viên tạo tài khoản vai trò Kỹ thuật viên tại mục Người dùng.</span>}</div>
      <div className="wr-grid-2"><div className="wr-field"><label htmlFor={id('date')}>Ngày hẹn <span aria-hidden="true">*</span></label><DateField id={id('date')} min={todayVietnam()} value={values.appointmentDate} onChange={value => set('appointmentDate', value)} aria-invalid={Boolean(fieldErrors.appointmentDate)} />{err('appointmentDate')}</div>
        <div className="wr-field"><label htmlFor={id('slot')}>Khung giờ</label><select id={id('slot')} value={values.appointmentSlot} onChange={event => set('appointmentSlot', event.target.value)}>{slotOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>{err('appointmentSlot')}</div></div>
      {request.preferred.date && <span className="wr-field__hint">Khách mong muốn: {formatDate(request.preferred.date)} · {slotLabels[request.preferred.slot]}</span>}
    </>}
    {['IN_WARRANTY', 'OUT_OF_WARRANTY'].includes(to) && <div className="wr-field"><label htmlFor={id('diagnosis')}>Kết luận chẩn đoán <span aria-hidden="true">*</span></label>
      <textarea id={id('diagnosis')} value={values.diagnosis} onChange={event => set('diagnosis', event.target.value)} maxLength={2000} aria-invalid={Boolean(fieldErrors.diagnosis)} placeholder="Nguyên nhân, linh kiện hỏng, vì sao thuộc/không thuộc bảo hành…" />{err('diagnosis')}</div>}
    {kind.type === 'quote' && <div className="wr-field"><span className="wr-label">Các khoản chi phí <span className="wr-req" aria-hidden="true">*</span></span>
      <div className="wr-lines">{values.lines.map((line, index) => <div className="wr-lines__row" key={index}>
        <div className="wr-field"><input aria-label={`Nội dung khoản ${index + 1}`} value={line.description} onChange={event => setLine(index, 'description', event.target.value)} maxLength={255} placeholder="VD: Thay bo mạch điều khiển" aria-invalid={Boolean(fieldErrors[`lines.${index}`])} />{err(`lines.${index}`)}</div>
        <div className="wr-field"><input aria-label={`Số tiền khoản ${index + 1} (đồng)`} inputMode="numeric" value={line.amount} onChange={event => setLine(index, 'amount', event.target.value.replace(/[^\d.]/g, ''))} placeholder="Số tiền (₫)" /></div>
        <button type="button" className="wr-icon-button" aria-label={`Xóa khoản ${index + 1}`} disabled={values.lines.length === 1} onClick={() => setValues(current => ({ ...current, lines: current.lines.filter((_, position) => position !== index) }))}><Trash2 size={15} aria-hidden="true" /></button></div>)}</div>
      {err('lines')}
      <div><button type="button" className="wr-link-button" disabled={values.lines.length >= 10} onClick={() => setValues(current => ({ ...current, lines: [...current.lines, { description: '', amount: '' }] }))}><Plus size={13} aria-hidden="true" style={{ verticalAlign: '-2px' }} /> Thêm khoản</button></div>
      <p className="wr-quote-preview" aria-live="polite">Tổng xem trước <b>{formatMoney(total)}</b><small>Server tính lại tổng khi gửi.</small></p></div>}
    {kind.type === 'worklog' && <div className="wr-grid-2"><div className="wr-field" style={{ gridColumn: '1 / -1' }}><label htmlFor={id('note')}>Việc đã làm <span aria-hidden="true">*</span></label><textarea id={id('note')} value={values.note} onChange={event => set('note', event.target.value)} maxLength={1000} aria-invalid={Boolean(fieldErrors.note)} />{err('note')}</div>
      <div className="wr-field"><label htmlFor={id('minutes')}>Thời gian (phút)</label><input id={id('minutes')} inputMode="numeric" value={values.minutes} onChange={event => set('minutes', event.target.value.replace(/\D/g, '').slice(0, 4))} />{err('minutes')}</div></div>}
    {kind.type !== 'worklog' && <div className="wr-field"><label htmlFor={id('note')}>{to === 'REJECTED' ? <>Lý do từ chối <span aria-hidden="true">*</span></> : 'Ghi chú (không bắt buộc)'}</label>
      <textarea id={id('note')} style={{ minHeight: 64 }} value={values.note} onChange={event => set('note', event.target.value)} maxLength={500} aria-invalid={Boolean(fieldErrors.note)} placeholder={to === 'REJECTED' ? 'Khách sẽ thấy lý do này.' : ''} />{err('note')}</div>}
    {error && <p className="wr-alert wr-alert--error" role="alert"><AlertTriangle size={16} aria-hidden="true" />{error}</p>}
    <div className="wr-actions"><button type="button" className="wr-btn wr-btn--outline wr-btn--sm" onClick={onCancel} disabled={busy}>Hủy bỏ</button>
      <button type="submit" className={`wr-btn wr-btn--sm${to === 'REJECTED' ? ' wr-btn--danger' : ''}`} disabled={busy}>{busy ? 'Đang xử lý…' : kind.type === 'quote' ? 'Gửi báo giá' : kind.type === 'worklog' ? 'Lưu nhật ký' : 'Xác nhận'}</button></div>
  </form>;
}

// Ngăn chi tiết: thông tin, thao tác hợp lệ cho vai trò + trạng thái hiện tại, báo giá, nhật ký và timeline.
function RequestPanel({ request, role, technicians, onClose, onUpdated, onReload }) {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState({ message: '', fields: {} });
  const [message, setMessage] = useState('');
  const ref = useRef(null);
  useEffect(() => { setForm(null); setError({ message: '', fields: {} }); setMessage(''); ref.current?.focus(); }, [request.id]);

  const { actions } = request;
  const staffOnly = role !== 'CUSTOMER';
  async function submit(values) {
    if (busy) return;
    setBusy(true); setError({ message: '', fields: {} }); setMessage('');
    try {
      const result = form.type === 'quote' ? await warrantyService.quote(request.id, { ...values, version: request.version })
        : form.type === 'worklog' ? await warrantyService.addWorkLog(request.id, values)
          : await warrantyService.transition(request.id, { ...values, version: request.version });
      setForm(null);
      setMessage(form.type === 'quote' ? 'Đã gửi báo giá cho khách.' : form.type === 'worklog' ? 'Đã ghi nhật ký công việc.' : `Đã chuyển sang “${requestStatusLabels[values.to]}”.`);
      onUpdated(result.request);
    } catch (failure) {
      const { message: text, code, fields } = readApiError(failure);
      setError({ message: fields && Object.keys(fields).length ? 'Vui lòng kiểm tra các trường được đánh dấu.' : text, fields });
      // Người khác vừa đổi phiếu hoặc kho hết hàng: tải lại để nút bấm khớp trạng thái thật.
      if (['VERSION_CONFLICT', 'INVALID_TRANSITION', 'OUT_OF_STOCK'].includes(code)) { setError({ message: text, fields: {} }); setForm(null); onReload(request.id); }
    } finally { setBusy(false); }
  }

  const hasActions = actions.transitions.length > 0 || actions.canQuote || actions.canAddWorkLog;
  return <aside className="wr-card wr-panel" aria-labelledby="wr-panel-title" tabIndex={-1} ref={ref}>
    <div className="wr-panel__head"><div><span className="wr-eyebrow">Chi tiết yêu cầu</span><h2 id="wr-panel-title">{request.code}</h2></div><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><StatusBadge status={request.status} /><button type="button" className="wr-icon-button" aria-label="Đóng chi tiết" onClick={onClose}><X size={16} aria-hidden="true" /></button></div></div>

    {message && <p className="wr-alert wr-alert--success" role="status"><CheckCircle2 size={16} aria-hidden="true" />{message}</p>}
    {!form && error.message && <p className="wr-alert wr-alert--error" role="alert"><AlertTriangle size={16} aria-hidden="true" />{error.message}</p>}

    <section aria-label="Thao tác">
      <h3>Xử lý</h3>
      {form ? <ActionForm key={`${form.type}-${form.to || ''}`} request={request} kind={form} technicians={technicians} busy={busy} error={error.message} fieldErrors={error.fields} onSubmit={submit} onCancel={() => { setForm(null); setError({ message: '', fields: {} }); }} />
        : hasActions ? <div className="wr-action-bar">
          {actions.transitions.map((to, index) => <button key={to} type="button" className={`wr-btn wr-btn--sm${index > 0 || ['REJECTED', 'CANCELLED'].includes(to) ? ' wr-btn--outline' : ''}`} onClick={() => setForm({ type: 'transition', to })}>{to === 'ASSIGNED' && request.status === 'ASSIGNED' ? 'Đổi kỹ thuật viên / lịch hẹn' : actionLabels[to]}</button>)}
          {actions.canQuote && <button type="button" className="wr-btn wr-btn--sm" onClick={() => setForm({ type: 'quote' })}>Gửi báo giá</button>}
          {actions.canAddWorkLog && <button type="button" className="wr-btn wr-btn--sm wr-btn--outline" onClick={() => setForm({ type: 'worklog' })}>Ghi nhật ký</button>}
        </div> : <p className="wr-field__hint" style={{ margin: 0 }}>{['RETURNED', 'CANCELLED', 'REJECTED', 'CLOSED_UNREPAIRED'].includes(request.status) ? 'Yêu cầu đã đóng, không còn thao tác.' : request.status === 'QUOTED' ? 'Đang chờ khách đồng ý hoặc từ chối báo giá.' : 'Không có thao tác nào dành cho vai trò của bạn ở bước này.'}</p>}
    </section>

    <section aria-label="Thông tin"><h3>Khách & thiết bị</h3>
      <dl className="wr-facts">
        {staffOnly && request.customer && <><div><dt>Khách hàng</dt><dd>{request.customer.name}</dd></div><div><dt>Điện thoại</dt><dd>{request.customer.phone || '—'}</dd></div></>}
        <div className="wr-wide"><dt>Sản phẩm</dt><dd>{request.device.productName} · SKU {request.device.sku}{request.device.serialNumber ? ` · Serial ${request.device.serialNumber}` : ''}</dd></div>
        <div className="wr-wide"><dt>Phiếu bảo hành <code className="wr-code">{request.warranty.code}</code></dt><dd><TermMeter term={request.warranty} /></dd></div>
      </dl></section>

    <section aria-label="Yêu cầu"><h3>Yêu cầu của khách</h3>
      <dl className="wr-facts">
        <div className="wr-wide"><dt>Mô tả lỗi</dt><dd>{request.description}</dd></div>
        <div><dt>Hình thức</dt><dd>{methodLabels[request.method]}</dd></div>
        <div><dt>Khách mong muốn</dt><dd>{formatDate(request.preferred.date)} · {slotLabels[request.preferred.slot] || '—'}</dd></div>
        {request.appointment && <div><dt>Lịch hẹn</dt><dd><b>{formatDate(request.appointment.date)}</b> · {slotLabels[request.appointment.slot]}</dd></div>}
        {request.technician && <div><dt>Kỹ thuật viên</dt><dd>{request.technician.name}</dd></div>}
        {request.serviceAddress && <div className="wr-wide"><dt>Địa chỉ</dt><dd>{request.serviceAddress}</dd></div>}
        <div><dt>Kết luận</dt><dd>{decisionLabels[request.warrantyDecision]}</dd></div>
        {request.paidRepairAccepted && <div><dt>Phí</dt><dd>Khách đã đồng ý sửa tính phí (phiếu hết hạn)</dd></div>}
        {request.diagnosis && <div className="wr-wide"><dt>Chẩn đoán</dt><dd>{request.diagnosis}</dd></div>}
        {request.replacement && <div className="wr-wide"><dt>Đổi máy</dt><dd>Phiếu mới <code className="wr-code">{request.replacement.newWarrantyCode}</code> · nhận lại máy lỗi {formatDateTime(request.replacement.defectiveReceivedAt)}</dd></div>}
      </dl>
      {request.images.length > 0 && <div style={{ marginTop: 12 }}><Gallery images={request.images} apiUrl={API_URL} /></div>}</section>

    {request.quote && <section aria-label="Báo giá"><h3>Báo giá</h3><QuoteBox quote={request.quote} /></section>}
    {request.workLogs.length > 0 && <section aria-label="Nhật ký công việc"><h3>Nhật ký công việc</h3><ul className="wr-logs">{request.workLogs.map(log => <li key={log.id}>{log.note}<small>{log.technicianName} · {formatDateTime(log.at)}{log.minutes ? ` · ${log.minutes} phút` : ''}</small></li>)}</ul></section>}
    <section aria-label="Tiến độ"><h3>Tiến độ xử lý</h3><Timeline steps={request.timeline} /></section>
  </aside>;
}

// Hàng chờ của nhân viên: SALES/ADMIN (tất cả), TECHNICIAN (được giao), WAREHOUSE (đổi máy); dùng chung một trang theo vai trò.
export default function WarrantyQueuePage() {
  const { user } = useAuth();
  const role = user.role;
  const text = copy[role] || copy.SALES;
  const canFilterTechnician = ['SALES', 'ADMIN'].includes(role);
  const [filters, setFilters] = useState(emptyFilters);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [list, setList] = useState({ status: 'loading', items: [], pagination: { page: 1, totalPages: 0, totalItems: 0 } });
  const [stats, setStats] = useState(null);
  const [technicians, setTechnicians] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState({ status: 'idle', request: null });
  const [reloadKey, setReloadKey] = useState(0);
  const listSequence = useRef(0);
  const detailSequence = useRef(0);

  useEffect(() => { document.title = `${text.title} · HomeCare`; }, [text.title]);
  useEffect(() => { const timer = setTimeout(() => { setFilters(current => current.q === search.trim() ? current : { ...current, q: search.trim() }); setPage(1); }, 350); return () => clearTimeout(timer); }, [search]);

  useEffect(() => {
    const current = ++listSequence.current;
    setList(previous => ({ ...previous, status: 'loading' }));
    warrantyService.listRequests({ ...(filters.status && { status: filters.status }), ...(filters.q && { q: filters.q }), ...(filters.from && { from: filters.from }), ...(filters.to && { to: filters.to }), ...(filters.technicianId && canFilterTechnician && { technician_id: filters.technicianId }), page, pageSize: 10 })
      .then(data => { if (current === listSequence.current) setList({ status: 'ready', items: data.items, pagination: data.pagination }); })
      .catch(error => { if (current === listSequence.current) setList(previous => ({ ...previous, status: 'error', message: error.message })); });
  }, [filters, page, reloadKey, canFilterTechnician]);

  useEffect(() => {
    if (!canFilterTechnician) return;
    warrantyService.stats().then(setStats).catch(() => setStats(null));
    warrantyService.listTechnicians().then(data => setTechnicians(data.items)).catch(() => setTechnicians([]));
  }, [canFilterTechnician, reloadKey]);

  const loadDetail = useCallback(async id => {
    const current = ++detailSequence.current;
    setDetail(previous => ({ status: previous.request?.id === id ? 'ready' : 'loading', request: previous.request?.id === id ? previous.request : null }));
    try { const data = await warrantyService.getRequest(id); if (current === detailSequence.current) setDetail({ status: 'ready', request: data.request }); }
    catch (error) { if (current === detailSequence.current) setDetail({ status: error.status === 404 ? 'missing' : 'error', request: null, message: error.message }); }
  }, []);
  useEffect(() => { if (selectedId) loadDetail(selectedId); else setDetail({ status: 'idle', request: null }); }, [selectedId, loadDetail]);

  const setFilter = (key, value) => { setFilters(current => ({ ...current, [key]: value })); setPage(1); };
  const hasFilters = Boolean(filters.status || filters.q || filters.from || filters.to || filters.technicianId);
  const clear = () => { setFilters(emptyFilters); setSearch(''); setPage(1); };
  const panelOpen = Boolean(selectedId);
  const showTechnicianColumn = canFilterTechnician;

  const columns = [
    { key: 'code', label: 'Mã yêu cầu', width: '150px', render: item => <button type="button" className="wr-code-button" aria-current={selectedId === item.id ? 'true' : undefined} onClick={() => setSelectedId(item.id)}>{item.code}</button> },
    { key: 'product', label: 'Sản phẩm', width: 'minmax(0, 2fr)', render: item => <div><b className="ad-strong">{item.productName}</b>{item.customerName && <span className="ad-sub">{item.customerName}</span>}</div> },
    { key: 'status', label: 'Trạng thái', width: '170px', render: item => <StatusBadge status={item.status} /> },
    ...(showTechnicianColumn ? [{ key: 'tech', label: 'Kỹ thuật viên', width: 'minmax(0, 1fr)', render: item => item.technicianName || <span className="ad-muted">Chưa phân công</span> }] : []),
    { key: 'when', label: 'Lịch hẹn', width: '110px', render: item => item.appointmentDate ? formatDate(item.appointmentDate) : <span className="ad-muted">—</span> },
    { key: 'created', label: 'Ngày tạo', width: '110px', render: item => <span className="ad-muted">{formatDate(item.createdAt)}</span> },
  ];

  return <section className="wr-staff">
    <PageHead title={text.title} subtitle={text.subtitle}><button type="button" className="wr-btn wr-btn--outline wr-btn--sm" onClick={() => setReloadKey(key => key + 1)} disabled={list.status === 'loading'}><RefreshCw size={14} aria-hidden="true" />Làm mới</button></PageHead>

    {canFilterTechnician && stats && <div className="wr-kpis" aria-label="Tóm tắt xử lý">
      <div className="wr-kpi"><small>Chờ tiếp nhận</small><b>{stats.byStatus.SUBMITTED}</b></div>
      <div className="wr-kpi"><small>Đang xử lý</small><b>{stats.openCount}</b></div>
      <div className="wr-kpi"><small>Chờ khách xác nhận báo giá</small><b>{stats.byStatus.QUOTED}</b></div>
      <div className="wr-kpi"><small>Thời gian xử lý trung bình</small><b>{stats.averageHandlingHours === null ? '—' : `${stats.averageHandlingHours} giờ`}</b></div>
    </div>}

    <Card title="Bộ lọc" subtitle={hasFilters ? 'Đang áp dụng bộ lọc' : undefined} action={hasFilters ? <button type="button" className="wr-link-button" onClick={clear}>Xóa bộ lọc</button> : undefined}>
      <div style={{ display: 'grid', gap: 12 }}>
        <Chips label="Lọc nhanh theo trạng thái" options={quickFilters[role] || quickFilters.SALES} value={filters.status} onChange={value => setFilter('status', value)} />
        <div className="wr-filters">
          <SearchBox label="Tìm yêu cầu" placeholder="Mã yêu cầu, mã phiếu, khách, sản phẩm…" value={search} onChange={setSearch} />
          <div className="wr-field"><label htmlFor="wr-f-status">Trạng thái</label><select id="wr-f-status" value={filters.status} onChange={event => setFilter('status', event.target.value)}><option value="">Tất cả</option>{Object.entries(requestStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          <div className="wr-field"><label htmlFor="wr-f-from">Từ ngày</label><DateField id="wr-f-from" value={filters.from} max={filters.to || undefined} onChange={value => setFilter('from', value)} /></div>
          <div className="wr-field"><label htmlFor="wr-f-to">Đến ngày</label><DateField id="wr-f-to" value={filters.to} min={filters.from || undefined} onChange={value => setFilter('to', value)} /></div>
          {canFilterTechnician && <div className="wr-field"><label htmlFor="wr-f-tech">Kỹ thuật viên</label><select id="wr-f-tech" value={filters.technicianId} onChange={event => setFilter('technicianId', event.target.value)}><option value="">Tất cả</option>{technicians.map(item => <option key={item.id} value={item.id}>{item.fullName}</option>)}</select></div>}
        </div>
      </div>
    </Card>

    <div className={`wr-staff__layout${panelOpen ? ' has-panel' : ''}`}>
      <div aria-busy={list.status === 'loading'}>
        {list.status === 'error' && <div className="wr-alert wr-alert--error" role="alert"><span>{list.message}</span><button type="button" className="wr-link-button" onClick={() => setReloadKey(key => key + 1)}>Thử lại</button></div>}
        {list.status === 'loading' && !list.items.length && <div className="wr-loading" role="status">Đang tải danh sách…</div>}
        {list.status !== 'loading' && !list.items.length && list.status !== 'error' && <div className="wr-card wr-empty"><ClipboardList size={36} aria-hidden="true" /><h2>{hasFilters ? 'Không có yêu cầu phù hợp' : text.empty}</h2><p>{hasFilters ? 'Thử đổi hoặc xóa bộ lọc để xem thêm yêu cầu.' : 'Yêu cầu mới sẽ xuất hiện tại đây và bạn sẽ nhận thông báo.'}</p>{hasFilters && <button type="button" className="wr-btn wr-btn--outline" onClick={clear}>Xóa bộ lọc</button>}</div>}
        {list.items.length > 0 && <DataTable label="Danh sách yêu cầu bảo hành" cols={columns} rows={sortByCodeThenName(list.items, search, item => [item.requestCode, item.cardCode, item.orderCode, item.id], item => [item.customerName, item.productName])} rowKey={item => item.id} />}
        {list.pagination.totalPages > 1 && <nav className="wr-pager" aria-label="Phân trang"><button type="button" className="wr-btn wr-btn--outline wr-btn--sm" disabled={page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={14} aria-hidden="true" />Trước</button>
          <span>Trang {list.pagination.page} / {list.pagination.totalPages} · {list.pagination.totalItems} yêu cầu</span><button type="button" className="wr-btn wr-btn--outline wr-btn--sm" disabled={page >= list.pagination.totalPages} onClick={() => setPage(value => value + 1)}>Sau<ChevronRight size={14} aria-hidden="true" /></button></nav>}
      </div>

      {panelOpen && <div>
        {detail.status === 'loading' && <div className="wr-card wr-loading" role="status">Đang tải chi tiết…</div>}
        {['missing', 'error'].includes(detail.status) && <div className="wr-card wr-empty"><AlertTriangle size={30} aria-hidden="true" /><h2>{detail.status === 'missing' ? 'Không tìm thấy yêu cầu' : 'Không tải được chi tiết'}</h2><p>{detail.message}</p><button type="button" className="wr-btn wr-btn--outline" onClick={() => setSelectedId('')}>Đóng</button></div>}
        {detail.status === 'ready' && detail.request && <RequestPanel request={detail.request} role={role} technicians={technicians} onClose={() => setSelectedId('')}
          onUpdated={updated => { setDetail({ status: 'ready', request: updated }); setReloadKey(key => key + 1); }} onReload={id => { loadDetail(id); setReloadKey(key => key + 1); }} />}
      </div>}
    </div>
  </section>;
}
