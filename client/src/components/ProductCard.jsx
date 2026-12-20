import { ShoppingCart, Star, Heart } from "lucide-react";

import { formatPrice } from "../data";
import { Badge } from "./ui/Badge.jsx";
import { Button } from "./ui/Button.jsx";
import { Icon } from "./ui/Icon.jsx";
import css from "./ProductCard.module.css";

// mode="admin": `product` là dòng API quản trị (product_code, primary_image, min_price, total_stock, variant_count, is_active).
function AdminProductCard({ product, onEdit, onToggleActive, busy }) {
  const active = Number(product.is_active) === 1;
  const stock = Number(product.total_stock);
  return (
    <article className={`ds-card ds-card--raised ${css.admin}`}>
      <div className={css.media}>
        {product.primary_image
          ? <img src={product.primary_image} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} />
          : <Icon name="package" size={40} />}
        <Badge className={css.status} tone={active ? "success" : "neutral"}>{active ? "Đang hoạt động" : "Ngừng hoạt động"}</Badge>
      </div>
      <div className="ds-card__body">
        <h3 className="ds-card__title" title={product.name}>{product.name}</h3>
        <p className="ds-card__sub"><code>{product.product_code}</code></p>
        <p className={css.price}>{Number(product.variant_count) > 1 ? "Từ " : ""}{formatPrice(Number(product.min_price))}</p>
        <p className={stock === 0 ? css.low : css.stock}>Tồn kho: {stock}{Number(product.variant_count) > 1 ? ` · ${product.variant_count} biến thể` : ""}</p>
      </div>
      <div className="ds-card__footer">
        <Button variant="outline" size="sm" icon="edit" onClick={() => onEdit(product)} aria-label={`Sửa ${product.name}`}>Sửa</Button>
        <Button variant="ghost" size="sm" icon={active ? "eye-off" : "eye"} disabled={busy} onClick={() => onToggleActive(product)} aria-label={`${active ? "Ẩn" : "Hiện"} ${product.name}`}>{active ? "Ẩn" : "Hiện"}</Button>
      </div>
    </article>
  );
}

