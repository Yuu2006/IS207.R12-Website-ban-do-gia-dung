import { useId, useState } from 'react';
import { getDashboard } from '../../services/reports-service.js';
import { resolveRange } from '../../utils/report-range.js';
import { buildWorkbook, downloadBlob } from '../../utils/excel-export.js';
import Modal from './Modal.jsx';
import { AdminField } from './SimpleCrud.jsx';

const periods = [['7', '7 ngày'], ['28', '28 ngày'], ['quarter', 'Quý này'], ['custom', 'Tùy chọn']];
const sections = [['kpi', 'Chỉ số tổng hợp'], ['status', 'Đơn theo trạng thái'], ['top', 'Sản phẩm bán chạy nhất'], ['tools', 'Công cụ hỗ trợ chọn mua'], ['stock', 'Cảnh báo tồn kho']];
const statusLabels = { pending: 'Chờ xác nhận', confirmed: 'Đã xác nhận', preparing: 'Đang chuẩn bị', shipping: 'Đang giao', delivered: 'Đã giao', completed: 'Hoàn tất', cancelled: 'Đã hủy' };
const NOTE = 'Doanh thu ghi nhận khi đơn hoàn tất và đã thanh toán, trừ hoàn tiền mô phỏng trong kỳ; đơn hủy không tính. Giờ Việt Nam.';
const day = ymd => ymd.split('-').reverse().join('/');
const slug = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const emptyRow = text => [[text]];

// Số liệu thô (không định dạng) để Excel tự tính; giá trị null thành ô trống.
function sectionRows(id, data) {
  const { sales, decisionTools: tools } = data;
  if (id === 'kpi') return [['Chỉ số', 'Giá trị'], ['Doanh thu thuần (VNĐ)', sales.netRevenueVnd], ['Doanh thu bán (VNĐ)', sales.grossSalesVnd], ['Hoàn tiền (VNĐ)', sales.refundsVnd], ['Số lượt hoàn tiền', sales.refundCount], ['Đơn đã đặt', sales.placedOrders], ['Đơn hoàn tất', sales.completedOrders], ['Giá trị đơn trung bình (VNĐ)', sales.averageOrderValueVnd], ['Khách mua', sales.purchasingCustomers], ['Sản phẩm bán', sales.soldUnits]];
  if (id === 'status') return data.ordersByStatus.length ? [['Mã trạng thái', 'Trạng thái', 'Số đơn'], ...data.ordersByStatus.map(row => [row.status, statusLabels[row.status] || row.status, row.orders])] : emptyRow('Không có đơn đặt trong kỳ.');
  if (id === 'top') return data.topProducts.length ? [['Mã sản phẩm', 'Sản phẩm', 'Đã bán', 'Doanh thu dòng hàng (VNĐ)'], ...data.topProducts.map(row => [row.productId, row.productName, row.soldUnits, row.revenueVnd])] : emptyRow('Chưa có đơn hoàn tất trong kỳ.');
  if (id === 'tools') return [['Chỉ số', 'Giá trị'], ['Lượt FitCheck', tools.fitChecks], ['Tỷ lệ không phù hợp (%)', tools.notFitRate === null ? '' : Math.round(tools.notFitRate * 1000) / 10], ['Lượt tính TCO', tools.tcoCalculations], ['Bảo trì hoàn tất', tools.careCompleted], ['Checklist giao/lắp hoàn tất', tools.installationChecklistsCompleted]];
  return data.lowStock.items.length ? [['Mã biến thể', 'SKU', 'Sản phẩm', 'Tồn', 'Ngưỡng'], ...data.lowStock.items.map(row => [row.variantId, row.sku, `${row.productName}${row.variantName ? ` · ${row.variantName}` : ''}`, row.stockQuantity, row.threshold])] : emptyRow('Không có SKU dưới ngưỡng.');
}

