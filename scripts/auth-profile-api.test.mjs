import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client as BaseClient, baseUrl, password } from './api-test-client.mjs';

// Chạy với API PHP + MySQL đã áp baseline, migration 010 và seed demo. Test tạo tài khoản mới mỗi lần chạy:
// chỉ dùng database thử nghiệm, không chạy trên dữ liệu thật.
const unique = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
let phoneSeq = 0;
const freshPhone = () => `09${unique.slice(-7)}${phoneSeq++}`.slice(0, 10);

class Client extends BaseClient {
  async register(email, extra = {}) { await this.init(); return this.request('/auth/register', 'POST', { fullName: 'Khách test', email, phone: freshPhone(), password, ...extra }); }
}

test('HTTP contract: cookie HttpOnly, CSRF, CORS, JSON lỗi và method', async () => {
  const client = new Client();
  const initial = await client.init();
  assert.equal(initial.json.data.user, null);
  const session = initial.setCookies.find(line => line.startsWith('HOMECARE_SESSION='));
  assert.match(session, /HttpOnly/i);
  assert.match(session, /SameSite=Lax/i);
  assert.equal(client.cookies['XSRF-TOKEN'], client.token);
  assert.equal((await client.request('/users/me')).status, 401);
  assert.equal((await client.request('/auth/login', 'POST', {}, { 'X-CSRF-Token': 'bad' })).status, 403);
  assert.equal((await client.request('/auth/me', 'GET', undefined, { Origin: 'https://untrusted.example' })).status, 403);
  assert.equal((await client.request('/auth/login', 'POST', '{bad-json')).status, 400);
  assert.equal((await client.request('/auth/login', 'POST', [])).status, 422);
  assert.equal((await client.request('/auth/login', 'POST', 'x'.repeat(65537))).status, 413);
  assert.equal((await client.request('/auth/logout')).status, 405);
  assert.equal((await client.request('/auth/missing')).status, 404);
});

test('Ba role nội bộ đăng nhập đúng cổng; API kiểm tra role', async () => {
  const client = new Client();
  await client.init();
  assert.equal((await client.request('/auth/staff/login', 'POST', { identifier: 'customer.homecare@gmail.com', password })).status, 401);
  assert.equal((await client.request('/auth/login', 'POST', { identifier: 'admin.homecare@gmail.com', password })).status, 200); // cổng đăng nhập đã gộp: /auth/login nhận cả nhân viên
  assert.equal((await client.request('/auth/staff/login', 'POST', { identifier: 'admin.homecare@gmail.com', password: `${password} ` })).status, 401);
  assert.equal((await client.request('/auth/staff/login', 'POST', { identifier: 'admin.homecare@gmail.com', password: '' })).status, 422);
  for (const role of ['ADMIN', 'SALES', 'WAREHOUSE']) {
    const oldSession = client.cookies.HOMECARE_SESSION;
    const response = await client.request('/auth/staff/login', 'POST', { identifier: `${role.toLowerCase()}.homecare@gmail.com`, password });
    assert.equal(response.status, 200);
    assert.notEqual(client.cookies.HOMECARE_SESSION, oldSession);
    assert.equal(response.json.data.user.role, role);
    assert.ok(!JSON.stringify(response.json).includes('password'));
    assert.equal((await client.request('/users/me')).status, 200);
    assert.equal((await client.request('/users/me/addresses')).status, 403);
    assert.equal((await client.request('/users/me', 'PATCH', { role: 'CUSTOMER' })).status, 422);
    assert.equal((await client.request('/api/products', 'POST', {})).status, role === 'ADMIN' ? 422 : 403);
    assert.equal((await client.request('/auth/logout', 'POST')).status, 200);
    assert.equal((await client.request('/users/me')).status, 401);
  }
  assert.equal((await client.request('/api/products', 'POST', {})).status, 401);
});

