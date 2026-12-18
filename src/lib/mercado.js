// Sección Mercado: lógica pura (sin DOM) sobre los datos de Data912 (https://data912.com/live/{clave}).
// Portado de PruebaMercado (app.js / format.js). Valores faltantes o no numéricos → null (nunca 0).

export const DATA912 = 'https://data912.com/';
export const KEYS = ['mep', 'ccl', 'arg_stocks', 'arg_cedears', 'arg_bonds'];
export const KEY_LABEL = { mep: 'Dólar MEP', ccl: 'Dólar CCL', arg_stocks: 'Acciones', arg_cedears: 'CEDEARs', arg_bonds: 'Bonos' };
export const MARKETS = ['arg_stocks', 'arg_cedears', 'arg_bonds'];
export const MARKET_TITLE = { arg_stocks: 'Acciones argentinas', arg_cedears: 'CEDEARs', arg_bonds: 'Bonos soberanos y provinciales' };

const nf0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });

/** Número finito o null. Evita que `null`, '' o texto pasen como 0. */
export const num = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export const NA = 'sin dato';
export function fmtPrice(v) {
  const n = num(v); if (n === null) return NA;
  const a = Math.abs(n);
  if (a < 10) return n.toLocaleString('es-AR', { maximumFractionDigits: 4 });
  if (a < 1000) return n.toLocaleString('es-AR', { maximumFractionDigits: 2 });
  return nf0.format(Math.round(n));
}
export const fmtCompact = (v) => { const n = num(v); return n === null ? NA : compact.format(n); };
export const fmtPct = (v) => { const n = num(v); return n === null ? NA : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`; };
export const fmtDollar = (v) => { const n = num(v); return n === null ? NA : `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
export const hhmm = (t) => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });

/** La API devuelve un array; se tolera también { value: [...] } o { data: [...] }. */
export function normalizeRows(v) {
  if (Array.isArray(v)) return v;
  if (Array.isArray(v?.value)) return v.value;
  if (Array.isArray(v?.data)) return v.data;
  return [];
}

export const tickerOf = (r) => String(r.symbol || r.ticker || r.ticker_ar || r.ticker_usa || '').toUpperCase() || null;

/** Suben / bajan: sólo activos con variación numérica y volumen > 0 (como PruebaMercado). */
export function movers(rows, n = 8) {
  const ok = rows.filter((r) => num(r.pct_change) !== null && num(r.v) > 0 && tickerOf(r));
  const up = ok.filter((r) => num(r.pct_change) > 0).sort((a, b) => b.pct_change - a.pct_change).slice(0, n);
  const down = ok.filter((r) => num(r.pct_change) < 0).sort((a, b) => a.pct_change - b.pct_change).slice(0, n);
  return { up, down, total: ok.length };
}

export function volumeLeaders(rows, n = 10) {
  return rows.filter((r) => num(r.v) !== null && num(r.v) > 0 && tickerOf(r)).sort((a, b) => b.v - a.v).slice(0, n);
}

/** Dólar implícito por instrumento. MEP: bonos (panel "bonds"). CCL: acciones y CEDEARs. */
export function implied(kind, rows) {
  const list = kind === 'mep'
    ? rows.filter((r) => r.panel === 'bonds').map((r) => ({ ticker: tickerOf(r), bid: num(r.bid), ask: num(r.ask), mark: num(r.mark), vol: num(r.v_ars) }))
    : rows.map((r) => ({ ticker: tickerOf(r), panel: r.arg_panel, bid: num(r.CCL_bid), ask: num(r.CCL_ask), mark: num(r.CCL_mark), vol: num(r.ars_volume) }));
  const seen = new Set(); // la API repite algunas filas idénticas (p. ej. MELI): se cuenta una sola vez
  return list.filter((r) => r.ticker && r.mark !== null && r.vol !== null && r.vol > 0 && !seen.has(r.ticker + r.panel) && seen.add(r.ticker + r.panel)).sort((a, b) => b.vol - a.vol);
}

export function median(values) {
  const v = values.filter((x) => x !== null).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Filas de la tabla del buscador: los tres mercados juntos, con su etiqueta. */
export function searchRows(data) {
  const out = [];
  for (const k of MARKETS) for (const r of data[k]?.rows ?? []) {
    const t = tickerOf(r); if (!t) continue;
    out.push({ ticker: t, market: KEY_LABEL[k], price: num(r.c), pct: num(r.pct_change), vol: num(r.v), ops: num(r.q_op), bid: num(r.px_bid), ask: num(r.px_ask) });
  }
  return out;
}

/** Orden por columna con los null siempre al final. */
export function sortRows(rows, key, dir) {
  const s = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = a[key], y = b[key];
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return typeof x === 'string' ? s * x.localeCompare(y, 'es') : s * (x - y);
  });
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
