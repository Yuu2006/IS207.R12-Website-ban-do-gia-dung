import { CheckCircle2, Circle } from 'lucide-react';
import { formatDate, formatDateTime, formatMoney, requestStatusLabels, statusTones, termLabels, termText, termTones } from './warranty-labels.js';
import '../../pages/warranty/warranty.css';

export function StatusBadge({ status }) {
  return <span className={`wr-badge wr-badge--${statusTones[status] || 'neutral'}`}>{requestStatusLabels[status] || status}</span>;
}

export function TermBadge({ term }) {
  return <span className={`wr-badge wr-badge--${termTones[term.status]}`}>{termLabels[term.status]}</span>;
}

// Thanh tiến trình thời hạn: phần đã dùng của kỳ bảo hành, kèm số ngày còn lại bằng chữ (không chỉ dựa vào màu).
export function TermMeter({ term }) {
  return <div className="wr-term">
    <div className="wr-term__top"><TermBadge term={term} /><strong>{termText(term)}</strong></div>
    <div className="wr-meter" role="progressbar" aria-label="Thời gian bảo hành đã dùng" aria-valuemin={0} aria-valuemax={100} aria-valuenow={term.progressPercent}><span className={`wr-meter__bar wr-meter__bar--${termTones[term.status]}`} style={{ width: `${term.progressPercent}%` }} /></div>
    <div className="wr-term__dates"><span>Từ {formatDate(term.startsAt)}</span><span>Đến hết {formatDate(term.expiresAt)}</span></div>
  </div>;
}

// Dòng thời gian dọc, mới nhất ở cuối; bước cuối được nhấn mạnh. Khách không thấy tên nhân viên (server không gửi).
export function Timeline({ steps }) {
  return <ol className="wr-timeline" aria-label="Tiến độ xử lý">{steps.map((step, index) => {
    const last = index === steps.length - 1;
    return <li key={step.id} className={last ? 'is-current' : ''}>
      <span className="wr-timeline__dot" aria-hidden="true">{last ? <Circle size={14} fill="currentColor" /> : <CheckCircle2 size={14} />}</span>
      <div><strong>{requestStatusLabels[step.to] || step.to}</strong><time dateTime={step.at}>{formatDateTime(step.at)}</time>
        {(step.actorName || step.actorRole) && <small>{step.actorName || ''}{step.actorName && step.actorRole ? ' · ' : ''}{step.actorRole ? { CUSTOMER: 'Khách hàng', SALES: 'Bán hàng', ADMIN: 'Quản trị', TECHNICIAN: 'Kỹ thuật viên', WAREHOUSE: 'Kho' }[step.actorRole] : ''}</small>}
        {step.note && <p>{step.note}</p>}</div>
    </li>;
  })}</ol>;
}

export function QuoteBox({ quote }) {
  const states = { PENDING: 'Chờ xác nhận', ACCEPTED: 'Đã đồng ý', REJECTED: 'Đã từ chối' };
  return <div className="wr-quote"><div className="wr-quote__head"><strong>Báo giá sửa chữa</strong><span className={`wr-badge wr-badge--${quote.status === 'ACCEPTED' ? 'success' : quote.status === 'REJECTED' ? 'danger' : 'warn'}`}>{states[quote.status] || quote.status}</span></div>
    <ul>{quote.lines.map((line, index) => <li key={index}><span>{line.description}</span><b>{formatMoney(line.amount)}</b></li>)}</ul>
    <div className="wr-quote__total"><span>Tổng cộng</span><strong>{formatMoney(quote.total)}</strong></div>
    <small>Khoản phí này thanh toán trực tiếp khi nhận lại thiết bị, không thu trực tuyến.</small></div>;
}

// Ảnh khách đính kèm; mở ảnh gốc ở thẻ mới.
export function Gallery({ images, apiUrl }) {
  if (!images?.length) return null;
  return <ul className="wr-gallery" aria-label="Ảnh khách đính kèm">{images.map(url => <li key={url}><a href={`${apiUrl}${url}`} target="_blank" rel="noreferrer"><img src={`${apiUrl}${url}`} alt="Ảnh lỗi thiết bị do khách gửi" loading="lazy" /></a></li>)}</ul>;
}
