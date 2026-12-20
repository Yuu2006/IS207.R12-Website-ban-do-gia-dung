import { useCallback, useEffect, useState } from 'react';
import { Chips, DataTable, EmptyCard, KpiCard, PageHead, SearchBox } from '../../components/admin/ui.jsx';
import Modal from '../../components/admin/Modal.jsx';
import { sortByCodeThenName } from '../../utils/search-priority.js';
import {
  calculatePreviewSettlement,
  formatDate,
  formatVnd,
  getRental,
  INSPECTION_CONDITION_LABELS,
  inspectRental,
  listRentals,
  RENTAL_STATUS_META,
  resolveRentalImageUrl,
  transitionRental,
  uploadRentalPhoto,
} from '../../services/rental-service.js';

const WAREHOUSE_FILTERS = [
  ['', 'Tất cả'],
  ['CONFIRMED', 'Chờ xuất kho bàn giao'],
  ['DELIVERED', 'Đang cho thuê'],
  ['OVERDUE', 'Trễ hạn cần thu hồi'],
  ['RETURNED', 'Đã thu hồi · Chờ kiểm tra'],
  ['INSPECTED', 'Đã kiểm tra · Chờ hoàn cọc'],
  ['CLOSED', 'Đã đóng'],
];

export default function WarehouseRentalsPage() {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState({ items: [], summary: null, today: '', pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState(null);
  const [handoverNote, setHandoverNote] = useState('');
  const [codCollected, setCodCollected] = useState(false); // never pre-ticked: the warehouse must confirm the cash
  const [returnNote, setReturnNote] = useState('');

  const [condition, setCondition] = useState('OK');
  const [damageFeeInput, setDamageFeeInput] = useState('0');
  const [writeOffQty, setWriteOffQty] = useState(1);
  const [inspectNote, setInspectNote] = useState('');

  const [photos, setPhotos] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');
  const [modalSuccess, setModalSuccess] = useState('');

  useEffect(() => {
    document.title = 'Giao & thu hồi thuê · HomeCare';
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listRentals({ status, search: debouncedSearch, page, pageSize: 15 });
      setData(res);
    } catch (err) {
      setError(err.message || 'Không tải được danh sách giao & thu hồi thuê.');
    } finally {
      setLoading(false);
    }
  }, [status, debouncedSearch, page]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  async function openOrder(row) {
    setModalError('');
    setModalSuccess('');
    setPhotos([]);
    try {
      const detail = await getRental(row.id);
      setSelected(detail);
      setHandoverNote('Thiết bị hoạt động tốt, đầy đủ phụ kiện, vỏ ngoài nguyên vẹn.');
      setCodCollected(false);
      setReturnNote('Đã thu hồi thiết bị về kho thuê.');
      setCondition('OK');
      setDamageFeeInput('0');
      setWriteOffQty(detail.quantity || 1);
      setInspectNote('');
    } catch (err) {
      setError(err.message || 'Không mở được biên bản đơn thuê.');
    }
  }

  async function handleFileSelect(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    if (photos.length + files.length > 5) {
      setModalError('Tối đa 5 ảnh cho mỗi biên bản.');
      return;
    }
    setUploading(true);
    setModalError('');
    try {
      const uploaded = [];
      for (const file of files) {
        uploaded.push(await uploadRentalPhoto(file));
      }
      setPhotos(prev => [...prev, ...uploaded]);
    } catch (err) {
      setModalError(err.message || 'Tải ảnh lên thất bại.');
    } finally {
      setUploading(false);
    }
  }

  async function submitDeliver() {
    if (!selected || busy) return;
    setBusy(true);
    setModalError('');
    setModalSuccess('');
    try {
      const updated = await transitionRental(selected.id, {
        action: 'deliver',
        version: selected.version,
        handoverNote: handoverNote.trim(),
        photos,
        ...(selected.paymentMethod === 'COD' ? { codCollected } : {}),
      });
      setSelected(updated);
      setPhotos([]);
      setModalSuccess('Đã xuất kho bàn giao thiết bị thuê.');
      await loadList();
    } catch (err) {
      setModalError(err.message || 'Không thể bàn giao thiết bị.');
    } finally {
      setBusy(false);
    }
  }

  async function submitReturn() {
    if (!selected || busy) return;
    setBusy(true);
    setModalError('');
    setModalSuccess('');
    try {
      const updated = await transitionRental(selected.id, {
        action: 'return',
        version: selected.version,
        returnNote: returnNote.trim(),
      });
      setSelected(updated);
      setModalSuccess('Đã thu hồi thiết bị nhập lại kho thuê. Hãy tiến hành kiểm tra tình trạng bên dưới.');
      await loadList();
    } catch (err) {
      setModalError(err.message || 'Không thể ghi nhận thu hồi.');
    } finally {
      setBusy(false);
    }
  }

  async function submitInspect() {
    if (!selected || busy) return;
    const damageFee = condition === 'OK' ? 0 : Number(damageFeeInput || 0);
    if (condition === 'MINOR_DAMAGE' && !(damageFee > 0)) {
      setModalError('Hư hỏng nhẹ cần nhập khoản khấu trừ lớn hơn 0, hoặc chọn OK nếu máy không hư hỏng.');
      return;
    }
    setBusy(true);
    setModalError('');
    setModalSuccess('');
    try {
      const updated = await inspectRental(selected.id, {
        version: selected.version,
        condition,
        damageFee,
        note: inspectNote.trim(),
        photos,
        ...(condition === 'MAJOR_DAMAGE' ? { writeOffQuantity: Number(writeOffQty) } : {}),
      });
      setSelected(updated);
      setPhotos([]);
      setModalSuccess('Đã lưu biên bản kiểm tra tình trạng thiết bị.');
      await loadList();
    } catch (err) {
      setModalError(err.message || 'Không thể lưu kết quả kiểm tra.');
    } finally {
      setBusy(false);
    }
  }

  async function submitRefundClose() {
    if (!selected || busy) return;
    setBusy(true);
    setModalError('');
    setModalSuccess('');
    try {
      const updated = await transitionRental(selected.id, {
        action: 'refund_deposit',
        version: selected.version,
      });
      setSelected(updated);
      setModalSuccess('Đã ghi nhận hoàn cọc mô phỏng và đóng đơn thuê.');
      await loadList();
    } catch (err) {
      setModalError(err.message || 'Không thể hoàn cọc đơn thuê.');
    } finally {
      setBusy(false);
    }
  }

  const summary = data.summary || {};
  const previewDamage = condition === 'OK' ? 0 : Math.max(0, Number(damageFeeInput || 0) || 0);
  const previewSettlement = selected
    ? calculatePreviewSettlement(selected.totals.depositTotal, selected.settlement.lateFee, previewDamage)
    : { refund: 0, owed: 0 };

  const columns = [
    {
      key: 'code',
      label: 'Mã đơn thuê',
      width: '155px',
      render: row => (
        <div>
          <b className="ad-strong break-all">#{row.code}</b>
          <span className="ad-sub">{row.paymentMethod}</span>
        </div>
      ),
    },
    {
      key: 'sku',
      label: 'Thiết bị / SKU',
      width: 'minmax(0, 1.4fr)',
      render: row => (
        <div>
          <b className="ad-strong">{row.productName}</b>
          <span className="ad-sub">{row.sku} · SL: {row.quantity} máy</span>
        </div>
      ),
    },
    {
      key: 'customer',
      label: 'Người nhận & Địa chỉ',
      width: 'minmax(0, 1.3fr)',
      render: row => (
        <div>
          <b className="ad-strong">{row.recipientName} ({row.recipientPhone})</b>
          <span className="ad-sub">{row.shippingAddress}</span>
        </div>
      ),
    },
    {
      key: 'dates',
      label: 'Ngày giao → trả',
      width: '165px',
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
      width: '165px',
      render: row => {
        const meta = RENTAL_STATUS_META[row.rentalStatus] || { label: row.rentalStatus, badgeClass: '' };
        return <span className={`inline-flex rounded-sm border px-2 py-0.5 text-xs font-semibold ${meta.badgeClass}`}>{meta.label}</span>;
      },
    },
    {
      key: 'act',
      label: 'Tác vụ kho',
      width: '130px',
      render: row => (
        <button type="button" className="hc-button hc-button--outline" onClick={() => void openOrder(row)}>
          {row.rentalStatus === 'CONFIRMED'
            ? 'Bàn giao'
            : ['DELIVERED', 'OVERDUE'].includes(row.rentalStatus)
              ? 'Thu hồi'
              : row.rentalStatus === 'RETURNED'
                ? 'Kiểm tra'
                : 'Biên bản'}
        </button>
      ),
    },
  ];

  return (
    <section>
      <PageHead
        title="Giao & thu hồi thiết bị thuê"
        subtitle="Xuất kho bàn giao, thu hồi về kho thuê và kiểm tra tình trạng để khấu trừ/hoàn cọc."
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12, marginBottom: 16 }}>
        <KpiCard label="Chờ bàn giao hôm nay" value={summary.todayDeliveries ?? '—'} />
        <KpiCard label="Đến hạn thu hồi hôm nay" value={summary.todayReturns ?? '—'} />
        <KpiCard label="Trễ hạn (OVERDUE)" value={summary.overdueCount ?? '—'} />
        <KpiCard label="Chờ kiểm tra tình trạng" value={summary.awaitingInspection ?? '—'} />
        <KpiCard label="Chờ hoàn cọc" value={summary.awaitingRefund ?? '—'} />
      </div>

      <div className="ad-filters" role="search" style={{ marginBottom: 12 }}>
        <SearchBox label="Tìm mã đơn thuê, SKU, tên khách" placeholder="Nhập mã RNT..., SKU hoặc tên người nhận" value={search} onChange={setSearch} />
      </div>

      <Chips label="Lọc công việc kho thuê" options={WAREHOUSE_FILTERS} value={status} onChange={val => { setStatus(val); setPage(1); }} />

      {error && <p className="hc-error" role="alert">{error}</p>}

      {loading ? (
        <p role="status" className="hc-muted">Đang tải danh sách công việc kho thuê…</p>
      ) : data.items.length === 0 ? (
        <EmptyCard>Không có đơn thuê nào cần xử lý theo bộ lọc hiện tại.</EmptyCard>
      ) : (
        <DataTable label="Bảng giao và thu hồi thiết bị thuê" cols={columns} rows={sortByCodeThenName(data.items, search, row => [row.code, row.sku, row.id], row => [row.recipientName, row.productName, row.recipientPhone])} rowKey={r => r.id} />
      )}

      {selected && (
        <Modal wide title={`Biên bản kho · Đơn thuê #${selected.code}`} onClose={() => setSelected(null)}>
          <div className="space-y-4 text-sm">
            {modalSuccess && <p role="status" className="rounded-lg bg-emerald-50 p-2.5 text-xs font-medium text-emerald-800">{modalSuccess}</p>}
            {modalError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-700">{modalError}</p>}

            <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs">
              <div className="font-bold text-[#022448]">{selected.productName} · SKU {selected.sku} × {selected.quantity} máy</div>
              <div>Khách nhận: {selected.recipientName} ({selected.recipientPhone}) — {selected.shippingAddress}</div>
              <div>Thời hạn thuê: <b>{formatDate(selected.startDate)}</b> → <b>{formatDate(selected.endDate)}</b> · Trạng thái: <b>{RENTAL_STATUS_META[selected.rentalStatus]?.label}</b></div>
              <div>Tổng đơn: <b>{formatVnd(selected.totals.totalAmount)}</b> (Tiền cọc: <b>{formatVnd(selected.totals.depositTotal)}</b>)</div>
            </div>

            {selected.rentalStatus === 'CONFIRMED' && (
              <div className="space-y-3 rounded-xl border border-[#D0D5DD] p-3.5">
                <h3 className="font-bold text-[#022448]">1. Xuất kho bàn giao</h3>
                <label className="block text-xs font-semibold">
                  Biên bản tình trạng trước khi bàn giao *
                  <textarea
                    rows={3}
                    value={handoverNote}
                    onChange={e => setHandoverNote(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal"
                  />
                </label>

                <div>
                  <label className="block text-xs font-semibold">
                    Ảnh tình trạng khi bàn giao (tùy chọn, tối đa 5 ảnh)
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading || busy} onChange={handleFileSelect} className="mt-1 block text-xs font-normal" />
                  </label>
                  {photos.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {photos.map(p => <img key={p} src={resolveRentalImageUrl(p)} alt="" className="h-14 w-14 rounded-lg border object-cover" />)}
                    </div>
                  )}
                </div>

                {selected.paymentMethod === 'COD' && (
                  <label className="flex items-center gap-2 rounded-lg bg-amber-50 p-2.5 text-xs font-semibold text-amber-900">
                    <input type="checkbox" checked={codCollected} onChange={e => setCodCollected(e.target.checked)} />
                    <span>Xác nhận đã thu đủ tiền COD (Phí thuê + Tiền cọc): {formatVnd(selected.totals.totalAmount)}</span>
                  </label>
                )}

                <button type="button" disabled={busy || uploading || (selected.paymentMethod === 'COD' && !codCollected)} onClick={() => void submitDeliver()} className="hc-button">
                  {busy ? 'Đang xuất kho…' : 'Xác nhận bàn giao & Xuất kho thuê'}
                </button>
              </div>
            )}

            {['DELIVERED', 'OVERDUE'].includes(selected.rentalStatus) && (
              <div className="space-y-3 rounded-xl border border-[#D0D5DD] p-3.5">
                <h3 className="font-bold text-[#022448]">2. Thu hồi thiết bị về kho thuê</h3>
                {selected.rentalStatus === 'OVERDUE' && (
                  <p className="rounded-lg bg-red-50 p-2 text-xs font-semibold text-red-700">
                    Đơn đã quá ngày kết thúc ({formatDate(selected.endDate)}). Hệ thống sẽ tự động tính số ngày trễ và phí trễ hạn khi xác nhận thu hồi.
                  </p>
                )}
                <label className="block text-xs font-semibold">
                  Ghi chú thu hồi
                  <textarea
                    rows={2}
                    value={returnNote}
                    onChange={e => setReturnNote(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal"
                  />
                </label>
                <button type="button" disabled={busy} onClick={() => void submitReturn()} className="hc-button">
                  {busy ? 'Đang nhập kho…' : 'Xác nhận đã thu hồi về kho thuê'}
                </button>
              </div>
            )}

            {selected.rentalStatus === 'RETURNED' && (
              <div className="space-y-3 rounded-xl border border-[#D0D5DD] p-3.5">
                <h3 className="font-bold text-[#022448]">3. Kiểm tra tình trạng & Khấu trừ hư hỏng</h3>
                <p className="text-xs text-[#667085]">
                  Phí trễ hạn đã ghi nhận ({selected.settlement.lateDays} ngày): <b>{formatVnd(selected.settlement.lateFee)}</b>
                </p>

                <label className="block text-xs font-semibold">
                  Kết luận tình trạng *
                  <select
                    value={condition}
                    onChange={e => {
                      const next = e.target.value;
                      setCondition(next);
                      if (next === 'OK') setDamageFeeInput('0');
                    }}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] bg-white p-2 text-sm font-normal"
                  >
                    <option value="OK">OK — Hoạt động tốt, không khấu trừ hư hỏng</option>
                    <option value="MINOR_DAMAGE">MINOR_DAMAGE — Hư hỏng nhẹ, khấu trừ sửa chữa/vệ sinh</option>
                    <option value="MAJOR_DAMAGE">MAJOR_DAMAGE — Hư hỏng nặng, khấu trừ & loại bỏ khỏi kho thuê (RENTAL_WRITE_OFF)</option>
                  </select>
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-semibold">
                    Số tiền khấu trừ hư hỏng (VND)
                    <input
                      type="number"
                      min="0"
                      step="10000"
                      disabled={condition === 'OK'}
                      value={condition === 'OK' ? '0' : damageFeeInput}
                      onChange={e => setDamageFeeInput(e.target.value.replace(/[^\d]/g, ''))}
                      className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal disabled:bg-gray-100"
                    />
                  </label>

                  {condition === 'MAJOR_DAMAGE' && (
                    <label className="block text-xs font-semibold">
                      Số máy loại bỏ khỏi kho thuê (RENTAL_WRITE_OFF)
                      <input
                        type="number"
                        min="1"
                        max={selected.quantity}
                        value={writeOffQty}
                        onChange={e => setWriteOffQty(Math.min(selected.quantity, Math.max(1, Number(e.target.value || 1))))}
                        className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal"
                      />
                    </label>
                  )}
                </div>

                <label className="block text-xs font-semibold">
                  Ghi chú kiểm tra {condition !== 'OK' ? '*' : '(tùy chọn)'}
                  <textarea
                    rows={2}
                    value={inspectNote}
                    onChange={e => setInspectNote(e.target.value)}
                    placeholder={condition === 'OK' ? 'Ví dụ: Máy vận hành êm, đủ phụ kiện.' : 'Mô tả chi tiết bộ phận hư hỏng và chi phí khấu trừ...'}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal"
                  />
                </label>

                <div>
                  <label className="block text-xs font-semibold">
                    Ảnh bằng chứng kiểm tra (tối đa 5 ảnh)
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading || busy} onChange={handleFileSelect} className="mt-1 block text-xs font-normal" />
                  </label>
                  {photos.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {photos.map(p => <img key={p} src={resolveRentalImageUrl(p)} alt="" className="h-14 w-14 rounded-lg border object-cover" />)}
                    </div>
                  )}
                </div>

                <div className="rounded-lg bg-[#EEF2F8] p-3 text-xs">
                  <div>Dự kiến hoàn cọc cho khách: <strong className="text-emerald-700">{formatVnd(previewSettlement.refund)}</strong></div>
                  {previewSettlement.owed > 0 && (
                    <div className="mt-0.5 font-bold text-red-700">
                      Vượt tiền cọc — ghi nhận số còn nợ để SALES thu tiền mặt: {formatVnd(previewSettlement.owed)}
                    </div>
                  )}
                </div>

                <button type="button" disabled={busy || uploading} onClick={() => void submitInspect()} className="hc-button">
                  {busy ? 'Đang lưu biên bản…' : 'Lưu kết quả kiểm tra'}
                </button>
              </div>
            )}

            {selected.rentalStatus === 'INSPECTED' && (
              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                <h3 className="font-bold text-[#022448]">4. Quyết toán hoàn cọc mô phỏng & Đóng đơn</h3>
                <p className="text-xs">
                  Kết quả kiểm tra: <b>{INSPECTION_CONDITION_LABELS[selected.inspection?.condition]}</b> ·
                  Hoàn cọc: <b className="text-emerald-700">{formatVnd(selected.settlement.depositRefundAmount)}</b>
                  {selected.settlement.amountOwed > 0 ? ` · Còn nợ: ${formatVnd(selected.settlement.amountOwed)}` : ''}
                </p>
                <button type="button" disabled={busy} onClick={() => void submitRefundClose()} className="hc-button">
                  {busy ? 'Đang xử lý…' : 'Xác nhận hoàn cọc (mô phỏng) & Đóng đơn'}
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}
