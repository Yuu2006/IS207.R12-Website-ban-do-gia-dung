import { requestApi } from './http-client.js';

const query = values => {
  const params = new URLSearchParams(Object.entries(values).filter(([, value]) => value !== '' && value !== undefined && value !== null));
  return params.size ? `?${params}` : '';
};
const post = (path, body, headers) => requestApi(path, { method: 'POST', body, headers });

// Bảo hành và sửa chữa: mọi quyền, trạng thái và tiền do server quyết định; client chỉ gửi ý định và hiển thị kết quả.
export const warrantyService = {
  // Công khai: tra cứu theo mã phiếu hoặc serial (đúng một trong hai).
  lookup: ({ code, serial }) => requestApi(`/api/warranties/lookup${query(code ? { code } : { serial })}`),
  listMine: () => requestApi('/api/warranties/mine'),
  // Idempotency-Key giữ nguyên khi gửi lại cùng một form để bấm hai lần không tạo hai yêu cầu.
  createRequest: (values, idempotencyKey) => post('/api/warranty-requests', values, { 'Idempotency-Key': idempotencyKey }),
  listRequests: filters => requestApi(`/api/warranty-requests${query(filters)}`),
  getRequest: id => requestApi(`/api/warranty-requests/${encodeURIComponent(id)}`),
  transition: (id, values) => post(`/api/warranty-requests/${encodeURIComponent(id)}/transitions`, values),
  quote: (id, values) => post(`/api/warranty-requests/${encodeURIComponent(id)}/quote`, values),
  respondQuote: (id, values) => post(`/api/warranty-requests/${encodeURIComponent(id)}/quote/respond`, values),
  addWorkLog: (id, values) => post(`/api/warranty-requests/${encodeURIComponent(id)}/work-logs`, values),
  listTechnicians: () => requestApi('/api/warranty-technicians'),
  stats: () => requestApi('/api/warranty-requests/stats'),
  // Trả đường dẫn tương đối do server sinh (/uploads/repairs/…); chính đường dẫn này được gửi kèm yêu cầu.
  async uploadImage(file) {
    const form = new FormData();
    form.append('image', file);
    form.append('type', 'repairs');
    return (await requestApi('/api/uploads/images', { method: 'POST', body: form })).image_url;
  },
};
