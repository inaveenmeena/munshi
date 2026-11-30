import { useEffect, useState } from 'react';
import { ExactLogo, Munshi } from './Munshi.jsx';
import { Icon } from './icons.jsx';
import { TYPE, CATEGORY, tr } from './i18n.js';
import { inr, initials, istToday, addDays, shortDate, timeOf, api } from './lib.js';

/** Printed bill number, like a carbon bill book: 0042. */
export const billNo = (id) => {
  if (id == null) return '0000';
  const n = /^\d+$/.test(String(id)) ? Number(id) : parseInt(String(id).replace(/[^0-9a-f]/gi, '').slice(-6) || '0', 16);
  return String(n % 10000).padStart(4, '0');
};

/** One ledger row for an entry. */
export function EntryRow({ x, app, showDate = false }) {
  const { L } = app;
  const title = x.customer_name || (x.type === 'expense' ? L(CATEGORY[x.category] || CATEGORY.other) : L(TYPE[x.type]));
  const meta = [x.customer_name || x.type === 'expense' ? L(TYPE[x.type]) : null, showDate ? shortDate(x.business_date) : x.is_sample ? L({ hi: 'नमूना', hinglish: 'Namoona', en: 'Sample', ta: 'மாதிரி' }) : timeOf(x.created_at), x.reversed_by_id ? L({ hi: 'वापस लिया', hinglish: 'Wapas liya', en: 'Reversed', ta: 'திரும்பியது' }) : null, x.transcript ? `“${x.transcript}”` : null].filter(Boolean).join(' · ');
  const out = ['expense', 'stock_purchase'].includes(x.type);
  const struck = x.reversed_by_id || x.type === 'reversal';
  const icon = x.type === 'credit_sale' ? 'book' : x.type === 'collection' ? 'wallet' : out ? 'receipt' : x.type === 'reversal' ? 'undo' : 'rupee';
  const tone = x.type === 'collection' || x.type === 'cash_sale' ? 'leaf' : x.type === 'credit_sale' ? 'earth' : '';
  return (
    <button className={`lrow ${struck ? 'struck' : ''}`} onClick={() => app.openSheet('txn', x)}>
      <span className="no">{billNo(x.id)}</span>
      <span className="grow"><span className="t">{title}</span><span className="m">{meta}</span></span>
      <span className={`amt num ${struck ? 'struck' : x.type === 'credit_sale' ? 'due' : x.type === 'collection' || x.type === 'cash_sale' ? 'in' : ''}`}>
        {out ? '−' : x.type === 'collection' || x.type === 'cash_sale' ? '+' : ''}{inr(x.amount_paise)}
      </span>
    </button>
  );
}

