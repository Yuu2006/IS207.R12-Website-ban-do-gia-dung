import { API_URL, requestApi, uploadImage } from './http-client.js';

export const RENTAL_STATUS_META = {
  PENDING_PAYMENT: { label: 'Chờ thanh toán VNPay', tone: 'warn', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  PENDING_CONFIRM: { label: 'Chờ xác nhận (COD)', tone: 'warn', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  CONFIRMED_PENDING: { label: 'Đã trả tiền · Chờ xác nhận', tone: 'info', badgeClass: 'bg-sky-100 text-sky-800 border-sky-200' },
  CONFIRMED: { label: 'Đã xác nhận · Chờ giao', tone: 'info', badgeClass: 'bg-blue-100 text-blue-800 border-blue-200' },
  DELIVERED: { label: 'Đang cho thuê', tone: 'ok', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  OVERDUE: { label: 'Trễ hạn thu hồi', tone: 'danger', badgeClass: 'bg-red-100 text-red-800 border-red-300' },
  RETURNED: { label: 'Đã thu hồi · Chờ kiểm tra', tone: 'info', badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  INSPECTED: { label: 'Đã kiểm tra · Chờ hoàn cọc', tone: 'warn', badgeClass: 'bg-purple-100 text-purple-800 border-purple-200' },
  CLOSED: { label: 'Hoàn tất & đóng đơn', tone: 'ok', badgeClass: 'bg-slate-100 text-slate-800 border-slate-200' },
  CANCELLED: { label: 'Đã hủy', tone: 'mute', badgeClass: 'bg-gray-100 text-gray-600 border-gray-200' },
};

export const RENTAL_PAYMENT_STATUS_META = {
  UNPAID: { label: 'Chưa thanh toán', badgeClass: 'bg-gray-100 text-gray-700' },
  PAID: { label: 'Đã thu tiền (không còn cọc hoàn)', badgeClass: 'bg-emerald-100 text-emerald-800' },
  DEPOSIT_HELD: { label: 'Đã thanh toán & đang giữ cọc', badgeClass: 'bg-blue-100 text-blue-800' },
  DEPOSIT_REFUNDED: { label: 'Đã hoàn đủ 100% tiền cọc', badgeClass: 'bg-emerald-100 text-emerald-800' },
  PARTIALLY_REFUNDED: { label: 'Đã hoàn một phần tiền cọc', badgeClass: 'bg-amber-100 text-amber-800' },
  REFUNDED: { label: 'Đã hoàn toàn bộ tiền (mô phỏng)', badgeClass: 'bg-slate-100 text-slate-800' },
};

export const INSPECTION_CONDITION_LABELS = {
  OK: 'Bình thường',
  MINOR_DAMAGE: 'Hư hỏng nhẹ',
  MAJOR_DAMAGE: 'Hư hỏng nặng / loại bỏ',
};

// YYYY-MM-DD (API) -> dd/mm/yyyy, the format used everywhere else on the site. Non-ISO input is returned untouched.
export function formatDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (value ?? '—');
}

export function formatVnd(amount) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Number(amount || 0));
}

export function calculatePreviewSettlement(depositTotal, lateFee, damageFee) {
  const deposit = Math.max(0, Number(depositTotal || 0));
  const deductions = Math.max(0, Number(lateFee || 0)) + Math.max(0, Number(damageFee || 0));
  return {
    refund: Math.max(0, deposit - deductions),
    owed: Math.max(0, deductions - deposit),
  };
}

export function resolveRentalImageUrl(value) {
  if (!value) return '';
  return /^https?:\/\//i.test(value) ? value : `${API_URL}${value.startsWith('/') ? value : `/${value}`}`;
}

export function todayHoChiMinhString(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find(p => p.type === 'year')?.value;
  const month = parts.find(p => p.type === 'month')?.value;
  const day = parts.find(p => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

export function addDaysString(dateString, days) {
  const [y, m, d] = String(dateString).split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

export function diffDaysInclusive(startDate, endDate) {
  if (!startDate || !endDate) return 0;
  const [sy, sm, sd] = String(startDate).split('-').map(Number);
  const [ey, em, ed] = String(endDate).split('-').map(Number);
  const ms = Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd);
  return Math.floor(ms / 86400000) + 1;
}

export function generateIdempotencyKey(prefix = 'rnt') {
  const uuid = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${uuid}`;
}

function buildQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, String(value).trim());
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export function listRentalProducts(params = {}, { signal } = {}) {
  return requestApi(`/api/rentals/products${buildQuery(params)}`, { signal });
}

let rentableIdsPromise = null;

/**
 * Fetches the set of product IDs that currently have at least one active rental SKU.
 * Never throws: returns an empty Set if the rental API or database tables are unavailable (RENT-UI-06).
 */
export function loadRentableProductIds() {
  rentableIdsPromise ??= listRentalProducts({ page_size: 1 })
    .then(result => {
      const ids = Array.isArray(result?.rentableProductIds)
        ? result.rentableProductIds
        : (Array.isArray(result?.items) ? result.items.map(item => item.productId) : []);
      return new Set(ids.map(String));
    })
    .catch(() => {
      rentableIdsPromise = null;
      return new Set();
    });
  return rentableIdsPromise;
}

export function checkRentalAvailability({ variantId, start, end, qty = 1 }, { signal } = {}) {
  return requestApi(`/api/rentals/availability${buildQuery({ variant_id: variantId, start, end, qty })}`, { signal });
}

export function quoteRental(input, { signal } = {}) {
  return requestApi('/api/rentals/quote', {
    method: 'POST',
    signal,
    body: {
      variantId: String(input.variantId),
      startDate: input.startDate,
      endDate: input.endDate,
      quantity: Number(input.quantity),
      addressId: String(input.addressId),
      paymentMethod: input.paymentMethod,
    },
  });
}

// Never sends prices, deposits, or totals from UI; backend computes authoritative money.
export async function createRental(input, { idempotencyKey, signal } = {}) {
  const key = idempotencyKey || generateIdempotencyKey('rental-create');
  const result = await requestApi('/api/rentals', {
    method: 'POST',
    signal,
    headers: { 'Idempotency-Key': key },
    body: {
      variantId: String(input.variantId),
      startDate: input.startDate,
      endDate: input.endDate,
      quantity: Number(input.quantity),
      addressId: String(input.addressId),
      paymentMethod: input.paymentMethod,
      termsAccepted: Boolean(input.termsAccepted),
      ...(input.quoteFingerprint ? { quoteFingerprint: input.quoteFingerprint } : {}),
      ...(input.note ? { note: input.note } : {}),
    },
  });
  if (result?.payment?.redirectUrl) {
    const parsed = new URL(result.payment.redirectUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'sandbox.vnpayment.vn') {
      throw new Error('Liên kết chuyển hướng VNPay không hợp lệ.');
    }
  }
  return result;
}

export function listRentals(params = {}, { signal } = {}) {
  return requestApi(`/api/rentals${buildQuery(params)}`, { signal });
}

export function getRental(rentalId, { signal } = {}) {
  return requestApi(`/api/rentals/${encodeURIComponent(String(rentalId))}`, { signal });
}

export function transitionRental(rentalId, input, { idempotencyKey, signal } = {}) {
  const key = idempotencyKey || generateIdempotencyKey(`rental-tr-${rentalId}`);
  return requestApi(`/api/rentals/${encodeURIComponent(String(rentalId))}/transitions`, {
    method: 'POST',
    signal,
    headers: { 'Idempotency-Key': key },
    body: input,
  });
}

export function inspectRental(rentalId, input, { idempotencyKey, signal } = {}) {
  const key = idempotencyKey || generateIdempotencyKey(`rental-ins-${rentalId}`);
  return requestApi(`/api/rentals/${encodeURIComponent(String(rentalId))}/inspection`, {
    method: 'POST',
    signal,
    headers: { 'Idempotency-Key': key },
    body: input,
  });
}

export function extendRental(rentalId, input, { idempotencyKey, signal } = {}) {
  const key = idempotencyKey || generateIdempotencyKey(`rental-ext-${rentalId}`);
  return requestApi(`/api/rentals/${encodeURIComponent(String(rentalId))}/extend`, {
    method: 'POST',
    signal,
    headers: { 'Idempotency-Key': key },
    body: input,
  });
}

export function listAdminRentalConfigs(params = {}, { signal } = {}) {
  return requestApi(`/api/admin/rental-configs${buildQuery(params)}`, { signal });
}

export function getAdminRentalConfig(variantId, { signal } = {}) {
  return requestApi(`/api/admin/rental-configs/${encodeURIComponent(String(variantId))}`, { signal });
}

export function saveAdminRentalConfig(variantId, input, { signal } = {}) {
  return requestApi(`/api/admin/rental-configs/${encodeURIComponent(String(variantId))}`, {
    method: 'PUT',
    signal,
    body: input,
  });
}

export async function uploadRentalPhoto(file) {
  const uploadedUrl = await uploadImage(file, 'rentals');
  const parsed = new URL(uploadedUrl, API_URL);
  if (parsed.origin !== new URL(API_URL).origin) {
    throw new Error('Ảnh biên bản phải thuộc máy chủ HomeCare.');
  }
  return parsed.pathname;
}
