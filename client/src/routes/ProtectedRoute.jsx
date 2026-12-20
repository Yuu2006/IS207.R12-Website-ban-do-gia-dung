import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import AccessDenied from '../components/common/AccessDenied.jsx';
import { roleHome, useAuth } from '../context/auth-context.js';

export function loginPathFor() {
  return '/login';
}

// Guard giao diện chỉ hỗ trợ điều hướng; API vẫn kiểm tra quyền độc lập.
export default function ProtectedRoute({ roles }) {
  const { user, loading, error } = useAuth();
  const location = useLocation();
  if (loading) return <p className="hc-status" role="status">Đang kiểm tra phiên đăng nhập…</p>;
  if (error) return <div className="hc-status" role="alert"><p>{error}</p><Link to="/login">Về trang đăng nhập</Link></div>;
  if (!user) return <Navigate to={loginPathFor(roles, location.pathname)} replace state={{ from: location.pathname }} />;
  if (user.role !== 'CUSTOMER' && user.status === 'DISABLED') {
    if (location.pathname !== '/profile') return <Navigate to="/profile" replace />;
    return <Outlet />;
  }
  if (!roleHome[user.role] || (roles && !roles.includes(user.role))) return <AccessDenied to={roleHome[user.role] || '/'} />;
  return <Outlet />;
}