// ------------------------------------------------------------------ Home
export function Home({ app }) {
  const { t, L, data, mood, onMic, handleUtterance, config } = app;
  const s = data.snapshot.today;
  const yest = data.snapshot.yesterday;
  const mine = data.todayTx.filter((x) => !x.is_sample && x.type !== 'reversal');
  const owe = data.customers.filter((c) => c.balance_paise > 0);
  const top = owe[0];
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const examples = ['Ramesh ne 500 ka samaan udhaar liya', 'Aaj ki bikri kitni hui?', 'Mohan ne 300 wapas diye'];
  const live = app.mic === 'listening' || app.mic === 'processing';

  // Compare with yesterday only once today has sales; at opening time a −100% badge would just alarm.
  const diffPct = yest?.total_sales > 0 && s.total_sales > 0 ? Math.round(((s.total_sales - yest.total_sales) / yest.total_sales) * 100) : null;
  const deltaCls = diffPct > 0 ? 'up' : diffPct < 0 ? 'down' : 'muted-pill';
  const deltaText = diffPct !== null && diffPct !== 0
    ? (diffPct > 0
      ? L({ hi: `▲ कल से +${diffPct}% ज़्यादा`, hinglish: `▲ Kal se +${diffPct}% zyada`, en: `▲ +${diffPct}% vs yesterday`, ta: `▲ நேற்றை விட +${diffPct}%` })
      : L({ hi: `▼ कल से ${Math.abs(diffPct)}% कम`, hinglish: `▼ Kal se ${Math.abs(diffPct)}% kam`, en: `▼ ${Math.abs(diffPct)}% less than yesterday`, ta: `▼ நேற்றை விட ${Math.abs(diffPct)}% குறைவு` }))
    : `${L({ hi: 'नकद', hinglish: 'Nakad', en: 'Cash', ta: 'பணம்' })} ${inr(s.cash_sales)} · ${L({ hi: 'उधार', hinglish: 'Udhaar', en: 'Credit', ta: 'கடன்' })} ${inr(s.credit_sales)}`;

  return (
    <>
      <section className="kora-hero" aria-labelledby="hero-sales-h">
        <span className="kora-hero-label" id="hero-sales-h">{L({ hi: 'आज की कुल बिक्री', hinglish: 'Aaj ki kul bikri', en: "Today's total sales", ta: 'இன்றைய மொத்த விற்பனை' })}</span>
        <span className="kora-hero-amt num">{inr(s.total_sales)}</span>
        <span className={`kora-delta ${deltaCls}`}>{deltaText}</span>
      </section>

      <section className="kora-metrics" aria-label={t('todayHisaab')}>
        <button className="kora-sand-card" onClick={() => app.setTab('hisaab')}>
          <span className="k-lab">{t('cashIn')}</span>
          <span className="k-val sage num">{inr(s.cash_in)}</span>
          <span className="k-sub">{L({ hi: 'नकद + वसूली', hinglish: 'Nakad + vasooli', en: 'Cash + collections', ta: 'பணம் + வசூல்' })}</span>
        </button>
        <button className="kora-sand-card" onClick={() => app.setTab('khata')}>
          <span className="k-lab">{t('owed')}</span>
          <span className="k-val terra num">{inr(s.outstanding)}</span>
          <span className="k-sub">{t('owedFrom', { n: owe.length })}</span>
        </button>
      </section>

      <section className="voice-card" aria-label="Munshi">
        <div className="voice">
          <button className="face" onClick={onMic} aria-label={t('tapToSpeak')}>
            {live ? <Munshi expression={mood} size={52} title="" /> : <ExactLogo size={52} title="" />}
          </button>
          <p className="says" aria-live="polite">
            {app.mic === 'listening' ? (<>{app.live ? `“${app.live}”` : t('listening')}<span className="hint">{t('stopHint')}</span></>)
              : app.mic === 'processing' ? t('thinking') : mine.length ? t('greetDone', { n: mine.length }) : t('greet')}
          </p>
        </div>
        {!typing ? (
          <div className="kora-voice-footer">
            <button className="linkbtn" onClick={() => setTyping(true)}><Icon name="keyboard" size={16} />{t('typeInstead')}</button>
            <button className="linkbtn" onClick={() => app.setTab('hisaab')}>{t('navHisaab')}<Icon name="chev" size={16} /></button>
          </div>
        ) : (
          <form className="compose" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { handleUtterance(text.trim(), 'typed'); setText(''); } }}>
            <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('typeInstead')} aria-label={t('typeInstead')} autoFocus enterKeyHint="send" />
            <button className="btn primary icon" type="submit" aria-label={t('send')}><Icon name="send" /></button>
            <button className="btn icon" type="button" onClick={() => setTyping(false)} aria-label={t('close')}><Icon name="x" size={18} /></button>
          </form>
        )}
        {!mine.length && (
          <div className="try">
            <span className="try-label">{t('trySaying')}{config?.allow_reset ? ` · ${t('demoLabel')}` : ''}</span>
            {examples.map((q) => <button key={q} onClick={() => handleUtterance(q, 'demo')}>“{q}”</button>)}
          </div>
        )}
      </section>

      <h2 className="h2">{t('quick')}</h2>
      <div className="quick">
        {[['credit_sale', 'book', 'qCredit'], ['collection', 'wallet', 'qPayment'], ['cash_sale', 'rupee', 'qSale'], ['expense', 'receipt', 'qExpense']].map(([type, icon, k]) => (
          <button key={type} onClick={() => app.openSheet('entry', { type })}><span className="q-ico"><Icon name={icon} size={20} /></span>{t(k)}</button>
        ))}
      </div>

      {(data.snapshot.low_stock.length > 0 || top) && (
        <>
          <h2 className="h2">{t('attention')}</h2>
          <div className="ledger">
            {top && <button className="lrow" onClick={() => app.openSheet('customer', top.id)}><span className="ico-wrap earth"><Icon name="book" size={18} /></span><span className="grow"><span className="t">{t('topOwes', { name: top.name, amt: inr(top.balance_paise) })}</span></span><Icon name="chev" /></button>}
            {data.snapshot.low_stock.length > 0 && <button className="lrow" onClick={() => app.setTab('stock')}><span className="ico-wrap earth"><Icon name="alert" size={18} /></span><span className="grow"><span className="t">{t('lowStock', { n: data.snapshot.low_stock.length })}</span><span className="m">{data.snapshot.low_stock.slice(0, 3).map((p) => p.name.split(' (')[0]).join(', ')}</span></span><Icon name="chev" /></button>}
          </div>
        </>
      )}

      <h2 className="h2">{t('entriesToday')}<button className="linkbtn" onClick={() => app.setTab('entries')}>{t('seeAll')}</button></h2>
      {data.todayTx.length ? (
        <div className="ledger">{data.todayTx.slice(0, 10).map((x) => <EntryRow key={x.id} x={x} app={app} />)}</div>
      ) : (
        <div className="empty"><ExactLogo head size={48} title="" /><span>{t('noEntries')}</span></div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Khata
export function Khata({ app }) {
  const { t, data } = app;
  const [q, setQ] = useState('');
  const owe = data.customers.filter((c) => c.balance_paise > 0);
  const total = owe.reduce((s, c) => s + c.balance_paise, 0);
  const list = data.customers.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || (c.aliases || []).some((a) => a.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <h1 className="page-h">{t('khataTitle')}</h1>
      <p className="lede">{t('owedFrom', { n: owe.length })} · <b className="num" style={{ color: 'var(--earth-ink)' }}>{inr(total)}</b></p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} />
        <button className="btn" onClick={() => app.openSheet('newCustomer')}><Icon name="plus" size={20} /><span className="sr">{t('addCustomer')}</span></button>
      </div>
      {list.length ? (
        <div className="ledger" style={{ marginTop: 0 }}>
          {list.map((c) => (
            <button key={c.id} className="lrow" onClick={() => app.openSheet('customer', c.id)}>
              <span className="avatar-i">{initials(c.name)}</span>
              <span className="grow"><span className="t">{c.name}</span><span className="m">{[c.note, c.is_sample ? t('sample') : null].filter(Boolean).join(' · ')}</span></span>
              <span className={`amt num ${c.balance_paise > 0 ? 'due' : ''}`} style={c.balance_paise <= 0 ? { color: 'var(--muted)', fontWeight: 500 } : undefined}>
                {c.balance_paise < 0 ? `${inr(-c.balance_paise)} ${t('advance')}` : inr(c.balance_paise)}
              </span>
            </button>
          ))}
        </div>
      ) : <div className="empty"><Munshi expression="thinking" size={44} title="" /><span>{app.L({ hi: 'कोई ग्राहक नहीं मिला। बोलिए "दीपक ने 200 उधार लिया" — नया खाता खुल जाएगा।', hinglish: 'Koi grahak nahi mila. Boliye "Deepak ne 200 udhaar liya" — naya khata khul jayega.', en: 'No customer found. Say "Deepak ne 200 udhaar liya" to open a new khata.', ta: 'வாடிக்கையாளர் இல்லை.' })}</span></div>}
    </>
  );
}

// ------------------------------------------------------------------ Hisaab (report)
export function Hisaab({ app }) {
  const { t, L, data } = app;
  const [per, setPer] = useState('today');
  const snap = data.snapshot;
  const s = per === 'today' ? snap.today : per === 'yesterday' ? snap.yesterday : snap.week;
  const today = istToday();
  const max = Math.max(1, ...snap.series.map((d) => Math.max(d.sales, d.spend)));
  const W = 320; const H = 150; const bw = W / snap.series.length; const base = H - 22;
  const cats = snap.expense_categories;
  const cmax = Math.max(1, ...cats.map((c) => c.amount_paise));
  async function readAloud() {
    const period = per === 'week' ? { key: 'week', from: addDays(today, -6), to: today } : per === 'yesterday' ? { key: 'yesterday', from: addDays(today, -1), to: addDays(today, -1) } : { key: 'today', from: today, to: today };
    try { const a = await api('/api/ask', { method: 'POST', body: { query: { intent: 'daily_summary', period } } }); app.speak(a.text); app.showToast(tr(a.text, app.lang)); } catch (e) { app.showToast(e.message); }
  }
  const row = (label, v, { sub, note, tone } = {}) => (
    <div className={`lrow ${sub ? 'sub' : ''}`}><span className="grow"><span className="t">{label}</span>{note && <span className="m">{note}</span>}</span><span className={`amt num ${tone || ''}`}>{inr(v)}</span></div>
  );
  return (
    <>
      <h1 className="page-h">{t('hisaabTitle')}</h1>
      <div className="seg" role="group" aria-label="Period" style={{ margin: '12px 0 20px' }}>
        {[['today', 'today'], ['yesterday', 'yesterday'], ['week', 'week']].map(([k, label]) => <button key={k} aria-pressed={per === k} onClick={() => setPer(k)}>{t(label)}</button>)}
      </div>
      <div className="ledger figs">
        <div className="pad-hero" style={{ borderBottom: '1px solid var(--kora-stone-line)', paddingBottom: 16 }}><span className="lab">{L({ hi: 'कुल बिक्री', hinglish: 'Kul bikri', en: 'Total sales', ta: 'மொத்த விற்பனை' })}<small>{t('notProfit')}</small></span><span className="big num">{inr(s.total_sales)}</span></div>
        {row(L({ hi: 'नकद बिक्री', hinglish: 'Nakad bikri', en: 'Cash sales', ta: 'பண விற்பனை' }), s.cash_sales, { sub: true })}
        {row(L({ hi: 'उधार बिक्री', hinglish: 'Udhaar bikri', en: 'Credit sales', ta: 'கடன் விற்பனை' }), s.credit_sales, { sub: true, tone: 'due' })}
        {row(t('collected'), s.collections, { note: L({ hi: 'पुराना उधार — बिक्री में नहीं जुड़ता', hinglish: 'Purana udhaar — bikri mein nahi judta', en: 'Old credit — not counted as sales', ta: 'பழைய கடன்' }) })}
        {row(t('cashIn'), s.cash_in, { tone: 'in', note: L({ hi: 'नकद बिक्री + वसूली', hinglish: 'Nakad bikri + vasooli', en: 'Cash sales + collections', ta: 'பண விற்பனை + வசூல்' }) })}
        {row(L({ hi: 'खर्चा', hinglish: 'Kharcha', en: 'Expenses', ta: 'செலவு' }), s.expenses)}
        {row(L({ hi: 'माल ख़रीद', hinglish: 'Maal kharid', en: 'Stock bought', ta: 'சரக்கு வாங்கியது' }), s.stock_purchases)}
        {row(t('owed'), s.outstanding, { tone: 'due', note: L({ hi: 'आज तक, सब ग्राहक', hinglish: 'Aaj tak, sab grahak', en: 'All customers, to date', ta: 'இதுவரை' }) })}
      </div>
      <p className="note">{L({ hi: 'बिक्री, नकद और मुनाफ़ा अलग हैं। उधार बिक्री का पैसा अभी नहीं आया; वसूली पुराना पैसा है। माल की लागत दर्ज नहीं, इसलिए मुनाफ़ा नहीं दिखाते।', hinglish: 'Bikri, nakad aur munafa alag hain. Udhaar bikri ka paisa abhi nahi aaya; vasooli purana paisa hai. Maal ki laagat darj nahi, isliye munafa nahi dikhate.', en: 'Sales, cash and profit are different. Credit sales bring no cash yet; collections are old money. Cost of goods is not recorded, so Munshi does not show profit.', ta: 'விற்பனை, பணம், லாபம் வேறு.' })}</p>
      <button className="btn block" style={{ marginTop: 12 }} onClick={readAloud}><Icon name="speaker" />{t('readAloud')}</button>

      <h2 className="h2">{L({ hi: 'पिछले 7 दिन', hinglish: 'Pichhle 7 din', en: 'Last 7 days', ta: 'கடந்த 7 நாள்' })}</h2>
      <div className="ledger" style={{ marginTop: 0, padding: 16 }}>
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sales and spending, last 7 days">
          {[0.5, 1].map((f) => <line key={f} x1="0" x2={W} y1={base - (base - 8) * f} y2={base - (base - 8) * f} stroke="var(--line)" />)}
          {snap.series.map((d, i) => {
            const hs = (d.sales / max) * (base - 8); const he = (d.spend / max) * (base - 8); const x = i * bw;
            const isToday = d.d === today;
            return (
              <g key={d.d}>
                <rect x={x + bw * 0.16} y={base - hs} width={bw * 0.32} height={Math.max(hs, 1)} rx="4" fill={isToday ? 'var(--kora-indigo)' : '#A6ADBF'}><title>{`${d.d} · ${inr(d.sales)}`}</title></rect>
                <rect x={x + bw * 0.52} y={base - he} width={bw * 0.32} height={Math.max(he, 1)} rx="4" fill="var(--kora-terracotta)"><title>{`${d.d} · ${inr(d.spend)}`}</title></rect>
                <text x={x + bw / 2} y={H - 4} textAnchor="middle" fontSize="11" fill="var(--muted)" fontWeight={isToday ? 700 : 400}>{new Date(d.d + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'narrow', timeZone: 'UTC' })}</text>
              </g>
            );
          })}
        </svg>
        <div className="legend"><span><i style={{ background: '#A6ADBF' }} />{L({ hi: 'बिक्री', hinglish: 'Bikri', en: 'Sales', ta: 'விற்பனை' })}</span><span><i style={{ background: 'var(--kora-indigo)' }} />{t('today')}</span><span><i style={{ background: 'var(--kora-terracotta)' }} />{t('spent')}</span></div>
      </div>

      <h2 className="h2">{L({ hi: 'पैसा कहाँ गया · 7 दिन', hinglish: 'Paisa kahan gaya · 7 din', en: 'Where money went · 7 days', ta: 'பணம் எங்கே சென்றது' })}</h2>
      <div className="ledger" style={{ marginTop: 0 }}>
        {cats.length ? cats.map((c) => (
          <div className="lrow" key={c.category}><span className="grow"><span className="t">{L(CATEGORY[c.category] || CATEGORY.other)}</span><span className="bar"><span style={{ width: `${Math.round((c.amount_paise / cmax) * 100)}%` }} /></span></span><span className="amt num">{inr(c.amount_paise)}</span></div>
        )) : <div className="lrow"><span className="muted">—</span></div>}
      </div>
      <button className="btn block" style={{ marginTop: 20 }} onClick={() => app.setTab('entries')}><Icon name="receipt" />{t('allEntries')}</button>
    </>
  );
}

