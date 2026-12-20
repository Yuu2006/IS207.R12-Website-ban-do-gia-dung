import CategoryPage from '../pages/public/CategoryPage.jsx';
import { Routes, Route, Outlet, Navigate, Link, useLocation, useNavigationType } from 'react-router-dom';
import { useLayoutEffect, useRef, useState } from 'react';
import { RouteTransition, RouteTransitionContext } from './route-transition.jsx';
import Header from '../components/Header.jsx';
import Footer from '../components/Footer.jsx';
import ChatbotWidget from '../components/chatbot/ChatbotWidget.jsx';
import AuthOverlayLayout from '../layouts/AuthOverlayLayout.jsx';
import HomePage from '../pages/public/HomePage.jsx';
import ProductListPage from '../pages/public/ProductListPage.jsx';
import LiveCatalogProductPage from '../pages/public/LiveCatalogProductPage.jsx';
import ComparePage from '../pages/public/ComparePage.jsx';
import WarrantyPage from '../pages/public/WarrantyPage.jsx';
import LoginForm from '../pages/login-form/LoginForm.jsx';
import StaffLogin from '../pages/staff-login/StaffLogin.jsx';
import GuestRoute from './GuestRoute.jsx';
import OrderWorkspace from '../pages/customer/OrderWorkspace.jsx';
import ProfilePage from '../pages/customer/ProfilePage.jsx';
import AddressesPage from '../pages/customer/AddressesPage.jsx';
import DecisionToolsPage from '../pages/customer/DecisionToolsPage.jsx';
import FitRulesPreviewPage from '../pages/admin/FitRulesPreviewPage.jsx';
import CatalogAdminPage from '../pages/admin/CatalogAdminPage.jsx';
import StaffOverviewPage from '../pages/auth/StaffOverviewPage.jsx';
import PromotionAdminPage from '../pages/admin/PromotionAdminPage.jsx';
import VoucherAdminPage from '../pages/admin/VoucherAdminPage.jsx';
import UserAdminPage from '../pages/admin/UserAdminPage.jsx';
import ReportAdminPage from '../pages/admin/ReportAdminPage.jsx';
import CareRulesPage from '../pages/admin/CareRulesPage.jsx';
import ChatbotFaqPage from '../pages/admin/ChatbotFaqPage.jsx';
import MyDevicesPage from '../pages/customer/MyDevicesPage.jsx';
import ReturnManagementPage from '../pages/sales/ReturnManagementPage.jsx';
import InventoryPage from '../pages/warehouse/InventoryPage.jsx';
import InventoryHistoryPage from '../pages/warehouse/InventoryHistoryPage.jsx';
import AppShell from '../layouts/AppShell.jsx';
import ProtectedRoute from './ProtectedRoute.jsx';
import Wishlist from '../pages/customer/Wishlist.jsx';
import ReviewModerationPage from '../pages/admin/ReviewModerationPage.jsx';
import NotificationsPage from '../pages/customer/NotificationsPage.jsx';
import AuditLogPage from '../pages/admin/AuditLogPage.jsx';
import MyWarrantyPage from '../pages/customer/MyWarrantyPage.jsx';
import WarrantyRequestPage from '../pages/customer/WarrantyRequestPage.jsx';
import WarrantyQueuePage from '../pages/warranty/WarrantyQueuePage.jsx';
import CustomerAccountLayout from '../layouts/CustomerAccountLayout.jsx';
import AccountOverview from '../pages/customer/AccountOverview.jsx';
import AccountOrders from '../pages/customer/AccountOrders.jsx';
import { useAuth } from '../context/auth-context.js';
import RentalsPage from '../pages/public/RentalsPage.jsx';
import RentalCheckoutPage from '../pages/customer/RentalCheckoutPage.jsx';
import CustomerRentalsPage from '../pages/customer/CustomerRentalsPage.jsx';
import SalesRentalsPage from '../pages/sales/SalesRentalsPage.jsx';
import WarehouseRentalsPage from '../pages/warehouse/WarehouseRentalsPage.jsx';
import AdminRentalConfigsPage from '../pages/admin/AdminRentalConfigsPage.jsx';
import FitProfilesPage from '../pages/customer/FitProfilesPage.jsx';

const storefrontPathOrder = [
  pathname => pathname === '/',
  pathname => pathname.startsWith('/products') || pathname.startsWith('/catalog/products'),
  pathname => pathname === '/sale' || pathname.startsWith('/sale/'),
  pathname => pathname === '/rentals' || pathname.startsWith('/rentals/'),
  pathname => pathname === '/compare',
  pathname => pathname.startsWith('/warranty'),
  pathname => pathname === '/checkout' || pathname === '/orders' || pathname.startsWith('/orders/'),
];

function storefrontPathIndex(pathname) {
  return storefrontPathOrder.findIndex(matches => matches(pathname));
}

function PublicLayout() { return <><Header /><RouteTransition /><Footer /><ChatbotWidget /></>; }

