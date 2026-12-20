import { customerReturnPath } from './customer-session.js';

// Kiểm tra form tài khoản phía giao diện; backend luôn kiểm tra lại cùng quy tắc.
export function normalizeContact(value) {
  const contact = String(value ?? '').trim();
  return contact.includes('@') ? contact.toLowerCase() : contact.replace(/[\s.\-]/g, '').replace(/^\+84/, '0');
}

// Read the submitted controls so browser autofill cannot leave stale React credentials in the request.
// Passwords are preserved verbatim, including whitespace and Unicode.
export function loginCredentialsFromForm(formData) {
  const identifier = formData.get('identifier');
  const password = formData.get('password');
  return {
    identifier: normalizeContact(typeof identifier === 'string' ? identifier : ''),
    password: typeof password === 'string' ? password : '',
  };
}

const ALLOWED_EMAIL_DOMAINS = ['gmail.com', 'gm.uit.edu.vn'];
const VN_MOBILE_PREFIX = /^(03[2-9]|05[25689]|07[06-9]|08[1-9]|09[0-9])\d{7}$/;

// Kiểm tra email chi tiết theo từng lỗi; chỉ chấp nhận @gmail.com và @gm.uit.edu.vn.
export function emailError(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return 'Vui lòng nhập email.';
  if (raw.length > 255) return 'Email vượt quá 255 ký tự.';
  if (/\s/.test(raw)) return 'Email không được chứa khoảng trắng.';
  const parts = raw.split('@');
  if (parts.length !== 2) return 'Email phải chứa đúng một ký tự @.';
  const [local, domain] = parts;
  if (!local) return 'Thiếu tên tài khoản trước ký tự @.';
  if (!domain) return 'Thiếu tên miền sau ký tự @.';
  if (local.length > 64) return 'Tên email trước @ tối đa 64 ký tự.';
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return 'Tên email trước @ không được bắt đầu/kết thúc bằng dấu chấm hoặc có hai dấu chấm liên tiếp.';
  }
  if (!/^[a-zA-Z0-9._+-]+$/.test(local)) {
    return 'Tên email trước @ chỉ được dùng chữ không dấu, số và các ký tự . _ + -.';
  }
  if (!ALLOWED_EMAIL_DOMAINS.includes(domain.toLowerCase())) {
    return 'Email chỉ chấp nhận định dạng @gmail.com hoặc @gm.uit.edu.vn.';
  }
  return '';
}

// Kiểm tra số điện thoại di động Việt Nam chi tiết theo từng lỗi.
export function phoneError(value, required = false) {
  const raw = String(value ?? '').trim();
  if (!raw) return required ? 'Vui lòng nhập số điện thoại.' : '';
  const phone = normalizeContact(raw);
  if (!/^\d+$/.test(phone)) return 'Số điện thoại chỉ được chứa chữ số.';
  if (!phone.startsWith('0')) return 'Số điện thoại phải bắt đầu bằng số 0.';
  if (phone.length < 10) return 'Số điện thoại chưa đủ 10 chữ số (cần đúng 10 chữ số).';
  if (phone.length > 10) return 'Số điện thoại vượt quá 10 chữ số (cần đúng 10 chữ số).';
  if (!VN_MOBILE_PREFIX.test(phone)) {
    return 'Đầu số không đúng định dạng di động Việt Nam (chỉ hỗ trợ 03, 05, 07, 08, 09 hợp lệ).';
  }
  return '';
}

// Cùng quy tắc CUS-01 với PHP: mật khẩu có chữ và số, dài 8–200 byte UTF-8.
export function passwordError(value) {
  const byteLength = typeof value === 'string' ? new TextEncoder().encode(value).length : 0;
  return typeof value === 'string' && byteLength >= 8 && byteLength <= 200 && /\p{L}/u.test(value) && /\d/.test(value)
    ? '' : 'Mật khẩu cần 8–200 byte UTF-8, gồm cả chữ và số.';
}

export function registerErrors(values) {
  const errors = {};
  if (!values.fullName?.trim() || values.fullName.trim().length > 150) errors.fullName = 'Hãy nhập họ và tên (tối đa 150 ký tự).';
  const email = emailError(values.email);
  if (email) errors.email = email;
  const phone = phoneError(values.phone, false);
  if (phone) errors.phone = phone;
  const password = passwordError(values.password);
  if (password) errors.password = password;
  if (values.confirmPassword !== values.password) errors.confirmPassword = 'Mật khẩu xác nhận chưa khớp.';
  return errors;
}

