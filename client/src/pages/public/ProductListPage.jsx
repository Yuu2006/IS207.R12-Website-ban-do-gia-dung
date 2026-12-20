import { useState, useEffect } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  getWishlist,
  addWishlist,
  removeWishlist,
} from "../../services/wishlist-service.js";
import { useOrderAction, useOrderQuery } from "../../hooks/use-order-api.js";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Clock, Flame, Search, Sparkles, Star, Tag } from "lucide-react";
import { useProductList } from "../../hooks/use-product-list";
import { getProduct, listProducts } from "../../services/catalog-service.js";
import { getActivePromotion } from "../../services/promotion-service.js";
import { loadRentableProductIds } from "../../services/rental-service.js";
import { buildCategoryFacets } from "../../utils/category-facets.js";
import { countActiveFilters } from "../../utils/filter-popover-state.js";
import { isCustomerUser, redirectToLoginOnUnauthorized } from "../../utils/customer-session.js";
import { useAuth } from "../../context/auth-context.js";
import { listRooms } from "../../services/room-fit-service.js";
import { formatPrice } from "../../data";
import { useOrderService } from "../../context/OrderServiceContext.jsx";
import BrandTile from "../../components/common/BrandTile.jsx";
import FilterPopover from "../../components/common/FilterPopover.jsx";
import ProductCard from "../../components/ProductCard";
import StorefrontPageHero from "../../components/common/StorefrontPageHero.jsx";
import { categories as categoryApi } from "../../services/catalog-service.js";
import { categoryPath } from "../../utils/category-path.js";

const ALL_PRICES = [0, Number.MAX_SAFE_INTEGER];

// Chỉ các kiểu sắp xếp backend hỗ trợ (sortMapping bên dưới).
const sortOptions = [
  ["Bán chạy nhất", Flame],
  ["Mới nhất", Sparkles],
  ["Giá tăng dần", ArrowUpNarrowWide],
  ["Giá giảm dần", ArrowDownWideNarrow],
  ["Đánh giá cao nhất", Star],
];

const filterChip = (active) =>
  `rounded-lg border px-3 py-1.5 text-sm transition-colors ${
    active
      ? "border-[#022448] bg-[#EEF2F8] font-medium text-[#022448]"
      : "border-[#E2E8F0] text-[#1F2937] hover:border-[#022448]"
  }`;

// Định dạng thời gian còn lại của chương trình khuyến mãi từ UTC DATETIME.
function formatRemainingTime(endsAtUtc) {
  if (!endsAtUtc) return "";
  const endMs = new Date(`${String(endsAtUtc).replace(" ", "T")}Z`).getTime();
  if (Number.isNaN(endMs)) return "";
  const diffMs = endMs - Date.now();
  if (diffMs <= 0) return "Đã kết thúc";
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `Còn ${days} ngày ${hours} giờ`;
  if (hours > 0) return `Còn ${hours} giờ ${minutes} phút`;
  return `Còn ${Math.max(1, minutes)} phút`;
}

