import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Bell, Boxes, ChevronDown, CalendarClock, ChartColumn, ClipboardList, CreditCard, FileClock, Heart, History, House, LayoutDashboard, LogOut, MapPin, Menu, MessageCircleQuestion, Package, PackageCheck, Percent, ReceiptText, Ruler, ShieldCheck, Store, Ticket, Undo2, UserRound, Users, Warehouse, Wrench, X } from 'lucide-react';
import Header from '../components/Header.jsx';
import { RouteTransition } from '../routes/route-transition.jsx';
import { roleLabels, useAuth } from '../context/auth-context.js';
import { getNotifications } from '../services/notification-service.js';

// Nguồn duy nhất cho menu và quyền xem tab; ProtectedRoute trong AppRoutes dùng cùng danh sách vai trò.
export const workspaceMenus = {
  CUSTOMER: [['/customer', 'Tổng quan'], ['/customer/decision-tools', 'Không gian & thiết bị'], ['/customer/devices', 'Thiết bị của tôi'], ['/account/warranty', 'Bảo hành'], ['/profile', 'Hồ sơ của tôi'], ['/addresses', 'Địa chỉ nhận hàng'], ['/wishlist', 'Sản phẩm yêu thích'], ['/orders', 'Đơn hàng của tôi'], ['/account/rentals', 'Đơn thuê'], ['/checkout', 'Thanh toán'], ['/notifications', 'Thông báo']],
  ADMIN: [['/admin', 'Tổng quan'], ['/admin/fit-rules', 'Quy tắc FitCheck'], ['/admin/care-rules', 'Chu kỳ bảo trì'], ['/admin/chatbot-faqs', 'FAQ chatbot'], ['/admin/products', 'Catalog sản phẩm'], ['/admin/rental-configs', 'Cấu hình cho thuê'], ['/warehouse/inventory', 'Tồn kho'], ['/warehouse/history', 'Nhật ký kho'], ['/admin/users', 'Người dùng'], ['/admin/promotions', 'Khuyến mãi'], ['/admin/vouchers', 'Voucher'], ['/admin/reviews', 'Đánh giá'], ['/admin/reports', 'Báo cáo'], ['/admin/audit-logs', 'Nhật ký hoạt động'], ['/sales/orders', 'Xử lý đơn hàng'], ['/sales/rentals', 'Đơn thuê'], ['/sales/returns', 'Trả hàng / hoàn tiền'], ['/admin/warranty', 'Bảo hành'], ['/profile', 'Hồ sơ của tôi'], ['/notifications', 'Thông báo']],
  SALES: [['/sales', 'Tổng quan'], ['/sales/orders', 'Xử lý đơn hàng'], ['/sales/rentals', 'Đơn thuê'], ['/sales/returns', 'Trả hàng / hoàn tiền'], ['/sales/warranty', 'Bảo hành'], ['/profile', 'Hồ sơ của tôi'], ['/notifications', 'Thông báo']],
  WAREHOUSE: [['/warehouse', 'Tổng quan'], ['/warehouse/inventory', 'Tồn kho'], ['/warehouse/history', 'Nhật ký kho'], ['/warehouse/rentals', 'Giao & thu hồi thuê'], ['/warehouse/returns', 'Nhận hàng trả'], ['/warehouse/warranty', 'Đổi máy bảo hành'], ['/profile', 'Hồ sơ của tôi'], ['/notifications', 'Thông báo']],
  TECHNICIAN: [['/technician', 'Việc của tôi'], ['/profile', 'Hồ sơ của tôi'], ['/notifications', 'Thông báo']],
};

const roleIcons = { CUSTOMER: UserRound, ADMIN: ShieldCheck, SALES: Store, WAREHOUSE: Warehouse, TECHNICIAN: Wrench };
export const pathIcons = { '/customer/decision-tools': House, '/customer/devices': PackageCheck, '/account/rentals': CalendarClock, '/admin/care-rules': CalendarClock, '/admin/rental-configs': CalendarClock, '/admin/chatbot-faqs': MessageCircleQuestion, '/admin/fit-rules': Ruler, '/customer': LayoutDashboard, '/admin': LayoutDashboard, '/sales': LayoutDashboard, '/warehouse': LayoutDashboard, '/admin/products': Package, '/warehouse/inventory': Boxes, '/warehouse/history': History, '/warehouse/rentals': PackageCheck, '/warehouse/returns': Undo2, '/admin/users': Users, '/admin/promotions': Percent, '/admin/vouchers': Ticket, '/admin/reviews': MessageCircleQuestion, '/admin/reports': ChartColumn, '/admin/audit-logs': FileClock, '/notifications': Bell, '/profile': UserRound, '/addresses': MapPin, '/wishlist': Heart, '/orders': ReceiptText, '/checkout': CreditCard, '/sales/orders': ClipboardList, '/sales/rentals': CalendarClock, '/sales/returns': Undo2, '/account/warranty': ShieldCheck, '/admin/warranty': ShieldCheck, '/sales/warranty': ShieldCheck, '/warehouse/warranty': ShieldCheck, '/technician': Wrench };
const overviewPaths = ['/customer', '/admin', '/sales', '/warehouse', '/technician'];

