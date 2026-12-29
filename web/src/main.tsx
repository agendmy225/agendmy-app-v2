import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { reloadOnNewVersion } from './components/LoadGuard';
import { reconnectOnReturn } from './lib/live';
import { setupIosAppScroll } from './lib/scroll';
import 'material-icons/iconfont/filled.css';
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
import '@fontsource/roboto/700.css';
import './styles.css';

reloadOnNewVersion();
reconnectOnReturn();
setupIosAppScroll();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
