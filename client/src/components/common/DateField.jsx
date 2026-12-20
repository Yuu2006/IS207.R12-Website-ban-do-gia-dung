import { useEffect, useState } from 'react';
import { displayToIso, isoToDisplay } from '../../utils/date-format.js';

// Thay input type="date"/"datetime-local": trình duyệt tiếng Anh hiển thị mm/dd/yyyy, ô này luôn là dd/mm/yyyy.
// value/onChange dùng ISO như input native; chuỗi chưa đủ hoặc không phải ngày thật thì onChange nhận ''.
export default function DateField({ id, value = '', onChange, withTime = false, min, max, ...inputProps }) {
  const [text, setText] = useState(() => isoToDisplay(value, withTime));
  const [touched, setTouched] = useState(false);

  // Chỉ đồng bộ khi cha đổi giá trị theo cách khác với chữ đang gõ (ví dụ mở form sửa hoặc reset).
  useEffect(() => {
    setText(current => (displayToIso(current, withTime) === value ? current : isoToDisplay(value, withTime)));
  }, [value, withTime]);

  const iso = displayToIso(text, withTime);
  const format = withTime ? 'dd/mm/yyyy hh:mm' : 'dd/mm/yyyy';
  const isBefore = Boolean(min) && iso < min.slice(0, 10);
  const isAfter = Boolean(max) && iso > max.slice(0, 10);
  let hint = '';
  if (touched && text.trim() && !iso) hint = `Nhập ngày theo dạng ${format}.`;
  else if (iso && (isBefore || isAfter)) {
    const bounds = min && max ? `từ ${isoToDisplay(min)} đến ${isoToDisplay(max)}` : min ? `từ ${isoToDisplay(min)} trở đi` : `đến ${isoToDisplay(max)}`;
    hint = `Ngày phải ${bounds}.`;
  }

  return <>
    <input id={id} type="text" inputMode="numeric" autoComplete="off" placeholder={format} maxLength={withTime ? 16 : 10} {...inputProps} value={text}
      onChange={event => { setText(event.target.value); onChange?.(displayToIso(event.target.value, withTime)); }}
      onBlur={() => setTouched(true)} aria-invalid={hint || inputProps['aria-invalid'] ? true : undefined}
      aria-describedby={[inputProps['aria-describedby'], hint && id ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined} />
    {hint && <small id={id ? `${id}-hint` : undefined} className="hc-field-error" role="alert">{hint}</small>}
  </>;
}
