// Lectura de snapshots en tiempo de build (Astro). Los JSON los genera scripts/fetch-data.mjs.
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const catalog = JSON.parse(readFileSync(resolve(ROOT, 'data/catalog.json'), 'utf8'));

export function loadDatasets() {
  const out = [];
  for (const e of catalog) {
    const f = resolve(ROOT, 'public/data', `${e.id}.json`);
    if (!existsSync(f)) continue; // entrada sin snapshot (fetch falló): no se publica
    out.push(JSON.parse(readFileSync(f, 'utf8')));
  }
  return out;
}

export function defaultSeriesIndex(d) { const i = d.series.findIndex((s) => s.default); return i < 0 ? 0 : i; }

// Último valor no nulo de la serie por defecto (y su fecha)
export function headline(d) {
  const i = defaultSeriesIndex(d); const rows = d.monthlyRows ?? d.rows;
  for (let k = rows.length - 1; k >= 0; k--) if (rows[k][i + 1] != null) return { value: rows[k][i + 1], date: rows[k][0], series: d.series[i], idx: i };
  return null;
}

export function groupByCategory(ds) {
  const m = new Map(); for (const d of ds) { if (!m.has(d.category)) m.set(d.category, []); m.get(d.category).push(d); }
  return [...m].sort((a, b) => a[0].localeCompare(b[0], 'es'));
}
