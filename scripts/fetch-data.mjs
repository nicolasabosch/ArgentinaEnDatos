#!/usr/bin/env node
// Lee data/catalog.json, descarga/lee cada fuente, normaliza y escribe public/data/<id>.json.
// Sin dependencias externas. Sale con código 1 si alguna entrada falla.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCensusSummary, alignCensuses, rowsOfYear, PYRAMID_COLUMNS } from '../src/lib/pyramid.js';
import { existsSync } from 'node:fs';
import { buildSnapshot, extractAuctionsFromHtml } from './sources/licitaciones.mjs';
import { parseCSV, toNum, SERIES_API, BCRA_API, toBaseRows, timeseriesFields, bcraTable } from '../src/lib/normalize.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'public/data');
const CKAN = 'https://datos.gob.ar/api/3/action/package_show?id=';
const UA = { 'user-agent': 'ArgentinaEnDatos/0.1 (snapshot fetcher)' };
const out = (s) => process.stdout.write(s + '\n');

// ---------- utilidades ----------
async function getText(url) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
  // UTF-8 explícito, sin depender de headers ni de la consola.
  return new TextDecoder('utf-8').decode(await res.arrayBuffer()).replace(/^\uFEFF/, '');
}

// ---------- fuentes ----------
async function loadTable(entry) {
  // Devuelve { header, records:[[...]] , meta }
  if (entry.source === 'manual') {
    const text = (await readFile(resolve(ROOT, entry.file), 'utf8')).replace(/^\uFEFF/, '');
    const t = parseCSV(text); return { header: t[0].map((h) => h.trim()), records: t.slice(1), meta: {} };
  }
  if (entry.source === 'datosgobar') {
    const t = parseCSV(await getText(entry.url));
    let meta = {};
    try {
      const slug = entry.datasetPage.split('/').filter(Boolean).pop();
      const j = JSON.parse(await getText(CKAN + slug));
      meta = { sourceModified: j.result.metadata_modified, license: j.result.license_title };
    } catch (e) { out(`  aviso [${entry.id}]: sin metadata CKAN (${e.message})`); }
    return { header: t[0].map((h) => h.trim()), records: t.slice(1), meta };
  }
  if (entry.source === 'seriesapi') {
    const ids = entry.ids.join(',');
    let header = null; const records = [];
    for (let start = 0; ; start += 1000) { // paginado: la API devuelve máx. 1000 filas
      const t = parseCSV(await getText(`${SERIES_API}?ids=${ids}&format=csv&limit=1000&start=${start}`));
      if (!header) header = t[0].map((h) => h.trim());
      const page = t.slice(1); records.push(...page);
      if (page.length < 1000) break;
    }
    // La API nombra las columnas por título; el orden es el de `ids`.
    let meta = {};
    try {
      const j = JSON.parse(await getText(`${SERIES_API}?ids=${ids}&metadata=full&limit=1`));
      const f = j.meta[1]; meta = { landingPage: f.dataset?.landingPage, apiLastDate: f.field?.time_index_end, license: f.dataset?.license, apiSource: f.dataset?.source };
    } catch (e) { out(`  aviso [${entry.id}]: sin metadata de la API (${e.message})`); }
    return { header, records, meta, positional: true };
  }
  if (entry.source === 'bcra') {
    // API oficial del BCRA: historia completa de cada variable (paginada con offset), unida por fecha.
    const getJson = async (url) => JSON.parse(await getText(url));
    const records = await bcraTable(getJson, entry.ids, entry.bcraFrom ?? '1990-01-01', new Date().toISOString().slice(0, 10));
    return { header: null, records, meta: {}, positional: true };
  }
  throw new Error(`source desconocido: ${entry.source}`);
}

function normalizeCategorical(entry, table) {
  const li = table.header.indexOf(entry.labelColumn), vi = table.header.indexOf(entry.valueColumn);
  if (li < 0 || vi < 0) throw new Error('labelColumn/valueColumn no encontradas');
  const rows = table.records.filter((r) => (r[li] ?? '').trim() !== '').map((r) => [r[li].trim(), toNum(r[vi])]);
  return { rows, series: [{ key: entry.valueColumn, label: entry.valueLabel ?? entry.valueColumn, unit: entry.unit ?? '', default: true, derived: false }] };
}

