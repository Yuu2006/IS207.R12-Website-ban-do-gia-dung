import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LowStockCard, useLowStock } from '../../components/admin/LowStockAlert.jsx';
import { Card, Chips, DataTable, KpiCard, PageHead } from '../../components/admin/ui.jsx';
import EChartBox from '../../components/common/EChartBox.jsx';
import {
  buildDailyRevenueOption,
  buildDecisionToolsOption,
  buildOrderStatusOption,
  buildSalesOrderGroupsOption,
  buildTopProductsOption,
  buildWarehouseMovementsOption,
  buildWarehouseStockOption,
  buildWarrantyStatusOption,
} from '../../components/admin/admin-charts.js';
import { useAuth } from '../../context/auth-context.js';
import { useOrderService } from '../../context/OrderServiceContext.jsx';
import { createReturnRefundService } from '../../services/return-refund-service.js';
import { listMovements } from '../../services/catalog-service.js';
import { getDashboard } from '../../services/reports-service.js';
import { listVouchers } from '../../services/voucher-service.js';
import { warrantyService } from '../../services/warranty-service.js';

// created_at lưu UTC (không kèm múi giờ); hiển thị theo giờ máy.
const formatTime = value => new Date(`${value.replace(' ', 'T')}Z`).toLocaleString('vi-VN', { hour12: false, hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
const movementBadges = {
  import: ['Nhập kho', 'in'],
  export: ['Xuất kho', 'mute'],
  RESERVE: ['Giữ tồn đơn', 'mute'],
  RELEASE: ['Hoàn tồn đơn', 'in'],
  RETURN_RESTOCK: ['Nhập hàng trả', 'in'],
  RENTAL_POOL_IN: ['Chuyển kho thuê', 'mute'],
  RENTAL_POOL_OUT: ['Thu hồi về bán', 'in'],
  RENTAL_OUT: ['Xuất giao thuê', 'mute'],
  RENTAL_RETURN: ['Thu hồi máy thuê', 'in'],
  RENTAL_WRITE_OFF: ['Hỏng nặng (thuê)', 'mute'],
};
const movementColumns = [
  { key: 'time', label: 'Thời gian', width: '130px', render: item => <span className="ad-muted">{formatTime(item.created_at)}</span> },
  { key: 'product', label: 'Sản phẩm', width: 'minmax(0, 2fr)', title: item => `${item.sku} · ${item.variant_name}`, render: item => <div><b className="ad-strong">{item.sku}</b><span className="ad-sub">{item.variant_name}</span></div> },
  { key: 'type', label: 'Loại', width: '165px', render: item => { const [label, tone] = movementBadges[item.movement_type] || [item.movement_type, 'mute']; return <span className={`hc-badge hc-badge--${tone}`}>{label}</span>; } },
  { key: 'change', label: 'Số lượng', width: '96px', align: 'right', render: item => { const change = Number(item.quantity_change); return <span className={change > 0 ? 'ad-plus' : 'ad-minus'}>{change > 0 ? `+${change}` : change}</span>; } },
  { key: 'actor', label: 'Người thực hiện', width: 'minmax(0, 1.2fr)', render: item => item.performed_by_name || 'Hệ thống' },
];

// WAR-08: số yêu cầu bảo hành theo trạng thái và thời gian xử lý trung bình, lấy từ API thật.
function WarrantyCard({ to }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    warrantyService.stats().then(data => { if (active) setState({ status: 'ready', data }); }).catch(error => { if (active) setState({ status: 'error', message: error.message }); });
    return () => { active = false; };
  }, [attempt]);
  const data = state.data;
  const chartOption = useMemo(() => buildWarrantyStatusOption(data), [data]);
  return <Card title="Bảo hành & sửa chữa" subtitle="Phân bổ theo trạng thái xử lý" action={<Link className="ad-link" to={to}>Mở hàng chờ</Link>}>
    {state.status === 'error' && <p className="hc-error" role="alert">{state.message} <button className="hc-text-button" type="button" onClick={() => setAttempt(current => current + 1)}>Thử lại</button></p>}
    {state.status === 'loading' && <p className="hc-muted" role="status">Đang tải số liệu bảo hành…</p>}
    {data && <>
      <EChartBox option={chartOption} height={225} empty="Chưa có yêu cầu bảo hành nào." ariaLabel="Biểu đồ trạng thái yêu cầu bảo hành và sửa chữa" />
      <div className="ad-chart-meta">
        <span>Đang mở: <strong>{data.openCount}</strong></span>
        <span>Thời gian xử lý trung bình: <strong>{data.averageHandlingHours === null ? '—' : `${data.averageHandlingHours} giờ`}</strong></span>
      </div>
    </>}
  </Card>;
}

