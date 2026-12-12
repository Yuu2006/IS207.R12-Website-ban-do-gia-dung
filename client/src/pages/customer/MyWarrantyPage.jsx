import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardList, Package, PackageCheck, RefreshCw, ShieldCheck, Wrench } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AnimatedTabs from '../../components/common/AnimatedTabs.jsx';
import { StatusBadge, TermMeter } from '../../components/warranty/WarrantyParts.jsx';
import { formatDate, methodLabels } from '../../components/warranty/warranty-labels.js';
import { warrantyService } from '../../services/warranty-service.js';
import RepairRequestDialog from './RepairRequestDialog.jsx';
import '../warranty/warranty.css';

const tabs = [['devices', 'Thiết bị & hạn bảo hành'], ['requests', 'Yêu cầu của tôi']];

function DeviceCard({ warranty, onRequest }) {
  const expired = warranty.status === 'EXPIRED';
  return <article className="wr-card wr-device" aria-label={warranty.productName}>
    <div className="wr-device__top">
      <div className="wr-device__image">{warranty.imageUrl ? <img src={warranty.imageUrl} alt="" /> : <Package size={28} aria-hidden="true" />}</div>
      <div><span className="wr-eyebrow">Phiếu bảo hành{warranty.isReplacement ? ' · máy thay thế' : ''}</span><h2>{warranty.productName}</h2>
        <p>Mã phiếu <code>{warranty.code}</code> · SKU {warranty.sku}{warranty.serialNumber ? ` · Serial ${warranty.serialNumber}` : ''}</p></div>
      <ShieldCheck size={22} className="wr-muted" aria-hidden="true" />
    </div>
    <TermMeter term={warranty} />
    <div className="wr-device__foot">
      {warranty.openRequest
        ? <><span>Đang có yêu cầu <b>{warranty.openRequest.code}</b> <StatusBadge status={warranty.openRequest.status} /></span><Link className="wr-btn wr-btn--outline wr-btn--sm" to={`/customer/warranty/${warranty.openRequest.id}`}>Xem yêu cầu</Link></>
        : <><span className="wr-muted">{expired ? 'Đã hết hạn: vẫn gửi được yêu cầu sửa chữa tính phí.' : 'Thiết bị gặp sự cố? Gửi yêu cầu để được hỗ trợ.'}</span>
          <button type="button" className={`wr-btn wr-btn--sm${expired ? ' wr-btn--outline' : ''}`} onClick={() => onRequest(warranty)}><Wrench size={15} aria-hidden="true" />{expired ? 'Yêu cầu sửa chữa (tính phí)' : 'Yêu cầu bảo hành'}</button></>}
    </div>
  </article>;
}