export default function ProductCard({
  mode = "customer",
  onEdit,
  onToggleActive,
  busy = false,
  product,
  navigate,
  onAddToCart,
  adding = false,
  favorite = false,
  onToggleWishlist,
  wishlistBusy = false,
  rentable = false,
}) {
  if (mode === "admin") return <AdminProductCard product={product} onEdit={onEdit} onToggleActive={onToggleActive} busy={busy} />;
  const unavailable = adding || !product.inStock;
  const originalPrice = Number(product.originalPrice ?? product.price);
  const hasSale = originalPrice > Number(product.price) && Number(product.discount) > 0;
  const discountPercent = hasSale ? Math.round(Number(product.discount)) : 0;
  // Keep long formatted prices on one line in narrow two-column product grids.
  const priceLabel = formatPrice(product.price);
  const originalPriceLabel = hasSale ? formatPrice(originalPrice) : "";
  return (
    <article className={`${css.customer} group flex h-full flex-col border border-light-outline-variant bg-light-surface-lowest p-gutter-sm transition-colors duration-120 hover:border-light-primary`}>
        {/* IMAGE */}
        <div className={`${css.customerMedia} relative aspect-square overflow-hidden bg-light-surface-low`}>
          <button type="button" onClick={() => navigate(product.id)} aria-label={`Xem ${product.name}`} className="block h-full w-full">
            {product.image ? <img
              src={product.image}
              alt={product.name}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              onError={(event) => { event.currentTarget.hidden = true; }}
            /> : <span className="flex h-full items-center justify-center text-body-sm text-light-on-surface-variant">Chưa có hình ảnh</span>}
          </button>

          {(hasSale || rentable) && (
            <div className="pointer-events-none absolute left-2 top-2 flex flex-col items-start gap-1">
              {hasSale && (
                <span className="rounded-sm bg-accent-sale px-gutter-sm py-gutter-xs text-label-sm font-bold tracking-wide text-white shadow-sm tabular-nums">
                  -{discountPercent}%
                </span>
              )}
              {rentable && (
                <span className="rounded-sm bg-light-primary px-gutter-sm py-gutter-xs text-label-sm uppercase tracking-wide text-light-on-primary shadow-sm">
                  Cho thuê
                </span>
              )}
            </div>
          )}

          {/* Wishlist heart sits beside (not inside) the image button; shown only where the page wires CUS-11. */}
          {onToggleWishlist && <button
            type="button"
            onClick={() => onToggleWishlist(product)}
            disabled={wishlistBusy}
            aria-pressed={favorite}
            aria-label={favorite ? `Bỏ yêu thích ${product.name}` : `Thêm ${product.name} vào yêu thích`}
            title={favorite ? "Bỏ yêu thích" : "Thêm vào yêu thích"}
            className={`absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full border border-light-outline-variant bg-light-surface-lowest transition-colors disabled:opacity-50 ${favorite ? "text-accent-sale" : "text-light-on-surface hover:text-accent-sale"}`}
          >
            <Heart size={16} fill={favorite ? "currentColor" : "none"} />
          </button>}

          <button
            type="button"
            onClick={() => onAddToCart(product)}
            disabled={unavailable}
            className="absolute bottom-6 right-2 flex h-8 w-8 items-center justify-center rounded-full border border-light-outline-variant bg-light-surface-lowest text-light-on-surface transition-colors duration-120 hover:bg-light-primary hover:text-light-on-primary disabled:cursor-not-allowed disabled:opacity-50"
            title={!product.inStock ? "Sản phẩm hết hàng" : product.variant_count > 1 ? "Chọn SKU trên trang chi tiết" : "Thêm vào giỏ hàng"}
            aria-label={!product.inStock ? `Hết hàng: ${product.name}` : `Thêm ${product.name} vào giỏ hàng`}
          >
            {adding ? <span className="text-label-md" aria-hidden="true">…</span> : <ShoppingCart size={16} />}
          </button>
        </div>

        {/* CONTENT: khối chữ bo tròn, nổi lên đè nhẹ lên ảnh */}
        <div className={`${css.customerContent} relative z-10 -mt-gutter-md flex flex-1 flex-col justify-between border border-light-outline-variant bg-light-surface-lowest shadow-md`}>
        <div className={css.customerDetails}>
          {product.brand && <p className={css.customerBrand} title={product.brand}>{product.brand}</p>}
          <button type="button" onClick={() => navigate(product.id)} className="text-left">
            <h3 className={css.customerName} title={product.name}>{product.name}</h3>
          </button>
          {Number.isFinite(Number(product.rating)) && product.rating !== null ? <div className={`${css.customerRating} flex items-center gap-gutter-xs`}>
            <Star size={14} className="fill-light-tertiary text-light-tertiary" />
            <span className="tabular-nums">{product.rating} ({product.reviews})</span>
          </div> : <p className={css.customerRating}>Chưa có đánh giá</p>}
        </div>

      <footer className={css.customerFooter}>
        <div className={css.customerPriceRow}>
          <span className={`${css.customerPrice} ${hasSale ? css.customerPriceSale : ""} ${priceLabel.length > 11 ? css.customerPriceLong : ""} tabular-nums`}>{priceLabel}</span>
          {hasSale && <span className={`${css.customerOriginalPrice} tabular-nums`}>{originalPriceLabel}</span>}
        </div>
        <span className={`${css.customerStock} flex items-center gap-gutter-xs`}>
          <span className={`h-2 w-2 rounded-full ${product.inStock ? "bg-light-primary" : "bg-accent-sale"}`} />
          {product.inStock ? "Còn hàng" : "Hết hàng"}
        </span>
      </footer>
        </div>
    </article>
  );
}
