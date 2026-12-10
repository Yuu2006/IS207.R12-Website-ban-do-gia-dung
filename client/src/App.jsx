import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { AuthContext } from './context/auth-context.js';
import { OrderServiceProvider } from './context/OrderServiceContext.jsx';
import AppRoutes from './routes/AppRoutes.jsx';
import './styles/app-shell.css';
import './styles/admin-template.css';

// Tài khoản giả lập, chỉ dùng khi chạy Vite development.
const previewUser = {
  id: 'admin-preview',
  role: 'ADMIN',
  fullName: 'Admin Preview',
  name: 'Admin Preview',
  email: 'admin-preview@example.test',
};

function AppContent() {
  const isAdminPreview =
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).get('preview') === 'admin';

  const app = (
    <OrderServiceProvider>
      <AppRoutes />
    </OrderServiceProvider>
  );

  if (isAdminPreview) {
    return (
      <AuthContext.Provider
        value={{
          user: previewUser,
          loading: false,
          error: '',
          refreshSession: async () => previewUser,
          signOut: async () => {},
        }}
      >
        {app}
      </AuthContext.Provider>
    );
  }

  return <AuthProvider>{app}</AuthProvider>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}