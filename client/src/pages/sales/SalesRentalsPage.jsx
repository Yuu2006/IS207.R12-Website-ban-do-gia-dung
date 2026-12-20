import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Chips, DataTable, EmptyCard, KpiCard, PageHead, SearchBox } from '../../components/admin/ui.jsx';
import Modal from '../../components/admin/Modal.jsx';
import {
  formatDate,
  formatVnd,
  getRental,
  INSPECTION_CONDITION_LABELS,
  listRentals,
  RENTAL_PAYMENT_STATUS_META,
  RENTAL_STATUS_META,
  transitionRental,
} from '../../services/rental-service.js';
import { sortByCodeThenName } from '../../utils/search-priority.js';

const SCHEDULE_CHIPS = [
  ['', 'Tất cả đơn thuê'],
  ['pending_action', 'Cần xử lý'],
  ['today_delivery', 'Lịch giao hôm nay'],
  ['today_return', 'Lịch thu hồi hôm nay'],
  ['overdue', 'Trễ hạn (OVERDUE)'],
  ['unpaid_debt', 'Còn nợ cần thu'],
];

const STATUS_FILTERS = [
  ['', 'Mọi trạng thái'],
  ['PENDING_CONFIRM', 'Chờ xác nhận COD'],
  ['CONFIRMED_PENDING', 'Đã trả VNPay · Chờ xác nhận'],
  ['CONFIRMED', 'Đã xác nhận'],
  ['DELIVERED', 'Đang cho thuê'],
  ['OVERDUE', 'Trễ hạn'],
  ['RETURNED', 'Đã thu hồi'],
  ['INSPECTED', 'Đã kiểm tra · Chờ hoàn cọc'],
  ['CLOSED', 'Đã đóng'],
  ['CANCELLED', 'Đã hủy'],
];

