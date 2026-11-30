import { useEffect, useState } from 'react';
import { ExactLogo, Munshi } from './Munshi.jsx';
import { Icon } from './icons.jsx';
import { TYPE, CATEGORY, LANGS, tr } from './i18n.js';
import { api, inr, inrR, rid, istToday, shortDate } from './lib.js';
import { blockers, dropIssues } from './App.jsx';
import { EntryRow, billNo } from './Screens.jsx';

function Sheet({ title, onClose, children, label }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label || title}>
        <div className="grip" />
        {title && <div className="sheet-head"><h2>{title}</h2><button className="ibtn" onClick={onClose} aria-label="Close"><Icon name="x" size={20} /></button></div>}
        {children}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ conversation
export function TalkSheet({ app }) {
  const { t, L, talk, mood, save, closeTalk } = app;
  const ready = talk.feed.filter((f) => f.kind === 'card' && f.state === 'pending' && !blockers(f.p).length);
  const line = talk.line ? tr(talk.line, app.lang) : app.mic === 'listening' ? (app.live ? `“${app.live}”` : t('listening')) : t('thinking');
  return (
    <Sheet onClose={closeTalk} label="Munshi">
      <div className="talk-head">
        <span className="avatar-disc"><Munshi expression={mood} size={64} title="" /></span>
        <div className="bubble" aria-live="polite">{app.mic === 'listening' ? (app.live ? `“${app.live}”` : t('listening')) : line}</div>
      </div>
      <div className="stack">
        {talk.feed.map((f) => {
          if (f.kind === 'user') {
            const src = f.source === 'demo' ? t('demoLabel') : f.source === 'typed' ? t('typedLabel') : `${L({ hi: 'आवाज़', hinglish: 'Awaaz', en: 'Voice', ta: 'குரல்' })}${f.label ? ' · ' + f.label : ''}`;
            return <p key={f.id} className="heard">{t('heard')}: <q>{f.text}</q> <span className="small">· {src}</span></p>;
          }
          if (f.kind === 'card') return <Slip key={f.id} c={f} app={app} />;
          if (f.kind === 'answer') return <Answer key={f.id} item={f} app={app} same={f.answer.text === talk.line} />;
          if (f.text === talk.line && !f.retry) return null; // already said in Munshi's bubble
          return (
            <div key={f.id} className="answer" style={f.error ? { boxShadow: '0 0 0 2px var(--earth)' } : undefined}>
              <p>{L(f.text)}</p>
              {f.retry && <div className="acts"><button className="linkbtn" onClick={() => app.handleUtterance(f.retry.text, f.retry.source)}><Icon name="sync" size={16} />{t('retry')}</button></div>}
            </div>
          );
        })}
      </div>
      {ready.length > 1 && <button className="btn primary block" style={{ marginTop: 12 }} onClick={() => ready.forEach((c) => save(c.id))}><Icon name="check" />{t('saveAll', { n: ready.length })}</button>}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginTop: 12 }}>
        <button className="btn" onClick={app.onMic}><Icon name="mic" />{t('speak')}</button>
        <button className="btn" onClick={closeTalk}>{t('close')}</button>
      </div>
    </Sheet>
  );
}

function Answer({ item, app, same }) {
  const { t, L } = app;
  const a = item.answer;
  const hasExtra = a.needs === 'customer' || a.suggestions?.length || ((a.intent === 'debtors_list' || a.intent === 'top_debtor') && a.data?.debtors?.length) || a.customer_id;
  if (same && !hasExtra) return null; // the bubble already says it
  return (
    <div className="answer">
      {!same && <p>{L(a.text)}</p>}
      {a.needs === 'customer' && <div className="opts">{a.data.candidates.map((c) => <button key={c.id} className="opt" onClick={() => app.openSheet('customer', c.id)}>{c.name}<small>{c.note}</small></button>)}</div>}
      {a.suggestions?.length > 0 && <div className="opts">{a.suggestions.map((q) => <button key={q} className="opt" onClick={() => app.handleUtterance(q, 'typed')}>{q}</button>)}</div>}
      {(a.intent === 'debtors_list' || a.intent === 'top_debtor') && a.data?.debtors?.length > 0 && (
        <div className="ledger" style={{ boxShadow: 'none', border: '1px solid var(--line)', marginTop: 12 }}>
          {a.data.debtors.slice(0, 5).map((c) => <button key={c.id} className="lrow" onClick={() => app.openSheet('customer', c.id)}><span className="grow"><span className="t">{c.name}</span></span><span className="amt num due">{inr(c.balance_paise)}</span></button>)}
        </div>
      )}
      {a.intent !== 'unknown_question' && a.intent !== 'not_tracked' && <div className="src">{t('fromRecords')}{item.engine?.startsWith('claude') ? ' · AI' : ''}</div>}
      <div className="acts">
        <button className="linkbtn" onClick={() => app.speak(a.text)}><Icon name="speaker" size={16} />{L({ hi: 'फिर सुनाओ', hinglish: 'Phir sunao', en: 'Repeat', ta: 'மீண்டும்' })}</button>
        {a.customer_id && <button className="linkbtn" onClick={() => app.openSheet('customer', a.customer_id)}>{L({ hi: 'खाता खोलें', hinglish: 'Khata kholein', en: 'Open khata', ta: 'கணக்கு' })}<Icon name="chev" size={16} /></button>}
      </div>
    </div>
  );
}

