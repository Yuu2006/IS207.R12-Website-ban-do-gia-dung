const TAB_KEY = 'hc_tab_id';
const TAB_PATTERN = /^[a-f0-9]{8}$/;

// Mỗi tab giữ một mã khe phiên riêng trong sessionStorage (không chia sẻ giữa các tab),
// để đăng nhập nhiều tài khoản/vai trò song song mà vẫn dùng cookie phiên HttpOnly phía máy chủ.
export function getTabSessionId() {
  if (typeof window === 'undefined' || !window.sessionStorage) return '';
  try {
    let id = window.sessionStorage.getItem(TAB_KEY) || '';
    if (!TAB_PATTERN.test(id)) {
      const bytes = new Uint8Array(4);
      (window.crypto || globalThis.crypto).getRandomValues(bytes);
      id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      window.sessionStorage.setItem(TAB_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

export function csrfCookieName(tabId = getTabSessionId()) {
  return tabId ? `XSRF-TOKEN_${tabId}` : 'XSRF-TOKEN';
}