// Năm dòng nhập/xuất mới nhất lấy từ nhật ký kho thật.
function RecentMovements() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setItems(null); setError('');
    listMovements({ page: 1, pageSize: 5 }).then(data => { if (active) setItems(data.items); }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [attempt]);
  return <section className="hc-card ad-card" aria-labelledby="recent-moves-title">
    <div className="ad-card-head ad-pad"><h2 id="recent-moves-title">Hoạt động kho gần đây</h2><Link className="ad-link" to="/warehouse/history">Xem nhật ký kho</Link></div>
    {error && <p className="hc-error ad-pad" role="alert">{error} <button className="hc-text-button" type="button" onClick={() => setAttempt(current => current + 1)}>Thử lại</button></p>}
    {!items && !error && <p className="hc-muted ad-pad" role="status">Đang tải hoạt động kho…</p>}
    {items?.length === 0 && <p className="hc-muted ad-pad">Chưa có phiếu nhập xuất nào.</p>}
    {items?.length > 0 && <DataTable bare label="Hoạt động kho gần đây" cols={movementColumns} rows={items} rowKey={item => item.id} nowrap minCol={90} />}
  </section>;
}

// Biểu đồ tổng quan Kho hàng: cơ cấu cảnh báo tồn kho (Donut) + biến động nhập/xuất theo loại phiếu (Bar).
function WarehouseCharts({ lowStock }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setItems(null); setError('');
    listMovements({ page: 1, pageSize: 20 }).then(data => { if (active) setItems(data.items); }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [attempt]);
  const stockOption = useMemo(() => buildWarehouseStockOption(lowStock.summary), [lowStock.summary]);
  const movementOption = useMemo(() => buildWarehouseMovementsOption(items || []), [items]);
  return <div className="ad-cols">
    <Card title="Cơ cấu cảnh báo tồn kho" subtitle="Tỷ lệ SKU hết hàng và sắp hết theo ngưỡng cảnh báo">
      {lowStock.error ? <p className="hc-error" role="alert">{lowStock.error}</p>
        : !lowStock.summary ? <p className="hc-muted" role="status">Đang tải biểu đồ tồn kho…</p>
        : <EChartBox option={stockOption} height={240} empty="Tồn kho ổn định, không có SKU dưới ngưỡng." ariaLabel="Biểu đồ cơ cấu cảnh báo tồn kho" />}
    </Card>
    <div className="ad-grow2"><Card title="Biến động nhập / xuất kho gần đây" subtitle="Tổng hợp số lượng theo loại phiếu (20 giao dịch gần nhất)">
      {error && <p className="hc-error" role="alert">{error} <button className="hc-text-button" type="button" onClick={() => setAttempt(current => current + 1)}>Thử lại</button></p>}
      {!items && !error && <p className="hc-muted" role="status">Đang tải biểu đồ biến động kho…</p>}
      {items && <EChartBox option={movementOption} height={240} empty="Chưa có phiếu nhập xuất nào." ariaLabel="Biểu đồ biến động nhập xuất kho gần đây" />}
    </Card></div>
  </div>;
}