/** The confirmation slip: what will be saved, how balances change, what is still unclear. */
function Slip({ c, app }) {
  const { t, L, data, save, bump } = app;
  const p = c.p;
  const blk = blockers(p);
  const open = c.state === 'pending' || c.state === 'failed';
  const typeKey = p.type === 'reverse' ? 'reverse' : (p.type ?? 'null');
  const isStock = p.type === 'stock_set' || p.type === 'stock_add';
  const a = p.amount > 0 ? Math.round(p.amount * 100) : null;
  const tone = p.type === 'credit_sale' ? 'earth' : p.type === 'collection' || p.type === 'cash_sale' ? 'leaf' : '';
  const set = (fn) => { fn(); bump(); };

  let effect = null;
  if (p.type === 'credit_sale' && a) {
    const before = p.customer?.balance_paise;
    effect = p.customer?.status === 'matched'
      ? <>{L({ hi: 'बाकी', hinglish: 'Baaki', en: 'Owes', ta: 'நிலுவை' })} {inr(before ?? 0)} → <b>{inr(c.afterBalance ?? (before ?? 0) + a)}</b> · {L({ hi: 'नकद नहीं आया', hinglish: 'nakad nahi aaya', en: 'no cash received', ta: 'பணம் வரவில்லை' })}</>
      : L({ hi: 'नकद नहीं आया — खाते में जुड़ेगा', hinglish: 'Nakad nahi aaya — khate mein judega', en: 'No cash — added to the khata', ta: 'கணக்கில் சேரும்' });
  } else if (p.type === 'collection' && a) {
    const before = p.customer?.balance_paise;
    effect = <>{p.customer?.status === 'matched' && before != null && <>{L({ hi: 'बाकी', hinglish: 'Baaki', en: 'Owes', ta: 'நிலுவை' })} {inr(before)} → <b>{inr(c.afterBalance ?? before - a)}</b> · </>}{L({ hi: 'नकद आया, नई बिक्री नहीं', hinglish: 'nakad aaya, nayi bikri nahi', en: 'cash in, not a new sale', ta: 'பணம் வந்தது' })}</>;
  } else if (p.type === 'cash_sale' && a) effect = <>{L({ hi: 'बिक्री और नकद', hinglish: 'Bikri aur nakad', en: 'Sales and cash', ta: 'விற்பனை, பணம்' })} <b>+{inr(a)}</b></>;
  else if (p.type === 'expense' && a) effect = L({ hi: 'खर्चा — बिक्री से अलग गिना जाएगा', hinglish: 'Kharcha — bikri se alag gina jayega', en: 'Expense — kept apart from sales', ta: 'செலவு' });
  else if (p.type === 'stock_purchase' && a) effect = L({ hi: 'माल ख़रीद — यह बिक्री नहीं', hinglish: 'Maal kharid — yeh bikri nahi', en: 'Stock purchase — not a sale', ta: 'சரக்கு வாங்கியது' });
  else if (isStock && p.product) effect = <>{p.product.name.split(' (')[0]}: {p.product.quantity_now ?? '?'} → <b>{c.state === 'saved' ? c.stockAfter : p.type === 'stock_set' ? p.quantity : (p.product.quantity_now ?? 0) + (p.quantity ?? 0)}</b> {p.unit || p.product.unit}</>;
  else if (p.type === 'reverse') effect = L({ hi: 'मूल एंट्री मिटेगी नहीं — वापसी की एंट्री जुड़ेगी', hinglish: 'Original entry mitegi nahi — wapasi entry judegi', en: 'The original stays; a reversal entry is added', ta: 'மூலப் பதிவு இருக்கும்' });

  const issues = open ? (p.issues || []) : [];
  const missing = open ? blk.filter((f) => !(p.issues || []).some((i) => i.field === f && i.blocking)) : [];
  const asks = [...issues.filter((i) => i.blocking), ...missing.filter((f) => f === 'amount' || f === 'customer').map((f) => ({ field: f, code: f + '_missing', blocking: true, message: f === 'amount' ? { hi: 'कितने रुपये?', hinglish: 'Kitne rupaye?', en: 'How much?' } : { hi: 'किस ग्राहक का?', hinglish: 'Kis grahak ka?', en: 'Which customer?' } }))];
  const notes = issues.filter((i) => !i.blocking && i.code !== 'ai');

  return (
    <article className={`slip ${c.state}`} aria-label={L(TYPE[typeKey])}>
      {c.state === 'saved' && <div className="stamp">{L({ hi: 'दर्ज', hinglish: 'Darj', en: 'Saved', ta: 'பதிவு' })}</div>}
      <div className="slip-kind">
        <span className={`tag ${tone}`}>{L(TYPE[typeKey])}</span>
        <span className="slip-meta">
          <span className="slip-no">{L({ hi: 'पर्ची', hinglish: 'Parchi', en: 'Slip', ta: 'சீட்டு' })} {c.saved?.id ? billNo(c.saved.id) : '····'}</span>
          {open && <span>{p.business_date && p.business_date !== istToday() ? shortDate(p.business_date) : t('today')}</span>}
        </span>
      </div>
      {isStock ? <div className="slip-amt indigo num">{p.quantity ?? '?'} <span className="small muted">{p.unit || p.product?.unit}</span></div>
        : a ? <div className={`slip-amt num ${tone || 'indigo'}`}>{inrR(p.amount)}</div>
          : p.type !== 'reverse' ? <div className="slip-amt ask">{L({ hi: 'कितने रुपये?', hinglish: 'Kitne rupaye?', en: 'How much?', ta: 'எவ்வளவு?' })}</div>
            : <div className="slip-amt num">{inr(p.target.amount_paise)}</div>}
      <dl>
        {p.type === 'reverse' && <><dt>{L({ hi: 'एंट्री', hinglish: 'Entry', en: 'Entry', ta: 'பதிவு' })}</dt><dd>{L(TYPE[p.target.type])}<small>{p.target.customer_name || ''}</small></dd></>}
        {p.customer && p.customer.status !== 'none' && <><dt>{t('customer')}</dt><dd>{p.customer.status === 'matched' ? <>{p.customer.name}<small>{p.customer.note}</small></> : p.customer.status === 'new' ? <>{p.customer.name}<small>{L({ hi: 'नया खाता खुलेगा', hinglish: 'Naya khata khulega', en: 'New khata', ta: 'புதிய கணக்கு' })}</small></> : '—'}</dd></>}
        {p.product && <><dt>{L({ hi: 'सामान', hinglish: 'Samaan', en: 'Item', ta: 'பொருள்' })}</dt><dd>{p.product.name}</dd></>}
        {p.type === 'expense' && <><dt>{t('category')}</dt><dd>{L(CATEGORY[p.category] || CATEGORY.other)}</dd></>}
      </dl>
      {effect && <div className="effect">{effect}</div>}

      {asks.map((i, k) => (
        <div className="ask-box" key={k}>
          <div className="q">{L(i.message)}</div>
          {i.field === 'customer' && p.customer?.status === 'ambiguous' ? (
            <div className="opts">{p.customer.candidates.map((cand) => {
              const full = data.customers.find((x) => x.id === cand.id);
              return <button key={cand.id} className="opt" onClick={() => set(() => { p.customer = { status: 'matched', id: cand.id, name: cand.name, note: cand.note, balance_paise: full?.balance_paise }; dropIssues(p, 'customer'); })}>{cand.name}<small>{cand.note}{full ? ` · ${inr(full.balance_paise)}` : ''}</small></button>;
            })}</div>
          ) : i.field === 'customer' ? (
            <form className="inline" onSubmit={(e) => { e.preventDefault(); const name = new FormData(e.currentTarget).get('n').trim(); const hit = data.customers.filter((x) => x.name.toLowerCase() === name.toLowerCase()); set(() => { p.customer = hit.length === 1 ? { status: 'matched', id: hit[0].id, name: hit[0].name, note: hit[0].note, balance_paise: hit[0].balance_paise } : { status: 'new', name }; dropIssues(p, 'customer'); }); }}>
              <input name="n" type="text" list="cust-list" required placeholder={t('customer')} aria-label={t('customer')} />
              <datalist id="cust-list">{data.customers.map((x) => <option key={x.id} value={x.name} />)}</datalist>
              <button className="btn" type="submit">OK</button>
            </form>
          ) : i.field === 'amount' ? (
            <>
              {i.options?.length > 0 && <div className="opts">{i.options.map((v) => <button key={v} className="opt num" onClick={() => set(() => { p.amount = v; dropIssues(p, 'amount'); })}>{inrR(v)}</button>)}</div>}
              <form className="inline" onSubmit={(e) => { e.preventDefault(); const v = Number(new FormData(e.currentTarget).get('a')); if (v > 0) set(() => { p.amount = v; dropIssues(p, 'amount'); }); }}>
                <input name="a" type="number" inputMode="decimal" min="1" step="any" required placeholder="₹" aria-label={t('amount')} />
                <button className="btn" type="submit">OK</button>
              </form>
            </>
          ) : i.field === 'mode' ? (
            <div className="opts">
              <button className="opt" onClick={() => set(() => { p.type = 'cash_sale'; p.payment_mode = 'cash'; dropIssues(p, 'mode'); })}>{L({ hi: 'नकद', hinglish: 'Nakad', en: 'Cash', ta: 'பணம்' })}</button>
              <button className="opt" onClick={() => set(() => { p.type = 'credit_sale'; p.payment_mode = 'credit'; dropIssues(p, 'mode'); })}>{L({ hi: 'उधार', hinglish: 'Udhaar', en: 'Credit', ta: 'கடன்' })}</button>
            </div>
          ) : i.field === 'type' ? (
            <div className="opts">{['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase'].map((ty) => <button key={ty} className="opt" onClick={() => set(() => { p.type = ty; dropIssues(p, 'type'); if ((ty === 'credit_sale' || ty === 'collection') && (!p.customer || p.customer.status === 'none')) p.customer = { status: 'missing' }; })}>{L(TYPE[ty])}</button>)}</div>
          ) : i.field === 'quantity' ? (
            <form className="inline" onSubmit={(e) => { e.preventDefault(); set(() => { p.quantity = Number(new FormData(e.currentTarget).get('q')); dropIssues(p, 'quantity'); }); }}>
              <input name="q" type="number" min="0" step="any" required aria-label="Quantity" /><button className="btn" type="submit">OK</button>
            </form>
          ) : null}
        </div>
      ))}
      {notes.map((i, k) => <div className="note-box" key={k}><Icon name="info" size={16} /><span>{L(i.message)}</span></div>)}
      {open && (p.issues || []).some((i) => i.code === 'ai') && <div className="note-box"><Icon name="info" size={16} /><span>{t('ai')}</span></div>}

      {open && (
        <>
          {c.state === 'failed' && <div className="status" style={{ color: 'var(--danger)' }}><Icon name="alert" size={18} />{c.error || t('failed')}</div>}
          <div className="slip-actions" style={p.type === 'reverse' ? { gridTemplateColumns: '1fr auto' } : undefined}>
            <button className="btn primary" disabled={blk.length > 0} onClick={() => save(c.id)}><Icon name="check" />{c.state === 'failed' ? t('retry') : t('confirm')}</button>
            {p.type !== 'reverse' && <button className="btn icon" aria-label={t('edit')} onClick={() => app.openSheet('entry', { type: p.type || 'cash_sale', amount: p.amount, customerId: p.customer?.status === 'matched' ? p.customer.id : '', newName: p.customer?.status === 'new' ? p.customer.name : '', category: p.category, date: p.business_date, replaces: c })}><Icon name="edit" /></button>}
            <button className="btn icon" aria-label={t('cancel')} onClick={() => set(() => { c.state = 'cancelled'; })}><Icon name="x" /></button>
          </div>
        </>
      )}
      {c.state === 'saving' && <div className="status"><span className="spinner" />{t('saving')}</div>}
      {c.state === 'queued' && <div className="status wait"><Icon name="sync" size={18} />{t('queuedNote')}</div>}
      {c.state === 'cancelled' && <div className="status">{t('cancelled')}</div>}
      {c.state === 'saved' && (
        <div className="status ok"><Icon name="check" size={18} />{t('saved')}
          {c.saved && !c.saved.reversed && <button className="linkbtn" onClick={() => { c.saved.reversed = true; app.queueReverse({ ...c.saved, customer_name: c.customerName }); }}><Icon name="undo" size={16} />{t('reverse')}</button>}
        </div>
      )}
    </article>
  );
}

