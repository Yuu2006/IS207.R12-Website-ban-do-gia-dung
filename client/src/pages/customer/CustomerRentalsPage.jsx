import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { roleLabels } from '../../context/auth-context.js';
import DateField from '../../components/common/DateField.jsx';
import { AlertTriangle, ArrowLeft, CalendarPlus, CheckCircle2, Clock, Package, ShieldCheck, XCircle } from 'lucide-react';
import {
  addDaysString,
  extendRental,
  formatDate,
  formatVnd,
  getRental,
  INSPECTION_CONDITION_LABELS,
  listRentals,
  RENTAL_PAYMENT_STATUS_META,
  RENTAL_STATUS_META,
  resolveRentalImageUrl,
  transitionRental,
} from '../../services/rental-service.js';

const STATUS_TABS = [
  ['', 'Tất cả'],
  ['PENDING_PAYMENT', 'Chờ thanh toán'],
  ['PENDING_CONFIRM', 'Chờ xác nhận'],
  ['CONFIRMED', 'Đã xác nhận'],
  ['DELIVERED', 'Đang thuê'],
  ['OVERDUE', 'Trễ hạn'],
  ['RETURNED', 'Đã thu hồi'],
  ['INSPECTED', 'Đã kiểm tra'],
  ['CLOSED', 'Đã đóng'],
  ['CANCELLED', 'Đã hủy'],
];

