import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDownWideNarrow, ArrowRight, ArrowUpNarrowWide, CalendarRange, Search, Sparkles } from 'lucide-react';
import BrandTile from '../../components/common/BrandTile.jsx';
import FilterPopover from '../../components/common/FilterPopover.jsx';
import { formatVnd, listRentalProducts, resolveRentalImageUrl } from '../../services/rental-service.js';
import { buildPriceBounds } from '../../utils/category-facets.js';
import { countActiveFilters } from '../../utils/filter-popover-state.js';

const ALL_PRICES = [0, Number.MAX_SAFE_INTEGER];

const SORT_OPTIONS = [
  ['price_asc', 'Giá thuê tăng dần', ArrowUpNarrowWide],
  ['price_desc', 'Giá thuê giảm dần', ArrowDownWideNarrow],
  ['newest', 'Mới cập nhật', Sparkles],
];

const filterChipClass = (active) =>
  `rounded-lg border px-3 py-1.5 text-sm transition-colors ${
    active
      ? 'border-[#022448] bg-[#EEF2F8] font-medium text-[#022448]'
      : 'border-[#E2E8F0] text-[#1F2937] hover:border-[#022448]'
  }`;

function RentalProductCard({ item, onSelect }) {
  const [imgFailed, setImgFailed] = useState(false);
  const imgSrc = resolveRentalImageUrl(item.imageUrl);
  const targetUrl = `/products/${encodeURIComponent(item.productId)}?variantId=${encodeURIComponent(item.variantId)}&tab=rent#rental-box`;

  return (
    <article className="group flex h-full flex-col rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-gutter-sm transition-colors duration-120 hover:border-light-primary">
      <div className="relative aspect-square overflow-hidden rounded-xl bg-light-surface-low">
        <button type="button" onClick={() => onSelect(targetUrl)} aria-label={`Xem thuê ${item.productName}`} className="block h-full w-full text-left">
          {imgSrc && !imgFailed ? (
            <img
              src={imgSrc}
              alt={item.productName}
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <span className="flex h-full items-center justify-center text-body-sm text-light-on-surface-variant">Chưa có hình ảnh</span>
          )}
        </button>

        <span className="absolute left-2 top-2 rounded-sm bg-light-primary px-gutter-sm py-gutter-xs text-label-sm uppercase tracking-wide text-light-on-primary shadow-sm">
          Cọc {formatVnd(item.depositAmount)}
        </span>
      </div>

      <div className="relative z-10 -mt-gutter-md flex flex-1 flex-col justify-between gap-gutter-sm rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-gutter-md shadow-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-xs">
            <span className="truncate text-label-sm uppercase tracking-wide text-light-on-surface-variant">
              {item.categoryName} · {item.sku}
            </span>
            {item.brandName && (
              <span className="shrink-0 rounded-sm bg-[#EEF2F8] px-gutter-sm py-0.5 text-label-sm uppercase text-light-primary">
                {item.brandName}
              </span>
            )}
          </div>

          <button type="button" onClick={() => onSelect(targetUrl)} className="text-left">
            <h3 className="line-clamp-2 min-h-10 text-title-sm text-light-on-surface transition-colors hover:text-light-primary">
              {item.productName}{item.variantName ? ` (${item.variantName})` : ''}
            </h3>
          </button>

          {item.monthlyPrice ? (
            <p className="text-body-sm text-light-on-surface-variant">
              Ưu đãi ≥30 ngày: <strong className="text-light-primary">{formatVnd(item.monthlyPrice)}/tháng</strong>
            </p>
          ) : (
            <p className="text-body-sm text-light-on-surface-variant">
              Thuê linh hoạt {item.minDays}–{item.maxDays} ngày
            </p>
          )}
        </div>

        <footer className="flex flex-col gap-gutter-sm border-t border-light-surface-container pt-gutter-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-gutter-xs">
            <div>
              <span className="text-body-sm text-light-on-surface-variant">từ </span>
              <span className="text-title-lg tabular-nums text-light-primary">{formatVnd(item.dailyPrice)}</span>
              <span className="text-body-sm text-light-on-surface-variant">/ngày</span>
            </div>
            <span className="rounded-sm bg-[#EEF2F8] px-gutter-sm py-0.5 text-label-sm text-light-primary">
              Kho thuê: {item.rentalPoolQuantity} máy
            </span>
          </div>

          <Link
            to={targetUrl}
            className="inline-flex w-full items-center justify-center gap-gutter-xs rounded-xl bg-light-primary px-gutter-md py-2.5 text-label-lg text-light-on-primary transition-colors hover:bg-light-primary-container"
          >
            <CalendarRange size={16} aria-hidden="true" />
            <span>Chọn ngày thuê</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </footer>
      </div>
    </article>
  );
}