// ------------------------------------------------------------------ Stock
export function Stock({ app }) {
  const { t, data } = app;
  const low = data.products.filter((p) => p.is_low);
  const rows = (arr) => arr.map((p) => (
    <button key={p.id} className="lrow" onClick={() => app.openSheet('product', p.id)}>
      <span className="grow">
        <span className="t">{p.name}{p.is_low ? <span className="tag earth" style={{ marginLeft: 8 }}>{t('low')}</span> : null}</span>
        <span className={`bar ${p.is_low ? 'low' : ''}`}><span style={{ width: `${Math.min(100, Math.round((p.quantity / Math.max(p.low_threshold * 3, 1)) * 100))}%` }} /></span>
      </span>
      <span className="amt num">{+p.quantity.toFixed(2)} <span className="small muted">{p.unit}</span></span>
    </button>
  ));
  return (
    <>
      <h1 className="page-h">{t('stockTitle')}</h1>
      <p className="lede small">{t('stockNote')}</p>
      {low.length > 0 && <><h2 className="h2" style={{ marginTop: 16 }}>{t('lowStock', { n: low.length })}</h2><div className="ledger" style={{ marginTop: 0 }}>{rows(low)}</div></>}
      <h2 className="h2">{app.L({ hi: 'सारा माल', hinglish: 'Saara maal', en: 'All items', ta: 'அனைத்தும்' })}</h2>
      <div className="ledger" style={{ marginTop: 0 }}>{rows(data.products.filter((p) => !p.is_low))}</div>
    </>
  );
}

