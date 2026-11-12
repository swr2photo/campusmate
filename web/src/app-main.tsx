import { mountApp } from './mount';
import { AppPage } from './app/AppPage';
import { NewVersionBanner } from './app/NewVersionBanner';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js');
  });
}

const blockPinchZoom = (event: Event) => event.preventDefault();
document.addEventListener('gesturestart', blockPinchZoom, { passive: false });
document.addEventListener('gesturechange', blockPinchZoom, { passive: false });
document.addEventListener('gestureend', blockPinchZoom, { passive: false });
document.addEventListener(
  'touchmove',
  (event: TouchEvent) => {
    if (event.touches.length > 1) event.preventDefault();
  },
  { passive: false },
);

mountApp(
  <>
    <AppPage />
    <NewVersionBanner />
  </>,
);
