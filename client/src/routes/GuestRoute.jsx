import { Navigate, useLocation } from 'react-router-dom';
import { roleHome, useAuth } from '../context/auth-context.js';
import { postLoginPath } from '../utils/account-validation.js';

// /login, /register, /forgot-password chỉ dành cho người chưa đăng nhập: đã có phiên thì về đúng trang
// như sau khi đăng nhập, không mở form để đăng ký hay đăng nhập chồng lên phiên hiện tại.
export default function GuestRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (user) {
    if (user.role !== 'CUSTOMER' && user.status === 'DISABLED') return <Navigate to="/profile" replace />;
    return <Navigate to={postLoginPath(user.role, roleHome, location)} replace />;
  }
  return children;
}
