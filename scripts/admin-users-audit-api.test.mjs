import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, password } from './api-test-client.mjs';

// Rà soát thao tác ADMIN trên API thật: quản lý người dùng, khóa/mở, audit, báo cáo.
// Chạy với API + DB đã seed demo (API_TEST_URL). Tạo tài khoản mới có hậu tố ngẫu nhiên, không sửa tài khoản demo.
const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
let counter = 0;
const unique = () => `${suffix}${++counter}`;
const phone = () => `09${String(Date.now() + ++counter).slice(-8)}`;
const vnToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

async function session(identifier) {
  const client = new Client();
  await client.init();
  const response = await client.request('/auth/login', 'POST', { identifier, password });
  assert.equal(response.status, 200, `login ${identifier}`);
  return client;
}

const admin = () => session('admin.homecare@gmail.com');

async function createUser(client, role, overrides = {}) {
  const id = unique();
  const body = { fullName: `QA ${role} ${id}`, email: `qa.admin.${id}@gmail.com`, phone: phone(), role, password, ...overrides };
  const response = await client.request('/admin/users', 'POST', body);
  return { response, body };
}

test('ADMIN tạo tài khoản mỗi vai trò dưới ADMIN; tài khoản mới đăng nhập đúng vai trò', async () => {
  const client = await admin();
  for (const role of ['SALES', 'WAREHOUSE', 'TECHNICIAN', 'CUSTOMER']) {
    const { response, body } = await createUser(client, role);
    assert.equal(response.status, 201, `tạo ${role}`);
    assert.equal(response.json.data.role, role);
    assert.equal(response.json.data.password_hash, undefined, 'không trả hash');
    const created = await session(body.email);
    assert.equal((await created.request('/auth/me')).json.data.user.role, role);
  }
});

test('ADMIN tạo tài khoản: chặn ADMIN, vai trò lạ, trường thừa, trùng email/SĐT ở mọi dạng', async () => {
  const client = await admin();
  assert.equal((await createUser(client, 'ADMIN')).response.status, 403, 'không cấp ADMIN');
  for (const role of ['SUPERADMIN', 'admin', '', ['SALES'], 5]) {
    assert.equal((await createUser(client, role)).response.status, 422, `vai trò ${JSON.stringify(role)}`);
  }
  assert.equal((await createUser(client, 'SALES', { status: 'DISABLED' })).response.status, 422, 'trường status bị từ chối');
  assert.equal((await createUser(client, 'SALES', { password: 'abcdefgh' })).response.status, 422, 'mật khẩu không có số');

  const { response, body } = await createUser(client, 'SALES');
  assert.equal(response.status, 201);
  const upperEmail = await createUser(client, 'SALES', { email: `  ${body.email.toUpperCase()} ` });
  assert.equal(upperEmail.response.status, 409, 'email khác hoa/thường vẫn trùng');
  const intlPhone = await createUser(client, 'SALES', { phone: body.phone.replace(/^0/, '+84') });
  assert.equal(intlPhone.response.status, 409, 'SĐT dạng +84 vẫn trùng');
});

test('Bấm "Tạo" hai lần song song chỉ tạo một tài khoản, lần sau 409', async () => {
  const client = await admin();
  const id = unique();
  const body = { fullName: `QA double ${id}`, email: `qa.double.${id}@gmail.com`, phone: phone(), role: 'SALES', password };
  const results = await Promise.all([client.request('/admin/users', 'POST', body), client.request('/admin/users', 'POST', body)]);
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  const list = await client.request(`/admin/users?q=${encodeURIComponent(body.email)}`);
  assert.equal(list.json.data.pagination.total, 1);
});

test('Sửa tài khoản: body rỗng, id sai, trùng email, nâng ADMIN đều bị chặn đúng mã', async () => {
  const client = await admin();
  const first = await createUser(client, 'SALES');
  const second = await createUser(client, 'WAREHOUSE');
  const id = first.response.json.data.id;
  assert.equal((await client.request(`/admin/users/${id}`, 'PATCH', {})).status, 422);
  for (const bad of ['0', '-1', 'abc', '99999999999999999999', '999999999']) {
    assert.equal((await client.request(`/admin/users/${bad}`, 'PATCH', { fullName: 'X Y' })).status, 404, `id ${bad}`);
  }
  assert.equal((await client.request(`/admin/users/${id}`, 'PATCH', { email: second.body.email.toUpperCase() })).status, 409);
  assert.equal((await client.request(`/admin/users/${id}`, 'PATCH', { role: 'ADMIN' })).status, 403);
  assert.equal((await client.request(`/admin/users/${id}`, 'PATCH', { password_hash: 'x' })).status, 422);
  const renamed = await client.request(`/admin/users/${id}`, 'PATCH', { fullName: 'QA Đã Đổi Tên' });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.json.data.fullName, 'QA Đã Đổi Tên');
});

