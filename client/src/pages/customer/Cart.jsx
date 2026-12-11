import { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, Minus, Package, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useOrderAction } from '../../hooks/use-order-api.js';
import { useOrderService } from '../../context/OrderServiceContext.jsx';
import { money } from '../../services/order-ui-data.js';
import { API_URL } from '../../services/http-client.js';
import { addWishlist } from '../../services/wishlist-service.js';

const imageSource = value => !value ? '' : /^https?:\/\//i.test(value) ? value : `${API_URL}${value.startsWith('/') ? '' : '/'}${value}`;
const card = 'rounded-2xl border border-light-outline-variant bg-light-surface-lowest';
const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary';

// Giỏ hàng (UI-ACC-03). Mọi thay đổi đi qua API giỏ (POST/PATCH/DELETE /cart/items) kèm cartVersion;
// tổng tiền và voucher lấy từ POST /checkout/quote (cùng logic với trang thanh toán), JSX không tự tính giá mua.
export default function Cart() {
  const service = useOrderService();
  const navigate = useNavigate();
  const action = useOrderAction();
  const [cart, setCart] = useState(null);
  const [addresses, setAddresses] = useState(null);
  const [loadState, setLoadState] = useState({ loading: true, error: null });
  const [lineError, setLineError] = useState(null);
  const [voucher, setVoucher] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [quote, setQuote] = useState({ loading: false, totals: null, error: null });
  const [saving, setSaving] = useState('');
  const [notice, setNotice] = useState(null);
  const lastTotals = useRef(null);

  // Lỗi mạng giữ nguyên dữ liệu đang hiện; chỉ báo lỗi trong khối kèm nút Thử lại.
  const load = useCallback(async signal => {
    setLoadState(current => ({ ...current, loading: true, error: null }));
    try {
      const [nextCart, nextAddresses] = await Promise.all([
        service.getCart({ signal }),
        service.getAddresses ? service.getAddresses({ signal }).catch(() => []) : Promise.resolve([]),
      ]);
      if (signal?.aborted) return;
      setCart(nextCart);
      setAddresses(nextAddresses);
      setLoadState({ loading: false, error: null });
    } catch (error) {
      if (!signal?.aborted) setLoadState({ loading: false, error });
    }
  }, [service]);

  useEffect(() => {
    document.title = 'Giỏ hàng · HomeCare';
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const items = cart?.items ?? [];
  const unavailable = items.filter(item => item.available === false);
  const addressId = addresses?.find(address => address.isDefault)?.id || addresses?.[0]?.id || '';

  // Báo giá từ backend: tạm tính, giảm giá voucher, phí giao, tổng. Voucher sai giữ nguyên tổng trước đó.
  useEffect(() => {
    if (!cart?.items.length || !addressId || unavailable.length || !service.quoteCheckout) {
      setQuote({ loading: false, totals: null, error: null });
      return undefined;
    }
    const controller = new AbortController();
    setQuote(current => ({ ...current, loading: true, error: null }));
    service.quoteCheckout({ cartVersion: cart.cartVersion, addressId, paymentMethod: 'COD', voucherCode: appliedVoucher }, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        lastTotals.current = result.totals;
        setQuote({ loading: false, totals: result.totals, error: null });
      })
      .catch(error => { if (!controller.signal.aborted) setQuote({ loading: false, totals: lastTotals.current, error }); });
    return () => controller.abort();
  }, [service, cart?.cartVersion, cart?.items.length, addressId, appliedVoucher, unavailable.length]);

  async function mutate(item, name, input, call) {
    if (!cart || action.busy) return;
    setLineError(null);
    setNotice(null);
    const result = await action.run(name, input, call);
    if (result) {
      setCart(result);
      return;
    }
    // Lỗi từ backend (vd. vượt tồn) hiện cạnh dòng; tải lại giỏ để số lượng trở về giá trị hợp lệ trên server.
    setLineError({ skuId: item.sku_id });
    void load();
  }

  function updateQuantity(item, quantity) {
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999 || quantity === item.quantity) return;
    const input = { variantId: String(item.sku_id), quantity, expectedCartVersion: cart.cartVersion };
    void mutate(item, 'updateCartItem', input, options => service.updateCartItem(input.variantId, input.quantity, input.expectedCartVersion, options));
  }

  function removeItem(item) {
    const input = { variantId: String(item.sku_id), expectedCartVersion: cart.cartVersion };
    void mutate(item, 'removeCartItem', input, options => service.removeCartItem(input.variantId, input.expectedCartVersion, options));
  }

  // Lưu vào yêu thích trước; chỉ xóa khỏi giỏ khi lưu thành công để không mất sản phẩm.
  async function moveToWishlist(item) {
    if (!item.productId || saving || locked) return;
    setSaving(item.sku_id);
    setNotice(null);
    try {
      // Server thêm lại không tạo dòng trùng nên mỗi lần bấm dùng khóa chống gửi lặp mới.
      await addWishlist(item.productId, { idempotencyKey: crypto.randomUUID() });
    } catch (error) {
      setNotice({ skuId: item.sku_id, tone: 'error', message: error.message || 'Chưa lưu được vào yêu thích.' });
      setSaving('');
      return;
    }
    const input = { variantId: String(item.sku_id), expectedCartVersion: cart.cartVersion };
    const result = await action.run('removeCartItem', input, options => service.removeCartItem(input.variantId, input.expectedCartVersion, options));
    setSaving('');
    if (result) {
      setCart(result);
      setNotice({ tone: 'success', message: `Đã chuyển “${item.name}” vào yêu thích.` });
    } else {
      setNotice({ skuId: item.sku_id, tone: 'error', message: 'Đã lưu vào yêu thích nhưng chưa xóa được khỏi giỏ. Hãy thử xóa lại.' });
      void load();
    }
  }

  function applyVoucher(event) {
    event.preventDefault();
    setAppliedVoucher(voucher.trim().toUpperCase() || null);
  }

  const locked = action.busy || action.uncertain;
  const voucherError = quote.error?.code?.startsWith('VOUCHER_') ? quote.error : null;
  const otherQuoteError = quote.error && !voucherError ? quote.error : null;
  // Không có địa chỉ: chỉ hiển thị tạm tính theo đơn giá server trả về; phí giao và voucher xác nhận ở bước thanh toán.
  const fallbackSubtotal = items.filter(item => item.available !== false).reduce((sum, item) => sum + item.price * item.quantity, 0);
  const totals = quote.totals;
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return <main className="mx-auto w-full max-w-page px-gutter-md pb-section pt-gutter-lg lg:px-page-margin lg:pt-gutter-xl">
    <nav aria-label="Đường dẫn" className="mb-gutter-sm text-body-sm text-light-on-surface-variant"><Link to="/" className="hover:text-light-primary">Trang chủ</Link><span aria-hidden="true"> / </span><span aria-current="page">Giỏ hàng</span></nav>
    <h1 className="mb-gutter-lg font-display text-headline-md text-light-on-surface">Giỏ hàng{cart && items.length > 0 && <span className="ml-gutter-sm text-title-md text-light-on-surface-variant">({itemCount} sản phẩm)</span>}</h1>

    {loadState.error && <div role="alert" className={`${card} mb-gutter-lg flex flex-wrap items-center justify-between gap-gutter-sm border-accent-sale p-gutter-md`}>
      <p className="text-body-md text-accent-sale">{loadState.error.message || 'Không tải được giỏ hàng.'}</p>
      <button type="button" onClick={() => load()} disabled={loadState.loading} className={`rounded-md border border-light-outline-variant px-gutter-md py-gutter-xs text-label-lg text-light-on-surface hover:border-light-primary disabled:opacity-50 ${focusRing}`}>{loadState.loading ? 'Đang thử lại…' : 'Thử lại'}</button>
    </div>}

    {!cart && loadState.loading && <div role="status" className={`${card} p-section text-center text-body-md text-light-on-surface-variant`}>Đang tải giỏ hàng…</div>}

    {cart && items.length === 0 && <div className={`${card} flex flex-col items-center gap-gutter-md px-gutter-lg py-section-lg text-center`}>
      <span aria-hidden="true" className="relative flex h-28 w-28 items-center justify-center rounded-full bg-light-surface-low text-light-primary">
        <ShoppingBag size={52} strokeWidth={1.5} />
        <span className="absolute right-3 top-4 h-4 w-4 rounded-full bg-accent-sale" />
      </span>
      <h2 className="font-display text-title-lg text-light-on-surface">Giỏ hàng của bạn đang trống</h2>
      <p className="max-w-md text-body-md text-light-on-surface-variant">Khám phá tủ lạnh, máy giặt, máy lạnh chính hãng và thêm sản phẩm bạn thích vào giỏ.</p>
      <Link to="/products" className={`rounded-md bg-light-primary px-gutter-xl py-gutter-sm text-label-lg uppercase tracking-wide text-light-on-primary hover:bg-light-primary-container ${focusRing}`}>Tiếp tục mua sắm</Link>
    </div>}

    {cart && items.length > 0 && <div className="grid items-start gap-gutter-lg lg:grid-cols-12">
      {/* min-w-0: ô lưới mặc định rộng theo nội dung, tên/biến thể dài sẽ kéo tràn ngang trên mobile. */}
      <section aria-label="Sản phẩm trong giỏ" className="grid min-w-0 gap-gutter-md lg:col-span-8">
        {notice?.tone === 'success' && <p role="status" className="rounded-md bg-status-done px-gutter-md py-gutter-sm text-body-md text-status-on-done">{notice.message} <Link to="/account/wishlist" className="font-semibold underline">Xem yêu thích</Link></p>}
        {action.error && !lineError && !notice && <p role="alert" className="rounded-md bg-status-error px-gutter-md py-gutter-sm text-body-md text-accent-sale">{action.error.message}</p>}
        {items.map(item => {
          const off = item.available === false;
          const atMax = Number.isSafeInteger(item.availableQuantity) && item.quantity >= item.availableQuantity;
          return <article key={item.sku_id} className={`${card} flex min-w-0 gap-gutter-md p-gutter-md ${off ? 'opacity-60' : ''}`}>
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-light-surface-low sm:h-28 sm:w-28">
              <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-light-on-surface-variant"><Package size={28} /></span>
              {item.image && <img src={imageSource(item.image)} alt={item.name} className="relative h-full w-full object-cover" onError={event => { event.currentTarget.hidden = true; }} />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-gutter-xs">
              <div className="flex items-start justify-between gap-gutter-sm">
                <div className="min-w-0">
                  {item.brand && <p className="truncate text-label-md uppercase tracking-wide text-light-on-surface-variant">{item.brand}</p>}
                  <h2 className="line-clamp-2 text-title-sm text-light-on-surface" title={item.name}>
                    {item.productId && !off ? <Link to={`/products/${item.productId}`} className={`hover:text-light-primary hover:underline ${focusRing}`}>{item.name}</Link> : item.name}
                  </h2>
                </div>
                <button type="button" aria-label={`Xóa ${item.name} khỏi giỏ hàng`} title="Xóa" disabled={locked} onClick={() => removeItem(item)} className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-light-on-surface-variant hover:bg-light-surface-low hover:text-accent-sale disabled:opacity-50 ${focusRing}`}><Trash2 size={18} /></button>
              </div>
              <p className="truncate text-body-sm text-light-on-surface-variant">{[item.variant, `SKU ${item.sku}`].filter(Boolean).join(' · ')}</p>
              {off ? <span className="w-fit rounded-sm bg-status-error px-gutter-sm py-[2px] text-label-md text-accent-sale">Ngừng kinh doanh</span>
                : <div className="mt-auto flex flex-wrap items-end justify-between gap-gutter-sm pt-gutter-xs">
                  <div className="flex flex-col gap-gutter-xs">
                    <div className="inline-flex w-fit items-center rounded-md border border-light-outline-variant" role="group" aria-label={`Số lượng ${item.name}`}>
                      <button type="button" aria-label={`Giảm số lượng ${item.name}`} disabled={locked || item.quantity <= 1} onClick={() => updateQuantity(item, item.quantity - 1)} className={`flex h-9 w-9 items-center justify-center text-light-on-surface hover:text-light-primary disabled:opacity-40 ${focusRing}`}><Minus size={14} /></button>
                      <span aria-live="polite" className="min-w-8 text-center text-title-sm tabular-nums">{item.quantity}</span>
                      <button type="button" aria-label={`Tăng số lượng ${item.name}`} disabled={locked || atMax} onClick={() => updateQuantity(item, item.quantity + 1)} className={`flex h-9 w-9 items-center justify-center text-light-on-surface hover:text-light-primary disabled:opacity-40 ${focusRing}`}><Plus size={14} /></button>
                    </div>
                    {Number.isSafeInteger(item.availableQuantity) && <small className="text-body-sm text-light-on-surface-variant">Còn {item.availableQuantity} sản phẩm</small>}
                  </div>
                  <div className="text-right">
                    <p className="text-title-md tabular-nums text-light-on-surface">{money(item.price * item.quantity)}</p>
                    {item.listPrice > item.price && <p className="text-body-sm tabular-nums text-light-on-surface-variant"><span className="sr-only">Giá gốc </span><del>{money(item.listPrice * item.quantity)}</del></p>}
                    {item.quantity > 1 && <p className="text-body-sm tabular-nums text-light-on-surface-variant">{money(item.price)} / sản phẩm</p>}
                  </div>
                </div>}
              {item.productId && !off && <button type="button" disabled={locked || Boolean(saving)} onClick={() => moveToWishlist(item)} aria-label={`Chuyển ${item.name} vào yêu thích`} className={`inline-flex w-fit items-center gap-gutter-xs text-body-sm font-semibold text-light-primary hover:underline disabled:opacity-50 ${focusRing}`}><Heart size={14} aria-hidden="true" />{saving === item.sku_id ? 'Đang chuyển…' : 'Chuyển vào yêu thích'}</button>}
              {notice?.skuId === item.sku_id && <p role="alert" className="text-body-sm text-accent-sale">{notice.message}</p>}
              {lineError?.skuId === item.sku_id && action.error && <p role="alert" className="text-body-sm text-accent-sale">{action.error.message}</p>}
            </div>
          </article>;
        })}
        <Link to="/products" className="w-fit text-label-lg text-light-primary hover:underline">← Tiếp tục mua sắm</Link>
      </section>

      <aside aria-labelledby="cart-summary" className={`${card} min-w-0 p-gutter-lg lg:sticky lg:top-24 lg:col-span-4`}>
        <h2 id="cart-summary" className="mb-gutter-md font-display text-title-lg text-light-on-surface">Tóm tắt đơn hàng</h2>
        <form onSubmit={applyVoucher} className="mb-gutter-md">
          <label htmlFor="cart-voucher" className="mb-gutter-xs block text-label-lg text-light-on-surface">Mã ưu đãi</label>
          <div className="flex gap-gutter-sm">
            <input id="cart-voucher" value={voucher} maxLength={50} disabled={locked} placeholder="Nhập mã ưu đãi" aria-invalid={Boolean(voucherError)} aria-describedby={voucherError ? 'cart-voucher-error' : 'cart-voucher-help'}
              onChange={event => { setVoucher(event.target.value); if (!event.target.value.trim()) setAppliedVoucher(null); }}
              className="min-w-0 flex-1 rounded-md border border-light-outline-variant bg-light-surface-lowest px-gutter-sm py-gutter-sm text-body-md uppercase text-light-on-surface placeholder:normal-case focus:border-light-primary focus:outline-none" />
            <button type="submit" disabled={locked || !voucher.trim()} className={`rounded-md border border-light-primary px-gutter-md text-label-lg text-light-primary hover:bg-light-primary hover:text-light-on-primary disabled:opacity-50 ${focusRing}`}>Áp dụng</button>
          </div>
          {voucherError ? <p id="cart-voucher-error" role="alert" className="mt-gutter-xs text-body-sm text-accent-sale">{voucherError.message}</p>
            : appliedVoucher && totals && !quote.loading ? <p id="cart-voucher-help" className="mt-gutter-xs text-body-sm text-status-on-done">Đã áp dụng mã {appliedVoucher}.</p>
            : <p id="cart-voucher-help" className="mt-gutter-xs text-body-sm text-light-on-surface-variant">{addressId ? 'Mỗi đơn hàng áp dụng một mã ưu đãi.' : 'Thêm địa chỉ nhận hàng để kiểm tra mã và phí giao.'}</p>}
        </form>

        <dl className="grid gap-gutter-sm border-t border-light-outline-variant pt-gutter-md text-body-md" aria-busy={quote.loading}>
          <div className="flex justify-between gap-gutter-sm"><dt className="text-light-on-surface-variant">Tạm tính</dt><dd className="tabular-nums">{money(totals ? totals.subtotal : fallbackSubtotal)}</dd></div>
          {totals?.discount > 0 && <div className="flex justify-between gap-gutter-sm"><dt className="text-light-on-surface-variant">Giảm giá</dt><dd className="tabular-nums text-accent-sale">−{money(totals.discount)}</dd></div>}
          <div className="flex justify-between gap-gutter-sm"><dt className="text-light-on-surface-variant">Phí giao hàng</dt><dd className="tabular-nums">{totals ? (totals.shipping ? money(totals.shipping) : 'Miễn phí') : 'Tính ở bước thanh toán'}</dd></div>
          <div className="mt-gutter-xs flex items-baseline justify-between gap-gutter-sm border-t border-light-outline-variant pt-gutter-md"><dt className="text-title-md text-light-on-surface">Tổng cộng</dt><dd className="font-display text-title-lg tabular-nums text-light-on-surface">{quote.loading && !totals ? '…' : money(totals ? totals.total : fallbackSubtotal)}</dd></div>
        </dl>
        {otherQuoteError && <p role="status" className="mt-gutter-sm text-body-sm text-light-on-surface-variant">Chưa lấy được báo giá: {otherQuoteError.message}</p>}
        {unavailable.length > 0 && <p role="alert" className="mt-gutter-md rounded-md bg-status-error px-gutter-sm py-gutter-xs text-body-sm text-accent-sale">Có {unavailable.length} sản phẩm đã ngừng kinh doanh. Xóa khỏi giỏ để tiếp tục thanh toán.</p>}
        <button type="button" disabled={locked || unavailable.length > 0 || Boolean(voucherError)} onClick={() => navigate('/checkout', { state: { voucherCode: appliedVoucher } })}
          className={`mt-gutter-lg w-full rounded-md bg-light-primary py-gutter-md text-label-lg uppercase tracking-wide text-light-on-primary transition-colors hover:bg-light-primary-container disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}>Thanh toán</button>
        <p className="mt-gutter-sm text-center text-body-sm text-light-on-surface-variant">Giá, tồn kho và ưu đãi được kiểm tra lại khi đặt hàng.</p>
      </aside>
    </div>}
  </main>;
}
