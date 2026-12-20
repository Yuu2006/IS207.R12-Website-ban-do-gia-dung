import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Minus, Package, Plus, ShieldCheck, ShoppingCart, Truck, Zap } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { categoryPath } from '../../utils/category-path.js';
import { redirectToLoginOnUnauthorized } from '../../utils/customer-session.js';
import { API_URL } from '../../services/http-client.js';
import { getProduct, getProductAttributes } from '../../services/catalog-service.js';
import { listRentalProducts } from '../../services/rental-service.js';
import { useOrderService } from '../../context/OrderServiceContext.jsx';
import ProductReviews from '../../components/reviews/ProductReviews.jsx';
import ProductRentalPanel from '../../components/rental/ProductRentalPanel.jsx';
import { formatM } from '../../utils/length.js';
import '../customer/care-pages.css';

const money = value => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Number(value || 0));
const imageSource = value => !value ? '' : /^https?:\/\//i.test(value) ? value : `${API_URL}${value.startsWith('/') ? value : `/${value}`}`;

function productSpecifications(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function attributeValue(attribute) {
  if (attribute.data_type === 'boolean') {
    if (attribute.value_boolean === null || attribute.value_boolean === undefined) return 'Chưa cập nhật';
    return Number(attribute.value_boolean) === 1 ? 'Có' : 'Không';
  }
  const value = attribute.data_type === 'number' ? attribute.value_number : attribute.value_text;
  if (value === null || value === undefined || value === '') return 'Chưa cập nhật';
  if (attribute.unit === 'mm') return formatM(value);
  const formatted = attribute.data_type === 'number' && Number.isFinite(Number(value))
    ? new Intl.NumberFormat('vi-VN').format(Number(value)) : String(value);
  return `${formatted}${attribute.unit ? ` ${attribute.unit}` : ''}`;
}

// SKU được chọn quyết định đồng thời giá, tồn kho và giới hạn số lượng trên trang chi tiết.
export function selectProductVariant(variants = [], variantId = '') {
  return variants.find(item => String(item.id) === String(variantId)) || variants[0] || null;
}

function baseSpecificationValue(value) {
  return value === null || value === undefined || value === '' ? 'Chưa cập nhật' : String(value);
}

export function ProductSpecifications({ attributes = [], baseSpecifications = {} }) {
  const hasSpecifications = attributes.length > 0 || Object.keys(baseSpecifications).length > 0;
  return <section className="live-product__specs hc-card">
    <h2>Thông số sản phẩm</h2>
    {hasSpecifications ? <dl>
      {attributes.map(attribute => <div key={attribute.attribute_id || attribute.attribute_key}><dt>{attribute.name || attribute.attribute_key}</dt><dd>{attributeValue(attribute)}</dd></div>)}
      {Object.entries(baseSpecifications).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{baseSpecificationValue(value)}</dd></div>)}
    </dl> : <p className="live-product__specs-empty" role="status">Chưa có thông số kỹ thuật được cập nhật cho sản phẩm này.</p>}
  </section>;
}

