import { createContext, useContext } from 'react';
import { Outlet } from 'react-router-dom';

export const RouteTransitionContext = createContext({ pathname: '/', direction: null });

// Áp dụng hiệu ứng trượt đồng bộ (.hc-route-transition--forward/backward) khi chuyển trang.
export function RouteTransition({ children, className = '' }) {
  const { pathname, direction } = useContext(RouteTransitionContext);
  const classes = [
    'hc-route-transition',
    direction ? `hc-route-transition--${direction}` : '',
    className,
  ].filter(Boolean).join(' ');
  return (
    <div key={pathname} className={classes}>
      {children ?? <Outlet />}
    </div>
  );
}