// ------------------------------------------------------------------ other sheets
export function Sheets({ app, sheet }) {
  const close = app.closeSheet;
  const map = { entry: EntryForm, customer: CustomerSheet, product: ProductSheet, txn: TxnSheet, settings: SettingsSheet, demo: DemoSheet, newCustomer: NewCustomer };
  const C = map[sheet.kind];
  return C ? <C app={app} payload={sheet.payload} close={close} /> : null;
}

function EntryForm({ app, payload = {}, close }) {
  const { t, L, data } = app;
  const [type, setType] = useState(payload.type || 'cash_sale');
  const [req] = useState(rid);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [cust, setCust] = useState(payload.customerId || (payload.newName ? '__new' : ''));
  const needsCustomer = type === 'credit_sale' || type === 'collection';
  async function submit(e) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body = { request_id: req, type, amount: Number(fd.get('amount')), business_date: fd.get('date'), source: 'manual' };
    if (cust && cust !== '__new') body.customer_id = cust;
    else if (String(fd.get('newName') || '').trim()) body.new_customer_name = String(fd.get('newName')).trim();
    if (type === 'expense') body.category = fd.get('category');
    setBusy(true); setErr('');
    try {
      const res = await api('/api/transactions', { method: 'POST', body });
      if (payload.replaces) { payload.replaces.state = 'cancelled'; }
      app.ctx.saved.push({ ...res.transaction, customer_name: res.customer?.name });
      close();
      app.showToast(`${t('saved')} · ${L(TYPE[type])} ${inr(res.transaction.amount_paise)}${res.customer ? ` · ${res.customer.name} ${inr(res.customer.balance_paise)}` : ''}`);
      await app.refresh();
    } catch (e2) { setErr(e2.network ? t('offlineBanner') : e2.message); setBusy(false); }
  }
  return (
    <Sheet title={L({ hi: 'एंट्री लिखें', hinglish: 'Entry likhein', en: 'Add entry', ta: 'பதிவு சேர்' })} onClose={close}>
      <form onSubmit={submit}>
        <div className="field"><span>{L({ hi: 'क्या हुआ', hinglish: 'Kya hua', en: 'What happened', ta: 'என்ன நடந்தது' })}</span>
          <div className="seg wrap" role="group">{['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase'].map((ty) => <button type="button" key={ty} aria-pressed={type === ty} onClick={() => setType(ty)}>{L(TYPE[ty])}</button>)}</div>
        </div>
        <label className="field"><span>{t('amount')}</span><input name="amount" type="number" inputMode="decimal" min="1" step="any" required defaultValue={payload.amount || ''} autoFocus className="num" /></label>
        {(needsCustomer || type === 'cash_sale') && (
          <label className="field"><span>{t('customer')}{type === 'cash_sale' ? ` (${L({ hi: 'ज़रूरी नहीं', hinglish: 'zaroori nahi', en: 'optional', ta: 'விருப்பம்' })})` : ''}</span>
            <select value={cust} onChange={(e) => setCust(e.target.value)} required={needsCustomer && cust !== '__new'}>
              <option value="">—</option>
              {data.customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.note ? ` — ${c.note}` : ''}</option>)}
              <option value="__new">+ {t('addCustomer')}</option>
            </select>
            {cust === '__new' && <input name="newName" type="text" required placeholder={t('newName')} defaultValue={payload.newName || ''} style={{ marginTop: 8 }} />}
          </label>
        )}
        {type === 'expense' && (
          <label className="field"><span>{t('category')}</span><select name="category" defaultValue={payload.category || 'other'}>{Object.keys(CATEGORY).filter((k) => k !== 'stock').map((k) => <option key={k} value={k}>{L(CATEGORY[k])}</option>)}</select></label>
        )}
        <label className="field"><span>{t('date')}</span><input name="date" type="date" max={istToday()} defaultValue={payload.date || istToday()} /></label>
        {err && <p role="alert" style={{ color: 'var(--danger)' }}>{err}</p>}
        <button className="btn primary block" type="submit" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="check" />}{t('save')}</button>
      </form>
    </Sheet>
  );
}