// Older history rows stored raw condition codes in the note; show Vietnamese wording for them too.
function humanizeNote(note) {
  return String(note).replace(/Kiểm tra OK\b/, 'Kiểm tra bình thường').replace(/MINOR_DAMAGE/g, 'hư hỏng nhẹ').replace(/MAJOR_DAMAGE/g, 'hư hỏng nặng');
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

function StatusBadge({ status }) {
  const meta = RENTAL_STATUS_META[status] || { label: status, badgeClass: 'bg-gray-100 text-gray-700 border-gray-200' };
  return (
    <span className={`inline-flex items-center rounded-sm border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}>
      {meta.label}
    </span>
  );
}

function PaymentBadge({ status }) {
  const meta = RENTAL_PAYMENT_STATUS_META[status] || { label: status, badgeClass: 'bg-gray-100 text-gray-700' };
  return (
    <span className={`inline-flex items-center rounded-sm px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}>
      {meta.label}
    </span>
  );
}

function CustomerRentalDetailView({ rentalId }) {
  const [rental, setRental] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCancel, setShowCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);

  const [showExtend, setShowExtend] = useState(false);
  const [newEndDate, setNewEndDate] = useState('');
  const [extendNote, setExtendNote] = useState('');
  const [extendBusy, setExtendBusy] = useState(false);

  const [actionMsg, setActionMsg] = useState('');
  const [actionErr, setActionErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const detail = await getRental(rentalId);
      setRental(detail);
      setNewEndDate(addDaysString(detail.endDate, 3));
    } catch (err) {
      setError(err.message || 'Không tìm thấy đơn thuê.');
    } finally {
      setLoading(false);
    }
  }, [rentalId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCancelSubmit(e) {
    e.preventDefault();
    if (!rental || cancelBusy) return;
    if (cancelReason.trim().length < 3) {
      setActionErr('Vui lòng nhập lý do hủy đơn (ít nhất 3 ký tự).');
      return;
    }
    setCancelBusy(true);
    setActionErr('');
    setActionMsg('');
    try {
      const updated = await transitionRental(rental.id, {
        action: 'cancel',
        version: rental.version,
        reason: cancelReason.trim(),
      });
      setRental(updated);
      setShowCancel(false);
      setCancelReason('');
      setActionMsg('Đã hủy đơn thuê thành công.');
    } catch (err) {
      setActionErr(err.message || 'Không thể hủy đơn thuê.');
    } finally {
      setCancelBusy(false);
    }
  }

  async function handleExtendSubmit(e) {
    e.preventDefault();
    if (!rental || extendBusy) return;
    setExtendBusy(true);
    setActionErr('');
    setActionMsg('');
    try {
      const result = await extendRental(rental.id, {
        version: rental.version,
        newEndDate,
        paymentMethod: 'COD',
        note: extendNote.trim(),
      });
      if (result.payment?.redirectUrl) {
        window.location.assign(result.payment.redirectUrl);
        return;
      }
      setRental(result.rental);
      setShowExtend(false);
      setExtendNote('');
      setActionMsg(`Đã gia hạn đơn thuê tới ngày ${result.rental.endDate} (phí thuê cộng thêm: ${formatVnd(result.additionalAmount)}).`);
    } catch (err) {
      setActionErr(err.message || 'Không thể gia hạn đơn thuê.');
    } finally {
      setExtendBusy(false);
    }
  }

  if (loading) return <div className="hc-card p-8 text-center text-sm text-[#667085]" role="status">Đang tải chi tiết đơn thuê…</div>;
  if (error || !rental) {
    return (
      <div className="hc-card p-8" role="alert">
        <p className="text-sm font-medium text-red-700">{error || 'Không tìm thấy đơn thuê.'}</p>
        <Link to="/account/rentals" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#022448] hover:underline">
          <ArrowLeft size={15} /> Quay lại danh sách đơn thuê
        </Link>
      </div>
    );
  }

  const canCancel = Array.isArray(rental.allowedActions) && rental.allowedActions.includes('cancel');
  const canExtend = Array.isArray(rental.allowedActions) && rental.allowedActions.includes('extend');
  const maxExtendDate = addDaysString(rental.startDate, (rental.snapshots?.maxDays || 90) - 1);
  const minExtendDate = addDaysString(rental.endDate, 1);
  const showSettlementBlock = ['RETURNED', 'INSPECTED', 'CLOSED'].includes(rental.rentalStatus)
    || (rental.rentalStatus === 'CANCELLED' && rental.paymentStatus === 'REFUNDED');

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/account/rentals" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#022448] hover:underline">
          <ArrowLeft size={16} /> Danh sách đơn thuê
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={rental.rentalStatus} />
          <PaymentBadge status={rental.paymentStatus} />
        </div>
      </div>

      {rental.isOverdue && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-red-600" />
          <div>
            <strong className="block font-bold">Cảnh báo đơn thuê trễ hạn trả thiết bị!</strong>
            <span>
              Đơn thuê #{rental.code} đã quá ngày kết thúc ({formatDate(rental.endDate)}). Phí trễ hạn được tính {formatVnd(rental.snapshots?.lateFeePerDay)}/ngày/máy khi thu hồi. Vui lòng liên hệ bàn giao thiết bị sớm nhất.
            </span>
          </div>
        </div>
      )}

      {actionMsg && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {actionMsg}
        </div>
      )}
      {actionErr && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionErr}
        </div>
      )}

      <div className="hc-card rounded-2xl p-5">
        <div className="flex flex-col justify-between gap-4 border-b border-[#E5E7EB] pb-4 sm:flex-row sm:items-start">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#667085]">ĐƠN THUÊ #{rental.code}</span>
            <h1 className="mt-1 text-xl font-bold text-[#022448]">{rental.productName}</h1>
            <p className="text-sm text-[#43474E]">
              SKU: <strong>{rental.sku}</strong>{rental.variantName ? ` · ${rental.variantName}` : ''} · Số lượng: <strong>{rental.quantity} máy</strong>
            </p>
            <p className="mt-1 text-sm text-[#1A1C1E]">
              Thời gian thuê: <strong>{formatDate(rental.startDate)}</strong> → <strong>{formatDate(rental.endDate)}</strong> ({rental.rentalDays} ngày)
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {canExtend && (
              <button
                type="button"
                onClick={() => { setShowExtend(v => !v); setShowCancel(false); setActionErr(''); }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#022448] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A5F]"
              >
                <CalendarPlus size={16} /> Gia hạn thuê
              </button>
            )}
            {canCancel && (
              <button
                type="button"
                onClick={() => { setShowCancel(v => !v); setShowExtend(false); setActionErr(''); }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
              >
                <XCircle size={16} /> Hủy đơn thuê
              </button>
            )}
          </div>
        </div>

        {showCancel && canCancel && (
          <form onSubmit={handleCancelSubmit} className="mt-4 rounded-xl border border-red-200 bg-red-50/50 p-4">
            <h3 className="text-sm font-bold text-red-800">Xác nhận hủy đơn thuê trước khi giao</h3>
            <p className="mt-1 text-xs text-[#43474E]">
              Nếu bạn đã thanh toán VNPay, hệ thống sẽ ghi nhận hoàn tiền mô phỏng ngay khi hủy.
            </p>
            <label className="mt-3 block text-xs font-semibold text-[#1A1C1E]">
              Lý do hủy đơn *
              <textarea
                rows={2}
                required
                minLength={3}
                maxLength={500}
                value={cancelReason}
                onChange={e => setCancelReason(e.target.value)}
                placeholder="Nhập lý do hủy đơn thuê…"
                className="mt-1 w-full rounded-xl border border-[#C4C6CF] bg-white p-2.5 text-sm font-normal"
              />
            </label>
            <div className="mt-3 flex gap-2">
              <button type="submit" disabled={cancelBusy} className="rounded-xl bg-red-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {cancelBusy ? 'Đang hủy…' : 'Xác nhận hủy đơn'}
              </button>
              <button type="button" onClick={() => setShowCancel(false)} className="rounded-xl border border-[#C4C6CF] bg-white px-4 py-2 text-xs font-semibold text-[#43474E]">
                Đóng
              </button>
            </div>
          </form>
        )}

        {showExtend && canExtend && (
          <form onSubmit={handleExtendSubmit} className="mt-4 rounded-xl border border-[#C4C6CF] bg-[#FAF9FC] p-4">
            <h3 className="text-sm font-bold text-[#022448]">Yêu cầu gia hạn thời gian thuê</h3>
            <p className="mt-1 text-xs text-[#43474E]">
              Ngày kết thúc hiện tại: <strong>{formatDate(rental.endDate)}</strong>. Tổng số ngày thuê tối đa cho SKU này là <strong>{rental.snapshots?.maxDays} ngày</strong> (tối đa tới {formatDate(maxExtendDate)}).
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-[#1A1C1E]">
                Ngày kết thúc mới *
                <DateField
                  required
                  min={minExtendDate}
                  max={maxExtendDate}
                  value={newEndDate}
                  onChange={setNewEndDate}
                  className="mt-1 w-full rounded-xl border border-[#C4C6CF] bg-white px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold text-[#1A1C1E]">
                Ghi chú (tùy chọn)
                <input
                  type="text"
                  maxLength={500}
                  value={extendNote}
                  onChange={e => setExtendNote(e.target.value)}
                  placeholder="Ví dụ: Cần dùng thêm cuối tuần…"
                  className="mt-1 w-full rounded-xl border border-[#C4C6CF] bg-white px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>
            <div className="mt-3 flex gap-2">
              <button type="submit" disabled={extendBusy || minExtendDate > maxExtendDate} className="rounded-xl bg-[#022448] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {extendBusy ? 'Đang kiểm tra kho & gia hạn…' : 'Xác nhận gia hạn'}
              </button>
              <button type="button" onClick={() => setShowExtend(false)} className="rounded-xl border border-[#C4C6CF] bg-white px-4 py-2 text-xs font-semibold text-[#43474E]">
                Đóng
              </button>
            </div>
          </form>
        )}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#E5E7EB] p-4 text-sm">
            <h3 className="font-semibold text-[#022448]">Thông tin giao nhận</h3>
            <p className="mt-2 font-medium text-[#1A1C1E]">{rental.recipientName} · {rental.recipientPhone}</p>
            <p className="mt-1 text-[#43474E]">{rental.shippingAddress}</p>
            {rental.customerNote && <p className="mt-2 text-xs text-[#667085]">Ghi chú khách: {rental.customerNote}</p>}
            {rental.rejectionReason && <p className="mt-2 text-xs font-medium text-red-700">Lý do từ chối: {rental.rejectionReason}</p>}
            {rental.cancellationReason && <p className="mt-2 text-xs font-medium text-red-700">Lý do hủy: {rental.cancellationReason}</p>}
          </div>

          <div className="rounded-xl border border-[#E5E7EB] p-4 text-sm">
            <h3 className="font-semibold text-[#022448]">Chi tiết phí & tiền cọc (Snapshot)</h3>
            <dl className="mt-2 space-y-1.5">
              <div className="flex justify-between">
                <dt className="text-[#667085]">Đơn giá thuê</dt>
                <dd className="tabular-nums">{formatVnd(rental.snapshots?.dailyPrice)}/ngày</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#667085]">Tổng phí thuê ({rental.rentalDays} ngày)</dt>
                <dd className="font-medium tabular-nums">{formatVnd(rental.totals.rentalSubtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#667085]">Tiền cọc ({rental.quantity} máy)</dt>
                <dd className="font-medium tabular-nums">{formatVnd(rental.totals.depositTotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#667085]">Phí giao hàng</dt>
                <dd className="tabular-nums">{formatVnd(rental.totals.shippingFee)}</dd>
              </div>
              {rental.totals.extensionTotal > 0 && (
                <div className="flex justify-between text-[#022448]">
                  <dt>Phí gia hạn đã cộng gộp</dt>
                  <dd className="tabular-nums">{formatVnd(rental.totals.extensionTotal)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-[#E5E7EB] pt-2 font-bold text-[#022448]">
                <dt>Tổng giá trị đơn thuê</dt>
                <dd className="tabular-nums">{formatVnd(rental.totals.totalAmount)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {showSettlementBlock && (
        <section aria-label="Quyết toán và hoàn cọc" className="hc-card rounded-2xl border-2 border-[#022448]/20 bg-[#EEF2F8]/40 p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck size={20} className="text-[#022448]" />
            <h2 className="text-base font-bold text-[#022448]">Hoàn cọc & Quyết toán sau kiểm tra</h2>
          </div>

          {rental.inspection ? (
            <div className="mt-3 rounded-xl border border-[#C4C6CF] bg-white p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Kết quả kiểm tra kho: <strong className="text-[#022448]">{INSPECTION_CONDITION_LABELS[rental.inspection.condition] || rental.inspection.condition}</strong>
                </span>
                <span className="text-xs text-[#667085]">Kiểm tra lúc: {formatDateTime(rental.inspection.inspectedAt)}</span>
              </div>
              {rental.inspection.note && <p className="mt-1.5 text-[#43474E]">Ghi chú biên bản: {rental.inspection.note}</p>}
              {Array.isArray(rental.inspection.photos) && rental.inspection.photos.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {rental.inspection.photos.map(photo => (
                    <a key={photo} href={resolveRentalImageUrl(photo)} target="_blank" rel="noreferrer">
                      <img src={resolveRentalImageUrl(photo)} alt="Ảnh kiểm tra thiết bị" className="h-16 w-16 rounded-lg border object-cover" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          ) : rental.rentalStatus === 'RETURNED' ? (
            <p className="mt-2 text-sm text-[#43474E]">Thiết bị đã thu hồi về kho, đang chờ nhân viên kho kiểm tra tình trạng để hoàn cọc.</p>
          ) : null}

          <dl className="mt-4 grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-white p-3">
              <dt className="text-xs text-[#667085]">Tiền cọc ban đầu</dt>
              <dd className="mt-1 text-base font-bold tabular-nums text-[#1A1C1E]">{formatVnd(rental.totals.depositTotal)}</dd>
            </div>
            <div className="rounded-xl bg-white p-3">
              <dt className="text-xs text-[#667085]">Phí trễ hạn ({rental.settlement.lateDays} ngày)</dt>
              <dd className="mt-1 text-base font-bold tabular-nums text-amber-700">{rental.settlement.lateFee > 0 ? `−${formatVnd(rental.settlement.lateFee)}` : formatVnd(0)}</dd>
            </div>
            <div className="rounded-xl bg-white p-3">
              <dt className="text-xs text-[#667085]">Khấu trừ hư hỏng</dt>
              <dd className="mt-1 text-base font-bold tabular-nums text-amber-700">{rental.settlement.damageFee > 0 ? `−${formatVnd(rental.settlement.damageFee)}` : formatVnd(0)}</dd>
            </div>
            <div className="rounded-xl bg-white p-3">
              <dt className="text-xs text-[#667085]">
                {rental.settlement.amountOwed > 0 ? 'Số còn nợ cần trả thêm' : 'Tiền hoàn cọc (mô phỏng)'}
              </dt>
              <dd className={`mt-1 text-base font-bold tabular-nums ${rental.settlement.amountOwed > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                {rental.settlement.amountOwed > 0
                  ? formatVnd(rental.settlement.amountOwed)
                  : formatVnd(rental.settlement.depositRefundAmount)}
              </dd>
            </div>
          </dl>

          {rental.settlement.depositRefundedAt && (
            <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 size={15} />
              Đã quyết toán và ghi nhận hoàn cọc mô phỏng lúc {formatDateTime(rental.settlement.depositRefundedAt)} (không phát sinh giao dịch hoàn ngân hàng thật).
            </p>
          )}
          {rental.settlement.amountOwed > 0 && !rental.settlement.debtCollectedAt && (
            <p className="mt-3 text-xs font-semibold text-red-700">
              Khoản khấu trừ vượt tiền cọc {formatVnd(rental.settlement.amountOwed)}. Nhân viên bán hàng sẽ liên hệ để thu phần chênh lệch bằng tiền mặt.
            </p>
          )}
        </section>
      )}

      {rental.handover && (
        <section className="hc-card rounded-2xl p-5 text-sm">
          <h2 className="text-base font-bold text-[#022448]">Biên bản bàn giao thiết bị</h2>
          <p className="mt-1 text-xs text-[#667085]">Thời điểm giao: {formatDateTime(rental.handover.deliveredAt)}</p>
          <p className="mt-2 text-[#1A1C1E]">{rental.handover.note}</p>
          {Array.isArray(rental.handover.photos) && rental.handover.photos.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {rental.handover.photos.map(photo => (
                <a key={photo} href={resolveRentalImageUrl(photo)} target="_blank" rel="noreferrer">
                  <img src={resolveRentalImageUrl(photo)} alt="Ảnh bàn giao" className="h-16 w-16 rounded-lg border object-cover" />
                </a>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="hc-card rounded-2xl p-5">
        <h2 className="text-base font-bold text-[#022448]">Timeline trạng thái đơn thuê</h2>
        <ol className="mt-4 space-y-3 border-l-2 border-[#C4C6CF] pl-4">
          {(rental.history || []).map(entry => {
            const meta = RENTAL_STATUS_META[entry.toStatus] || { label: entry.toStatus };
            return (
              <li key={entry.id} className="relative text-sm">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#022448]" />
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[#022448]">{meta.label}</strong>
                  <span className="text-xs text-[#667085]">· {entry.actorName} ({roleLabels[entry.actorRole] || entry.actorRole})</span>
                  <time className="text-xs text-[#667085]">{formatDateTime(entry.createdAt)}</time>
                </div>
                {entry.note && <p className="mt-0.5 text-[#43474E]">{humanizeNote(entry.note)}</p>}
              </li>
            );
          })}
        </ol>
      </section>
    </section>
  );
}

export default function CustomerRentalsPage() {
  const { rentalId } = useParams();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'Đơn thuê của tôi · HomeCare';
  }, []);

  useEffect(() => {
    if (rentalId) return undefined;
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');

    listRentals({ status, page, pageSize: 10 }, { signal: controller.signal })
      .then(res => {
        if (!active) return;
        setData({
          items: Array.isArray(res?.items) ? res.items : [],
          pagination: res?.pagination || { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
        });
      })
      .catch(err => {
        if (!active || err?.name === 'AbortError') return;
        setError(err.message || 'Không tải được danh sách đơn thuê.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [rentalId, status, page]);

  if (rentalId) {
    return <CustomerRentalDetailView rentalId={rentalId} />;
  }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#667085]">TÀI KHOẢN KHÁCH HÀNG</span>
          <h1 className="text-2xl font-bold text-[#022448]">Đơn thuê của tôi</h1>
          <p className="text-sm text-[#43474E]">Theo dõi lịch giao nhận, gia hạn thuê và quyết toán hoàn tiền cọc.</p>
        </div>
        <Link to="/rentals" className="rounded-xl bg-[#022448] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3A5F]">
          + Thuê thiết bị mới
        </Link>
      </header>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Lọc trạng thái đơn thuê">
        {STATUS_TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => { setStatus(key); setPage(1); }}
            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              status === key ? 'border-[#022448] bg-[#022448] text-white' : 'border-[#C4C6CF] bg-white text-[#43474E] hover:border-[#022448]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="hc-card rounded-2xl p-10 text-center text-sm text-[#667085]" role="status">Đang tải đơn thuê…</div>
      ) : error ? (
        <div className="hc-card rounded-2xl p-8 text-center text-sm text-red-700" role="alert">{error}</div>
      ) : data.items.length === 0 ? (
        <div className="hc-card rounded-2xl p-12 text-center">
          <Package size={36} className="mx-auto text-[#667085]" />
          <h2 className="mt-3 text-base font-bold text-[#1A1C1E]">Chưa có đơn thuê nào</h2>
          <p className="mt-1 text-sm text-[#667085]">Khám phá các thiết bị tủ lạnh, máy giặt, máy lạnh cho thuê ngắn hạn có hoàn cọc.</p>
          <Link to="/rentals" className="mt-4 inline-flex rounded-xl bg-[#022448] px-4 py-2 text-sm font-semibold text-white">
            Xem danh mục cho thuê
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {data.items.map(item => (
            <article
              key={item.id}
              className={`hc-card rounded-2xl border p-4 transition-colors ${
                item.isOverdue ? 'border-red-300 bg-red-50/40' : 'border-[#E5E7EB] hover:border-[#022448]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-[#022448]">#{item.code}</strong>
                  <StatusBadge status={item.rentalStatus} />
                  <PaymentBadge status={item.paymentStatus} />
                </div>
                <span className="flex items-center gap-1 text-xs text-[#667085]">
                  <Clock size={13} /> Đặt lúc {formatDateTime(item.placedAt)}
                </span>
              </div>

              <div className="mt-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3">
                  {item.imageUrl ? (
                    <img src={resolveRentalImageUrl(item.imageUrl)} alt="" className="h-14 w-14 rounded-xl border object-cover" />
                  ) : null}
                  <div>
                    <h3 className="font-semibold text-[#1A1C1E]">{item.productName}</h3>
                    <p className="text-xs text-[#667085]">
                      SKU: {item.sku} · {item.quantity} máy · Lịch thuê: <strong>{formatDate(item.startDate)}</strong> → <strong>{formatDate(item.endDate)}</strong> ({item.rentalDays} ngày)
                    </p>
                    {item.isOverdue && (
                      <p className="mt-1 text-xs font-bold text-red-700">
                        Đang trễ hạn trả thiết bị — vui lòng liên hệ bàn giao lại để hạn chế phí trễ hạn.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-2">
                  <div className="text-right text-sm">
                    <div className="font-bold tabular-nums text-[#022448]">{formatVnd(item.totals.totalAmount)}</div>
                    <div className="text-xs text-[#667085]">Trong đó cọc: {formatVnd(item.totals.depositTotal)}</div>
                  </div>
                  <Link
                    to={`/account/rentals/${item.id}`}
                    className="rounded-xl border border-[#022448] px-3.5 py-1.5 text-xs font-semibold text-[#022448] hover:bg-[#022448] hover:text-white"
                  >
                    Xem timeline & chi tiết
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {data.pagination.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage(p => p - 1)}
            className="rounded-xl border border-[#C4C6CF] bg-white px-3 py-1.5 text-xs disabled:opacity-40"
          >
            Trước
          </button>
          <span className="text-xs text-[#667085]">Trang {data.pagination.page}/{data.pagination.totalPages}</span>
          <button
            type="button"
            disabled={page >= data.pagination.totalPages}
            onClick={() => setPage(p => p + 1)}
            className="rounded-xl border border-[#C4C6CF] bg-white px-3 py-1.5 text-xs disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      )}
    </section>
  );
}
