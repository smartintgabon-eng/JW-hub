import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let isRefreshing = false;

  const triggerSafeReload = () => {
    if (!hadController || isRefreshing) return;
    try {
      const lastReload = Number(sessionStorage.getItem('jw_pwa_last_reload') || '0');
      if (Date.now() - lastReload < 30000) return;
      sessionStorage.setItem('jw_pwa_last_reload', String(Date.now()));
    } catch {
      // Ignore storage restrictions
    }
    isRefreshing = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', triggerSafeReload);

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateSW(true).catch(() => {});
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;

      const checkForUpdate = () => {
        if (navigator.onLine === false) return;
        registration.update().catch(() => {});
      };

      // Check immediately on launch
      checkForUpdate();

      // Check periodically every 15 minutes
      setInterval(checkForUpdate, 15 * 60 * 1000);

      // Check when returning to the app or regaining connectivity
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkForUpdate();
        }
      });
      window.addEventListener('online', checkForUpdate);
    },
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <Analytics />
    <SpeedInsights />
  </React.StrictMode>,
);
