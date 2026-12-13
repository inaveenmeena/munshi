import { useEffect, useState } from 'react';
import { MagnifyingGlass, Plus, X, ShareNetwork, Check, PencilSimple, WhatsappLogo } from '@phosphor-icons/react';
import { UNIT_LIST } from '../lineMath.js';
import { api, inr, rid, istToday, shortDate, store } from '../lib.js';
import { cx, Card, Rows, TopBar, PrimaryButton, Stepper, Field, Empty } from '../ui.jsx';
import { name0 } from './shared.jsx';
import { useRates, stockView, qtyFmt, stockTone } from './stockRules.jsx';

export function OrderList({ app }) {
  const { t, L, data } = app;
  const rates = useRates(app);
  // what runs out soon, plus anything the shopkeeper adds to the same order
  const [extra, setExtra] = useState(() => (app.route.add ? [app.route.add] : []));
  const all = data.products.map((p) => stockView(p, rates));
  const items = all.filter((i) => i.crit || i.warn || extra.includes(i.id));
  // something the shop has never stocked goes on the order by name only; it joins stock when it arrives
  const [fresh, setFresh] = useState([]);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('packet');
  const typed = name.trim().toLowerCase();
  const [writing, setWriting] = useState(false);
  const [find, setFind] = useState('');
  // runs out within two weeks: offered inside the order, one tap to take
  const soon = all.filter((i) => !items.includes(i) && i.days != null && i.days <= 14).sort((a, b) => a.days - b.days);
  // the rest, soonest-to-run-out first; items with no sales yet go last, by name
  const rest = all.filter((i) => !items.includes(i) && !soon.includes(i))
    .sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity) || name0(a.name).localeCompare(name0(b.name)));
  const addFresh = () => {
    if (typed.length < 2) return;
    // a name the shelf already has joins as that item, so the order keeps its real unit
    const shelf = all.find((i) => name0(i.name).toLowerCase() === typed);
    if (shelf) setExtra((s) => (s.includes(shelf.id) ? s : [...s, shelf.id]));
    else setFresh((s) => [...s, { id: rid(), name: name.trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase()), unit, qty: 1 }]);
    setName(''); setWriting(false);
  };
  const bumpFresh = (f, d) => { setFresh((s) => s.map((x) => (x.id === f.id ? { ...x, qty: Math.max(0, x.qty + d) } : x)).filter((x) => x.qty > 0)); };
  // low now: top up to a week. Not low yet (picked from the rest): a week of sales on top.
  const need = (i) => Math.max(1, Math.ceil(i.rate > 0 ? (i.crit || i.warn ? i.rate * 7 - i.quantity : i.rate * 7) : i.low_threshold * 3 - i.quantity));
  const [qty, setQty] = useState({});
  const q = (i) => qty[i.id] ?? need(i);
  const step = (i) => (need(i) >= 20 ? 5 : 1);
  const bump = (i, d) => { setQty((s) => ({ ...s, [i.id]: Math.max(0, q(i) + d) })); };
  // buying rate per unit, like a sale's rate: remembered per item so the next order starts from the last price
  const [rateMap, setRateMap] = useState({});
  const rateOf = (id) => rateMap[id] ?? String(store.get(`buyRate.${id}`, '') || '');
  const setRateOf = (id, v, keep) => { setRateMap((m) => ({ ...m, [id]: v })); if (keep) store.set(`buyRate.${id}`, Number(v) > 0 ? Number(v) : ''); };
  const lineOf = (id, n) => { const r = Number(rateOf(id)); return r > 0 && n > 0 ? Math.round(r * n * 100) : 0; };
  const lines = [...items.filter((i) => q(i) > 0).map((i) => ({ id: i.id, name: name0(i.name), n: q(i), unit: i.unit })), ...fresh.map((f) => ({ id: f.id, name: f.name, n: f.qty, unit: f.unit }))];
  const total = lines.reduce((a, x) => a + lineOf(x.id, x.n), 0);
  const text = [`${store.get('orderHead', '') || app.shop || t('myShop')} — ${L({ en: 'order', hi: 'ऑर्डर', hinglish: 'order' })} ${shortDate(istToday(), 'long')}`,
    ...lines.map((x) => `• ${x.name}: ${x.n} ${x.unit}${lineOf(x.id, x.n) ? ` × ${inr(Number(rateOf(x.id)) * 100)} = ${inr(lineOf(x.id, x.n))}` : ''}`),
    ...(total ? [`${L({ en: 'Total', hi: 'कुल', hinglish: 'Kul' })}: ${inr(total)}`] : [])].join('\n');
  const any = items.length + fresh.length > 0;
  // opened from a supplier's page: the list goes straight to them
  const [to, setTo] = useState(null);
  useEffect(() => { if (app.route.supplier) api('/api/suppliers/' + app.route.supplier).then(setTo).catch(() => {}); }, [app.route.supplier]); // eslint-disable-line react-hooks/exhaustive-deps
  const sendTo = () => {
    app.whatsapp(to.phone, text);
    store.set('orderedOn', istToday());
    api(`/api/suppliers/${to.id}/entries`, { method: 'POST', body: { request_id: rid(), kind: 'order', text } })
      .catch(() => app.showToast(L({ en: 'Sent, but not saved in history', hi: 'भेजा, पर हिसाब में नहीं जुड़ा', hinglish: 'Bheja, par hisaab mein nahi juda' }), true));
    app.showToast(L({ en: `Order sent to ${to.name}`, hi: `${to.name} को ऑर्डर भेजा`, hinglish: `${to.name} ko order bheja` }));
    app.go('supplier', { id: to.id, ask: 'order', amount: total });
  };
  const shown = find.trim() ? rest.filter((i) => i.name.toLowerCase().includes(find.trim().toLowerCase())) : rest;
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col">
      <TopBar title={L({ en: 'What to order', hi: 'क्या मँगाना है', hinglish: 'Kya mangana hai' })} onBack={() => (app.route.supplier ? app.go('supplier', { id: app.route.supplier }) : app.go('stock'))} back={t('close')} />
      <div className="flex flex-col gap-1 px-6 pt-3">
        <span className="text-body text-sub">{L({ en: 'These amounts come from your sales. Change any of them.', hi: 'ये मात्रा आपकी बिक्री से है। कोई भी बदलिए।', hinglish: 'Yeh matra aapki bikri se hai. Koi bhi badaliye.' })}</span>
      </div>
      {/* 1. what goes on this order */}
      <h3 className="m-0 mt-5 px-6 text-body font-semibold text-sub">{L({ en: `In this order · ${items.length + fresh.length}`, hi: `इस ऑर्डर में · ${items.length + fresh.length}`, hinglish: `Is order mein · ${items.length + fresh.length}` })}</h3>
      {any || soon.length ? (
        <Card className="mt-2 px-4 py-1.5">
          <Rows>
            {items.map((i) => (
              <div key={i.id} className="flex flex-col gap-2 py-3">
                <div className="flex items-center gap-2.5">
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-row font-semibold">{name0(i.name)}</span>
                  <span className="text-meta font-semibold" style={{ color: i.crit || i.warn ? stockTone(i, L).ink : 'var(--color-sub)' }}>{i.quantity <= 0 ? L({ en: 'Out of stock', hi: 'ख़त्म', hinglish: 'Khatam' }) : `${qtyFmt(i.quantity)} ${i.unit} ${L({ en: 'left', hi: 'बचा', hinglish: 'bacha' })}`}</span>
                </span>
                <Stepper value={`${q(i)} ${i.unit}`} minW={84} onDec={() => bump(i, -step(i))} onInc={() => bump(i, step(i))} labelDec={L({ en: 'Less', hi: 'कम', hinglish: 'Kam' })} labelInc={L({ en: 'More', hi: 'ज़्यादा', hinglish: 'Zyada' })} />
                </div>
                <RateLine app={app} unit={i.unit} rate={rateOf(i.id)} total={lineOf(i.id, q(i))} onChange={(v) => setRateOf(i.id, v, true)} />
              </div>
            ))}
            {fresh.map((f) => (
              <div key={f.id} className="flex flex-col gap-2 py-3">
                <div className="flex items-center gap-2.5">
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-row font-semibold">{f.name}</span>
                  <span className="text-meta font-semibold text-lime-ink">{L({ en: 'New item', hi: 'नया सामान', hinglish: 'Naya samaan' })}</span>
                </span>
                <Stepper value={`${f.qty} ${f.unit}`} minW={84} onDec={() => bumpFresh(f, -1)} onInc={() => bumpFresh(f, 1)} labelDec={L({ en: 'Less', hi: 'कम', hinglish: 'Kam' })} labelInc={L({ en: 'More', hi: 'ज़्यादा', hinglish: 'Zyada' })} />
                </div>
                <RateLine app={app} unit={f.unit} rate={rateOf(f.id)} total={lineOf(f.id, f.qty)} onChange={(v) => setRateOf(f.id, v, false)} />
              </div>
            ))}
          </Rows>
          {total > 0 && (
            <div className="-mx-4 flex items-baseline justify-between border-t border-line-2 px-4 pt-2.5 pb-1.5">
              <span className="text-body font-semibold">{L({ en: 'Order total', hi: 'ऑर्डर का कुल', hinglish: 'Order ka kul' })}</span>
              <span className="num text-title font-semibold">{inr(total)}</span>
            </div>
          )}
          {soon.length > 0 && (
            // not urgent yet, but will be before the next order: offered, not added
            <div className={cx('pb-1.5', any && '-mx-4 mt-1.5 border-t border-dashed border-line-3 px-4 pt-2.5')}>
              <h4 className="m-0 pt-1 text-meta font-semibold text-sub">{L({ en: 'Running out soon', hi: 'जल्दी ख़त्म होगा', hinglish: 'Jaldi khatam hoga' })}</h4>
              {soon.map((i) => (
                <div key={i.id} className="flex min-h-[52px] items-center gap-2.5 py-1.5">
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="truncate text-row font-semibold">{name0(i.name)}</span>
                    <span className="text-meta text-sub">{i.quantity <= 0 ? L({ en: 'Out of stock', hi: 'ख़त्म', hinglish: 'Khatam' }) : `${qtyFmt(i.quantity)} ${i.unit} ${L({ en: 'left', hi: 'बचा', hinglish: 'bacha' })}`}</span>
                  </span>
                  <button type="button" onClick={() => setExtra((s) => [...s, i.id])} aria-label={L({ en: `Add ${name0(i.name)}, ${need(i)} ${i.unit}`, hi: `${name0(i.name)} जोड़ें, ${need(i)} ${i.unit}`, hinglish: `${name0(i.name)} jodein, ${need(i)} ${i.unit}` })}
                    className="press flex h-10 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-dashed border-line-3 bg-transparent px-3.5 text-body font-semibold text-forest">
                    <Plus weight="bold" /><span className="num">{need(i)} {i.unit}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : <Empty icon={<Check weight="bold" />} title={L({ en: 'Nothing to order', hi: 'कुछ मँगाना नहीं', hinglish: 'Kuch mangana nahi' })} />}

      {/* 2. the rest of the shelf, quieter: no card, just a list to pick from */}
      <div className="mt-7 flex items-center justify-between gap-3 px-6">
        <h3 className="m-0 text-meta font-semibold text-sub">{L({ en: 'Add more', hi: 'और जोड़ें', hinglish: 'Aur jodein' })}</h3>
        {!writing && (
          <button type="button" onClick={() => setWriting(true)} className="press flex h-11 items-center gap-1.5 rounded-full border-0 bg-white px-3.5 text-meta font-semibold text-forest shadow-card">
            <PencilSimple weight="bold" />{L({ en: 'New item', hi: 'नया सामान', hinglish: 'Naya samaan' })}
          </button>
        )}
      </div>
      {writing && (
        <form className="mx-4 mt-2.5 flex flex-col gap-2 rounded-[20px] bg-white p-3 shadow-card" onSubmit={(e) => { e.preventDefault(); addFresh(); }}>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={L({ en: 'Item name, e.g. Surf Excel', hi: 'सामान का नाम, जैसे सर्फ़ एक्सेल', hinglish: 'Samaan ka naam, jaise Surf Excel' })}
            aria-label={L({ en: 'Item name', hi: 'सामान का नाम', hinglish: 'Samaan ka naam' })} className="h-11 rounded-full border-0 bg-paper px-4 text-row outline-none focus-visible:outline-2 focus-visible:outline-forest" />
          <div className="flex items-center gap-2">
            <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label={L({ en: 'Unit', hi: 'इकाई', hinglish: 'Unit' })} className="h-11 flex-1 rounded-full border-0 bg-paper px-4 text-body font-semibold">
              {UNIT_LIST.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
            <button type="button" aria-label={L({ en: 'Cancel', hi: 'रद्द करें', hinglish: 'Rehne dein' })} onClick={() => { setWriting(false); setName(''); }} className="grid size-11 shrink-0 place-items-center rounded-full border-0 bg-paper text-sub"><X weight="bold" /></button>
            <button type="submit" disabled={typed.length < 2} className="press flex h-11 shrink-0 items-center gap-1 rounded-full border-0 bg-forest px-5 text-body font-semibold text-white disabled:opacity-40"><Plus weight="bold" />{L({ en: 'Add', hi: 'जोड़ें', hinglish: 'Jodein' })}</button>
          </div>
        </form>
      )}
      {/* filter the shelf by name */}
      {rest.length > 0 && (
        <Field className="mt-2.5" icon={<MagnifyingGlass weight="bold" />} value={find} onChange={(e) => setFind(e.target.value)} placeholder={L({ en: 'Find an item', hi: 'सामान ढूँढें', hinglish: 'Samaan dhoondhein' })} aria-label={L({ en: 'Find an item', hi: 'सामान ढूँढें', hinglish: 'Samaan dhoondhein' })} type="search" />
      )}
      {shown.length > 0 && (
        <div className="mx-4 mt-2 rounded-[20px] border border-line-2 px-4 py-1">
          <Rows>
            {shown.map((i) => (
              <button key={i.id} type="button" onClick={() => setExtra((s) => [...s, i.id])} aria-label={L({ en: `Add ${name0(i.name)}`, hi: `${name0(i.name)} जोड़ें`, hinglish: `${name0(i.name)} jodein` })} className="flex min-h-[52px] w-full items-center gap-3 border-0 bg-transparent py-2 text-left">
                <span className="flex min-w-0 flex-1 items-baseline gap-2"><span className="truncate text-row font-semibold">{name0(i.name)}</span><span className="shrink-0 text-meta text-sub">{qtyFmt(i.quantity)} {i.unit}</span></span>
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-lime-soft text-forest"><Plus weight="bold" /></span>
              </button>
            ))}
          </Rows>
        </div>
      )}
      {any && (
        // one way out: pick a supplier (or add one's WhatsApp number) and the list goes there
        <div className="sticky bottom-0 z-[5] mt-auto grid grid-cols-[58px_1fr] gap-2.5 bg-[linear-gradient(180deg,rgba(243,244,240,0),#F3F4F0_30%)] px-4 pt-6 pb-[max(22px,env(safe-area-inset-bottom))]">
          <button type="button" aria-label={L({ en: 'Share list', hi: 'सूची भेजें', hinglish: 'List bhejein' })} onClick={() => app.share(text)} className="grid h-[58px] place-items-center rounded-full border-0 bg-white text-[1.375rem] shadow-card"><ShareNetwork weight="duotone" /></button>
          <PrimaryButton data-tour="order" className="h-[58px]" onClick={() => (to ? sendTo() : app.openSheet('orderTo', { text, amount: total }))}><WhatsappLogo weight="fill" /><span className="truncate">{to ? L({ en: `Send to ${to.name}`, hi: `${to.name} को भेजें`, hinglish: `${to.name} ko bhejein` }) : L({ en: 'Order now', hi: 'ऑर्डर करें', hinglish: 'Order karein' })}</span></PrimaryButton>
        </div>
      )}
    </div>
  );
}

/** Rate per unit under an order row, typed like a sale's rate; shows the line amount once filled. */
function RateLine({ app, unit, rate, total, onChange }) {
  const { L } = app;
  return (
    <div className="flex items-center gap-2 text-meta">
      <label className="flex h-11 items-center gap-1 rounded-full bg-paper px-3 focus-within:outline-2 focus-within:outline-forest">
        <span className="font-semibold text-sub">₹</span>
        <input value={rate} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" placeholder={L({ en: 'rate', hi: 'रेट', hinglish: 'rate' })}
          aria-label={L({ en: `Rate per ${unit}`, hi: `प्रति ${unit} रेट`, hinglish: `Rate per ${unit}` })} className="num w-14 border-0 bg-transparent p-0 font-semibold outline-none" />
        <span className="text-sub">/{unit}</span>
      </label>
      {total > 0 && <span className="num ml-auto font-semibold">= {inr(total)}</span>}
    </div>
  );
}
