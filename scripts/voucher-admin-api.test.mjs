import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from './api-test-client.mjs';

// ADM-PRO-01 trên API PHP + MySQL thật (cần seed 001 + 007). Mỗi lần chạy tạo mã mới; voucher thử được tắt cuối test.
const unique = `${Date.now()}`.slice(-8);
const vnDate = offset => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(Date.now() + offset * 86400000));

test('Chỉ ADMIN quản lý voucher; kiểm tra dữ liệu, mã trùng, tổng lượt và ghi audit', async () => {
  const anonymous = new Client(); await anonymous.init();
  assert.equal((await anonymous.request('/api/admin/vouchers')).status, 401);
  for (const role of ['SALES', 'WAREHOUSE']) {
    const staff = new Client(); await staff.staff(role);
    assert.equal((await staff.request('/api/admin/vouchers')).status, 403, role);
    assert.equal((await staff.request('/api/admin/vouchers', 'POST', {})).status, 403, role);
  }
  const admin = new Client(); await admin.staff('ADMIN');
  assert.equal((await admin.request('/api/admin/vouchers', 'POST', {}, { 'X-CSRF-Token': 'bad' })).status, 403);

  const seeded = (await admin.request('/api/admin/vouchers')).json.data.items;
  const byCode = Object.fromEntries(seeded.map(item => [item.code, item]));
  assert.equal(byCode.KHAITRUONG10.status, 'RUNNING');
  assert.equal(byCode.HETLUOT.status, 'ENDED', 'hết lượt tính là đã kết thúc');
  assert.equal(byCode.HETHAN.status, 'ENDED');
  assert.equal(byCode.TETSALE.status, 'UPCOMING');
  assert.equal(byCode.TAMTAT.status, 'INACTIVE');
  assert.equal(typeof byCode.GIAM500K.discountValue, 'string', 'tiền giữ chuỗi DECIMAL');

  const invalid = await admin.request('/api/admin/vouchers', 'POST', { code: 'ab', discountType: 'PERCENT', discountValue: '150', startsOn: vnDate(1), endsOn: vnDate(0), usageLimit: 0 });
  assert.equal(invalid.status, 422);
  assert.deepEqual(Object.keys(invalid.json.errors).sort(), ['code', 'discountValue', 'endsOn', 'usageLimit']);
  assert.equal((await admin.request('/api/admin/vouchers', 'POST', { code: `X${unique}`, discountType: 'FIXED', discountValue: 1.5, startsOn: vnDate(0), endsOn: vnDate(1) })).status, 422, 'tiền không nhận float');
  assert.equal((await admin.request('/api/admin/vouchers', 'POST', { code: `X${unique}`, usedCount: 5 })).status, 422, 'không nhận trường lạ');

  const code = `T${unique}`;
  const body = { code: code.toLowerCase(), discountType: 'PERCENT', discountValue: '10', maxDiscount: '500000', minOrderAmount: '2000000', usageLimit: 5, perCustomerLimit: 1, startsOn: vnDate(0), endsOn: vnDate(30), isActive: true };
  const created = await admin.request('/api/admin/vouchers', 'POST', body);
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const voucher = created.json.data;
  assert.equal(voucher.code, code, 'mã chuẩn hóa chữ hoa');
  assert.equal(voucher.status, 'RUNNING');
  assert.equal(voucher.usedCount, 0);
  assert.equal(voucher.startsOn, body.startsOn);
  assert.equal(voucher.endsOn, body.endsOn);
  assert.equal(voucher.startsAt.endsWith('17:00:00Z'), true, '00:00 giờ Việt Nam = 17:00 UTC hôm trước');
  assert.equal((await admin.request('/api/admin/vouchers', 'POST', body)).status, 409);

  assert.equal((await admin.request(`/api/admin/vouchers/${voucher.id}`, 'PATCH', { ...body })).status, 422, 'không đổi mã');
  const { code: _code, ...patch } = body;
  const hetluot = byCode.HETLUOT;
  const below = await admin.request(`/api/admin/vouchers/${hetluot.id}`, 'PATCH', { discountType: hetluot.discountType, discountValue: hetluot.discountValue, minOrderAmount: hetluot.minOrderAmount, usageLimit: hetluot.usedCount - 1, startsOn: hetluot.startsOn, endsOn: hetluot.endsOn, isActive: hetluot.isActive });
  assert.equal(below.status, 422);
  assert.ok(below.json.errors.usageLimit);
  assert.equal((await admin.request('/api/admin/vouchers/99999999', 'PATCH', patch)).status, 404);

  const disabled = await admin.request(`/api/admin/vouchers/${voucher.id}`, 'PATCH', { ...patch, discountType: 'FIXED', discountValue: '200000', maxDiscount: '1', isActive: false });
  assert.equal(disabled.status, 200, JSON.stringify(disabled.json));
  assert.equal(disabled.json.data.status, 'INACTIVE');
  assert.equal(disabled.json.data.maxDiscount, null, 'giảm cố định không giữ mức trần');

  const audit = (await admin.request(`/admin/audit-logs?entityType=voucher&action=VOUCHER_UPDATED`)).json.data;
  assert.ok(audit.items.some(item => Number(item.entityId ?? item.entity_id) === voucher.id), 'ghi audit khi sửa voucher');
  const usages = await admin.request('/api/admin/vouchers/usages');
  assert.equal(usages.status, 200);
  assert.ok(Array.isArray(usages.json.data.items));
});
