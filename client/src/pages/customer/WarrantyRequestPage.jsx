import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, RefreshCw } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Gallery, QuoteBox, StatusBadge, TermMeter, Timeline } from '../../components/warranty/WarrantyParts.jsx';
import { decisionLabels, formatDate, formatDateTime, methodLabels, readApiError, requestStatusHints, slotLabels } from '../../components/warranty/warranty-labels.js';
import { API_URL } from '../../services/http-client.js';
import { warrantyService } from '../../services/warranty-service.js';
import AccountSection from '../../components/account/AccountSection.jsx';
import '../warranty/warranty.css';

// Hành động cần xác nhận lần hai để tránh bấm nhầm; nội dung nói rõ hậu quả.
const confirmations = {
  accept: { title: 'Đồng ý báo giá?', body: 'Kỹ thuật viên sẽ bắt đầu sửa chữa. Bạn thanh toán tiền mặt khi nhận lại thiết bị.', label: 'Đồng ý sửa chữa', tone: '' },
  reject: { title: 'Từ chối báo giá?', body: 'Yêu cầu sẽ đóng và thiết bị không được sửa. Bạn có thể gửi yêu cầu mới sau.', label: 'Từ chối báo giá', tone: 'danger' },
  cancel: { title: 'Hủy yêu cầu này?', body: 'Chỉ hủy được khi cửa hàng chưa tiếp nhận. Thao tác không hoàn tác.', label: 'Hủy yêu cầu', tone: 'danger' },
};

