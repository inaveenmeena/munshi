import { createRoot } from 'react-dom/client';
// Inter for Latin text and every number (clear at small sizes, equal-width digits for money),
// Noto Sans Devanagari for Hindi (drawn to sit with Inter), Noto Sans Tamil for Tamil.
// Bundled, not from a CDN; the browser only fetches the scripts a page actually uses.
import '@fontsource-variable/inter/opsz.css';
import '@fontsource-variable/noto-sans-devanagari/index.css';
import '@fontsource/noto-sans-tamil/400.css';
import '@fontsource/noto-sans-tamil/600.css';
import '@fontsource/noto-sans-tamil/700.css';
import '@fontsource/noto-sans-tamil/800.css';
import './styles.css';
import { App } from './App.jsx';
import { Toaster } from './ui.jsx';

const root = createRoot(document.getElementById('root'));
// The test page never mounts App, so no shop data, offline queue or save handlers run there.
if (location.pathname === '/voice-lab') import('./voice-lab/VoiceLab.jsx').then(({ VoiceLab }) => root.render(<VoiceLab />));
else root.render(
  <Toaster>
    <App />
  </Toaster>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
