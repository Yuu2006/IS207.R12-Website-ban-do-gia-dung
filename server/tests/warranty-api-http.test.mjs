import assert from 'node:assert/strict';

// Kiểm tra HTTP thật (router, CSRF, phiên, vai trò, upload) cho bảo hành/sửa chữa trên server đã seed.
// Chạy bởi run-warranty-mysql-tests.mjs với BASE_URL trỏ tới php -S; không dùng cho DB thật.
const baseUrl = process.env.BASE_URL;
if (!baseUrl || !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseUrl)) throw new Error('BASE_URL phải là http://127.0.0.1:<port> của server kiểm thử.');
const password = 'Demo@1234567890!';
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const same = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };

class Client {
  cookies = new Map();
  csrf = '';
  async request(path, { method = 'GET', body, headers = {}, form, csrf = true } = {}) {
    const requestHeaders = { Accept: 'application/json', ...headers, ...(this.cookies.size ? { Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) };
    if (method !== 'GET' && csrf && this.csrf) requestHeaders['X-CSRF-Token'] = this.csrf;
    if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
    const response = await fetch(baseUrl + path, { method, headers: requestHeaders, body: form ?? (body === undefined ? undefined : JSON.stringify(body)), redirect: 'manual' });
    for (const cookie of response.headers.getSetCookie()) { const [pair] = cookie.split(';'); const at = pair.indexOf('='); this.cookies.set(pair.slice(0, at), pair.slice(at + 1)); }
    const json = await response.json().catch(() => null);
    return { status: response.status, json, headers: response.headers };
  }
  async login(email, staff = false) {
    await this.refresh();
    const result = await this.request(staff ? '/auth/staff/login' : '/auth/login', { method: 'POST', body: { identifier: email, password } });
    assert.equal(result.status, 200, `đăng nhập ${email}: ${JSON.stringify(result.json)}`);
    await this.refresh();
    return this;
  }
  async refresh() { const me = await this.request('/auth/me'); this.csrf = me.json.data.csrfToken; return me.json.data; }
}
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const tomorrow = new Date(Date.now() + 36 * 3600 * 1000).toISOString().slice(0, 10);
const newKey = () => 'http-' + Math.random().toString(36).slice(2) + Date.now().toString(36);

const customer = await new Client().login('customer.homecare@gmail.com');
const sales = await new Client().login('sales.homecare@gmail.com', true);
const technician = await new Client().login('technician.homecare@gmail.com', true);
const warehouse = await new Client().login('warehouse.homecare@gmail.com', true);
const other = await new Client().login('lan.tran.homecare@gmail.com');
const anonymous = new Client();
await anonymous.refresh();

// Tài khoản kỹ thuật viên đăng nhập qua cổng nhân viên và không dùng được cổng khách.
const techOnCustomerPortal = await new Client().request('/auth/login', { method: 'POST', body: { identifier: 'technician.homecare@gmail.com', password } });
ok(techOnCustomerPortal.status >= 400, 'TECHNICIAN không đăng nhập bằng cổng khách');
const session = await technician.refresh();
same(session.user.role, 'TECHNICIAN', 'phiên mang vai trò TECHNICIAN');

// WAR-01: tra cứu công khai.
const mine = await customer.request('/api/warranties/mine');
same(mine.status, 200);
const target = mine.json.data.items.find(item => !item.openRequest && item.status !== 'EXPIRED');
ok(target && /^BH-\d{8}-[A-Z0-9]{6}$/.test(target.code), 'khách có phiếu BH-… để thử');
const publicLookup = await anonymous.request(`/api/warranties/lookup?code=${target.code}`);
same(publicLookup.status, 200);
same(Object.keys(publicLookup.json.data.warranty).sort(), ['daysLeft', 'daysOverdue', 'expiresAt', 'productName', 'progressPercent', 'replaced', 'startsAt', 'status']);
ok(!JSON.stringify(publicLookup.json).match(/customer|phone|address|Nguyễn Minh/i), 'tra cứu công khai không lộ thông tin khách');
same((await anonymous.request('/api/warranties/lookup?code=BH-20990101-ZZZZZZ')).status, 404);
same((await anonymous.request('/api/warranties/lookup')).status, 422);
same((await anonymous.request('/api/warranties/mine')).status, 401);
same((await warehouse.request('/api/warranties/mine')).status, 403);

// Upload ảnh (chỉ CUSTOMER) rồi gửi yêu cầu.
const send = (client, type = 'repairs') => { const form = new FormData(); form.append('type', type); form.append('image', new Blob([png], { type: 'image/png' }), 'loi.png'); return client.request('/api/uploads/images', { method: 'POST', form }); };
const uploaded = await send(customer);
same(uploaded.status, 201, JSON.stringify(uploaded.json));
ok(/^\/uploads\/repairs\/[a-f0-9]{32}\.png$/.test(uploaded.json.data.image_url), 'ảnh lưu đường dẫn tương đối');
same((await send(sales)).status, 403, 'nhân viên không tải ảnh bảo hành');
same((await send(anonymous)).status, 401);
const createBody = { warrantyId: target.id, description: 'Máy rung mạnh và phát tiếng ồn khi vắt, đã thử khởi động lại.', method: 'ONSITE', preferredDate: tomorrow, preferredSlot: 'AFTERNOON', addressId: '1', images: [uploaded.json.data.image_url] };
const key = newKey();
same((await anonymous.request('/api/warranty-requests', { method: 'POST', body: createBody, headers: { 'Idempotency-Key': key } })).status, 401, 'chưa đăng nhập');
same((await customer.request('/api/warranty-requests', { method: 'POST', body: createBody, headers: { 'Idempotency-Key': key }, csrf: false })).status, 403, 'thiếu CSRF');
same((await customer.request('/api/warranty-requests', { method: 'POST', body: createBody })).status, 400, 'thiếu Idempotency-Key');
const invalid = await customer.request('/api/warranty-requests', { method: 'POST', body: { ...createBody, description: 'ngắn' }, headers: { 'Idempotency-Key': newKey() } });
same(invalid.status, 422);
ok(invalid.json.errors.description, 'lỗi theo từng trường');
const created = await customer.request('/api/warranty-requests', { method: 'POST', body: createBody, headers: { 'Idempotency-Key': key } });
same(created.status, 201, JSON.stringify(created.json));
const request = created.json.data.request;
same([request.status, request.version, request.images.length], ['SUBMITTED', 1, 1]);
const replay = await customer.request('/api/warranty-requests', { method: 'POST', body: createBody, headers: { 'Idempotency-Key': key } });
same([replay.status, replay.json.data.request.id], [200, request.id], 'gửi lại cùng khóa trả yêu cầu cũ');
const open = await customer.request('/api/warranty-requests', { method: 'POST', body: createBody, headers: { 'Idempotency-Key': newKey() } });
same([open.status, open.json.errors.code, open.json.errors.requestId], [409, 'REQUEST_ALREADY_OPEN', request.id]);
// ảnh đã tải được truy cập qua đường dẫn công khai
const image = await fetch(baseUrl + uploaded.json.data.image_url);
same([image.status, image.headers.get('content-type')], [200, 'image/png'], 'ảnh upload truy cập được');

// Phạm vi xem theo vai trò.
same((await other.request(`/api/warranty-requests/${request.id}`)).status, 404, 'khách khác');
same((await technician.request(`/api/warranty-requests/${request.id}`)).status, 404, 'kỹ thuật viên chưa được giao');
same((await warehouse.request(`/api/warranty-requests/${request.id}`)).status, 404, 'kho chưa có đổi máy');
const salesList = await sales.request('/api/warranty-requests?status=SUBMITTED&page=1&pageSize=5');
same(salesList.status, 200);
ok(salesList.json.data.items.some(item => item.id === request.id), 'SALES thấy yêu cầu mới trong hàng chờ');
same((await sales.request('/api/warranty-requests?status=BAD')).status, 422);
const inbox = await sales.request('/notifications?pageSize=50');
ok(inbox.json.data.items.some(item => item.type === 'WARRANTY' && item.targetUrl === '/sales/warranty'), 'SALES nhận thông báo bảo hành trong web');

// Luồng đầy đủ qua HTTP.
const move = async (client, to, version, extra = {}) => client.request(`/api/warranty-requests/${request.id}/transitions`, { method: 'POST', body: { to, version, ...extra } });
same((await move(sales, 'REPAIRING', 1)).json.errors.code, 'INVALID_TRANSITION');
same((await move(sales, 'ACCEPTED', 9)).json.errors.code, 'VERSION_CONFLICT');
same((await move(sales, 'ACCEPTED', 1)).status, 200);
const technicians = await sales.request('/api/warranty-technicians');
const technicianId = technicians.json.data.items.find(item => item.fullName.includes('Kỹ thuật'))?.id;
ok(technicianId, 'SALES lấy được danh sách kỹ thuật viên');
same((await technician.request('/api/warranty-technicians')).status, 403);
same((await move(sales, 'ASSIGNED', 2, { technicianId, appointmentDate: tomorrow, appointmentSlot: 'AFTERNOON' })).status, 200);
same((await technician.request(`/api/warranty-requests/${request.id}`)).status, 200, 'kỹ thuật viên thấy phiếu sau khi được giao');
same((await move(sales, 'DIAGNOSING', 3)).status, 403, 'SALES không chẩn đoán');
same((await move(technician, 'DIAGNOSING', 3)).status, 200);
same((await move(technician, 'IN_WARRANTY', 4, { diagnosis: 'Hỏng bạc đạn, lỗi nhà sản xuất.' })).status, 200);
same((await move(technician, 'REPAIRING', 5)).status, 200);
same((await technician.request(`/api/warranty-requests/${request.id}/work-logs`, { method: 'POST', body: { note: 'Thay bạc đạn mới, chạy thử 20 phút.', minutes: 60 } })).status, 201);
same((await move(technician, 'COMPLETED', 6)).status, 200);
const finished = await move(sales, 'RETURNED', 7);
same([finished.status, finished.json.data.request.status], [200, 'RETURNED']);
const detail = await customer.request(`/api/warranty-requests/${request.id}`);
same(detail.json.data.request.timeline.map(step => step.to), ['SUBMITTED', 'ACCEPTED', 'ASSIGNED', 'DIAGNOSING', 'IN_WARRANTY', 'REPAIRING', 'COMPLETED', 'RETURNED']);
const customerInbox = await customer.request('/notifications?pageSize=50');
ok(customerInbox.json.data.items.filter(item => item.type === 'WARRANTY').length >= 7, 'khách nhận thông báo ở mỗi lần đổi trạng thái');
ok(customerInbox.json.data.items.some(item => item.targetUrl === `/account/warranty/${request.id}`), 'thông báo dẫn tới trang chi tiết yêu cầu');
const stats = await sales.request('/api/warranty-requests/stats');
ok(stats.json.data.byStatus.RETURNED >= 1 && stats.json.data.averageHandlingHours !== undefined, 'thống kê cho dashboard');
same((await customer.request('/api/warranty-requests/stats')).status, 403);
same((await customer.request('/api/warranty-requests/abc')).status, 404);
same((await anonymous.request('/api/warranty-requests')).status, 401);

console.log(`OK warranty HTTP: ${checks} checks`);
