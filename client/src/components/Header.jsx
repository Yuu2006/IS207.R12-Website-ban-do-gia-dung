import {
  Search,
  ShoppingCart,
  User,
  Menu,
  X,
  LogOut,
  Heart,
  Bell,
} from "lucide-react";

import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useCustomerAuth } from "../context/CustomerAuthContext.jsx";
import { roleHome } from "../context/auth-context.js";
import { getNotifications } from "../services/notification-service.js";
import { categories as categoryApi } from "../services/catalog-service.js";
import { groupCategories } from "../utils/category-groups.js";

const storefrontLinks = [
  ["/", "Trang chủ"],
  ["/products", "Sản phẩm"],
  ["/rentals", "Thuê đồ"],
  ["/compare", "So sánh"],
  ["/warranty", "Bảo hành"],
  ["/orders", "Đơn hàng"],
];

function activeStorefrontPath(pathname) {
  if (pathname === "/") return "/";
  if (pathname.startsWith("/products")) return "/products";
  if (pathname === "/rentals" || pathname.startsWith("/rentals/")) return "/rentals";
  if (pathname === "/compare") return "/compare";
  if (pathname.startsWith("/warranty")) return "/warranty";
  if (pathname.startsWith("/orders")) return "/orders";
  return null;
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
  const activePath = activeStorefrontPath(location.pathname);

  useEffect(() => { setMenuOpen(false); setMegaOpen(false); setError(""); }, [location.pathname]);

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
    if (!user?.id) {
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
    try { await signOut(); navigate("/", { replace: true }); }
    catch (failure) { setError(failure.message || "Chưa thể đăng xuất. Hãy thử lại."); }
    finally { setSigningOut(false); }
  }

  const iconBtn = "relative inline-flex h-10 w-10 items-center justify-center rounded-full text-light-on-surface transition-colors duration-120 hover:bg-light-surface-low";
  return (
    <header onMouseLeave={() => setMegaOpen(false)} className="sticky top-0 z-50 border-b border-light-outline-variant bg-light-surface-lowest">
      <div className="mx-auto flex h-16 max-w-page items-center justify-between gap-gutter-lg px-gutter-md lg:px-page-margin">

        {/* LOGO + NAVIGATION */}
        <div className="flex items-center gap-gutter-xl">
          <Link to="/" aria-label="HomeCare - Trang chủ" className="flex shrink-0 items-center gap-gutter-sm">
            <img src="/logo-mark.svg" alt="" className="h-9 w-9" />
            <span className="font-display text-title-lg tracking-tight text-light-primary">HomeCare</span>
          </Link>

          <nav aria-label="Điều hướng chính" className="hidden items-center gap-gutter-xl lg:flex">
            {storefrontLinks.map(([path, label]) => {
              const active = activePath === path;
              return <Link
                key={path}
                to={path}
                aria-current={active ? "page" : undefined}
                aria-haspopup={path === "/products" ? "true" : undefined}
                aria-expanded={path === "/products" ? megaOpen : undefined}
                onMouseEnter={() => setMegaOpen(path === "/products")}
                onFocus={() => setMegaOpen(path === "/products")}
                className={"hc-store-nav-link shrink-0 whitespace-nowrap border-b-2 py-gutter-xs text-label-lg uppercase tracking-wide transition-colors " + (active ? "is-active border-light-primary text-light-on-surface" : "border-transparent text-light-on-surface-variant hover:border-light-primary hover:text-light-primary")}
              >{label}</Link>;
            })}
          </nav>
        </div>

        {/* ACTIONS */}
        <div onMouseEnter={() => setMegaOpen(false)} className="flex items-center gap-gutter-xs">
          <Link to="/products" aria-label="Tìm kiếm sản phẩm" title="Tìm kiếm" className={iconBtn}>
            <Search size={20} />
          </Link>

          {/* Wishlist (CUS-11) is customer-only; guests are sent to login by the route guard. Staff accounts have no wishlist. */}
          {(!user || user.role === "CUSTOMER") && <Link
            to="/wishlist"
            aria-label="Sản phẩm yêu thích"
            title="Sản phẩm yêu thích"
            aria-current={location.pathname === "/wishlist" ? "page" : undefined}
            className={iconBtn}
          >
            <Heart size={20} />
          </Link>}

          {user && <Link
            to="/notifications"
            aria-label={unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : "Thông báo"}
            title="Thông báo"
            aria-current={location.pathname === "/notifications" ? "page" : undefined}
            className={iconBtn}
          >
            <Bell size={20} />
            {unreadCount > 0 && <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-sale px-gutter-xs text-label-sm tabular-nums text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
          </Link>}

          <Link
            to={user ? roleHome[user.role] || "/profile" : "/login"}
            aria-label={user ? `Không gian của ${user.fullName || "tôi"}` : "Đăng nhập"}
            className={iconBtn + (user ? " w-auto gap-gutter-sm px-gutter-sm" : "")}
          >
            <User size={20} />
            {user && <span className="hidden max-w-28 truncate text-label-md lg:inline">{user.fullName || "Tài khoản"}</span>}
          </Link>

          <Link
            to="/cart"
            aria-label="Giỏ hàng"
            title="Mở giỏ hàng"
            aria-current={location.pathname === "/cart" ? "page" : undefined}
            className={iconBtn}
          >
            <ShoppingCart size={20} />
          </Link>

          {user && <button type="button" aria-label="Đăng xuất" title="Đăng xuất" disabled={signingOut} onClick={handleSignOut} className={iconBtn + " hidden disabled:opacity-50 sm:inline-flex"}><LogOut size={20} /></button>}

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
                  {group.items.map((item) => <Link key={item.id} to={`/products?category=${item.id}`} className="rounded-md border border-light-outline-variant bg-light-surface-lowest px-gutter-md py-gutter-xs text-body-md text-light-on-surface transition-colors duration-120 hover:border-light-primary hover:bg-light-primary hover:text-light-on-primary">{item.name}</Link>)}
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
          return <Link key={path} to={path} aria-current={active ? "page" : undefined} onClick={() => setMenuOpen(false)} className={`hc-store-mobile-link px-gutter-md py-gutter-md text-label-lg uppercase tracking-wide ${active ? "is-active text-light-primary" : "text-light-on-surface-variant"}`}>{label}</Link>;
        })}
        {user && <Link to="/notifications" aria-current={location.pathname === "/notifications" ? "page" : undefined} onClick={() => setMenuOpen(false)} className={`hc-store-mobile-link flex items-center justify-between px-gutter-md py-gutter-md text-label-lg uppercase tracking-wide ${location.pathname === "/notifications" ? "is-active text-light-primary" : "text-light-on-surface-variant"}`}><span>Thông báo</span>{unreadCount > 0 && <span className="rounded-full bg-accent-sale px-gutter-sm text-label-sm text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}</Link>}
        {user && <button type="button" disabled={signingOut} onClick={handleSignOut} className="flex items-center gap-gutter-sm px-gutter-md py-gutter-md text-left text-label-lg uppercase tracking-wide text-light-on-surface-variant disabled:opacity-50"><LogOut size={16} />{signingOut ? "Đang đăng xuất…" : "Đăng xuất"}</button>}
      </nav>}
      {error && <p role="alert" className="mx-auto max-w-page px-gutter-md py-gutter-sm text-body-md text-accent-sale">{error}</p>}
    </header>
  );
}
