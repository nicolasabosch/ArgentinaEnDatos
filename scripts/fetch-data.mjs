#!/usr/bin/env node
// Lee data/catalog.json, descarga/lee cada fuente, normaliza y escribe public/data/<id>.json.
// Sin dependencias externas. Sale con código 1 si alguna entrada falla.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'public/data');
const SERIES_API = 'https://apis.datos.gob.ar/series/api/series/';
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

export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Celda vacía / no numérica -> null. Nunca 0.
const toNum = (s) => { if (s == null) return null; const t = String(s).trim(); if (t === '') return null; const n = Number(t.replace(',', '.')); return Number.isFinite(n) ? n : null; };
const round = (n) => (n == null ? null : Math.round(n * 1e6) / 1e6);
const isoDate = (s) => { const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(String(s).trim()); return m ? `${m[1]}-${m[2]}-${m[3] ?? '01'}` : null; };
const dayNum = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
const shiftMonths = (d, n) => { const t = (+d.slice(0, 4)) * 12 + (+d.slice(5, 7) - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`; };

function inferFrequency(dates) {
  if (dates.length < 2) return 'irregular';
  const diffs = []; for (let i = 1; i < dates.length; i++) diffs.push(dayNum(dates[i]) - dayNum(dates[i - 1]));
  diffs.sort((a, b) => a - b); const med = diffs[Math.floor(diffs.length / 2)];
  if (med <= 1.5) return 'daily'; if (med <= 8) return 'weekly'; if (med >= 27 && med <= 33) return 'monthly';
  if (med >= 85 && med <= 95) return 'quarterly'; if (med >= 175 && med <= 190) return 'semiannual'; if (med >= 360 && med <= 370) return 'annual';
  return 'irregular';
}

function aggregateMonthly(rows, nSeries, mode) {
  const g = new Map();
  for (const r of rows) { const k = r[0].slice(0, 7) + '-01'; if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
  return [...g].map(([k, rs]) => {
    const vals = [];
    for (let j = 1; j <= nSeries; j++) {
      const v = rs.map((r) => r[j]).filter((x) => x != null);
      vals.push(v.length === 0 ? null : mode === 'last' ? v[v.length - 1] : round(v.reduce((a, b) => a + b, 0) / v.length));
    }
    return [k, ...vals];
  });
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
  throw new Error(`source desconocido: ${entry.source}`);
}

function normalizeTimeseries(entry, table) {
  const dateIdx = table.positional ? 0 : table.header.indexOf(entry.dateColumn ?? 'indice_tiempo');
  if (dateIdx < 0) throw new Error(`columna de fecha no encontrada: ${entry.dateColumn}`);
  const colIdx = entry.series.map((s, i) => {
    const idx = table.positional ? 1 + entry.ids.indexOf(s.column) : table.header.indexOf(s.column);
    if (idx < (table.positional ? 1 : 0) || (table.positional && !entry.ids.includes(s.column))) throw new Error(`columna no encontrada: ${s.column}`);
    return idx;
  });
  let rows = [];
  for (const rec of table.records) {
    const d = isoDate(rec[dateIdx]); if (!d) continue;
    rows.push([d, ...entry.series.map((s, i) => { const v = toNum(rec[colIdx[i]]); return v == null ? null : round(v * (s.scale ?? 1)); })]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  // series de salida (base + derivadas)
  const outSeries = entry.series.map((s, i) => ({ key: s.column, label: s.label, unit: s.unit ?? '', default: !!s.default, derived: false }));
  // variaciones: se calculan acá, sin usar las transformaciones de la API
  entry.series.forEach((s, i) => {
    for (const dv of s.derived ?? []) {
      const byDate = new Map(rows.map((r) => [r[0], r[i + 1]])); const lag = dv.type === 'yoy' ? 12 : 1;
      for (const r of rows) {
        const prev = byDate.get(shiftMonths(r[0], -lag)); const cur = r[i + 1];
        r.push(cur != null && prev != null && prev !== 0 ? round((cur / prev - 1) * 100) : null);
      }
      outSeries.push({ key: `${s.column}:${dv.type}`, label: dv.label, unit: dv.unit ?? '%', default: !!dv.default, derived: true });
    }
  });
  // recortar extremos donde TODAS las series son null
  const allNull = (r) => r.slice(1).every((v) => v == null);
  while (rows.length && allNull(rows[0])) rows.shift();
  while (rows.length && allNull(rows[rows.length - 1])) rows.pop();
  if (!outSeries.some((s) => s.default)) outSeries[0].default = true;
  return { rows, series: outSeries };
}

function normalizeCategorical(entry, table) {
  const li = table.header.indexOf(entry.labelColumn), vi = table.header.indexOf(entry.valueColumn);
  if (li < 0 || vi < 0) throw new Error('labelColumn/valueColumn no encontradas');
  const rows = table.records.filter((r) => (r[li] ?? '').trim() !== '').map((r) => [r[li].trim(), toNum(r[vi])]);
  return { rows, series: [{ key: entry.valueColumn, label: entry.valueLabel ?? entry.valueColumn, unit: entry.unit ?? '', default: true, derived: false }] };
}

async function processEntry(entry) {
  const table = await loadTable(entry);
  const now = new Date().toISOString();
  const base = {
    id: entry.id, title: entry.title, description: entry.description, category: entry.category, kind: entry.kind, chart: entry.chart ?? (entry.kind === 'categorical' ? 'bar' : 'line'),
    featured: !!entry.featured, notes: entry.notes ?? null, source: entry.source,
    sourceOrg: entry.sourceOrg ?? table.meta.apiSource ?? 'Sin dato',
    license: entry.license ?? table.meta.license ?? 'Sin dato',
    datasetPage: entry.datasetPage ?? table.meta.landingPage ?? null,
    downloadUrl: entry.url ?? (entry.source === 'seriesapi' ? `${SERIES_API}?ids=${entry.ids.join(',')}&format=csv` : null),
    fetchedAt: now,
    // fecha de última actualización de la fuente (CKAN metadata_modified); si no hay, la fecha de descarga
    sourceModified: table.meta.sourceModified ?? null, updatedAt: table.meta.sourceModified ?? now, updatedIsFetchDate: !table.meta.sourceModified,
  };
  if (entry.kind === 'categorical') {
    const { rows, series } = normalizeCategorical(entry, table);
    return { ...base, frequency: null, lastDataDate: null, series, rows, rowCount: rows.length, chart: entry.chart ?? 'bar' };
  }
  const { rows, series } = normalizeTimeseries(entry, table);
  const dates = rows.map((r) => r[0]);
  const frequency = !entry.frequency || entry.frequency === 'auto' ? inferFrequency(dates) : entry.frequency;
  const result = { ...base, frequency, lastDataDate: dates.at(-1) ?? null, firstDataDate: dates[0] ?? null, series, rows, rowCount: rows.length };
  if (frequency === 'daily') { // vista mensual para el gráfico principal
    result.monthlyAggregate = entry.aggregate ?? 'mean';
    result.monthlyRows = aggregateMonthly(rows, series.length, result.monthlyAggregate);
  }
  return result;
}

// ---------- main ----------
const catalog = JSON.parse(await readFile(resolve(ROOT, 'data/catalog.json'), 'utf8'));
await mkdir(OUT, { recursive: true });
const summary = []; let failed = 0;
for (const entry of catalog) {
  try {
    const data = await processEntry(entry);
    if (!data.rows.length) throw new Error('0 filas tras normalizar');
    await writeFile(resolve(OUT, `${entry.id}.json`), JSON.stringify(data) + '\n', 'utf8');
    summary.push({ id: entry.id, filas: data.rowCount, frecuencia: data.frequency ?? '-', ultimo_dato: data.lastDataDate ?? '-', estado: 'OK' });
  } catch (e) {
    failed++; summary.push({ id: entry.id, filas: 0, frecuencia: '-', ultimo_dato: '-', estado: 'ERROR: ' + e.message });
  }
}
// índice liviano para el sitio
const ids = summary.filter((s) => s.estado === 'OK').map((s) => s.id);
await writeFile(resolve(OUT, 'index.json'), JSON.stringify({ generatedAt: new Date().toISOString(), ids }) + '\n', 'utf8');
out('\n' + 'id'.padEnd(30) + 'filas'.padStart(7) + '  ' + 'frecuencia'.padEnd(12) + 'último dato'.padEnd(13) + 'estado');
for (const s of summary) out(s.id.padEnd(30) + String(s.filas).padStart(7) + '  ' + s.frecuencia.padEnd(12) + s.ultimo_dato.padEnd(13) + s.estado);
out(`\n${summary.length - failed}/${summary.length} OK, ${failed} con error.`);
process.exitCode = failed ? 1 : 0;
