import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker for offline caching & automatic Vercel PWA updates
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    const checkUpdate = () => {
      registration.update().catch(() => {});
    };
    window.setInterval(checkUpdate, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkUpdate();
    });
  },
});

createRoot(document.getElementById('root')!).render(<App />);
