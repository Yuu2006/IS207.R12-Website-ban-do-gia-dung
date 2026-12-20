import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatPrice } from '../../data.js';
import { getProduct } from '../../services/catalog-service.js';
import Modal from './Modal.jsx';

// Hộp thoại xem nhanh chi tiết sản phẩm + thông tin phiếu kho (nếu mở từ Nhật ký kho).
export default function ProductQuickViewModal({ productId, sku, variantName, movement, movementLabel, onClose }) {
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    if (!productId) {
      setLoading(false);
      setError('Không tìm thấy mã sản phẩm liên kết.');
      return undefined;
    }
    setLoading(true);
    setError('');
    getProduct(productId)
      .then(data => {
        if (active) {
          setProduct(data);
          setLoading(false);
        }
      })
      .catch(err => {
        if (active) {
          setError(err.message || 'Không thể tải chi tiết sản phẩm.');
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [productId, attempt]);

  const variant = product?.variants?.find(v => v.sku === sku) || product?.variants?.[0] || null;
  const primaryImage =
    product?.images?.find(img => Number(img.is_primary) === 1)?.image_url
    || product?.images?.[0]?.image_url
    || product?.image_url
    || '';
  const displayPrice = variant?.effective_price ?? variant?.price ?? movement?.price ?? null;
  const listPrice = variant?.price ?? movement?.price ?? null;
  const currentStock = variant?.stock_quantity ?? movement?.current_stock ?? null;

  return (
    <Modal
      title="Chi tiết sản phẩm"
      description={sku ? `SKU: ${sku}` : undefined}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="hc-button hc-button--outline" type="button" onClick={onClose}>
            Đóng
          </button>
          {productId && (
            <Link
              className="hc-button"
              to={`/products/${productId}`}
              target="_blank"
              rel="noreferrer"
            >
              Mở trang sản phẩm
              <ExternalLink size={16} aria-hidden="true" />
            </Link>
          )}
        </>
      }
    >
      {loading && <p className="hc-muted" role="status">Đang tải thông tin sản phẩm…</p>}

      {error && (
        <p className="hc-error" role="alert">
          {error}{' '}
          <button className="hc-text-button" type="button" onClick={() => setAttempt(c => c + 1)}>
            Thử lại
          </button>
        </p>
      )}

      {!loading && !error && product && (
        <>
          <div className="ad-prod-head">
            {primaryImage && (
              <img className="ad-prod-thumb" src={primaryImage} alt={product.name} />
            )}
            <div>
              <h3 className="ad-prod-title">{product.name}</h3>
              <p className="hc-muted" style={{ margin: '0 0 8px' }}>
                {product.product_code ? `Mã SP: ${product.product_code}` : ''}
                {product.brand_name ? ` · ${product.brand_name}` : ''}
                {product.category_name ? ` · ${product.category_name}` : ''}
              </p>
              <span className={`hc-badge hc-badge--${Number(product.is_active) === 1 ? 'in' : 'mute'}`}>
                {Number(product.is_active) === 1 ? 'Đang bán' : 'Ngừng bán'}
              </span>
            </div>
          </div>

          <h4 className="ad-prod-section-title">Thông tin SKU & giá bán</h4>
          <dl className="ad-prod-grid">
            <div>
              <dt>Mã SKU</dt>
              <dd>{sku || variant?.sku || '—'}</dd>
            </div>
            <div>
              <dt>Phiên bản</dt>
              <dd>{variant?.variant_name || variantName || '—'}</dd>
            </div>
            <div>
              <dt>Giá bán hiện tại</dt>
              <dd>
                {displayPrice !== null ? formatPrice(Number(displayPrice)) : '—'}
                {listPrice !== null && displayPrice !== null && Number(displayPrice) < Number(listPrice) && (
                  <span className="ad-sub" style={{ textDecoration: 'line-through', marginLeft: 8, display: 'inline' }}>
                    {formatPrice(Number(listPrice))}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>Tồn kho hiện tại</dt>
              <dd>{currentStock !== null ? `${currentStock} sản phẩm` : '—'}</dd>
            </div>
            <div>
              <dt>Bảo hành</dt>
              <dd>{product.warranty_months ? `${product.warranty_months} tháng` : '—'}</dd>
            </div>
            <div>
              <dt>Thương hiệu / Danh mục</dt>
              <dd>{[product.brand_name, product.category_name].filter(Boolean).join(' · ') || '—'}</dd>
            </div>
          </dl>

          {product.short_description && (
            <p className="hc-muted" style={{ marginTop: 0 }}>
              {product.short_description}
            </p>
          )}
        </>
      )}

      {movement && (
        <>
          <h4 className="ad-prod-section-title">Thông tin phiếu kho</h4>
          <dl className="ad-prod-grid">
            <div>
              <dt>Mã phiếu</dt>
              <dd>{movement.reference_code || '—'}</dd>
            </div>
            <div>
              <dt>Loại biến động</dt>
              <dd>{movementLabel || movement.movement_type}</dd>
            </div>
            <div>
              <dt>Số lượng thay đổi</dt>
              <dd>
                <span className={Number(movement.quantity_change) > 0 ? 'ad-plus' : 'ad-minus'}>
                  {Number(movement.quantity_change) > 0 ? `+${movement.quantity_change}` : movement.quantity_change}
                </span>
              </dd>
            </div>
            <div>
              <dt>Tồn kho (trước → sau)</dt>
              <dd>{movement.quantity_before} → {movement.quantity_after}</dd>
            </div>
            <div>
              <dt>Người thực hiện</dt>
              <dd>{movement.performed_by_name || 'Hệ thống'}</dd>
            </div>
            <div>
              <dt>Ghi chú</dt>
              <dd>{movement.note || '—'}</dd>
            </div>
          </dl>
        </>
      )}
    </Modal>
  );
}
