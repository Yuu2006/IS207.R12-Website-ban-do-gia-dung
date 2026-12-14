import { statusLabels } from '../../services/order-ui-data.js';

// Màu ngữ nghĩa thống nhất: chờ = vàng, đang xử lý = navy nhạt, hoàn tất = xanh lá, hủy/lỗi = accent-sale.
const tones = {
  pending: 'bg-status-pending text-status-on-pending',
  progress: 'bg-status-progress text-status-on-progress',
  done: 'bg-status-done text-status-on-done',
  error: 'bg-status-error text-accent-sale',
};

const orderTone = { pending: 'pending', confirmed: 'progress', preparing: 'progress', shipping: 'progress', delivered: 'done', completed: 'done', cancelled: 'error' };

export default function StatusPill({ tone = 'progress', children }) {
  return <span className={`inline-flex shrink-0 items-center rounded-sm px-gutter-sm py-[2px] text-label-md whitespace-nowrap ${tones[tone] || tones.progress}`}>{children}</span>;
}

export function OrderStatusPill({ status }) {
  return <StatusPill tone={orderTone[status]}>{statusLabels[status] || status}</StatusPill>;
}
