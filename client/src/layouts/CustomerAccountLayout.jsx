import { Link, Navigate, useLocation } from 'react-router-dom';
import Header from '../components/Header.jsx';
import Footer from '../components/Footer.jsx';
import ChatbotWidget from '../components/chatbot/ChatbotWidget.jsx';
import AccountNav from '../components/account/AccountNav.jsx';
import { RouteTransition } from '../routes/route-transition.jsx';
import { roleHome, useAuth } from '../context/auth-context.js';
import '../styles/account.css';

// Khu tài khoản khách (UI-ACC-01): header/footer storefront, menu trái trên desktop, tab cuộn ngang trên mobile.
// Guard chỉ hỗ trợ điều hướng; API vẫn kiểm tra quyền độc lập.
export default function CustomerAccountLayout() {
  const { user, loading, error, refreshSession } = useAuth();
  const location = useLocation();
  const returnPath = `${location.pathname}${location.search}${location.hash}`;

  let body;
  if (loading) body = <p role="status" className="py-section text-center text-body-md text-light-on-surface-variant">Đang kiểm tra phiên đăng nhập…</p>;
  else if (error) body = <div role="alert" className="mx-auto my-section max-w-md rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-gutter-lg text-center">
    <p className="text-body-md text-light-on-surface">{error}</p>
    <div className="mt-gutter-md flex justify-center gap-gutter-sm">
      <button type="button" onClick={() => refreshSession?.().catch(() => {})} className="rounded-md bg-light-primary px-gutter-lg py-gutter-sm text-label-lg text-light-on-primary">Thử lại</button>
      <Link to="/login" className="rounded-md border border-light-outline-variant px-gutter-lg py-gutter-sm text-label-lg text-light-on-surface">Đăng nhập</Link>
    </div>
  </div>;
  else if (!user) return <Navigate to={`/login?redirect=${encodeURIComponent(returnPath)}`} replace state={{ from: returnPath }} />;
  else if (user.role !== 'CUSTOMER') return <Navigate to={roleHome[user.role] || '/'} replace />;

  return <>
    <Header />
    <div className="acc-app bg-light-surface">
      {body || <div className="mx-auto w-full max-w-page px-gutter-md pb-section pt-gutter-lg lg:flex lg:items-start lg:gap-gutter-xl lg:px-page-margin lg:pt-gutter-xl">
        <aside className="hidden w-[260px] shrink-0 lg:sticky lg:top-24 lg:block"><AccountNav user={user} /></aside>
        <div className="mb-gutter-lg lg:hidden"><AccountNav user={user} variant="tabs" /></div>
        <main className="acc-content min-w-0 flex-1"><RouteTransition /></main>
      </div>}
    </div>
    <Footer />
    <ChatbotWidget />
  </>;
}