// Đường dẫn cũ của khách -> khu /account/* (UI-ACC-02). Chỉ chuyển hướng khi vai trò là CUSTOMER.
export const legacyAccountPaths = { '/profile': '/account/profile', '/addresses': '/account/addresses', '/orders': '/account/orders', '/wishlist': '/account/wishlist', '/customer/devices': '/account/devices', '/notifications': '/account/notifications', '/customer': '/account' };

export function legacyAccountTarget(pathname, search = '') {
  const order = /^\/orders\/([^/]+)$/.exec(pathname);
  if (order && order[1] !== 'payment-return') return `/account/orders/${order[1]}${search}`;
  return legacyAccountPaths[pathname] ? `${legacyAccountPaths[pathname]}${search}` : null;
}

// Khách hàng: chuyển sang route mới; khách vãng lai và nhân viên: giữ nguyên màn hình cũ (children hoặc Outlet).
function CustomerRedirect({ children }) {
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  const target = legacyAccountTarget(pathname, search);
  if (loading) return <p className="hc-status" role="status">Đang kiểm tra phiên đăng nhập…</p>;
  if (user?.role === 'CUSTOMER' && target) return <Navigate to={target} replace />;
  return children ?? <Outlet />;
}

const authPaths = new Set(['/login', '/register', '/forgot-password']);

// Chỉ giữ các trang công khai làm nền mờ sau khung đăng nhập; không bao giờ render route bảo vệ phía sau để tránh xung đột phân quyền khi đổi vai trò.
function isPublicBackgroundPath(pathname) {
  return (
    pathname === '/'
    || pathname === '/products'
    || pathname.startsWith('/products/')
    || pathname === '/sale'
    || pathname.startsWith('/sale/')
    || pathname.startsWith('/catalog/products/')
    || pathname === '/rentals'
    || pathname === '/compare'
    || pathname === '/warranty'
    || pathname === '/cart'
  );
}

