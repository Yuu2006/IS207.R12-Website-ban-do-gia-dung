import {
  Search,
  ShoppingCart,
  User,
  Menu,
  X,
  LogOut,
  Heart,
  Bell,
  ChevronDown,
  LayoutDashboard,
  ReceiptText,
  LogIn,
  UserPlus,
  KeyRound,
} from "lucide-react";

import { useContext, useEffect, useRef, useState } from "react";
import { OrderServiceContext } from "../context/OrderServiceContext.jsx";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useCustomerAuth } from "../context/CustomerAuthContext.jsx";
import { roleHome } from "../context/auth-context.js";
import { getNotifications } from "../services/notification-service.js";
import { categories as categoryApi } from "../services/catalog-service.js";
import { categoryPath } from '../utils/category-path.js';
import { groupCategories } from "../utils/category-groups.js";

const storefrontLinks = [
  ["/", "Trang chủ"],
  ["/products", "Sản phẩm"],
  ["/sale", "Mùa lễ hội"],
  ["/rentals", "Thuê đồ"],
  ["/compare", "So sánh"],
  ["/warranty", "Bảo hành"],
  ["/orders", "Đơn hàng"],
];

function activeStorefrontPath(pathname) {
  if (pathname === "/") return "/";
  if (pathname.startsWith("/products")) return "/products";
  if (pathname === "/sale" || pathname.startsWith("/sale/")) return "/sale";
  if (pathname === "/rentals" || pathname.startsWith("/rentals/")) return "/rentals";
  if (pathname === "/compare") return "/compare";
  if (pathname.startsWith("/warranty")) return "/warranty";
  if (pathname.startsWith("/orders") || pathname.startsWith("/account/orders")) return "/orders";
  return null;
}

// Khách hàng dùng khu /account/* (UI-ACC-02); khách vãng lai và nhân viên giữ đường dẫn cũ.
const customerLinks = { "/orders": "/account/orders" };

// Số sản phẩm trên icon giỏ: tải khi đổi trang/tài khoản và sau mỗi thay đổi giỏ (sự kiện hc:cart-updated).
function useCartCount(enabled) {
  const service = useContext(OrderServiceContext);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled || !service?.getCart) { setCount(0); return undefined; }
    let active = true;
    let controller = null;
    const refresh = () => {
      controller?.abort();
      controller = new AbortController();
      service.getCart({ signal: controller.signal })
        .then(cart => { if (active) setCount(cart.items.reduce((sum, item) => sum + item.quantity, 0)); })
        .catch(() => { /* Giữ số cũ khi API tạm lỗi. */ });
    };
    refresh();
    window.addEventListener("hc:cart-updated", refresh);
    window.addEventListener("focus", refresh);
    return () => { active = false; controller?.abort(); window.removeEventListener("hc:cart-updated", refresh); window.removeEventListener("focus", refresh); };
  }, [enabled, service]);
  return count;
}

