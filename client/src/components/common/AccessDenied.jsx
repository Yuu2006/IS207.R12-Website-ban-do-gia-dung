import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';

// Giao diện chặn truy cập dùng chung cho mọi route guard (ProtectedRoute, CustomerRoute).
export default function AccessDenied({
  title = 'Không có quyền truy cập',
  description = 'Trang này dành cho vai trò khác.',
  to = '/',
  actionLabel = 'Về không gian của tôi',
}) {
  return (
    <div className="hc-access-denied" role="alert">
      <div className="hc-access-denied__card">
        <div className="hc-access-denied__icon" aria-hidden="true">
          <ShieldAlert size={28} strokeWidth={2} />
        </div>
        <h1 className="hc-access-denied__title">{title}</h1>
        <p className="hc-access-denied__desc">{description}</p>
        <Link className="hc-access-denied__btn" to={to}>{actionLabel}</Link>
      </div>
    </div>
  );
}