// Menu quá dài thì gom thành các mục thu gọn được (chỉ để hiển thị; quyền vẫn theo workspaceMenus). Đường dẫn ngoài nhóm hiện riêng.
const staffMenuGroups = {
  ADMIN: [
    { key: 'sales', title: 'Bán hàng', paths: ['/sales/orders', '/sales/rentals', '/sales/returns', '/admin/warranty'] },
    { key: 'catalog', title: 'Sản phẩm & kho', paths: ['/admin/products', '/admin/rental-configs', '/warehouse/inventory', '/warehouse/history', '/admin/promotions', '/admin/vouchers'] },
    { key: 'advice', title: 'Tư vấn & nội dung', paths: ['/admin/fit-rules', '/admin/care-rules', '/admin/chatbot-faqs', '/admin/reviews'] },
    { key: 'system', title: 'Hệ thống', paths: ['/admin/users', '/admin/reports', '/admin/audit-logs'] },
  ],
};
const onPath = (pathname, path) => pathname === path || pathname.startsWith(`${path}/`);
const loadOpenGroups = role => { try { return JSON.parse(window.localStorage.getItem(`hc.nav.${role}`)) || []; } catch { return []; } };

function getWorkspaceTitle(pathname, role) {
  const menu = workspaceMenus[role] || [];
  const match = menu.find(([path]) => path === pathname)
    || [...menu].sort((a, b) => b[0].length - a[0].length).find(([path]) => pathname.startsWith(path + '/'));
  return match?.[1] || 'Không gian làm việc';
}