function CustomerSheet({ app, payload: id, close }) {
  const { t, L } = app;
  const [c, setC] = useState(null);
  useEffect(() => { api('/api/customers/' + id).then(setC).catch(() => setC(false)); }, [id]);
  if (c === null) return <Sheet title="…" onClose={close}><div className="empty"><span className="spinner" /></div></Sheet>;
  if (c === false) return <Sheet title="—" onClose={close}><p>{t('failed')}</p></Sheet>;
  return (
    <Sheet title={c.name} onClose={close}>
      <div className="cust-bal-head"><span className="small muted">{c.balance_paise >= 0 ? t('owes') : t('advance')}</span>{c.note && <span className="small muted">{c.note}</span>}</div>
      <div className="big num" style={{ color: c.balance_paise > 0 ? 'var(--kora-terracotta-ink)' : 'var(--kora-sage-ink)' }}>{inr(Math.abs(c.balance_paise))}</div>
      <div className="grid2" style={{ marginTop: 16 }}>
        <button className="btn" onClick={() => app.openSheet('entry', { type: 'credit_sale', customerId: c.id })}><Icon name="book" />{t('qCredit')}</button>
        <button className="btn leaf" onClick={() => app.openSheet('entry', { type: 'collection', customerId: c.id })}><Icon name="wallet" />{t('qPayment')}</button>
      </div>
      <h3 className="date-h">{t('fullLedger')}</h3>
      {c.history.length ? <div className="ledger" style={{ marginTop: 0 }}>{c.history.map((x) => <EntryRow key={x.id} x={{ ...x, customer_name: null }} app={app} showDate />)}</div>
        : <div className="empty"><ExactLogo head size={44} title="" />{L({ hi: 'अभी कोई एंट्री नहीं', hinglish: 'Abhi koi entry nahi', en: 'No entries yet', ta: 'பதிவுகள் இல்லை' })}</div>}
    </Sheet>
  );
}

