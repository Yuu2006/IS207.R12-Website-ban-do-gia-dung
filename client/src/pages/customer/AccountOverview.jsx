import { ArrowRight, Heart, House, PackageCheck, ReceiptText, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AccountSection, { AccountCard } from '../../components/account/AccountSection.jsx';
import { OrderStatusPill } from '../../components/account/StatusPill.jsx';
import { useAuth } from '../../context/auth-context.js';
import { useOrderService } from '../../context/OrderServiceContext.jsx';
import { careService } from '../../services/care-service.js';
import { money } from '../../services/order-ui-data.js';
import { getWishlist } from '../../services/wishlist-service.js';

const WARNING_DAYS = 60;
const dayMs = 24 * 60 * 60 * 1000;

// Thiết bị còn bảo hành nhưng hết hạn trong WARNING_DAYS ngày tới; chỉ tính khi ngày bắt đầu đã được xác nhận.
export function expiringDevices(devices, now = Date.now()) {
  return devices.flatMap(device => {
    if (!device.warrantyStartConfirmed || !device.warrantyStartDate || !device.warrantyMonths) return [];
    const end = new Date(`${String(device.warrantyStartDate).slice(0, 10)}T00:00:00Z`);
    end.setUTCMonth(end.getUTCMonth() + Number(device.warrantyMonths));
    const daysLeft = Math.ceil((end.getTime() - now) / dayMs);
    return daysLeft >= 0 && daysLeft <= WARNING_DAYS ? [{ ...device, warrantyEnd: end, daysLeft }] : [];
  }).sort((a, b) => a.daysLeft - b.daysLeft);
}

// Mỗi khối tự tải và tự báo lỗi; một API lỗi không làm trống cả trang.
function useBlock(load) {
  const [state, setState] = useState({ loading: true, data: null, error: null, attempt: 0 });
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    load(controller.signal)
      .then(data => { if (active) setState(current => ({ ...current, loading: false, data, error: null })); })
      .catch(error => { if (active) setState(current => ({ ...current, loading: false, error })); });
    return () => { active = false; controller.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.attempt]);
  return { ...state, retry: () => setState(current => ({ ...current, loading: true, attempt: current.attempt + 1 })) };
}

function BlockState({ block, children }) {
  if (block.loading && !block.data) return <p role="status" className="text-body-md text-light-on-surface-variant">Đang tải…</p>;
  if (block.error && !block.data) return <div role="alert" className="flex flex-wrap items-center gap-gutter-sm text-body-md text-accent-sale">
    <span>{block.error.message || 'Không tải được dữ liệu.'}</span>
    <button type="button" onClick={block.retry} className="rounded-md border border-light-outline-variant px-gutter-sm py-gutter-xs text-label-md text-light-on-surface hover:border-light-primary">Thử lại</button>
  </div>;
  return children;
}