// Shell dùng chung cho bốn vai trò; nhân viên không dùng thanh điều hướng cửa hàng, chỉ menu được phép.
export default function AppShell() {
  const { user, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [openGroups, setOpenGroups] = useState(() => loadOpenGroups(user.role));
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const staff = user.role !== 'CUSTOMER';
  const isLockedStaff = staff && user.status === 'DISABLED';
  const RoleIcon = roleIcons[user.role];

  useEffect(() => { setOpen(false); }, [pathname]);
  // Chỉ một mục mở một lúc (kiểu accordion) để menu luôn vừa màn hình; vào trang nào thì mục chứa trang đó tự mở.
  useEffect(() => {
    const active = (staffMenuGroups[user.role] || []).find(group => group.paths.some(path => onPath(pathname, path)));
    if (active) setOpenGroups(current => (current.includes(active.key) ? current : [active.key]));
  }, [pathname, user.role]);
  useEffect(() => { try { window.localStorage.setItem(`hc.nav.${user.role}`, JSON.stringify(openGroups)); } catch { /* Bỏ qua khi trình duyệt chặn localStorage. */ } }, [openGroups, user.role]);
  useEffect(() => {
    if (isLockedStaff) { setUnreadCount(0); return undefined; }
    let active = true;
    const refresh = async () => {
      try {
        const inbox = await getNotifications({ page: 1, pageSize: 1 });
        if (active) setUnreadCount(inbox.unreadCount);
      } catch { /* Keep the last known count during a transient API failure. */ }
    };
    const onFocus = () => { void refresh(); };
    const onUpdated = () => { void refresh(); };
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('focus', onFocus);
    window.addEventListener('hc:notifications-updated', onUpdated);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', onFocus); window.removeEventListener('hc:notifications-updated', onUpdated); };
  }, [user.id, isLockedStaff]);

  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    try { await signOut(); navigate('/login', { replace: true }); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const menu = isLockedStaff
    ? [['/profile', 'Hồ sơ của tôi'], ['/', 'Trang cửa hàng']]
    : (workspaceMenus[user.role] || []);
  const groups = staff && !isLockedStaff ? staffMenuGroups[user.role] : null;
  const renderLink = ([path, title]) => { const Icon = staff && (path === '/' ? Store : pathIcons[path]); return <NavLink key={path} end={path === '/' || overviewPaths.includes(path)} to={path}>{Icon && <Icon size={20} aria-hidden="true" />}<span>{title}</span>{path === '/notifications' && unreadCount > 0 && <span className="hc-notification-count" aria-label={`${unreadCount} chưa đọc`}>{unreadCount > 99 ? '99+' : unreadCount}</span>}</NavLink>; };
  const toggleGroup = key => setOpenGroups(current => (current.includes(key) ? [] : [key]));
  const groupedPaths = new Set((groups || []).flatMap(group => group.paths));
  const nav = <nav id="hc-side-nav" aria-label={`Menu ${roleLabels[user.role]}`}>{groups
    ? <>{menu.filter(([path]) => overviewPaths.includes(path)).map(renderLink)}
      {groups.map(group => { const expanded = openGroups.includes(group.key); const items = menu.filter(([path]) => group.paths.includes(path)); return <div className="ad-nav-group" key={group.key}>
        <button type="button" className="ad-nav-group-head" aria-expanded={expanded} aria-controls={`hc-nav-${group.key}`} onClick={() => toggleGroup(group.key)}><span>{group.title}</span><ChevronDown size={16} aria-hidden="true" /></button>
        <div className="ad-nav-group-items" id={`hc-nav-${group.key}`} hidden={!expanded}>{items.map(renderLink)}</div></div>; })}
      {menu.filter(([path]) => !groupedPaths.has(path) && !overviewPaths.includes(path)).map(renderLink)}</>
    : menu.map(renderLink)}</nav>;
  const logoutButton = <div className={staff ? 'ad-logout' : undefined}><button className="hc-logout" type="button" disabled={busy} onClick={handleLogout}><LogOut size={staff ? 20 : 17} aria-hidden="true" />{busy ? 'Đang đăng xuất…' : 'Đăng xuất'}</button></div>;
  // Dùng dashboard đầu tiên trong menu làm đích Home, không phụ thuộc export roleHome bên auth-context.
  const dashboardPath = isLockedStaff ? '/profile' : (workspaceMenus[user.role]?.[0]?.[0] || '/');

  return <div className={`hc-app${staff ? ' hc-app--staff' : ''}`}>{!staff && <Header />}<div className="hc-app-body">
    <aside className={`hc-sidebar${open ? ' is-open' : ''}`}>{staff
      ? <div className="ad-brand"><NavLink to={dashboardPath} className="ad-brand-link" aria-label="HomeCare - Trang tổng quan"><img src="/logo-mark.svg" alt="" /><span>HomeCare</span></NavLink><span className="ad-brand-role">{roleLabels[user.role]}</span>
        <button className="ad-menu-toggle" type="button" aria-expanded={open} aria-controls="hc-side-nav" aria-label={open ? 'Đóng menu' : 'Mở menu'} onClick={() => setOpen(current => !current)}>{open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}</button></div>
      : <div className="hc-role"><span className="hc-role-icon" aria-hidden="true"><RoleIcon size={22} /></span><span><small>KHÔNG GIAN LÀM VIỆC</small><strong>{roleLabels[user.role]}</strong></span></div>}
      {staff ? <div className="ad-side-body">{nav}{logoutButton}</div> : <>{nav}{logoutButton}</>}
      {error && <p className="hc-error" role="alert">{error}</p>}</aside>
    <main className="hc-main">{staff && <header className="ad-topbar">
      <div className="ad-topbar-heading">
        <span className="ad-topbar-kicker">HomeCare · {roleLabels[user.role]} / {getWorkspaceTitle(pathname, user.role)}</span>
      </div>
      <div className="ad-topbar-actions">
        {!isLockedStaff && <NavLink to="/notifications" className="ad-topbar-icon" aria-label={unreadCount > 0 ? `Thông báo, ${unreadCount} chưa đọc` : 'Thông báo'}><Bell size={19} />{unreadCount > 0 && <span className="ad-topbar-dot" />}</NavLink>}
        <div className="ad-user-chip"><span className="ad-user-avatar" aria-hidden="true">{RoleIcon && <RoleIcon size={17} strokeWidth={2.1} />}</span><span className="ad-user-meta"><strong>{user.fullName || user.name || roleLabels[user.role]}</strong></span></div>
      </div>
    </header>}{isLockedStaff && <p className="hc-error" role="status" style={{ marginBottom: 16 }}>Tài khoản nhân viên đang bị khóa quyền vận hành. Các chức năng quản trị đã bị ẩn — bạn chỉ có thể xem thông tin cá nhân và duyệt trang cửa hàng.</p>}<RouteTransition /></main>
  </div></div>;
}