test('Đăng ký CUSTOMER, hồ sơ và CRUD địa chỉ giữ một mặc định, cô lập chủ sở hữu', async () => {
  const client = new Client();
  await client.init();
  assert.equal((await client.request('/auth/register', 'POST', { fullName: 'X', email: `a${unique}@gmail.com`, password, role: 'ADMIN' })).status, 422);
  assert.equal((await client.request('/auth/register', 'POST', { fullName: 'X', email: `a${unique}@gmail.com`, password: 'short' })).status, 422);
  const signedUp = await client.register(`signup${unique}@gmail.com`);
  assert.equal(signedUp.status, 201);
  assert.equal(signedUp.json.data.user.role, 'CUSTOMER');
  assert.equal((await new Client().register(`signup${unique}@gmail.com`)).status, 409);
  assert.equal((await client.request('/users/me', 'PATCH', { email: 'admin.homecare@gmail.com' })).status, 422);
  assert.equal((await client.request('/users/me', 'PATCH', { phone: '0901234567' })).status, 409);
  assert.equal((await client.request('/users/me', 'PATCH', { birthDate: '2999-01-01' })).status, 422);
  const profile = await client.request('/users/me', 'PATCH', { fullName: 'Tên cập nhật', birthDate: '2000-02-29' });
  assert.equal(profile.status, 200);
  assert.equal(profile.json.data.birthDate, '2000-02-29');
  const address = { recipientName: 'Khách test', phone: '+84 901 111 111', addressLine: '12 Đường demo', province: 'TP. Hồ Chí Minh', isDefault: false };
  assert.equal((await client.request('/users/me/addresses', 'POST', { ...address, userId: '1' })).status, 422);
  assert.equal((await client.request('/users/me/addresses', 'POST', { ...address, phone: [] })).status, 422);
  let response = await client.request('/users/me/addresses', 'POST', address);
  assert.equal(response.status, 201);
  assert.equal(response.json.data[0].isDefault, true);
  assert.equal(response.json.data[0].phone, '0901111111');
  const first = response.json.data[0].id;
  response = await client.request('/users/me/addresses', 'POST', address);
  const second = response.json.data[1].id;
  response = await client.request(`/users/me/addresses/${second}`, 'PATCH', { isDefault: true });
  assert.equal(response.json.data.filter(item => item.isDefault).length, 1);
  assert.equal(response.json.data[1].isDefault, true);
  assert.equal((await client.request(`/users/me/addresses/${second}`, 'PATCH', { isDefault: false })).status, 422);
  response = await client.request(`/users/me/addresses/${second}`, 'DELETE');
  assert.equal(response.json.data.length, 1);
  assert.equal(response.json.data[0].isDefault, true);
  const stranger = new Client();
  await stranger.register(`stranger${unique}@gmail.com`);
  assert.deepEqual((await stranger.request('/users/me/addresses')).json.data, []);
  assert.equal((await stranger.request(`/users/me/addresses/${first}`, 'PATCH', { isDefault: true })).status, 404);
  assert.equal((await stranger.request(`/users/me/addresses/${first}`, 'DELETE')).status, 404);
  assert.deepEqual((await client.request(`/users/me/addresses/${first}`, 'DELETE')).json.data, []);
  assert.equal((await client.request(`/users/me/addresses/${first}`, 'DELETE')).status, 404);
});

test('Hai request đồng thời đặt mặc định vẫn chỉ còn một địa chỉ mặc định', async () => {
  const client = new Client();
  await client.register(`race${unique}@gmail.com`);
  // Hai phiên khác nhau: PHP khóa file session nên cùng một phiên sẽ tự tuần tự hóa, không thử được khóa MySQL.
  const second = new Client();
  await second.init();
  await second.request('/auth/login', 'POST', { identifier: `race${unique}@gmail.com`, password });
  const address = { recipientName: 'Khách test', phone: '0901111111', addressLine: '1 Đường demo', province: 'Hà Nội' };
  await client.request('/users/me/addresses', 'POST', address);
  await client.request('/users/me/addresses', 'POST', address);
  await Promise.all([client.request('/users/me/addresses', 'POST', { ...address, isDefault: true }), second.request('/users/me/addresses', 'POST', { ...address, isDefault: true })]);
  const list = (await client.request('/users/me/addresses')).json.data;
  assert.equal(list.length, 4);
  assert.equal(list.filter(item => item.isDefault).length, 1);
});

