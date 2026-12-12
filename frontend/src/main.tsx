import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ApiProvider } from './api/ApiContext';
import type { CommuteXApi, DemoControls } from './api/api';
import { DemoApi, type KeyValueStore } from './api/demo/demoApi';
import { AdminApi } from './api/adminApi';
import { devServerControls, HttpApi } from './api/httpApi';
import { SessionProvider } from './auth/SessionContext';
import { applyStoredTheme } from './components/layouts';
import { ToastProvider } from './components/Toast';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/motion.css';

applyStoredTheme();

/** localStorage when it works (private windows can refuse it), otherwise memory for this page only. */
function browserStore(): KeyValueStore | undefined {
  try {
    localStorage.setItem('commutex.probe', '1');
    localStorage.removeItem('commutex.probe');
    return localStorage;
  } catch {
    return undefined;
  }
}

// VITE_API_MODE=demo runs the whole site in the browser with sample data (no server needed, e.g. for a static preview).
// Otherwise it talks to the CommuteX server at /api (in development, Vite forwards /api to localhost:4000).
let api: CommuteXApi;
let demo: DemoControls | null;
let admin: AdminApi | null = null;
if (import.meta.env.VITE_API_MODE === 'demo') {
  const d = new DemoApi({ storage: browserStore(), latencyMs: 250 });
  api = d;
  demo = d;
} else {
  const http = new HttpApi('/api');
  api = http;
  admin = new AdminApi(http);
  if (import.meta.env.VITE_DEMO_SITE === 'on') demo = { ...devServerControls('/api'), kind: 'sharedDemo' };
  else demo = import.meta.env.DEV ? devServerControls('/api') : null;
}

if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ApiProvider api={api} demo={demo} admin={admin}>
        <SessionProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </SessionProvider>
      </ApiProvider>
    </BrowserRouter>
  </StrictMode>,
);
