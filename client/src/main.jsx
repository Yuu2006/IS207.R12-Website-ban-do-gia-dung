import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles/tokens.css';
import './components/ui/ui.css';
import './styles.css';
import './styles/typography.css';
import './styles/staff-theme.css';
import { createImageErrorHandler } from './utils/image-retry.js';

// Capture phase: image error events do not bubble, and this must run before component onError fallbacks.
document.addEventListener('error', createImageErrorHandler(), true);

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