test('Đổi vai trò khi người đó đang đăng nhập: phiên cũ mất hiệu lực, đăng nhập lại theo quyền mới', async () => {
  const client = await admin();
  const { response, body } = await createUser(client, 'SALES');
  const sales = await session(body.email);
  assert.notEqual((await sales.request('/sales/orders')).status, 403, 'SALES vào được trước khi đổi');
  assert.equal((await client.request(`/admin/users/${response.json.data.id}`, 'PATCH', { role: 'CUSTOMER' })).status, 200);
  assert.equal((await sales.request('/sales/orders')).status, 401, 'phiên cũ bị hủy ngay request kế tiếp');
  const again = await session(body.email);
  assert.equal((await again.request('/sales/orders')).status, 403, 'quyền mới là CUSTOMER');
});

test('Khóa/mở tài khoản: khóa cần mật khẩu quản trị viên, phiên bị khóa mất quyền, không đăng nhập hay đặt lại mật khẩu được', async () => {
  const client = await admin();
  const { response, body } = await createUser(client, 'CUSTOMER');
  const id = response.json.data.id;
  const target = await session(body.email);
  for (const adminPassword of [undefined, '', '   ']) {
    assert.equal((await client.request(`/admin/users/${id}/status`, 'PATCH', { status: 'DISABLED', adminPassword })).status, 422, `mật khẩu ${JSON.stringify(adminPassword)}`);
  }
  assert.equal((await client.request(`/admin/users/${id}/status`, 'PATCH', { status: 'DISABLED', adminPassword: `${password}x` })).status, 403, 'sai mật khẩu quản trị viên');
  assert.equal((await client.request(`/admin/users/${id}/status`, 'PATCH', { status: 'DISABLED', adminPassword: password, reason: 'x'.repeat(256) })).status, 422, 'lý do quá 255 ký tự');
  assert.equal((await client.request(`/admin/users/${id}/status`, 'PATCH', { status: 'LOCKED', reason: 'Kiểm thử QA' })).status, 422);
  const locked = await client.request(`/admin/users/${id}/status`, 'PATCH', { status: 'DISABLED', reason: 'Kiểm thử QA khóa', adminPassword: password });
  assert.equal(locked.status, 200);
  assert.equal(locked.json.data.status, 'DISABLED');
  assert.equal(locked.json.data.lockReason, 'Kiểm thử QA khóa');
  assert.equal((await client.request(`/admin/users/${id}/status`, 'PATCH', { status: 'DISABLED', reason: 'Khóa lần hai', adminPassword: password })).status, 409);
  assert.equal((await target.request('/users/me')).status, 401, 'phiên đang mở mất quyền');
  const relogin = new Client();
  await relogin.init();
  const lockedLogin = await relogin.request('/auth/login', 'POST', { identifier: body.email, password });
  assert.equal(lockedLogin.status, 403, 'đúng mật khẩu thì báo bị khóa (docs/api/AUTH-PROFILE.md)');
  const guess = new Client();
  await guess.init();
  const wrongLogin = await guess.request('/auth/login', 'POST', { identifier: body.email, password: `${password}x` });
  assert.equal(wrongLogin.status, 401, 'sai mật khẩu không lộ trạng thái khóa');
  assert.equal(wrongLogin.json.message, 'Tài khoản hoặc mật khẩu chưa đúng.');
  const reset = new Client();
  await reset.init();
  assert.equal((await reset.request('/auth/password-reset/request', 'POST', { contact: body.email })).status, 404, 'không đặt lại mật khẩu khi bị khóa');
  assert.equal((await client.request(`/admin/users/${id}/status`, 'PATCH', { status: 'ACTIVE' })).status, 200);
  assert.equal((await client.request(`/admin/users/${id}/status`, 'PATCH', { status: 'ACTIVE', reason: 'Mở lần hai' })).status, 409);
  await session(body.email);
});

test('ADMIN không tự khóa, không tự hạ quyền chính mình', async () => {
  const client = await admin();
  const me = (await client.request('/auth/me')).json.data.user;
  assert.equal((await client.request(`/admin/users/${me.id}/status`, 'PATCH', { status: 'DISABLED', reason: 'Tự khóa thử', adminPassword: password })).status, 409);
  assert.equal((await client.request(`/admin/users/${me.id}`, 'PATCH', { role: 'SALES' })).status, 409);
});

