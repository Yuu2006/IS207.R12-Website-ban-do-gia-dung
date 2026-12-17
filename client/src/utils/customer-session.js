// Chỉ chấp nhận định danh khách hàng hợp lệ; role frontend không thay thế kiểm tra API.
export function isCustomerUser(user) {
  return Boolean(user && user.role === 'CUSTOMER' && (
    (typeof user.id === 'string' && user.id.trim().length > 0) ||
    (typeof user.id === 'number' && Number.isSafeInteger(user.id) && user.id > 0)
  ));
}

// Giới hạn nơi quay lại sau đăng nhập, không nhận URL bên ngoài hay trang nhân viên.
export function customerReturnPath(path) {
  return typeof path === 'string' && /^\/(?:orders(?:\/[A-Za-z0-9_-]+)?|checkout|cart|payment\/result|products(?:\/[A-Za-z0-9_-]+)?)?(?:\?[^#\s]*)?(?:#[^\s]*)?$/.test(path)
    ? path
    : '/orders';
}

// Thêm giỏ khi chưa đăng nhập (API 401): đưa khách tới /login rồi quay lại đúng trang. Trả true nếu đã chuyển hướng.
export function redirectToLoginOnUnauthorized(error, navigate, location) {
  if (error?.status !== 401) return false;
  navigate('/login', { state: { returnTo: `${location.pathname}${location.search}` } });
  return true;
}
