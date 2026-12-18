// Lectura de snapshots en tiempo de build (Astro). Los JSON los genera scripts/fetch-data.mjs;
// los campos editoriales (tema, textos, dirección buena, anotaciones, hidden) vienen de data/catalog.json.
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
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
      goodDirection: e.goodDirection ?? 'neutral', whatIs: e.whatIs ?? null, howToRead: e.howToRead ?? null, annotations: e.annotations ?? [], historical: !!e.historical, featured: !!e.featured, changeKind: e.changeKind ?? null,
      official: e.official !== false, sourceNote: e.sourceNote ?? null, officialPage: e.officialPage ?? null };
    cache.push(d);
  }
  return cache;
}
export const loadCurrent = () => loadDatasets().filter((d) => !d.historical);
export const byTopic = (slug) => loadCurrent().filter((d) => d.topic === slug);
export const topicsWithData = () => TOPICS.filter((t) => byTopic(t.slug).length);

export { defaultSeriesIndex, displayRows, displayFreq, stats } from './stats.js';

// Ficha para consultar en vivo la API de series o la del BCRA desde el navegador (sólo datasets "seriesapi" o "bcra" publicados).
// Lleva lo necesario para normalizar igual que el build: ids, series (escala y derivadas), agregado mensual
// y los campos editoriales que usan las cifras (dirección buena, tipo de variación).
// Fuentes que se consultan en vivo desde el navegador (ambas permiten CORS).
const LIVE_SOURCES = ['seriesapi', 'bcra'];
export function liveSpecs() {
  const pub = new Set(loadDatasets().map((d) => d.id));
  return Object.fromEntries(catalog.filter((e) => LIVE_SOURCES.includes(e.source) && pub.has(e.id)).map((e) => [e.id, {
    id: e.id, source: e.source, ids: e.ids, aggregate: e.aggregate, frequency: e.frequency,
    series: e.series.map(({ column, label, unit, scale, derived, default: def }) => ({ column, label, unit, scale, derived, default: def })),
    goodDirection: e.goodDirection ?? 'neutral', changeKind: e.changeKind ?? null,
  }]));
}
export const isLive = (d) => LIVE_SOURCES.includes(d.source);

// Sólo series de tiempo: las cotizaciones (hoy) y las licitaciones no cuentan como «dato publicado» del inicio.
export function latestDataDate(ds = loadCurrent()) { return ds.filter((d) => d.kind === 'timeseries').map((d) => d.lastDataDate).filter(Boolean).sort().at(-1); }
export { TOPICS, topicBySlug };