// Hai chỉ số của SALES lấy từ tổng số bản ghi của API danh sách (pageSize=1 để chỉ tải một dòng).
function SalesKpis() {
  const orders = useOrderService();
  const [counts, setCounts] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setCounts(null); setError('');
    Promise.all([
      orders.listSalesOrders({ status: 'pending', pageSize: 1, signal: controller.signal }),
      createReturnRefundService().list({ status: 'requested', pageSize: 1, signal: controller.signal }),
    ]).then(([newOrders, returns]) => setCounts({ orders: newOrders.pagination.totalItems, returns: returns.pagination.totalItems }))
      .catch(err => { if (!controller.signal.aborted) setError(err.message || 'Không tải được số liệu.'); });
    return () => controller.abort();
  }, [orders, attempt]);
  return <>
    <KpiCard label="Đơn hàng mới" value={counts?.orders}>{counts?.orders > 0 && <Link className="ad-link" to="/sales/orders">Xử lý ngay</Link>}</KpiCard>
    <KpiCard label="Yêu cầu trả hàng chờ phân loại" value={counts?.returns}>{counts?.returns > 0 && <Link className="ad-link" to="/sales/returns">Phân loại</Link>}</KpiCard>
    {error && <p className="hc-error" role="alert">{error} <button className="hc-text-button" type="button" onClick={() => setAttempt(current => current + 1)}>Thử lại</button></p>}
  </>;
}

// Biểu đồ cột ngang ECharts: số đơn theo nhóm xử lý (Hoàn thành, chờ xác nhận, yêu cầu hoàn tiền, đã hoàn tiền).
function SalesOrderChart() {
  const orders = useOrderService();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const returns = createReturnRefundService();
    const total = result => result.pagination.totalItems;
    setData(null); setError('');
    Promise.all([
      orders.listSalesOrders({ status: 'completed', pageSize: 1, signal }),
      orders.listSalesOrders({ status: 'pending', pageSize: 1, signal }),
      ...['requested', 'pending_manager', 'approved', 'refunded'].map(status => returns.list({ status, pageSize: 1, signal })),
    ]).then(([completed, pending, requested, manager, approved, refunded]) => setData([
      ['Đã hoàn thành', total(completed), 'done'],
      ['Chờ xác nhận', total(pending), 'pending'],
      ['Yêu cầu hoàn tiền', total(requested) + total(manager) + total(approved), 'requested'],
      ['Đã hoàn tiền', total(refunded), 'refunded'],
    ])).catch(err => { if (!signal.aborted) setError(err.message || 'Không tải được số liệu.'); });
    return () => controller.abort();
  }, [orders, attempt]);
  const chartOption = useMemo(() => (data ? buildSalesOrderGroupsOption(data) : null), [data]);
  return <Card title="Đơn hàng theo nhóm xử lý" subtitle="Hoàn thành, chờ xác nhận, yêu cầu hoàn tiền, đã hoàn tiền">
    {error && <p className="hc-error" role="alert">{error} <button className="hc-text-button" type="button" onClick={() => setAttempt(current => current + 1)}>Thử lại</button></p>}
    {!data && !error && <p className="hc-muted" role="status">Đang tải biểu đồ…</p>}
    {chartOption && <EChartBox option={chartOption} height={240} ariaLabel="Biểu đồ số đơn hàng theo nhóm xử lý" />}
  </Card>;
}

