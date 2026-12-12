// One bill line is Qty × Rate = Amount. The shopkeeper fills any two and the third follows:
// a new quantity keeps the rate and moves the amount (how a counter works), a new rate moves
// the amount, and a typed amount moves the rate ("2 kilo, 90 rupaye" -> ₹45/kg).

/** Units a kirana line is sold in, with the step the −/+ buttons take and quick picks. */
export const UNITS = {
  kg: { step: 0.5, picks: [0.25, 0.5, 1, 2, 5], base: 'g', factor: 1000 },
  g: { step: 50, picks: [100, 250, 500], base: 'kg', factor: 1 / 1000 },
  litre: { step: 0.5, picks: [0.5, 1, 2, 5], base: 'ml', factor: 1000 },
  ml: { step: 50, picks: [100, 200, 500], base: 'litre', factor: 1 / 1000 },
  packet: { step: 1, picks: [1, 2, 3, 5] },
  piece: { step: 1, picks: [1, 2, 5, 10] },
  dozen: { step: 1, picks: [1, 2] },
};
export const UNIT_LIST = ['kg', 'g', 'litre', 'ml', 'packet', 'piece', 'dozen'];

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
/** A number as it should sit in an input: no trailing zeros, at most 3 decimals. */
export const show = (n) => (n == null || !Number.isFinite(n) ? '' : String(round(n, 3)));

/**
 * What the shopkeeper typed, as a number. Plain sums work too ("45*2", "90+14"), the way a
 * calculator reads them; anything else is not a number. Parsed by hand, never eval'd.
 */
export function readNum(s) {
  const t = String(s ?? '').replace(/[₹,\s]/g, '').replace(/[x×]/gi, '*');
  if (!t || !/^[\d.+\-*/()]+$/.test(t)) return null;
  const tokens = t.match(/\d*\.?\d+|[+\-*/()]/g);
  if (!tokens || tokens.join('') !== t) return null;
  let i = 0;
  const peek = () => tokens[i];
  const factor = () => {
    const tk = tokens[i++];
    if (tk === '(') { const v = expr(); if (tokens[i++] !== ')') throw new Error('paren'); return v; }
    if (tk === '-') return -factor();
    const v = Number(tk); if (!Number.isFinite(v)) throw new Error('nan'); return v;
  };
  const term = () => { let v = factor(); while (peek() === '*' || peek() === '/') { const op = tokens[i++]; const r = factor(); v = op === '*' ? v * r : v / r; } return v; };
  const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const op = tokens[i++]; const r = term(); v = op === '+' ? v + r : v - r; } return v; };
  try { const v = expr(); return i === tokens.length && Number.isFinite(v) ? v : null; } catch { return null; }
}

/** The starting fields for a line: rate from the line itself, else the product's known price. */
export function startLine(line, product) {
  const q = line.quantity ?? null;
  const a = line.amount ?? null;
  const rate = q && a != null ? a / q : product?.price ?? null;
  let amount = a;
  let auto = null;
  if (amount == null && q && rate) { amount = round(q * rate); auto = 'amount'; }
  else if (q && a != null) auto = 'rate';
  return { qty: show(q), unit: line.unit || product?.unit || '', rate: show(rate), amount: show(amount), auto };
}

/**
 * One field changed: work out the others. `f` is 'qty' | 'rate' | 'amount', `v` what is in it
 * now. Returns the new fields and which one was worked out (`auto`).
 */
export function change(s, f, v) {
  const n = { ...s, [f]: v };
  const q = readNum(n.qty); const r = readNum(n.rate); const a = readNum(n.amount);
  if (f === 'qty') {
    if (q > 0 && r > 0) return { ...n, amount: show(round(q * r)), auto: 'amount' };
    if (q > 0 && a > 0) return { ...n, rate: show(a / q), auto: 'rate' };
    return n;
  }
  if (f === 'rate') return q > 0 && r != null ? { ...n, amount: show(round(q * r)), auto: 'amount' } : { ...n, auto: null };
  if (f === 'amount') return q > 0 && a != null ? { ...n, rate: show(a / q), auto: 'rate' } : { ...n, auto: null };
  return n;
}

/** −/+ on the quantity, by the unit's step, never below one step. */
export function stepQty(s, dir) {
  const st = UNITS[s.unit]?.step || 1;
  const q = readNum(s.qty) || 0;
  const next = Math.max(st, round(Math.round((q + dir * st) / st) * st, 3));
  return change(s, 'qty', show(next));
}

/** kg <-> g, litre <-> ml: the same goods, so quantity and rate convert and the amount stays. */
export function changeUnit(s, unit) {
  const from = UNITS[s.unit];
  if (from?.base === unit) {
    const q = readNum(s.qty); const r = readNum(s.rate);
    return { ...s, unit, qty: q != null ? show(q * from.factor) : s.qty, rate: r != null ? show(r / from.factor) : s.rate };
  }
  return { ...s, unit };
}

/** The line as the bill keeps it, or null while it is not complete. */
export function finish(s) {
  const q = readNum(s.qty); const a = readNum(s.amount);
  if (!(a > 0)) return null;
  if (String(s.qty).trim() !== '' && !(q > 0)) return null;
  return { quantity: q > 0 ? q : null, unit: s.unit || null, amount: round(a) };
}