test('Danh sách người dùng: phân trang biên, ký tự đại diện LIKE và chuỗi SQL không lộ dữ liệu', async () => {
  const client = await admin();
  for (const query of ['page=0', 'page=-1', 'page=abc', 'perPage=0', 'perPage=51', 'perPage=100000', 'role=BOSS', 'status=LOCKED', 'sort=email', `q=${'a'.repeat(101)}`]) {
    assert.equal((await client.request(`/admin/users?${query}`)).status, 422, query);
  }
  const all = (await client.request('/admin/users?perPage=50')).json.data.pagination.total;
  assert.ok(all > 0);
  const far = await client.request('/admin/users?page=99999');
  assert.equal(far.status, 200);
  assert.deepEqual(far.json.data.items, []);
  for (const q of ['%', '_', '%%', '\\']) {
    const response = await client.request(`/admin/users?q=${encodeURIComponent(q)}`);
    assert.equal(response.status, 200, q);
    assert.equal(response.json.data.pagination.total, 0, `q=${q} phải tìm đúng ký tự, không thành ký tự đại diện`);
  }
  const injection = await client.request(`/admin/users?q=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(injection.status, 200);
  assert.equal(injection.json.data.pagination.total, 0);
  const sales = await client.request('/admin/users?role=SALES&perPage=50');
  assert.ok(sales.json.data.items.every(item => item.role === 'SALES'));
});

test('Audit: mỗi thao tác quản trị có một dòng, không lộ mật khẩu; chỉ ADMIN đọc, không sửa/xóa được', async () => {
  const client = await admin();
  const { response } = await createUser(client, 'SALES');
  const id = response.json.data.id;
  await client.request(`/admin/users/${id}`, 'PATCH', { fullName: 'QA audit đổi tên' });
  await client.request(`/admin/users/${id}/status`, 'PATCH', { status: 'DISABLED', reason: 'Audit QA khóa', adminPassword: password });
  await client.request(`/admin/users/${id}/status`, 'PATCH', { status: 'ACTIVE', reason: 'Audit QA mở' });
  const today = vnToday();
  const logs = await client.request(`/admin/audit-logs?entityType=user&from=${today}&to=${today}&pageSize=100`);
  assert.equal(logs.status, 200);
  const mine = logs.json.data.items.filter(item => item.entityId === id).map(item => item.action).sort();
  assert.deepEqual(mine, ['USER_CREATE', 'USER_DISABLE', 'USER_ENABLE', 'USER_UPDATE']);
  const update = logs.json.data.items.find(item => item.entityId === id && item.action === 'USER_UPDATE');
  assert.deepEqual(update.details.changedFields, ['fullName'], 'chỉ ghi trường thực sự đổi');
  assert.doesNotMatch(JSON.stringify(logs.json.data.items), /password|Demo@|\$2y\$|\$argon2/i);

  const noPhone = await createUser(client, 'WAREHOUSE', { phone: '' });
  assert.equal(noPhone.response.status, 201);
  const noPhoneId = noPhone.response.json.data.id;
  assert.equal((await client.request(`/admin/users/${noPhoneId}`, 'PATCH', { fullName: 'QA không có SĐT' })).status, 200);
  const noPhoneLogs = await client.request(`/admin/audit-logs?entityType=user&action=USER_UPDATE&from=${today}&to=${today}&pageSize=100`);
  const noPhoneUpdate = noPhoneLogs.json.data.items.find(item => item.entityId === noPhoneId);
  assert.deepEqual(noPhoneUpdate.details.changedFields, ['fullName'], 'SĐT trống không bị ghi là đã đổi');

  for (const query of ['from=2026-02-30', 'from=2026-12-31&to=2026-01-01', 'pageSize=101', 'page=0', 'actorId=abc', 'action=DROP%20TABLE', 'sort=id']) {
    assert.equal((await client.request(`/admin/audit-logs?${query}`)).status, 422, query);
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.equal((await client.request('/admin/audit-logs', method, {})).status, 405, method);
  }
  for (const identifier of ['sales.homecare@gmail.com', 'warehouse.homecare@gmail.com', 'customer.homecare@gmail.com']) {
    assert.equal((await (await session(identifier)).request('/admin/audit-logs')).status, 403, identifier);
  }
});

test('Báo cáo: kỳ sai bị 422, kỳ trống trả 0/null, CSV có BOM UTF-8 và chỉ ADMIN tải được', async () => {
  const client = await admin();
  for (const query of ['', 'from=2026-12-31&to=2026-01-01', 'from=2026-02-30&to=2026-03-01', 'from=2024-01-01&to=2026-01-01', 'from=abc&to=2026-01-01']) {
    assert.equal((await client.request(`/admin/dashboard?${query}`)).status, 422, `dashboard ${query}`);
  }
  const empty = await client.request('/admin/dashboard?from=2020-01-01&to=2020-01-31');
  assert.equal(empty.status, 200);
  const sales = empty.json.data.sales ?? empty.json.data;
  assert.doesNotMatch(JSON.stringify(sales), /NaN|undefined/);

  const cookie = Object.entries(client.cookies).map(([name, value]) => `${name}=${value}`).join('; ');
  const csv = await fetch(`${process.env.API_TEST_URL || 'http://127.0.0.1:8080'}/admin/reports/revenue.csv?from=2026-01-01&to=2026-12-31`, { headers: { Cookie: cookie } });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type') ?? '', /text\/csv/);
  assert.match(csv.headers.get('content-disposition') ?? '', /attachment; filename=.*\.csv/);
  const bytes = new Uint8Array(await csv.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'CSV có BOM để Excel đọc đúng dấu');

  const salesClient = await session('sales.homecare@gmail.com');
  assert.equal((await salesClient.request('/admin/dashboard?from=2026-01-01&to=2026-01-31')).status, 403);
});

test('Ma trận quyền API quản trị: vãng lai 401, bốn vai trò khác 403, ADMIN qua guard', async () => {
  const endpoints = [
    '/admin/users', '/admin/audit-logs', '/admin/dashboard?from=2026-01-01&to=2026-01-31',
    '/api/admin/banners', '/api/admin/care-rules', '/api/admin/care-supply-options', '/api/admin/chatbot/faqs',
    '/api/admin/fit-rules', '/api/admin/rental-configs', '/api/admin/reviews', '/api/admin/vouchers', '/api/admin/vouchers/usages',
  ];
  const anonymous = new Client();
  await anonymous.init();
  const others = await Promise.all(['customer', 'sales', 'warehouse', 'technician'].map(name => session(`${name}.homecare@gmail.com`)));
  const client = await admin();
  for (const path of endpoints) {
    assert.equal((await anonymous.request(path)).status, 401, `${path} vãng lai`);
    for (const [index, other] of others.entries()) assert.equal((await other.request(path)).status, 403, `${path} vai trò #${index}`);
    const own = await client.request(path);
    assert.equal(own.status, 200, `${path} ADMIN`);
  }
});