// Xuất báo cáo Excel: số liệu GET /admin/dashboard, mỗi mục chọn là một sheet, kèm sheet thông tin kỳ báo cáo.
export default function ReportExportDialog({ initialPeriod = '28', initialRange = { from: '', to: '' }, onClose }) {
  const uid = useId();
  const [values, setValues] = useState({ title: 'Báo cáo doanh thu', period: initialPeriod, from: initialRange.from, to: initialRange.to, sections: sections.map(([key]) => key) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (name, value) => setValues(current => ({ ...current, [name]: value }));
  const rangeError = values.period === 'custom' && values.from && values.to && values.to < values.from ? 'Ngày kết thúc phải sau ngày bắt đầu.' : '';
  const range = resolveRange(values.period, values);
  const fileName = `${slug(values.title) || 'bao-cao'}.xls`;
  const toggleSection = key => set('sections', values.sections.includes(key) ? values.sections.filter(item => item !== key) : [...values.sections, key]);
  const canExport = Boolean(range && values.title.trim() && values.sections.length) && !busy;

  async function exportExcel(event) {
    event.preventDefault();
    if (!canExport) return;
    setBusy(true);
    setError('');
    try {
      const data = await getDashboard(range.from, range.to);
      const info = { name: 'Thông tin', rows: [['Báo cáo', values.title.trim()], ['Kỳ báo cáo', `${day(range.from)} – ${day(range.to)}`], ['Ngày xuất', new Date().toLocaleDateString('vi-VN')], ['Ghi chú', NOTE]] };
      const selected = sections.filter(([key]) => values.sections.includes(key)).map(([key, label]) => ({ name: label, rows: sectionRows(key, data) }));
      downloadBlob(buildWorkbook([info, ...selected]), fileName);
      onClose();
    } catch (err) {
      setError(err.message || 'Không xuất được báo cáo Excel.');
    } finally {
      setBusy(false);
    }
  }

  return <Modal wide title="Xuất báo cáo Excel" description="Chọn kỳ báo cáo và nội dung. Mỗi nội dung là một sheet trong tệp Excel." onClose={onClose}>
    <form className="hc-form" noValidate onSubmit={exportExcel}>
      <AdminField field={{ id: `${uid}-title`, name: 'title', label: 'Tiêu đề báo cáo', required: true, maxLength: 150 }} value={values.title} onChange={value => set('title', value)} />
      <fieldset className="hc-fieldset"><legend>Kỳ báo cáo <span aria-hidden="true">*</span></legend>
        <div className="hc-seg-row">{periods.map(([key, label]) => <label className="hc-seg" key={key}><input type="radio" name={`${uid}-period`} value={key} checked={values.period === key} onChange={() => set('period', key)} />{label}</label>)}</div></fieldset>
      {values.period === 'custom' && <div className="hc-form-grid">
        <AdminField field={{ id: `${uid}-from`, name: 'from', label: 'Từ ngày', type: 'date' }} value={values.from} onChange={value => set('from', value)} />
        <AdminField field={{ id: `${uid}-to`, name: 'to', label: 'Đến ngày', type: 'date' }} value={values.to} error={rangeError} onChange={value => set('to', value)} />
      </div>}
      <fieldset className="hc-fieldset"><legend>Nội dung đưa vào tệp</legend>
        <div className="ad-checks hc-subform">{sections.map(([key, label]) => <label className="hc-check" key={key}><input type="checkbox" checked={values.sections.includes(key)} onChange={() => toggleSection(key)} />{label}</label>)}</div></fieldset>
      {error && <p className="hc-error" role="alert">{error}</p>}
      <div className="hc-form-footer"><span className="hc-muted">Tên tệp: {fileName}</span><span className="hc-actions">
        <button className="hc-button hc-button--outline" type="button" onClick={onClose}>Hủy</button>
        <button className="hc-button" type="submit" disabled={!canExport}>{busy ? 'Đang xuất…' : 'Xuất Excel'}</button>
      </span></div>
    </form>
  </Modal>;
}
