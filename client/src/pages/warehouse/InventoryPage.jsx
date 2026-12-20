import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ProductQuickViewModal from '../../components/admin/ProductQuickViewModal.jsx';
import StockSheetDialog from '../../components/admin/StockSheetDialog.jsx';
import { Chips, DataTable, EmptyCard, KpiCard, PageHead, SearchBox } from '../../components/admin/ui.jsx';
import { listInventory } from '../../services/catalog-service.js';
import { sortByCodeThenName } from '../../utils/search-priority.js';
import { formatPrice } from '../../data.js';

const statusBadges = {
  in_stock: ['Còn hàng', 'in'],
  low_stock: ['Sắp hết', 'warn'],
  out_of_stock: ['Hết hàng', 'out'],
  inactive: ['Ngừng bán', 'mute']
};

const meterTone = {
  in_stock: 'ok',
  low_stock: 'warn',
  out_of_stock: 'bad',
  inactive: 'warn'
};

const sheetKinds = [
  ['in', 'Nhập'],
  ['out', 'Xuất'],
  ['adjust', 'Kiểm kê']
];

const filterOptions = [
  ['all', 'Tất cả'],
  ['low', 'Sắp hết'],
  ['out', 'Hết hàng']
];

// Lối tắt từ trang tổng quan.
const formKinds = {
  'stock-in': 'in',
  'stock-out': 'out',
  'stock-adjust': 'adjust'
};

// Thanh mức tồn: đầy khi tồn gấp đôi ngưỡng cảnh báo trở lên.
const meterWidth = item => {
  const threshold = Number(item.low_stock_threshold);

  return threshold > 0
    ? Math.min(100, Math.round(item.stock_quantity / (threshold * 2) * 100))
    : item.stock_quantity > 0
      ? 100
      : 0;
};