test('Sai mật khẩu 5 lần khóa tài khoản; đổi mật khẩu hủy phiên khác; quên mật khẩu dùng mã một lần', async () => {
  const email = `lock${unique}@gmail.com`;
  const owner = new Client();
  await owner.register(email);
  const other = new Client();
  await other.init();
  assert.equal((await other.request('/auth/login', 'POST', { identifier: email, password })).status, 200);
  assert.equal((await owner.request('/auth/password/change', 'POST', { currentPassword: 'wrong-pass1', newPassword: 'NewPass2026' })).status, 422);
  assert.equal((await owner.request('/auth/password/change', 'POST', { currentPassword: password, newPassword: 'NewPass2026' })).status, 200);
  assert.equal((await owner.request('/users/me')).status, 200);
  assert.equal((await other.request('/users/me')).status, 401);

  const attacker = new Client();
  await attacker.init();
  for (let attempt = 0; attempt < 5; attempt += 1) assert.equal((await attacker.request('/auth/login', 'POST', { identifier: email, password: 'Wrong12345' })).status, 401);
  assert.equal((await attacker.request('/auth/login', 'POST', { identifier: email, password: 'NewPass2026' })).status, 429);
  // Cùng IP (cùng Wi-Fi) nhưng tài khoản khác vẫn đăng nhập được: khóa chỉ áp cho tài khoản bị dò.
  const neighbourEmail = `neighbour${unique}@gmail.com`;
  await new Client().register(neighbourEmail);
  const neighbour = new Client();
  await neighbour.init();
  assert.equal((await neighbour.request('/auth/login', 'POST', { identifier: neighbourEmail, password })).status, 200);

  const reset = new Client();
  await reset.init();
  assert.equal((await reset.request('/auth/password-reset/request', 'POST', { contact: 'nobody@example.test' })).status, 404);
  const challenge = (await reset.request('/auth/password-reset/request', 'POST', { contact: email.toUpperCase() })).json.data;
  assert.match(challenge.previewCode, /^\d{6}$/);
  assert.notEqual(challenge.email.toLowerCase(), email.toLowerCase()); // không lộ email cho người chưa đăng nhập
  assert.match(challenge.email, /^.\*\*\*@/);
  assert.equal((await reset.request('/auth/password-reset/request', 'POST', { contact: email })).status, 429);
  assert.equal((await reset.request('/auth/password-reset/confirm', 'POST', { resetToken: 'guess', newPassword: 'Reset2026x' })).status, 422);
  const wrong = challenge.previewCode === '000000' ? '000001' : '000000';
  assert.equal((await reset.request('/auth/password-reset/verify', 'POST', { challengeId: challenge.challengeId, code: wrong })).status, 422);
  const verified = await reset.request('/auth/password-reset/verify', 'POST', { challengeId: challenge.challengeId, code: challenge.previewCode });
  assert.equal(verified.status, 200, `Password reset OTP verification failed with ${verified.status}: ${verified.json.message || 'no message'}`);
  assert.equal((await reset.request('/auth/password-reset/verify', 'POST', { challengeId: challenge.challengeId, code: challenge.previewCode })).status, 422);
  assert.equal((await reset.request('/auth/password-reset/confirm', 'POST', { resetToken: verified.json.data.resetToken, newPassword: 'Reset2026x' })).status, 200);
  assert.equal((await reset.request('/auth/password-reset/confirm', 'POST', { resetToken: verified.json.data.resetToken, newPassword: 'Reset2026y' })).status, 422);
  assert.equal((await owner.request('/users/me')).status, 401);
  const after = new Client();
  await after.init();
  assert.equal((await after.request('/auth/login', 'POST', { identifier: email, password: 'Reset2026x' })).status, 200);
});

