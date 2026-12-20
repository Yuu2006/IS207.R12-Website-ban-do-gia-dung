import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Icon, ProductLines, StatusBadge, Totals } from '../../components/order/OrderParts.jsx';
import { money, orderTotal, paymentLabel } from '../../services/order-ui-data.js';
import { useCustomerAuth } from '../../context/CustomerAuthContext.jsx';
import { canCancelOrder } from '../../utils/order-state.js';
import { useOrderService } from '../../context/OrderServiceContext.jsx';
import { useOrderAction, useOrderQuery } from '../../hooks/use-order-api.js';
import OrderApiState from '../../components/order/OrderApiState.jsx';
import { isUncertainApiError } from '../../services/api-client.js';
import AnimatedTabs from '../../components/common/AnimatedTabs.jsx';
import PaymentPanel from '../../components/order/PaymentPanel.jsx';
import { API_URL } from '../../services/http-client.js';
import { uploadReturnEvidencePhoto } from '../../services/order-service.js';
import AccountSection from '../../components/account/AccountSection.jsx';
import OrderReviewModal from '../../components/reviews/OrderReviewModal.jsx';

const filters = [['all', 'Tất cả'], ['pending', 'Chờ xác nhận'], ['processing', 'Đang chuẩn bị'], ['shipping', 'Đang giao'], ['delivered', 'Đã giao'], ['cancelled', 'Đã hủy']];
const returnCategories = [['SAFETY_HAZARD', 'Nguy cơ an toàn'], ['DEFECTIVE', 'Lỗi chức năng'], ['TRANSIT_DAMAGE', 'Hư hỏng khi vận chuyển'], ['WRONG_ITEM', 'Giao sai sản phẩm'], ['MISSING_COMPONENT', 'Thiếu phụ kiện'], ['SPEC_MISMATCH', 'Sai thông số cam kết'], ['COSMETIC_DAMAGE', 'Trầy xước nhẹ'], ['PACKAGING_ONLY', 'Chỉ hư bao bì'], ['BUYER_REMORSE', 'Đổi ý sau mua'], ['CUSTOMER_MISUSE', 'Hư hỏng do sử dụng'], ['OTHER', 'Vấn đề khác']];
const returnStatusLabels = { requested: 'Đã gửi · chờ SALES phân loại', pending_manager: 'Đang chờ quản lý xem xét', approved: 'Đã duyệt · chờ kho nhận hàng', rejected: 'Yêu cầu bị từ chối', refunded: 'Đã ghi nhận hoàn tiền mô phỏng' };
const canCancel = canCancelOrder;
// Đơn hàng khách nằm trong khu tài khoản (UI-ACC-02); /orders cũ chuyển hướng về đây.
const ordersBase = '/account/orders';

// Hiển thị snapshot đơn hàng, trạng thái thanh toán và lịch sử xử lý.
export function OrderDetailContent({ order, staff = false, onUpdated }) {
  const subtotal = order.totals?.subtotal ?? order.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return <><div className="oc-detail-grid">
    <section className="oc-card oc-form-section"><h2><Icon name="pin" />Địa chỉ nhận hàng</h2><strong>{order.customer.name}</strong><p>{order.customer.phone}</p><p>{order.customer.address}</p>{order.note && <p className="oc-muted">Ghi chú: {order.note}</p>}</section>
    <section className="oc-card oc-form-section"><h2><Icon name="card" />Thanh toán</h2><strong>{order.method}</strong><p><span className={`oc-payment-state ${order.payment === 'paid' ? 'is-paid' : ''}`}>{order.deposit?.status === 'pending' && order.status !== 'cancelled' ? 'Chờ cọc 20%' : order.deposit?.status === 'paid' && order.payment === 'unpaid' ? 'Đã cọc · chưa thanh toán đủ' : paymentLabel(order.payment)}</span></p><small className="oc-muted">Trạng thái thanh toán độc lập với trạng thái đơn.</small></section>
    <PaymentPanel order={order} staff={staff} onUpdated={onUpdated} />
  </div><section className="oc-card oc-form-section"><h2><Icon name="box" />Sản phẩm trong đơn</h2><ProductLines items={order.items} /><Totals subtotal={subtotal} discount={order.discount} shipping={order.shipping} /></section>
  <section className="oc-card oc-form-section"><h2><Icon name="clock" />Hành trình đơn hàng</h2><ol className="oc-timeline">{order.history.map((entry, index) => <li key={`${entry.status}-${index}`}><span className={`oc-timeline-dot ${entry.status === 'cancelled' ? 'is-cancelled' : ''}`}><Icon name="check" size={13} /></span><div><StatusBadge status={entry.status} /><p>{entry.date} · {entry.actor}</p>{entry.reason && <small>Lý do: {entry.reason}</small>}</div></li>)}</ol></section></>;
}

