import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import {
  getWishlist,
  addWishlist,
  removeWishlist,
} from "../../services/wishlist-service.js";
import { useOrderAction, useOrderQuery } from "../../hooks/use-order-api.js";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Flame, Search, SlidersHorizontal, Sparkles, Star, X } from "lucide-react";
import { useProductList } from "../../hooks/use-product-list";
import { getProduct, listProducts } from "../../services/catalog-service.js";
import { buildCategoryFacets } from "../../utils/category-facets.js";
import { API_URL } from "../../services/http-client.js";
import { formatPrice } from "../../data";
import { useOrderService } from "../../context/OrderServiceContext.jsx";
import ProductCard from "../../components/ProductCard";

const ALL_PRICES = [0, Number.MAX_SAFE_INTEGER];

// Chỉ các kiểu sắp xếp backend hỗ trợ (sortMapping bên dưới).
const sortOptions = [
  ["Bán chạy nhất", Flame],
  ["Mới nhất", Sparkles],
  ["Giá tăng dần", ArrowUpNarrowWide],
  ["Giá giảm dần", ArrowDownWideNarrow],
  ["Đánh giá cao nhất", Star],
];

const logoSrc = (url) => (/^https?:\/\//i.test(url) ? url : `${API_URL}${url.startsWith("/") ? url : `/${url}`}`);

// Ô hãng: logo hãng; hãng chưa có logo (hoặc logo lỗi) hiện tên chữ trong cùng khung.
function BrandTile({ brand, logo, active, onToggle }) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={brand.name}
      title={brand.name}
      onClick={onToggle}
      className={`flex h-12 w-28 items-center justify-center rounded-lg border bg-white p-2 transition-colors ${active ? "border-[#022448] ring-2 ring-[#022448]/25" : "border-[#E2E8F0] hover:border-[#022448]"}`}
    >
      {logo && !failed
        ? <img src={logoSrc(logo)} alt="" loading="lazy" onError={() => setFailed(true)} className="max-h-full max-w-full object-contain" />
        : <span className="line-clamp-2 text-center text-xs font-semibold leading-tight text-[#1F2937]">{brand.name}</span>}
    </button>
  );
}

const filterChip = (active) =>
  `rounded-lg border px-3 py-1.5 text-sm transition-colors ${
    active
      ? "border-[#022448] bg-[#EEF2F8] font-medium text-[#022448]"
      : "border-[#E2E8F0] text-[#1F2937] hover:border-[#022448]"
  }`;