test('Đổi email cần mật khẩu + mã một lần; ảnh đại diện chỉ nhận ảnh đã upload', async () => {
  const client = new Client();
  await client.register(`mail${unique}@gmail.com`);
  const newEmail = `moi${unique}@gmail.com`;
  assert.equal((await client.request('/auth/email-change/request', 'POST', { newEmail, currentPassword: 'Wrong12345' })).status, 422);
  assert.equal((await client.request('/auth/email-change/request', 'POST', { newEmail: `signup${unique}@gmail.com`, currentPassword: password })).status, 409);
  assert.equal((await client.request('/auth/email-change/request', 'POST', { newEmail: 'x@', currentPassword: password })).status, 422);
  const challenge = (await client.request('/auth/email-change/request', 'POST', { newEmail: newEmail.toUpperCase(), currentPassword: password })).json.data;
  assert.equal(challenge.email, newEmail);
  const stranger = new Client();
  await stranger.register(`la${unique}@gmail.com`);
  assert.equal((await stranger.request('/auth/email-change/confirm', 'POST', { challengeId: challenge.challengeId, code: challenge.previewCode })).status, 422);
  const confirmed = await client.request('/auth/email-change/confirm', 'POST', { challengeId: challenge.challengeId, code: challenge.previewCode });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.json.data.user.email, newEmail);
  assert.equal((await client.request('/auth/email-change/confirm', 'POST', { challengeId: challenge.challengeId, code: challenge.previewCode })).status, 422);
  const relogin = new Client();
  await relogin.init();
  assert.equal((await relogin.request('/auth/login', 'POST', { identifier: newEmail, password })).status, 200);
  // Đổi email phải để lại audit cho ADMIN, chỉ chứa email đã che (không lộ địa chỉ đầy đủ hay mã).
  const auditor = new Client();
  await auditor.init();
  assert.equal((await auditor.request('/auth/login', 'POST', { identifier: 'admin.homecare@gmail.com', password })).status, 200);
  const emailAudit = (await auditor.request('/admin/audit-logs?action=EMAIL_CHANGED&pageSize=50')).json.data.items;
  const mine = emailAudit.find(item => item.actorId === String(confirmed.json.data.user.id));
  assert.ok(mine, 'đổi email phải ghi EMAIL_CHANGED');
  assert.deepEqual(mine.details, { oldEmail: 'm***@gmail.com', newEmail: 'm***@gmail.com', oldEmailNotified: false });
  assert.ok(!JSON.stringify(mine).includes(unique), 'audit không được chứa email đầy đủ');

  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), c => c.charCodeAt(0));
  const form = type => { const data = new FormData(); data.append('type', type); data.append('image', new Blob([png], { type: 'image/png' }), 'avatar.png'); return data; };
  assert.equal((await client.request('/api/uploads/images', 'POST', form('products'))).status, 403);
  const avatar = await client.request('/api/uploads/images', 'POST', form('avatars'));
  assert.equal(avatar.status, 201);
  // URL ảnh do client ghép từ API_URL; cùng đường dẫn nhưng ở site khác thì bị từ chối.
  const avatarUrl = `${baseUrl}${avatar.json.data.image_url}`;
  assert.equal((await client.request('/users/me', 'PATCH', { avatarUrl: 'https://evil.test/a.png' })).status, 422);
  assert.equal((await client.request('/users/me', 'PATCH', { avatarUrl: `https://evil.test${avatar.json.data.image_url}` })).status, 422);
  assert.equal((await client.request('/users/me', 'PATCH', { avatarUrl })).json.data.avatarUrl, avatarUrl);
  assert.equal((await client.request('/users/me', 'PATCH', { avatarUrl: '' })).json.data.avatarUrl, '');
});

