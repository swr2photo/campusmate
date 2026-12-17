import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/anuphan';
import './index.css';
import { WebErrorBoundary } from './components/web-error-boundary';

export function mountApp(node: ReactNode) {
  const applyScheme = (dark: boolean) => {
    document.documentElement.classList.toggle('dark', dark);
  };
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  if (mq) {
    applyScheme(mq.matches);
    mq.addEventListener?.('change', (event) => applyScheme(event.matches));
  }

  // Recover gracefully when a stale tab tries to load a Vite chunk replaced by a newer deploy.
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    const key = 'campusmate_chunk_reload_at';
    const last = Number(sessionStorage.getItem(key) || '0');
    if (Date.now() - last > 15_000) {
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  });

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <WebErrorBoundary>{node}</WebErrorBoundary>
    </StrictMode>,
  );
}