// Đổi email đăng nhập (CUS-04): email mới hợp lệ, khác email hiện tại và có mật khẩu hiện tại.
export function emailChangeErrors(values, currentEmail) {
  const errors = {};
  const email = emailError(values.newEmail);
  if (email) errors.newEmail = email;
  else if (normalizeContact(values.newEmail) === normalizeContact(currentEmail)) errors.newEmail = 'Email mới trùng email hiện tại.';
  if (!values.currentPassword) errors.currentPassword = 'Hãy nhập mật khẩu hiện tại.';
  return errors;
}

// Email đăng nhập không sửa ở form hồ sơ; ngày sinh dạng YYYY-MM-DD, không ở tương lai.
export function profileErrors(values, today = new Date().toISOString().slice(0, 10)) {
  const errors = {};
  if (!values.fullName?.trim() || values.fullName.trim().length > 150) errors.fullName = 'Họ và tên bắt buộc, tối đa 150 ký tự.';
  const phone = phoneError(values.phone, false);
  if (phone) errors.phone = phone;
  if (values.birthDate && (!/^\d{4}-\d{2}-\d{2}$/.test(values.birthDate) || values.birthDate > today || values.birthDate < '1900-01-01')) errors.birthDate = 'Ngày sinh chưa hợp lệ.';
  return errors;
}

export function addressErrors(values) {
  const errors = {};
  for (const [field, label, limit] of [['recipientName', 'Tên người nhận', 150], ['addressLine', 'Địa chỉ cụ thể', 255], ['province', 'Tỉnh / thành phố', 100]]) {
    if (!values[field]?.trim() || values[field].trim().length > limit) errors[field] = `${label} bắt buộc, tối đa ${limit} ký tự.`;
  }
  const phone = phoneError(values.phone, true);
  if (phone) errors.phone = phone;
  for (const field of ['district', 'ward']) if (String(values[field] || '').length > 100) errors[field] = 'Tối đa 100 ký tự.';
  if (typeof values.isDefault !== 'boolean') errors.isDefault = 'Giá trị địa chỉ mặc định chưa hợp lệ.';
  return errors;
}

// Chỉ quay lại đường dẫn nội bộ cùng site sau đăng nhập, không nhận URL ngoài.
export function safeReturnPath(path) {
  return typeof path === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(path) && !path.includes('/../') ? path : '';
}

// Chỉ quay lại đường dẫn cũ khi thuộc đúng không gian vai trò vừa đăng nhập (tránh Kho/Sales bị đẩy sang /admin/*).
export function roleReturnPath(role, path, fallback) {
  const target = safeReturnPath(path);
  if (!target) return fallback;
  const rolePrefix = { ADMIN: '/admin', SALES: '/sales', WAREHOUSE: '/warehouse', TECHNICIAN: '/technician' }[role];
  if (rolePrefix) {
    const adminShared = role === 'ADMIN' && /^\/(sales\/(orders|rentals|returns)|warehouse\/(inventory|history))(\/|$)/.test(target);
    const allowed = target === rolePrefix || target.startsWith(`${rolePrefix}/`) || adminShared || /^\/(notifications|profile)(\/|$)/.test(target);
    return allowed ? target : fallback;
  }
  return /^\/(admin|sales|warehouse|technician)(\/|$)/.test(target) ? fallback : target;
}

// Đích sau khi đăng nhập; LoginForm và GuestRoute dùng chung để không điều hướng hai nơi khác nhau.
// home: bản đồ trang chủ theo vai trò; location: { state: { returnTo, from }, search } của trang /login.
export function postLoginPath(role, home, location = {}) {
  const { returnTo, from } = location.state || {};
  if (role && role !== 'CUSTOMER') return roleReturnPath(role, from, home[role] || '/');
  const redirect = new URLSearchParams(location.search || '').get('redirect');
  return returnTo ? customerReturnPath(returnTo) : roleReturnPath('CUSTOMER', from || redirect, home.CUSTOMER);
}