export default function AccountOverview() {
  const { user } = useAuth();
  const service = useOrderService();
  const orders = useBlock(signal => service.listCustomerOrders({ page: 1, pageSize: 3, signal }));
  const wishlist = useBlock(signal => getWishlist({ signal }));
  const devices = useBlock(() => careService.listDevices({ status: 'ACTIVE', page: 1, pageSize: 50 }));
  const expiring = devices.data ? expiringDevices(devices.data.items || []) : [];

  const stat = (to, Icon, label, value, block) => <Link to={to} className="group flex items-center gap-gutter-md rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-gutter-lg transition-colors hover:border-light-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary">
    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-light-surface-low text-light-primary"><Icon size={20} /></span>
    <span className="min-w-0 flex-1"><span className="block text-body-sm text-light-on-surface-variant">{label}</span><span className="block font-display text-title-lg tabular-nums text-light-on-surface">{block.loading && !block.data ? '…' : block.error && !block.data ? '—' : value}</span></span>
    <ArrowRight size={18} aria-hidden="true" className="text-light-on-surface-variant transition-transform group-hover:translate-x-1 group-hover:text-light-primary" />
  </Link>;

  return <AccountSection eyebrow="Tài khoản" title={`Xin chào, ${user?.fullName || 'bạn'}`} description="Theo dõi đơn hàng, sản phẩm yêu thích và thiết bị của bạn ở một nơi.">
    <div className="grid gap-gutter-md sm:grid-cols-3">
      {stat('/account/orders', ReceiptText, 'Đơn hàng', orders.data?.pagination?.totalItems ?? 0, orders)}
      {stat('/account/wishlist', Heart, 'Sản phẩm yêu thích', Array.isArray(wishlist.data) ? wishlist.data.length : 0, wishlist)}
      {stat('/account/devices', PackageCheck, 'Thiết bị đang dùng', devices.data?.items?.length ?? 0, devices)}
    </div>

    <div className="mt-gutter-lg grid gap-gutter-lg xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <AccountCard as="section" aria-labelledby="recent-orders">
        <div className="mb-gutter-md flex items-center justify-between gap-gutter-sm">
          <h2 id="recent-orders" className="text-title-md text-light-on-surface">Đơn hàng gần đây</h2>
          <Link to="/account/orders" className="text-label-lg text-light-primary hover:underline">Xem tất cả</Link>
        </div>
        <BlockState block={orders}>
          {orders.data?.items?.length ? <ul className="divide-y divide-light-outline-variant">
            {orders.data.items.map(order => <li key={order.id}>
              <Link to={`/account/orders/${order.id}`} className="flex flex-wrap items-center gap-x-gutter-md gap-y-gutter-xs py-gutter-sm hover:text-light-primary">
                <span className="min-w-0 flex-1"><span className="block truncate text-title-sm">#{order.code}</span><span className="block text-body-sm text-light-on-surface-variant">{order.date} · {order.items.length} sản phẩm</span></span>
                <span className="text-title-sm tabular-nums">{money(order.totals.total)}</span>
                <OrderStatusPill status={order.status} />
              </Link>
            </li>)}
          </ul> : <p className="text-body-md text-light-on-surface-variant">Bạn chưa có đơn hàng. <Link to="/products" className="text-light-primary underline">Khám phá sản phẩm</Link></p>}
        </BlockState>
      </AccountCard>

      <AccountCard as="section" aria-labelledby="expiring-warranty">
        <h2 id="expiring-warranty" className="mb-gutter-md flex items-center gap-gutter-xs text-title-md text-light-on-surface"><ShieldAlert size={18} aria-hidden="true" className="text-light-primary" />Sắp hết bảo hành</h2>
        <BlockState block={devices}>
          {expiring.length ? <ul className="grid gap-gutter-sm">
            {expiring.slice(0, 4).map(device => <li key={device.id} className="flex items-start justify-between gap-gutter-sm">
              <span className="min-w-0"><span className="block line-clamp-2 text-title-sm text-light-on-surface">{device.productName}</span><span className="block text-body-sm text-light-on-surface-variant">Hết hạn {device.warrantyEnd.toLocaleDateString('vi-VN', { timeZone: 'UTC' })}</span></span>
              <span className="shrink-0 rounded-sm bg-status-pending px-gutter-sm py-[2px] text-label-md text-status-on-pending">Còn {device.daysLeft} ngày</span>
            </li>)}
          </ul> : <p className="text-body-md text-light-on-surface-variant">Không có thiết bị nào hết bảo hành trong {WARNING_DAYS} ngày tới.</p>}
        </BlockState>
        <Link to="/account/devices" className="mt-gutter-md inline-block text-label-lg text-light-primary hover:underline">Thiết bị của tôi</Link>
      </AccountCard>
    </div>

    <Link to="/customer/decision-tools" className="mt-gutter-lg flex items-center gap-gutter-md rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-gutter-lg hover:border-light-primary">
      <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-light-surface-low text-light-primary"><House size={20} /></span>
      <span className="min-w-0 flex-1"><span className="block text-title-sm text-light-on-surface">Không gian & thiết bị</span><span className="block text-body-sm text-light-on-surface-variant">Hồ sơ phòng, FitCheck và chi phí sở hữu để chọn mua phù hợp.</span></span>
      <ArrowRight size={18} aria-hidden="true" className="text-light-on-surface-variant" />
    </Link>
  </AccountSection>;
}
