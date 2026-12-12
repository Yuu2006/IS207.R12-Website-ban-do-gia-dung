import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { formatDate, formatMoney, imageRules, readApiError, requestStatusHints, requestStatusLabels, statusTones, termText, validateImages, actionLabels } from '../src/components/warranty/warranty-labels.js';
import { warrantyService } from '../src/services/warranty-service.js';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

// Mọi trạng thái server có phải có nhãn, gợi ý cho khách và tông màu để giao diện không hiện mã thô.
test('mọi trạng thái yêu cầu đều có nhãn, gợi ý và tông màu', () => {
  const statuses = ['SUBMITTED', 'ACCEPTED', 'ASSIGNED', 'DIAGNOSING', 'IN_WARRANTY', 'OUT_OF_WARRANTY', 'QUOTED', 'REPAIRING', 'REPLACING', 'COMPLETED', 'RETURNED', 'CANCELLED', 'REJECTED', 'CLOSED_UNREPAIRED'];
  for (const status of statuses) {
    assert.ok(requestStatusLabels[status], `nhãn ${status}`);
    assert.ok(requestStatusHints[status], `gợi ý ${status}`);
    assert.ok(statusTones[status], `tông ${status}`);
  }
  for (const target of ['ACCEPTED', 'REJECTED', 'CANCELLED', 'ASSIGNED', 'DIAGNOSING', 'IN_WARRANTY', 'OUT_OF_WARRANTY', 'REPAIRING', 'REPLACING', 'COMPLETED', 'RETURNED']) assert.ok(actionLabels[target], `nút ${target}`);
});

test('định dạng ngày, tiền và số ngày còn lại', () => {
  assert.equal(formatDate('2026-12-31'), '31/12/2026');
  assert.equal(formatDate(null), '—');
  assert.equal(formatMoney('1550000.00'), '1.550.000 ₫');
  assert.equal(formatMoney('0.30'), '0 ₫');
  assert.equal(formatMoney(undefined), '0 ₫');
  assert.equal(termText({ status: 'ACTIVE', daysLeft: 12, daysOverdue: 0 }), 'Còn 12 ngày');
  assert.equal(termText({ status: 'EXPIRING', daysLeft: 0, daysOverdue: 0 }), 'Hết hạn hôm nay');
  assert.equal(termText({ status: 'EXPIRED', daysLeft: 0, daysOverdue: 3 }), 'Đã hết hạn 3 ngày');
});

test('lỗi API tách mã máy đọc được khỏi lỗi từng trường', () => {
  const error = Object.assign(new Error('Thông tin yêu cầu chưa hợp lệ.'), { status: 422, errors: { code: 'WARRANTY_EXPIRED', acceptPaidRepair: 'Cần đồng ý.', requestId: 12 } });
  const parsed = readApiError(error);
  assert.equal(parsed.code, 'WARRANTY_EXPIRED');
  assert.deepEqual(parsed.fields, { acceptPaidRepair: 'Cần đồng ý.' });
  assert.equal(parsed.extra.requestId, 12);
  assert.deepEqual(readApiError(new Error('Mạng lỗi')).fields, {});
});

test('kiểm tra ảnh phía client: số lượng, định dạng, dung lượng', () => {
  const file = (name, type, size) => ({ name, type, size });
  assert.equal(validateImages([file('a.jpg', 'image/jpeg', 1000)], 0), '');
  assert.match(validateImages([file('a.jpg', 'image/jpeg', 1)], imageRules.maxFiles), /Tối đa 5/);
  assert.match(validateImages([file('a.gif', 'image/gif', 1)], 0), /không phải ảnh/);
  assert.match(validateImages([file('a.png', 'image/png', imageRules.maxBytes + 1)], 0), /lớn hơn 5MB/);
});

test('service gửi đúng đường dẫn, CSRF và Idempotency-Key', async () => {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method, headers: options.headers, body: options.body });
    const data = String(url).endsWith('/auth/me') ? { user: null, csrfToken: 'csrf-test' } : { request: { id: '9' }, items: [] };
    return new Response(JSON.stringify({ success: true, message: 'ok', data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  await warrantyService.lookup({ code: 'BH-20261209-ABC123' });
  await warrantyService.lookup({ serial: 'SN 1/2' });
  await warrantyService.listRequests({ status: 'SUBMITTED', q: '', page: 2 });
  await warrantyService.createRequest({ warrantyId: '5' }, 'key-1234567890abcdef');
  await warrantyService.transition('9', { to: 'ACCEPTED', version: 1 });
  await warrantyService.respondQuote('9', { accept: true, version: 3 });
  const byUrl = suffix => calls.find(call => call.url.endsWith(suffix));
  assert.ok(byUrl('/api/warranties/lookup?code=BH-20261209-ABC123'));
  assert.ok(byUrl('/api/warranties/lookup?serial=SN+1%2F2'), 'serial được mã hóa URL');
  assert.ok(byUrl('/api/warranty-requests?status=SUBMITTED&page=2'), 'bộ lọc rỗng bị bỏ');
  const create = byUrl('/api/warranty-requests');
  const created = calls.find(call => call.method === 'POST' && call.url.endsWith('/api/warranty-requests'));
  assert.equal(created.headers['Idempotency-Key'], 'key-1234567890abcdef');
  assert.equal(created.headers['X-CSRF-Token'], 'csrf-test');
  assert.ok(create);
  const transition = calls.find(call => call.url.endsWith('/api/warranty-requests/9/transitions'));
  assert.deepEqual(JSON.parse(transition.body), { to: 'ACCEPTED', version: 1 });
  assert.ok(calls.find(call => call.url.endsWith('/api/warranty-requests/9/quote/respond')));
});
