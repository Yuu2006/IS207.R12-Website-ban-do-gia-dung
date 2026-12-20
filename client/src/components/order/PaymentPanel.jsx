import { useEffect, useRef, useState } from 'react';
import { CreditCard, FileText, ReceiptText, RefreshCw } from 'lucide-react';
import { useOrderService } from '../../context/OrderServiceContext.jsx';
import { useOrderAction, useOrderQuery } from '../../hooks/use-order-api.js';
import { confirmBankTransfer, orderDocument, paymentStatus, simulateFullRefund } from '../../services/payment-service.js';
import { money, paymentLabel, statusLabels } from '../../services/order-ui-data.js';
import OrderApiState from './OrderApiState.jsx';
import './payment-panel.css';

// Genuine payment evidence comes from the HTTP ledger; the local order mock cannot confirm transfers.
export default function PaymentPanel({ order, staff = false, onUpdated }) {
  const service = useOrderService();
  const resource = useOrderQuery(signal => paymentStatus(order.id, staff, { signal }), [order.id, order.version, staff], { enabled: service.mode === 'http' });
  const action = useOrderAction();
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [document, setDocument] = useState(null);
  const [documentError, setDocumentError] = useState('');
  const [documentBusy, setDocumentBusy] = useState(false);
  const payment = resource.data;
  useEffect(() => {
    if (payment?.status !== 'pending' && payment?.deposit?.status !== 'pending') return undefined;
    const timer = setInterval(resource.reload, 10000);
    return () => clearInterval(timer);
  }, [payment?.status, payment?.deposit?.status, order.id]);

  async function confirm(event) {
    event.preventDefault();
    const input = { expectedVersion: payment.version, amount: Number(amount), bankTransactionRef: reference.trim(), reason: reason.trim() };
    const result = await action.run(`confirm-bank:${order.id}`, input, options => confirmBankTransfer(order.id, input, options));
    if (result) { resource.setData(result); onUpdated?.(); }
  }

  async function showDocument(type) {
    if (documentBusy) return;
    setDocumentBusy(true); setDocumentError('');
    try { setDocument(await orderDocument(order.id, staff, type)); }
    catch (error) { setDocumentError(error.message); }
    finally { setDocumentBusy(false); }
  }

  if (service.mode !== 'http') return <p className="oc-muted">Chứng từ và xác nhận chuyển khoản cần dữ liệu đơn hàng thật.</p>;
  return <section className="oc-card oc-form-section payment-panel"><header className="payment-panel-heading"><span className="payment-panel-icon"><CreditCard size={20} aria-hidden="true" /></span><h2>Giao dịch và chứng từ</h2></header><OrderApiState {...resource} retry={resource.reload} />
    {payment?.deposit && <section className="oc-deposit-notice" aria-label="Thông tin cọc COD"><h3>{({pending: 'Chờ đặt cọc 20%', paid: 'Đã nhận cọc 20%', cancelled: 'Đã hủy yêu cầu cọc', expired: 'Đã hết hạn đặt cọc', refunded: 'Đã hoàn cọc mô phỏng'})[payment.deposit.status]}</h3><p>Tổng đơn: <strong>{money(payment.amount)}</strong></p><p>Tiền cọc: <strong>{money(payment.deposit.amount)}</strong></p>{order.status === 'cancelled' ? <p>Đơn đã hủy, không thu phần còn lại.</p> : <p>Phần còn lại thu khi giao: <strong>{money(payment.status === 'paid' ? 0 : payment.deposit.remainingAmount)}</strong></p>}{payment.deposit.status === 'pending' && <p>Hạn xác nhận cọc: {new Date(payment.deposit.expiresAt).toLocaleString('vi-VN')}. Quá hạn đơn sẽ tự hủy, hoàn lại lượt giữ hàng.</p>}{payment.deposit.paidAt && <p>Đã nhận cọc lúc {new Date(payment.deposit.paidAt).toLocaleString('vi-VN')}. {payment.status === 'paid' ? 'Đã thu đủ cả tiền cọc và phần còn lại.' : payment.deposit.status === 'refunded' ? 'Đã hoàn toàn bộ cọc theo hình thức mô phỏng.' : 'Đơn chưa được ghi nhận thanh toán đủ.'}</p>}</section>}
    {payment && <><div className="payment-overview">
      <div className="payment-overview-total"><span className="payment-field-label">Số tiền thanh toán</span><strong className="payment-total">{money(payment.amount)}</strong><span className="payment-status" data-status={payment.status}>{payment.deposit?.status === 'paid' && payment.status === 'unpaid' ? 'Đã cọc · chưa thanh toán đủ' : paymentLabel(payment.status)}</span></div>
      <div className="payment-reference"><span className="payment-field-label">Mã thanh toán</span><span className="payment-reference-value">{payment.reference || 'Chưa có mã thanh toán'}</span></div>
    </div>
      {payment.refundRequired && <p className="oc-error" role="status">Khoản thu cần đối soát/hoàn tiền. Đơn không được tiếp tục giao tự động.</p>}
      {payment.simulatedRefund && <p role="status">Đã hoàn tiền mô phỏng {money(payment.simulatedRefund.amount)} lúc {new Date(payment.simulatedRefund.refundedAt).toLocaleString('vi-VN')}. Không có giao dịch hoàn tiền ngân hàng thực tế.</p>}
      {staff && payment.canSimulateRefund && <RefundForm payment={payment} onRefunded={result => { resource.setData(result); onUpdated?.(); }} />}
      {payment.bank && <div className="payment-bank">{payment.bank.demo ? <div className="payment-demo-mark" role="note"><strong>MÔ PHỎNG</strong><span>KHÔNG CHUYỂN TIỀN THẬT</span><small>Không tạo mã QR ngân hàng thật.</small></div> : payment.bank.qrUrl && <img src={payment.bank.qrUrl} alt="QR chuyển khoản theo số tiền và nội dung của đơn" referrerPolicy="no-referrer" />}<div><p>Ngân hàng (BIN): {payment.bank.bankBin}</p><p>Số tài khoản: <strong>{payment.bank.accountNo}</strong></p><p>Chủ tài khoản: {payment.bank.accountName}</p><p>Nội dung: <strong>{payment.bank.content}</strong></p><p>{payment.bank.demo ? 'Số tiền xác nhận mô phỏng: ' : 'Chuyển đúng '}{money(payment.deposit?.amount ?? payment.amount)}. Trạng thái sẽ cập nhật sau khi nhân viên kiểm tra tiền vào.</p><small>Nếu ảnh QR không tải được, dùng thông tin tài khoản và nội dung bên trên.</small></div></div>}
      {staff && ((payment.method === 'BANK_TRANSFER' && payment.status === 'pending') || payment.canConfirmDeposit) && <form className="payment-confirm" onSubmit={confirm}><h3>{payment.deposit ? 'Xác nhận tiền cọc' : 'Xác nhận tiền vào từ sao kê'}</h3>{payment.bank?.demo && <p className="oc-deposit-notice">Mô phỏng đối soát, không xác nhận giao dịch ngân hàng thật. Nhập số tiền {money(payment.deposit?.amount ?? payment.amount)} và mã giao dịch demo riêng cho đơn.</p>}<label className="oc-field">Số tiền thực nhận (VND)<input type="number" required min="1" step="1" value={amount} disabled={action.busy || action.uncertain} onChange={event => setAmount(event.target.value)} /></label><label className="oc-field">Mã giao dịch ngân hàng<input required maxLength={80} value={reference} disabled={action.busy || action.uncertain} onChange={event => setReference(event.target.value)} /></label><label className="oc-field">Ghi chú nguồn đối soát<textarea required minLength={10} maxLength={500} value={reason} disabled={action.busy || action.uncertain} onChange={event => setReason(event.target.value)} placeholder="Đã kiểm tra tiền vào trên sao kê/tài khoản nhận…" /></label>{action.error && <p className="oc-error" role="alert">{action.error.message}</p>}<button type="submit" className="oc-button" disabled={action.busy}>{action.busy ? 'Đang xác nhận…' : action.uncertain ? 'Thử lại cùng xác nhận' : payment.deposit ? 'Xác nhận đã nhận cọc' : 'Xác nhận đã nhận đủ tiền'}</button></form>}
      <div className="payment-document-actions"><div className="payment-document-buttons"><button type="button" className="oc-button" disabled={documentBusy || !['paid', 'refunded', 'partially_refunded'].includes(payment.status)} onClick={() => showDocument('CUSTOMER')}><ReceiptText size={16} aria-hidden="true" />Biên nhận khách hàng</button>{staff && <button type="button" className="oc-button oc-button--outline" disabled={documentBusy || !['paid', 'refunded', 'partially_refunded'].includes(payment.status)} onClick={() => showDocument('INTERNAL')}><FileText size={16} aria-hidden="true" />Chứng từ nội bộ</button>}</div><button type="button" className="oc-text-action payment-refresh" onClick={resource.reload}><RefreshCw size={15} aria-hidden="true" />Kiểm tra trạng thái</button></div>
      {!['paid', 'refunded', 'partially_refunded'].includes(payment.status) && <p className="oc-muted">Biên nhận chỉ phát hành khi đã xác nhận thu tiền.</p>}
      {staff && payment.audit?.length > 0 && <details className="payment-history"><summary>Lịch sử xử lý thanh toán <span>({payment.audit.length})</span></summary><div className="payment-history-events">{payment.audit.map((event, index) => <p key={index}>{event.created_at} · {event.event_type} · {event.actor_role} #{event.actor_id || 'SYSTEM'} · {event.reference_code || ''} · {money(Number(event.amount))} · {event.reason}</p>)}</div></details>}
    </>}{documentError && <p className="oc-error" role="alert">{documentError}</p>}
    {document && <Receipt document={document} onClose={() => setDocument(null)} />}
  </section>;
}

// The server authorizes ADMIN and calculates the full amount; UI confirmation explicitly names simulation.
function RefundForm({ payment, onRefunded }) {
  const action = useOrderAction();
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (!confirmed) return;
    const input = { expectedVersion: payment.version, reason: reason.trim() };
    const result = await action.run(`simulate-refund:${payment.orderId}`, input, options => simulateFullRefund(payment.orderId, input, options));
    if (result) onRefunded(result);
  }
  return <form className="payment-confirm" onSubmit={submit}>
    <h3>{payment.deposit ? 'Hoàn toàn bộ cọc mô phỏng' : 'Hoàn toàn bộ tiền mô phỏng'}</h3>
    <p>Đơn đã hủy · Số tiền: <strong>{money(payment.refundAmount ?? payment.amount)}</strong>. Thao tác chỉ ghi nhận trong đồ án, không chuyển tiền qua ngân hàng.</p>
    <label className="oc-field">Lý do hoàn tiền<textarea required minLength={10} maxLength={500} value={reason} disabled={action.busy || action.uncertain} onChange={event => setReason(event.target.value)} /></label>
    <label><input type="checkbox" required checked={confirmed} disabled={action.busy || action.uncertain} onChange={event => setConfirmed(event.target.checked)} /> Tôi xác nhận hoàn toàn bộ {payment.deposit ? 'tiền cọc' : 'tiền'} mô phỏng cho đơn này.</label>
    {action.error && <p className="oc-error" role="alert">{action.error.message}</p>}
    <button type="submit" className="oc-button" disabled={action.busy || !confirmed}>{action.busy ? 'Đang ghi nhận…' : action.uncertain ? 'Thử lại cùng yêu cầu hoàn' : 'Xác nhận hoàn tiền mô phỏng'}</button>
  </form>;
}

function Receipt({ document, onClose }) {
  const sale = document.snapshot;
  const dialogRef = useRef(null);
  useEffect(() => {
    const previous = window.document.activeElement;
    dialogRef.current?.querySelector('button')?.focus();
    return () => previous?.focus?.();
  }, []);
  return <div ref={dialogRef} onKeyDown={event => { if (event.key === "Escape") onClose(); if (event.key === "Tab") { const buttons = dialogRef.current?.querySelectorAll("button"); if (buttons?.length && (event.shiftKey ? window.document.activeElement === buttons[0] : window.document.activeElement === buttons[buttons.length - 1])) { event.preventDefault(); buttons[event.shiftKey ? buttons.length - 1 : 0].focus(); } } }} className="payment-receipt-overlay" role="dialog" aria-modal="true" aria-label="Chứng từ bán hàng"><article className="payment-receipt"><div className="payment-print-actions"><button type="button" onClick={() => window.print()}>In / Lưu PDF</button><button type="button" onClick={onClose}>Đóng</button></div><header><h2>{sale.merchant.name}</h2><p>{sale.merchant.address} · {sale.merchant.phone}</p><h3>{document.type === 'INTERNAL' ? 'CHỨNG TỪ KIỂM SOÁT NỘI BỘ' : 'BIÊN NHẬN BÁN HÀNG'}</h3><p>{document.code} · Đơn {sale.orderCode}</p><p>Phát hành: {new Date(document.issuedAt).toLocaleString('vi-VN')}</p></header><p>Khách hàng: {sale.customer.recipientName} · {sale.customer.phone}</p><p>{sale.customer.addressLine}</p><table><thead><tr><th>Sản phẩm / SKU</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>{sale.items.map(item => <tr key={item.orderItemId}><td>{item.productName}<br /><small>{item.skuCode} · {item.variantName}</small></td><td>{item.quantity}</td><td>{money(item.unitPrice)}</td><td>{money(item.unitPrice * item.quantity)}</td></tr>)}</tbody></table><dl><dt>Tiền hàng</dt><dd>{money(sale.totals.subtotal)}</dd><dt>Giảm giá</dt><dd>−{money(sale.totals.discount)}</dd><dt>Giao hàng</dt><dd>{money(sale.totals.shipping)}</dd>{sale.deposit && <><dt>Cọc chuyển khoản đã nhận</dt><dd>{money(sale.deposit.amount)}</dd><dt>COD đã thu khi giao</dt><dd>{money(sale.deposit.remainingAmount)}</dd></>}<dt>Tổng đã thu</dt><dd><strong>{money(sale.totals.total)}</strong></dd></dl><p>{sale.paymentMethod} · Thu tiền: {new Date(sale.paidAt).toLocaleString('vi-VN')}</p><p>Trạng thái hiện tại: {statusLabels[document.currentOrderStatus]} · {paymentLabel(document.currentPaymentStatus)}{document.refundRequired ? ' · Cần đối soát/hoàn tiền' : ''}</p>{document.simulatedRefund && <p>Hoàn tiền mô phỏng: {money(document.simulatedRefund.amount)} · {new Date(document.simulatedRefund.refundedAt).toLocaleString('vi-VN')}. Không thực hiện hoàn tiền qua ngân hàng.</p>}{document.type === 'INTERNAL' && <><h4>Nhật ký thanh toán</h4>{document.paymentAudit?.map((event, index) => <p key={index}>{event.event_type} · {event.reference_code} · {event.actor_role} #{event.actor_id || 'SYSTEM'} · {event.reason}</p>)}</>}<footer>Biên nhận bán hàng; không phải hóa đơn điện tử thuế. Bản in lại giữ nguyên snapshot giao dịch bán.</footer></article></div>;
}
