import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDownWideNarrow, ArrowRight, ArrowUpNarrowWide, CalendarRange, Search, ShieldCheck, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { formatVnd, listRentalProducts, resolveRentalImageUrl } from '../../services/rental-service.js';

const DAILY_PRICE_RANGES = [
  { key: 'all', label: 'Tất cả mức giá', min: '', max: '' },
  { key: 'under_100k', label: 'Dưới 100.000 ₫/ngày', min: '', max: '99999' },
  { key: '100k_150k', label: '100.000 – 150.000 ₫/ngày', min: '100000', max: '150000' },
  { key: 'over_150k', label: 'Trên 150.000 ₫/ngày', min: '150001', max: '' },
];

const SORT_OPTIONS = [
  ['price_asc', 'Giá thuê tăng dần', ArrowUpNarrowWide],
  ['price_desc', 'Giá thuê giảm dần', ArrowDownWideNarrow],
  ['newest', 'Mới cập nhật', Sparkles],
];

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
  const [priceRangeKey, setPriceRangeKey] = useState('all');
  const [minPriceInput, setMinPriceInput] = useState('');
  const [maxPriceInput, setMaxPriceInput] = useState('');
  const [sort, setSort] = useState('price_asc');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(true);

  const [data, setData] = useState({ items: [], categories: [], pagination: { page: 1, pageSize: 15, totalItems: 0, totalPages: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    document.title = 'Thuê thiết bị gia dụng ngắn hạn · HomeCare';
  }, []);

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

    const preset = DAILY_PRICE_RANGES.find(r => r.key === priceRangeKey) || DAILY_PRICE_RANGES[0];
    const minDaily = minPriceInput.trim() !== '' ? minPriceInput.trim() : preset.min;
    const maxDaily = maxPriceInput.trim() !== '' ? maxPriceInput.trim() : preset.max;

    listRentalProducts({
      category_id: selectedCategory,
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
  }, [selectedCategory, debouncedSearch, priceRangeKey, minPriceInput, maxPriceInput, sort, page, reloadTick]);

  function selectCategory(catId) {
    const next = String(catId) === String(selectedCategory) ? '' : String(catId);
    setParams(next ? { category: next } : {});
    setPage(1);
  }

  function clearAllFilters() {
    setParams({});
    setPriceRangeKey('all');
    setMinPriceInput('');
    setMaxPriceInput('');
    setSearch('');
    setDebouncedSearch('');
    setSort('price_asc');
    setPage(1);
  }

  const hasActiveFilters = Boolean(selectedCategory || priceRangeKey !== 'all' || minPriceInput || maxPriceInput || debouncedSearch);
  const { items, categories, pagination } = data;

  return (
    <main className="min-h-screen bg-light-surface">
      <section className="border-b border-light-outline-variant bg-light-surface-lowest">
        <div className="mx-auto max-w-page px-gutter-md py-gutter-xl lg:px-page-margin">
          <nav aria-label="Đường dẫn" className="mb-gutter-sm flex items-center gap-gutter-sm text-body-md text-light-on-surface-variant">
            <Link to="/" className="hover:text-light-primary">Trang chủ</Link>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-light-on-surface" aria-current="page">Thuê đồ</span>
          </nav>

          <div className="flex flex-col justify-between gap-gutter-md lg:flex-row lg:items-end">
            <div className="max-w-3xl">
              <span className="inline-block rounded-sm bg-light-primary px-gutter-sm py-gutter-xs text-label-sm uppercase tracking-wider text-light-on-primary">
                Thuê ngắn hạn · Có hoàn cọc
              </span>
              <h1 className="mt-gutter-sm font-display text-headline-md text-light-primary sm:text-4xl">
                Cho thuê thiết bị gia dụng ngắn hạn
              </h1>
              <p className="mt-gutter-xs text-body-lg text-light-on-surface-variant">
                Giải pháp tiện lợi cho căn hộ ngắn hạn, sự kiện hoặc trong thời gian chờ bảo dưỡng máy nhà. Giá ưu đãi theo tháng khi thuê từ 30 ngày, kiểm tra minh bạch và hoàn cọc sau khi thu hồi.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm rounded-2xl border border-light-outline-variant bg-[#EEF2F8] px-gutter-md py-gutter-sm text-body-sm text-light-primary">
              <ShieldCheck size={18} aria-hidden="true" />
              <span>Kho thuê tách riêng · 1 ngày đệm vệ sinh chuẩn trước mỗi lượt giao</span>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-page px-gutter-md py-gutter-lg lg:px-page-margin">
        <div className="mb-gutter-md flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setShowFilters(open => !open)}
            aria-expanded={showFilters}
            className="inline-flex items-center gap-gutter-sm rounded-xl border border-light-primary bg-light-surface-lowest px-gutter-md py-2 text-label-lg text-light-primary"
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>Bộ lọc thuê</span>
          </button>

          <div className="relative min-w-[240px] flex-1">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              aria-label="Tìm kiếm thiết bị cho thuê"
              placeholder="Tìm theo tên thiết bị, mã SKU hoặc thương hiệu…"
              className="w-full rounded-xl border border-light-outline-variant bg-light-surface-lowest py-2 pl-10 pr-4 text-body-md text-light-on-surface outline-none focus:border-light-primary"
            />
          </div>

          {hasActiveFilters && (
            <button type="button" onClick={clearAllFilters} className="inline-flex items-center gap-1 rounded-xl border border-light-outline-variant bg-light-surface-lowest px-3 py-2 text-body-sm font-medium text-light-primary hover:border-light-primary">
              <X size={14} aria-hidden="true" />
              <span>Xóa lọc</span>
            </button>
          )}
        </div>

        {showFilters && (
          <section aria-label="Bộ lọc thiết bị cho thuê" className="mb-gutter-lg rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-gutter-md">
            <div className="grid gap-gutter-md lg:grid-cols-2">
              <div>
                <div className="mb-gutter-xs text-label-md uppercase tracking-wide text-light-on-surface-variant">
                  Loại thiết bị
                </div>
                <div className="flex flex-wrap gap-gutter-sm">
                  <button
                    type="button"
                    onClick={() => selectCategory('')}
                    className={`rounded-xl border px-3 py-1.5 text-body-md transition-colors ${!selectedCategory ? 'border-light-primary bg-[#EEF2F8] font-semibold text-light-primary' : 'border-light-outline-variant text-light-on-surface hover:border-light-primary'}`}
                  >
                    Tất cả
                  </button>
                  {categories.map(cat => {
                    const active = String(selectedCategory) === String(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => selectCategory(cat.id)}
                        className={`rounded-xl border px-3 py-1.5 text-body-md transition-colors ${active ? 'border-light-primary bg-[#EEF2F8] font-semibold text-light-primary' : 'border-light-outline-variant text-light-on-surface hover:border-light-primary'}`}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-gutter-xs text-label-md uppercase tracking-wide text-light-on-surface-variant">
                  Mức giá thuê / ngày
                </div>
                <div className="flex flex-wrap gap-gutter-sm">
                  {DAILY_PRICE_RANGES.map(range => {
                    const active = priceRangeKey === range.key && !minPriceInput && !maxPriceInput;
                    return (
                      <button
                        key={range.key}
                        type="button"
                        onClick={() => {
                          setPriceRangeKey(range.key);
                          setMinPriceInput('');
                          setMaxPriceInput('');
                          setPage(1);
                        }}
                        className={`rounded-xl border px-3 py-1.5 text-body-md transition-colors ${active ? 'border-light-primary bg-[#EEF2F8] font-semibold text-light-primary' : 'border-light-outline-variant text-light-on-surface hover:border-light-primary'}`}
                      >
                        {range.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-gutter-sm flex flex-wrap items-center gap-gutter-sm">
                  <label className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
                    <span>Từ (₫/ngày):</span>
                    <input
                      type="number"
                      min="0"
                      step="10000"
                      value={minPriceInput}
                      onChange={e => { setMinPriceInput(e.target.value.replace(/[^\d]/g, '')); setPage(1); }}
                      placeholder="0"
                      className="w-28 rounded-lg border border-light-outline-variant px-2.5 py-1 text-body-sm text-light-on-surface focus:border-light-primary"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-body-sm text-light-on-surface-variant">
                    <span>Đến (₫/ngày):</span>
                    <input
                      type="number"
                      min="0"
                      step="10000"
                      value={maxPriceInput}
                      onChange={e => { setMaxPriceInput(e.target.value.replace(/[^\d]/g, '')); setPage(1); }}
                      placeholder="500000"
                      className="w-28 rounded-lg border border-light-outline-variant px-2.5 py-1 text-body-sm text-light-on-surface focus:border-light-primary"
                    />
                  </label>
                </div>
              </div>
            </div>
          </section>
        )}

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
              Hãy thử điều chỉnh bộ lọc loại thiết bị hoặc mức giá/ngày để xem các lựa chọn khác.
            </p>
            {hasActiveFilters && (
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
