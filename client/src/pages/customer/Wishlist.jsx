import { useCallback, useEffect, useMemo, useState } from 'react';
import { Heart } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import ProductCard from '../../components/ProductCard.jsx';
import AccountSection, { AccountEmpty, primaryButton } from '../../components/account/AccountSection.jsx';
import { Toast } from '../../components/ui/Toast.jsx';
import { useOrderService } from '../../context/OrderServiceContext.jsx';
import { getProduct } from '../../services/catalog-service.js';
import { API_URL } from '../../services/http-client.js';
import { getWishlist, removeWishlist } from '../../services/wishlist-service.js';

// Catalog lưu ảnh upload dạng đường dẫn tương đối; gắn host API để ảnh tải được từ storefront.
const imageSource = value => !value ? '' : /^https?:\/\//i.test(value) ? value : `${API_URL}${value.startsWith('/') ? '' : '/'}${value}`;

const sorts = [['newest', 'Mới thêm'], ['price_asc', 'Giá tăng'], ['price_desc', 'Giá giảm']];

// Dòng GET /wishlist -> dạng ProductCard dùng; API chưa có hãng/đánh giá nên không hiển thị số giả.
export function wishlistCard(row, index = 0) {
  return {
    id: String(row.product_id),
    name: row.name,
    price: Number(row.min_price) || 0,
    inStock: Number(row.total_stock) > 0,
    variant_count: Number(row.variant_count) || 0,
    image: imageSource(row.image_url),
    brand: row.brand_name || '',
    rating: null,
    reviews: 0,
    addedAt: Date.parse(row.created_at) || 0,
    order: index,
  };
}

export function sortWishlist(cards, sort) {
  const list = [...cards];
  if (sort === 'price_asc') return list.sort((a, b) => a.price - b.price || a.order - b.order);
  if (sort === 'price_desc') return list.sort((a, b) => b.price - a.price || a.order - b.order);
  return list.sort((a, b) => b.addedAt - a.addedAt || a.order - b.order);
}

// Yêu thích (UI-ACC-04). Guard đăng nhập nằm ở CustomerAccountLayout.
export default function Wishlist() {
  const navigate = useNavigate();
  const orderService = useOrderService();
  const [rows, setRows] = useState(null);
  const [loadState, setLoadState] = useState({ loading: true, error: null });
  const [sort, setSort] = useState('newest');
  const [busyId, setBusyId] = useState('');
  const [addingId, setAddingId] = useState('');
  const [toast, setToast] = useState(null);

  // Lỗi mạng giữ nguyên lưới đang hiện, chỉ báo lỗi trong khối kèm nút Thử lại.
  const load = useCallback(async signal => {
    setLoadState(current => ({ ...current, loading: true, error: null }));
    try {
      const data = await getWishlist({ signal });
      if (signal?.aborted) return;
      setRows(Array.isArray(data) ? data : []);
      setLoadState({ loading: false, error: null });
    } catch (error) {
      if (!signal?.aborted) setLoadState({ loading: false, error });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const cards = useMemo(() => sortWishlist((rows || []).map(wishlistCard), sort), [rows, sort]);

  async function handleRemove(product) {
    if (busyId) return;
    setBusyId(product.id);
    try {
      await removeWishlist(product.id);
      setRows(current => (current || []).filter(row => String(row.product_id) !== product.id));
      setToast({ tone: 'success', title: 'Đã bỏ yêu thích', message: product.name });
    } catch (error) {
      setToast({ tone: 'danger', title: 'Chưa bỏ yêu thích được', message: error.message });
    } finally {
      setBusyId('');
    }
  }

  // Cùng quy tắc với trang chủ: sản phẩm nhiều SKU phải chọn SKU ở trang chi tiết.
  async function handleAddToCart(product) {
    if (addingId) return;
    if (!product.inStock) { setToast({ tone: 'danger', title: 'Sản phẩm hết hàng', message: product.name }); return; }
    if (product.variant_count !== 1) { navigate(`/products/${product.id}`); return; }
    setAddingId(product.id);
    try {
      const detail = await getProduct(product.id);
      const variant = detail.variants?.find(item => Number(item.is_active ?? 1) && Number(item.stock_quantity) > 0);
      if (!variant) throw new Error('SKU của sản phẩm hiện đã hết hàng.');
      await orderService.addCartItem(String(variant.id), 1);
      setToast({ tone: 'success', title: 'Đã thêm vào giỏ hàng', message: product.name });
    } catch (error) {
      setToast({ tone: 'danger', title: 'Chưa thêm được vào giỏ', message: error.message || 'Hãy thử lại.' });
    } finally {
      setAddingId('');
    }
  }

  return <AccountSection eyebrow="Tài khoản" title="Sản phẩm yêu thích" description="Lưu lại sản phẩm để so sánh và mua sau."
    actions={rows?.length > 0 && <label className="flex items-center gap-gutter-sm text-body-md text-light-on-surface-variant">Sắp xếp
      <select value={sort} onChange={event => setSort(event.target.value)} className="rounded-md border border-light-outline-variant bg-light-surface-lowest px-gutter-sm py-gutter-xs text-body-md text-light-on-surface focus:border-light-primary focus:outline-none">
        {sorts.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>}>
    {loadState.error && <div role="alert" className="mb-gutter-lg flex flex-wrap items-center justify-between gap-gutter-sm rounded-2xl border border-accent-sale bg-light-surface-lowest p-gutter-md">
      <p className="text-body-md text-accent-sale">{loadState.error.message || 'Không tải được danh sách yêu thích.'}</p>
      <button type="button" onClick={() => load()} disabled={loadState.loading} className="rounded-md border border-light-outline-variant px-gutter-md py-gutter-xs text-label-lg hover:border-light-primary disabled:opacity-50">{loadState.loading ? 'Đang thử lại…' : 'Thử lại'}</button>
    </div>}

    {rows === null && loadState.loading && <p role="status" className="rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-section text-center text-body-md text-light-on-surface-variant">Đang tải sản phẩm yêu thích…</p>}

    {rows?.length === 0 && <AccountEmpty icon={Heart} title="Chưa có sản phẩm yêu thích" action={<Link to="/products" className={`${primaryButton} mt-gutter-sm`}>Khám phá sản phẩm</Link>}>
      Bấm biểu tượng trái tim trên sản phẩm để lưu vào đây.
    </AccountEmpty>}

    {cards.length > 0 && <div className="grid grid-cols-2 items-stretch gap-gutter-md md:grid-cols-3 xl:grid-cols-4">
      {cards.map(product => <ProductCard
        key={product.id}
        product={product}
        navigate={id => navigate(`/products/${id}`)}
        onAddToCart={handleAddToCart}
        adding={addingId === product.id}
        favorite
        onToggleWishlist={handleRemove}
        wishlistBusy={busyId === product.id}
      />)}
    </div>}

    {toast && <div className="fixed bottom-gutter-lg right-gutter-lg z-[200] max-w-sm" aria-live="polite"><Toast tone={toast.tone} title={toast.title} message={toast.message} onClose={() => setToast(null)} /></div>}
  </AccountSection>;
}
