import { Bell, CalendarClock, Heart, LayoutDashboard, MapPin, PackageCheck, ReceiptText, Ruler, ShieldCheck, UserRound } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { API_URL } from '../../services/http-client.js';

const assetUrl = value => (!value || /^https?:\/\//i.test(value) ? value : `${API_URL}${value.startsWith('/') ? '' : '/'}${value}`);

// Nguồn duy nhất cho menu khu tài khoản khách (UI-ACC-01); route nằm trong AppRoutes.
export const accountMenu = [
  { to: '/account', label: 'Tổng quan', icon: LayoutDashboard, end: true },
  { to: '/account/profile', label: 'Hồ sơ', icon: UserRound },
  { to: '/account/fitcheck', label: 'Hồ sơ FitCheck', icon: Ruler },
  { to: '/account/addresses', label: 'Địa chỉ', icon: MapPin },
  { to: '/account/orders', label: 'Đơn hàng', icon: ReceiptText },
  { to: '/account/wishlist', label: 'Yêu thích', icon: Heart },
  { to: '/account/warranty', label: 'Bảo hành', icon: ShieldCheck },
  { to: '/account/rentals', label: 'Đơn thuê', icon: CalendarClock },
  { to: '/account/devices', label: 'Thiết bị của tôi', icon: PackageCheck },
  { to: '/account/notifications', label: 'Thông báo', icon: Bell },
];

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return (parts.length ? parts.slice(-2).map(part => part[0]).join('') : 'KH').toUpperCase();
}

// variant="sidebar": cột trái desktop; variant="tabs": thanh tab cuộn ngang trên mobile.
export default function AccountNav({ user, variant = 'sidebar' }) {
  if (variant === 'tabs') {
    return <nav aria-label="Tài khoản" className="acc-tabs -mx-gutter-md flex gap-gutter-xs overflow-x-auto border-b border-light-outline-variant px-gutter-md">
      {accountMenu.map(({ to, label, icon: Icon, end }) => <NavLink
        key={to}
        to={to}
        end={end}
        className={({ isActive }) => `flex shrink-0 items-center gap-gutter-xs border-b-2 px-gutter-sm py-gutter-sm text-label-lg whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-light-primary ${isActive ? 'border-light-primary text-light-primary' : 'border-transparent text-light-on-surface-variant hover:text-light-primary'}`}
      ><Icon size={16} aria-hidden="true" />{label}</NavLink>)}
    </nav>;
  }

  return <div className="rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-gutter-md">
    <div className="flex items-center gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
      {user?.avatarUrl
        ? <img src={assetUrl(user.avatarUrl)} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
        : <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-light-primary font-display text-title-md text-light-on-primary">{initials(user?.fullName)}</span>}
      <div className="min-w-0">
        <p className="truncate text-title-sm text-light-on-surface" title={user?.fullName}>{user?.fullName || 'Khách hàng'}</p>
        <p className="truncate text-body-sm text-light-on-surface-variant" title={user?.email}>{user?.email}</p>
      </div>
    </div>
    <nav aria-label="Tài khoản" className="mt-gutter-sm grid gap-gutter-xs">
      {accountMenu.map(({ to, label, icon: Icon, end }) => <NavLink
        key={to}
        to={to}
        end={end}
        className={({ isActive }) => `relative flex items-center gap-gutter-sm rounded-md py-gutter-sm pl-gutter-md pr-gutter-sm text-body-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary ${isActive ? 'bg-light-surface-low font-semibold text-light-primary before:absolute before:inset-y-1 before:left-0 before:w-[3px] before:rounded-full before:bg-light-primary' : 'text-light-on-surface-variant hover:bg-light-surface-low hover:text-light-primary'}`}
      ><Icon size={18} aria-hidden="true" /><span className="truncate">{label}</span></NavLink>)}
    </nav>
  </div>;
}
