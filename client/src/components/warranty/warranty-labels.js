// Nhãn, tông màu và hàm định dạng thuần dùng chung cho mọi màn hình bảo hành (không gọi API).

export const requestStatusLabels = {
  SUBMITTED: 'Chờ tiếp nhận', ACCEPTED: 'Đã tiếp nhận', ASSIGNED: 'Đã phân công', DIAGNOSING: 'Đang chẩn đoán',
  IN_WARRANTY: 'Trong bảo hành', OUT_OF_WARRANTY: 'Ngoài bảo hành', QUOTED: 'Chờ xác nhận báo giá', REPAIRING: 'Đang sửa chữa',
  REPLACING: 'Đang đổi máy', COMPLETED: 'Đã xử lý xong', RETURNED: 'Đã trả thiết bị', CANCELLED: 'Đã hủy',
  REJECTED: 'Bị từ chối', CLOSED_UNREPAIRED: 'Đóng, không sửa',
};

// Mô tả ngắn cho khách ở đầu trang chi tiết: "đang ở đâu" và "bước tiếp theo".
export const requestStatusHints = {
  SUBMITTED: 'Cửa hàng sẽ xem và tiếp nhận yêu cầu của bạn.',
  ACCEPTED: 'Yêu cầu đã được tiếp nhận, đang sắp xếp kỹ thuật viên.',
  ASSIGNED: 'Đã có kỹ thuật viên phụ trách. Vui lòng giữ liên lạc theo lịch hẹn.',
  DIAGNOSING: 'Kỹ thuật viên đang kiểm tra thiết bị.',
  IN_WARRANTY: 'Lỗi thuộc diện bảo hành, bạn không phải trả phí.',
  OUT_OF_WARRANTY: 'Lỗi ngoài bảo hành. Cửa hàng sẽ gửi báo giá để bạn xác nhận.',
  QUOTED: 'Có báo giá sửa chữa. Hãy xem và chọn đồng ý hoặc từ chối.',
  REPAIRING: 'Thiết bị đang được sửa chữa.',
  REPLACING: 'Thiết bị được đổi máy mới, kho đang chuẩn bị.',
  COMPLETED: 'Đã xử lý xong, cửa hàng sẽ bàn giao thiết bị.',
  RETURNED: 'Hoàn tất. Cảm ơn bạn đã sử dụng dịch vụ.',
  CANCELLED: 'Bạn đã hủy yêu cầu này.',
  REJECTED: 'Yêu cầu không được tiếp nhận. Xem lý do ở dòng thời gian.',
  CLOSED_UNREPAIRED: 'Yêu cầu đã đóng vì bạn không đồng ý báo giá.',
};

export const statusTones = {
  SUBMITTED: 'warn', ACCEPTED: 'info', ASSIGNED: 'info', DIAGNOSING: 'info', IN_WARRANTY: 'success', OUT_OF_WARRANTY: 'warn',
  QUOTED: 'warn', REPAIRING: 'info', REPLACING: 'info', COMPLETED: 'success', RETURNED: 'success', CANCELLED: 'neutral',
  REJECTED: 'danger', CLOSED_UNREPAIRED: 'neutral',
};

export const termLabels = { ACTIVE: 'Còn hạn', EXPIRING: 'Sắp hết hạn', EXPIRED: 'Hết hạn' };
export const termTones = { ACTIVE: 'success', EXPIRING: 'warn', EXPIRED: 'danger' };
export const methodLabels = { ONSITE: 'Sửa tại nhà', DROP_OFF: 'Mang tới cửa hàng' };
export const slotLabels = { MORNING: '08:00–12:00', AFTERNOON: '13:00–17:00', EVENING: '17:00–20:00' };
export const slotOptions = Object.entries(slotLabels).map(([value, label]) => [value, `${label} (${{ MORNING: 'Sáng', AFTERNOON: 'Chiều', EVENING: 'Tối' }[value]})`]);
export const decisionLabels = { UNDECIDED: 'Chưa kết luận', IN_WARRANTY: 'Trong bảo hành', OUT_OF_WARRANTY: 'Ngoài bảo hành' };

// Nhãn nút theo trạng thái đích; chỉ các đích server cho phép mới được hiển thị (request.actions.transitions).
export const actionLabels = {
  ACCEPTED: 'Tiếp nhận', REJECTED: 'Từ chối', CANCELLED: 'Hủy yêu cầu', ASSIGNED: 'Phân công', DIAGNOSING: 'Bắt đầu chẩn đoán',
  IN_WARRANTY: 'Kết luận: trong bảo hành', OUT_OF_WARRANTY: 'Kết luận: ngoài bảo hành', REPAIRING: 'Bắt đầu sửa chữa',
  REPLACING: 'Đề xuất đổi máy mới', COMPLETED: 'Hoàn tất', RETURNED: 'Xác nhận trả máy',
};
// Bước cần xác nhận kỹ vì không hoàn tác được hoặc tác động tới kho.
export const confirmHints = {
  REJECTED: 'Khách sẽ nhận thông báo kèm lý do này.',
  REPLACING: 'Kho sẽ được báo xuất một máy mới để đổi cho khách.',
  COMPLETED: 'Xác nhận đã xử lý xong thiết bị.',
  RETURNED: 'Xác nhận đã bàn giao thiết bị cho khách. Yêu cầu sẽ được đóng.',
};

const datePattern = /^(\d{4})-(\d{2})-(\d{2})/;
// '2026-12-31' → '31/12/2026'; không đổi múi giờ vì đây là ngày thuần.
export function formatDate(value) {
  const parts = typeof value === 'string' ? value.match(datePattern) : null;
  return parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : '—';
}
// Thời điểm ISO UTC → giờ Việt Nam.
export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
// Số tiền dạng chuỗi thập phân của server ('1550000.00') → '1.550.000 ₫' bằng số nguyên, không qua float.
export function formatMoney(value) {
  const whole = String(value ?? '0').split('.')[0].replace(/\D/g, '') || '0';
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')} ₫`;
}
export function termText(term) {
  if (!term) return '';
  if (term.status === 'EXPIRED') return `Đã hết hạn ${term.daysOverdue} ngày`;
  return term.daysLeft === 0 ? 'Hết hạn hôm nay' : `Còn ${term.daysLeft} ngày`;
}
export const newIdempotencyKey = () => `war-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

// Lỗi API → { message, code, fields } để form hiện lỗi từng trường và giữ nguyên dữ liệu đã nhập.
export function readApiError(error) {
  const { code, ...rest } = error?.errors && typeof error.errors === 'object' ? error.errors : {};
  const fields = Object.fromEntries(Object.entries(rest).filter(([, value]) => typeof value === 'string'));
  return { message: error?.message || 'Yêu cầu chưa thực hiện được.', code: code || '', fields, extra: rest };
}

// Ảnh minh họa lỗi: kiểm tra phía client để báo sớm; server vẫn kiểm tra lại MIME thực.
export const imageRules = { maxFiles: 5, maxBytes: 5 * 1024 * 1024, types: ['image/jpeg', 'image/png', 'image/webp'] };
export function validateImages(files, existing = 0) {
  if (existing + files.length > imageRules.maxFiles) return `Tối đa ${imageRules.maxFiles} ảnh.`;
  const bad = files.find(file => !imageRules.types.includes(file.type));
  if (bad) return `"${bad.name}" không phải ảnh JPG, PNG hoặc WebP.`;
  const big = files.find(file => file.size > imageRules.maxBytes);
  return big ? `"${big.name}" lớn hơn 5MB.` : '';
}