test('Mật khẩu trên 72 byte không được cắt cụt khi đăng ký và đăng nhập', async () => {
  const email = `longpass${unique}@gmail.com`;
  const prefix72 = 'aA1' + 'x'.repeat(69);
  const originalPassword = prefix72 + 'original-tail';
  const differentPassword = prefix72 + 'different-tail';
  const owner = new Client();
  assert.equal((await owner.register(email, { password: originalPassword })).status, 201);

  const different = new Client();
  await different.init();
  assert.equal((await different.request('/auth/login', 'POST', { identifier: email, password: differentPassword })).status, 401);

  const original = new Client();
  await original.init();
  assert.equal((await original.request('/auth/login', 'POST', { identifier: email, password: originalPassword })).status, 200);

  const changedPassword = prefix72 + 'changed-tail';
  assert.equal((await original.request('/auth/password/change', 'POST', { currentPassword: originalPassword, newPassword: changedPassword })).status, 200);
  const changed = new Client();
  await changed.init();
  assert.equal((await changed.request('/auth/login', 'POST', { identifier: email, password: differentPassword })).status, 401);
  assert.equal((await changed.request('/auth/login', 'POST', { identifier: email, password: changedPassword })).status, 200);

  const reset = new Client();
  await reset.init();
  const challenge = (await reset.request('/auth/password-reset/request', 'POST', { contact: email })).json.data;
  const verified = await reset.request('/auth/password-reset/verify', 'POST', { challengeId: challenge.challengeId, code: challenge.previewCode });
  assert.equal(verified.status, 200, `Password reset OTP verification failed with ${verified.status}: ${verified.json.message || 'no message'}`);
  const resetPassword = prefix72 + 'reset-tail';
  assert.equal((await reset.request('/auth/password-reset/confirm', 'POST', { resetToken: verified.json.data.resetToken, newPassword: resetPassword })).status, 200);
  const afterReset = new Client();
  await afterReset.init();
  assert.equal((await afterReset.request('/auth/login', 'POST', { identifier: email, password: differentPassword })).status, 401);
  assert.equal((await afterReset.request('/auth/login', 'POST', { identifier: email, password: resetPassword })).status, 200);

  const oversized = new Client();
  await oversized.init();
  assert.equal((await oversized.request('/auth/register', 'POST', { fullName: 'QA oversized password', email: `oversize${unique}@gmail.com`, password: 'a1'.repeat(5000) })).status, 422);

  const admin = new Client();
  await admin.init();
  assert.equal((await admin.request('/auth/login', 'POST', { identifier: 'admin.homecare@gmail.com', password })).status, 200);
  const adminPassword = prefix72 + 'admin-tail';
  const created = await admin.request('/admin/users', 'POST', { fullName: 'QA long password staff', email: `stafflong${unique}@gmail.com`, role: 'SALES', password: adminPassword });
  assert.equal(created.status, 201);
  const staff = new Client();
  await staff.init();
  assert.equal((await staff.request('/auth/staff/login', 'POST', { identifier: created.json.data.email, password: differentPassword })).status, 401);
  assert.equal((await staff.request('/auth/staff/login', 'POST', { identifier: created.json.data.email, password: adminPassword })).status, 200);
});

test('Mã OTP giới hạn theo tài khoản dù mở phiên mới; không đăng ký chồng phiên; audit đổi/đặt lại mật khẩu', async () => {
  const email = `otp${unique}@gmail.com`;
  const owner = new Client();
  assert.equal((await owner.register(email)).status, 201);
  const userId = (await owner.request('/auth/me')).json.data.user.id;

  // Đã đăng nhập thì không tạo tài khoản mới chồng lên phiên hiện tại.
  const stacked = await owner.request('/auth/register', 'POST', { fullName: 'Chồng phiên', email: `stack${unique}@gmail.com`, phone: freshPhone(), password });
  assert.equal(stacked.status, 409);
  assert.equal((await owner.request('/auth/me')).json.data.user.email, email);

  const changedPassword = 'DoiMatKhau2026';
  assert.equal((await owner.request('/auth/password/change', 'POST', { currentPassword: password, newPassword: changedPassword })).status, 200);

  // Đổi email: phiên thứ hai của cùng tài khoản không gửi thêm mã trong 30 giây.
  assert.equal((await owner.request('/auth/email-change/request', 'POST', { newEmail: `otpnew${unique}@gmail.com`, currentPassword: changedPassword })).status, 200);
  const ownerAgain = new Client();
  await ownerAgain.init();
  assert.equal((await ownerAgain.request('/auth/login', 'POST', { identifier: email, password: changedPassword })).status, 200);
  const emailBlocked = await ownerAgain.request('/auth/email-change/request', 'POST', { newEmail: `otpother${unique}@gmail.com`, currentPassword: changedPassword });
  assert.equal(emailBlocked.status, 429);

  // Quên mật khẩu: mở phiên mới không vượt được thời gian chờ của tài khoản.
  const first = new Client();
  await first.init();
  const challenge = await first.request('/auth/password-reset/request', 'POST', { contact: email });
  assert.equal(challenge.status, 200);
  const second = new Client();
  await second.init();
  const blocked = await second.request('/auth/password-reset/request', 'POST', { contact: email });
  assert.equal(blocked.status, 429);
  assert.match(blocked.json.message, /giây/);
  const verified = await first.request('/auth/password-reset/verify', 'POST', { challengeId: challenge.json.data.challengeId, code: challenge.json.data.previewCode });
  assert.equal((await first.request('/auth/password-reset/confirm', 'POST', { resetToken: verified.json.data.resetToken, newPassword: 'DatLaiMatKhau2026' })).status, 200);

  const admin = new Client();
  await admin.staff('ADMIN');
  const actions = {};
  for (const action of ['PASSWORD_CHANGED', 'PASSWORD_RESET_REQUESTED', 'PASSWORD_RESET']) {
    const rows = (await admin.request(`/admin/audit-logs?action=${action}&entityType=auth&pageSize=100`)).json.data.items.filter(row => String(row.entityId) === String(userId));
    actions[action] = rows;
    assert.equal(rows.length, 1, `${action} phải có đúng một dòng`);
  }
  assert.equal(String(actions.PASSWORD_CHANGED[0].actorId), String(userId));
  assert.equal(actions.PASSWORD_RESET_REQUESTED[0].actorId, null, 'người yêu cầu đặt lại chưa đăng nhập');
  assert.equal(String(actions.PASSWORD_RESET[0].actorId), String(userId));
  const details = JSON.stringify(Object.values(actions));
  assert.doesNotMatch(details, new RegExp(`${challenge.json.data.previewCode}|DatLaiMatKhau|DoiMatKhau|resetToken`));
});