const vnd = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);
const count = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('vi-VN').format(value);
const orderStatusLabels = { pending: 'Chờ xác nhận', confirmed: 'Đã xác nhận', preparing: 'Đang chuẩn bị', shipping: 'Đang giao', delivered: 'Đã giao', completed: 'Hoàn tất', cancelled: 'Đã hủy' };
// Ngày theo giờ Việt Nam dạng YYYY-MM-DD, cộng/trừ ngày trên lịch UTC để không lệch múi giờ máy.
const vnToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const shiftDate = (ymd, days) => { const date = new Date(`${ymd}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
const shortDay = ymd => ymd.slice(8, 10) + '/' + ymd.slice(5, 7);

// Số liệu ADMIN từ GET /admin/dashboard (mỗi ngày một lần gọi cho biểu đồ 7 ngày) và danh sách voucher.
function useAdminOverview(attempt) {
  const [state, setState] = useState({ data: null, error: '' });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const today = vnToday();
    const days = Array.from({ length: 7 }, (_, index) => shiftDate(today, index - 6));
    setState({ data: null, error: '' });
    Promise.all([
      getDashboard(days[0], today, { signal }),
      getDashboard(shiftDate(today, -13), shiftDate(today, -7), { signal }),
      Promise.all(days.map(day => getDashboard(day, day, { signal }))),
      listVouchers(),
    ]).then(([week, previousWeek, daily, vouchers]) => setState({ error: '', data: {
      week, previousWeek, today: daily[6],
      daily: days.map((day, index) => [day, daily[index].sales.netRevenueVnd]),
      runningVouchers: vouchers.items.filter(voucher => voucher.status === 'RUNNING').length,
    } })).catch(error => { if (!signal.aborted) setState({ data: null, error: error.message || 'Không tải được số liệu tổng quan.' }); });
    return () => controller.abort();
  }, [attempt]);
  return state;
}

function AdminOverview({ lowStock, stockKpi, period }) {
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useAdminOverview(attempt);
  const sales = data && (period === 'today' ? data.today.sales : data.week.sales);
  const label = period === 'today' ? 'hôm nay' : '7 ngày qua';
  const weekNet = data?.week.sales.netRevenueVnd;
  const previousNet = data?.previousWeek.sales.netRevenueVnd;
  const change = data && previousNet ? Math.round((weekNet - previousNet) * 1000 / Math.abs(previousNet)) / 10 : null;
  const statuses = data?.week.ordersByStatus ?? [];
  const topProducts = data?.week.topProducts ?? [];
  const tools = data?.week.decisionTools;

  const dailyOption = useMemo(() => (data?.daily ? buildDailyRevenueOption(data.daily) : null), [data?.daily]);
  const statusOption = useMemo(() => (statuses.length ? buildOrderStatusOption(statuses) : null), [statuses]);
  const topOption = useMemo(() => (topProducts.length ? buildTopProductsOption(topProducts) : null), [topProducts]);
  const toolsOption = useMemo(() => (tools ? buildDecisionToolsOption(tools) : null), [tools]);

  return <>
    {error && <p className="hc-error" role="alert">{error} <button className="hc-text-button" type="button" onClick={() => setAttempt(current => current + 1)}>Thử lại</button></p>}
    <div className="ad-kpis" aria-label="Chỉ số chính" aria-busy={!data && !error}>
      <KpiCard label={`Doanh thu thuần ${label}`} value={sales ? vnd(sales.netRevenueVnd) : null}>{sales && <span className="ad-sub">{count(sales.saleOrders)} đơn ghi nhận</span>}</KpiCard>
      <KpiCard label={`Đơn hàng mới ${label}`} value={sales ? count(sales.placedOrders) : null}>{sales?.placedOrders > 0 && <Link className="ad-link" to="/sales/orders">Xem đơn</Link>}</KpiCard>
      {stockKpi}
      <KpiCard label="Voucher đang chạy" value={data ? count(data.runningVouchers) : null}><Link className="ad-link" to="/admin/vouchers">Quản lý</Link></KpiCard>
    </div>
    <div className="ad-cols">
      <div className="ad-grow2"><Card title="Doanh thu 7 ngày gần nhất" subtitle={change === null ? 'Doanh thu thuần theo ngày hoàn tất đơn' : `So với 7 ngày trước đó: ${change > 0 ? '+' : ''}${change}%`}>
        {!data && !error && <p className="hc-muted" role="status">Đang tải biểu đồ…</p>}
        {dailyOption && <EChartBox option={dailyOption} height={270} ariaLabel="Biểu đồ đường doanh thu thuần 7 ngày gần nhất" />}
      </Card></div>
      <LowStockCard state={lowStock} />
    </div>
    <div className="ad-cols">
      <Card title="Trạng thái đơn hàng" subtitle="Đơn đặt trong 7 ngày qua">
        {statusOption ? <EChartBox option={statusOption} height={240} ariaLabel="Biểu đồ tròn trạng thái đơn hàng" /> : <p className="ad-chart-empty">{data ? 'Không có đơn đặt trong 7 ngày qua.' : '—'}</p>}
      </Card>
      <div className="ad-grow2"><Card title="Sản phẩm bán chạy" subtitle="Top sản phẩm từ đơn hoàn tất trong 7 ngày qua">
        {topOption ? <EChartBox option={topOption} height={240} ariaLabel="Biểu đồ cột ngang sản phẩm bán chạy" /> : <p className="ad-chart-empty">{data ? 'Chưa có đơn hoàn tất trong 7 ngày qua.' : '—'}</p>}
      </Card></div>
    </div>
    <div className="ad-cols">
      <div className="ad-grow2"><Card title="Công cụ hỗ trợ chọn mua" subtitle="Sự kiện FitCheck, TCO, bảo trì và checklist trong 7 ngày qua">
        {toolsOption ? <EChartBox option={toolsOption} height={235} ariaLabel="Biểu đồ cột công cụ hỗ trợ chọn mua" /> : <p className="ad-chart-empty">—</p>}
      </Card></div>
      <WarrantyCard to="/admin/warranty" />
    </div>
  </>;
}

// Tổng quan ADMIN/WAREHOUSE/SALES theo template: chỉ số, biểu đồ Apache ECharts, cảnh báo tồn kho, hoạt động kho.
export default function StaffOverviewPage() {
  const { user } = useAuth();
  const lowStock = useLowStock(user.role !== 'SALES');
  const admin = user.role === 'ADMIN';
  const sales = user.role === 'SALES';
  const warehouse = user.role === 'WAREHOUSE';
  const [period, setPeriod] = useState('week');
  const { summary } = lowStock;
  useEffect(() => { document.title = 'Tổng quan · HomeCare'; }, []);
  const today = new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
  const low = summary ? summary.total - summary.outOfStock : null;
  const stockKpi = <KpiCard label={admin ? 'Sản phẩm sắp hết hàng' : 'SKU sắp hết hàng'} value={low}>{summary && (low > 0 ? <span className="hc-badge hc-badge--warn">Cần nhập thêm</span> : null)}</KpiCard>;
  const outKpi = <KpiCard label="SKU hết hàng" value={summary?.outOfStock}>{summary?.outOfStock > 0 && <span className="hc-badge hc-badge--out">Cần xử lý ngay</span>}</KpiCard>;

  return <section>
    <PageHead title="Tổng quan" subtitle={`Tình hình cửa hàng hôm nay, ${today}`}>
      {admin && <>
        <Chips label="Kỳ của chỉ số" options={[['today', 'Hôm nay'], ['week', '7 ngày qua']]} value={period} onChange={setPeriod} />
        <Link className="hc-button" to="/admin/reports">Xem báo cáo</Link>
      </>}
      {sales && <Link className="hc-button" to="/sales/orders">Xử lý đơn hàng</Link>}
      {!admin && !sales && <><Link className="hc-button hc-button--outline" to="/warehouse/inventory?form=stock-out">Xuất kho</Link><Link className="hc-button" to="/warehouse/inventory?form=stock-in">Nhập kho</Link></>}
    </PageHead>
    {admin && <AdminOverview lowStock={lowStock} stockKpi={stockKpi} period={period} />}
    {!admin && <div className="ad-kpis" aria-label="Chỉ số chính">
      {sales && <SalesKpis />}
      {!sales && <>{stockKpi}{outKpi}</>}
    </div>}
    {sales && <div className="ad-cols">
      <div className="ad-grow2"><SalesOrderChart /></div>
      <WarrantyCard to="/sales/warranty" />
    </div>}
    {warehouse && <WarehouseCharts lowStock={lowStock} />}
    {warehouse && <LowStockCard state={lowStock} />}
    {!sales && <RecentMovements />}
  </section>;
}
