import { CheckCircle2, ImagePlus, Star, Video, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { API_URL } from '../../services/http-client.js';
import { listEligibleOrderReviews, submitReview, uploadReviewPhoto, uploadReviewVideo } from '../../services/review-service.js';
import './product-reviews.css';

const ratingLabels = {
  1: 'Rất tệ',
  2: 'Không hài lòng',
  3: 'Bình thường',
  4: 'Hài lòng',
  5: 'Tuyệt vời',
};

const contextFields = [
  ['roomAreaM2', 'Diện tích phòng (m²)', 'number'],
  ['householdSize', 'Số người trong gia đình', 'number'],
  ['usageFrequency', 'Tần suất sử dụng', [['RARELY', 'Hiếm khi'], ['FEW_TIMES_WEEK', 'Vài lần mỗi tuần'], ['DAILY', 'Hằng ngày'], ['MULTIPLE_DAILY', 'Nhiều lần mỗi ngày']]],
  ['noisePerception', 'Cảm nhận độ ồn', [['QUIET', 'Êm'], ['ACCEPTABLE', 'Chấp nhận được'], ['NOISY', 'Ồn'], ['VERY_NOISY', 'Rất ồn']]],
  ['consumptionPerception', 'Cảm nhận điện / nước', [['LOWER_THAN_EXPECTED', 'Thấp hơn mong đợi'], ['AS_EXPECTED', 'Đúng như mong đợi'], ['HIGHER_THAN_EXPECTED', 'Cao hơn mong đợi'], ['UNKNOWN', 'Chưa xác định']]],
  ['cleaningEase', 'Vệ sinh sản phẩm', [['EASY', 'Dễ'], ['ACCEPTABLE', 'Bình thường'], ['DIFFICULT', 'Khó'], ['NOT_APPLICABLE', 'Không áp dụng']]],
];

const blankContext = () => Object.fromEntries(contextFields.map(([key]) => [key, '']));

function normalizedContext(context) {
  return Object.fromEntries(
    Object.entries(context).map(([key, value]) => [
      key,
      value === '' ? null : key === 'roomAreaM2' ? Number(value) : key === 'householdSize' ? Number.parseInt(value, 10) : value,
    ]),
  );
}

function resolveImg(path) {
  if (!path) return '';
  return /^https?:\/\//i.test(path) ? path : `${API_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

function OrderItemReviewCard({ item, maxImages, onReviewed }) {
  const [rating, setRating] = useState(0);
  const [hovered, setHovered] = useState(0);
  const [content, setContent] = useState('');
  const [context, setContext] = useState(blankContext);
  const [files, setFiles] = useState([]);
  const [videoFile, setVideoFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const imgSrc = resolveImg(item.primaryImage);
  const activeStar = hovered || rating;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (!rating) {
      setError('Vui lòng chọn số sao từ 1 đến 5.');
      return;
    }
    if (!content.trim()) {
      setError('Vui lòng nhập nhận xét về sản phẩm.');
      return;
    }
    setBusy(true);
    try {
      const photoLimit = videoFile ? Math.max(0, maxImages - 1) : maxImages;
      const uploadedPhotos = await Promise.all(files.slice(0, photoLimit).map(uploadReviewPhoto));
      const uploadedVideo = videoFile ? [await uploadReviewVideo(videoFile)] : [];
      const created = await submitReview({
        orderItemId: item.orderItemId,
        rating,
        content: content.trim(),
        photos: [...uploadedPhotos, ...uploadedVideo],
        context: normalizedContext(context),
      });
      onReviewed(item.orderItemId, created);
    } catch (failure) {
      setError(failure.message || 'Chưa thể gửi đánh giá. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="or-item">
      <div className="or-item__head">
        <div className="or-item__thumb">
          {imgSrc ? <img src={imgSrc} alt={item.product_name} loading="lazy" /> : <span>SP</span>}
        </div>
        <div className="or-item__info">
          <Link to={`/products/${item.productId}`} className="or-item__name">{item.product_name}</Link>
          <p className="or-item__meta">{item.sku}{item.variant_name ? ` · ${item.variant_name}` : ''}</p>
        </div>
        {item.reviewId && (
          <span className="or-item__done">
            <CheckCircle2 size={15} aria-hidden="true" />
            Đã đánh giá{item.reviewRating ? ` · ${item.reviewRating}★` : ''}
          </span>
        )}
      </div>

      {!item.reviewId && (
        <form className="or-form" onSubmit={handleSubmit} noValidate>
          <div className="or-stars-row">
            <span className="or-stars-label">Chất lượng sản phẩm:</span>
            <div className="or-stars" role="radiogroup" aria-label={`Chọn số sao cho ${item.product_name}`} onMouseLeave={() => setHovered(0)}>
              {[1, 2, 3, 4, 5].map(value => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={rating === value}
                  aria-label={`${value} sao - ${ratingLabels[value]}`}
                  className={`or-star-btn${value <= activeStar ? ' is-filled' : ''}`}
                  disabled={busy}
                  onMouseEnter={() => setHovered(value)}
                  onClick={() => setRating(value)}
                >
                  <Star size={24} fill={value <= activeStar ? 'currentColor' : 'none'} />
                </button>
              ))}
            </div>
            {activeStar > 0 && <span className="or-star-text">{ratingLabels[activeStar]}</span>}
          </div>

          <label className="or-field">
            <span>Nhận xét của bạn *</span>
            <textarea
              rows={3}
              maxLength={3000}
              disabled={busy}
              value={content}
              onChange={event => setContent(event.target.value)}
              placeholder="Chia sẻ trải nghiệm thực tế: độ êm, khả năng làm lạnh/giặt sạch, giao lắp…"
            />
          </label>

          <details className="or-context-toggle">
            <summary>Thêm bối cảnh sử dụng (không bắt buộc)</summary>
            <div className="pr-context-form" style={{ marginTop: 10 }}>
              {contextFields.map(([key, label, type]) => (
                <label key={key} className="or-field">
                  <span>{label}</span>
                  {Array.isArray(type) ? (
                    <select
                      value={context[key]}
                      disabled={busy}
                      onChange={event => setContext(current => ({ ...current, [key]: event.target.value }))}
                    >
                      <option value="">Chưa chia sẻ</option>
                      {type.map(([optVal, optLabel]) => <option key={optVal} value={optVal}>{optLabel}</option>)}
                    </select>
                  ) : (
                    <input
                      type="number"
                      min={key === 'roomAreaM2' ? '0.1' : '1'}
                      max={key === 'roomAreaM2' ? '1000' : '30'}
                      step={key === 'roomAreaM2' ? '0.1' : '1'}
                      disabled={busy}
                      placeholder="Chưa chia sẻ"
                      value={context[key]}
                      onChange={event => setContext(current => ({ ...current, [key]: event.target.value }))}
                    />
                  )}
                </label>
              ))}
            </div>
          </details>

          {maxImages > 0 && (
            <div className="or-upload">
              <label className="or-upload__btn">
                <ImagePlus size={16} aria-hidden="true" />
                <span>Thêm ảnh thực tế (tối đa {videoFile ? Math.max(1, maxImages - 1) : maxImages})</span>
                <input
                  hidden
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={busy}
                  onChange={event => {
                    const limit = videoFile ? Math.max(0, maxImages - 1) : maxImages;
                    const selected = Array.from(event.target.files || []).slice(0, limit);
                    setFiles(selected);
                    event.target.value = '';
                  }}
                />
              </label>
              <label className="or-upload__btn">
                <Video size={16} aria-hidden="true" />
                <span>Thêm video minh chứng (tối đa 20MB)</span>
                <input
                  hidden
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  disabled={busy}
                  onChange={event => {
                    const picked = event.target.files?.[0] || null;
                    if (picked && picked.size > 20 * 1024 * 1024) {
                      setError('Video minh chứng tối đa 20 MB.');
                      event.target.value = '';
                      return;
                    }
                    setError('');
                    setVideoFile(picked);
                    if (picked && files.length >= maxImages) {
                      setFiles(current => current.slice(0, Math.max(0, maxImages - 1)));
                    }
                    event.target.value = '';
                  }}
                />
              </label>
              {files.length > 0 && (
                <span className="or-upload__names">
                  Ảnh: {files.map(file => file.name).join(', ')}
                  <button type="button" className="or-link-btn" onClick={() => setFiles([])}>Xóa ảnh</button>
                </span>
              )}
              {videoFile && (
                <span className="or-upload__names">
                  Video: {videoFile.name}
                  <button type="button" className="or-link-btn" onClick={() => setVideoFile(null)}>Xóa video</button>
                </span>
              )}
            </div>
          )}

          {error && <p className="pr-error" role="alert" style={{ margin: 0 }}>{error}</p>}

          <div className="or-form__foot">
            <button type="submit" className="oc-button" disabled={busy}>
              {busy ? 'Đang gửi đánh giá…' : 'Gửi đánh giá'}
            </button>
          </div>
        </form>
      )}
    </article>
  );
}

// Hộp thoại đánh giá từng sản phẩm trong một đơn hàng đã hoàn thành ngay tại /account/orders.
export default function OrderReviewModal({ order, onClose, onAnySubmitted }) {
  const [state, setState] = useState({ loading: true, error: '', items: [], maxImages: 5 });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setState(current => ({ ...current, loading: true, error: '' }));
    listEligibleOrderReviews(order.id)
      .then(data => {
        if (active) {
          setState({
            loading: false,
            error: '',
            items: Array.isArray(data?.items) ? data.items : [],
            maxImages: Number(data?.maxImages ?? 5),
          });
        }
      })
      .catch(failure => {
        if (active) setState({ loading: false, error: failure.message || 'Không tải được danh sách sản phẩm cần đánh giá.', items: [], maxImages: 5 });
      });
    return () => { active = false; };
  }, [order.id, reloadKey]);

  function handleReviewed(orderItemId, created) {
    setState(current => ({
      ...current,
      items: current.items.map(item => (
        item.orderItemId === orderItemId
          ? { ...item, reviewId: created?.id || Date.now(), reviewRating: created?.rating || item.reviewRating }
          : item
      )),
    }));
    onAnySubmitted?.();
  }

  const pendingCount = state.items.filter(item => !item.reviewId).length;

  const modal = (
    <div className="or-backdrop" role="dialog" aria-modal="true" aria-labelledby="or-modal-title" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="or-modal">
        <header className="or-modal__head">
          <div>
            <span className="oc-eyebrow">ĐÁNH GIÁ ĐƠN HÀNG</span>
            <h2 id="or-modal-title">Đơn #{order.code || order.id}</h2>
            <p className="or-modal__sub">
              {state.loading
                ? 'Đang kiểm tra sản phẩm trong đơn…'
                : pendingCount > 0
                  ? `Còn ${pendingCount}/${state.items.length} sản phẩm chưa đánh giá.`
                  : state.items.length > 0
                    ? 'Bạn đã đánh giá toàn bộ sản phẩm trong đơn hàng này.'
                    : 'Chỉ đơn hàng đã hoàn tất mới có thể gửi đánh giá.'}
            </p>
          </div>
          <button type="button" className="or-close" aria-label="Đóng hộp thoại đánh giá" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="or-modal__body">
          {state.loading && <p className="oc-muted" role="status">Đang tải danh sách sản phẩm…</p>}
          {state.error && (
            <div className="oc-error" role="alert">
              {state.error}{' '}
              <button type="button" className="oc-text-action" onClick={() => setReloadKey(key => key + 1)}>Thử lại</button>
            </div>
          )}
          {!state.loading && !state.error && state.items.length === 0 && (
            <p className="oc-muted">Đơn hàng này hiện chưa đủ điều kiện đánh giá (cần ở trạng thái Hoàn tất).</p>
          )}
          {!state.loading && !state.error && state.items.map(item => (
            <OrderItemReviewCard key={item.orderItemId} item={item} maxImages={state.maxImages} onReviewed={handleReviewed} />
          ))}
        </div>

        <footer className="or-modal__foot">
          <button type="button" className="oc-button oc-button--outline" onClick={onClose}>Đóng</button>
        </footer>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modal;
  return createPortal(modal, document.body);
}