// ------------------------------------------------------------------ All entries (audit trail)
export function Entries({ app }) {
  const { t, L } = app;
  const [items, setItems] = useState(null);
  useEffect(() => { api('/api/transactions?limit=300').then(setItems).catch(() => setItems([])); }, []);
  const groups = new Map();
  for (const x of items || []) { if (!groups.has(x.business_date)) groups.set(x.business_date, []); groups.get(x.business_date).push(x); }
  const today = istToday();
  const label = (d) => (d === today ? t('today') : d === addDays(today, -1) ? t('yesterday') : shortDate(d));
  return (
    <>
      <h1 className="page-h">{t('allEntries')}</h1>
      <p className="lede small">{L({ hi: 'हर एंट्री यहाँ रहती है। गलत एंट्री मिटती नहीं — उसकी वापसी एंट्री जुड़ती है।', hinglish: 'Har entry yahan rehti hai. Galat entry mitti nahi — uski wapasi entry judti hai.', en: 'Every entry stays here. Wrong entries are never deleted — a reversal is added.', ta: 'ஒவ்வொரு பதிவும் இங்கே இருக்கும்.' })}</p>
      {items === null ? <div className="empty"><span className="spinner" /></div> : [...groups].map(([d, rows]) => (
        <section key={d}><h2 className="date-h">{label(d)}</h2><div className="ledger" style={{ marginTop: 0 }}>{rows.map((x) => <EntryRow key={x.id} x={x} app={app} />)}</div></section>
      ))}
    </>
  );
}
