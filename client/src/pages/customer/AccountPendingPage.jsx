import { CalendarClock, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import AccountSection, { AccountEmpty, outlineButton } from '../../components/account/AccountSection.jsx';

// Bảo hành (SPEC-WARRANTY-REPAIR) và Đơn thuê (SPEC-RENTAL) chưa có API trên nhánh này: hiện "Chưa có dữ liệu", không để trang trắng.
const pages = {
  warranty: {
    icon: ShieldCheck,
    title: 'Bảo hành',
    description: 'Yêu cầu bảo hành và lịch sử sửa chữa thiết bị của bạn.',
    note: 'Khi bạn gửi yêu cầu bảo hành, tiến trình xử lý sẽ hiển thị tại đây. Thời hạn bảo hành của từng thiết bị xem trong mục Thiết bị của tôi.',
    links: [['/account/devices', 'Thiết bị của tôi'], ['/warranty', 'Chính sách bảo hành']],
  },
  rentals: {
    icon: CalendarClock,
    title: 'Đơn thuê',
    description: 'Các đơn thuê thiết bị và lịch giao/thu hồi.',
    note: 'Khi bạn thuê thiết bị, đơn thuê và lịch hẹn sẽ hiển thị tại đây.',
    links: [['/products', 'Xem sản phẩm']],
  },
};

export default function AccountPendingPage({ kind }) {
  const page = pages[kind];
  return <AccountSection eyebrow="Tài khoản" title={page.title} description={page.description}>
    <AccountEmpty icon={page.icon} title="Chưa có dữ liệu" action={<div className="mt-gutter-sm flex flex-wrap justify-center gap-gutter-sm">{page.links.map(([to, label]) => <Link key={to} to={to} className={outlineButton}>{label}</Link>)}</div>}>
      {page.note}
    </AccountEmpty>
  </AccountSection>;
}