// Giữ route đã tích hợp và đặt guard theo role trước mọi workspace.
export default function AppRoutes() {
  const location = useLocation();
  const { pathname } = location;
  const isAuthPath = authPaths.has(pathname);
  const navigationType = useNavigationType();
  const previousPath = useRef(pathname);
  const defaultPublicLocation = { pathname: '/', search: '', hash: '' };
  const lastPublicLocation = useRef(isPublicBackgroundPath(pathname) ? location : defaultPublicLocation);
  const [transition, setTransition] = useState({ pathname, direction: null });

  if (isPublicBackgroundPath(pathname)) {
    lastPublicLocation.current = location;
  }

  const stateBg = location.state?.backgroundLocation;
  const backgroundLocation = isAuthPath
    ? (stateBg && isPublicBackgroundPath(stateBg.pathname) ? stateBg : lastPublicLocation.current)
    : null;
  const displayLocation = backgroundLocation || location;

  useLayoutEffect(() => {
    if (previousPath.current === displayLocation.pathname) return;

    const previousIndex = storefrontPathIndex(previousPath.current);
    const nextIndex = storefrontPathIndex(displayLocation.pathname);
    const direction = previousIndex !== -1 && nextIndex !== -1 && previousIndex !== nextIndex
      ? nextIndex > previousIndex ? 'forward' : 'backward'
      : navigationType === 'POP' ? 'backward' : 'forward';

    previousPath.current = displayLocation.pathname;
    setTransition({ pathname: displayLocation.pathname, direction });
  }, [navigationType, displayLocation.pathname]);

  const direction = transition.pathname === displayLocation.pathname ? transition.direction : null;
  // Trang đơn hàng khách tự dựng header storefront và CustomerRoute; nhân viên dùng AppShell; tải dữ liệu qua OrderServiceProvider.
  const orderWorkspace = <OrderWorkspace transitionDirection={direction} />;
  return <RouteTransitionContext.Provider value={{ pathname: displayLocation.pathname, direction }}>
    <div className={isAuthPath ? 'hc-bg-blurred' : undefined} aria-hidden={isAuthPath || undefined}>
      <Routes location={displayLocation}>
        <Route element={<PublicLayout />}><Route path="/" element={<HomePage />} /><Route path="/products" element={<ProductListPage />} /><Route path="/products/category/:categorySlug" element={<CategoryPage />} /><Route path="/sale" element={<ProductListPage promotionMode />} /><Route path="/sale/:slug" element={<ProductListPage promotionMode />} /><Route path="/products/:id" element={<LiveCatalogProductPage />} /><Route path="/catalog/products/:id" element={<LiveCatalogProductPage />} /><Route path="/rentals" element={<RentalsPage />} /><Route path="/compare" element={<ComparePage />} /><Route path="/warranty" element={<WarrantyPage />} /></Route>
        <Route element={<CustomerAccountLayout />}>
          <Route path="/account" element={<AccountOverview />} /><Route path="/account/profile" element={<ProfilePage />} /><Route path="/account/addresses" element={<AddressesPage />} />
          <Route path="/account/orders" element={<AccountOrders />} /><Route path="/account/orders/:orderId" element={<AccountOrders />} /><Route path="/account/wishlist" element={<Wishlist />} />
          <Route element={<ProtectedRoute roles={['CUSTOMER']} />}><Route path="/account/fitcheck" element={<FitProfilesPage />} /></Route>
          <Route element={<ProtectedRoute roles={['CUSTOMER']} />}><Route path="/account/warranty" element={<MyWarrantyPage />} /><Route path="/account/warranty/:id" element={<WarrantyRequestPage />} /></Route>
          <Route element={<ProtectedRoute roles={['CUSTOMER']} />}><Route path="/account/rentals" element={<CustomerRentalsPage />} /><Route path="/account/rentals/:rentalId" element={<CustomerRentalsPage />} /><Route path="/customer/rentals" element={<CustomerRentalsPage />} /><Route path="/customer/rentals/:rentalId" element={<CustomerRentalsPage />} /></Route>
          <Route path="/account/devices" element={<MyDevicesPage />} /><Route path="/account/notifications" element={<NotificationsPage />} /><Route path="/customer/decision-tools" element={<DecisionToolsPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={['CUSTOMER']} />}><Route element={<CustomerRedirect />}>{['/wishlist', '/addresses', '/customer', '/customer/devices'].map(path => <Route key={path} path={path} element={null} />)}</Route></Route>
        <Route element={<ProtectedRoute roles={['CUSTOMER']} />}><Route path="/rentals/checkout" element={<RouteTransition><RentalCheckoutPage /></RouteTransition>} /></Route>
        <Route path="/internal/login" element={<Navigate to="/login" replace />} />
        <Route path="/internal" element={<Navigate to="/login" replace />} />
        {['/cart', '/checkout', '/orders/payment-return', '/payment/result'].map(path => <Route key={path} path={path} element={orderWorkspace} />)}
        {['/orders', '/orders/:orderId'].map(path => <Route key={path} path={path} element={<CustomerRedirect>{orderWorkspace}</CustomerRedirect>} />)}
        <Route element={<ProtectedRoute />}><Route element={<CustomerRedirect><AppShell /></CustomerRedirect>}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route element={<ProtectedRoute roles={['SALES', 'ADMIN']} />}><Route path="/sales/orders" element={orderWorkspace} /><Route path="/sales/rentals" element={<SalesRentalsPage />} /><Route path="/sales/returns" element={<ReturnManagementPage />} /></Route>
          <Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="/admin" element={<StaffOverviewPage />} /><Route path="/admin/fit-rules" element={<FitRulesPreviewPage />} /><Route path="/admin/products" element={<CatalogAdminPage />} /><Route path="/admin/rental-configs" element={<AdminRentalConfigsPage />} /><Route path="/admin/care-rules" element={<CareRulesPage />} /><Route path="/admin/chatbot-faqs" element={<ChatbotFaqPage />} /><Route path="/admin/users" element={<UserAdminPage />} /><Route path="/admin/promotions" element={<PromotionAdminPage />} /><Route path="/admin/vouchers" element={<VoucherAdminPage />} /><Route path="/admin/reviews" element={<ReviewModerationPage />} /><Route path="/admin/reports" element={<ReportAdminPage />} /><Route path="/admin/audit-logs" element={<AuditLogPage />} /><Route path="/admin/warranty" element={<WarrantyQueuePage />} /></Route>
          <Route element={<ProtectedRoute roles={['SALES']} />}><Route path="/sales" element={<StaffOverviewPage />} /><Route path="/sales/warranty" element={<WarrantyQueuePage />} /></Route>
          <Route element={<ProtectedRoute roles={['WAREHOUSE']} />}><Route path="/warehouse" element={<StaffOverviewPage />} /><Route path="/warehouse/rentals" element={<WarehouseRentalsPage />} /><Route path="/warehouse/returns" element={<ReturnManagementPage />} /><Route path="/warehouse/warranty" element={<WarrantyQueuePage />} /></Route>
          <Route element={<ProtectedRoute roles={['TECHNICIAN']} />}><Route path="/technician" element={<WarrantyQueuePage />} /></Route>
          <Route element={<ProtectedRoute roles={['WAREHOUSE', 'ADMIN']} />}><Route path="/warehouse/inventory" element={<InventoryPage />} /><Route path="/warehouse/history" element={<InventoryHistoryPage />} /></Route>
        </Route></Route>
        <Route path="*" element={<RouteTransition><div className="hc-status"><h1>Không tìm thấy trang</h1><Link to="/">Về trang chủ</Link></div></RouteTransition>} />
      </Routes>
    </div>
    {isAuthPath && (
      <AuthOverlayLayout returnLocation={backgroundLocation}>
        <Routes>
          <Route path="/login" element={<GuestRoute><LoginForm key="login" /></GuestRoute>} />
          <Route path="/register" element={<GuestRoute><LoginForm key="register" initialScreen="register" /></GuestRoute>} />
          <Route path="/forgot-password" element={<GuestRoute><StaffLogin audience="customer" /></GuestRoute>} />
        </Routes>
      </AuthOverlayLayout>
    )}
  </RouteTransitionContext.Provider>;
}
