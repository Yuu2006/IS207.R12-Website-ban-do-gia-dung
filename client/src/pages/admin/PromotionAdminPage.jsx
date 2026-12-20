import { Pencil, Percent, Plus, Power, Shuffle, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Modal from '../../components/admin/Modal.jsx';
import { DataTable, EmptyCard, PageHead, SearchBox } from '../../components/admin/ui.jsx';
import DateField from '../../components/common/DateField.jsx';
import { formatPrice } from '../../data.js';
import {
  createPromotion,
  getPromotion,
  listPromotions,
  listPromotionSkuOptions,
  togglePromotion,
  updatePromotion,
} from '../../services/promotion-service.js';
import { slugify } from '../../utils/slugify.js';

// Quy đổi UTC DATETIME từ MySQL sang ngày ISO YYYY-MM-DD theo giờ Việt Nam để DateField hiển thị dd/mm/yyyy.
function utcToVnDateIso(utcString) {
  if (!utcString) return '';
  const dt = new Date(`${String(utcString).replace(' ', 'T')}Z`);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(dt);
}

function formatVnDate(utcString) {
  if (!utcString) return '—';
  const dt = new Date(`${String(utcString).replace(' ', 'T')}Z`);
  if (Number.isNaN(dt.getTime())) return String(utcString);
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(dt);
}

function promotionStatusMeta(item) {
  if (!item.is_active) return ['Đã tắt', 'mute'];
  const now = Date.now();
  const start = new Date(`${String(item.starts_at).replace(' ', 'T')}Z`).getTime();
  const end = new Date(`${String(item.ends_at).replace(' ', 'T')}Z`).getTime();
  if (now < start) return ['Sắp diễn ra', 'warn'];
  if (now > end) return ['Đã hết hạn', 'out'];
  return ['Đang chạy', 'in'];
}

const emptyForm = () => ({
  name: '',
  slug: '',
  description: '',
  starts_at: '',
  ends_at: '',
  is_active: true,
  items: [],
});

// Trang quản trị chương trình khuyến mãi (/admin/promotions): chỉ ADMIN được tạo, sửa và bật/tắt.
export default function PromotionAdminPage() {
  const [items, setItems] = useState(null);
  const [skuOptions, setSkuOptions] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [skuSearch, setSkuSearch] = useState('');
  const [randomCount, setRandomCount] = useState('12');

  const loadList = useCallback(async () => {
    setError('');
    try {
      const res = await listPromotions();
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      setError(err.message || 'Không tải được danh sách chương trình khuyến mãi.');
      setItems([]);
    }
  }, []);

  useEffect(() => {
    document.title = 'Khuyến mãi · HomeCare';
    void loadList();
  }, [loadList]);

  async function ensureSkuOptions() {
    if (skuOptions.length > 0) return skuOptions;
    const res = await listPromotionSkuOptions();
    const list = Array.isArray(res?.items) ? res.items : [];
    setSkuOptions(list);
    return list;
  }

  async function openCreate() {
    setError('');
    setNotice('');
    setFieldErrors({});
    setEditingId(null);
    setSlugTouched(false);
    setSkuSearch('');
    setForm(emptyForm());
    setModalOpen(true);
    try { await ensureSkuOptions(); } catch (err) { setError(err.message || 'Không tải được danh sách SKU.'); }
  }

  async function openEdit(row) {
    setError('');
    setNotice('');
    setFieldErrors({});
    setBusy(true);
    try {
      const [detail] = await Promise.all([getPromotion(row.id), ensureSkuOptions()]);
      setEditingId(detail.id);
      setSlugTouched(true);
      setSkuSearch('');
      setForm({
        name: detail.name || '',
        slug: detail.slug || '',
        description: detail.description || '',
        starts_at: utcToVnDateIso(detail.starts_at),
        ends_at: utcToVnDateIso(detail.ends_at),
        is_active: Boolean(detail.is_active),
        items: (detail.items || []).map(item => ({
          variant_id: item.variant_id,
          sku: item.sku,
          product_id: item.product_id,
          product_name: item.product_name,
          variant_name: item.variant_name,
          price: Number(item.price),
          stock_quantity: Number(item.stock_quantity),
          discount_percent: String(Math.round(Number(item.discount_percent))),
        })),
      });
      setModalOpen(true);
    } catch (err) {
      setError(err.message || 'Không mở được chi tiết chương trình.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(row) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await togglePromotion(row.id, !row.is_active);
      setNotice(updated.is_active ? `Đã bật chương trình “${updated.name}”.` : `Đã tắt chương trình “${updated.name}”.`);
      await loadList();
    } catch (err) {
      setError(err.message || 'Không đổi được trạng thái chương trình.');
    } finally {
      setBusy(false);
    }
  }

  const selectedIds = useMemo(() => new Set(form.items.map(item => item.variant_id)), [form.items]);

  const availableSkus = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    return skuOptions
      .filter(opt => !selectedIds.has(opt.variant_id))
      .filter(opt => !q || `${opt.sku} ${opt.product_code} ${opt.product_name} ${opt.variant_name}`.toLowerCase().includes(q))
      .slice(0, 25);
  }, [skuOptions, selectedIds, skuSearch]);

  function addSku(opt) {
    if (selectedIds.has(opt.variant_id)) return;
    setForm(current => ({
      ...current,
      items: [
        ...current.items,
        {
          variant_id: opt.variant_id,
          sku: opt.sku,
          product_id: opt.product_id,
          product_name: opt.product_name,
          variant_name: opt.variant_name,
          price: Number(opt.price),
          stock_quantity: Number(opt.stock_quantity),
          discount_percent: '25',
        },
      ],
    }));
  }

  function removeSku(variantId) {
    setForm(current => ({
      ...current,
      items: current.items.filter(item => item.variant_id !== variantId),
    }));
  }

  function updateDiscount(variantId, value) {
    setForm(current => ({
      ...current,
      items: current.items.map(item => (item.variant_id === variantId ? { ...item, discount_percent: value } : item)),
    }));
  }

  // Chọn ngẫu nhiên N SKU còn hàng (ưu tiên mỗi sản phẩm 1 SKU) và gán % giảm ngẫu nhiên trong khoảng 20–50%.
  function pickRandomSkus() {
    const count = Math.max(1, Math.min(50, Number.parseInt(randomCount, 10) || 12));
    const inStock = skuOptions.filter(opt => Number(opt.stock_quantity) > 0);
    const pool = [...(inStock.length >= count ? inStock : skuOptions)];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const picked = [];
    const usedProducts = new Set();
    for (const opt of pool) {
      if (picked.length >= count) break;
      if (usedProducts.has(opt.product_id)) continue;
      usedProducts.add(opt.product_id);
      picked.push(opt);
    }
    if (picked.length < count) {
      const pickedIds = new Set(picked.map(item => item.variant_id));
      for (const opt of pool) {
        if (picked.length >= count) break;
        if (pickedIds.has(opt.variant_id)) continue;
        pickedIds.add(opt.variant_id);
        picked.push(opt);
      }
    }

    const nextItems = picked.map(opt => {
      const pct = 20 + Math.floor(Math.random() * 7) * 5; // 20, 25, 30, 35, 40, 45, 50
      return {
        variant_id: opt.variant_id,
        sku: opt.sku,
        product_id: opt.product_id,
        product_name: opt.product_name,
        variant_name: opt.variant_name,
        price: Number(opt.price),
        stock_quantity: Number(opt.stock_quantity),
        discount_percent: String(pct),
      };
    });
    setForm(current => ({ ...current, items: nextItems }));
  }

  async function handleSave(event) {
    event.preventDefault();
    if (busy) return;
    setFieldErrors({});
    setError('');

    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim().toLowerCase(),
      description: form.description.trim(),
      starts_at: form.starts_at,
      ends_at: form.ends_at,
      is_active: form.is_active,
      items: form.items.map(item => ({
        variant_id: item.variant_id,
        discount_percent: Number(item.discount_percent),
      })),
    };

    setBusy(true);
    try {
      const saved = editingId ? await updatePromotion(editingId, payload) : await createPromotion(payload);
      setModalOpen(false);
      setNotice(editingId ? `Đã cập nhật chương trình “${saved.name}”.` : `Đã tạo chương trình “${saved.name}”.`);
      await loadList();
    } catch (err) {
      setError(err.message || 'Không lưu được chương trình khuyến mãi.');
      if (err.errors && typeof err.errors === 'object') {
        setFieldErrors(err.errors);
      }
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'Chương trình',
      width: 'minmax(0, 2.2fr)',
      render: row => <div><b>{row.name}</b><span className="ad-sub">/{row.slug}</span></div>,
    },
    {
      key: 'window',
      label: 'Thời gian',
      width: '190px',
      render: row => <span>{formatVnDate(row.starts_at)} → {formatVnDate(row.ends_at)}</span>,
    },
    {
      key: 'items',
      label: 'SKU / Giảm tối đa',
      width: '150px',
      render: row => <span><b>{row.item_count}</b> SKU · tối đa <b>{Math.round(row.max_discount_percent)}%</b></span>,
    },
    {
      key: 'status',
      label: 'Trạng thái',
      width: '130px',
      render: row => {
        const [label, tone] = promotionStatusMeta(row);
        return <span className={`hc-badge hc-badge--${tone}`}>{label}</span>;
      },
    },
    {
      key: 'actions',
      label: 'Thao tác',
      width: '130px',
      render: row => (
        <div className="ad-acts">
          <button type="button" className="hc-button hc-button--outline ad-icon" title="Sửa chương trình" aria-label={`Sửa ${row.name}`} disabled={busy} onClick={() => openEdit(row)}>
            <Pencil size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`hc-button hc-button--outline ad-icon${row.is_active ? ' ad-icon--danger' : ''}`}
            title={row.is_active ? 'Tắt chương trình' : 'Bật chương trình'}
            aria-label={`${row.is_active ? 'Tắt' : 'Bật'} ${row.name}`}
            disabled={busy}
            onClick={() => handleToggle(row)}
          >
            <Power size={16} aria-hidden="true" />
          </button>
        </div>
      ),
    },
  ];

  return <section>
    <PageHead title="Khuyến mãi" subtitle="Quản lý chương trình giảm giá theo SKU; backend tự đồng bộ giá khuyến mãi và thời gian hiệu lực.">
      <button type="button" className="hc-button" onClick={openCreate}><Plus size={18} aria-hidden="true" />Tạo chương trình</button>
    </PageHead>

    {notice && <p className="hc-success" role="status">{notice}</p>}
    {error && !modalOpen && <p className="hc-error" role="alert">{error}</p>}

    {!items ? <p role="status" className="hc-muted">Đang tải chương trình khuyến mãi…</p>
      : items.length === 0 ? <EmptyCard>Chưa có chương trình khuyến mãi nào.</EmptyCard>
      : <DataTable label="Danh sách chương trình khuyến mãi" cols={columns} rows={items} rowKey={row => row.id} />}

    {modalOpen && (
      <Modal
        wide
        title={editingId ? 'Sửa chương trình khuyến mãi' : 'Tạo chương trình khuyến mãi'}
        onClose={() => !busy && setModalOpen(false)}
        footer={
          <div className="hc-actions">
            <button type="button" className="hc-button hc-button--outline" disabled={busy} onClick={() => setModalOpen(false)}>Đóng</button>
            <button type="submit" form="promotion-form" className="hc-button" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu chương trình'}</button>
          </div>
        }
      >
        <form id="promotion-form" className="hc-form" noValidate onSubmit={handleSave}>
          {error && <p className="hc-error" role="alert">{error}</p>}
          <div className="hc-form-grid">
            <div className="hc-field">
              <label htmlFor="promo-name">Tên chương trình <span>*</span></label>
              <input
                id="promo-name"
                value={form.name}
                maxLength={180}
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.name) || undefined}
                onChange={event => {
                  const name = event.target.value;
                  setForm(current => ({ ...current, name, slug: slugTouched ? current.slug : slugify(name) }));
                }}
              />
              {fieldErrors.name && <small className="hc-field-error" role="alert">{fieldErrors.name}</small>}
            </div>

            <div className="hc-field">
              <label htmlFor="promo-slug">Slug <span>*</span></label>
              <input
                id="promo-slug"
                value={form.slug}
                maxLength={120}
                disabled={busy}
                placeholder="le-hoi-cuoi-nam"
                aria-invalid={Boolean(fieldErrors.slug) || undefined}
                onChange={event => {
                  setSlugTouched(true);
                  setForm(current => ({ ...current, slug: event.target.value }));
                }}
              />
              {fieldErrors.slug && <small className="hc-field-error" role="alert">{fieldErrors.slug}</small>}
            </div>

            <div className="hc-field">
              <label htmlFor="promo-starts">Ngày bắt đầu <span>*</span></label>
              <DateField
                id="promo-starts"
                value={form.starts_at}
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.starts_at) || undefined}
                onChange={value => setForm(current => ({ ...current, starts_at: value }))}
              />
              {fieldErrors.starts_at && <small className="hc-field-error" role="alert">{fieldErrors.starts_at}</small>}
            </div>

            <div className="hc-field">
              <label htmlFor="promo-ends">Ngày kết thúc <span>*</span></label>
              <DateField
                id="promo-ends"
                value={form.ends_at}
                min={form.starts_at || undefined}
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.ends_at) || undefined}
                onChange={value => setForm(current => ({ ...current, ends_at: value }))}
              />
              {fieldErrors.ends_at && <small className="hc-field-error" role="alert">{fieldErrors.ends_at}</small>}
            </div>
          </div>

          <div className="hc-field">
            <label htmlFor="promo-desc">Mô tả</label>
            <textarea id="promo-desc" rows={2} maxLength={2000} disabled={busy} value={form.description} onChange={event => setForm(current => ({ ...current, description: event.target.value }))} />
          </div>

          <label className="hc-checkbox">
            <input type="checkbox" checked={form.is_active} disabled={busy} onChange={event => setForm(current => ({ ...current, is_active: event.target.checked }))} />
            <span>Đang bật chương trình (tự động đồng bộ giá sale cho các SKU đã chọn)</span>
          </label>

          <div className="hc-card" style={{ padding: 14, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15 }}>Sản phẩm / SKU áp dụng ({form.items.length})</h3>
                <p className="ad-sub" style={{ margin: '2px 0 0' }}>Gợi ý giảm 20–50% (hệ thống chấp nhận từ &gt;0% đến 90%). Bạn có thể chỉnh từng dòng trước khi lưu.</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label htmlFor="promo-random-n" className="ad-sub" style={{ margin: 0 }}>Số SP:</label>
                <input
                  id="promo-random-n"
                  type="number"
                  min={1}
                  max={50}
                  value={randomCount}
                  disabled={busy}
                  onChange={event => setRandomCount(event.target.value)}
                  style={{ width: 68, height: 38, padding: '0 8px', borderRadius: 8, border: '1px solid #d0d5dd' }}
                />
                <button type="button" className="hc-button hc-button--outline" disabled={busy || skuOptions.length === 0} onClick={pickRandomSkus}>
                  <Shuffle size={15} aria-hidden="true" />Chọn ngẫu nhiên
                </button>
              </div>
            </div>

            {fieldErrors.items && <p className="hc-field-error" role="alert">{fieldErrors.items}</p>}

            <SearchBox label="Thêm SKU vào chương trình" placeholder="Nhập mã SKU, mã SP hoặc tên sản phẩm để thêm…" value={skuSearch} onChange={setSkuSearch} />

            {skuSearch.trim() && (
              <div style={{ maxHeight: 160, overflowY: 'auto', border: '1px solid #e5e7eb', borderRadius: 8 }}>
                {availableSkus.length === 0 ? <p className="ad-sub" style={{ padding: 10, margin: 0 }}>Không còn SKU khớp từ khóa.</p> : availableSkus.map(opt => (
                  <div key={opt.variant_id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 10px', borderBottom: '1px solid #f1f5f9' }}>
                    <div>
                      <b>{opt.sku}</b> · {opt.product_name} <span className="ad-sub">({opt.variant_name} · tồn {opt.stock_quantity} · {formatPrice(Number(opt.price))})</span>
                    </div>
                    <button type="button" className="hc-button hc-button--outline ad-sm" onClick={() => addSku(opt)}>Thêm</button>
                  </div>
                ))}
              </div>
            )}

            {form.items.length > 0 && (
              <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid #e5e7eb', borderRadius: 8 }}>
                <table className="hc-table" style={{ width: '100%', margin: 0 }}>
                  <thead>
                    <tr>
                      <th>SKU / Sản phẩm</th>
                      <th style={{ width: 115 }}>Giá gốc</th>
                      <th style={{ width: 110 }}>% giảm</th>
                      <th style={{ width: 120 }}>Giá sau giảm</th>
                      <th style={{ width: 52 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {form.items.map(item => {
                      const pct = Number(item.discount_percent);
                      const validPct = Number.isFinite(pct) && pct > 0 && pct <= 90;
                      const previewSale = validPct ? Math.round(item.price * (1 - pct / 100)) : null;
                      return (
                        <tr key={item.variant_id}>
                          <td><b>{item.sku}</b><div className="ad-sub">{item.product_name}</div></td>
                          <td>{formatPrice(item.price)}</td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <input
                                type="number"
                                min={1}
                                max={90}
                                step={1}
                                aria-label={`Phần trăm giảm cho ${item.sku}`}
                                value={item.discount_percent}
                                disabled={busy}
                                onChange={event => updateDiscount(item.variant_id, event.target.value)}
                                style={{ width: 66, height: 34, padding: '0 8px', borderRadius: 6, border: '1px solid #d0d5dd' }}
                              />
                              <Percent size={14} aria-hidden="true" />
                            </div>
                          </td>
                          <td><b>{previewSale !== null ? formatPrice(previewSale) : '—'}</b></td>
                          <td>
                            <button type="button" className="hc-button hc-button--outline ad-icon ad-icon--danger" aria-label={`Gỡ ${item.sku}`} disabled={busy} onClick={() => removeSku(item.variant_id)}>
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </form>
      </Modal>
    )}
  </section>;
}
