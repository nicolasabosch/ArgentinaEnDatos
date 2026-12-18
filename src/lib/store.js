// Lectura de snapshots en tiempo de build (Astro). Los JSON los genera scripts/fetch-data.mjs;
// los campos editoriales (tema, textos, dirección buena, anotaciones, hidden) vienen de data/catalog.json.
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fmtPeriodShort, fmtDate } from './format.js';
import { TOPICS, topicBySlug } from './topics.js';

const ROOT = process.cwd();
const catalog = JSON.parse(readFileSync(resolve(ROOT, 'data/catalog.json'), 'utf8'));

let cache = null;
// Datasets publicables (sin los marcados "hidden"), con el catálogo mezclado sobre el snapshot.
export function loadDatasets() {
  if (cache) return cache;
  cache = [];
  for (const e of catalog) {
    if (e.hidden) continue;
    const f = resolve(ROOT, 'public/data', `${e.id}.json`);
    if (!existsSync(f)) continue; // entrada sin snapshot (fetch falló): no se publica
    const snap = JSON.parse(readFileSync(f, 'utf8'));
    const d = { ...snap, title: e.title, description: e.description, notes: e.notes ?? null, topic: e.topic, shortTitle: e.shortTitle ?? e.title,
      goodDirection: e.goodDirection ?? 'neutral', whatIs: e.whatIs ?? null, howToRead: e.howToRead ?? null, annotations: e.annotations ?? [], historical: !!e.historical, featured: !!e.featured, changeKind: e.changeKind ?? null };
    cache.push(d);
  }
  return cache;
}
export const loadCurrent = () => loadDatasets().filter((d) => !d.historical);
export const byTopic = (slug) => loadCurrent().filter((d) => d.topic === slug);
export const topicsWithData = () => TOPICS.filter((t) => byTopic(t.slug).length);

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
const fmtPeriodFull = (iso, freq) => fmtDate(iso, freq);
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
    idx, series: s, freq, last, prev, prevLabel: fmtPeriodShort(prev[0], freq), yoyLabel: yo ? fmtPeriodFull(yo[0], freq) : String(y - 1),
    mom: change(last, prev, s.unit, d.changeKind), yoy: freq === 'annual' ? null : change(last, yo, s.unit, d.changeKind), max, min, points: p,
    // "bueno" / "malo" / "neutral" según la dirección que el catálogo declara como positiva
    tone(ch) {
      if (!ch || d.goodDirection === 'neutral') return 'neutral';
      const dir = Math.abs(ch.delta) < 0.05 ? 'flat' : ch.delta > 0 ? 'up' : 'down';
      return dir === 'flat' ? 'neutral' : dir === d.goodDirection ? 'good' : 'bad';
    },
  };
}

export function latestDataDate(ds = loadCurrent()) { return ds.map((d) => d.lastDataDate).filter(Boolean).sort().at(-1); }
export { TOPICS, topicBySlug };
