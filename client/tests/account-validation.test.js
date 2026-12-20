import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressErrors, emailChangeErrors, emailError, loginCredentialsFromForm, normalizeContact, passwordError, phoneError, postLoginPath, profileErrors, registerErrors, roleReturnPath, safeReturnPath } from '../src/utils/account-validation.js';

const address = { recipientName: 'Khách demo', phone: '+84 901 234 567', addressLine: '12 Đường thử nghiệm', province: 'TP. Hồ Chí Minh', district: '', ward: '', isDefault: false };

test('contact normalization matches PHP normalizeContact', () => {
  assert.equal(normalizeContact(' Customer.HomeCare@Gmail.COM '), 'customer.homecare@gmail.com');
  assert.equal(normalizeContact('+84 901.234-567'), '0901234567');
});

test('password rule mirrors backend: 8–200 UTF-8 bytes with letters and digits', () => {
  for (const ok of ['abcdefg1', 'Mật khẩu 2026', 'Demo@1234567890!']) assert.equal(passwordError(ok), '', ok);
  assert.equal(passwordError('a1'.repeat(100)), '');
  for (const bad of ['', 'abc1', 'abcdefgh', '12345678', 'a1'.repeat(101), 'a1'.repeat(99) + '😊', undefined]) assert.notEqual(passwordError(bad), '', String(bad));
});

test('registration requires name, valid email, matching password; phone optional', () => {
  const valid = { fullName: 'Khách mới', email: 'new.user@gmail.com', phone: '', password: 'abcdefg1', confirmPassword: 'abcdefg1' };
  assert.deepEqual(registerErrors(valid), {});
  assert.deepEqual(registerErrors({ ...valid, email: '23520001@gm.uit.edu.vn', phone: '0365099170' }), {});
  const errors = registerErrors({ ...valid, fullName: ' ', email: 'x@', phone: '123', confirmPassword: 'other' });
  assert.deepEqual(Object.keys(errors).sort(), ['confirmPassword', 'email', 'fullName', 'phone']);
});

test('email validation reports specific errors and enforces @gmail.com or @gm.uit.edu.vn', () => {
  assert.equal(emailError('tanvi@gmail.com'), '');
  assert.equal(emailError('23521782@gm.uit.edu.vn'), '');
  assert.match(emailError(''), /Vui lòng nhập email/);
  assert.match(emailError('a b@gmail.com'), /khoảng trắng/);
  assert.match(emailError('abc@@gmail.com'), /đúng một ký tự @/);
  assert.match(emailError('abc.gmail.com'), /đúng một ký tự @/);
  assert.match(emailError('.abc@gmail.com'), /dấu chấm/);
  assert.match(emailError('a..b@gmail.com'), /dấu chấm/);
  assert.match(emailError('tấn@gmail.com'), /chữ không dấu/);
  assert.match(emailError('user@gmail.com.vn.com'), /@gmail\.com hoặc @gm\.uit\.edu\.vn/);
  assert.match(emailError('user@yahoo.com'), /@gmail\.com hoặc @gm\.uit\.edu\.vn/);
});

test('Vietnam mobile phone validation reports specific errors per case', () => {
  for (const ok of ['0365099170', '0581234567', '0791234567', '0861234567', '0901234567', '+84 901 234 567']) {
    assert.equal(phoneError(ok, true), '', ok);
  }
  assert.match(phoneError('09012abc89', true), /chỉ được chứa chữ số/);
  assert.match(phoneError('9012345678', true), /bắt đầu bằng số 0/);
  assert.match(phoneError('09012345', true), /chưa đủ 10 chữ số/);
  assert.match(phoneError('01234567892', true), /vượt quá 10 chữ số/);
  assert.match(phoneError('0123456789', true), /Đầu số không đúng định dạng di động Việt Nam/);
  assert.match(phoneError('0212345678', true), /Đầu số không đúng định dạng di động Việt Nam/);
});

test('profile rejects future or malformed birth dates and bad phone', () => {
  assert.deepEqual(profileErrors({ fullName: 'A', phone: '', birthDate: '' }, '2026-10-16'), {});
  assert.deepEqual(Object.keys(profileErrors({ fullName: 'A', phone: '12', birthDate: '2026-10-17' }, '2026-10-16')).sort(), ['birthDate', 'phone']);
  assert.ok(profileErrors({ fullName: 'A', birthDate: '16/10/2000' }).birthDate);
});