test('Ô tìm kiếm ở kho và cho thuê coi % và _ là ký tự thường', async () => {
  const client = await admin();
  for (const [path, totalOf] of [
    ['/api/inventory?search=', data => data.pagination.total],
    ['/api/admin/rental-configs?search=', data => data.pagination.totalItems],
    ['/api/rentals/products?keyword=', data => data.pagination.totalItems],
  ]) {
    for (const needle of ['%', '_']) {
      const response = await client.request(path + encodeURIComponent(needle));
      assert.equal(response.status, 200, path + needle);
      assert.equal(totalOf(response.json.data), 0, `${path}${needle} không được trả toàn bộ`);
    }
  }
});

test('FAQ chatbot: tạo và sửa đều ghi audit, sửa trên bản cũ bị 409 và không ghi thêm', async () => {
  const admin = await session('admin.homecare@gmail.com');
  const base = { question: `Câu hỏi kiểm thử audit ${unique()}`, answer: 'Trả lời kiểm thử audit FAQ.', keywords: 'kiemthuaudit, faqaudit', sortOrder: 0 };
  const created = await admin.request('/api/admin/chatbot/faqs', 'POST', { ...base, status: 'DRAFT' });
  assert.equal(created.status, 201);
  const faq = created.json.data;
  const rowsFor = async action => (await admin.request(`/admin/audit-logs?action=${action}&entityType=chatbot_faq&pageSize=100`)).json.data.items.filter(row => String(row.entityId) === String(faq.id));
  assert.equal((await rowsFor('CHATBOT_FAQ_CREATED')).length, 1);
  const updated = await admin.request(`/api/admin/chatbot/faqs/${faq.id}`, 'PATCH', { ...base, status: 'INACTIVE', expectedVersion: faq.version });
  assert.equal(updated.status, 200);
  assert.equal((await admin.request(`/api/admin/chatbot/faqs/${faq.id}`, 'PATCH', { ...base, status: 'ACTIVE', expectedVersion: faq.version })).status, 409);
  const rows = await rowsFor('CHATBOT_FAQ_UPDATED');
  assert.equal(rows.length, 1, 'bản cũ bị từ chối không ghi audit');
  assert.equal(rows[0].actorRole, 'ADMIN');
  assert.deepEqual(rows[0].details.changedFields, ['status']);
  assert.equal(rows[0].details.status, 'INACTIVE');
});

