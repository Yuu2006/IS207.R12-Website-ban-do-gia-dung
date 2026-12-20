const env = import.meta.env || {};
export const API_URL = (env.VITE_API_URL || 'http://localhost:8080').replace(/\/$/, '');
let csrfToken = '';

// Cookie do máy chủ quản lý; response lỗi giữ status và lỗi theo trường cho form.
export async function requestApi(path, { method = 'GET', body, headers = {}, retried = false, signal } = {}) {
  if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
  if (method !== 'GET' && !csrfToken) await requestApi('/auth/me', { signal });
  const isForm = body instanceof FormData;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort();
  const timeout = setTimeout(() => controller.abort(), isForm ? 60000 : 15000);
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method, credentials: 'include', cache: 'no-store', signal: controller.signal,
      headers: { ...headers, ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}), ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) },
      ...(body !== undefined ? { body: isForm ? body : JSON.stringify(body) } : {}),
    });
  } catch { if (signal?.aborted) throw new DOMException('Request cancelled', 'AbortError'); throw new Error('Không thể kết nối máy chủ. Hãy kiểm tra kết nối và thử lại.'); }
  finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
  const result = await response.json().catch(() => null);
  if (!result || typeof result.success !== 'boolean') throw Object.assign(new Error('Máy chủ trả dữ liệu không đúng hợp đồng API.'), { status: response.status });
  if (!response.ok || !result.success) {
    // Phiên máy chủ đổi (hết hạn/đăng nhập ở tab khác) làm token cũ sai: lấy token mới và thử lại một lần.
    if (response.status === 403 && /CSRF/.test(result.message || '') && !retried) { csrfToken = ''; return requestApi(path, { method, body, headers, retried: true, signal }); }
    const errors = result.errors || {};
    throw Object.assign(new Error(result.message || 'Yêu cầu chưa thực hiện được.'), {
      status: response.status,
      code: errors.code || null,
      fields: errors.fields || {},
      errors,
    });
  }
  if (result.data?.csrfToken) csrfToken = result.data.csrfToken;
  return result.data;
}

// Upload ảnh (avatars cho mọi tài khoản; products/brands/banners cho ADMIN) và trả URL tuyệt đối để lưu vào hồ sơ/catalog.
export async function uploadImage(file, type) {
  const form = new FormData();
  form.append('image', file);
  form.append('type', type);
  const data = await requestApi('/api/uploads/images', { method: 'POST', body: form });
  return `${API_URL}${data.image_url}`;
}

// Upload video minh chứng đánh giá sản phẩm (MP4/WebM/MOV, tối đa 20 MB) và trả URL tuyệt đối.
export async function uploadVideo(file, type = 'reviews') {
  const form = new FormData();
  form.append('video', file);
  form.append('type', type);
  const data = await requestApi('/api/uploads/videos', { method: 'POST', body: form });
  return `${API_URL}${data.media_url}`;
}
