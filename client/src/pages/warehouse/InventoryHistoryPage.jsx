import { useEffect, useState } from 'react';
import ProductQuickViewModal from '../../components/admin/ProductQuickViewModal.jsx';
import { Chips, DataTable, EmptyCard, PageHead, SearchBox } from '../../components/admin/ui.jsx';
import { listMovements } from '../../services/catalog-service.js';
import { sortByCodeThenName } from '../../utils/search-priority.js';

// WH-04: nhật ký kho kiểu audit log — ai, lúc nào, nhập/xuất gì, tồn trước/sau, chứng từ và lý do.
const actions = {
  import: ['Nhập kho', 'in'],
  export: ['Xuất kho', 'mute'],
  RESERVE: ['Giữ tồn đơn', 'mute'],
  RELEASE: ['Hoàn tồn đơn', 'in'],
  RETURN_RESTOCK: ['Nhập hàng trả', 'in'],
  RENTAL_POOL_IN: ['Chuyển sang kho thuê', 'mute'],
  RENTAL_POOL_OUT: ['Thu hồi về tồn bán', 'in'],
  RENTAL_OUT: ['Xuất giao thuê', 'mute'],
  RENTAL_RETURN: ['Thu hồi máy thuê', 'in'],
  RENTAL_WRITE_OFF: ['Loại bỏ máy thuê hỏng', 'mute'],
};
const typeOptions = [
  ['', 'Tất cả'],
  ['import', 'Nhập kho'],
  ['export', 'Xuất kho'],
  ['RENTAL_POOL_IN', 'Chuyển kho thuê'],
  ['RENTAL_POOL_OUT', 'Thu hồi về bán'],
  ['RENTAL_OUT', 'Giao thuê'],
  ['RENTAL_RETURN', 'Thu hồi thuê'],
  ['RENTAL_WRITE_OFF', 'Hỏng nặng (thuê)'],
];
// created_at lưu UTC (không kèm múi giờ); hiển thị theo giờ máy.
const formatTime = value => new Date(`${value.replace(' ', 'T')}Z`).toLocaleString('vi-VN', { hour12: false, day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

export default function InventoryHistoryPage() {
  const [keyword, setKeyword] = useState('');
  const [filters, setFilters] = useState({ search: '', movement_type: '' });
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => { document.title = 'Nhật ký kho · HomeCare'; }, []);
  // Tải nhật ký theo bộ lọc hiện tại và bỏ phản hồi cũ.
  useEffect(() => {
    let active = true;
    setItems(null); setError('');
    listMovements({ search: filters.search, movement_type: filters.movement_type, page, pageSize: 20 })
      .then(data => { if (active) { setItems(data.items); setPagination(data.pagination); } })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [filters, version, page]);

  function filter(key, value) { setPage(1); setFilters(current => ({ ...current, [key]: value })); }
  function handleKeywordChange(value) {
    setKeyword(value);
    if (!value.trim() && filters.search) {
      filter('search', '');
    }
  }
  function handleSearchSubmit() {
    setPage(1);
    setFilters(current => ({ ...current, search: keyword.trim() }));
    setVersion(current => current + 1);
  }

  const columns = [
    { key: 'time', label: 'Thời gian', width: '112px', render: item => <span className="ad-muted">{formatTime(item.created_at)}</span> },
    { key: 'ref', label: 'Mã phiếu', width: 'minmax(0, 1.2fr)', title: item => item.reference_code, render: item => <span className="ad-strong">{item.reference_code}</span> },
    { key: 'sku', label: 'Sản phẩm', width: 'minmax(0, 1.15fr)', title: item => `${item.sku}${item.product_name ? ` · ${item.product_name}` : ''} · ${item.variant_name}`, render: item => <div><b className="ad-strong">{item.sku}</b><span className="ad-sub">{item.product_name ? `${item.product_name} · ${item.variant_name}` : item.variant_name}</span></div> },
    { key: 'type', label: 'Loại', width: '172px', render: item => { const [label, tone] = actions[item.movement_type] || [item.movement_type, 'mute']; return <span className={`hc-badge hc-badge--${tone}`}>{label}</span>; } },
    { key: 'change', label: 'Số lượng', width: '72px', render: item => { const change = Number(item.quantity_change); return <span className={change > 0 ? 'ad-plus' : 'ad-minus'}>{change > 0 ? `+${change}` : change}</span>; } },
    { key: 'stock', label: 'Tồn kho', width: '84px', render: item => <>{item.quantity_before} → <b>{item.quantity_after}</b></> },
    { key: 'actor', label: 'Người thực hiện', width: 'minmax(0, 0.85fr)', title: item => item.performed_by_name || 'Hệ thống', render: item => item.performed_by_name || 'Hệ thống' },
    { key: 'note', label: 'Ghi chú', width: 'minmax(0, 1.15fr)', title: item => item.note || '', render: item => item.note || '—' },
    {
      key: 'actions',
      label: 'Thao tác',
      width: '120px',
      render: item => (
        <button
          className="hc-button hc-button--outline ad-sm"
          type="button"
          onClick={() => setSelected(item)}
        >
          Xem chi tiết
        </button>
      ),
    },
  ];

  return <section>
    <PageHead title="Nhật ký kho" subtitle="Mọi lần nhập/xuất đều được ghi lại, không sửa được: mới nhất trước, 20 dòng mỗi trang." />
    <div className="ad-filters">
      <SearchBox
        label="Tìm theo mã SKU, mã phiếu hoặc mã sản phẩm"
        placeholder="Nhập mã SKU, mã phiếu hoặc mã sản phẩm…"
        value={keyword}
        onChange={handleKeywordChange}
        onSubmit={handleSearchSubmit}
      />
    </div>
    <Chips label="Lọc theo hành động" options={typeOptions} value={filters.movement_type} onChange={movement_type => filter('movement_type', movement_type)} />
    {error && <p className="hc-error" role="alert">{error} <button className="hc-text-button" type="button" onClick={() => setVersion(current => current + 1)}>Thử lại</button></p>}
    {!items ? !error && <p role="status" className="hc-muted">Đang tải nhật ký…</p> : items.length === 0 ? <EmptyCard>Chưa có bản ghi phù hợp.</EmptyCard>
      : <DataTable label="Nhật ký nhập xuất kho" cols={columns} rows={sortByCodeThenName(items, keyword, item => [item.sku, item.reference_code, item.id], item => [item.product_name, item.variant_name])} rowKey={item => item.id} nowrap minCol={90} />}
    {pagination?.totalPages > 1 && <nav className="hc-pagination" aria-label="Phân trang nhật ký kho"><button className="hc-button hc-button--outline" type="button" disabled={page <= 1 || !items} onClick={() => setPage(current => current - 1)}>Trước</button><span>Trang {pagination.page}/{pagination.totalPages} · {pagination.totalItems} bản ghi</span><button className="hc-button hc-button--outline" type="button" disabled={page >= pagination.totalPages || !items} onClick={() => setPage(current => current + 1)}>Sau</button></nav>}
    {selected && (
      <ProductQuickViewModal
        productId={selected.product_id}
        sku={selected.sku}
        variantName={selected.variant_name}
        movement={selected}
        movementLabel={(actions[selected.movement_type] || [selected.movement_type])[0]}
        onClose={() => setSelected(null)}
      />
    )}
  </section>;
}