export default function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState({ total: 0, low: 0, out: 0, value: null });
  const [version, setVersion] = useState(0);
  const [detailItem, setDetailItem] = useState(null);

  const [sheet, setSheet] = useState(() =>
    formKinds[params.get('form')]
      ? { kind: formKinds[params.get('form')] }
      : null
  );

  const [notice, setNotice] = useState('');

  useEffect(() => {
    document.title = 'Tồn kho · HomeCare';
  }, []);

  useEffect(() => {
    if (params.has('form')) {
      setParams({}, { replace: true });
    }
  }, []);

  // Tải tồn kho, tìm kiếm và phân trang.
  useEffect(() => {
    let active = true;

    setItems(null);
    setError('');

    const timer = setTimeout(async () => {
      try {
        const filters = {
          search: appliedKeyword,
          page,
          pageSize: 20,
          low_stock: filter === 'low' ? 1 : '',
          stock_status: filter === 'out' ? 'out_of_stock' : ''
        };

        const [
          result,
          totalResult,
          lowResult,
          outResult
        ] = await Promise.all([
          listInventory(filters),
          listInventory({ page: 1, pageSize: 1 }),
          listInventory({ low_stock: 1, page: 1, pageSize: 1 }),
          listInventory({
            stock_status: 'out_of_stock',
            page: 1,
            pageSize: 1
          })
        ]);

        if (!active) return;

        setItems(result);

        setSummary({
          total: totalResult.pagination.total,
          value: totalResult.stockValue ?? null,
          low: lowResult.pagination.total,
          out: outResult.pagination.total
        });
      } catch (err) {
        if (active) {
          setError(err.message);
        }
      }
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [version, appliedKeyword, filter, page]);

  function handleSearchChange(value) {
    setKeyword(value);
    if (!value.trim() && appliedKeyword) {
      setAppliedKeyword('');
      setPage(1);
    }
  }

  function handleSearchSubmit() {
    setAppliedKeyword(keyword.trim());
    setPage(1);
    setVersion(current => current + 1);
  }

  // Mở phiếu nhập, xuất hoặc kiểm kê.
  function openSheet(kind, sku) {
    setNotice('');
    setSheet({ kind, sku });
  }

  // Đóng phiếu và tải lại dữ liệu sau khi ghi kho.
  function closeSheet(written) {
    setSheet(null);

    if (written) {
      setNotice(
        `Đã ghi ${written} dòng vào kho. Xem Nhật ký kho để đối chiếu.`
      );

      setVersion(current => current + 1);
    }
  }

  const rows = items?.items ?? [];
  const pagination = items?.pagination;

  const columns = [
    {
      key: 'name',
      label: 'Sản phẩm',
      width: 'minmax(0, 2fr)',
      render: item => (
        <div>
          <b className="ad-strong">
            {item.product_name} · {item.variant_name}
          </b>
          <span className="ad-sub">
            {item.sku} · {item.category_name}
          </span>
        </div>
      )
    },
    {
      key: 'qty',
      label: 'Tồn',
      width: '70px',
      render: item => (
        <span className="ad-strong">{item.stock_quantity}</span>
      )
    },
    {
      key: 'meter',
      label: 'Mức tồn so với ngưỡng',
      width: '190px',
      render: item => (
        <div className="ad-meter">
          <div className="ad-track">
            <div
              className={`ad-fill ad-fill--${meterTone[item.stock_status]}`}
              style={{ width: `${meterWidth(item)}%` }}
            />
          </div>
          <span className="ad-sub">
            Ngưỡng cảnh báo: {item.low_stock_threshold}
          </span>
        </div>
      )
    },
    {
      key: 'status',
      label: 'Trạng thái',
      width: '110px',
      render: item => {
        const [label, tone] = statusBadges[item.stock_status] || [item.stock_status, 'mute'];

        return (
          <span className={`hc-badge hc-badge--${tone}`}>
            {label}
          </span>
        );
      }
    },
    {
      key: 'actions',
      label: 'Thao tác',
      width: '310px',
      render: item => (
        <div className="ad-acts">
          <button
            className="hc-button hc-button--outline ad-sm"
            type="button"
            onClick={() => setDetailItem(item)}
          >
            Xem chi tiết
          </button>
          {sheetKinds.map(([kind, label]) => (
            <button
              key={kind}
              className="hc-button hc-button--outline ad-sm"
              type="button"
              aria-label={`${label === 'Kiểm kê' ? label : `${label} kho`} ${item.sku}`}
              onClick={() => openSheet(kind, item.sku)}
            >
              {label}
            </button>
          ))}
        </div>
      )
    }
  ];

  return (
    <section>
      <PageHead
        title="Tồn kho"
        subtitle="Theo dõi số lượng thực tế theo SKU và ngưỡng cảnh báo. Không cho phép tồn âm."
      >
        <button
          className="hc-button hc-button--outline"
          type="button"
          onClick={() => openSheet('adjust')}
        >
          Kiểm kê
        </button>

        <button
          className="hc-button hc-button--outline"
          type="button"
          onClick={() => openSheet('out')}
        >
          Xuất kho
        </button>

        <button
          className="hc-button"
          type="button"
          onClick={() => openSheet('in')}
        >
          <Plus size={18} aria-hidden="true" />
          Nhập kho
        </button>
      </PageHead>

      {notice && (
        <p className="hc-success" role="status">
          {notice}
        </p>
      )}

      {error && (
        <p className="hc-error" role="alert">
          {error}{' '}
          {!items && (
            <button
              className="hc-text-button"
              type="button"
              onClick={() => setVersion(current => current + 1)}
            >
              Thử lại
            </button>
          )}
        </p>
      )}

      {sheet && (
        <StockSheetDialog
          key={sheet.kind + (sheet.sku ?? '')}
          kind={sheet.kind}
          initialSku={sheet.sku}
          onClose={closeSheet}
        />
      )}

      {/* Thống kê tồn kho */}
      <div className="ad-kpis" aria-label="Tóm tắt tồn kho">
        <div className="hc-card ad-kpi">
          <small>Tổng số SKU</small>
          <b>{summary.total}</b>
        </div>

        <div className="hc-card ad-kpi">
          <small>Sắp hết hàng</small>
          <b>{summary.low}</b>
          <span className="hc-badge hc-badge--warn">
            Dưới ngưỡng cảnh báo
          </span>
        </div>

        <div className="hc-card ad-kpi">
          <small>Hết hàng</small>
          <b>{summary.out}</b>
          <span className="hc-badge hc-badge--out">
            Cần xử lý ngay
          </span>
        </div>

        <KpiCard label="Giá trị tồn kho" value={summary.value === null ? null : formatPrice(Number(summary.value))}>
          <span className="ad-sub">Theo giá niêm yết, SKU đang bán</span>
        </KpiCard>
      </div>

      {/* Tìm kiếm và lọc */}
      <div className="ad-filters">
        <SearchBox
          label="Tìm trong tồn kho"
          placeholder="Nhập mã SKU, mã sản phẩm hoặc tên…"
          value={keyword}
          onChange={handleSearchChange}
          onSubmit={handleSearchSubmit}
        />

        <Chips
          label="Lọc theo mức tồn"
          options={filterOptions}
          value={filter}
          onChange={value => {
            setFilter(value);
            setPage(1);
          }}
        />
      </div>

      {/* Trạng thái tải dữ liệu */}
      {!items ? (
        !error && (
          <p role="status" className="hc-muted">
            Đang tải tồn kho…
          </p>
        )
      ) : rows.length === 0 ? (
        <EmptyCard>
          {pagination?.total === 0 && !keyword.trim() && filter === 'all'
            ? 'Chưa có SKU.'
            : 'Không có SKU phù hợp.'}
        </EmptyCard>
      ) : (
        <div>
          <DataTable
            label="Tồn kho theo SKU"
            cols={columns}
            rows={sortByCodeThenName(rows, keyword, item => [item.sku, item.product_code, item.variant_id], item => [item.product_name, item.variant_name])}
            rowKey={item => item.variant_id}
          />

          {/* Chân bảng: thống kê SKU + điều hướng phân trang trên cùng một hàng */}
          <footer className="ad-foot ad-users-pagination">
            <span>
              Hiển thị {rows.length} trên {pagination.total} SKU ·{' '}
              <Link className="ad-link" to="/warehouse/history">Xem nhật ký kho</Link>
            </span>
            {pagination && pagination.totalPages > 1 && (
              <span className="hc-actions" style={{ alignItems: 'center' }}>
                <button
                  className="hc-button hc-button--outline ad-sm"
                  type="button"
                  disabled={!pagination.hasPreviousPage}
                  onClick={() => setPage(current => current - 1)}
                >
                  Trang trước
                </button>
                <span className="hc-muted" style={{ whiteSpace: 'nowrap' }}>
                  Trang {pagination.page} / {pagination.totalPages}
                </span>
                <button
                  className="hc-button hc-button--outline ad-sm"
                  type="button"
                  disabled={!pagination.hasNextPage}
                  onClick={() => setPage(current => current + 1)}
                >
                  Trang sau
                </button>
              </span>
            )}
          </footer>
        </div>
      )}
      {detailItem && (
        <ProductQuickViewModal
          productId={detailItem.product_id}
          sku={detailItem.sku}
          variantName={detailItem.variant_name}
          onClose={() => setDetailItem(null)}
        />
      )}
    </section>
  );
}
