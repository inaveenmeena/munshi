import { useEffect, useRef, useState } from 'react';
import { api, flushQueue, queued, istToday } from '../lib.js';

export function useShopData({ bump, t, showToast, findCard, confirmAdvance }) {

  const [config, setConfig] = useState(null);
  const [data, setData] = useState({ snapshot: null, customers: [], products: [], todayTx: [] });
  const dataRef = useRef(data); dataRef.current = data; // read by the first-load retry timer
  const [loadFailed, setLoadFailed] = useState(false); // the first load could not reach the server
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [pendingSync, setPendingSync] = useState(queued().length);
  // Only the newest refresh() may write data, so a slow older one cannot hide a new entry.
  const refreshSeq = useRef(0);
  async function refresh() {
    const seq = ++refreshSeq.current;
    try {
      // The whole day, not a page of it: Close the day and the Home split add these up.
      const [snapshot, customers, products, todayTx] = await Promise.all([
        api('/api/snapshot'), api('/api/customers'), api('/api/products'), api(`/api/transactions?date=${istToday()}&limit=5000`),
      ]);
      if (seq !== refreshSeq.current) return;
      setData({ snapshot, customers, products, todayTx });
      setOnline(true);
      setLoadFailed(false);
    } catch (e) {
      if (e.network) setOnline(false);
      setLoadFailed(true);
    }
  }

  const syncing = useRef(false);
  const [rejected, setRejected] = useState(() => queued().some(q => q.rejected));
  async function sync(retry = false) {
    if (syncing.current || !queued().length) return;
    syncing.current = true;
    let r;
    try { r = await flushQueue({ retry, confirmAdvance }); }
    finally { syncing.current = false; }
    setRejected(queued().some(q => q.rejected));
    setPendingSync(r.pending);
    for (const it of r.saved) {
      const card = findCard(it.cardId);
      if (card) { card.state = 'saved'; card.saved = it.res.transaction; card.afterBalance = it.res.customer?.balance_paise; }
    }
    for (const it of r.failed) {
      const card = findCard(it.cardId);
      if (card) card.error = it.error; // retry only through the queue, using its original ID
    }
    if (retry && r.failed.length) showToast(r.failed[0].error, true);
    if (r.saved.length) {
      if (!r.failed.length) showToast(t('syncedToast', { n: r.saved.length }));
      await refresh();
    }
    bump();
  }

  useEffect(() => {
    (async () => {
      try { setConfig(await api('/api/config')); } catch { setConfig({ speech: { sarvam: false }, llm: { configured: false }, allow_reset: false }); }
      await refresh();
      sync();
    })();
    const on = () => { setOnline(true); sync(); refresh(); };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const iv = setInterval(() => { if (queued().length) sync(); }, 20000);
    // until the first load lands, keep trying quietly so the app opens as soon as the server is back
    const first = setInterval(() => { if (!dataRef.current.snapshot) refresh(); }, 5000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(iv); clearInterval(first); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { confirmAdvance, config, data, loadFailed, online, setOnline, pendingSync, setPendingSync, refresh, rejected, sync };
}
