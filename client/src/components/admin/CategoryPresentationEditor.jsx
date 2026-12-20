import { useEffect, useState } from 'react';
import { uploadImage } from '../../services/catalog-service.js';
import { categoryImageUrl, getCategoryPresentation, saveCategoryPresentation } from '../../services/category-page-service.js';

// Keep banner edits separate from category identity/visibility and preserve source attribution.
function PresentationForm({ id }) {
  const [values, setValues] = useState(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    let live = true;
    getCategoryPresentation(id).then(data => { if (live) { setValues(data.presentation); setPreview(categoryImageUrl(data.hero.url)); } })
      .catch(failure => { if (live) setError(failure.message); });
    return () => { live = false; };
  }, [id]);
  function change(key, value) { setValues(current => ({ ...current, [key]: value })); setMessage(''); setError(''); }
  async function upload(file) {
    if (!file) return;
    setUploading(true); setError(''); setMessage('');
    try { const url = await uploadImage(file, 'banners'); change('image_url', url); setPreview(url); }
    catch (failure) { setError(failure.message); }
    finally { setUploading(false); }
  }
  async function save(event) {
    event.preventDefault();
    if (busy || uploading) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const data = await saveCategoryPresentation(id, values);
      setValues(data.presentation); setPreview(categoryImageUrl(data.hero.url)); setMessage('Đã lưu banner danh mục.');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  if (!values) return <p role={error ? 'alert' : 'status'}>{error || 'Đang tải banner…'}</p>;
  return <form onSubmit={save} className="grid gap-4">
    {error && <p role="alert" className="hc-field-error">{error}</p>}
    {message && <p role="status">{message}</p>}
    <label className="hc-field">Mô tả đầu trang<textarea className="hc-input" value={values.description} maxLength={1000} rows={3} onChange={e => change('description', e.target.value)} disabled={busy} /></label>
    <label className="hc-field">Ảnh banner<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || uploading} onChange={e => upload(e.target.files?.[0])} /></label>
    <p className="hc-muted">Với danh mục sản phẩm, ưu tiên ảnh riêng thiết bị trên nền trắng, cạnh dài từ 800px, tối đa 5 MB. Ảnh hiển thị trọn vẹn bên phải. Không tải ảnh mới sẽ dùng ảnh mặc định theo danh mục/nhóm.</p>
    {uploading && <p role="status">Đang tải ảnh…</p>}
    {preview && <img src={preview} alt="Xem trước banner danh mục" className="h-40 w-full rounded-lg bg-white object-contain" style={{ objectPosition: values.image_position }} />}
    <button type="button" className="hc-button secondary" disabled={busy || uploading} onClick={() => { change('image_url', ''); setPreview(''); }}>Dùng ảnh mặc định</button>
    <label className="hc-field">Vị trí căn ảnh<select className="hc-input" value={values.image_position} disabled={busy} onChange={e => change('image_position', e.target.value)}>
      {[...new Set([values.image_position, 'center center', 'center top', 'center bottom', 'left center', 'right center', 'center 60%', 'center 80%'])].map(value => <option key={value} value={value}>{value}</option>)}
    </select></label>
    <label className="hc-field">Trang nguồn ảnh<input className="hc-input" type="url" value={values.source_url} maxLength={1000} disabled={busy} onChange={e => change('source_url', e.target.value)} placeholder="https://…" /></label>
    <label className="hc-field">Tác giả / ghi nhận nguồn<input className="hc-input" value={values.credit} maxLength={255} disabled={busy} onChange={e => change('credit', e.target.value)} /></label>
    <button className="hc-button" disabled={busy || uploading}>{busy ? 'Đang lưu…' : 'Lưu banner danh mục'}</button>
  </form>;
}

export default function CategoryPresentationEditor({ options }) {
  const [id, setId] = useState('');
  return <section className="hc-card mt-6">
    <h2 className="text-title-lg">Trang danh mục và ảnh đầu trang</h2>
    <label className="hc-field">Danh mục<select className="hc-input" value={id} onChange={e => setId(e.target.value)}>
      <option value="">Chọn danh mục…</option>
      {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select></label>
    {id && <PresentationForm key={id} id={id} />}
  </section>;
}