export default function ProductListPage({ promotionMode = false, categorySlug = "" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { slug: routePromoSlug } = useParams();
  // Category pages use a slug in the path; legacy category query links remain compatible.
  const [params, setParams] = useSearchParams();
  const queryPromotion = params.get("promotion") ?? "";
  const [promotionState, setPromotionState] = useState(() => ({
    loading: promotionMode,
    data: null,
    error: "",
  }));
  const [remainingText, setRemainingText] = useState("");

  useEffect(() => {
    if (!promotionMode) {
      setPromotionState({ loading: false, data: null, error: "" });
      return undefined;
    }
    let live = true;
    setPromotionState({ loading: true, data: null, error: "" });
    getActivePromotion(routePromoSlug || queryPromotion)
      .then((promo) => {
        if (live) setPromotionState({ loading: false, data: promo || null, error: "" });
      })
      .catch((err) => {
        if (live) setPromotionState({ loading: false, data: null, error: err.message || "Không tải được chương trình khuyến mãi." });
      });
    return () => { live = false; };
  }, [promotionMode, routePromoSlug, queryPromotion]);

  useEffect(() => {
    if (!promotionMode || !promotionState.data?.ends_at) {
      setRemainingText("");
      return undefined;
    }
    const update = () => setRemainingText(formatRemainingTime(promotionState.data.ends_at));
    update();
    const timer = window.setInterval(update, 60000);
    return () => window.clearInterval(timer);
  }, [promotionMode, promotionState.data?.ends_at]);

  const activePromotion = promotionState.data;
  const effectivePromotionSlug = promotionMode ? (activePromotion?.slug || "") : queryPromotion;
  const saleUnavailable = promotionMode && !promotionState.loading && !activePromotion;

  const selectedCat = categorySlug || (params.get("category") ?? "");
  const setSelectedCat = (id) => {
    if (categorySlug) return;
    const next = {};
    if (id) next.category = String(id);
    if (!promotionMode && queryPromotion) next.promotion = queryPromotion;
    setParams(next);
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
    if (!selectedCat || categorySlug) return undefined;
    let live = true;
    listProducts({ category_id: selectedCat, is_active: 1 })
      .then((rows) => { if (live) setFacets(buildCategoryFacets(Array.isArray(rows) ? rows.filter((item) => Number(item.variant_count) > 0) : [])); })
      .catch(() => { if (live) setFacets(buildCategoryFacets([])); });
    return () => { live = false; };
  }, [selectedCat, categorySlug]);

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
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [rentableProductIds, setRentableProductIds] = useState(() => new Set());

  // Lấy một lần danh sách sản phẩm đang có cấu hình cho thuê; API lỗi thì giữ rỗng, trang vẫn chạy bình thường (RENT-UI-06).
  useEffect(() => {
    let live = true;
    loadRentableProductIds().then((ids) => {
      if (live) setRentableProductIds(ids);
    });
    return () => { live = false; };
  }, []);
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

  // Lọc theo hồ sơ FitCheck: lựa chọn gắn với tài khoản nên đăng xuất hoặc đổi người là tự bỏ.
  const { user, loading: authLoading } = useAuth();
  const isCustomer = isCustomerUser(user);
  const [fit, setFit] = useState({ userId: null, roomId: "" });
  const fitRoomId = isCustomer && fit.userId === user.id ? fit.roomId : "";
  const roomList = useOrderQuery(() => (isCustomer ? listRooms() : Promise.resolve([])), [user?.id, isCustomer]);
  const rooms = isCustomer ? (roomList.data ?? []) : [];
  const fitRoom = rooms.find((room) => String(room.id) === fitRoomId);
  const chooseRoom = (roomId) => {
    setFit({ userId: user?.id ?? null, roomId });
    setPage(1);
  };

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
    promotion: effectivePromotionSlug,
    room_profile_id: fitRoomId,
    sort: sortMapping[sort],
    page,
    page_size: 15,
  };

  const { products, categories, brands, pagination, loading, error, categoryPage, categoryFacets } =
    useProductList(filters, { enabled: !promotionMode || Boolean(activePromotion), categorySlug });

  useEffect(() => {
    if (categorySlug && categoryFacets) setFacets(previous => JSON.stringify(previous) === JSON.stringify(categoryFacets) ? previous : categoryFacets);
  }, [categorySlug, categoryFacets]);

  useEffect(() => {
    document.title = `${categorySlug ? (categoryPage?.name || "Danh mục") : promotionMode ? "Mùa lễ hội" : "Sản phẩm"} · HomeCare`;
  }, [categorySlug, categoryPage?.name, promotionMode]);

  // Existing bookmarks using category IDs continue to work, but canonical category pages use slugs.
  useEffect(() => {
    if (categorySlug || promotionMode || !selectedCat) return undefined;
    let live = true;
    categoryApi.list().then(rows => {
      const category = rows.find(item => (String(item.id) === String(selectedCat) || item.slug === selectedCat));
      if (live && category) navigate(categoryPath(category), { replace: true });
    }).catch(() => {});
    return () => { live = false; };
  }, [categorySlug, promotionMode, selectedCat, navigate]);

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
    setPriceDraft(facets?.priceBounds ? [facets.priceBounds.min, facets.priceBounds.max] : null);
    setSelectedBrands([]);
    setPriceRange(ALL_PRICES);
    setSelectedWarranty([]);
    setSearch("");
    setDebouncedSearch("");
    setSort("Bán chạy nhất");
    chooseRoom("");
  };

  const chips = [];
  if (fitRoomId) chips.push({ key: "fit", label: `Vừa hồ sơ: ${fitRoom?.name ?? "đã chọn"}`, remove: () => chooseRoom("") });
  const currentCat = categoryPage || categories.find((category) => String(category.id) === String(selectedCat));
  if (currentCat && !categorySlug) chips.push({ key: "cat", label: currentCat.name, remove: () => { setSelectedCat(""); setPage(1); } });
  (facets?.brands ?? []).filter((brand) => selectedBrands.includes(brand.id)).forEach((brand) => chips.push({ key: `brand-${brand.id}`, label: brand.name, remove: () => toggleBrand(brand.id) }));
  const bounds = facets?.priceBounds;
  const priceActive = Boolean(bounds && (priceRange[0] !== 0 || priceRange[1] !== Number.MAX_SAFE_INTEGER));
  if (priceActive) {
    chips.push({
      key: "price",
      label: `${formatPrice(priceRange[0] || bounds.min)} - ${formatPrice(priceRange[1] === Number.MAX_SAFE_INTEGER ? bounds.max : priceRange[1])}`,
      remove: () => setPriceDraft([bounds.min, bounds.max]),
    });
  }
  const logoByBrand = new Map((brands ?? []).map((brand) => [String(brand.id), brand.logo_url]));
  selectedWarranty.forEach((warranty) => chips.push({ key: warranty, label: `Bảo hành ${warranty}`, remove: () => toggleWarranty(warranty) }));
  const activeFilterCount = countActiveFilters({
    categorySelected: Boolean(selectedCat) && !categorySlug,
    brandCount: selectedBrands.length,
    priceActive,
    warrantyCount: selectedWarranty.length,
  }) + (fitRoomId ? 1 : 0);

  const handleProductClick = (id) => {
    navigate(`/products/${encodeURIComponent(id)}`);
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
      if (redirectToLoginOnUnauthorized(failure, navigate, location)) return;
      setActionError(true);
      setActionMessage(failure.message || "Không thể thêm sản phẩm vào giỏ hàng.");
    } finally {
      setAddingProductId("");
    }
  };
  if (categorySlug && error && categoryPage?.slug !== categorySlug) return <main className="min-h-screen bg-[#F7FAFC]">
    <StorefrontPageHero title={error.status === 404 ? "Không tìm thấy danh mục" : "Chưa thể tải danh mục"} image="" breadcrumbs={[{ label: "Sản phẩm", to: "/products" }, { label: "Danh mục" }]} />
    <div className="mx-auto max-w-7xl px-4 py-8" role="alert"><p>{error.message}</p><Link to="/products" className="underline">Xem tất cả sản phẩm</Link></div>
  </main>;
  return (
    <main className="min-h-screen bg-[#F7FAFC]">
      <StorefrontPageHero
        title={categorySlug ? (categoryPage?.name || "Đang tải danh mục…") : promotionMode ? (activePromotion?.name || "Chương trình khuyến mãi Mùa lễ hội") : "Sản phẩm"}
        description={categorySlug ? (categoryPage?.description || "") : promotionMode
          ? (activePromotion?.description || "Săn ưu đãi chính hãng cho tủ lạnh, máy giặt, máy lạnh và thiết bị nhà bếp.")
          : "Khám phá các thiết bị gia dụng chính hãng từ những thương hiệu hàng đầu."}
        breadcrumb={promotionMode ? "Mùa lễ hội" : "Sản phẩm"}
        image={categorySlug ? (categoryPage?.hero.url || "") : promotionMode ? "/home/festive-hero.jpg" : "/homecare-hero.jpg"}
        imagePosition={categorySlug ? categoryPage?.hero.position : promotionMode ? "center 55%" : "center 62%"}
        imageLayout={categorySlug ? categoryPage?.hero.layout : "photo"}
        breadcrumbs={categorySlug ? [{ label: "Sản phẩm", to: "/products" }, { label: categoryPage?.name || "Danh mục" }] : undefined}
      />

      {promotionMode && activePromotion && (
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 pt-6">
          <span className="inline-flex items-center gap-1.5 rounded-sm bg-accent-sale/10 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-accent-sale">
            <Tag size={14} aria-hidden="true" />
            Mùa lễ hội
            {activePromotion.max_discount_percent > 0 && ` · Giảm đến ${Math.round(activePromotion.max_discount_percent)}%`}
          </span>
          {remainingText && (
            <span className="inline-flex items-center gap-2 rounded-lg border border-accent-sale/30 bg-accent-sale/5 px-3.5 py-2 text-sm font-semibold text-accent-sale">
              <Clock size={16} aria-hidden="true" />
              {remainingText}
            </span>
          )}
        </div>
      )}

      {promotionMode && promotionState.loading ? (
        <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#64748B]" role="status">
          Đang tải chương trình khuyến mãi…
        </div>
      ) : saleUnavailable ? (
        <div className="mx-auto max-w-7xl px-4 py-16">
          <div className="mx-auto max-w-lg rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center">
            <Tag size={36} className="mx-auto text-accent-sale" aria-hidden="true" />
            <h2 className="mt-3 text-xl font-bold text-[#1F2937]">
              {promotionState.error ? "Không thể tải chương trình khuyến mãi" : "Hiện chưa có chương trình khuyến mãi đang diễn ra"}
            </h2>
            <p className="mt-2 text-sm text-[#64748B]">
              {promotionState.error || "Chương trình ưu đãi đã kết thúc hoặc sắp được cập nhật. Bạn vẫn có thể xem toàn bộ sản phẩm chính hãng tại HomeCare."}
            </p>
            <Link
              to="/products"
              className="mt-5 inline-flex items-center justify-center rounded-lg bg-[#022448] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#011830]"
            >
              Xem tất cả sản phẩm
            </Link>
          </div>
        </div>
      ) : (
      <div className="mx-auto max-w-7xl px-4 py-6">
        {/* TOP BAR + FILTER POPOVER: mặc định đóng, mở khi hover hoặc chọn (RENT-UI-04) */}
        <FilterPopover
          activeCount={activeFilterCount}
          chips={chips}
          onClearAll={clearFilters}
          panelLabel="Bộ lọc sản phẩm"
          resultSummaryLabel={`Xem ${pagination.total_items} sản phẩm`}
        >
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
                  <div className="mb-3 text-sm font-medium text-[#64748B]">Hãng</div>
                  <div className="flex flex-wrap gap-2">
                    {facets.brands.map((brand) => (
                      <BrandTile key={brand.id} brand={brand} logo={logoByBrand.get(brand.id)} active={selectedBrands.includes(brand.id)} onToggle={() => toggleBrand(brand.id)} />
                    ))}
                  </div>
                </div>
              )}

              {facets.priceBounds && priceDraft && (
                <div>
                  <div className="mb-3 text-sm font-medium text-[#64748B]">Khoảng giá</div>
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
                  <div className="mb-3 text-sm font-medium text-[#64748B]">Thời hạn bảo hành</div>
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
        </FilterPopover>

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
            aria-label="Tìm kiếm sản phẩm trong danh sách"
            placeholder="Tìm kiếm sản phẩm..."
            className="w-full rounded-xl border border-[#E2E8F0] bg-white py-2.5 pl-10 pr-4 text-sm outline-none transition-colors focus:border-[#022448]"
          />
        </div>

        {/* LỌC THEO HỒ SƠ FITCHECK */}
        {!authLoading && (!user || isCustomer) && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            {!user ? (
              <Link to="/login" state={{ returnTo: "/products" }} className="font-medium text-[#022448] underline">
                Đăng nhập để lọc theo hồ sơ FitCheck
              </Link>
            ) : roomList.error ? (
              <p role="alert" className="text-[#B91C1C]">
                Không tải được hồ sơ FitCheck.{" "}
                <button type="button" onClick={roomList.reload} className="font-semibold underline">Thử lại</button>
              </p>
            ) : rooms.length > 0 ? (
              <>
                <label htmlFor="fit-profile" className="text-[#64748B]">Vừa với hồ sơ FitCheck:</label>
                <select id="fit-profile" value={fitRoomId} onChange={(event) => chooseRoom(event.target.value)} className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 outline-none focus:border-[#022448]">
                  <option value="">Không lọc</option>
                  {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
                </select>
                <Link to="/account/fitcheck" className="text-[#022448] underline">Quản lý hồ sơ</Link>
                {fitRoom && !fitRoom.placementWidthMm && !fitRoom.placementDepthMm && !fitRoom.placementHeightMm && (
                  <span role="status" className="w-full text-[#B45309]">Hồ sơ này chưa có kích thước chỗ đặt nên chỉ lọc được theo diện tích phòng.</span>
                )}
              </>
            ) : !roomList.loading && (
              <Link to="/account/fitcheck" className="font-medium text-[#022448] underline">
                Tạo hồ sơ FitCheck để lọc sản phẩm vừa nhà bạn
              </Link>
            )}
          </div>
        )}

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
                {fitRoomId && (
                  <button type="button" onClick={() => { chooseRoom(""); roomList.reload(); }} className="mt-4 block w-full font-semibold text-[#022448] underline">
                    Bỏ lọc theo hồ sơ
                  </button>
                )}
              </div>
            ) : products.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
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
                    rentable={rentableProductIds.has(String(product.id))}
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
                  {fitRoomId
                    ? "Chưa có sản phẩm nào vừa hồ sơ này. Hãy kiểm tra lại kích thước trong hồ sơ hoặc bỏ lọc; loại đồ chưa có số đo sẽ không hiện khi đang lọc."
                    : "Vui lòng thay đổi bộ lọc để xem thêm sản phẩm."}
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
      )}
    </main>
  );
}
