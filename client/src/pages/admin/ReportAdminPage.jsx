import { FileSpreadsheet, RefreshCw, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import ReportExportDialog from '../../components/admin/ReportExportDialog.jsx';
import { AdminField } from '../../components/admin/SimpleCrud.jsx';
import {
  STATUS_META,
  buildDailyRevenueOption,
  buildDecisionToolsOption,
  buildOrderStatusOption,
  buildRevenueBreakdownOption,
  buildTopProductsOption,
} from '../../components/admin/admin-charts.js';
import { Card, Chips, DataTable, KpiCard, PageHead } from '../../components/admin/ui.jsx';
import EChartBox from '../../components/common/EChartBox.jsx';
import { downloadRevenueCsv, getDashboard } from '../../services/reports-service.js';
import { resolveRange } from '../../utils/report-range.js';
import { buildWorkbook, downloadBlob, parseCsv } from '../../utils/excel-export.js';
import { filterAndRankByCodeThenName } from '../../utils/search-priority.js';

const periods = [['7', '7 ngày'], ['28', '28 ngày'], ['quarter', 'Quý này'], ['custom', 'Tùy chọn']];
const statusFilterOptions = [
  ['all', 'Tất cả trạng thái'],
  ...Object.entries(STATUS_META).map(([key, meta]) => [key, meta.label]),
];
const stockFilterOptions = [
  ['all', 'Tất cả cảnh báo'],
  ['out', 'Hết hàng (tồn = 0)'],
  ['low', 'Sắp hết (tồn > 0)'],
];
const topSortOptions = [
  ['units', 'Theo số lượng bán'],
  ['revenue', 'Theo doanh thu'],
];
const vnd = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);
const count = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('vi-VN').format(value);
const topColumns = [
  { key: 'product', label: 'Sản phẩm', width: 'minmax(0, 2fr)', render: row => row.productName },
  { key: 'sold', label: 'Đã bán', width: '110px', render: row => count(row.soldUnits) },
  { key: 'revenue', label: 'Doanh thu dòng hàng', render: row => vnd(row.revenueVnd) },
];
const stockColumns = [
  { key: 'sku', label: 'SKU', width: '130px', render: row => row.sku },
  { key: 'product', label: 'Sản phẩm', width: 'minmax(0, 2fr)', render: row => `${row.productName}${row.variantName ? ` · ${row.variantName}` : ''}` },
  {
    key: 'stock',
    label: 'Tồn / ngưỡng',
    width: '180px',
    render: row => {
      const pct = row.threshold > 0 ? Math.min(100, Math.round((row.stockQuantity / row.threshold) * 100)) : 0;
      const out = row.stockQuantity <= 0;
      return <div className="ad-stock-meter">
        <span><b>{row.stockQuantity}</b> / {row.threshold}</span>
        <span className="ad-stock-track" aria-hidden="true"><span className={out ? 'is-out' : 'is-low'} style={{ width: `${Math.max(out ? 8 : 14, pct)}%` }} /></span>
        <span className={`hc-badge ${out ? 'hc-badge--out' : 'hc-badge--warn'}`}>{out ? 'Hết hàng' : 'Sắp hết'}</span>
      </div>;
    },
  },
];

