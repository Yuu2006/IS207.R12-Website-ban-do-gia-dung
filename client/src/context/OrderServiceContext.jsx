import { createContext, useContext, useState } from 'react';
import { getSession } from '../services/auth-service.js';
import { createOrderService } from '../services/order-service.js';
import { createMockOrderService } from '../services/order-mock-service.js';

export const OrderServiceContext = createContext(null);

const cartMutations = ['addCartItem', 'updateCartItem', 'removeCartItem', 'reorder', 'createOrder'];

// Báo cho header cập nhật số trên icon giỏ sau mỗi thay đổi giỏ thành công; không đổi chữ ký service.
export function withCartEvents(service, target = globalThis) {
  const wrapped = { ...service };
  for (const name of cartMutations) {
    if (typeof service[name] !== 'function') continue;
    wrapped[name] = async (...args) => {
      const result = await service[name](...args);
      if (typeof target?.dispatchEvent === 'function' && typeof Event === 'function') target.dispatchEvent(new Event('hc:cart-updated'));
      return result;
    };
  }
  return wrapped;
}

// Mặc định dùng HTTP thật; fixture chỉ được bật rõ ràng trong development, không fallback khi API lỗi.
export function OrderServiceProvider({ children }) {
  const [service] = useState(() => withCartEvents(import.meta.env.DEV && import.meta.env.VITE_ORDER_API_MODE === 'mock'
    ? createMockOrderService({ getCustomer: async () => (await getSession())?.user })
    : createOrderService()));
  return <OrderServiceContext.Provider value={service}>{children}</OrderServiceContext.Provider>;
}

export function useOrderService() {
  const service = useContext(OrderServiceContext);
  if (!service) throw new Error('OrderServiceProvider is required.');
  return service;
}