function ProductSheet({ app, payload: id, close }) {
  const { t, L, data } = app;
  const p = data.products.find((x) => x.id === id);
  const [kind, setKind] = useState('add');
  const [req] = useState(rid);
  if (!p) return null;
  async function submit(e) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await api('/api/stock', { method: 'POST', body: { request_id: req, product_id: p.id, kind, quantity: Number(fd.get('q')), low_threshold: fd.get('low') === '' ? undefined : Number(fd.get('low')) } });
      close(); app.showToast(t('saved')); await app.refresh();
    } catch (e2) { app.showToast(e2.message); }
  }
  return (
    <Sheet title={p.name} onClose={close}>
      <p className="lede">{L({ hi: 'अभी', hinglish: 'Abhi', en: 'Now', ta: 'இப்போது' })}: <b className="num">{+p.quantity.toFixed(2)} {p.unit}</b></p>
      <form onSubmit={submit}>
        <div className="seg" role="group" style={{ marginBottom: 16 }}>
          {[['add', { hi: 'माल आया +', hinglish: 'Maal aaya +', en: 'Arrived +', ta: 'வந்தது +' }], ['set', { hi: 'गिनती =', hinglish: 'Ginti =', en: 'Count =', ta: 'எண்ணிக்கை =' }], ['remove', { hi: 'घटाएँ −', hinglish: 'Ghatayein −', en: 'Remove −', ta: 'குறை −' }]].map(([k, lab]) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{L(lab)}</button>)}
        </div>
        <div className="grid2">
          <label className="field"><span>{L({ hi: 'मात्रा', hinglish: 'Matra', en: 'Quantity', ta: 'அளவு' })} ({p.unit})</span><input name="q" type="number" step="any" min="0" required autoFocus /></label>
          <label className="field"><span>{L({ hi: 'कम की सीमा', hinglish: 'Kam ki seema', en: 'Low at', ta: 'குறைவு வரம்பு' })}</span><input name="low" type="number" step="any" min="0" defaultValue={p.low_threshold} /></label>
        </div>
        <button className="btn primary block" type="submit"><Icon name="check" />{t('save')}</button>
      </form>
    </Sheet>
  );
}

