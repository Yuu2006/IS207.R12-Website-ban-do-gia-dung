import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

// Lớp phủ nổi cho Đăng nhập / Đăng ký / Quên mật khẩu trên nền trang hiện tại đang làm mờ.
export default function AuthOverlayLayout({ returnLocation, children }) {
  const navigate = useNavigate();

  const returnTarget = returnLocation
    ? `${returnLocation.pathname || '/'}${returnLocation.search || ''}${returnLocation.hash || ''}`
    : '/';

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        navigate(returnTarget, { replace: true });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, returnTarget]);

  function handleBackdropClick(event) {
    if (event.target.closest('.shell, .staff-shell')) return;
    navigate(returnTarget, { replace: true });
  }

  return (
    <div className="hc-auth-overlay" onClick={handleBackdropClick}>
      {children}
    </div>
  );
}