// Pirámide poblacional: dos censos cerrados (JSON manual con filas {ageGroup, female, male, total}); no hay tabla CSV.
async function processPyramid(entry) {
  const read = async (y) => JSON.parse((await readFile(resolve(ROOT, entry.files[y]), 'utf8')).replace(/^\uFEFF/, ''));
  const [r10, r22] = [await read('2010'), await read('2022')];
  const rows = alignCensuses(r10, r22);
  if (!rows.length) throw new Error('censos sin filas');
  const now = new Date().toISOString();
  return {
    id: entry.id, title: entry.title, description: entry.description, category: entry.category, kind: 'pyramid', chart: 'pyramid',
    featured: !!entry.featured, notes: entry.notes ?? null, source: entry.source, sourceOrg: entry.sourceOrg ?? 'Sin dato', license: entry.license ?? 'Sin dato',
    datasetPage: entry.datasetPage ?? null, sources: entry.sources ?? [], downloadUrl: null, fetchedAt: now, sourceModified: null, updatedAt: now, updatedIsFetchDate: true,
    // datos cerrados: la "fecha del dato" es la del último censo
    frequency: 'census', lastDataDate: entry.censusDates['2022'], firstDataDate: entry.censusDates['2010'], years: [2010, 2022],
    series: [], columns: PYRAMID_COLUMNS, rows, rowCount: rows.length,
    summary: buildCensusSummary(rowsOfYear(rows, 2022), rowsOfYear(rows, 2010)),
  };
}

// Campos comunes de los kinds sin tabla (cotizaciones, licitaciones): mismo esqueleto que el resto de los snapshots.
const baseFields = (entry, now) => ({
  id: entry.id, title: entry.title, description: entry.description, category: entry.category, kind: entry.kind, chart: entry.chart,
  featured: false, notes: entry.notes ?? null, source: entry.source, sourceOrg: entry.sourceOrg ?? 'Sin dato', license: entry.license ?? 'Sin dato',
  datasetPage: entry.datasetPage ?? null, downloadUrl: entry.url ?? null, fetchedAt: now, sourceModified: null, updatedAt: now, updatedIsFetchDate: true, series: [],
});

// Cotizaciones del momento (DolarAPI): sólo las casas pedidas en el catálogo. NO se guarda la cotización "oficial" de DolarAPI:
// el oficial sale de la API del BCRA. Si una casa no viene o no trae venta, no se inventa: se omite; si no queda ninguna, falla.
async function processQuotes(entry) {
  const list = JSON.parse(await getText(entry.url));
  if (!Array.isArray(list)) throw new Error('respuesta inesperada de DolarAPI');
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const rows = [];
  for (const q of entry.quotes) {
    const r = list.find((x) => x.casa === q.casa);
    if (!r || num(r.venta) == null || !r.fechaActualizacion) { out(`  aviso [${entry.id}]: sin cotización de ${q.casa}`); continue; }
    rows.push({ casa: q.casa, label: q.label, compra: num(r.compra), venta: num(r.venta), fechaActualizacion: r.fechaActualizacion });
  }
  if (!rows.length) throw new Error('DolarAPI no devolvió ninguna de las cotizaciones pedidas');
  const now = new Date().toISOString();
  return { ...baseFields(entry, now), frequency: 'daily', lastDataDate: rows.map((r) => r.fechaActualizacion).sort().at(-1).slice(0, 10), firstDataDate: null,
    reference: { dataset: entry.referenceDataset, column: entry.referenceColumn }, columns: ['casa', 'label', 'compra', 'venta', 'fechaActualizacion'],
    rows: rows.map((r) => [r.casa, r.label, r.compra, r.venta, r.fechaActualizacion]), rowCount: rows.length };
}

// Licitaciones del Tesoro (scraping de licitaciones.ar, sólo Node). Si falla o no trae licitaciones se CONSERVA el snapshot anterior;
// si no hay ninguno, se siembra con el respaldo (marcado isFallback).
async function processAuctions(entry) {
  const file = resolve(OUT, `${entry.id}.json`);
  try {
    const auctions = extractAuctionsFromHtml(await getText(entry.url));
    const snap = buildSnapshot(auctions);
    return { ...baseFields(entry, snap.fetchedAt), frequency: 'irregular', lastDataDate: snap.latest.date, firstDataDate: snap.items.at(-1).date,
      columns: ['id', 'date', 'totalAdjudicatedARS', 'maturityAmountARS', 'rolloverPercent', 'totalOfferedARS'], ...snap, rows: snap.items, rowCount: snap.items.length };
  } catch (e) {
    out(`  aviso [${entry.id}]: no se pudo obtener/interpretar licitaciones.ar (${e.message})`);
    if (existsSync(file)) { const prev = JSON.parse(await readFile(file, 'utf8')); if (prev.rows?.length) return { ...prev, __keptPrevious: true }; }
    const seed = JSON.parse((await readFile(resolve(ROOT, entry.fallbackFile), 'utf8')).replace(/^\uFEFF/, ''));
    const snap = buildSnapshot(seed, { isFallback: true, warning: e.message, source: 'datos de respaldo incluidos en el sitio' });
    return { ...baseFields(entry, snap.fetchedAt), frequency: 'irregular', lastDataDate: snap.latest.date, firstDataDate: snap.items.at(-1).date,
      columns: ['id', 'date', 'totalAdjudicatedARS', 'maturityAmountARS', 'rolloverPercent', 'totalOfferedARS'], ...snap, rows: snap.items, rowCount: snap.items.length };
  }
}

