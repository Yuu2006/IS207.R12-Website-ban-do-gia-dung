import { useEffect } from 'react';

// Khung tiêu đề + nội dung dùng chung cho mọi trang trong khu tài khoản (UI-ACC-05).
export default function AccountSection({ eyebrow, title, description, actions, children, className = '', documentTitle = true }) {
  useEffect(() => {
    if (documentTitle && typeof title === 'string') document.title = `${title} · HomeCare`;
  }, [documentTitle, title]);
  return <section className={`acc-section min-w-0 ${className}`}>
    <header className="mb-gutter-lg flex flex-wrap items-end justify-between gap-gutter-md">
      <div className="min-w-0">
        {eyebrow && <p className="text-label-md uppercase tracking-wide text-light-on-surface-variant">{eyebrow}</p>}
        <h1 className="font-display text-headline-md text-light-on-surface">{title}</h1>
        {description && <p className="mt-gutter-xs max-w-2xl text-body-md text-light-on-surface-variant">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-gutter-sm">{actions}</div>}
    </header>
    {children}
  </section>;
}

// Thẻ chuẩn của khu tài khoản.
export function AccountCard({ as: Tag = 'div', className = '', children, ...props }) {
  return <Tag className={`rounded-2xl border border-light-outline-variant bg-light-surface-lowest p-gutter-lg ${className}`} {...props}>{children}</Tag>;
}

// Trạng thái rỗng/chưa có dữ liệu; không để trang trắng.
export function AccountEmpty({ icon: Icon, title, children, action }) {
  return <AccountCard className="flex flex-col items-center gap-gutter-sm py-section text-center">
    {Icon && <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full bg-light-surface-low text-light-primary"><Icon size={30} /></span>}
    <h2 className="text-title-lg text-light-on-surface">{title}</h2>
    {children && <div className="max-w-md text-body-md text-light-on-surface-variant">{children}</div>}
    {action}
  </AccountCard>;
}

export const primaryButton = 'inline-flex items-center justify-center gap-gutter-xs rounded-md bg-light-primary px-gutter-lg py-gutter-sm text-label-lg text-light-on-primary transition-colors hover:bg-light-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-50';
export const outlineButton = 'inline-flex items-center justify-center gap-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-lowest px-gutter-md py-gutter-sm text-label-lg text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-50';
