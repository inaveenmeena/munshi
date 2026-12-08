import { createRoot } from 'react-dom/client';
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
