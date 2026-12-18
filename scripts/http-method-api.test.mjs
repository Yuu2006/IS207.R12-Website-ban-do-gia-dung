import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Client, baseUrl, password } from './api-test-client.mjs';

// Kiểm bảng server/routes/api-allowed-methods.php với router thật: phương thức trong bảng phải được route nhận
// (không phải 404 "Endpoint chưa tồn tại" hay 405), phương thức ngoài bảng phải trả 405 kèm Allow đúng bảng.
// Phương thức đúng chỉ gọi bằng phiên ẩn danh có CSRF (route cần đăng nhập dừng ở 401/403, route công khai gặp
// body rỗng thì 422) nên không ghi dữ liệu. Phương thức sai thử lần lượt các vai trò vì vài route kiểm quyền trước
// phương thức; route không nhận phương thức đó nên cũng không ghi gì. Chỉ chạy trên database thử nghiệm.
const source = readFileSync(new URL('../server/routes/api-allowed-methods.php', import.meta.url), 'utf8');
const table = [...source.matchAll(/\['#\^(\/api\/[^#]+)\$#D', '([A-Z, ]+)'\]/g)].map(([, pattern, allow]) => ({
  path: pattern.replaceAll('[1-9][0-9]{0,18}', '1'),
  allow,
}));
const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

test('Mọi route /api trong bảng: đúng phương thức được nhận, sai phương thức trả 405 kèm Allow', async () => {
  assert.ok(table.length >= 60, `chỉ đọc được ${table.length} dòng trong bảng`);
  const anonymous = new Client();
  await anonymous.init();
  const sessions = [anonymous];
  for (const role of ['ADMIN', 'SALES', 'WAREHOUSE', 'TECHNICIAN']) {
    const staff = new Client();
    assert.equal((await staff.staff(role)).status, 200, `đăng nhập ${role}`);
    sessions.push(staff);
  }
  const customer = new Client();
  await customer.init();
  assert.equal((await customer.request('/auth/login', 'POST', { identifier: 'customer.homecare@gmail.com', password })).status, 200);
  sessions.push(customer);
  const send = async (client, method, path) => {
    const body = method === 'GET' || method === 'DELETE' ? undefined : '{}';
    const cookie = Object.entries(client.cookies).map(([name, value]) => `${name}=${value}`).join('; ');
    const response = await fetch(baseUrl + path, { method, body, headers: { Cookie: cookie, 'X-CSRF-Token': client.token, ...(body ? { 'Content-Type': 'application/json' } : {}) } });
    const json = await response.json();
    assert.ok(response.status < 500, `${method} ${path} → ${response.status} ${json.message}`);
    return { status: response.status, allow: response.headers.get('allow'), message: json.message };
  };
  for (const { path, allow } of table) {
    assert.doesNotMatch(path, /[\\()[\]{}?*+|^$]/, `không dựng được đường dẫn mẫu cho ${path}`);
    const allowed = allow.split(', ');
    for (const method of methods) {
      if (allowed.includes(method)) {
        const response = await send(anonymous, method, path);
        assert.ok(response.status !== 405 && !(response.status === 404 && response.message === 'Endpoint chưa tồn tại.'), `${method} ${path} có trong bảng nhưng route không nhận (${response.status})`);
        continue;
      }
      let response;
      for (const client of sessions) {
        response = await send(client, method, path);
        if (response.status !== 401 && response.status !== 403) break;
      }
      assert.equal(response.status, 405, `${method} ${path} không có trong bảng nhưng route vẫn nhận (${response.status} ${response.message})`);
      assert.equal(response.allow, allow, `${method} ${path}`);
    }
  }
  // Đường dẫn không có thật vẫn 404.
  assert.equal((await send(anonymous, 'GET', '/api/khong-ton-tai')).status, 404);
});
