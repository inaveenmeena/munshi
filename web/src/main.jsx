import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App.jsx';
import { Munshi, Logo, Wordmark } from './Munshi.jsx';

// /?mascot shows the brand sheet: every expression and logo variant.
function BrandSheet() {
  const ex = ['default', 'listening', 'thinking', 'speaking', 'happy', 'concerned'];
  return (
    <main style={{ padding: 24, display: 'grid', gap: 24 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>{ex.map((e) => <figure key={e} style={{ margin: 0, textAlign: 'center' }}><Munshi expression={e} size={150} framed /><figcaption>{e}</figcaption></figure>)}</div>
      <div style={{ display: 'flex', gap: 20, alignItems: 'end', flexWrap: 'wrap' }}>
        <Logo size={56} /><Wordmark size={48} /><Munshi framed size={48} /><Munshi framed size={32} />
        <span style={{ background: '#252923', color: '#F7F3E9', '--mascot-fill': '#252923', padding: 12, borderRadius: 12 }}><Munshi framed size={48} /></span>
        <Munshi size={96} />
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')).render(new URLSearchParams(location.search).has('mascot') ? <BrandSheet /> : <App />);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