function TxnSheet({ app, payload: x, close }) {
  const { t, L } = app;
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const canReverse = x.type !== 'reversal' && !x.reversed_by_id;
  async function reverse() {
    setBusy(true);
    try {
      await api(`/api/transactions/${x.id}/reverse`, { method: 'POST', body: { request_id: rid(), reason: 'Reversed from entries' } });
      close(); app.showToast(L({ hi: 'वापस ले लिया', hinglish: 'Wapas le liya', en: 'Reversed', ta: 'திரும்பியது' })); await app.refresh();
    } catch (e) { app.showToast(e.message); setBusy(false); }
  }
  return (
    <Sheet title={L(TYPE[x.type])} onClose={close}>
      <div className="slip" style={{ boxShadow: 'none', border: '1px solid var(--line)' }}>
        <div className="slip-amt num">{inr(x.amount_paise)}</div>
        <dl>
          {x.customer_name && <><dt>{t('customer')}</dt><dd>{x.customer_name}</dd></>}
          {x.type === 'expense' && <><dt>{t('category')}</dt><dd>{L(CATEGORY[x.category] || CATEGORY.other)}</dd></>}
          <dt>{t('date')}</dt><dd>{shortDate(x.business_date)}</dd>
          {x.transcript && <><dt>{t('heard')}</dt><dd>“{x.transcript}”</dd></>}
          {x.is_sample && <><dt>{t('sample')}</dt><dd>✓</dd></>}
          {x.reversed_by_id && <><dt>{L({ hi: 'स्थिति', hinglish: 'Sthiti', en: 'Status', ta: 'நிலை' })}</dt><dd>{L({ hi: 'वापस ली गई', hinglish: 'Wapas li gayi', en: 'Reversed', ta: 'திரும்பியது' })}</dd></>}
          <dt>ID</dt><dd className="small">{x.id}</dd>
        </dl>
      </div>
      {canReverse && (sure ? (
        <div className="grid2" style={{ marginTop: 16 }}>
          <button className="btn danger" onClick={reverse} disabled={busy}><Icon name="undo" />{L({ hi: 'हाँ, वापस लें', hinglish: 'Haan, wapas lein', en: 'Yes, reverse', ta: 'ஆம்' })}</button>
          <button className="btn" onClick={() => setSure(false)}>{t('cancel')}</button>
        </div>
      ) : <button className="btn block danger" style={{ marginTop: 16 }} onClick={() => setSure(true)}><Icon name="undo" />{L(TYPE.reverse)}</button>)}
      <p className="small muted" style={{ marginTop: 12 }}>{L({ hi: 'वापस लेने पर मूल एंट्री मिटती नहीं — वापसी की एंट्री जुड़ती है।', hinglish: 'Wapas lene par original entry mitti nahi — wapasi entry judti hai.', en: 'Reversing never deletes the original; a reversal entry is added.', ta: 'மூலப் பதிவு நீக்கப்படாது.' })}</p>
    </Sheet>
  );
}

