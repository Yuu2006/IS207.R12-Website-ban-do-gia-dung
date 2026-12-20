import DateField from './DateField.jsx';

// Label, yêu cầu bắt buộc và lỗi theo trường dùng chung cho hồ sơ/địa chỉ; ngày dùng DateField dd/mm/yyyy.
export default function FormField({ id, label, value, onChange, error, required = false, type, ...inputProps }) {
  const common = { id, required, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined };
  return <div className="hc-field"><label htmlFor={id}>{label}{required && <span aria-label="bắt buộc"> *</span>}</label>
    {type === 'date' || type === 'datetime-local'
      ? <DateField {...common} {...inputProps} withTime={type === 'datetime-local'} value={value} onChange={onChange} />
      : <input {...common} type={type} value={value} onChange={event => onChange(event.target.value)} {...inputProps} />}
    {error && <p className="hc-field-error" id={`${id}-error`}>{error}</p>}</div>;
}
