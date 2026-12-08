import { requestApi } from './http-client.js';

// ADM-PRO-01: ADMIN quản lý voucher; checkout tự kiểm lại thời hạn, đơn tối thiểu và lượt dùng khi khách áp mã.
export const listVouchers = () => requestApi('/api/admin/vouchers');
export const listVoucherUsages = () => requestApi('/api/admin/vouchers/usages');
export const createVoucher = voucher => requestApi('/api/admin/vouchers', { method: 'POST', body: voucher });
export const updateVoucher = (id, voucher) => requestApi(`/api/admin/vouchers/${encodeURIComponent(id)}`, { method: 'PATCH', body: voucher });

// Biểu mẫu (chuỗi) → body API; ô trống thành null, số lượt thành số nguyên, tiền giữ chuỗi DECIMAL.
export function voucherPayload(form, { includeCode = true } = {}) {
  const count = value => value === '' ? null : Number(value);
  const percent = form.type === 'percent';
  return {
    ...(includeCode ? { code: form.code } : {}),
    discountType: percent ? 'PERCENT' : 'FIXED',
    discountValue: form.value,
    maxDiscount: percent && form.max !== '' ? form.max : null,
    minOrderAmount: form.minOrder === '' ? '0' : form.minOrder,
    usageLimit: count(form.limit),
    perCustomerLimit: count(form.perUser),
    startsOn: form.start,
    endsOn: form.end,
    isActive: form.active,
  };
}
