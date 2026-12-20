// Ô ngày hiển thị dd/mm/yyyy (và HH:mm khi có giờ), không phụ thuộc locale trình duyệt.
// Giá trị giữ ở dạng ISO như input native: YYYY-MM-DD hoặc YYYY-MM-DDTHH:MM.
const DATE_PATTERN = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const DATETIME_PATTERN = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/;

export function isoToDisplay(iso = '', withTime = false) {
  const [date = '', time = ''] = String(iso).split('T');
  const [year, month, day] = date.split('-');
  if (!year || !month || !day) return '';
  return withTime && time ? `${day}/${month}/${year} ${time.slice(0, 5)}` : `${day}/${month}/${year}`;
}

// Chỉ nhận ngày thật (kể cả 29/02 năm nhuận); chuỗi chưa đủ hoặc sai trả về ''.
export function displayToIso(text = '', withTime = false) {
  const match = (withTime ? DATETIME_PATTERN : DATE_PATTERN).exec(String(text).trim());
  if (!match) return '';
  const [, day, month, year, hour = '00', minute = '00'] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return '';
  if (Number(hour) > 23 || Number(minute) > 59) return '';
  const isoDate = `${year}-${month}-${day}`;
  return withTime ? `${isoDate}T${hour}:${minute}` : isoDate;
}