test('email change requires a new valid email and the current password', () => {
  assert.deepEqual(emailChangeErrors({ newEmail: 'moi@gmail.com', currentPassword: 'x' }, 'cu@gmail.com'), {});
  assert.deepEqual(Object.keys(emailChangeErrors({ newEmail: 'moi@yahoo.com', currentPassword: '' }, 'cu@gmail.com')).sort(), ['currentPassword', 'newEmail']);
  assert.match(emailChangeErrors({ newEmail: ' CU@gmail.com ', currentPassword: 'x' }, 'cu@gmail.com').newEmail, /trùng email hiện tại/);
});

test('address requires recipient, phone, line, province and boolean default', () => {
  assert.deepEqual(addressErrors(address), {});
  assert.deepEqual(Object.keys(addressErrors({ ...address, recipientName: '', phone: '1', province: '', isDefault: 'true' })).sort(), ['isDefault', 'phone', 'province', 'recipientName']);
});

test('return path accepts only same-site paths', () => {
  for (const path of ['/profile', '/admin/products?tab=sku']) assert.equal(safeReturnPath(path), path);
  for (const path of [undefined, 'https://evil.test', '//evil.test', '/\\evil.test', '/a/../b', 'profile']) assert.equal(safeReturnPath(path), '', String(path));
});

test('roleReturnPath prevents redirecting into another role workspace after login', () => {
  assert.equal(roleReturnPath('WAREHOUSE', '/admin/care-rules', '/warehouse'), '/warehouse');
  assert.equal(roleReturnPath('WAREHOUSE', '/warehouse/inventory', '/warehouse'), '/warehouse/inventory');
  assert.equal(roleReturnPath('WAREHOUSE', '/notifications', '/warehouse'), '/notifications');
  assert.equal(roleReturnPath('ADMIN', '/admin/care-rules', '/admin'), '/admin/care-rules');
  assert.equal(roleReturnPath('CUSTOMER', '/admin/users', '/account'), '/account');
  assert.equal(roleReturnPath('CUSTOMER', '/orders', '/account'), '/orders');
});

test('postLoginPath: trang đăng nhập khi đã có phiên đưa về đúng nơi như sau khi đăng nhập', () => {
  const home = { CUSTOMER: '/account', ADMIN: '/admin', SALES: '/sales', WAREHOUSE: '/warehouse', TECHNICIAN: '/technician' };
  assert.equal(postLoginPath('SALES', home, {}), '/sales');
  assert.equal(postLoginPath('SALES', home, { state: { from: '/sales/returns' } }), '/sales/returns');
  assert.equal(postLoginPath('WAREHOUSE', home, { state: { from: '/admin/users' } }), '/warehouse');
  assert.equal(postLoginPath('CUSTOMER', home, { search: '' }), '/account');
  assert.equal(postLoginPath('CUSTOMER', home, { search: '?redirect=/account/orders' }), '/account/orders');
  assert.equal(postLoginPath('CUSTOMER', home, { search: '?redirect=https://evil.example' }), '/account');
  assert.equal(postLoginPath('CUSTOMER', home, { search: '?redirect=//evil.example' }), '/account');
  assert.equal(postLoginPath('CUSTOMER', home, { state: { returnTo: '/checkout' } }), '/checkout');
  assert.equal(postLoginPath('CUSTOMER', home, { state: { returnTo: '/admin/users' } }), '/orders');
  assert.equal(postLoginPath('ADMIN', home, { search: '?redirect=/account/orders' }), '/admin');
});

test('login reads current submitted controls after browser autofill rather than stale component state', () => {
  const previousState = { identifier: 'old@gmail.com', password: 'PreviousPassword1' };
  const formData = new FormData();
  formData.set('identifier', ' New.Customer@Gmail.COM ');
  formData.set('password', 'UpdatedPassword2!');
  const submitted = loginCredentialsFromForm(formData);
  assert.deepEqual(submitted, { identifier: 'new.customer@gmail.com', password: 'UpdatedPassword2!' });
  assert.notEqual(submitted.identifier, previousState.identifier);
  assert.notEqual(submitted.password, previousState.password);
});

test('login preserves intentional password whitespace and Unicode; no password normalization', () => {
  const formData = new FormData();
  formData.set('identifier', '+84 901.234-567');
  formData.set('password', ' MậtKhẩu123! ');
  assert.deepEqual(loginCredentialsFromForm(formData), { identifier: '0901234567', password: ' MậtKhẩu123! ' });
  assert.deepEqual(loginCredentialsFromForm(new FormData()), { identifier: '', password: '' });
});