export default function ProductListPage() {
  // Danh mục nằm trên URL (?category=<id>) để trang chủ trỏ thẳng tới và nút Back hoạt động.
  const [params, setParams] = useSearchParams();
  const selectedCat = params.get("category") ?? "";
  const setSelectedCat = (id) => {
    setParams(id ? { category: String(id) } : {});
  };
  const [priceRange, setPriceRange] = useState(ALL_PRICES);
  const [selectedWarranty, setSelectedWarranty] = useState([]);
  const [selectedBrands, setSelectedBrands] = useState([]);
  // Hai đầu thanh kéo giá (đang kéo); priceRange là giá trị đã áp dụng cho API sau khi dừng kéo.
  const [priceDraft, setPriceDraft] = useState(null);
  // Bộ lọc riêng của loại đang xem (hãng, khoảng giá, bảo hành); null khi chưa chọn loại hoặc đang tải.
  const [facets, setFacets] = useState(null);

  // Mỗi loại có bộ lọc riêng: đổi loại (menu, trang chủ, nút Back) thì bỏ bộ lọc của loại cũ và dựng lại.
  useEffect(() => {
    setSelectedBrands([]);
    setPriceRange(ALL_PRICES);
    setSelectedWarranty([]);
    setPage(1);
    setFacets(null);
    if (!selectedCat) return undefined;
    let live = true;
    listProducts({ category_id: selectedCat, is_active: 1 })
      .then((rows) => { if (live) setFacets(buildCategoryFacets(Array.isArray(rows) ? rows.filter((item) => Number(item.variant_count) > 0) : [])); })
      .catch(() => { if (live) setFacets(buildCategoryFacets([])); });
    return () => { live = false; };
  }, [selectedCat]);

  useEffect(() => {
    setPriceDraft(facets?.priceBounds ? [facets.priceBounds.min, facets.priceBounds.max] : null);
  }, [facets]);

  useEffect(() => {
    const bounds = facets?.priceBounds;
    if (!bounds || !priceDraft) return undefined;
    const next = [priceDraft[0] <= bounds.min ? 0 : priceDraft[0], priceDraft[1] >= bounds.max ? Number.MAX_SAFE_INTEGER : priceDraft[1]];
    if (next[0] === priceRange[0] && next[1] === priceRange[1]) return undefined;
    const timer = setTimeout(() => { setPriceRange(next); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [priceDraft, facets, priceRange]);
  const [sort, setSort] = useState("Bán chạy nhất");
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  // Tải danh sách yêu thích một lần tại trang sản phẩm
  const orderService = useOrderService();
  const [addingProductId, setAddingProductId] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState(false);
  // Guests and staff have no wishlist: treat 401/403 as an empty list instead of an error banner.
  const wishlist = useOrderQuery((signal) => getWishlist({ signal }).catch((failure) => {
    if (failure.status === 401 || failure.status === 403) return [];
    throw failure;
  }), []);

  const wishlistAction = useOrderAction();

  const favoriteIds = new Set(
    (wishlist.data || []).map((item) => String(item.product_id)),
  );

  async function handleToggleWishlist(product) {
    const productId = String(product.id);
    const isFavorite = favoriteIds.has(productId);

    const result = await wishlistAction.run(
      isFavorite ? "wishlist-remove" : "wishlist-add",
      { productId },
      (options) =>
        isFavorite
          ? removeWishlist(productId, options)
          : addWishlist(productId, options),
    );

    if (result !== null) {
      wishlist.reload();
    }
  }
  // Debounce tìm kiếm 400ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 400);

    return () => clearTimeout(timer);
  }, [search]);

  const sortMapping = {
    "Mới nhất": "newest",
    "Bán chạy nhất": "best_selling",
    "Giá tăng dần": "price_asc",
    "Giá giảm dần": "price_desc",
    "Đánh giá cao nhất": "rating_desc",
  };

  const filters = {
    keyword: debouncedSearch,
    category_id: selectedCat,
    brand_id: selectedBrands.join(","),
    min_price: priceRange[0] === 0 ? "" : priceRange[0],
    max_price: priceRange[1] === Number.MAX_SAFE_INTEGER ? "" : priceRange[1],
    warranty_months: selectedWarranty
      .map((item) => item.replace(" tháng", ""))
      .join(","),
    sort: sortMapping[sort],
    page,
    page_size: 15,
  };

  const { products, categories, brands, pagination, loading, error } =
    useProductList(filters);

  const toggleWarranty = (warranty) => {
    setSelectedWarranty((prev) =>
      prev.includes(warranty)
        ? prev.filter((item) => item !== warranty)
        : [...prev, warranty],
    );
    setPage(1);
  };

  const toggleBrand = (id) => {
    setSelectedBrands((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
    setPage(1);
  };

  const clearFilters = () => {
    setSelectedCat("");
    setSelectedBrands([]);
    setPriceRange(ALL_PRICES);
    setSelectedWarranty([]);
    setSearch("");
    setDebouncedSearch("");
    setSort("Bán chạy nhất");
    setPage(1);
  };

  const chips = [];
  const currentCat = categories.find((category) => String(category.id) === String(selectedCat));
  if (currentCat) chips.push({ key: "cat", label: currentCat.name, remove: () => { setSelectedCat(""); setPage(1); } });
  (facets?.brands ?? []).filter((brand) => selectedBrands.includes(brand.id)).forEach((brand) => chips.push({ key: `brand-${brand.id}`, label: brand.name, remove: () => toggleBrand(brand.id) }));
  const bounds = facets?.priceBounds;
  if (bounds && (priceRange[0] !== 0 || priceRange[1] !== Number.MAX_SAFE_INTEGER)) {
    chips.push({
      key: "price",
      label: `${formatPrice(priceRange[0] || bounds.min)} - ${formatPrice(priceRange[1] === Number.MAX_SAFE_INTEGER ? bounds.max : priceRange[1])}`,
      remove: () => setPriceDraft([bounds.min, bounds.max]),
    });
  }
  const logoByBrand = new Map((brands ?? []).map((brand) => [String(brand.id), brand.logo_url]));
  selectedWarranty.forEach((warranty) => chips.push({ key: warranty, label: `Bảo hành ${warranty}`, remove: () => toggleWarranty(warranty) }));

  const handleProductClick = (id) => {
    window.location.href = `/products/${id}`;
  };

  // Single-SKU products go straight to the cart (backend rechecks stock); multi-SKU products open the detail page to pick one.
  const handleAddToCart = async (product) => {
    setActionMessage("");
    if (!product.inStock) {
      setActionError(true);
      setActionMessage("Sản phẩm hiện đã hết hàng.");
      return;
    }
    if (product.variant_count !== 1) {
      handleProductClick(product.id);
      return;
    }
    setAddingProductId(product.id);
    try {
      const detail = await getProduct(product.id);
      const variant = detail.variants?.find((item) => Number(item.stock_quantity) > 0);
      if (!variant) throw new Error("SKU của sản phẩm hiện đã hết hàng.");
      await orderService.addCartItem(String(variant.id), 1);
      setActionError(false);
      setActionMessage(`Đã thêm ${product.name} vào giỏ hàng.`);
    } catch (failure) {
      setActionError(true);
      setActionMessage(failure.message || "Không thể thêm sản phẩm vào giỏ hàng.");
    } finally {
      setAddingProductId("");
    }
  };
  return (
    <main className="min-h-screen bg-[#F7FAFC]">
      {/* PAGE HEADER */}
      <section className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-6">
          <div className="mb-2 flex items-center gap-2 text-sm text-[#64748B]">
            <button
              onClick={() => {
                window.location.href = "/";
              }}
              className="hover:text-[#022448]"
            >
              Trang chủ
            </button>

            <span>/</span>

            <span className="font-medium text-[#1F2937]">Sản phẩm</span>
          </div>

          <h1
            className="text-3xl font-bold text-[#1F2937]"
            style={{
              fontFamily: "'Be Vietnam Pro', sans-serif",
            }}
          >
            Sản phẩm
          </h1>

          <p className="mt-2 text-sm text-[#64748B]">
            Khám phá các thiết bị gia dụng chính hãng từ những thương hiệu hàng
            đầu.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-6">
        {/* TOP BAR: nút Lọc + chip đang áp dụng */}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowFilters((open) => !open)}
            aria-expanded={showFilters}
            className="flex items-center gap-2 rounded-lg border border-[#022448] bg-white px-4 py-2 text-sm font-medium text-[#022448]"
          >
            <SlidersHorizontal size={16} />
            Lọc
          </button>

          {chips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#EEF2F6] px-3 py-2 text-sm text-[#1F2937]"
            >
              {chip.label}
              <button
                type="button"
                onClick={chip.remove}
                aria-label={`Bỏ lọc ${chip.label}`}
                className="text-[#64748B] hover:text-[#1F2937]"
              >
                <X size={14} />
              </button>
            </span>
          ))}

          {chips.length > 0 && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-sm font-medium text-[#022448] hover:underline"
            >
              Xóa tất cả
            </button>
          )}
        </div>

        {/* FILTER PANEL: loại sản phẩm chọn ở menu "Sản phẩm"; mỗi loại có bộ lọc riêng (hãng, khoảng giá, bảo hành) */}
        {showFilters && (
          <div className="mb-4 rounded-2xl border border-[#E2E8F0] bg-white p-4">
            {!selectedCat ? (
              <p className="text-sm text-[#64748B]">
                Chọn một loại sản phẩm ở menu <span className="font-semibold text-[#1F2937]">Sản phẩm</span> để lọc theo hãng, khoảng giá và bảo hành của loại đó.
              </p>
            ) : !facets ? (
              <p role="status" className="text-sm text-[#64748B]">Đang tải bộ lọc…</p>
            ) : !facets.brands.length && !facets.priceBounds && !facets.warranties.length ? (
              <p className="text-sm text-[#64748B]">Loại sản phẩm này chưa có đủ lựa chọn để lọc thêm.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {facets.brands.length > 0 && (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#64748B]">Hãng</div>
                    <div className="flex flex-wrap gap-2">
                      {facets.brands.map((brand) => (
                        <BrandTile key={brand.id} brand={brand} logo={logoByBrand.get(brand.id)} active={selectedBrands.includes(brand.id)} onToggle={() => toggleBrand(brand.id)} />
                      ))}
                    </div>
                  </div>
                )}

                {facets.priceBounds && priceDraft && (
                  <div>
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#64748B]">Khoảng giá</div>
                    <div className="mb-2 flex items-center justify-between text-sm font-medium tabular-nums text-[#1F2937]">
                      <span>{formatPrice(priceDraft[0])}</span>
                      <span>{formatPrice(priceDraft[1])}</span>
                    </div>
                    <div
                      className="pl-price-slider"
                      style={{
                        "--price-start": `${((priceDraft[0] - facets.priceBounds.min) / (facets.priceBounds.max - facets.priceBounds.min)) * 100}%`,
                        "--price-end": `${((priceDraft[1] - facets.priceBounds.min) / (facets.priceBounds.max - facets.priceBounds.min)) * 100}%`,
                      }}
                    >
                      <div className="pl-price-slider__track" />
                      <input
                        type="range"
                        aria-label="Giá thấp nhất"
                        min={facets.priceBounds.min}
                        max={facets.priceBounds.max}
                        step={facets.priceBounds.step}
                        value={priceDraft[0]}
                        onChange={(event) => setPriceDraft(([, high]) => [Math.min(Number(event.target.value), high - facets.priceBounds.step), high])}
                      />
                      <input
                        type="range"
                        aria-label="Giá cao nhất"
                        min={facets.priceBounds.min}
                        max={facets.priceBounds.max}
                        step={facets.priceBounds.step}
                        value={priceDraft[1]}
                        onChange={(event) => setPriceDraft(([low]) => [low, Math.max(Number(event.target.value), low + facets.priceBounds.step)])}
                      />
                    </div>
                  </div>
                )}

                {facets.warranties.length > 0 && (
                  <div>
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#64748B]">Thời hạn bảo hành</div>
                    <div className="flex flex-wrap gap-2">
                      {facets.warranties.map((months) => {
                        const label = `${months} tháng`;
                        return (
                          <button key={months} type="button" aria-pressed={selectedWarranty.includes(label)} onClick={() => toggleWarranty(label)} className={filterChip(selectedWarranty.includes(label))}>
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 text-right">
              <button
                type="button"
                onClick={() => setShowFilters(false)}
                className="rounded-lg bg-[#022448] px-4 py-2 text-sm font-medium text-white"
              >
                Xem {pagination.total_items} sản phẩm
              </button>
            </div>
          </div>
        )}

        {/* SEARCH */}
        <div className="relative mb-4">
          <Search
            size={17}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[#94A3B8]"
          />
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Tìm kiếm sản phẩm..."
            className="w-full rounded-xl border border-[#E2E8F0] bg-white py-2.5 pl-10 pr-4 text-sm outline-none transition-colors focus:border-[#022448]"
          />
        </div>

        {/* SORT */}
        <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span className="text-[#64748B]">Sắp xếp theo:</span>
          {sortOptions.map(([option, Icon]) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setSort(option);
                setPage(1);
              }}
              aria-pressed={sort === option}
              className={`inline-flex items-center gap-1.5 ${
                sort === option
                  ? "font-medium text-[#022448]"
                  : "text-[#1F2937] hover:text-[#022448]"
              }`}
            >
              <Icon size={15} aria-hidden="true" />
              {option}
            </button>
          ))}
          <span className="ml-auto text-[#64748B]">
            <span className="font-semibold text-[#1F2937]">{pagination.total_items}</span>{" "}
            sản phẩm
          </span>
        </div>

        <div>
          <div className="min-w-0">
            {wishlist.error && (
              <p className="mb-3 text-sm text-red-600" role="alert">
                Không thể tải danh sách yêu thích: {wishlist.error.message}
                <button
                  type="button"
                  onClick={wishlist.reload}
                  className="ml-2 font-semibold underline"
                >
                  Thử lại
                </button>
              </p>
            )}

            {actionMessage && (
              <p className={`mb-3 text-sm ${actionError ? "text-red-600" : "text-[#027A48]"}`} role={actionError ? "alert" : "status"}>
                {actionMessage}
              </p>
            )}
            {wishlistAction.error && (
              <p className="mb-3 text-sm text-red-600" role="alert">
                {wishlistAction.error.message}
              </p>
            )}
            {/* PRODUCTS */}
            {loading ? (
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-16 text-center text-sm text-[#64748B]">
                Đang tải sản phẩm...
              </div>
            ) : error ? (
              <div
                role="alert"
                className="rounded-2xl border border-[#E2E8F0] bg-white p-16 text-center text-sm text-[#B91C1C]"
              >
                {error.message}
              </div>
            ) : products.length > 0 ? (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    navigate={handleProductClick}
                    onAddToCart={handleAddToCart}
                    adding={addingProductId === product.id}
                    favorite={favoriteIds.has(String(product.id))}
                    onToggleWishlist={handleToggleWishlist}
                    wishlistBusy={
                      wishlist.loading ||
                      wishlistAction.busy ||
                      wishlistAction.uncertain
                    }
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-16 text-center">
                <div className="mb-4 text-4xl">🔍</div>

                <div className="mb-2 font-semibold text-[#1F2937]">
                  Không tìm thấy sản phẩm
                </div>

                <div className="text-sm text-[#64748B]">
                  Vui lòng thay đổi bộ lọc để xem thêm sản phẩm.
                </div>

                <button
                  onClick={clearFilters}
                  className="mt-4 text-sm font-medium text-[#022448] hover:underline"
                >
                  Xóa bộ lọc
                </button>
              </div>
            )}
            {/* PAGINATION: « ‹ 1 2 3 … › » */}
            {pagination.total_pages > 1 && (() => {
              const total = pagination.total_pages;
              const start = Math.max(1, Math.min(page - 1, total - 2));
              const pages = Array.from(
                { length: Math.min(3, total) },
                (_, index) => start + index,
              );
              const nav = "h-9 w-9 rounded-xl border border-[#E2E8F0] bg-white text-sm text-[#64748B] disabled:opacity-40";
              return (
                <div className="mt-8 flex items-center justify-center gap-2">
                  <button type="button" aria-label="Trang đầu" disabled={page <= 1} onClick={() => setPage(1)} className={nav}>«</button>
                  <button type="button" aria-label="Trang trước" disabled={page <= 1} onClick={() => setPage((prev) => prev - 1)} className={nav}>‹</button>
                  {pages.map((number) => (
                    <button
                      key={number}
                      type="button"
                      onClick={() => setPage(number)}
                      className={`h-9 w-9 rounded-xl text-sm font-medium transition-colors ${
                        page === number
                          ? "bg-[#022448] text-white"
                          : "border border-[#E2E8F0] bg-white text-[#1F2937] hover:border-[#022448]"
                      }`}
                    >
                      {number}
                    </button>
                  ))}
                  {pages[pages.length - 1] < total && <span className="px-1 text-[#64748B]">…</span>}
                  <button type="button" aria-label="Trang sau" disabled={page >= total} onClick={() => setPage((prev) => prev + 1)} className={nav}>›</button>
                  <button type="button" aria-label="Trang cuối" disabled={page >= total} onClick={() => setPage(total)} className={nav}>»</button>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </main>
  );
}
