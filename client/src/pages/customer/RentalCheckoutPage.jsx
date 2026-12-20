import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Header from '../../components/Header.jsx';
import Footer from '../../components/Footer.jsx';
import { Icon } from '../../components/order/OrderParts.jsx';
import { requestApi } from '../../services/http-client.js';
import {
  createRental,
  formatDate,
  formatVnd,
  generateIdempotencyKey,
  quoteRental,
  resolveRentalImageUrl,
} from '../../services/rental-service.js';
import './order-workspace.css';

// Rental checkout reuses Checkout.jsx layout/classes without touching the purchase shopping cart.
export default function RentalCheckoutPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const variantId = params.get('variantId') || '';
  const productId = params.get('productId') || '';
  const startDate = params.get('start') || '';
  const endDate = params.get('end') || '';
  const quantity = Math.min(2, Math.max(1, Number(params.get('qty') || 1)));

  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState('');
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [addressesError, setAddressesError] = useState('');

  const [method, setMethod] = useState('COD');
  const [note, setNote] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [quoteReloadTick, setQuoteReloadTick] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [uncertainSubmit, setUncertainSubmit] = useState(false);
  const pendingKeyRef = useRef('');

  useEffect(() => {
    document.title = 'Đặt thuê thiết bị · HomeCare';
  }, []);

  useEffect(() => {
    let active = true;
    setAddressesLoading(true);
    setAddressesError('');
    requestApi('/users/me/addresses')
      .then(rows => {
        if (!active) return;
        const list = Array.isArray(rows) ? rows.map(addr => ({
          ...addr,
          fullAddress: [addr.addressLine, addr.ward, addr.district, addr.province].filter(Boolean).join(', '),
        })) : [];
        setAddresses(list);
        const preferred = list.find(a => a.isDefault)?.id || list[0]?.id || '';
        setAddressId(String(preferred));
      })
      .catch(err => {
        if (!active) return;
        setAddressesError(err.message || 'Không tải được sổ địa chỉ.');
      })
      .finally(() => {
        if (active) setAddressesLoading(false);
      });
    return () => { active = false; };
  }, []);

  // Reset idempotency key when booking parameters change deliberately.
  useEffect(() => {
    pendingKeyRef.current = '';
    setUncertainSubmit(false);
  }, [variantId, startDate, endDate, quantity, addressId, method]);

  useEffect(() => {
    if (!variantId || !startDate || !endDate || !addressId) {
      setQuote(null);
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setQuoteLoading(true);
    setQuoteError('');

    quoteRental(
      { variantId, startDate, endDate, quantity, addressId, paymentMethod: method },
      { signal: controller.signal },
    )
      .then(data => {
        if (!active) return;
        setQuote(data);
      })
      .catch(err => {
        if (!active || err?.name === 'AbortError') return;
        setQuote(null);
        setQuoteError(err.message || 'Không thể lấy báo giá thuê từ máy chủ.');
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [variantId, startDate, endDate, quantity, addressId, method, quoteReloadTick]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting || quoteLoading || !quote) return;
    if (!termsAccepted) {
      setSubmitError('Bạn cần đánh dấu đồng ý với điều khoản thuê và quy định hoàn cọc trước khi đặt thuê.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    if (!pendingKeyRef.current) {
      pendingKeyRef.current = generateIdempotencyKey('rental-checkout');
    }

    try {
      const result = await createRental(
        {
          variantId,
          startDate,
          endDate,
          quantity,
          addressId,
          paymentMethod: method,
          termsAccepted: true,
          quoteFingerprint: quote.quoteFingerprint,
          note: note.trim(),
        },
        { idempotencyKey: pendingKeyRef.current },
      );

      pendingKeyRef.current = '';
      setUncertainSubmit(false);

      if (result.payment?.redirectUrl) {
        window.location.assign(result.payment.redirectUrl);
        return;
      }
      navigate(`/account/rentals/${result.rental.id}`, { state: { created: true } });
    } catch (err) {
      const isUncertain = !err?.status || err.status >= 500;
      setUncertainSubmit(isUncertain);
      if (!isUncertain) {
        pendingKeyRef.current = '';
      }
      setSubmitError(err.message || 'Chưa thể tạo đơn thuê. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  }

  const missingParams = !variantId || !startDate || !endDate;
  const vnpayEnabled = quote?.paymentMethods?.VNPAY ?? true;
  const locked = submitting;

  return (
    <>
      <Header />
      <div className="order-app order-app--storefront">
        <main className="oc-main oc-main--wide">
          <div className="oc-breadcrumb">
            <Link to="/rentals">Thuê đồ</Link>
            <span>/</span>
            <span>Đặt thuê & đặt cọc</span>
          </div>

          <div className="oc-title-row">
            <div>
              <span className="oc-eyebrow">THUÊ NGẮN HẠN CÓ ĐẶT CỌC</span>
              <h1>Xác nhận đơn thuê</h1>
              <p>Phí thuê và tiền cọc được máy chủ tính toán chính xác và lưu snapshot vào đơn thuê.</p>
            </div>
            <span className="oc-secure">
              <Icon name="check" size={17} />
              Hoàn cọc sau khi thu hồi & kiểm tra
            </span>
          </div>

          {missingParams ? (
            <div className="oc-empty">
              <Icon name="bag" size={40} />
              <h2>Chưa chọn thiết bị hoặc khoảng ngày thuê</h2>
              <p>Vui lòng chọn thiết bị và khoảng ngày thuê từ danh mục cho thuê trước khi thanh toán.</p>
              <Link className="oc-button oc-button--outline" to="/rentals">Xem thiết bị cho thuê</Link>
            </div>
          ) : addressesLoading ? (
            <div className="oc-card oc-empty" role="status">Đang tải thông tin địa chỉ nhận hàng…</div>
          ) : addressesError ? (
            <div className="oc-card oc-empty" role="alert">
              <p className="oc-error">{addressesError}</p>
              <Link className="oc-button oc-button--outline" to="/rentals">Quay lại trang thuê đồ</Link>
            </div>
          ) : (
            <form className="oc-checkout-grid" noValidate onSubmit={handleSubmit}>
              <div className="oc-stack">
                <section className="oc-card oc-form-section">
                  <h2><span className="oc-section-icon"><Icon name="pin" /></span>Địa chỉ giao & thu hồi thiết bị</h2>
                  {!addresses.length ? (
                    <div className="oc-address-prompt">
                      <p role="status">Bạn chưa có địa chỉ nhận hàng trong sổ địa chỉ. Vui lòng thêm địa chỉ để tiếp tục đặt thuê.</p>
                      <Link className="oc-button oc-button--outline" to="/addresses"><Icon name="pin" size={16} />Quản lý sổ địa chỉ</Link>
                    </div>
                  ) : (
                    <>
                      <label className="oc-field">
                        Chọn địa chỉ nhận & thu hồi
                        <select value={addressId} onChange={e => setAddressId(e.target.value)} disabled={locked}>
                          {addresses.map(addr => (
                            <option key={addr.id} value={addr.id}>
                              {addr.recipientName} · {addr.fullAddress}
                            </option>
                          ))}
                        </select>
                      </label>
                      {addresses.filter(a => String(a.id) === String(addressId)).map(addr => (
                        <div key={addr.id}>
                          <strong>{addr.recipientName}</strong>
                          <p>{addr.phone}</p>
                          <p>{addr.fullAddress}</p>
                        </div>
                      ))}
                    </>
                  )}

                  <label className="oc-field">
                    Ghi chú giao & lắp đặt <span className="oc-muted">(không bắt buộc)</span>
                    <textarea
                      rows={2}
                      maxLength={500}
                      disabled={locked}
                      value={note}
                      onChange={e => setNote(e.target.value)}
                      placeholder="Ví dụ: Chung cư có thang tải hàng, gọi trước 30 phút…"
                    />
                  </label>
                </section>

                <section className="oc-card oc-form-section">
                  <h2><span className="oc-section-icon"><Icon name="card" /></span>Phương thức thanh toán (Phí thuê + Tiền cọc)</h2>
                  <fieldset className="oc-payment-options" disabled={locked}>
                    <legend className="oc-sr-only">Chọn phương thức thanh toán</legend>
                    <label className={`oc-payment-option ${method === 'COD' ? 'is-selected' : ''}`}>
                      <input type="radio" name="rentalPaymentMethod" checked={method === 'COD'} onChange={() => setMethod('COD')} />
                      <Icon name="box" />
                      <span>
                        <strong>Thanh toán khi bàn giao (COD)</strong>
                        <small>Thanh toán một lần (phí thuê + tiền cọc) cho nhân viên kho khi nhận máy và ký biên bản bàn giao.</small>
                      </span>
                    </label>

                    <label className={`oc-payment-option ${method === 'VNPAY' ? 'is-selected' : ''} ${!vnpayEnabled ? 'is-disabled' : ''}`}>
                      <input
                        type="radio"
                        name="rentalPaymentMethod"
                        disabled={!vnpayEnabled}
                        checked={method === 'VNPAY'}
                        onChange={() => setMethod('VNPAY')}
                      />
                      <Icon name="card" />
                      <span>
                        <strong>VNPay · Sandbox</strong>
                        <small>
                          {vnpayEnabled
                            ? 'Thanh toán trực tuyến phí thuê + tiền cọc. Chỗ đặt được giữ tối đa 15 phút chờ xác nhận IPN từ VNPay.'
                            : 'Cửa hàng chưa cấu hình khóa VNPay Sandbox trên môi trường này.'}
                        </small>
                      </span>
                    </label>
                  </fieldset>
                </section>

                <section className="oc-card oc-form-section">
                  <h2><span className="oc-section-icon"><Icon name="check" /></span>Điều khoản thuê & hoàn cọc</h2>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm text-[#43474E]">
                    <li>Nhân viên kho lập biên bản tình trạng và chụp ảnh thực tế khi bàn giao và khi thu hồi.</li>
                    <li>Trả trễ sau ngày kết thúc ({formatDate(endDate)}) sẽ tính phí trễ hạn theo đơn giá đã lưu trên đơn thuê.</li>
                    <li>Tiền hoàn cọc = Tiền cọc − Phí trễ hạn − Khấu trừ hư hỏng (nếu vượt tiền cọc sẽ ghi nhận khoản còn nợ để thu bổ sung).</li>
                    <li>Bạn có thể hủy đơn miễn phí trước khi thiết bị được xuất kho bàn giao.</li>
                  </ul>
                  <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#C4C6CF] bg-[#FAF9FC] p-3 text-sm font-medium text-[#1A1C1E]">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      disabled={locked}
                      onChange={e => {
                        setTermsAccepted(e.target.checked);
                        if (e.target.checked) setSubmitError('');
                      }}
                      className="mt-0.5 h-4 w-4 accent-[#022448]"
                    />
                    <span>Tôi đã đọc và đồng ý với điều khoản thuê thiết bị, quy định bảo quản và chính sách hoàn tiền cọc. *</span>
                  </label>
                </section>
              </div>

              <aside id="rental-summary" className="oc-card oc-summary">
                <h2>Tóm tắt đơn thuê</h2>

                {quoteLoading ? (
                  <p role="status" className="oc-muted">Đang tính lại báo giá từ máy chủ…</p>
                ) : quoteError ? (
                  <div role="alert">
                    <p className="oc-error">{quoteError}</p>
                    <button type="button" className="oc-button oc-button--outline" onClick={() => setQuoteReloadTick(v => v + 1)}>
                      Thử kiểm tra lại
                    </button>
                  </div>
                ) : quote ? (
                  <>
                    <div className="flex gap-3 border-b border-[#E5E7EB] pb-4">
                      {quote.imageUrl ? (
                        <img
                          src={resolveRentalImageUrl(quote.imageUrl)}
                          alt={quote.productName}
                          className="h-16 w-16 rounded-xl border border-[#E5E7EB] object-cover"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1 text-sm">
                        <strong className="block text-[#1A1C1E]">{quote.productName}</strong>
                        <span className="text-xs text-[#667085]">SKU: {quote.sku}{quote.variantName ? ` · ${quote.variantName}` : ''}</span>
                        <div className="mt-1 text-xs text-[#022448]">
                          Lịch thuê: <strong>{formatDate(quote.startDate)}</strong> → <strong>{formatDate(quote.endDate)}</strong> ({quote.rentalDays} ngày)
                        </div>
                        <div className="text-xs text-[#43474E]">
                          Số lượng: <strong>{quote.quantity} máy</strong> (còn trống {quote.availableUnits} máy)
                        </div>
                      </div>
                    </div>

                    <dl className="space-y-2 py-3 text-sm">
                      <div className="flex justify-between">
                        <dt className="text-[#667085]">Đơn giá thuê</dt>
                        <dd className="tabular-nums">
                          {formatVnd(quote.pricing.dailyPrice)}/ngày
                          {quote.pricing.monthlyApplied && quote.pricing.monthlyPrice
                            ? ` (gói tháng ${formatVnd(quote.pricing.monthlyPrice)})`
                            : ''}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#667085]">Phí thuê ({quote.rentalDays} ngày × {quote.quantity})</dt>
                        <dd className="font-medium tabular-nums">{formatVnd(quote.pricing.totalRentalFee)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#667085]">Tiền cọc ({formatVnd(quote.pricing.unitDeposit)} × {quote.quantity})</dt>
                        <dd className="font-medium tabular-nums">{formatVnd(quote.pricing.totalDeposit)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#667085]">Phí giao hàng</dt>
                        <dd className="font-medium tabular-nums">
                          {quote.pricing.shippingFee === 0 ? '0 ₫' : formatVnd(quote.pricing.shippingFee)}
                        </dd>
                      </div>
                      <div className="flex justify-between border-t border-[#E5E7EB] pt-3 text-base font-bold text-[#022448]">
                        <dt>Tổng thanh toán</dt>
                        <dd className="tabular-nums">{formatVnd(quote.pricing.totalPayable)}</dd>
                      </div>
                    </dl>
                  </>
                ) : (
                  <p className="oc-muted">Chọn địa chỉ giao hàng để xem bảng tính phí chính thức.</p>
                )}

                {submitError && <p className="oc-error" role="alert">{submitError}</p>}
                {uncertainSubmit && (
                  <p className="oc-muted">
                    Kết quả mạng chưa rõ ràng. Bấm lại nút bên dưới sẽ dùng cùng mã chống gửi lặp (Idempotency-Key) để không tạo 2 đơn thuê.
                  </p>
                )}

                <button
                  className="oc-button oc-button--full"
                  type="submit"
                  disabled={locked || quoteLoading || !quote || !addresses.length || !termsAccepted}
                >
                  {submitting ? 'Đang tạo đơn thuê…' : uncertainSubmit ? 'Thử lại đặt thuê' : 'Xác nhận đặt thuê'}
                  <Icon name="arrow" size={17} />
                </button>

                <Link
                  className="oc-back-link"
                  to={productId ? `/products/${encodeURIComponent(productId)}?variantId=${encodeURIComponent(variantId)}&tab=rent#rental-box` : '/rentals'}
                >
                  ← Thay đổi khoảng ngày hoặc thiết bị
                </Link>
              </aside>
            </form>
          )}
        </main>
      </div>
      <Footer />
    </>
  );
}
