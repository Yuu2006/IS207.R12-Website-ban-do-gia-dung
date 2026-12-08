import { ChevronLeft, Printer } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { getDashboard } from '../../services/reports-service.js';
import { resolveRange } from '../../utils/report-range.js';
import Modal from './Modal.jsx';
import { AdminField } from './SimpleCrud.jsx';

const periods = [['7', '7 ngày'], ['28', '28 ngày'], ['quarter', 'Quý này'], ['custom', 'Tùy chọn']];
const sections = [['kpi', 'Chỉ số tổng hợp'], ['status', 'Đơn theo trạng thái'], ['top', 'Sản phẩm bán chạy nhất'], ['tools', 'Công cụ hỗ trợ chọn mua'], ['stock', 'Cảnh báo tồn kho']];
const papers = ['A4', 'A3', 'Letter'];
const statusLabels = { pending: 'Chờ xác nhận', confirmed: 'Đã xác nhận', preparing: 'Đang chuẩn bị', shipping: 'Đang giao', delivered: 'Đã giao', completed: 'Hoàn tất', cancelled: 'Đã hủy' };
const vnd = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);
const count = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('vi-VN').format(value);
const day = ymd => ymd.split('-').reverse().join('/');
const slug = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Bảng hai cột đơn giản cho trang in; rows rỗng hiện ghi chú thay vì số 0 giả.
function PrintTable({ head, rows, empty }) {
  return rows.length ? <table className="ad-pv-table"><thead><tr>{head.map(cell => <th key={cell}>{cell}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row[0]}>{row.slice(1).map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}</tbody></table> : <p className="hc-muted">{empty}</p>;
}

function ReportSection({ id, data }) {
  const { sales, decisionTools: tools } = data;
  if (id === 'kpi') return <PrintTable head={['Chỉ số', 'Giá trị']} rows={[
    ['net', 'Doanh thu thuần', vnd(sales.netRevenueVnd)], ['gross', 'Doanh thu bán', vnd(sales.grossSalesVnd)], ['refund', `Hoàn tiền (${count(sales.refundCount)} lượt)`, vnd(sales.refundsVnd)],
    ['placed', 'Đơn đã đặt', count(sales.placedOrders)], ['completed', 'Đơn hoàn tất', count(sales.completedOrders)], ['aov', 'Giá trị đơn trung bình', vnd(sales.averageOrderValueVnd)],
    ['customers', 'Khách mua', count(sales.purchasingCustomers)], ['units', 'Sản phẩm bán', count(sales.soldUnits)],
  ]} />;
  if (id === 'status') return <PrintTable head={['Trạng thái', 'Số đơn']} rows={data.ordersByStatus.map(row => [row.status, statusLabels[row.status] || row.status, count(row.orders)])} empty="Không có đơn đặt trong kỳ." />;
  if (id === 'top') return <PrintTable head={['Sản phẩm', 'Đã bán', 'Doanh thu dòng hàng']} rows={data.topProducts.map(row => [row.productId, row.productName, count(row.soldUnits), vnd(row.revenueVnd)])} empty="Chưa có đơn hoàn tất trong kỳ." />;
  if (id === 'tools') return <PrintTable head={['Chỉ số', 'Giá trị']} rows={[
    ['fit', 'Lượt FitCheck', count(tools.fitChecks)], ['notfit', 'Tỷ lệ không phù hợp', tools.notFitRate === null ? '—' : `${Math.round(tools.notFitRate * 1000) / 10}%`], ['tco', 'Lượt tính TCO', count(tools.tcoCalculations)],
    ['care', 'Bảo trì hoàn tất', count(tools.careCompleted)], ['checklist', 'Checklist giao/lắp hoàn tất', count(tools.installationChecklistsCompleted)],
  ]} />;
  return <PrintTable head={['SKU', 'Sản phẩm', 'Tồn / ngưỡng']} rows={data.lowStock.items.map(row => [row.variantId, row.sku, `${row.productName}${row.variantName ? ` · ${row.variantName}` : ''}`, `${row.stockQuantity} / ${row.threshold}`])} empty="Không có SKU dưới ngưỡng." />;
}

// Xuất báo cáo PDF: xem trước bằng số liệu GET /admin/dashboard rồi dùng hộp in của trình duyệt (chọn "Lưu dưới dạng PDF").
// shortcut: PDF do trình duyệt tạo từ trang in, không sinh tệp phía máy chủ; đổi sang thư viện PDF nếu cần gửi tự động.
export default function ReportExportDialog({ initialPeriod = '28', initialRange = { from: '', to: '' }, onClose }) {
  const uid = useId();
  const [values, setValues] = useState({ title: 'Báo cáo doanh thu', period: initialPeriod, from: initialRange.from, to: initialRange.to, sections: sections.map(([key]) => key), paper: 'A4', landscape: false, footer: true });
  const [preview, setPreview] = useState(false);
  const [report, setReport] = useState({ data: null, error: '', loading: false });
  const set = (name, value) => setValues(current => ({ ...current, [name]: value }));
  const rangeError = values.period === 'custom' && values.from && values.to && values.to < values.from ? 'Ngày kết thúc phải sau ngày bắt đầu.' : '';
  const range = resolveRange(values.period, values);
  const fileName = `${slug(values.title) || 'bao-cao'}.pdf`;
  const orientation = values.landscape ? 'Ngang' : 'Dọc';
  const toggleSection = key => set('sections', values.sections.includes(key) ? values.sections.filter(item => item !== key) : [...values.sections, key]);
  const today = new Date().toLocaleDateString('vi-VN');
  const canPreview = Boolean(range && values.title.trim() && values.sections.length);

  useEffect(() => {
    if (!preview || !range) return undefined;
    const controller = new AbortController();
    setReport({ data: null, error: '', loading: true });
    getDashboard(range.from, range.to, { signal: controller.signal })
      .then(data => setReport({ data, error: '', loading: false }))
      .catch(error => { if (!controller.signal.aborted) setReport({ data: null, error: error.message || 'Không tải được số liệu báo cáo.', loading: false }); });
    return () => controller.abort();
  }, [preview, range?.from, range?.to]);

  // Tên tệp gợi ý cho hộp "Lưu dưới dạng PDF" lấy từ document.title; trả lại tiêu đề trang sau khi in.
  function print() {
    const previous = document.title;
    document.title = fileName.replace(/\.pdf$/, '');
    window.print();
    document.title = previous;
  }

  if (preview) return <Modal bare className="ad-pv" title="Xem trước báo cáo PDF" onClose={() => setPreview(false)}>
    <style>{`@page { size: ${values.paper} ${values.landscape ? 'landscape' : 'portrait'}; margin: 12mm; }`}</style>
    <div className="ad-pv-bar">
      <button className="hc-button hc-button--outline hc-icon-btn" type="button" aria-label="Quay lại" onClick={() => setPreview(false)}><ChevronLeft size={18} aria-hidden="true" /></button>
      <div><b>{fileName}</b><span>{values.paper} · {orientation}</span></div>
      <button className="hc-button" type="button" disabled={!report.data} onClick={print}><Printer size={18} aria-hidden="true" />In / Lưu PDF</button>
    </div>
    <div className="ad-pv-wrap"><article className="ad-pv-page" aria-label="Trang báo cáo">
      <header><div><span className="eyebrow">BÁO CÁO · HOMECARE</span><h1>{values.title}</h1></div><div className="meta">Kỳ báo cáo: {day(range.from)} – {day(range.to)}<br />Ngày xuất: {today}</div></header>
      {report.loading && <p className="hc-muted" role="status">Đang tải số liệu…</p>}
      {report.error && <p className="hc-error" role="alert">{report.error}</p>}
      {report.data && sections.filter(([key]) => values.sections.includes(key)).map(([key, label]) => <section key={key}><h3>{label}</h3><ReportSection id={key} data={report.data} /></section>)}
      {report.data && <p className="ad-pv-note">Doanh thu ghi nhận khi đơn hoàn tất và đã thanh toán, trừ hoàn tiền mô phỏng trong kỳ; đơn hủy không tính. Giờ Việt Nam.</p>}
      {values.footer && <footer><span>HomeCare · Báo cáo nội bộ</span><span>Ngày xuất {today}</span></footer>}
    </article></div>
  </Modal>;

  return <Modal wide title="Xuất báo cáo PDF" description="Chọn kỳ báo cáo, nội dung và định dạng trang." onClose={onClose}>
    <form className="hc-form" noValidate onSubmit={event => { event.preventDefault(); if (canPreview) setPreview(true); }}>
      <p className="hc-note" role="note">Xem trước dùng số liệu thật của kỳ đã chọn; bấm “In / Lưu PDF” rồi chọn “Lưu dưới dạng PDF” trong hộp in của trình duyệt.</p>
      <AdminField field={{ id: `${uid}-title`, name: 'title', label: 'Tiêu đề báo cáo', required: true, maxLength: 150 }} value={values.title} onChange={value => set('title', value)} />
      <fieldset className="hc-fieldset"><legend>Kỳ báo cáo <span aria-hidden="true">*</span></legend>
        <div className="hc-seg-row">{periods.map(([key, label]) => <label className="hc-seg" key={key}><input type="radio" name={`${uid}-period`} value={key} checked={values.period === key} onChange={() => set('period', key)} />{label}</label>)}</div></fieldset>
      {values.period === 'custom' && <div className="hc-form-grid">
        <AdminField field={{ id: `${uid}-from`, name: 'from', label: 'Từ ngày', type: 'date' }} value={values.from} onChange={value => set('from', value)} />
        <AdminField field={{ id: `${uid}-to`, name: 'to', label: 'Đến ngày', type: 'date' }} value={values.to} error={rangeError} onChange={value => set('to', value)} />
      </div>}
      <fieldset className="hc-fieldset"><legend>Nội dung đưa vào báo cáo</legend>
        <div className="ad-checks hc-subform">{sections.map(([key, label]) => <label className="hc-check" key={key}><input type="checkbox" checked={values.sections.includes(key)} onChange={() => toggleSection(key)} />{label}</label>)}</div></fieldset>
      <div className="hc-form-grid">
        <AdminField field={{ id: `${uid}-paper`, name: 'paper', label: 'Khổ giấy', type: 'select', options: papers.map(item => [item, item]) }} value={values.paper} onChange={value => set('paper', value || 'A4')} />
        <fieldset className="hc-fieldset"><legend>Hướng trang</legend><div className="hc-seg-row">{[[false, 'Dọc'], [true, 'Ngang']].map(([landscape, label]) => <label className="hc-seg" key={label}><input type="radio" name={`${uid}-orient`} checked={values.landscape === landscape} onChange={() => set('landscape', landscape)} />{label}</label>)}</div></fieldset>
      </div>
      <label className="hc-check"><input type="checkbox" checked={values.footer} onChange={event => set('footer', event.target.checked)} />Hiển thị ngày xuất ở chân trang</label>
      <div className="hc-form-footer"><span className="hc-muted">Tên tệp: {fileName}</span><span className="hc-actions">
        <button className="hc-button hc-button--outline" type="button" onClick={onClose}>Hủy</button>
        <button className="hc-button" type="submit" disabled={!canPreview}>Xem trước và xuất</button>
      </span></div>
    </form>
  </Modal>;
}