// WAR-07: khách theo dõi tiến độ dạng timeline, xem báo giá/đồng ý/từ chối và hủy khi còn chờ tiếp nhận.
export default function WarrantyRequestPage() {
  const { id } = useParams();
  const { state: navState } = useLocation();
  const [request, setRequest] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(navState?.justCreated ? 'Đã gửi yêu cầu. Cửa hàng sẽ phản hồi sớm, bạn sẽ nhận thông báo ở mỗi bước.' : '');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);

  const load = useCallback(async (quiet = false) => {
    const current = ++sequence.current;
    if (!quiet) setStatus('loading');
    try { const data = await warrantyService.getRequest(id); if (current === sequence.current) { setRequest(data.request); setStatus('ready'); } }
    catch (failure) { if (current === sequence.current) { setError(failure.message); setStatus(failure.status === 404 ? 'missing' : 'error'); } }
  }, [id]);
  useEffect(() => { load(); return () => { sequence.current += 1; }; }, [load]);
  useEffect(() => { if (request) document.title = `${request.code} · Bảo hành`; }, [request?.code]);

  async function run(action) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (action === 'cancel') await warrantyService.transition(id, { to: 'CANCELLED', version: request.version });
      else await warrantyService.respondQuote(id, { accept: action === 'accept', version: request.version });
      setConfirm('');
      setNotice(action === 'accept' ? 'Đã đồng ý báo giá. Kỹ thuật viên sẽ bắt đầu sửa chữa.' : action === 'reject' ? 'Đã từ chối báo giá, yêu cầu được đóng.' : 'Đã hủy yêu cầu.');
      await load(true);
    } catch (failure) {
      const { message, code } = readApiError(failure);
      setError(code === 'VERSION_CONFLICT' ? 'Yêu cầu vừa có thay đổi mới. Đã tải lại thông tin, hãy kiểm tra rồi thử lại.' : message);
      setConfirm('');
      if (['VERSION_CONFLICT', 'INVALID_TRANSITION'].includes(code)) await load(true);
    } finally { setBusy(false); }
  }

  if (status === 'loading') return <section className="wr-page"><div className="wr-loading" role="status">Đang tải yêu cầu…</div></section>;
  if (status === 'missing') return <section className="wr-page"><Link className="wr-back" to="/account/warranty"><ChevronLeft size={16} aria-hidden="true" />Bảo hành</Link>
    <div className="wr-card wr-empty"><AlertTriangle size={36} aria-hidden="true" /><h2>Không tìm thấy yêu cầu</h2><p>Yêu cầu không tồn tại hoặc không thuộc tài khoản của bạn.</p><Link className="wr-btn" to="/account/warranty">Về trang Bảo hành</Link></div></section>;
  if (status === 'error') return <section className="wr-page"><Link className="wr-back" to="/account/warranty"><ChevronLeft size={16} aria-hidden="true" />Bảo hành</Link>
    <div className="wr-alert wr-alert--error" role="alert"><span>{error}</span><button type="button" className="wr-link-button" onClick={() => load()}>Thử lại</button></div></section>;

  const canCancel = request.actions.transitions.includes('CANCELLED');
  const needsAction = request.actions.canRespondQuote;
  const confirmation = confirmations[confirm];
  const closedNote = request.timeline.at(-1);

  return <AccountSection eyebrow="Yêu cầu bảo hành" title={request.code} description={<>{request.device.productName} · gửi lúc {formatDateTime(request.createdAt)}</>} documentTitle={false} className="wr-page">
    <Link className="wr-back" to="/account/warranty"><ChevronLeft size={16} aria-hidden="true" />Bảo hành</Link>

    {notice && <p className="wr-alert wr-alert--success" role="status"><CheckCircle2 size={16} aria-hidden="true" />{notice}</p>}
    {error && <p className="wr-alert wr-alert--error" role="alert"><AlertTriangle size={16} aria-hidden="true" />{error}</p>}

    <div className={`wr-status-banner${needsAction ? ' wr-status-banner--warn' : ''}`} style={{ marginBottom: 18 }}>
      <StatusBadge status={request.status} />
      <p>{requestStatusHints[request.status]}{request.status === 'REJECTED' && closedNote?.note ? ` Lý do: ${closedNote.note}` : ''}</p>
      <button type="button" className="wr-btn wr-btn--outline wr-btn--sm" onClick={() => load(true)}><RefreshCw size={14} aria-hidden="true" />Làm mới</button>
    </div>

    <div className="wr-detail">
      <div className="wr-stack">
        {request.quote && <><QuoteBox quote={request.quote} />
          {needsAction && !confirm && <div className="wr-actions"><button type="button" className="wr-btn wr-btn--outline" onClick={() => setConfirm('reject')} disabled={busy}>Từ chối báo giá</button><button type="button" className="wr-btn" onClick={() => setConfirm('accept')} disabled={busy}>Đồng ý sửa chữa</button></div>}</>}

        {confirmation && <div className="wr-action-form" role="alertdialog" aria-labelledby="wr-confirm-title" aria-describedby="wr-confirm-body"><h4 id="wr-confirm-title">{confirmation.title}</h4><p id="wr-confirm-body" className="wr-field__hint" style={{ margin: 0 }}>{confirmation.body}</p>
          <div className="wr-actions"><button type="button" className="wr-btn wr-btn--outline" onClick={() => setConfirm('')} disabled={busy}>Quay lại</button><button type="button" className={`wr-btn${confirmation.tone ? ` wr-btn--${confirmation.tone}` : ''}`} onClick={() => run(confirm)} disabled={busy}>{busy ? 'Đang xử lý…' : confirmation.label}</button></div></div>}

        <section className="wr-card" aria-labelledby="wr-info"><h2 id="wr-info" style={{ marginBottom: 14 }}>Thông tin yêu cầu</h2>
          <dl className="wr-facts">
            <div className="wr-wide"><dt>Mô tả lỗi</dt><dd>{request.description}</dd></div>
            <div><dt>Hình thức</dt><dd>{methodLabels[request.method]}</dd></div>
            <div><dt>Mong muốn</dt><dd>{formatDate(request.preferred.date)} · {slotLabels[request.preferred.slot] || '—'}</dd></div>
            {request.appointment && <div><dt>Lịch hẹn đã xác nhận</dt><dd><b>{formatDate(request.appointment.date)}</b> · {slotLabels[request.appointment.slot] || '—'}</dd></div>}
            {request.technician && <div><dt>Kỹ thuật viên</dt><dd>{request.technician.name}</dd></div>}
            {request.serviceAddress && <div className="wr-wide"><dt>Địa chỉ sửa chữa</dt><dd>{request.serviceAddress}</dd></div>}
            <div><dt>Kết luận</dt><dd>{decisionLabels[request.warrantyDecision]}{request.paidRepairAccepted ? ' · Sửa chữa tính phí (phiếu đã hết hạn khi gửi)' : ''}</dd></div>
            {request.diagnosis && <div className="wr-wide"><dt>Chẩn đoán của kỹ thuật viên</dt><dd>{request.diagnosis}</dd></div>}
            {request.replacement && <div className="wr-wide"><dt>Đổi máy mới</dt><dd>Phiếu bảo hành mới <code className="wr-code">{request.replacement.newWarrantyCode}</code>, giữ nguyên hạn đến {formatDate(request.replacement.newWarrantyExpiresAt)}. Máy lỗi đã được cửa hàng nhận lại.</dd></div>}
          </dl>
          {request.images.length > 0 && <div style={{ marginTop: 14 }}><Gallery images={request.images} apiUrl={API_URL} /></div>}
        </section>

        <section className="wr-card" aria-labelledby="wr-warranty"><h2 id="wr-warranty" style={{ marginBottom: 12 }}>Phiếu bảo hành <code className="wr-code">{request.warranty.code}</code></h2><TermMeter term={request.warranty} /></section>

        {canCancel && !confirm && <div className="wr-actions" style={{ justifyContent: 'flex-start' }}><button type="button" className="wr-btn wr-btn--outline" onClick={() => setConfirm('cancel')} disabled={busy}>Hủy yêu cầu</button><span className="wr-field__hint" style={{ alignSelf: 'center' }}>Chỉ hủy được khi cửa hàng chưa tiếp nhận.</span></div>}
      </div>

      <aside className="wr-card" aria-labelledby="wr-progress"><h2 id="wr-progress" style={{ marginBottom: 16 }}>Tiến độ xử lý</h2><Timeline steps={request.timeline} /></aside>
    </div>
  </AccountSection>;
}
