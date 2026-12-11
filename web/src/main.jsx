import { createRoot } from 'react-dom/client';
// One type family for Hinglish and Hindi (Mukta draws Latin and Devanagari as one system,
// with equal-width digits for money), Noto Sans Tamil for Tamil. Bundled, not from a CDN.
import '@fontsource/mukta/400.css';
import '@fontsource/mukta/600.css';
import '@fontsource/mukta/700.css';
import '@fontsource/mukta/800.css';
import '@fontsource/noto-sans-tamil/400.css';
import '@fontsource/noto-sans-tamil/600.css';
import '@fontsource/noto-sans-tamil/700.css';
import '@fontsource/noto-sans-tamil/800.css';
import './styles.css';
import { App } from './App.jsx';
import { Toaster } from './ui.jsx';

createRoot(document.getElementById('root')).render(
  <Toaster>
    <App />
  </Toaster>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