export default function OrderHistory({ initialOrders, detail = false }) {
  const { user, refreshSession } = useCustomerAuth();
  const service = useOrderService();
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [reason, setReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [returning, setReturning] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [returnCategory, setReturnCategory] = useState('DEFECTIVE');
  const [returnItems, setReturnItems] = useState({});
  const [returnPhotos, setReturnPhotos] = useState([]);
  const [returnPhotoBusy, setReturnPhotoBusy] = useState(false);
  const [returnUploadError, setReturnUploadError] = useState('');
  const [reviewingOrder, setReviewingOrder] = useState(null);
  const action = useOrderAction({ onUnauthorized: () => refreshSession().catch(() => {}) });
  const busy = action.busy;
  const [tabDirection, setTabDirection] = useState('forward');
  const reorderAttempt = useRef(null);
  const { orderId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const apiStatus = filter === 'all' ? undefined : filter === 'processing' ? 'confirmed,preparing' : filter === 'delivered' ? 'delivered,completed' : filter;
  const resource = useOrderQuery(signal => detail ? service.getCustomerOrder(orderId, { signal }) : service.listCustomerOrders({ status: apiStatus, page, signal }),
    [service, user?.id, detail, orderId, apiStatus, page], { initialData: initialOrders === undefined ? null : detail ? initialOrders.find(order => String(order.id) === orderId) ?? null : { items: initialOrders, pagination: { page: 1, totalPages: 1, totalItems: initialOrders.length } } });
  const selected = detail ? resource.data : null;
  const customerOrders = detail ? [] : resource.data?.items ?? [];

  function selectFilter(nextFilter) {
    if (nextFilter === filter) return;
    setTabDirection(filters.findIndex(([value]) => value === nextFilter) > filters.findIndex(([value]) => value === filter) ? 'forward' : 'backward');
    setFilter(nextFilter);
    setPage(1);
  }

  async function buyAgain(order) {
    const result = await action.run(`reorder:${order.id}`, { id: order.id }, async options => {
      if (!reorderAttempt.current || reorderAttempt.current.id !== order.id) {
        const cart = await service.getCart();
        reorderAttempt.current = { id: order.id, expectedCartVersion: cart.cartVersion };
      }
      try { return await service.reorder(order.id, { expectedCartVersion: reorderAttempt.current.expectedCartVersion }, options); }
      catch (failure) { if (!isUncertainApiError(failure)) reorderAttempt.current = null; throw failure; }
    });
    if (result) { reorderAttempt.current = null; navigate('/checkout'); }
  }

  async function cancelOrder(event) {
    event.preventDefault();
    if (!selected || busy) return;
    const request = { expectedVersion: selected.version, reason: reason.trim() };
    const result = await action.run(`cancel:${selected.id}`, request, options => service.cancelOrder(selected.id, request, options));
    if (!result) return;
    resource.setData(result);
    setCancelling(false);
    setNotice('Yêu cầu hủy đơn đã được ghi nhận.');
  }

  // Retry keeps the same idempotency key; creation is not approval/refund/restocking.
  async function requestReturn(event) {
    event.preventDefault();
    if (!selected || busy) return;
    const items = Object.entries(returnItems).filter(([, quantity]) => Number(quantity) > 0).map(([orderItemId, quantity]) => ({ orderItemId, quantity: Number(quantity) }));
    if (!items.length || items.some(item => !Number.isSafeInteger(item.quantity) || item.quantity < 1)) return;
    const request = { expectedVersion: selected.version, issueCategory: returnCategory, reason: returnReason.trim(), items, photos: returnPhotos };
    const result = await action.run(`return:${selected.id}`, request, options => service.createReturnRequest(selected.id, request, options));
    if (!result) return;
    resource.setData({ ...selected, returnRequest: result });
    setReturning(false);
    setReturnItems({});
    setReturnPhotos([]);
    setReturnUploadError('');
    setNotice('Yêu cầu trả hàng đã được gửi để xét duyệt.');
  }

  if (detail) return <main className="oc-main"><Link className="oc-back-link" to={ordersBase}>← Tất cả đơn hàng</Link>
    {resource.loading || (resource.error && resource.error.status !== 404) ? <OrderApiState {...resource} retry={resource.reload} /> : !selected ? <div className="oc-empty"><Icon name="box" size={40} /><h1>Không tìm thấy đơn hàng</h1><p>Đơn hàng không tồn tại hoặc không thuộc tài khoản của bạn.</p><Link className="oc-button" to={ordersBase}>Xem đơn hàng</Link></div> : <>
      <div className="oc-title-row"><div><span className="oc-eyebrow">CHI TIẾT ĐƠN HÀNG</span><h1>#{selected.code || selected.id}</h1><p>Đặt ngày {selected.date}</p></div><StatusBadge status={selected.status} deposit={selected.deposit} /></div>
      {location.state?.created && <div className="oc-notice" role="status">Đặt hàng thành công.</div>}
      {notice && <div className="oc-notice" role="status">{notice}</div>}
      {action.error && <div className="oc-error" role="alert">{action.error.message}{action.error.status === 409 && !action.uncertain && <button type="button" className="oc-text-action" onClick={resource.reload}>Tải lại đơn hàng</button>}</div>}
      <div className="oc-stack"><OrderDetailContent order={selected} /><div className="oc-detail-actions">
        {canCancel(selected.status) && <button className="oc-button oc-button--danger" disabled={busy || action.uncertain} onClick={() => setCancelling(!cancelling)}>Yêu cầu hủy đơn</button>}
        {selected.status === 'completed' && <button className="oc-button" type="button" disabled={busy} onClick={() => setReviewingOrder(selected)}>Đánh giá đơn hàng</button>}
        {['delivered', 'completed', 'cancelled'].includes(selected.status) && <button className="oc-button oc-button--outline" disabled={busy} onClick={() => buyAgain(selected)}>Mua lại</button>}
        {['delivered', 'completed'].includes(selected.status) && selected.payment === 'paid' && !selected.returnRequest && <button className="oc-button oc-button--outline" disabled={busy || action.uncertain} onClick={() => setReturning(!returning)}>Yêu cầu trả hàng</button>}
      </div>
      {reviewingOrder && <OrderReviewModal order={reviewingOrder} onClose={() => setReviewingOrder(null)} onAnySubmitted={() => setNotice('Cảm ơn bạn đã gửi đánh giá cho đơn hàng!')} />}
      {selected.returnRequest && <section className="oc-card oc-form-section" aria-label="Yêu cầu trả hàng"><h2>Yêu cầu trả hàng</h2><p>{returnStatusLabels[selected.returnRequest.status] || 'Yêu cầu đã được cập nhật'}</p><p>{selected.returnRequest.reason}</p>{selected.returnRequest.items?.length > 0 && <ul>{selected.returnRequest.items.map(item => <li key={item.orderItemId}>{item.productName} · {item.skuCode} · số lượng yêu cầu {item.quantity}</li>)}</ul>}{selected.returnRequest.photos?.length > 0 && <div className="oc-return-photos" aria-label="Ảnh bằng chứng trả hàng">{selected.returnRequest.photos.map(photo => <img key={photo} src={`${API_URL}${photo}`} alt="Ảnh bằng chứng trả hàng" loading="lazy" />)}</div>}{selected.returnRequest.decisionReason && <p><strong>Lý do cập nhật:</strong> {selected.returnRequest.decisionReason}</p>}<small className="oc-muted">Gửi yêu cầu không đồng nghĩa với chấp thuận trả hàng hoặc hoàn tiền.</small></section>}
      {returning && <form className="oc-card oc-form-section" onSubmit={requestReturn}><h2>Chọn sản phẩm và số lượng cần trả</h2><div className="oc-return-lines">{selected.items.map(item => <label className="oc-return-line" key={item.orderItemId || item.sku_id}><input type="checkbox" checked={Number(returnItems[item.orderItemId]) > 0} disabled={busy || action.uncertain || !item.orderItemId} onChange={event => setReturnItems(current => ({ ...current, [item.orderItemId]: event.target.checked ? 1 : 0 }))} /><span>{item.name}<small>{item.sku} · đã mua {item.quantity}</small></span>{Number(returnItems[item.orderItemId]) > 0 && <input aria-label={`Số lượng trả ${item.name}`} type="number" min="1" max={item.quantity} step="1" value={returnItems[item.orderItemId]} disabled={busy || action.uncertain} onChange={event => setReturnItems(current => ({ ...current, [item.orderItemId]: event.target.value }))} />}</label>)}</div><label className="oc-field">Nhóm vấn đề<select value={returnCategory} onChange={event => setReturnCategory(event.target.value)} disabled={busy || action.uncertain}>{returnCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="oc-field">Mô tả vấn đề với sản phẩm<textarea value={returnReason} onChange={event => setReturnReason(event.target.value)} required maxLength={500} disabled={busy || action.uncertain} /></label><label className="oc-field">Ảnh bằng chứng (tối đa 5)<input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy || returnPhotoBusy || action.uncertain || returnPhotos.length >= 5} onChange={async event => { const files = Array.from(event.target.files || []); event.target.value = ''; if (!files.length) return; const accepted = files.slice(0, Math.max(0, 5 - returnPhotos.length)); if (accepted.some(file => !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024)) { setReturnUploadError('Ảnh phải là JPEG, PNG hoặc WebP và không quá 5 MB.'); return; } setReturnUploadError(''); setReturnPhotoBusy(true); try { const urls = await Promise.all(accepted.map(uploadReturnEvidencePhoto)); setReturnPhotos(current => [...current, ...urls]); } catch (failure) { setReturnUploadError(failure.message || 'Không tải được ảnh bằng chứng.'); } finally { setReturnPhotoBusy(false); } }} /></label>{returnUploadError && <p className="oc-error" role="alert">{returnUploadError}</p>}{returnPhotoBusy && <p role="status">Đang tải ảnh bằng chứng…</p>}{returnPhotos.length > 0 && <ul>{returnPhotos.map(photo => <li key={photo}><img className="oc-return-photo-thumb" src={`${API_URL}${photo}`} alt="Ảnh đã tải lên" /><button className="oc-text-action" type="button" onClick={() => setReturnPhotos(current => current.filter(item => item !== photo))}>Bỏ ảnh</button></li>)}</ul>}<small className="oc-muted">Ảnh JPEG, PNG hoặc WebP tối đa 5 MB. Chỉ gửi yêu cầu; SALES/ADMIN sẽ xét duyệt trước khi kho nhận hàng.</small><div className="oc-detail-actions"><button type="button" className="oc-button oc-button--outline" disabled={busy || returnPhotoBusy || action.uncertain} onClick={() => setReturning(false)}>Đóng</button><button className="oc-button" disabled={!returnReason.trim() || !Object.values(returnItems).some(quantity => Number(quantity) > 0) || busy || returnPhotoBusy}>{busy ? 'Đang gửi…' : action.uncertain ? 'Thử lại yêu cầu trả hàng' : 'Gửi yêu cầu'}</button></div></form>}
      {cancelling && <form className="oc-card oc-form-section" onSubmit={cancelOrder}><h2>Lý do hủy đơn</h2><label className="oc-field">Vui lòng cho biết lý do<textarea value={reason} onChange={event => setReason(event.target.value)} required maxLength={500} disabled={busy || action.uncertain} /></label><div className="oc-detail-actions"><button type="button" className="oc-button oc-button--outline" disabled={busy || action.uncertain} onClick={() => setCancelling(false)}>Giữ đơn hàng</button><button className="oc-button oc-button--danger" disabled={!reason.trim() || busy}>{busy ? 'Đang gửi…' : action.uncertain ? 'Thử lại yêu cầu hủy' : 'Xác nhận hủy'}</button></div></form>}</div>
    </>}
  </main>;

  const visible = customerOrders.filter(order => filter === 'all' || (filter === 'processing' ? ['confirmed', 'preparing'].includes(order.status) : filter === 'delivered' ? ['delivered', 'completed'].includes(order.status) : order.status === filter));
  return <main className="oc-main"><AccountSection eyebrow="Tài khoản" title="Đơn hàng của tôi" description="Theo dõi trạng thái và thông tin các đơn hàng của bạn." documentTitle={false}>
    <AnimatedTabs className="oc-filter-tabs" options={filters} value={filter} onChange={selectFilter} label="Lọc đơn theo trạng thái" idPrefix="orders-filter" panelId="orders-panel" />
    {action.error && <p className="oc-error" role="alert">{action.error.message}</p>}
    <div id="orders-panel" key={filter} className={`oc-order-list oc-order-list--${tabDirection}`} role="tabpanel" aria-labelledby={`orders-filter-${filter}`}>{resource.loading || resource.error ? <OrderApiState {...resource} retry={resource.reload} /> : visible.length ? visible.map(order => <article className="oc-card oc-order-card" key={order.id}>
      <Link to={`${ordersBase}/${order.id}`} className="oc-order-header"><span className="oc-section-icon"><Icon name="box" size={18} /></span><span className="oc-order-meta"><strong>#{order.code || order.id}</strong><small>Đặt ngày {order.date}</small></span><StatusBadge status={order.status} deposit={order.deposit} /><Icon name="arrow" size={16} /></Link>
      <ProductLines items={order.items} /><div className="oc-order-footer"><div><span className="oc-total-line"><span>Tổng cộng</span><strong>{money(orderTotal(order))}</strong></span><small>{order.method} · {order.deposit?.status === 'pending' && order.status !== 'cancelled' ? 'Chờ cọc 20%' : order.deposit?.status === 'paid' && order.payment === 'unpaid' ? 'Đã cọc · chưa thanh toán đủ' : paymentLabel(order.payment)}</small></div><div className="oc-order-buttons">{order.status === 'completed' && <button className="oc-button" type="button" disabled={busy} onClick={() => setReviewingOrder(order)}>Đánh giá</button>}{['completed', 'delivered', 'cancelled'].includes(order.status) && <button className="oc-button oc-button--outline" disabled={busy} onClick={() => buyAgain(order)}>Mua lại</button>}<Link className={order.status === 'shipping' ? 'oc-button' : 'oc-text-action'} to={`${ordersBase}/${order.id}`} aria-label={`${order.status === 'shipping' ? 'Theo dõi' : 'Xem chi tiết'} đơn hàng ${order.id}`}>{order.status === 'shipping' ? 'Theo dõi đơn hàng' : 'Xem chi tiết'}</Link></div></div>
    </article>) : <div className="oc-card oc-empty"><Icon name="box" size={42} /><h2>{filter !== 'all' ? 'Chưa có đơn hàng ở trạng thái này' : 'Bạn chưa có đơn hàng'}</h2><p>Đơn hàng của bạn sẽ xuất hiện tại đây sau khi đặt thành công.</p>{filter !== 'all' ? <button className="oc-button oc-button--outline" onClick={() => selectFilter('all')}>Xem tất cả đơn hàng</button> : <Link className="oc-button" to="/products">Khám phá sản phẩm</Link>}</div>}</div>
    {!resource.loading && !resource.error && resource.data?.pagination.totalPages > 1 && <nav className="oc-detail-actions" aria-label="Phân trang đơn hàng"><button className="oc-button oc-button--outline" disabled={page <= 1 || busy} onClick={() => setPage(value => value - 1)}>Trang trước</button><span>Trang {page} / {resource.data.pagination.totalPages}</span><button className="oc-button oc-button--outline" disabled={page >= resource.data.pagination.totalPages || busy} onClick={() => setPage(value => value + 1)}>Trang sau</button></nav>}
    {reviewingOrder && <OrderReviewModal order={reviewingOrder} onClose={() => setReviewingOrder(null)} onAnySubmitted={() => setNotice('Cảm ơn bạn đã gửi đánh giá cho đơn hàng!')} />}
    {notice && <div className="oc-notice" role="status" style={{ marginTop: 12 }}>{notice}</div>}
  </AccountSection></main>;
}
