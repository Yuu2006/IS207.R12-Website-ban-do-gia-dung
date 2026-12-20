import { useEffect, useState } from 'react';
import { CheckCircle2, CircleHelp, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import InstallationChecklist from '../../components/decision/InstallationChecklist.jsx';
import { listProducts } from '../../services/catalog-service.js';
import { listRooms, runFitCheck } from '../../services/room-fit-service.js';
import { formatM, textInM } from '../../utils/length.js';

const resultStyles = { FIT: ['fit', CheckCircle2], NEEDS_CHECK: ['check', CircleHelp], NOT_FIT: ['no-fit', TriangleAlert] };
const units = { m2: 'm²', people: 'người' };

const defaultRoomId = rooms => String(rooms.find(room => room.isDefault)?.id ?? rooms[0]?.id ?? '');
const formatValue = (value, unit) => value === null || value === undefined || value === '' ? 'Chưa có' : unit === 'boolean' ? (value ? 'Có' : 'Không') : unit === 'mm' ? formatM(value) : `${Number(value).toLocaleString('vi-VN')} ${units[unit] || ''}`.trim();
const checkLabel = check => check.status === 'PASS' ? 'Đạt' : check.status === 'MISSING' ? 'Thiếu dữ liệu' : check.severity === 'BLOCK' ? 'Vi phạm' : 'Cần lưu ý';

export function FitResult({ result }) {
  const [tone, Icon] = resultStyles[result.result];
  return <div className={`dt-result dt-result--${tone} dt-fit-result`} role="status">
    <Icon size={22} aria-hidden="true" /><strong>{result.label}</strong>
    {result.checks.length === 0 && <p>Sản phẩm này chưa có quy tắc FitCheck nên cần được tư vấn thêm.</p>}
    <ul className="dt-check-list">{result.checks.map(check => <li key={check.ruleId} className={`dt-check dt-check--${check.status === 'PASS' ? 'pass' : check.status === 'MISSING' ? 'missing' : 'fail'}`}>
      <div className="dt-check-head"><b>{check.title}</b><span>{checkLabel(check)}</span></div>
      <p>{textInM(check.explanation)}</p>
      <small>Giá trị: {formatValue(check.actual, check.unit)} · So với: {formatValue(check.limit, check.unit)}{check.margin > 0 && ` · Khoảng hở: ${formatM(check.margin)}`}</small>
    </li>)}</ul>
  </div>;
}

// HOME-01/FIT-01: mọi dữ liệu và kết luận đến từ API, không tính lại ở trình duyệt.
export default function RoomFitPanel() {
  const [rooms, setRooms] = useState(null);
  const [products, setProducts] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const [roomId, setRoomId] = useState('');
  const [productId, setProductId] = useState('');
  const [checking, setChecking] = useState({ busy: false, error: '' });
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    setLoadError('');
    Promise.all([listRooms(), listProducts({ is_active: '1' })])
      .then(([roomItems, productItems]) => { if (active) { setRooms(roomItems); setProducts(productItems); setRoomId(defaultRoomId(roomItems)); } })
      .catch(error => { if (active) setLoadError(error.message); });
    return () => { active = false; };
  }, [reload]);

  const check = async () => {
    setChecking({ busy: true, error: '' });
    setResult(null);
    try {
      setResult(await runFitCheck(Number(productId), Number(roomId)));
      setChecking({ busy: false, error: '' });
    } catch (error) { setChecking({ busy: false, error: error.message }); }
  };

  if (loadError) return <section className="hc-card"><p className="hc-error" role="alert">{loadError}</p><button className="hc-button hc-button--outline" type="button" onClick={() => setReload(value => value + 1)}>Thử lại</button></section>;
  if (rooms === null) return <section className="hc-card"><p className="hc-muted" role="status">Đang tải hồ sơ phòng…</p></section>;

  const categories = [...new Set(products.map(product => product.category_name))];
  return <div className="dt-stack">
    <section className="hc-card"><h2>Kiểm tra sản phẩm với không gian</h2><p className="hc-muted">Kết quả dựa trên kích thước sản phẩm, khoảng hở lắp đặt, diện tích, điện nước và quy tắc theo danh mục. <Link to="/account/fitcheck">Quản lý hồ sơ FitCheck</Link></p>
      <div className="hc-form-grid">
        <div className="hc-field"><label htmlFor="fit-room">Hồ sơ phòng</label><select id="fit-room" value={roomId} disabled={checking.busy} onChange={event => { setRoomId(event.target.value); setResult(null); }}>{rooms.length === 0 && <option value="">Chưa có hồ sơ</option>}{rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}</select></div>
        <div className="hc-field"><label htmlFor="fit-product">Sản phẩm</label><select id="fit-product" value={productId} disabled={checking.busy} onChange={event => { setProductId(event.target.value); setResult(null); }}><option value="">Chọn sản phẩm</option>{categories.map(category => <optgroup key={category} label={category}>{products.filter(product => product.category_name === category).map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</optgroup>)}</select></div>
      </div>
      {rooms.length === 0 && <p className="hc-muted" role="status">Bạn chưa có hồ sơ FitCheck. <Link to="/account/fitcheck">Tạo hồ sơ</Link> trước khi chạy.</p>}
      {products.length === 0 && <p className="hc-muted" role="status">Hiện chưa có sản phẩm đang bán để kiểm tra.</p>}
      <button className="hc-button dt-fit-run" type="button" disabled={checking.busy || !roomId || !productId} onClick={check}>{checking.busy ? 'Đang kiểm tra…' : 'Chạy FitCheck'}</button>
      {checking.error && <p className="hc-error" role="alert">{checking.error}</p>}
      {result ? <FitResult result={result} /> : !checking.busy && !checking.error && <div className="dt-placeholder">Chọn hồ sơ phòng và sản phẩm để xem kết quả: Phù hợp, Cần kiểm tra thêm hoặc Không phù hợp.</div>}
    </section>
    {productId && <InstallationChecklist key={`${productId}:${roomId}`} productId={productId} roomProfileId={roomId || null} />}
  </div>;
}