export default function RentalsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const selectedCategory = params.get('category') || '';
  const [selectedBrands, setSelectedBrands] = useState([]);
  const [selectedWarranty, setSelectedWarranty] = useState([]);
  const [priceRange, setPriceRange] = useState(ALL_PRICES);
  const [priceDraft, setPriceDraft] = useState(null);
  const [minPriceInput, setMinPriceInput] = useState('');
  const [maxPriceInput, setMaxPriceInput] = useState('');
  const [sort, setSort] = useState('price_asc');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState({
    items: [],
    categories: [],
    facets: { brands: [], warranties: [], minDailyPrice: null, maxDailyPrice: null, itemCount: 0 },
    pagination: { page: 1, pageSize: 12, totalItems: 0, totalPages: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    document.title = 'Cho thuê · HomeCare';
  }, []);

  // Đổi loại thiết bị thì đặt lại bộ lọc hãng/giá/bảo hành của loại cũ để không giữ điều kiện lệch loại.
  useEffect(() => {
    setSelectedBrands([]);
    setSelectedWarranty([]);
    setPriceRange(ALL_PRICES);
    setMinPriceInput('');
    setMaxPriceInput('');
    setPage(1);
  }, [selectedCategory]);

  const priceBounds = useMemo(() => {
    const min = Number(data.facets?.minDailyPrice ?? 0);
    const max = Number(data.facets?.maxDailyPrice ?? 0);
    if (min > 0 && max > min) {
      return buildPriceBounds([min, max]);
    }
    return null;
  }, [data.facets?.minDailyPrice, data.facets?.maxDailyPrice]);

  useEffect(() => {
    setPriceDraft(priceBounds ? [priceBounds.min, priceBounds.max] : null);
  }, [priceBounds?.min, priceBounds?.max]);

  useEffect(() => {
    if (!priceBounds || !priceDraft) return undefined;
    const next = [
      priceDraft[0] <= priceBounds.min ? 0 : priceDraft[0],
      priceDraft[1] >= priceBounds.max ? Number.MAX_SAFE_INTEGER : priceDraft[1],
    ];
    if (next[0] === priceRange[0] && next[1] === priceRange[1]) return undefined;
    const timer = window.setTimeout(() => {
      setPriceRange(next);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [priceDraft, priceBounds, priceRange]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError('');

    const minDaily = minPriceInput.trim() !== ''
      ? minPriceInput.trim()
      : (priceRange[0] === 0 ? '' : String(priceRange[0]));
    const maxDaily = maxPriceInput.trim() !== ''
      ? maxPriceInput.trim()
      : (priceRange[1] === Number.MAX_SAFE_INTEGER ? '' : String(priceRange[1]));

    listRentalProducts({
      category_id: selectedCategory,
      brand_id: selectedBrands.join(','),
      warranty_months: selectedWarranty.join(','),
      keyword: debouncedSearch,
      min_daily_price: minDaily,
      max_daily_price: maxDaily,
      sort,
      page,
      page_size: 12,
    }, { signal: controller.signal })
      .then(result => {
        if (!active) return;
        setData({
          items: Array.isArray(result?.items) ? result.items : [],
          categories: Array.isArray(result?.categories) ? result.categories : [],
          facets: result?.facets || { brands: [], warranties: [], minDailyPrice: null, maxDailyPrice: null, itemCount: 0 },
          pagination: result?.pagination || { page: 1, pageSize: 12, totalItems: 0, totalPages: 0 },
        });
      })
      .catch(err => {
        if (!active || err?.name === 'AbortError') return;
        setError(err.message || 'Không thể tải danh sách thiết bị cho thuê.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedCategory, selectedBrands, selectedWarranty, debouncedSearch, priceRange, minPriceInput, maxPriceInput, sort, page, reloadTick]);

  function selectCategory(catId) {
    const next = String(catId) === String(selectedCategory) ? '' : String(catId);
    setParams(next ? { category: next } : {});
    setPage(1);
  }

  function toggleBrand(brandId) {
    const key = String(brandId);
    setSelectedBrands(prev => (prev.includes(key) ? prev.filter(item => item !== key) : [...prev, key]));
    setPage(1);
  }

  function toggleWarranty(months) {
    const key = Number(months);
    setSelectedWarranty(prev => (prev.includes(key) ? prev.filter(item => item !== key) : [...prev, key]));
    setPage(1);
  }

  function resetPriceFilter() {
    setMinPriceInput('');
    setMaxPriceInput('');
    setPriceRange(ALL_PRICES);
    if (priceBounds) setPriceDraft([priceBounds.min, priceBounds.max]);
    setPage(1);
  }

  function clearAllFilters() {
    setParams({});
    setSelectedBrands([]);
    setSelectedWarranty([]);
    setPriceRange(ALL_PRICES);
    if (priceBounds) setPriceDraft([priceBounds.min, priceBounds.max]);
    setMinPriceInput('');
    setMaxPriceInput('');
    setSearch('');
    setDebouncedSearch('');
    setSort('price_asc');
    setPage(1);
  }

  const { items, categories, facets, pagination } = data;
  const sliderPriceActive = Boolean(priceBounds && (priceRange[0] !== 0 || priceRange[1] !== Number.MAX_SAFE_INTEGER));
  const customPriceActive = minPriceInput.trim() !== '' || maxPriceInput.trim() !== '';
  const priceActive = sliderPriceActive || customPriceActive;

  const chips = [];
  const currentCat = categories.find(cat => String(cat.id) === String(selectedCategory));
  if (currentCat) {
    chips.push({ key: 'cat', label: currentCat.name, remove: () => selectCategory('') });
  }
  (facets.brands || [])
    .filter(brand => selectedBrands.includes(String(brand.id)))
    .forEach(brand => {
      chips.push({ key: `brand-${brand.id}`, label: brand.name, remove: () => toggleBrand(brand.id) });
    });
  if (priceActive) {
    const lowLabel = minPriceInput.trim() !== ''
      ? formatVnd(minPriceInput)
      : formatVnd(priceRange[0] || priceBounds?.min || 0);
    const highLabel = maxPriceInput.trim() !== ''
      ? formatVnd(maxPriceInput)
      : (priceRange[1] === Number.MAX_SAFE_INTEGER && !priceBounds ? 'trở lên' : formatVnd(priceRange[1] === Number.MAX_SAFE_INTEGER ? priceBounds.max : priceRange[1]));
    chips.push({
      key: 'price',
      label: `${lowLabel} – ${highLabel}/ngày`,
      remove: resetPriceFilter,
    });
  }
  selectedWarranty.forEach(months => {
    chips.push({
      key: `warranty-${months}`,
      label: `Bảo hành ${months} tháng`,
      remove: () => toggleWarranty(months),
    });
  });

  const activeFilterCount = countActiveFilters({
    categorySelected: Boolean(selectedCategory),
    brandCount: selectedBrands.length,
    priceActive,
    warrantyCount: selectedWarranty.length,
  });
  const hasAnySearchOrFilter = activeFilterCount > 0 || Boolean(debouncedSearch);

  return (
    <main className="min-h-screen bg-light-surface">
      <section className="border-b border-light-outline-variant bg-light-surface-lowest">
        <div className="mx-auto max-w-page px-gutter-md py-6 lg:px-page-margin">
          <nav aria-label="Đường dẫn" className="mb-2 flex items-center gap-gutter-sm text-body-md text-light-on-surface-variant">
            <Link to="/" className="hover:text-light-primary">Trang chủ</Link>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-light-on-surface" aria-current="page">Cho thuê</span>
          </nav>

          <h1 className="text-3xl font-bold text-light-on-surface">Cho thuê</h1>
        </div>
      </section>

      <div className="mx-auto max-w-page px-gutter-md py-6 lg:px-page-margin">
        <FilterPopover
          activeCount={activeFilterCount}
          chips={chips}
          onClearAll={clearAllFilters}
          panelLabel="Bộ lọc thiết bị cho thuê"
          resultSummaryLabel={`Xem ${pagination.totalItems} thiết bị`}
        >
          <div className="space-y-4">
            {categories.length > 0 && (
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Loại thiết bị
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={!selectedCategory}
                    onClick={() => selectCategory('')}
                    className={filterChipClass(!selectedCategory)}
                  >
                    Tất cả
                  </button>
                  {categories.map(cat => {
                    const active = String(selectedCategory) === String(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectCategory(cat.id)}
                        className={filterChipClass(active)}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(facets.brands || []).length > 0 && (
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Hãng
                </div>
                <div className="flex flex-wrap gap-2">
                  {facets.brands.map(brand => (
                    <BrandTile
                      key={brand.id}
                      brand={brand}
                      logo={brand.logoUrl}
                      active={selectedBrands.includes(String(brand.id))}
                      onToggle={() => toggleBrand(brand.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Khoảng giá thuê / ngày
                </div>
                {priceBounds && priceDraft && (
                  <>
                    <div className="mb-2 flex items-center justify-between text-sm font-medium tabular-nums text-[#1F2937]">
                      <span>{formatVnd(priceDraft[0])}</span>
                      <span>{formatVnd(priceDraft[1])}</span>
                    </div>
                    <div
                      className="pl-price-slider"
                      style={{
                        '--price-start': `${((priceDraft[0] - priceBounds.min) / (priceBounds.max - priceBounds.min)) * 100}%`,
                        '--price-end': `${((priceDraft[1] - priceBounds.min) / (priceBounds.max - priceBounds.min)) * 100}%`,
                      }}
                    >
                      <div className="pl-price-slider__track" />
                      <input
                        type="range"
                        aria-label="Giá thuê/ngày thấp nhất"
                        min={priceBounds.min}
                        max={priceBounds.max}
                        step={priceBounds.step}
                        value={priceDraft[0]}
                        onChange={event => {
                          setMinPriceInput('');
                          setMaxPriceInput('');
                          setPriceDraft(([, high]) => [Math.min(Number(event.target.value), high - priceBounds.step), high]);
                        }}
                      />
                      <input
                        type="range"
                        aria-label="Giá thuê/ngày cao nhất"
                        min={priceBounds.min}
                        max={priceBounds.max}
                        step={priceBounds.step}
                        value={priceDraft[1]}
                        onChange={event => {
                          setMinPriceInput('');
                          setMaxPriceInput('');
                          setPriceDraft(([low]) => [low, Math.max(Number(event.target.value), low + priceBounds.step)]);
                        }}
                      />
                    </div>
                  </>
                )}

                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="pl-price-input">
                    <span>Từ (₫/ngày)</span>
                    <input
                      type="number"
                      min="0"
                      step="10000"
                      value={minPriceInput}
                      onChange={e => {
                        setMinPriceInput(e.target.value.replace(/[^\d]/g, ''));
                        setPage(1);
                      }}
                      placeholder={String(priceBounds?.min ?? 20000)}
                    />
                  </label>
                  <label className="pl-price-input">
                    <span>Đến (₫/ngày)</span>
                    <input
                      type="number"
                      min="0"
                      step="10000"
                      value={maxPriceInput}
                      onChange={e => {
                        setMaxPriceInput(e.target.value.replace(/[^\d]/g, ''));
                        setPage(1);
                      }}
                      placeholder={String(priceBounds?.max ?? 500000)}
                    />
                  </label>
                </div>
              </div>

              {(facets.warranties || []).length > 0 && (
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                    Thời hạn bảo hành
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {facets.warranties.map(months => {
                      const active = selectedWarranty.includes(Number(months));
                      return (
                        <button
                          key={months}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleWarranty(months)}
                          className={filterChipClass(active)}
                        >
                          {months} tháng
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </FilterPopover>

        <div className="relative mb-4">
          <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            aria-label="Tìm kiếm thiết bị cho thuê"
            placeholder="Tìm theo tên thiết bị, mã SKU hoặc thương hiệu…"
            className="w-full rounded-xl border border-light-outline-variant bg-light-surface-lowest py-2.5 pl-10 pr-4 text-body-md text-light-on-surface outline-none focus:border-light-primary"
          />
        </div>

        <div className="mb-gutter-md flex flex-wrap items-center gap-gutter-md text-body-md">
          <span className="text-light-on-surface-variant">Sắp xếp:</span>
          {SORT_OPTIONS.map(([key, label, SortIcon]) => (
            <button
              key={key}
              type="button"
              aria-pressed={sort === key}
              onClick={() => { setSort(key); setPage(1); }}
              className={`inline-flex items-center gap-1.5 ${sort === key ? 'font-semibold text-light-primary' : 'text-light-on-surface-variant hover:text-light-primary'}`}
            >
              <SortIcon size={15} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
          <span className="ml-auto text-body-sm text-light-on-surface-variant">
            <strong className="text-light-on-surface">{pagination.totalItems}</strong> SKU cho thuê
          </span>
        </div>

        {loading ? (
          <div role="status" className="rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-16 text-center text-body-md text-light-on-surface-variant">
            Đang tải danh sách thiết bị cho thuê…
          </div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-red-200 bg-light-surface-lowest p-12 text-center">
            <p className="text-body-md text-accent-sale">{error}</p>
            <button type="button" onClick={() => setReloadTick(v => v + 1)} className="mt-gutter-md rounded-xl bg-light-primary px-gutter-md py-2 text-label-lg text-light-on-primary">
              Thử lại
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-16 text-center">
            <h2 className="text-title-lg text-light-on-surface">Chưa có thiết bị cho thuê phù hợp</h2>
            <p className="mt-gutter-xs text-body-md text-light-on-surface-variant">
              Hãy thử điều chỉnh bộ lọc loại thiết bị, hãng, giá/ngày hoặc bảo hành để xem các lựa chọn khác.
            </p>
            {hasAnySearchOrFilter && (
              <button type="button" onClick={clearAllFilters} className="mt-gutter-md rounded-xl bg-light-primary px-gutter-md py-2 text-label-lg text-light-on-primary">
                Xóa bộ lọc
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map(item => (
              <RentalProductCard key={item.variantId} item={item} onSelect={url => navigate(url)} />
            ))}
          </div>
        )}

        {pagination.totalPages > 1 && (
          <nav aria-label="Phân trang thiết bị cho thuê" className="mt-gutter-xl flex items-center justify-center gap-gutter-sm">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              className="rounded-xl border border-light-outline-variant bg-light-surface-lowest px-gutter-md py-2 text-body-sm disabled:opacity-40"
            >
              ‹ Trước
            </button>
            <span className="text-body-sm text-light-on-surface-variant">
              Trang <strong className="text-light-on-surface">{pagination.page}</strong> / {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}
              className="rounded-xl border border-light-outline-variant bg-light-surface-lowest px-gutter-md py-2 text-body-sm disabled:opacity-40"
            >
              Sau ›
            </button>
          </nav>
        )}
      </div>
    </main>
  );
}
