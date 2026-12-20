import { Search } from 'lucide-react';
import { useId } from 'react';

// Khối giao diện dùng chung cho trang nhân viên theo admin-template (lớp .ad-* nằm trong styles/admin-template.css).

export function PageHead({ title, subtitle, children }) {
  return <header className="ad-head"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{children && <div className="ad-head-actions">{children}</div>}</header>;
}

export function SearchBox({ label, placeholder, value, onChange, onSubmit, submitLabel = 'Tìm', disabled = false }) {
  const input = (
    <label className="ad-search">
      <Search size={18} aria-hidden="true" />
      <input
        type="search"
        name="search-filter"
        autoComplete="off"
        placeholder={placeholder}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={event => onChange(event.target.value)}
      />
    </label>
  );
  if (!onSubmit) return input;
  return (
    <form
      className="ad-search-form"
      role="search"
      onSubmit={event => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {input}
      <button className="hc-button ad-search-btn" type="submit" disabled={disabled}>
        {submitLabel}
      </button>
    </form>
  );
}

// options: [[giá trị, nhãn]]; bấm lại chip đang chọn không bỏ chọn.
export function Chips({ label, options, value, onChange, disabled = false }) {
  return <div className="ad-chips" role="group" aria-label={label}>{options.map(([key, text]) => <button key={key} type="button" className={`ad-chip${value === key ? ' on' : ''}`} aria-pressed={value === key} disabled={disabled} onClick={() => onChange(key)}>{text}</button>)}</div>;
}

// cols: [{ key, label, width, render(row) }]; bảng dạng lưới của template, cuộn ngang khi hẹp.
// nowrap: mỗi ô một dòng, chữ dài cắt bằng dấu "…" (col.title(row) cho tooltip đầy đủ); minCol: bề rộng tối thiểu của cột co giãn.
export function DataTable({ label, cols, rows, rowKey, bare = false, empty, nowrap = false, minCol = 140, fit = false }) {
  const widths = cols.map(col => col.width || 'minmax(0, 1fr)');
  const style = { gridTemplateColumns: widths.join(' ') };
  // Cột px giữ nguyên, cột co giãn tối thiểu minCol; thấp hơn thì bảng cuộn ngang thay vì bóp chữ.
  // fit: không đặt minWidth, bảng co vừa khung và chữ tự xuống dòng.
  const minWidth = fit ? undefined : widths.reduce((sum, width) => sum + (/^\d+px$/.test(width) ? parseInt(width, 10) : minCol) + 16, 40);
  const table = <div className="ad-scroll"><div role="table" aria-label={label} className={nowrap ? 'ad-table--nowrap' : undefined} style={{ minWidth }}>
    <div role="row" className="ad-row ad-hd" style={style}>{cols.map(col => <span role="columnheader" key={col.key}>{col.label}</span>)}</div>
    {rows.length === 0 && empty && <div className="ad-empty-row" role="row"><div role="cell">{empty}</div></div>}
    {rows.map(row => <div role="row" className="ad-row" style={style} key={rowKey(row)}>{cols.map(col => <div role="cell" key={col.key} title={col.title?.(row)}>{col.render(row)}</div>)}</div>)}
  </div></div>;
  return bare ? table : <section className="hc-card ad-card">{table}</section>;
}

export function EmptyCard({ children }) {
  return <section className="hc-card ad-card ad-empty"><p>{children}</p></section>;
}

// Thẻ có tiêu đề, phụ đề và liên kết/hành động ở góc phải (khối "card" của template).
export function Card({ title, subtitle, action, className = '', children }) {
  const id = useId();
  return <section className={`hc-card ${className}`} aria-labelledby={id}><div className="ad-card-head"><div><h2 id={id}>{title}</h2>{subtitle && <span className="ad-sub">{subtitle}</span>}</div>{action}</div>{children}</section>;
}

// Thẻ chỉ số; value null/undefined (đang tải hoặc chưa có nguồn) hiện "—", không dùng số mẫu.
export function KpiCard({ label, value, children }) {
  return <div className="hc-card ad-kpi"><small>{label}</small><b>{value ?? '—'}</b>{children}</div>;
}