// DASH-01 + RPT-01..03: KPI, trạng thái đơn, top sản phẩm và cảnh báo tồn lấy từ GET /admin/dashboard; CSV giữ nguyên.
export default function ReportAdminPage() {
  const [period, setPeriod] = useState('28');
  const [range, setRange] = useState({ from: '', to: '' });
  const [exporting, setExporting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [exportError, setExportError] = useState('');
  const [dashboard, setDashboard] = useState({ loading: false, error: '', data: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');
  const [topSort, setTopSort] = useState('units');
  const [keyword, setKeyword] = useState('');
  const activeFilterCount = [statusFilter !== 'all', stockFilter !== 'all', topSort !== 'units', keyword.trim() !== ''].filter(Boolean).length;
  const resetFilters = useCallback(() => {
    setStatusFilter('all');
    setStockFilter('all');
    setTopSort('units');
    setKeyword('');
  }, []);
  useEffect(() => { document.title = 'Báo cáo · HomeCare'; }, []);
  const rangeError = period !== 'custom' || !range.from || !range.to ? '' : range.to < range.from ? 'Ngày kết thúc phải sau ngày bắt đầu.' : (new Date(`${range.to}T00:00:00Z`) - new Date(`${range.from}T00:00:00Z`)) / 86400000 > 365 ? 'Kỳ báo cáo tối đa 366 ngày.' : '';
  const periodLabel = periods.find(([key]) => key === period)[1].toLowerCase();
  const resolved = resolveRange(period, range);
  const from = resolved?.from || '';
  const to = resolved?.to || '';

  useEffect(() => {
    if (!from || !to) { setDashboard({ loading: false, error: '', data: null }); return undefined; }
    const controller = new AbortController();
    setDashboard({ data: null, loading: true, error: '' });
    getDashboard(from, to, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setDashboard({ loading: false, error: '', data }); })
      .catch(error => { if (!controller.signal.aborted) setDashboard({ loading: false, error: error.message || 'Không thể tải dashboard.', data: null }); });
    return () => controller.abort();
  }, [from, to, reloadKey]);
  const retry = useCallback(() => setReloadKey(key => key + 1), []);

  // Doanh thu từ máy chủ (CSV) đổi sang Excel để mở trực tiếp trong Excel.
  async function exportRevenueExcel() {
    if (!from || !to) return;
    setDownloading(true);
    setExportError('');
    try {
      const rows = parseCsv(await (await downloadRevenueCsv(from, to)).text());
      downloadBlob(buildWorkbook([{ name: 'Doanh thu', rows }]), `homecare-revenue-${from}-to-${to}.xls`);
    } catch (error) { setExportError(error.message); }
    finally { setDownloading(false); }
  }

  return <section>
    <PageHead title="Báo cáo" subtitle="Doanh thu thuần, đơn hàng, sản phẩm bán chạy và cảnh báo tồn kho theo múi giờ Việt Nam.">
      <button className="hc-button hc-button--outline" type="button" onClick={() => setExporting(true)}><FileSpreadsheet size={18} aria-hidden="true" />Xuất Excel</button>
      <button className="hc-button" type="button" disabled={downloading || !from || !to} onClick={exportRevenueExcel}><FileSpreadsheet size={18} aria-hidden="true" />{downloading ? 'Đang tải…' : 'Xuất Excel doanh thu'}</button>
    </PageHead>
    <p className="hc-note" role="note">Doanh thu ghi nhận một lần khi đơn chuyển “Hoàn tất” và đã thanh toán, trừ các khoản hoàn tiền mô phỏng ghi sổ trong kỳ; đơn hủy không tính doanh thu. Cảnh báo tồn là ảnh chụp hiện tại, không theo kỳ.</p>
    {exportError && <p className="hc-error" role="alert">{exportError}</p>}
    <div className="hc-card ad-report-filter" role="region" aria-label="Bộ lọc báo cáo">
      <div className="ad-report-filter-top">
        <div className="ad-report-filter-title">
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>Bộ lọc báo cáo</span>
          {activeFilterCount > 0 && <span className="hc-badge">{activeFilterCount} đang lọc</span>}
        </div>
        <Chips label="Khoảng thời gian" options={periods} value={period} onChange={setPeriod} />
        {activeFilterCount > 0 && <button className="hc-text-button ad-report-reset" type="button" onClick={resetFilters}>
          <RotateCcw size={14} aria-hidden="true" /> Đặt lại bộ lọc
        </button>}
      </div>
      {period === 'custom' && <div className="hc-form-grid ad-report-custom-range">
        <AdminField field={{ id: 'report-from', name: 'from', label: 'Từ ngày', type: 'date' }} value={range.from} onChange={value => setRange(current => ({ ...current, from: value }))} />
        <AdminField field={{ id: 'report-to', name: 'to', label: 'Đến ngày', type: 'date' }} value={range.to} error={rangeError} onChange={value => setRange(current => ({ ...current, to: value }))} />
      </div>}
      <div className="ad-report-filter-grid">
        <div className="hc-field">
          <label htmlFor="report-status-filter">Trạng thái đơn</label>
          <select id="report-status-filter" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
            {statusFilterOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="hc-field">
          <label htmlFor="report-stock-filter">Mức tồn kho</label>
          <select id="report-stock-filter" value={stockFilter} onChange={event => setStockFilter(event.target.value)}>
            {stockFilterOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="hc-field">
          <label htmlFor="report-top-sort">Xếp hạng top sản phẩm</label>
          <select id="report-top-sort" value={topSort} onChange={event => setTopSort(event.target.value)}>
            {topSortOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="hc-field ad-report-search-field">
          <label htmlFor="report-keyword-filter">Tìm theo mã SKU hoặc tên sản phẩm</label>
          <div className="ad-report-search">
            <Search size={16} className="ad-report-search-icon" aria-hidden="true" />
            <input
              id="report-keyword-filter"
              type="search"
              placeholder="Mã SKU, mã SP, tên sản phẩm…"
              value={keyword}
              onChange={event => setKeyword(event.target.value)}
            />
            {keyword && <button type="button" className="ad-report-search-clear" aria-label="Xóa từ khóa" onClick={() => setKeyword('')}><X size={14} aria-hidden="true" /></button>}
          </div>
        </div>
      </div>
    </div>
    {from && to && <p className="ad-sub" aria-live="polite">Kỳ báo cáo: {from} → {to}{dashboard.loading ? ' · đang tải…' : ''}</p>}
    {dashboard.error && <p className="hc-error" role="alert">{dashboard.error} <button className="hc-text-button" type="button" onClick={retry}><RefreshCw size={14} aria-hidden="true" /> Thử lại</button></p>}
    {(() => {
      const data = dashboard.data?.period?.from === from && dashboard.data?.period?.to === to ? dashboard.data : null;
      const sales = data?.sales;
      const needle = keyword.trim();
      const statuses = (data?.ordersByStatus || []).filter(row => statusFilter === 'all' || row.status === statusFilter);
      const sortedTopProducts = [...(data?.topProducts || [])]
        .sort((a, b) => (topSort === 'revenue' ? (Number(b.revenueVnd) || 0) - (Number(a.revenueVnd) || 0) : (Number(b.soldUnits) || 0) - (Number(a.soldUnits) || 0)));
      const topProducts = filterAndRankByCodeThenName(
        sortedTopProducts,
        needle,
        row => [row.productCode, row.sku, row.productId],
        row => [row.productName],
      );
      const stockFiltered = (data?.lowStock?.items || []).filter(row => {
        if (stockFilter === 'out' && row.stockQuantity > 0) return false;
        if (stockFilter === 'low' && row.stockQuantity <= 0) return false;
        return true;
      });
      const lowStockItems = filterAndRankByCodeThenName(
        stockFiltered,
        needle,
        row => [row.sku, row.productCode, row.variantId],
        row => [row.productName, row.variantName],
      );
      const daily = data?.daily || [];
      const notFitText = data?.decisionTools?.notFitRate === null || data?.decisionTools?.notFitRate === undefined ? '—' : `${Math.round(data.decisionTools.notFitRate * 1000) / 10}%`;
      return <>
        <div className="ad-kpis" aria-label="Chỉ số tổng hợp">
          <KpiCard label={`Doanh thu thuần ${periodLabel}`} value={sales ? vnd(sales.netRevenueVnd) : null}>{sales && <span className="ad-sub">Bán {vnd(sales.grossSalesVnd)} · hoàn {vnd(sales.refundsVnd)}</span>}</KpiCard>
          <KpiCard label="Đơn đã đặt" value={sales ? count(sales.placedOrders) : null}>{sales && <span className="ad-sub">{count(sales.completedOrders)} đơn hoàn tất</span>}</KpiCard>
          <KpiCard label="Giá trị đơn trung bình" value={sales ? vnd(sales.averageOrderValueVnd) : null}>{sales && <span className="ad-sub">{count(sales.saleOrders)} đơn ghi nhận doanh thu</span>}</KpiCard>
          <KpiCard label="Khách mua / sản phẩm bán" value={sales ? `${count(sales.purchasingCustomers)} / ${count(sales.soldUnits)}` : null} />
        </div>
        {daily.length > 0 && <Card title="Xu hướng doanh thu thuần theo ngày" subtitle="Biểu đồ miền cong mô phỏng diễn biến doanh thu thuần trong kỳ">
          <EChartBox option={buildDailyRevenueOption(daily)} height={260} ariaLabel="Biểu đồ xu hướng doanh thu thuần theo ngày" />
        </Card>}
        <div className="ad-cols">
          <div className="ad-grow2"><Card title="Cơ cấu doanh thu trong kỳ" subtitle="So sánh doanh thu bán ra, hoàn tiền mô phỏng và doanh thu thuần">
            {sales ? <EChartBox option={buildRevenueBreakdownOption(sales)} height={260} ariaLabel="Biểu đồ cơ cấu doanh thu trong kỳ" /> : <p className="ad-sub">—</p>}
          </Card></div>
          <Card title="Đơn theo trạng thái" subtitle={statusFilter === 'all' ? 'Đơn đặt trong kỳ, nhóm theo trạng thái hiện tại' : `Đang lọc trạng thái: ${STATUS_META[statusFilter]?.label || statusFilter}`}>
            <EChartBox option={statuses.length ? buildOrderStatusOption(statuses) : null} height={260} empty={data ? 'Không có đơn phù hợp bộ lọc trong kỳ.' : 'Chưa có dữ liệu.'} ariaLabel="Biểu đồ phân bổ đơn hàng theo trạng thái" />
          </Card>
        </div>
        <div className="ad-cols">
          <Card title="Top 5 sản phẩm bán chạy nhất" subtitle={topSort === 'revenue' ? 'Xếp theo doanh thu dòng hàng của đơn hoàn tất trong kỳ' : 'Xếp theo số lượng của đơn hoàn tất trong kỳ'}>
            <EChartBox option={topProducts.length ? buildTopProductsOption(topProducts, topSort) : null} height={250} empty={data ? 'Không có sản phẩm khớp bộ lọc trong kỳ.' : 'Chưa có dữ liệu.'} ariaLabel="Biểu đồ top sản phẩm bán chạy nhất" />
          </Card>
          <Card title="Công cụ hỗ trợ chọn mua" subtitle="Sự kiện FitCheck, TCO, bảo trì và checklist giao/lắp trong kỳ">
            {data?.decisionTools ? <>
              <EChartBox option={buildDecisionToolsOption(data.decisionTools)} height={220} ariaLabel="Biểu đồ công cụ hỗ trợ chọn mua" />
              <div className="ad-chart-meta">
                <span>Tỷ lệ không phù hợp (FitCheck): <strong>{notFitText}</strong></span>
                <span title={data?.metricSources?.careCompletionRate?.reason}>Tỷ lệ hoàn tất bảo trì: <strong>—</strong></span>
              </div>
            </> : <p className="ad-sub">—</p>}
          </Card>
        </div>
        {data?.metricSources && <details className="hc-card"><summary>Nguồn và mốc thời gian của chỉ số</summary><ul>{Object.entries(data.metricSources).map(([key, item]) => <li key={key}><strong>{key}</strong>: {item.source || 'Chưa chốt nguồn/cách tính'}{item.timeBasis ? ` · ${item.timeBasis} (UTC → kỳ Việt Nam)` : ''} · {item.status === 'AVAILABLE' ? 'Có nguồn dữ liệu' : 'Chưa khả dụng'}{item.reason ? ` · ${item.reason}` : ''}</li>)}</ul></details>}
        <section className="hc-card ad-card" aria-labelledby="top-products-title">
          <div className="ad-card-head ad-pad"><div><h2 id="top-products-title">Chi tiết sản phẩm bán chạy</h2><span className="ad-sub">{topSort === 'revenue' ? 'Xếp theo doanh thu dòng hàng của đơn hoàn tất trong kỳ' : 'Xếp theo số lượng của đơn hoàn tất trong kỳ'}{needle ? ` · khớp "${keyword.trim()}"` : ''}</span></div></div>
          <DataTable bare label="Sản phẩm bán chạy nhất" cols={topColumns} rows={topProducts} rowKey={row => row.productId} empty={data ? 'Không có sản phẩm khớp bộ lọc.' : 'Chưa có dữ liệu.'} />
        </section>
        <section className="hc-card ad-card" aria-labelledby="low-stock-title">
          <div className="ad-card-head ad-pad"><div><h2 id="low-stock-title">Cảnh báo tồn kho</h2><span className="ad-sub">{data ? `Hiển thị ${count(lowStockItems.length)} / ${count(data.lowStock.total)} SKU đang bán có tồn ≤ ngưỡng` : 'SKU đang bán có tồn ≤ ngưỡng'}</span></div></div>
          <DataTable bare label="Cảnh báo tồn kho" cols={stockColumns} rows={lowStockItems} rowKey={row => row.variantId} empty={data ? 'Không có SKU khớp bộ lọc.' : 'Chưa có dữ liệu.'} />
        </section>
      </>;
    })()}
    {exporting && <ReportExportDialog initialPeriod={period} initialRange={range} onClose={() => setExporting(false)} />}
  </section>;
}