// Header chung của storefront; đơn hàng và tài khoản dùng cùng phiên khách hàng.
export default function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useCustomerAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [megaOpen, setMegaOpen] = useState(false);
  const [catState, setCatState] = useState({ status: "idle", groups: [] });
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef(null);
  const activePath = activeStorefrontPath(location.pathname);
  const isCustomer = user?.role === "CUSTOMER";
  const cartCount = useCartCount(isCustomer);
  const linkFor = (path) => (isCustomer && customerLinks[path]) || path;
  const notificationsPath = isCustomer ? "/account/notifications" : "/notifications";

  useEffect(() => { setMenuOpen(false); setMegaOpen(false); setAccountOpen(false); setError(""); }, [location.pathname]);

  useEffect(() => {
    if (!accountOpen) return undefined;
    const onKey = (event) => { if (event.key === "Escape") setAccountOpen(false); };
    const onClick = (event) => { if (!accountRef.current?.contains(event.target)) setAccountOpen(false); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [accountOpen]);

  // Mega menu "Sản phẩm": tải danh mục một lần, ở lần rê chuột đầu tiên.
  useEffect(() => {
    if (!megaOpen || catState.status !== "idle") return;
    setCatState({ status: "loading", groups: [] });
    categoryApi.list()
      .then((rows) => setCatState({ status: "ready", groups: groupCategories(Array.isArray(rows) ? rows : []) }))
      .catch(() => setCatState({ status: "error", groups: [] }));
  }, [megaOpen, catState.status]);

  useEffect(() => {
    if (!megaOpen) return undefined;
    const onKey = (event) => { if (event.key === "Escape") setMegaOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [megaOpen]);

  useEffect(() => {
    if (!user?.id || user.status === "DISABLED") {
      setUnreadCount(0);
      return undefined;
    }
    let active = true;
    const refresh = async () => {
      try {
        const inbox = await getNotifications({ page: 1, pageSize: 1 });
        if (active) setUnreadCount(inbox.unreadCount);
      } catch { /* Keep the last known count when API is temporarily unavailable. */ }
    };
    const onRefresh = () => { void refresh(); };
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", onRefresh);
    window.addEventListener("hc:notifications-updated", onRefresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onRefresh);
      window.removeEventListener("hc:notifications-updated", onRefresh);
    };
  }, [user?.id]);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError("");
    // Rời khu /account/* trước khi phiên mất, để guard không chuyển sang trang đăng nhập.
    if (location.pathname.startsWith("/account")) navigate("/", { replace: true });
    try { await signOut(); navigate("/", { replace: true }); }
    catch (failure) { setError(failure.message || "Chưa thể đăng xuất. Hãy thử lại."); }
    finally { setSigningOut(false); }
  }

  const iconBtn = "relative inline-flex h-10 w-10 items-center justify-center rounded-full text-light-on-surface transition-colors duration-120 hover:bg-light-surface-low";
  return (
    <header onMouseLeave={() => setMegaOpen(false)} className="sticky top-0 z-50 border-b border-light-outline-variant bg-light-surface-lowest">
      <div className="mx-auto flex h-16 max-w-page items-center justify-between gap-gutter-sm px-gutter-md sm:gap-gutter-lg lg:px-page-margin">

        {/* LOGO + NAVIGATION */}
        <div className="flex items-center gap-gutter-md xl:gap-gutter-xl">
          <Link to="/" aria-label="HomeCare - Trang chủ" className="group flex shrink-0 items-center gap-gutter-sm">
            <img src="/logo-mark.svg" alt="" className="h-9 w-9 rounded-[9px] shadow-sm transition-transform duration-200 group-hover:scale-105" />
            <span className="hidden font-display text-[20px] font-bold leading-none tracking-[-0.03em] text-light-primary min-[400px]:inline">Home<span className="text-[#1D6FC2]">Care</span></span>
          </Link>

          <nav aria-label="Điều hướng chính" className="hidden items-center gap-gutter-md lg:flex xl:gap-gutter-xl">
            {storefrontLinks.map(([path, label]) => {
              const active = activePath === path;
              const isSale = path === "/sale";
              const saleClasses = isSale
                ? `hc-store-nav-link--sale ${active ? "is-active border-accent-sale text-accent-sale" : "border-transparent text-accent-sale hover:border-accent-sale hover:text-accent-sale"}`
                : active
                  ? "is-active border-light-primary text-light-on-surface"
                  : "border-transparent text-light-on-surface-variant hover:border-light-primary hover:text-light-primary";
              return <Link
                key={path}
                to={linkFor(path)}
                aria-current={active ? "page" : undefined}
                aria-haspopup={path === "/products" ? "true" : undefined}
                aria-expanded={path === "/products" ? megaOpen : undefined}
                onMouseEnter={() => setMegaOpen(path === "/products")}
                onFocus={() => setMegaOpen(path === "/products")}
                className={"hc-store-nav-link shrink-0 whitespace-nowrap border-b-2 py-gutter-xs text-label-lg uppercase tracking-wide transition-colors " + saleClasses}
              >{label}</Link>;
            })}
          </nav>
        </div>

        {/* ACTIONS */}
        <div onMouseEnter={() => setMegaOpen(false)} className="flex items-center gap-gutter-xs">
          {/* Màn hẹp (<640px) không đủ chỗ cho 6 icon; tìm kiếm vẫn vào được qua mục Sản phẩm trong menu. */}
          <Link to="/products" aria-label="Tìm kiếm sản phẩm" title="Tìm kiếm" className={iconBtn.replace("inline-flex", "hidden sm:inline-flex")}>
            <Search size={20} />
          </Link>

          {/* Wishlist (CUS-11) is customer-only; guests are sent to login by the route guard. Staff accounts have no wishlist. */}
          {(!user || isCustomer) && <Link
            to="/account/wishlist"
            aria-label="Sản phẩm yêu thích"
            title="Sản phẩm yêu thích"
            aria-current={location.pathname === "/account/wishlist" ? "page" : undefined}
            className={iconBtn}
          >
            <Heart size={20} />
          </Link>}

          {user && user.status !== "DISABLED" && <Link
            to={notificationsPath}
            aria-label={unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : "Thông báo"}
            title="Thông báo"
            aria-current={location.pathname === notificationsPath ? "page" : undefined}
            className={iconBtn}
          >
            <Bell size={20} />
            {unreadCount > 0 && <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-sale px-gutter-xs text-label-sm tabular-nums text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
          </Link>}

          <div ref={accountRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              aria-controls="storefront-account-menu"
              aria-label={user ? `Tài khoản của ${user.fullName || "tôi"}` : "Tài khoản"}
              onClick={() => setAccountOpen((open) => !open)}
              className={iconBtn + (user ? " sm:w-auto sm:gap-gutter-xs sm:px-gutter-sm" : "") + " focus-visible:outline-2 focus-visible:outline-light-primary"}
            >
              <User size={20} />
              {user && <span className="hidden max-w-28 truncate text-label-md xl:inline">{user.fullName || "Tài khoản"}</span>}
              {user && <ChevronDown size={14} aria-hidden="true" className={"hidden transition-transform sm:inline " + (accountOpen ? "rotate-180" : "")} />}
            </button>
            {accountOpen && <div id="storefront-account-menu" role="menu" aria-label="Tài khoản" className="hc-menu-pop absolute right-0 top-full z-50 mt-gutter-xs w-64 rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-gutter-xs shadow-lg">
              {isCustomer ? <>
                <div className="border-b border-light-outline-variant px-gutter-sm py-gutter-sm">
                  <p className="truncate text-title-sm text-light-on-surface">{user.fullName || "Khách hàng"}</p>
                  <p className="truncate text-body-sm text-light-on-surface-variant">{user.email}</p>
                </div>
                {[["/account", "Tài khoản", LayoutDashboard], ["/account/orders", "Đơn hàng", ReceiptText], ["/account/wishlist", "Yêu thích", Heart]].map(([to, label, Icon]) => <Link key={to} to={to} role="menuitem" onClick={() => setAccountOpen(false)} className="flex items-center gap-gutter-sm rounded-md px-gutter-sm py-gutter-sm text-body-md text-light-on-surface hover:bg-light-surface-low hover:text-light-primary focus-visible:outline-2 focus-visible:outline-light-primary"><Icon size={16} aria-hidden="true" />{label}</Link>)}
                <button type="button" role="menuitem" disabled={signingOut} onClick={handleSignOut} className="flex w-full items-center gap-gutter-sm rounded-md px-gutter-sm py-gutter-sm text-left text-body-md text-light-on-surface hover:bg-light-surface-low hover:text-accent-sale focus-visible:outline-2 focus-visible:outline-light-primary disabled:opacity-50"><LogOut size={16} aria-hidden="true" />{signingOut ? "Đang đăng xuất…" : "Đăng xuất"}</button>
              </> : user ? <>
                <div className="border-b border-light-outline-variant px-gutter-sm py-gutter-sm">
                  <p className="truncate text-title-sm text-light-on-surface">{user.fullName || "Nhân viên"}</p>
                  <p className="truncate text-body-sm text-light-on-surface-variant">{user.email}</p>
                </div>
                {user.status !== "DISABLED" && <Link to={roleHome[user.role] || "/profile"} role="menuitem" onClick={() => setAccountOpen(false)} className="flex items-center gap-gutter-sm rounded-md px-gutter-sm py-gutter-sm text-body-md text-light-on-surface hover:bg-light-surface-low hover:text-light-primary focus-visible:outline-2 focus-visible:outline-light-primary"><LayoutDashboard size={16} aria-hidden="true" />Không gian làm việc</Link>}
                <Link to="/profile" role="menuitem" onClick={() => setAccountOpen(false)} className="flex items-center gap-gutter-sm rounded-md px-gutter-sm py-gutter-sm text-body-md text-light-on-surface hover:bg-light-surface-low hover:text-light-primary focus-visible:outline-2 focus-visible:outline-light-primary"><User size={16} aria-hidden="true" />Hồ sơ cá nhân</Link>
                <button type="button" role="menuitem" disabled={signingOut} onClick={handleSignOut} className="flex w-full items-center gap-gutter-sm rounded-md px-gutter-sm py-gutter-sm text-left text-body-md text-light-on-surface hover:bg-light-surface-low hover:text-accent-sale focus-visible:outline-2 focus-visible:outline-light-primary disabled:opacity-50"><LogOut size={16} aria-hidden="true" />{signingOut ? "Đang đăng xuất…" : "Đăng xuất"}</button>
              </> : <>
                <div className="border-b border-light-outline-variant px-gutter-sm py-gutter-sm">
                  <p className="text-title-sm text-light-on-surface">Tài khoản HomeCare</p>
                  <p className="text-body-sm text-light-on-surface-variant">Đăng nhập để theo dõi đơn và bảo hành.</p>
                </div>
                <Link to="/login" state={{ backgroundLocation: location }} role="menuitem" onClick={() => setAccountOpen(false)} className="flex items-center gap-gutter-sm rounded-md px-gutter-sm py-gutter-sm text-body-md text-light-on-surface hover:bg-light-surface-low hover:text-light-primary focus-visible:outline-2 focus-visible:outline-light-primary"><LogIn size={16} aria-hidden="true" />Đăng nhập</Link>
                <Link to="/register" state={{ backgroundLocation: location }} role="menuitem" onClick={() => setAccountOpen(false)} className="flex items-center gap-gutter-sm rounded-md px-gutter-sm py-gutter-sm text-body-md text-light-on-surface hover:bg-light-surface-low hover:text-light-primary focus-visible:outline-2 focus-visible:outline-light-primary"><UserPlus size={16} aria-hidden="true" />Đăng ký tài khoản</Link>
                <Link to="/forgot-password" state={{ backgroundLocation: location }} role="menuitem" onClick={() => setAccountOpen(false)} className="flex items-center gap-gutter-sm rounded-md px-gutter-sm py-gutter-sm text-body-md text-light-on-surface hover:bg-light-surface-low hover:text-light-primary focus-visible:outline-2 focus-visible:outline-light-primary"><KeyRound size={16} aria-hidden="true" />Quên mật khẩu</Link>
              </>}
            </div>}
          </div>

          <Link
            to="/cart"
            aria-label={cartCount > 0 ? `Giỏ hàng (${cartCount} sản phẩm)` : "Giỏ hàng"}
            title="Mở giỏ hàng"
            aria-current={location.pathname === "/cart" ? "page" : undefined}
            className={iconBtn}
          >
            <ShoppingCart size={20} />
            {cartCount > 0 && <span aria-hidden="true" className="absolute right-0.5 top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-light-primary px-gutter-xs text-label-sm tabular-nums text-light-on-primary">{cartCount > 99 ? "99+" : cartCount}</span>}
          </Link>

          {user && !isCustomer && <button type="button" aria-label="Đăng xuất" title="Đăng xuất" disabled={signingOut} onClick={handleSignOut} className={iconBtn + " hidden disabled:opacity-50 sm:inline-flex"}><LogOut size={20} /></button>}

          <button
            type="button"
            aria-label={menuOpen ? "Đóng menu" : "Mở menu"}
            aria-expanded={menuOpen}
            aria-controls="storefront-mobile-nav"
            onClick={() => setMenuOpen(!menuOpen)}
            className={iconBtn + " lg:hidden"}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
      {megaOpen && <div role="region" aria-label="Danh mục sản phẩm" className="absolute inset-x-0 top-full hidden border-b border-light-outline-variant bg-light-surface-lowest shadow-lg lg:block">
        <div className="mx-auto max-h-[70vh] max-w-page overflow-y-auto px-gutter-md py-gutter-lg lg:px-page-margin">
          {catState.status === "ready" ? <>
            {catState.groups.map((group) => (
              <section key={group.id} className="mb-gutter-lg last:mb-0">
                <h3 className="mb-gutter-sm text-title-sm text-light-on-surface">{group.name}</h3>
                <div className="flex flex-wrap gap-gutter-sm">
                  {group.items.map((item) => <Link key={item.id} to={categoryPath(item)} className="rounded-md border border-light-outline-variant bg-light-surface-lowest px-gutter-md py-gutter-xs text-body-md text-light-on-surface transition-colors duration-120 hover:border-light-primary hover:bg-light-primary hover:text-light-on-primary">{item.name}</Link>)}
                </div>
              </section>
            ))}
            <Link to="/products" className="mt-gutter-md inline-block text-label-lg text-light-primary hover:underline">Xem tất cả sản phẩm</Link>
          </> : <p role="status" className="py-gutter-md text-body-md text-light-on-surface-variant">{catState.status === "error" ? "Không tải được danh mục. " : "Đang tải danh mục…"}{catState.status === "error" && <Link to="/products" className="text-light-primary underline">Xem tất cả sản phẩm</Link>}</p>}
        </div>
      </div>}
      {menuOpen && <nav id="storefront-mobile-nav" aria-label="Điều hướng trên điện thoại" className="grid gap-gutter-xs border-t border-light-outline-variant bg-light-surface-lowest px-gutter-md py-gutter-sm lg:hidden">
        {storefrontLinks.map(([path, label]) => {
          const active = activePath === path;
          const isSale = path === "/sale";
          const mobileTone = isSale
            ? `hc-store-mobile-link--sale ${active ? "is-active border-l-2 border-accent-sale text-accent-sale" : "text-accent-sale"}`
            : active
              ? "is-active text-light-primary"
              : "text-light-on-surface-variant";
          return <Link key={path} to={linkFor(path)} aria-current={active ? "page" : undefined} onClick={() => setMenuOpen(false)} className={`hc-store-mobile-link px-gutter-md py-gutter-md text-label-lg uppercase tracking-wide ${mobileTone}`}>{label}</Link>;
        })}
        {isCustomer && <Link to="/account" aria-current={location.pathname === "/account" ? "page" : undefined} onClick={() => setMenuOpen(false)} className={`hc-store-mobile-link px-gutter-md py-gutter-md text-label-lg uppercase tracking-wide ${location.pathname.startsWith("/account") ? "is-active text-light-primary" : "text-light-on-surface-variant"}`}>Tài khoản</Link>}
        {user && <Link to={notificationsPath} aria-current={location.pathname === notificationsPath ? "page" : undefined} onClick={() => setMenuOpen(false)} className={`hc-store-mobile-link flex items-center justify-between px-gutter-md py-gutter-md text-label-lg uppercase tracking-wide ${location.pathname === notificationsPath ? "is-active text-light-primary" : "text-light-on-surface-variant"}`}><span>Thông báo</span>{unreadCount > 0 && <span className="rounded-full bg-accent-sale px-gutter-sm text-label-sm text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}</Link>}
        {user && <button type="button" disabled={signingOut} onClick={handleSignOut} className="flex items-center gap-gutter-sm px-gutter-md py-gutter-md text-left text-label-lg uppercase tracking-wide text-light-on-surface-variant disabled:opacity-50"><LogOut size={16} />{signingOut ? "Đang đăng xuất…" : "Đăng xuất"}</button>}
      </nav>}
      {error && <p role="alert" className="mx-auto max-w-page px-gutter-md py-gutter-sm text-body-md text-accent-sale">{error}</p>}
    </header>
  );
}
