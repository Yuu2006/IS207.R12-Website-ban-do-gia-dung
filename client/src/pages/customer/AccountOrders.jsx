import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../context/auth-context.js';
import OrderHistory from './OrderHistory.jsx';
import './order-workspace.css';

// Đơn hàng trong khu tài khoản (/account/orders, /account/orders/:orderId); giữ nguyên logic OrderHistory.
export default function AccountOrders() {
  const { orderId } = useParams();
  const { user } = useAuth();
  useEffect(() => {
    document.title = `${orderId ? 'Chi tiết đơn hàng' : 'Đơn hàng của tôi'} · HomeCare`;
    window.scrollTo(0, 0);
  }, [orderId]);
  return <div className="order-app order-app--account">
    <OrderHistory key={`${user?.id ?? 'guest'}-${orderId ?? 'list'}`} detail={Boolean(orderId)} />
  </div>;
}