function NewCustomer({ app, close }) {
  const { t, L } = app;
  async function submit(e) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try { await api('/api/customers', { method: 'POST', body: { name: fd.get('name'), note: fd.get('note') || null } }); close(); await app.refresh(); } catch (e2) { app.showToast(e2.message); }
  }
  return (
    <Sheet title={t('addCustomer')} onClose={close}>
      <form onSubmit={submit}>
        <label className="field"><span>{L({ hi: 'नाम', hinglish: 'Naam', en: 'Name', ta: 'பெயர்' })}</span><input name="name" type="text" required minLength={2} autoFocus /></label>
        <label className="field"><span>{L({ hi: 'पहचान, जैसे "दूध वाले"', hinglish: 'Pehchaan, jaise "doodh wale"', en: 'Note, e.g. "doodh wale"', ta: 'குறிப்பு' })}</span><input name="note" type="text" /></label>
        <button className="btn primary block" type="submit"><Icon name="check" />{t('save')}</button>
      </form>
    </Sheet>
  );
}

function DemoSheet({ app, close }) {
  const { t } = app;
  const phrases = ['Ramesh ne ₹500 ka samaan udhaar liya.', 'Mohan ne ₹300 purana udhaar wapas kar diya.', 'Aaj saade chaar hazaar ki sale hui aur ₹800 ka stock kharida.', 'Aaj meri total sale kitni hui?', 'Sabse zyada udhaar kis customer ka hai?', 'Suresh ne udhaar liya', 'Imran ne 150 ka saman liya', 'रमेश ने दो सौ रुपये वापस दिए', 'Ramesh ne 500 ka samaan liya, 200 diye baaki udhaar', 'Cheeni ke 5 packet bache hain', 'Kaun sa samaan khatam hone wala hai?', 'Aaj ka hisaab batao'];
  return (
    <Sheet title={t('demo')} onClose={close}>
      <p className="lede small">{t('demoNote')}</p>
      <div className="stack">{phrases.map((q) => <button key={q} className="opt" style={{ minHeight: 48 }} onClick={() => { close(); app.handleUtterance(q, 'demo'); }}>“{q}”</button>)}</div>
    </Sheet>
  );
}