// Customer product page reads real catalog/SKU data; cart writes are owned by the order service.
export default function LiveCatalogProductPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const orderService = useOrderService();
  const [product, setProduct] = useState(null);
  const [attributes, setAttributes] = useState([]);
  const [rentalConfigs, setRentalConfigs] = useState([]);
  const [purchaseTab, setPurchaseTab] = useState(() => searchParams.get('tab') === 'rent' ? 'rent' : 'buy');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [selectedImage, setSelectedImage] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setProduct(null);
    setQuantity(1);
    setActionMessage('');
    setActionError(false);
    Promise.all([
      getProduct(id),
      getProductAttributes(id).catch(() => []),
      listRentalProducts({ product_id: id, page_size: 50 }).catch(() => ({ items: [] })),
    ])
      .then(([detail, specs, rentalList]) => {
        if (!active) return;
        setProduct(detail);
        setAttributes(Array.isArray(specs) ? specs : []);
        const rItems = Array.isArray(rentalList?.items) ? rentalList.items : [];
        setRentalConfigs(rItems);
        setSelectedImage(0);
      })
      .catch(failure => { if (active) setError(failure.message || 'Không thể tải sản phẩm.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  const variants = product?.variants || [];
  const selectedId = searchParams.get('variantId');
  const selected = selectProductVariant(variants, selectedId);
  const images = product?.images || [];
  const activeImage = images[selectedImage] || images[0];
  const imageUrl = imageSource(activeImage?.image_url);
  useEffect(() => setImageFailed(false), [imageUrl]);
  const baseSpecifications = useMemo(() => productSpecifications(product?.specifications), [product?.specifications]);
  const availableQuantity = Math.min(5, Number(selected?.stock_quantity || 0));
  const selectedRentalConfig = useMemo(
    () => rentalConfigs.find(cfg => String(cfg.variantId) === String(selected?.id)) || null,
    [rentalConfigs, selected?.id],
  );
  const alternativeRentalConfigs = useMemo(() => {
    if (selectedRentalConfig) return [];
    const activeIds = new Set(variants.map(v => String(v.id)));
    return rentalConfigs.filter(cfg => activeIds.has(String(cfg.variantId)));
  }, [rentalConfigs, selectedRentalConfig, variants]);

  // Đồng bộ lựa chọn từ ?tab= (Back/Forward hoặc link trực tiếp).
  const tabParam = searchParams.get('tab');
  useEffect(() => {
    const desired = tabParam === 'rent' ? 'rent' : 'buy';
    if (loading) {
      setPurchaseTab(desired);
      return;
    }
    if (desired === 'rent' && !selectedRentalConfig) {
      setPurchaseTab('buy');
      return;
    }
    setPurchaseTab(desired);
  }, [tabParam, loading, selectedRentalConfig]);

  // Nếu URL đang có ?tab=rent nhưng SKU hiện tại không cho thuê thì quay về Mua và bỏ ?tab=rent trên URL.
  useEffect(() => {
    if (loading) return;
    if (!selectedRentalConfig && tabParam === 'rent') {
      const next = new URLSearchParams(searchParams);
      next.delete('tab');
      setSearchParams(next, { replace: true });
    }
  }, [loading, selectedRentalConfig, tabParam, searchParams, setSearchParams]);

  function changePurchaseTab(nextTab) {
    const normalized = nextTab === 'rent' && selectedRentalConfig ? 'rent' : 'buy';
    setPurchaseTab(normalized);
    const next = new URLSearchParams(searchParams);
    if (normalized === 'rent') next.set('tab', 'rent');
    else next.set('tab', 'buy');
    setSearchParams(next, { replace: true });
    setActionMessage('');
  }

  function selectVariant(variantId, nextTab = null) {
    const next = new URLSearchParams(searchParams);
    next.set('variantId', variantId);
    if (nextTab === 'rent') next.set('tab', 'rent');
    else if (nextTab === 'buy') next.set('tab', 'buy');
    setSearchParams(next, { replace: true });
    if (nextTab) setPurchaseTab(nextTab);
    setQuantity(1);
    setActionMessage('');
  }

  async function submitCartAction(action) {
    if (!selected || availableQuantity < 1 || quantity > availableQuantity || busy) return;
    setBusy(true);
    setActionMessage('');
    try {
      await orderService.addCartItem(String(selected.id), quantity);
      if (action === 'buy') {
        navigate('/checkout');
        return;
      }
      setActionError(false);
      setActionMessage(`Đã thêm ${quantity} sản phẩm vào giỏ hàng.`);
    } catch (failure) {
      if (redirectToLoginOnUnauthorized(failure, navigate, location)) return;
      setActionError(true);
      setActionMessage(failure.message || 'Không thể thêm sản phẩm vào giỏ hàng.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <main className="live-product"><div className="hc-card care-loading" role="status">Đang tải thông tin sản phẩm…</div></main>;
  if (error || !product) return <main className="live-product"><section className="hc-card live-product__error" role="alert"><h1>{error || 'Không tìm thấy sản phẩm'}</h1><p>Sản phẩm có thể đã ngừng bán hoặc không còn trong catalog.</p><Link className="care-button" to="/products">Xem sản phẩm</Link></section></main>;

  return <main className="live-product">
    <nav className="live-product__breadcrumb" aria-label="Đường dẫn">
      <Link to="/">Trang chủ</Link>
      <span aria-hidden="true">/</span>
      <Link to="/products">Sản phẩm</Link>
      <span aria-hidden="true">/</span>
      {product.category_slug && <><Link to={categoryPath({ slug: product.category_slug })}>{product.category_name}</Link><span aria-hidden="true">/</span></>}
      <span className="live-product__breadcrumb-current" aria-current="page">{product.name}</span>
    </nav>
    <div className="live-product__grid">
      <div className="live-product__gallery">
        <div className="live-product__image">{imageUrl && !imageFailed ? <img src={imageUrl} alt={product.name} onError={() => setImageFailed(true)} /> : <Package size={54} aria-label="Sản phẩm chưa có hình ảnh" />}</div>
        {images.length > 1 && <div className="live-product__thumbnails" aria-label="Hình ảnh sản phẩm">
          {images.map((image, index) => <button type="button" key={image.id || image.image_url} className={index === selectedImage ? 'is-selected' : ''} onClick={() => setSelectedImage(index)} aria-label={`Xem hình ${index + 1}`}>
            {image.image_url ? <img src={imageSource(image.image_url)} alt="" /> : <Package size={18} />}
          </button>)}
        </div>}
      </div>
      <section className="live-product__body">
        <span className="hc-eyebrow">{product.brand_name || 'HomeCare'} · {product.category_name || 'Thiết bị gia dụng'}</span>
        <h1>{product.name}</h1>
        {product.description && <p>{product.description}</p>}
        {variants.length ? <>
          <label className="live-product__variant" htmlFor="live-product-sku">Chọn SKU
            <select id="live-product-sku" value={selected?.id || ''} onChange={event => selectVariant(event.target.value)}>
              {variants.map(variant => <option key={variant.id} value={variant.id}>{variant.sku}{variant.variant_name ? ` · ${variant.variant_name}` : ''}</option>)}
            </select>
          </label>
          {selectedRentalConfig ? (
            <div className="mt-3 grid grid-cols-2 gap-2.5" role="tablist" aria-label="Hình thức mua hoặc thuê">
              <button
                type="button"
                role="tab"
                aria-selected={purchaseTab === 'buy'}
                onClick={() => changePurchaseTab('buy')}
                className={`flex flex-col items-start rounded-xl border-2 px-4 py-3 text-left transition-colors ${
                  purchaseTab === 'buy'
                    ? 'border-[#022448] bg-[#022448] text-white shadow-sm'
                    : 'border-[#C4C6CF] bg-white text-[#1A1C1E] hover:border-[#022448]'
                }`}
              >
                <span className="text-base font-bold">Mua</span>
                <span className={`mt-0.5 text-xs font-medium tabular-nums ${purchaseTab === 'buy' ? 'text-white/90' : 'text-[#43474E]'}`}>
                  {money(selected?.effective_price)}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={purchaseTab === 'rent'}
                onClick={() => changePurchaseTab('rent')}
                className={`flex flex-col items-start rounded-xl border-2 px-4 py-3 text-left transition-colors ${
                  purchaseTab === 'rent'
                    ? 'border-[#022448] bg-[#022448] text-white shadow-sm'
                    : 'border-[#C4C6CF] bg-white text-[#1A1C1E] hover:border-[#022448]'
                }`}
              >
                <span className="text-base font-bold">Thuê</span>
                <span className={`mt-0.5 text-xs font-medium tabular-nums ${purchaseTab === 'rent' ? 'text-white/90' : 'text-[#43474E]'}`}>
                  từ {money(selectedRentalConfig.dailyPrice)}/ngày
                </span>
              </button>
            </div>
          ) : alternativeRentalConfigs.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-[#C4C6CF] bg-[#EEF2F8] px-3.5 py-2.5 text-xs text-[#022448]">
              {alternativeRentalConfigs.map(cfg => (
                <button
                  key={cfg.variantId}
                  type="button"
                  onClick={() => selectVariant(cfg.variantId, 'rent')}
                  className="font-semibold text-[#022448] underline underline-offset-2 hover:text-[#1E3A5F]"
                >
                  Phiên bản {cfg.sku} có cho thuê (từ {money(cfg.dailyPrice)}/ngày)
                </button>
              ))}
            </div>
          )}
          {(!selectedRentalConfig || purchaseTab === 'buy') ? <>
            <div className="live-product__price">{money(selected?.effective_price)}</div>
            <span className={`live-product__stock${availableQuantity > 0 ? '' : ' live-product__stock--empty'}`}><Package size={15} aria-hidden="true" />{availableQuantity > 0 ? `Còn ${selected.stock_quantity} sản phẩm` : 'Tạm hết hàng'}</span>
            <div className="live-product__service"><p><ShieldCheck size={15} aria-hidden="true" /> Bảo hành: {Number(product.warranty_months) > 0 ? `${product.warranty_months} tháng` : 'chưa công bố'}.</p><p><Truck size={15} aria-hidden="true" /> Phí giao hàng được tính tại bước thanh toán.</p><p><Zap size={15} aria-hidden="true" /> Tồn kho sẽ được kiểm tra lại khi đặt hàng.</p></div>
            <div className="live-product__quantity" aria-label="Số lượng sản phẩm">
              <button type="button" onClick={() => setQuantity(value => Math.max(1, value - 1))} disabled={quantity <= 1} aria-label="Giảm số lượng"><Minus size={15} /></button>
              <span aria-live="polite">{quantity}</span>
              <button type="button" onClick={() => setQuantity(value => Math.min(availableQuantity, 5, value + 1))} disabled={quantity >= availableQuantity} aria-label="Tăng số lượng"><Plus size={15} /></button>
              <small>Tối đa {Math.min(availableQuantity, 5)} sản phẩm cho SKU này</small>
            </div>
            <div className="live-product__actions">
              <button type="button" className="live-product__add" onClick={() => submitCartAction('add')} disabled={busy || availableQuantity < 1}><ShoppingCart size={17} />{busy ? 'Đang thêm…' : 'Thêm vào giỏ'}</button>
              <button type="button" className="live-product__buy" onClick={() => submitCartAction('buy')} disabled={busy || availableQuantity < 1}>{busy ? 'Đang xử lý…' : 'Mua ngay'}</button>
            </div>
            {actionMessage && <div className={`live-product__action-message${actionError ? ' is-error' : ''}`} role={actionError ? 'alert' : 'status'}>
              <span>{actionMessage}</span>{!actionError && <Link to="/checkout">Tiến hành thanh toán</Link>}
            </div>}
          </> : (
            <ProductRentalPanel rentalConfig={selectedRentalConfig} productId={product.id} />
          )}
        </> : <p role="status">Sản phẩm hiện chưa có SKU đang bán.</p>}
        <Link className="live-product__compare" to={`/compare?product=${encodeURIComponent(product.id)}`}><ArrowLeftRight size={16} aria-hidden="true" />So sánh với sản phẩm cùng loại</Link>
      </section>
    </div>
    <ProductSpecifications attributes={attributes} baseSpecifications={baseSpecifications} />
    <ProductReviews productId={product.id} productName={product.name} />
  </main>;
}