test('CSRF đổi sau đăng nhập; nhân viên không tự đổi email; tối đa 20 địa chỉ; 405 kèm Allow', async () => {
  // Token lấy trước khi đăng nhập (có thể đã lộ) không dùng được sau khi đăng nhập.
  const customer = new Client();
  await customer.init();
  const before = customer.token;
  const email = `limit${unique}@gmail.com`;
  assert.equal((await customer.register(email)).status, 201);
  assert.notEqual(customer.token, before, 'token CSRF phải đổi khi đăng nhập/đăng ký');
  const stale = await customer.request('/users/me', 'PATCH', { fullName: 'Khách cũ' }, { 'X-CSRF-Token': before });
  assert.equal(stale.status, 403);
  assert.equal((await customer.request('/users/me', 'PATCH', { fullName: 'Khách mới' })).status, 200);

  const staffLogin = new Client();
  await staffLogin.init();
  const staffBefore = staffLogin.token;
  assert.equal((await staffLogin.request('/auth/staff/login', 'POST', { identifier: 'sales.homecare@gmail.com', password })).status, 200);
  assert.notEqual(staffLogin.token, staffBefore);
  // Email nhân viên do ADMIN quản lý; API cũng chặn, không chỉ giao diện.
  assert.equal((await staffLogin.request('/auth/email-change/request', 'POST', { newEmail: `sales${unique}@gmail.com`, currentPassword: password })).status, 403);

  const address = { recipientName: 'Khách test', phone: '0901111111', addressLine: '1 Đường demo', province: 'Hà Nội' };
  for (let index = 0; index < 20; index += 1) {
    assert.equal((await customer.request('/users/me/addresses', 'POST', { ...address, addressLine: `${index + 1} Đường demo` })).status, 201);
  }
  const full = await customer.request('/users/me/addresses', 'POST', address);
  assert.equal(full.status, 422);
  assert.match(full.json.message, /tối đa 20 địa chỉ/);
  const kept = (await customer.request('/users/me/addresses')).json.data;
  assert.equal(kept.length, 20);
  // Sửa địa chỉ đã có vẫn được khi đã đủ 20.
  assert.equal((await customer.request(`/users/me/addresses/${kept[1].id}`, 'PATCH', { addressLine: 'Đã sửa' })).status, 200);

  // RFC 9110: 405 phải cho biết phương thức hợp lệ.
  for (const [client, path, method, allow] of [
    [customer, '/users/me', 'DELETE', 'GET, PATCH'],
    [customer, '/users/me/addresses', 'PUT', 'GET, POST'],
    [customer, `/users/me/addresses/${kept[1].id}`, 'GET', 'PATCH, DELETE'],
    [staffLogin, '/admin/users', 'DELETE', 'GET, POST'],
    [staffLogin, '/admin/users/1/status', 'POST', 'PATCH'],
  ]) {
    const response = await fetch(baseUrl + path, { method, headers: { Cookie: Object.entries(client.cookies).map(([name, value]) => `${name}=${value}`).join('; '), 'X-CSRF-Token': client.token } });
    assert.equal(response.status, 405, `${method} ${path}`);
    assert.equal(response.headers.get('allow'), allow, `${method} ${path}`);
  }
});

