// Cifras de un indicador (último valor, variaciones, máx/mín) y modelos de tarjeta.
// Puro: lo usan el build (Astro) y el navegador (datos en vivo), así los números no se desfasan entre ambos.
import { fmtPeriodShort, fmtDate, fmtParts, fmtDelta } from './format.js';

export function defaultSeriesIndex(d) { const i = d.series.findIndex((s) => s.default); return i < 0 ? 0 : i; }
export const displayRows = (d) => d.monthlyRows ?? d.rows;
export const displayFreq = (d) => (d.monthlyRows ? 'monthly' : d.frequency);

const pts = (d, idx) => displayRows(d).filter((r) => r[idx + 1] != null).map((r) => [r[0], r[idx + 1]]);

// changeKind "abs": diferencia en la unidad del dato (para saldos que pueden cruzar el cero, donde un % no tiene sentido).
function change(last, prev, unit, changeKind) {
  if (!prev) return null;
  if (changeKind === 'abs') return { kind: 'abs', delta: last[1] - prev[1], unit };
  if (unit === '%') return { kind: 'pp', delta: last[1] - prev[1] };
  if (!prev[1]) return null;
  return { kind: 'pct', delta: (last[1] / prev[1] - 1) * 100 };
}

// Cifras del indicador (serie por defecto): último valor, variaciones, máximo y mínimo.
export function stats(d) {
  if (d.kind !== 'timeseries') return null;
  const idx = defaultSeriesIndex(d), s = d.series[idx], freq = displayFreq(d), p = pts(d, idx);
  if (p.length < 2) return null;
  const last = p.at(-1), prev = p.at(-2);
  const [y, rest] = [+last[0].slice(0, 4), last[0].slice(4)];
  const yo = p.find((r) => r[0] === `${y - 1}${rest}`);
  let max = p[0], min = p[0];
  for (const r of p) { if (r[1] > max[1]) max = r; if (r[1] < min[1]) min = r; }
  return {
    idx, series: s, freq, last, prev, prevLabel: fmtPeriodShort(prev[0], freq), yoyLabel: yo ? fmtDate(yo[0], freq) : String(y - 1),
    mom: change(last, prev, s.unit, d.changeKind), yoy: freq === 'annual' ? null : change(last, yo, s.unit, d.changeKind), max, min, points: p,
    // "bueno" / "malo" / "neutral" según la dirección que el catálogo declara como positiva
    tone(ch) {
      if (!ch || d.goodDirection === 'neutral') return 'neutral';
      const dir = Math.abs(ch.delta) < 0.05 ? 'flat' : ch.delta > 0 ? 'up' : 'down';
      return dir === 'flat' ? 'neutral' : dir === d.goodDirection ? 'good' : 'bad';
    },
  };
}

export const ARROW = { up: '▲', down: '▼', flat: '■' };
export const VERB = { up: 'subió', down: 'bajó', flat: 'sin cambios' };
export const srDelta = (dl, prevLabel) => `${VERB[dl.dir]}${dl.dir !== 'flat' ? ` ${dl.text.replace('pp', 'puntos porcentuales')}` : ''} respecto de ${prevLabel}`;

// Todo lo que muestra una tarjeta de indicador.
export function cardModel(d, st = stats(d)) {
  const p = fmtParts(st.last[1], st.series.unit);
  const dl = fmtDelta(st.mom);
  const win = st.points.slice(-(d.frequency === 'annual' ? 20 : 60));
  return {
    p, dl, tone: st.tone(st.mom), prevLabel: st.prevLabel,
    what: `${st.series.label}${d.monthlyRows ? (d.monthlyAggregate === 'last' ? ' · último dato del mes' : ' · prom. mensual') : ''}`,
    values: win.map((r) => r[1]),
    range: `${win[0][0].slice(0, 4)} – ${win.at(-1)[0].slice(0, 4)}`,
    lastLabel: fmtDate(st.last[0], st.freq),
  };
}

// Geometría del mini gráfico (área + línea + punto final), en un viewBox de 200 de ancho.
export function sparkGeometry(values, big = false) {
  const v = values.filter((x) => x != null);
  const W = 200, H = big ? 72 : 52, P = 4;
  if (v.length < 2) return { W, H, line: '', area: '', dot: null };
  const min = Math.min(...v), max = Math.max(...v), span = max - min || 1;
  const pt = v.map((x, i) => [P + (i / (v.length - 1)) * (W - 2 * P), P + (1 - (x - min) / span) * (H - 2 * P)]);
  const line = pt.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const area = `${line}L${pt.at(-1)[0].toFixed(1)},${H}L${pt[0][0].toFixed(1)},${H}Z`;
  const [lx, ly] = pt.at(-1);
  return { W, H, line, area, dot: { x: (lx / W) * 100, y: (ly / H) * 100 } };
}