async function processEntry(entry) {
  if (entry.kind === 'pyramid') return processPyramid(entry);
  if (entry.kind === 'quotes') return processQuotes(entry);
  if (entry.kind === 'auctions') return processAuctions(entry);
  const table = await loadTable(entry);
  const now = new Date().toISOString();
  const base = {
    id: entry.id, title: entry.title, description: entry.description, category: entry.category, kind: entry.kind, chart: entry.chart ?? (entry.kind === 'categorical' ? 'bar' : 'line'),
    featured: !!entry.featured, notes: entry.notes ?? null, source: entry.source,
    sourceOrg: entry.sourceOrg ?? table.meta.apiSource ?? 'Sin dato',
    license: entry.license ?? table.meta.license ?? 'Sin dato',
    datasetPage: entry.datasetPage ?? table.meta.landingPage ?? null,
    downloadUrl: entry.url ?? (entry.source === 'seriesapi' ? `${SERIES_API}?ids=${entry.ids.join(',')}&format=csv` : entry.source === 'bcra' ? `${BCRA_API}${entry.ids[0]}` : null),
    fetchedAt: now,
    // fecha de última actualización de la fuente (CKAN metadata_modified); si no hay, la fecha de descarga
    sourceModified: table.meta.sourceModified ?? null, updatedAt: table.meta.sourceModified ?? now, updatedIsFetchDate: !table.meta.sourceModified,
  };
  if (entry.kind === 'categorical') {
    const { rows, series } = normalizeCategorical(entry, table);
    return { ...base, frequency: null, lastDataDate: null, series, rows, rowCount: rows.length, chart: entry.chart ?? 'bar' };
  }
  // Normalización compartida con el navegador (src/lib/normalize.js): variaciones, recorte y vista mensual de series diarias.
  return { ...base, ...timeseriesFields(entry, toBaseRows(entry, table)) };
}

// ---------- main ----------
const catalog = JSON.parse(await readFile(resolve(ROOT, 'data/catalog.json'), 'utf8'));
await mkdir(OUT, { recursive: true });
const summary = []; let failed = 0;
// Copia anterior del snapshot (si existe), para no reemplazarla por datos peores.
async function readPrevious(id) {
  try { return JSON.parse(await readFile(resolve(OUT, `${id}.json`), 'utf8')); } catch { return null; }
}
for (const entry of catalog) {
  const prev = await readPrevious(entry.id);
  try {
    const data = await processEntry(entry);
    if (!data.rows.length) throw new Error('0 filas tras normalizar');
    // Protección para la actualización automática: si la fuente trae bastante menos historia
    // que la copia anterior, o un último dato más viejo, se conserva la copia y se informa el error.
    if (prev && !data.__keptPrevious && !data.isFallback) {
      if (prev.rowCount && data.rowCount < prev.rowCount - 2) throw new Error(`trajo ${data.rowCount} filas y la copia tiene ${prev.rowCount}`);
      if (prev.lastDataDate && data.lastDataDate && data.lastDataDate < prev.lastDataDate) throw new Error(`último dato ${data.lastDataDate} más viejo que la copia (${prev.lastDataDate})`);
    }
    const kept = data.__keptPrevious; delete data.__keptPrevious;
    if (!kept) await writeFile(resolve(OUT, `${entry.id}.json`), JSON.stringify(data) + '\n', 'utf8');
    summary.push({ id: entry.id, filas: data.rowCount, frecuencia: data.frequency ?? '-', ultimo_dato: data.lastDataDate ?? '-', estado: kept ? 'OK (se conservó la copia anterior)' : data.isFallback ? 'OK (respaldo)' : 'OK' });
  } catch (e) {
    // El archivo anterior no se toca: el sitio sigue mostrando esa copia.
    failed++; summary.push({ id: entry.id, filas: prev?.rowCount ?? 0, frecuencia: '-', ultimo_dato: prev?.lastDataDate ?? '-', estado: 'ERROR: ' + e.message + (prev ? ' (se conservó la copia anterior)' : ''), kept: !!prev });
  }
}
// índice liviano para el sitio (incluye los que fallaron pero conservan su copia anterior)
const ids = summary.filter((s) => s.estado.startsWith('OK') || s.kept).map((s) => s.id);
await writeFile(resolve(OUT, 'index.json'), JSON.stringify({ generatedAt: new Date().toISOString(), ids }) + '\n', 'utf8');
out('\n' + 'id'.padEnd(30) + 'filas'.padStart(7) + '  ' + 'frecuencia'.padEnd(12) + 'último dato'.padEnd(13) + 'estado');
for (const s of summary) out(s.id.padEnd(30) + String(s.filas).padStart(7) + '  ' + s.frecuencia.padEnd(12) + s.ultimo_dato.padEnd(13) + s.estado);
out(`\n${summary.length - failed}/${summary.length} OK, ${failed} con error.`);
process.exitCode = failed ? 1 : 0;