// Khu khách: thiết bị kèm hạn bảo hành, nút gửi yêu cầu và danh sách yêu cầu đã gửi.
export default function MyWarrantyPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState('devices');
  const [warranties, setWarranties] = useState({ status: 'loading', items: [] });
  const [requests, setRequests] = useState({ status: 'loading', items: [], pagination: { page: 1, totalPages: 0, totalItems: 0 } });
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState(null);

  const loadWarranties = useCallback(async () => {
    setWarranties(current => ({ ...current, status: 'loading' }));
    try { setWarranties({ status: 'ready', items: (await warrantyService.listMine()).items }); }
    catch (error) { setWarranties({ status: 'error', items: [], message: error.message }); }
  }, []);
  const loadRequests = useCallback(async () => {
    setRequests(current => ({ ...current, status: 'loading' }));
    try { const data = await warrantyService.listRequests({ page, pageSize: 10 }); setRequests({ status: 'ready', items: data.items, pagination: data.pagination }); }
    catch (error) { setRequests(current => ({ ...current, status: 'error', message: error.message })); }
  }, [page]);

  useEffect(() => { document.title = 'Bảo hành · HomeCare'; }, []);
  useEffect(() => { loadWarranties(); }, [loadWarranties]);
  useEffect(() => { loadRequests(); }, [loadRequests]);

  // Từ "Thiết bị của tôi" sang đây với ?device=<id>: mở sẵn biểu mẫu cho đúng thiết bị (hoặc tới yêu cầu đang mở của nó).
  const deviceParam = searchParams.get('device');
  useEffect(() => {
    if (!deviceParam || warranties.status !== 'ready') return;
    const match = warranties.items.find(item => item.deviceId === deviceParam);
    setSearchParams({}, { replace: true });
    if (match?.openRequest) navigate(`/customer/warranty/${match.openRequest.id}`, { replace: true });
    else if (match) setTarget(match);
  }, [deviceParam, warranties, navigate, setSearchParams]);

  const items = warranties.items;
  const expiring = items.filter(item => item.status === 'EXPIRING').length;
  const openCount = items.filter(item => item.openRequest).length;

  function created(request, existingId) {
    setTarget(null);
    navigate(`/customer/warranty/${request?.id ?? existingId}`, { state: { justCreated: Boolean(request) } });
  }

  return <section className="wr-page">
    <div className="wr-heading"><span className="wr-eyebrow">BẢO HÀNH</span><h1>Bảo hành & sửa chữa</h1><p>Xem hạn bảo hành của từng thiết bị, gửi yêu cầu và theo dõi tiến độ xử lý. Tra cứu nhanh không cần đăng nhập tại <Link className="wr-link-button" to="/warranty">trang tra cứu bảo hành</Link>.</p></div>

    <div className="wr-kpis" style={{ marginBottom: 18 }} aria-label="Tóm tắt bảo hành">
      <div className="wr-kpi"><small>Thiết bị có phiếu bảo hành</small><b>{warranties.status === 'ready' ? items.length : '—'}</b></div>
      <div className="wr-kpi"><small>Sắp hết hạn (≤ 30 ngày)</small><b>{warranties.status === 'ready' ? expiring : '—'}</b></div>
      <div className="wr-kpi"><small>Yêu cầu đang xử lý</small><b>{warranties.status === 'ready' ? openCount : '—'}</b></div>
    </div>

    <div className="wr-toolbar">
      <AnimatedTabs className="care-tabs" options={tabs} value={tab} onChange={setTab} label="Bảo hành" idPrefix="warranty-tab" panelId="warranty-panel" />
      <button type="button" className="wr-btn wr-btn--outline wr-btn--sm" onClick={() => { loadWarranties(); loadRequests(); }} disabled={warranties.status === 'loading' || requests.status === 'loading'}><RefreshCw size={14} aria-hidden="true" />Làm mới</button>
    </div>

    <div id="warranty-panel" key={tab} className="hc-tab-content" role="tabpanel" aria-labelledby={`warranty-tab-${tab}`}>
      {tab === 'devices' && <>
        {warranties.status === 'error' && <div className="wr-alert wr-alert--error" role="alert"><span>{warranties.message}</span><button type="button" className="wr-link-button" onClick={loadWarranties}>Thử lại</button></div>}
        {warranties.status === 'loading' && !items.length && <div className="wr-list" role="status" aria-label="Đang tải thiết bị"><div className="wr-skeleton" /><div className="wr-skeleton" /></div>}
        {warranties.status === 'ready' && !items.length && <div className="wr-card wr-empty"><PackageCheck size={36} aria-hidden="true" /><h2>Chưa có thiết bị nào có phiếu bảo hành</h2><p>Phiếu bảo hành được tạo tự động khi đơn hàng của bạn hoàn tất. Bạn vẫn có thể tra cứu bằng mã phiếu hoặc serial.</p><div className="wr-actions"><Link className="wr-btn" to="/orders">Xem đơn hàng</Link><Link className="wr-btn wr-btn--outline" to="/warranty">Tra cứu bảo hành</Link></div></div>}
        {items.length > 0 && <div className="wr-list">{items.map(item => <DeviceCard key={item.id} warranty={item} onRequest={setTarget} />)}</div>}
      </>}

      {tab === 'requests' && <>
        {requests.status === 'error' && <div className="wr-alert wr-alert--error" role="alert"><span>{requests.message}</span><button type="button" className="wr-link-button" onClick={loadRequests}>Thử lại</button></div>}
        {requests.status === 'loading' && !requests.items.length && <div className="wr-list" role="status" aria-label="Đang tải yêu cầu"><div className="wr-skeleton" /><div className="wr-skeleton" /></div>}
        {requests.status === 'ready' && !requests.items.length && <div className="wr-card wr-empty"><ClipboardList size={36} aria-hidden="true" /><h2>Bạn chưa gửi yêu cầu nào</h2><p>Khi thiết bị gặp sự cố, chọn thiết bị ở tab “Thiết bị & hạn bảo hành” rồi bấm “Yêu cầu bảo hành”.</p><button type="button" className="wr-btn" onClick={() => setTab('devices')}>Chọn thiết bị</button></div>}
        {requests.items.length > 0 && <div className="wr-list">{requests.items.map(item => <Link key={item.id} className="wr-card wr-request-row" to={`/customer/warranty/${item.id}`}>
          <div><strong>{item.productName}</strong><small>Mã {item.code} · {methodLabels[item.method]} · Gửi ngày {formatDate(item.createdAt)}{item.appointmentDate ? ` · Hẹn ${formatDate(item.appointmentDate)}` : ''}</small></div>
          <StatusBadge status={item.status} /></Link>)}</div>}
        {requests.pagination.totalPages > 1 && <nav className="wr-pager" aria-label="Phân trang yêu cầu"><button type="button" className="wr-btn wr-btn--outline wr-btn--sm" disabled={page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={14} aria-hidden="true" />Trước</button>
          <span>Trang {requests.pagination.page} / {requests.pagination.totalPages}</span><button type="button" className="wr-btn wr-btn--outline wr-btn--sm" disabled={page >= requests.pagination.totalPages} onClick={() => setPage(value => value + 1)}>Sau<ChevronRight size={14} aria-hidden="true" /></button></nav>}
      </>}
    </div>
    {target && <RepairRequestDialog warranty={target} onClose={() => setTarget(null)} onCreated={created} />}
  </section>;
}
