// The Hisaab sales chart: paired bars, each slot this period beside the same slot in the period it is
// set against. Built on Recharts in the style of shadcn/ui's bar chart, for the dark green Hisaab card.
// Nothing floats over the bars: tapping a pair selects it, and its two amounts show in the line under
// the chart. Loaded lazily, so Recharts downloads only when the Hisaab tab opens.
import { useState } from 'react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from 'recharts';

const NOW = 'var(--color-lime)';
const PREV = 'rgba(255,255,255,.28)';
// the selected pair sits on a soft band; the bars keep their colours, so colour only ever means which period
const BAND = 'rgba(255,255,255,.1)';

/**
 * points: [{ x: '8a', now: paise, prev: paise }]. best: index lit up first (-1: none).
 * names: { now, prev }. fmt: paise -> '₹1,234'.
 */
export default function SalesChart({ points, best, names, fmt }) {
  const [sel, setSel] = useState(best);
  // a zero draws nothing, not a stub
  const data = points.map((p) => ({ ...p, nowBar: p.now || null, prevBar: p.prev || null }));
  const p = points[sel];
  return (
    <div className="flex flex-col gap-3">
      <div className="h-[148px] w-full" role="group" aria-label={`${names.now}: ${points.map((q) => `${q.x} ${fmt(q.now)}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barGap={3} barCategoryGap="24%"
            onClick={(e) => e?.activeTooltipIndex != null && setSel(Number(e.activeTooltipIndex))}>
            <XAxis dataKey="x" tickLine={false} axisLine={false} tickMargin={8} interval={0}
              tick={({ x, y, payload, index }) => <text x={x} y={y + 10} textAnchor="middle" fontSize={12} fontWeight={index === sel ? 600 : 400} fill={index === sel ? '#fff' : 'rgba(255,255,255,.65)'}>{payload.value}</text>} />
            {/* tracks which pair a tap lands on; draws nothing */}
            <Tooltip content={() => null} cursor={false} />
            <Bar dataKey="nowBar" radius={[5, 5, 2, 2]} maxBarSize={14} animationDuration={500} isAnimationActive
              background={({ x, y, width, height, index }) => (index === sel
                ? <rect key="band" x={x - 7} y={y - 4} width={width * 2 + 3 + 14} height={height + 4} rx={8} fill={BAND} />
                : <g key={index} />)}>
              {data.map((_, i) => <Cell key={i} fill={NOW} />)}
            </Bar>
            <Bar dataKey="prevBar" radius={[5, 5, 2, 2]} maxBarSize={14} animationDuration={500}>
              {data.map((_, i) => <Cell key={i} fill={PREV} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* the selected pair (its slot is the bold label on the axis), read out under the chart; doubles as the legend */}
      <div className="grid grid-cols-2 gap-3" aria-live="polite">
        {[['now', 'bg-lime'], ['prev', 'bg-white/30']].map(([k, c]) => (
          <span key={k} className="flex min-w-0 flex-col gap-0.5 leading-tight">
            <span className="flex min-w-0 items-center gap-1.5 text-meta text-white/70"><span className={`h-3 w-1.5 shrink-0 rounded-sm ${c}`} aria-hidden="true" /><span className="truncate">{names[k]}</span></span>
            <span className="num text-row font-semibold text-white">{p ? fmt(p[k]) : '—'}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
