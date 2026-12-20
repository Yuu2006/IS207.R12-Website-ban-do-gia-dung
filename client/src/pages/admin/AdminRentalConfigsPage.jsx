import { useCallback, useEffect, useState } from 'react';
import { Chips, DataTable, EmptyCard, PageHead, SearchBox } from '../../components/admin/ui.jsx';
import Modal from '../../components/admin/Modal.jsx';
import {
  formatVnd,
  listAdminRentalConfigs,
  saveAdminRentalConfig,
} from '../../services/rental-service.js';
import { sortByCodeThenName } from '../../utils/search-priority.js';

const ENABLED_CHIPS = [
  ['', 'Tất cả SKU'],
  ['1', 'Đang bật cho thuê'],
  ['0', 'Chưa bật / Đã tắt'],
];

export default function AdminRentalConfigsPage() {
  const [enabledFilter, setEnabledFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    isEnabled: true,
    dailyPrice: '150000',
    monthlyPrice: '3000000',
    depositAmount: '5000000',
    lateFeePerDay: '200000',
    minDays: '3',
    maxDays: '90',
    rentalPoolQuantity: '3',
    pauseOnly: false,
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [successBanner, setSuccessBanner] = useState('');

  useEffect(() => {
    document.title = 'Cấu hình cho thuê · HomeCare';
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listAdminRentalConfigs({ enabled: enabledFilter, search: debouncedSearch, page, pageSize: 20 });
      setData(res);
    } catch (err) {
      setError(err.message || 'Không tải được cấu hình cho thuê.');
    } finally {
      setLoading(false);
    }
  }, [enabledFilter, debouncedSearch, page]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  function openEditModal(item) {
    setEditing(item);
    setSaveError('');
    setForm({
      isEnabled: item.configured ? item.isEnabled : true,
      dailyPrice: String(item.dailyPrice > 0 ? item.dailyPrice : Math.max(50000, Math.round(item.retailPrice * 0.01 / 10000) * 10000)),
      monthlyPrice: item.monthlyPrice !== null && item.monthlyPrice > 0 ? String(item.monthlyPrice) : '',
      depositAmount: String(item.configured ? item.depositAmount : Math.max(1000000, Math.round(item.retailPrice * 0.3 / 100000) * 100000)),
      lateFeePerDay: String(item.configured && item.lateFeePerDay > 0 ? item.lateFeePerDay : 150000),
      minDays: String(item.minDays || 3),
      maxDays: String(item.maxDays || 90),
      rentalPoolQuantity: String(item.rentalPoolQuantity > 0 ? item.rentalPoolQuantity : Math.min(3, Math.max(1, item.salesStockQuantity))),
      pauseOnly: false,
    });
  }

  async function handleSave(event) {
    event.preventDefault();
    if (!editing || saving) return;
    setSaving(true);
    setSaveError('');
    setSuccessBanner('');
    try {
      const payload = {
        isEnabled: Boolean(form.isEnabled),
        dailyPrice: form.dailyPrice.trim(),
        monthlyPrice: form.monthlyPrice.trim() === '' ? null : form.monthlyPrice.trim(),
        depositAmount: form.depositAmount.trim(),
        lateFeePerDay: form.lateFeePerDay.trim(),
        minDays: Number(form.minDays),
        maxDays: Number(form.maxDays),
        rentalPoolQuantity: form.isEnabled ? Number(form.rentalPoolQuantity) : (form.pauseOnly ? editing.rentalPoolQuantity : 0),
        ...(form.pauseOnly && !form.isEnabled ? { pauseOnly: true } : {}),
      };
      const updated = await saveAdminRentalConfig(editing.variantId, payload);
      setEditing(null);
      setSuccessBanner(`Đã lưu cấu hình cho thuê SKU ${updated.sku} (Tồn bán: ${updated.salesStockQuantity} · Kho thuê: ${updated.rentalPoolQuantity}).`);
      await loadList();
    } catch (err) {
      setSaveError(err.message || 'Không lưu được cấu hình cho thuê.');
    } finally {
      setSaving(false);
    }
  }

  const columns = [
    {
      key: 'sku',
      label: 'SKU / Sản phẩm',
      width: 'minmax(0, 1.6fr)',
      render: row => (
        <div>
          <b className="ad-strong">{row.sku} · {row.productName}</b>
          <span className="ad-sub">{row.categoryName} · {row.brandName} · Giá bán: {formatVnd(row.retailPrice)}</span>
        </div>
      ),
    },
    {
      key: 'salesStock',
      label: 'Tồn bán',
      width: '90px',
      render: row => <b>{row.salesStockQuantity}</b>,
    },
    {
      key: 'rentalStock',
      label: 'Kho thuê (Tại kho)',
      width: '135px',
      render: row => (
        <div>
          <b className="ad-strong">{row.rentalPoolQuantity} máy</b>
          <span className="ad-sub">Tại kho: {row.rentalOnHandQuantity} · Đơn mở: {row.activeRentalOrders}</span>
        </div>
      ),
    },
    {
      key: 'prices',
      label: 'Giá thuê ngày / tháng',
      width: '175px',
      render: row => row.configured ? (
        <div>
          <b className="ad-strong">{formatVnd(row.dailyPrice)}/ngày</b>
          <span className="ad-sub">{row.monthlyPrice ? `${formatVnd(row.monthlyPrice)}/tháng` : 'Không có gói tháng'}</span>
        </div>
      ) : <span className="ad-muted">Chưa cấu hình</span>,
    },
    {
      key: 'deposit',
      label: 'Tiền cọc / Trễ hạn',
      width: '165px',
      render: row => row.configured ? (
        <div>
          <b>{formatVnd(row.depositAmount)}</b>
          <span className="ad-sub">Trễ: {formatVnd(row.lateFeePerDay)}/ngày</span>
        </div>
      ) : <span className="ad-muted">—</span>,
    },
    {
      key: 'status',
      label: 'Trạng thái',
      width: '125px',
      render: row => (
        <span className={`hc-badge hc-badge--${row.isEnabled ? 'in' : 'mute'}`}>
          {row.isEnabled ? 'Đang cho thuê' : row.rentalPoolQuantity > 0 ? 'Tạm ngưng đơn mới' : 'Tắt'}
        </span>
      ),
    },
    {
      key: 'edit',
      label: 'Thao tác',
      width: '110px',
      render: row => (
        <button type="button" className="hc-button hc-button--outline" onClick={() => openEditModal(row)}>
          {row.configured ? 'Cấu hình' : 'Bật thuê'}
        </button>
      ),
    },
  ];

  const poolDiff = editing
    ? (form.isEnabled ? Number(form.rentalPoolQuantity || 0) : (form.pauseOnly ? editing.rentalPoolQuantity : 0)) - editing.rentalPoolQuantity
    : 0;

  return (
    <section>
      <PageHead
        title="Cấu hình cho thuê theo SKU"
        subtitle="Bật/tắt cho thuê ngắn hạn, thiết lập bảng giá/cọc và điều chuyển đơn vị giữa Tồn bán và Kho thuê (ghi log inventory_movements)."
      />

      {successBanner && (
        <p role="status" className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {successBanner}
        </p>
      )}
      {error && <p className="hc-error" role="alert">{error}</p>}

      <div className="ad-filters" role="search" style={{ marginBottom: 12 }}>
        <SearchBox label="Tìm theo SKU hoặc tên sản phẩm" placeholder="Nhập mã SKU (ví dụ ML-005-01) hoặc tên sản phẩm..." value={search} onChange={setSearch} />
      </div>

      <Chips label="Trạng thái cho thuê" options={ENABLED_CHIPS} value={enabledFilter} onChange={val => { setEnabledFilter(val); setPage(1); }} />

      {loading ? (
        <p role="status" className="hc-muted">Đang tải danh sách SKU…</p>
      ) : data.items.length === 0 ? (
        <EmptyCard>Không tìm thấy SKU phù hợp.</EmptyCard>
      ) : (
        <DataTable label="Bảng cấu hình cho thuê theo SKU" cols={columns} rows={sortByCodeThenName(data.items, search, row => [row.sku, row.variantId], row => [row.productName, row.variantName])} rowKey={r => r.variantId} />
      )}

      {data.pagination?.totalPages > 1 && (
        <nav className="hc-pagination" aria-label="Phân trang cấu hình thuê">
          <button className="hc-button hc-button--outline" type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Trước</button>
          <span>Trang {data.pagination.page}/{data.pagination.totalPages} · {data.pagination.totalItems} SKU</span>
          <button className="hc-button hc-button--outline" type="button" disabled={page >= data.pagination.totalPages} onClick={() => setPage(p => p + 1)}>Sau</button>
        </nav>
      )}

      {editing && (
        <Modal wide title={`Cấu hình thuê · ${editing.sku}`} onClose={() => setEditing(null)}>
          <form onSubmit={handleSave} className="space-y-3 text-sm">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs">
              <div className="font-bold text-[#022448]">{editing.productName} ({editing.variantName || 'Tiêu chuẩn'})</div>
              <div>
                Tồn bán hiện có: <b>{editing.salesStockQuantity}</b> · Kho thuê hiện tại: <b>{editing.rentalPoolQuantity}</b> (tại kho: {editing.rentalOnHandQuantity}) · Đơn thuê đang mở: <b>{editing.activeRentalOrders}</b>
              </div>
            </div>

            {saveError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700">{saveError}</p>}

            <label className="flex items-center gap-2.5 rounded-xl border border-[#D0D5DD] p-3 font-semibold">
              <input
                type="checkbox"
                checked={form.isEnabled}
                onChange={e => setForm(prev => ({ ...prev, isEnabled: e.target.checked }))}
              />
              <span>Bật cho thuê khách hàng đặt trên Storefront</span>
            </label>

            {!form.isEnabled && editing.activeRentalOrders > 0 && (
              <label className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <input
                  type="checkbox"
                  checked={form.pauseOnly}
                  onChange={e => setForm(prev => ({ ...prev, pauseOnly: e.target.checked }))}
                  className="mt-0.5"
                />
                <span>
                  SKU đang có <b>{editing.activeRentalOrders} đơn thuê chưa đóng</b>. Đánh dấu ô này để <b>chỉ ngừng nhận đơn mới</b> (giữ nguyên kho thuê tới khi hết đơn). Nếu không chọn, máy chủ sẽ từ chối thu hồi kho thuê (409).
                </span>
              </label>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">
                Giá thuê / ngày (VND) *
                <input
                  type="number"
                  required
                  min="1000"
                  step="1000"
                  value={form.dailyPrice}
                  onChange={e => setForm(prev => ({ ...prev, dailyPrice: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold">
                Giá thuê / tháng ≥30 ngày (tùy chọn, VND)
                <input
                  type="number"
                  min="1000"
                  step="1000"
                  value={form.monthlyPrice}
                  onChange={e => setForm(prev => ({ ...prev, monthlyPrice: e.target.value }))}
                  placeholder="Để trống nếu tính theo ngày"
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">
                Tiền cọc / máy (VND) *
                <input
                  type="number"
                  required
                  min="0"
                  step="50000"
                  value={form.depositAmount}
                  onChange={e => setForm(prev => ({ ...prev, depositAmount: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold">
                Phí trễ hạn / ngày / máy (VND) *
                <input
                  type="number"
                  required
                  min="0"
                  step="10000"
                  value={form.lateFeePerDay}
                  onChange={e => setForm(prev => ({ ...prev, lateFeePerDay: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-xs font-semibold">
                Số ngày tối thiểu *
                <input
                  type="number"
                  required
                  min="1"
                  max="365"
                  value={form.minDays}
                  onChange={e => setForm(prev => ({ ...prev, minDays: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold">
                Số ngày tối đa *
                <input
                  type="number"
                  required
                  min="1"
                  max="365"
                  value={form.maxDays}
                  onChange={e => setForm(prev => ({ ...prev, maxDays: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal"
                />
              </label>
              <label className="block text-xs font-semibold">
                Số máy dành cho thuê *
                <input
                  type="number"
                  required
                  min={form.isEnabled ? '1' : '0'}
                  max={editing.salesStockQuantity + editing.rentalPoolQuantity}
                  disabled={!form.isEnabled}
                  value={form.isEnabled ? form.rentalPoolQuantity : (form.pauseOnly ? editing.rentalPoolQuantity : 0)}
                  onChange={e => setForm(prev => ({ ...prev, rentalPoolQuantity: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] p-2 text-sm font-normal disabled:bg-gray-100"
                />
              </label>
            </div>

            {poolDiff !== 0 && (
              <div className="rounded-lg bg-[#EEF2F8] p-2.5 text-xs text-[#022448]">
                {poolDiff > 0
                  ? `Biến động kho: Chuyển +${poolDiff} máy từ Tồn bán sang Kho thuê (movement RENTAL_POOL_IN).`
                  : `Biến động kho: Hoàn trả ${Math.abs(poolDiff)} máy từ Kho thuê về Tồn bán (movement RENTAL_POOL_OUT).`}
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-[#E5E7EB] pt-3">
              <button type="button" onClick={() => setEditing(null)} className="hc-button hc-button--outline">Hủy</button>
              <button type="submit" disabled={saving} className="hc-button">
                {saving ? 'Đang lưu…' : 'Lưu cấu hình'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
