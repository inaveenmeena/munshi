import { Package, ArrowRight, PencilSimple, Microphone } from '@phosphor-icons/react';
import { store } from '../lib.js';
import { cx, PageTitle, PrimaryButton, Segmented, Avatar, Empty, ROW } from '../ui.jsx';
import { name0, StatusGroup, ROW_PRESS, TONE } from './shared.jsx';
import { useRates, stockView, qtyFmt, stockTone } from './stockRules.jsx';
import { Suppliers } from './Suppliers.jsx';

export function Stock({ app }) {
  const { t, L, data } = app;
  // the tab lives in the route, so tapping Maal in the nav always opens Items
  const tab = app.route.tab || 'items';
  const setTab = (v) => app.go('stock', { tab: v });
  // supplier bills and orders are for the shops that want them; switched on in Settings
  const suppliers = store.get('suppliers', false);
  const rates = useRates(app);
  const items = data.products.map((p) => stockView(p, rates)).sort((a, b) => (b.crit - a.crit) || (b.warn - a.warn) || ((a.days ?? 999) - (b.days ?? 999)));
  const soon = items.filter((i) => i.crit || i.warn);
  const crit = items.filter((i) => i.crit).length;
  return (
    <div className="animate-fade">
      <PageTitle>{t('stockTitle')}</PageTitle>
      {suppliers && <Segmented className="mt-3" value={tab} onChange={setTab} label={t('stockTitle')} options={[['items', L({ en: 'Items', hi: 'सामान', hinglish: 'Items' })], ['sup', L({ en: 'Suppliers', hi: 'सप्लायर', hinglish: 'Suppliers' })]]} />}
      {tab === 'items' || !suppliers ? (
        <>
          <section className="card-maal mx-4 mt-3.5 flex animate-in flex-col gap-4 rounded-[24px] p-5">
            <div className="flex flex-col gap-1">
              <h2 className="m-0 text-body font-semibold text-st-amber-ink">{L({ en: 'Stock', hi: 'माल', hinglish: 'Stock ka haal' })}</h2>
              <p className="m-0 text-title leading-tight font-semibold tracking-[-.02em] text-balance">{soon.length ? L({ en: `${soon.length} items will run out soon`, hi: `${soon.length} सामान जल्दी ख़त्म होंगे`, hinglish: `${soon.length} items jaldi khatam honge` }) : L({ en: 'Everything is stocked', hi: 'सब सामान भरा है', hinglish: 'Sab samaan bhara hai' })}</p>
              <span className="text-meta text-sub">{L({ en: 'Worked out from how fast they sell', hi: 'बिक्री की रफ़्तार से निकाला', hinglish: 'Bikri ki raftaar se nikala' })}</span>
            </div>
            {soon.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {crit > 0 && <span className="num flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1.5 text-meta font-semibold"><span className="size-2 rounded-full" style={{ background: TONE.red.ring }} aria-hidden="true" />{L({ en: `${crit} order now`, hi: `${crit} अभी मँगाएँ`, hinglish: `${crit} abhi mangayein` })}</span>}
                {soon.length - crit > 0 && <span className="num flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1.5 text-meta font-semibold"><span className="size-2 rounded-full" style={{ background: TONE.amber.ring }} aria-hidden="true" />{L({ en: `${soon.length - crit} running low`, hi: `${soon.length - crit} कम है`, hinglish: `${soon.length - crit} kam hai` })}</span>}
              </div>
            )}
            <div className="flex gap-2">
              {soon.length > 0 && <PrimaryButton className="h-[52px] flex-1 text-row" onClick={() => app.go('order')}>{L({ en: 'Order now', hi: 'ऑर्डर करें', hinglish: 'Order karein' })}<ArrowRight weight="bold" /></PrimaryButton>}
              {/* stock has its own mic: here every sentence is a count, never a sale */}
              <button type="button" className={cx('press flex h-[52px] items-center justify-center gap-2 rounded-full border-0 bg-white/75 text-row font-semibold text-ink', soon.length ? 'px-4' : 'flex-1')} onClick={() => app.onStockMic()} aria-label={L({ en: 'Count stock by voice', hi: 'बोलकर माल गिनें', hinglish: 'Bolkar stock ginein' })}>
                <Microphone weight="fill" />{L({ en: 'Count', hi: 'गिनें', hinglish: 'Ginein' })}
              </button>
            </div>
          </section>
          {items.length ? [
            ['crit', L({ en: 'Order now', hi: 'अभी मँगाएँ', hinglish: 'Abhi mangayein' }), items.filter((i) => i.crit)],
            ['warn', L({ en: 'Running low', hi: 'कम है', hinglish: 'Kam hai' }), items.filter((i) => i.warn)],
            ['fine', L({ en: 'Well stocked', hi: 'भरा है', hinglish: 'Bhara hai' }), items.filter((i) => !i.crit && !i.warn)],
          ].filter(([, , g]) => g.length).map(([key, label, group]) => (
            <StatusGroup key={key} tone={{ crit: TONE.red, warn: TONE.amber, fine: TONE.green }[key]} label={label} count={group.length}>
              {group.map((i, k) => {
                const tone = stockTone(i, L);
                const loud = key !== 'fine';
                const r = i.rate > 0 ? (i.rate < 10 ? +i.rate.toFixed(1) : Math.round(i.rate)) : null;
                // the right side answers "how long will it last?"; no sales yet means no guess
                const big = i.quantity <= 0 ? L({ en: 'Out', hi: 'ख़त्म', hinglish: 'Khatam' }) : i.days == null ? null : i.days < 1 ? L({ en: 'Today', hi: 'आज', hinglish: 'Aaj' }) : `${i.days} ${L({ en: i.days === 1 ? 'day' : 'days', hi: 'दिन', hinglish: 'din' })}`;
                const small = i.quantity <= 0 ? null : i.days == null ? null : i.days < 1 ? L({ en: 'runs out', hi: 'ख़त्म होगा', hinglish: 'khatam hoga' }) : L({ en: 'left', hi: 'चलेगा', hinglish: 'chalega' });
                return (
                  <button key={i.id} type="button" onClick={() => app.openSheet('product', { id: i.id, tone })} ref={i.id === app.screen.highlight ? (el) => el?.scrollIntoView({ block: 'center', behavior: 'smooth' }) : undefined}
                    className={cx(ROW, ROW_PRESS, i.id === app.screen.highlight && 'bg-lime-soft')} style={{ width: 'calc(100% + 1rem)' }}>
                    <Avatar name={name0(i.name)} size={40} ring={loud ? tone.ring : null} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
                      <span className="truncate text-row font-semibold">{name0(i.name)}</span>
                      <span className="truncate text-meta text-sub">{qtyFmt(i.quantity)} {i.unit} {L({ en: 'left', hi: 'बचा', hinglish: 'bacha' })}{r ? ` · ${L({ en: `sells ${r}/day`, hi: `रोज़ ${r} बिकता`, hinglish: `roz ${r} bikta`, ta: `தினம் ${r}` })}` : ''}</span>
                    </span>
                    {big ? (
                      <span className="flex shrink-0 flex-col items-end leading-tight">
                        <span className="num text-amount font-semibold">{big}</span>
                        {small && <span className={cx('text-meta', loud ? 'font-semibold' : 'text-sub')} style={loud ? { color: tone.ink } : undefined}>{small}</span>}
                      </span>
                    ) : <span className="shrink-0 text-meta text-sub">{L({ en: 'No sales yet', hi: 'अभी बिक्री नहीं', hinglish: 'Abhi bikri nahi' })}</span>}
                  </button>
                );
              })}
            </StatusGroup>
          )) : <Empty icon={<Package weight="duotone" />} title={L({ en: 'No items yet', hi: 'अभी कोई सामान नहीं', hinglish: 'Abhi koi samaan nahi' })} sub={L({ en: 'Say “Cheeni ke 20 kilo aaye” to add stock.', hi: 'बोलिए "चीनी के 20 किलो आए"', hinglish: 'Boliye "Cheeni ke 20 kilo aaye"' })} />}
          <button type="button" onClick={() => app.go('stockEdit')} className="mx-4 mt-2.5 flex h-[52px] w-[calc(100%-32px)] items-center justify-center gap-2 rounded-full border-[1.5px] border-dashed border-line-3 bg-transparent text-row font-semibold"><PencilSimple weight="bold" />{L({ en: 'Update stock', hi: 'माल अपडेट करें', hinglish: 'Maal update karein' })}</button>
        </>
      ) : <Suppliers app={app} />}
    </div>
  );
}