export default function SalesRentalsPage() {
  const [schedule, setSchedule] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState({ items: [], summary: null, today: '', pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reason, setReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  useEffect(() => {
    document.title = 'Quản lý đơn thuê · HomeCare';
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listRentals({ schedule, status, search: debouncedSearch, page, pageSize: 15 });
      setData(res);
    } catch (err) {
      setError(err.message || 'Không tải được hàng chờ đơn thuê.');
    } finally {
      setLoading(false);
    }
  }, [schedule, status, debouncedSearch, page]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  async function openDetail(row) {
    setDetailLoading(true);
    setActionError('');
    setActionSuccess('');
    setReason('');
    try {
      const detail = await getRental(row.id);
      setSelected(detail);
    } catch (err) {
      setError(err.message || 'Không tải được chi tiết đơn thuê.');
    } finally {
      setDetailLoading(false);
    }
  }

  async function runAction(actionName, requireReason = false) {
    if (!selected || actionBusy) return;
    if (requireReason && reason.trim().length < 3) {
      setActionError('Vui lòng nhập lý do từ 3 ký tự trở lên.');
      return;
    }
    setActionBusy(true);
    setActionError('');
    setActionSuccess('');
    try {
      const updated = await transitionRental(selected.id, {
        action: actionName,
        version: selected.version,
        reason: reason.trim() || undefined,
        note: reason.trim() || undefined,
      });
      setSelected(updated);
      setReason('');
      setActionSuccess('Đã cập nhật đơn thuê thành công.');
      await loadList();
    } catch (err) {
      setActionError(err.message || 'Thao tác chưa thực hiện được.');
    } finally {
      setActionBusy(false);
    }
  }

  const summary = data.summary || {};

  const columns = [
    {
      key: 'code',
      label: 'Mã đơn thuê',
      width: '165px',
      render: row => (
        <div>
          <b className="ad-strong break-all">#{row.code}</b>
          <span className="ad-sub">{row.paymentMethod} · {RENTAL_PAYMENT_STATUS_META[row.paymentStatus]?.label || row.paymentStatus}</span>
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Khách hàng',
      width: 'minmax(0, 1.1fr)',
      render: row => (
        <div>
          <b className="ad-strong">{row.recipientName}</b>
          <span className="ad-sub">{row.recipientPhone}</span>
        </div>
      ),
    },
    {
      key: 'product',
      label: 'Thiết bị & SL',
      width: 'minmax(0, 1.3fr)',
      render: row => (
        <div>
          <b className="ad-strong">{row.productName}</b>
          <span className="ad-sub">{row.sku} · {row.quantity} máy</span>
        </div>
      ),
    },
    {
      key: 'dates',
      label: 'Lịch giao → trả',
      width: '160px',
      render: row => (
        <div>
          <span>{formatDate(row.startDate)} → <b>{formatDate(row.endDate)}</b></span>
          <span className="ad-sub">{row.rentalDays} ngày</span>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Trạng thái',
      width: '150px',
      render: row => {
        const meta = RENTAL_STATUS_META[row.rentalStatus] || { label: row.rentalStatus, badgeClass: '' };
        return (
          <div>
            <span className={`inline-flex rounded-sm border px-2 py-0.5 text-xs font-semibold ${meta.badgeClass}`}>
              {meta.label}
            </span>
            {row.settlement?.amountOwed > 0 && !row.settlement?.debtCollectedAt && (
              <span className="mt-1 block text-xs font-bold text-red-700">
                Còn nợ: {formatVnd(row.settlement.amountOwed)}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'totals',
      label: 'Tổng / Cọc',
      width: '140px',
      render: row => (
        <div>
          <b className="ad-strong">{formatVnd(row.totals.totalAmount)}</b>
          <span className="ad-sub">Cọc: {formatVnd(row.totals.depositTotal)}</span>
        </div>
      ),
    },
    {
      key: 'action',
      label: 'Xử lý',
      width: '100px',
      render: row => (
        <button type="button" className="hc-button hc-button--outline" onClick={() => void openDetail(row)}>
          Chi tiết
        </button>
      ),
    },
  ];

  return (
    <section>
      <PageHead
        title="Đơn thuê thiết bị"
        subtitle={`Xác nhận/từ chối đơn thuê, theo dõi lịch giao & thu hồi hôm nay (${formatDate(data.today)}), quyết toán hoàn cọc và thu nợ vượt cọc.`}
      />

      <div className="ad-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 16 }}>
        <KpiCard label="Chờ xác nhận" value={summary.pendingConfirm ?? '—'} />
        <KpiCard label="Lịch giao hôm nay" value={summary.todayDeliveries ?? '—'} />
        <KpiCard label="Lịch thu hồi hôm nay" value={summary.todayReturns ?? '—'} />
        <KpiCard label="Trễ hạn (OVERDUE)" value={summary.overdueCount ?? '—'} />
        <KpiCard label="Chờ hoàn cọc" value={summary.awaitingRefund ?? '—'} />
        <KpiCard label="Còn nợ vượt cọc" value={summary.unpaidDebtCount ?? '—'} />
      </div>

      {summary.overdueCount > 0 && (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          <AlertTriangle size={18} className="shrink-0 text-red-600" />
          <span>Có {summary.overdueCount} đơn thuê đang quá hạn trả thiết bị (OVERDUE). Vui lòng liên hệ khách hàng và phối hợp kho thu hồi.</span>
        </div>
      )}

      <div className="ad-filters" role="search" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <SearchBox
          label="Tìm mã đơn thuê, SKU, tên khách, SĐT"
          placeholder="Tìm theo mã RNT..., SKU, tên khách, SĐT..."
          value={search}
          onChange={setSearch}
        />
        <select
          aria-label="Lọc theo trạng thái đơn thuê"
          value={status}
          onChange={e => { setStatus(e.target.value); setPage(1); }}
          className="rounded-xl border border-[#D0D5DD] bg-white px-3 py-2 text-sm"
        >
          {STATUS_FILTERS.map(([val, text]) => <option key={val} value={val}>{text}</option>)}
        </select>
      </div>

      <Chips
        label="Lịch giao nhận & hàng chờ"
        options={SCHEDULE_CHIPS}
        value={schedule}
        onChange={val => { setSchedule(val); setPage(1); }}
      />

      {error && <p className="hc-error" role="alert">{error}</p>}
      {detailLoading && <p role="status" className="hc-muted">Đang mở chi tiết đơn thuê…</p>}

      {loading ? (
        <p role="status" className="hc-muted">Đang tải danh sách đơn thuê…</p>
      ) : data.items.length === 0 ? (
        <EmptyCard>Chưa có đơn thuê nào khớp bộ lọc hiện tại.</EmptyCard>
      ) : (
        <DataTable fit label="Bảng quản lý đơn thuê SALES" cols={columns} rows={sortByCodeThenName(data.items, search, row => [row.code, row.sku, row.id], row => [row.recipientName, row.customerName, row.productName, row.recipientPhone])} rowKey={row => row.id} />
      )}

      {data.pagination?.totalPages > 1 && (
        <nav className="hc-pagination" aria-label="Phân trang đơn thuê">
          <button className="hc-button hc-button--outline" type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Trước</button>
          <span>Trang {data.pagination.page}/{data.pagination.totalPages} · {data.pagination.totalItems} đơn</span>
          <button className="hc-button hc-button--outline" type="button" disabled={page >= data.pagination.totalPages} onClick={() => setPage(p => p + 1)}>Sau</button>
        </nav>
      )}

      {selected && (
        <Modal wide title={`Đơn thuê #${selected.code}`} onClose={() => setSelected(null)}>
          <div className="space-y-4 text-sm">
            {selected.isOverdue && (
              <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-800">
                CẢNH BÁO ĐỎ: Đơn thuê này đã quá ngày kết thúc ({formatDate(selected.endDate)}) nhưng chưa thu hồi!
              </div>
            )}
            {actionSuccess && <p role="status" className="rounded-lg bg-emerald-50 p-2.5 text-xs font-medium text-emerald-800">{actionSuccess}</p>}
            {actionError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-700">{actionError}</p>}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E5E7EB] p-3">
                <strong>Thiết bị & Lịch thuê</strong>
                <p className="mt-1">{selected.productName} ({selected.sku}) × {selected.quantity}</p>
                <p>Từ <b>{formatDate(selected.startDate)}</b> đến <b>{formatDate(selected.endDate)}</b> ({selected.rentalDays} ngày)</p>
                <p className="mt-1">Trạng thái: <b>{RENTAL_STATUS_META[selected.rentalStatus]?.label || selected.rentalStatus}</b></p>
                <p>Thanh toán: <b>{selected.paymentMethod}</b> · {RENTAL_PAYMENT_STATUS_META[selected.paymentStatus]?.label || selected.paymentStatus}</p>
              </div>

              <div className="rounded-xl border border-[#E5E7EB] p-3">
                <strong>Khách nhận & Quyết toán</strong>
                <p className="mt-1">{selected.recipientName} · {selected.recipientPhone}</p>
                <p className="text-xs text-[#667085]">{selected.shippingAddress}</p>
                <p className="mt-1">Phí thuê: <b>{formatVnd(selected.totals.rentalSubtotal)}</b> · Cọc: <b>{formatVnd(selected.totals.depositTotal)}</b></p>
                <p>Phí trễ ({selected.settlement.lateDays} ngày): <b>{formatVnd(selected.settlement.lateFee)}</b> · Hư hỏng: <b>{formatVnd(selected.settlement.damageFee)}</b></p>
                <p className="text-emerald-700">Hoàn cọc: <b>{formatVnd(selected.settlement.depositRefundAmount)}</b></p>
                {selected.settlement.amountOwed > 0 && (
                  <p className="font-bold text-red-700">
                    Khách còn nợ vượt cọc: {formatVnd(selected.settlement.amountOwed)} {selected.settlement.debtCollectedAt ? '(Đã thu tiền mặt)' : '(Chờ thu tiền mặt)'}
                  </p>
                )}
              </div>
            </div>

            {selected.inspection && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs">
                <strong>Biên bản kiểm tra của Kho:</strong> {INSPECTION_CONDITION_LABELS[selected.inspection.condition]} · Khấu trừ {formatVnd(selected.inspection.damageFee)}
                {selected.inspection.note && <p className="mt-1">{selected.inspection.note}</p>}
              </div>
            )}

            <label className="block text-xs font-semibold">
              Ghi chú / Lý do xử lý (bắt buộc khi Từ chối hoặc Hủy)
              <textarea
                rows={2}
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="Nhập ghi chú xác nhận hoặc lý do từ chối..."
                className="mt-1 w-full rounded-xl border border-[#D0D5DD] p-2 text-sm font-normal"
              />
            </label>

            <div className="flex flex-wrap gap-2 border-t border-[#E5E7EB] pt-3">
              {selected.allowedActions?.includes('confirm') && (
                <button type="button" disabled={actionBusy} onClick={() => void runAction('confirm', false)} className="hc-button">
                  {actionBusy ? 'Đang xử lý…' : 'Xác nhận đơn thuê'}
                </button>
              )}
              {selected.allowedActions?.includes('reject') && (
                <button type="button" disabled={actionBusy} onClick={() => void runAction('reject', true)} className="hc-button hc-button--outline" style={{ borderColor: '#B42318', color: '#B42318' }}>
                  Từ chối đơn thuê
                </button>
              )}
              {selected.allowedActions?.includes('cancel') && (
                <button type="button" disabled={actionBusy} onClick={() => void runAction('cancel', true)} className="hc-button hc-button--outline" style={{ borderColor: '#B42318', color: '#B42318' }}>
                  Hủy trước giao
                </button>
              )}
              {selected.allowedActions?.includes('refund_deposit') && (
                <button type="button" disabled={actionBusy} onClick={() => void runAction('refund_deposit', false)} className="hc-button">
                  Hoàn cọc mô phỏng ({formatVnd(selected.settlement.depositRefundAmount)}) & Đóng đơn
                </button>
              )}
              {selected.allowedActions?.includes('collect_debt') && (
                <button type="button" disabled={actionBusy} onClick={() => void runAction('collect_debt', false)} className="hc-button hc-button--outline">
                  Xác nhận đã thu tiền mặt khoản nợ ({formatVnd(selected.settlement.amountOwed + selected.settlement.extensionUnpaidAmount)})
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