function SettingsSheet({ app, close }) {
  const { t, L, config, engine } = app;
  const engineLabel = { sarvam: 'Sarvam AI (saaras:v4)', browser: L({ hi: 'ब्राउज़र की आवाज़ पहचान', hinglish: 'Browser speech recognition', en: 'Browser speech recognition', ta: 'உலாவி' }), none: L({ hi: 'उपलब्ध नहीं — लिखकर बताइए', hinglish: 'Available nahi — likhkar bataiye', en: 'Not available — type instead', ta: 'இல்லை' }) }[engine];
  async function reset() {
    if (!window.confirm('Reset all data to fresh demo data?')) return;
    try { await api('/api/demo/reset', { method: 'POST', body: { sample: true } }); close(); await app.refresh(); app.showToast('OK'); } catch (e) { app.showToast(e.message); }
  }
  return (
    <Sheet title={t('settings')} onClose={close}>
      <label className="field"><span>{t('shopName')}</span><input type="text" maxLength={32} defaultValue={app.shop} placeholder={t('myShop')} onBlur={(e) => app.setShop(e.target.value.trim())} /></label>
      <div className="field"><span>{t('language')}</span>
        <div className="seg wrap" role="group">{LANGS.map((l) => <button key={l.id} type="button" aria-pressed={app.lang === l.id} onClick={() => app.setLang(l.id)} lang={l.id === 'ta' ? 'ta' : l.id === 'hi' ? 'hi' : 'en'}>{l.label}</button>)}</div>
      </div>
      <button className="btn block" onClick={app.toggleMute}><Icon name={app.muted ? 'mute' : 'speaker'} />{t('sound')}: {app.muted ? 'Off' : 'On'}</button>
      <h3 className="date-h">{t('whatsLive')}</h3>
      <div className="ledger" style={{ marginTop: 0 }}>
        <div className="lrow"><span className="grow"><span className="t">{L({ hi: 'आवाज़ पहचान', hinglish: 'Awaaz pehchaan', en: 'Speech recognition', ta: 'பேச்சு' })}</span><span className="m" style={{ whiteSpace: 'normal' }}>{engineLabel}</span></span></div>
        <div className="lrow"><span className="grow"><span className="t">Sarvam AI</span><span className="m" style={{ whiteSpace: 'normal' }}>{config?.speech?.sarvam_message}</span></span></div>
        <div className="lrow"><span className="grow"><span className="t">Claude Haiku</span><span className="m" style={{ whiteSpace: 'normal' }}>{config?.llm?.message}</span></span></div>
        <div className="lrow"><span className="grow"><span className="t">{L({ hi: 'हिसाब', hinglish: 'Hisaab', en: 'Ledger', ta: 'கணக்கு' })}</span><span className="m" style={{ whiteSpace: 'normal' }}>{t('fromRecords')} (SQLite)</span></span></div>
      </div>
      <button className="btn block" style={{ marginTop: 16 }} onClick={() => app.openSheet('demo')}>{t('demo')}</button>
      {config?.allow_reset && <button className="btn block danger" style={{ marginTop: 8 }} onClick={reset}>{t('resetDemo')}</button>}
    </Sheet>
  );
}
