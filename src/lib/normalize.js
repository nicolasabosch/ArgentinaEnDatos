// Normalización de series: compartida entre scripts/fetch-data.mjs (Node) y el navegador (datos en vivo).
// Sin dependencias ni APIs de Node. Reglas: celda vacía => null (nunca 0); variaciones calculadas acá, no por la API.

export const SERIES_API = 'https://apis.datos.gob.ar/series/api/series/';
// API oficial de estadísticas monetarias del BCRA (CORS abierto). Una variable por consulta.
export const BCRA_API = 'https://api.bcra.gob.ar/estadisticas/v4.0/monetarias/';
export const BCRA_LIMIT = 3000;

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

export const toNum = (s) => { if (s == null) return null; const t = String(s).trim(); if (t === '') return null; const n = Number(t.replace(',', '.')); return Number.isFinite(n) ? n : null; };
export const round = (n) => (n == null ? null : Math.round(n * 1e6) / 1e6);
export const isoDate = (s) => { const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(String(s).trim()); return m ? `${m[1]}-${m[2]}-${m[3] ?? '01'}` : null; };
const dayNum = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
export const shiftMonths = (d, n) => { const t = (+d.slice(0, 4)) * 12 + (+d.slice(5, 7) - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`; };
export const shiftDays = (d, n) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)).toISOString().slice(0, 10);

export function inferFrequency(dates) {
  if (dates.length < 2) return 'irregular';
  const diffs = []; for (let i = 1; i < dates.length; i++) diffs.push(dayNum(dates[i]) - dayNum(dates[i - 1]));
  diffs.sort((a, b) => a - b); const med = diffs[Math.floor(diffs.length / 2)];
  if (med <= 1.5) return 'daily'; if (med <= 8) return 'weekly'; if (med >= 27 && med <= 33) return 'monthly';
  if (med >= 85 && med <= 95) return 'quarterly'; if (med >= 175 && med <= 190) return 'semiannual'; if (med >= 360 && med <= 370) return 'annual';
  return 'irregular';
}

export function aggregateMonthly(rows, nSeries, mode) {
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

// Tabla cruda -> filas base [fecha, v1..vn] (sólo las series del catálogo, con su escala), ordenadas por fecha.
// table: { header, records, positional }. positional = columnas en el orden de entry.ids (API de series).
export function toBaseRows(entry, table) {
  const dateIdx = table.positional ? 0 : table.header.indexOf(entry.dateColumn ?? 'indice_tiempo');
  if (dateIdx < 0) throw new Error(`columna de fecha no encontrada: ${entry.dateColumn}`);
  const colIdx = entry.series.map((s) => {
    const idx = table.positional ? 1 + entry.ids.indexOf(s.column) : table.header.indexOf(s.column);
    if (idx < (table.positional ? 1 : 0) || (table.positional && !entry.ids.includes(s.column))) throw new Error(`columna no encontrada: ${s.column}`);
    return idx;
  });
  const rows = [];
  for (const rec of table.records) {
    const d = isoDate(rec[dateIdx]); if (!d) continue;
    rows.push([d, ...entry.series.map((s, i) => { const v = toNum(rec[colIdx[i]]); return v == null ? null : round(v * (s.scale ?? 1)); })]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return rows;
}

// Filas base -> filas finales con variaciones derivadas (mom/yoy), recortando extremos vacíos.
export function finalizeTimeseries(entry, baseRows) {
  const rows = baseRows.map((r) => r.slice());
  const series = entry.series.map((s) => ({ key: s.column, label: s.label, unit: s.unit ?? '', default: !!s.default, derived: false }));
  entry.series.forEach((s, i) => {
    for (const dv of s.derived ?? []) {
      const byDate = new Map(rows.map((r) => [r[0], r[i + 1]])); const lag = dv.type === 'yoy' ? 12 : 1;
      for (const r of rows) {
        const prev = byDate.get(shiftMonths(r[0], -lag)); const cur = r[i + 1];
        r.push(cur != null && prev != null && prev !== 0 ? round((cur / prev - 1) * 100) : null);
      }
      series.push({ key: `${s.column}:${dv.type}`, label: dv.label, unit: dv.unit ?? '%', default: !!dv.default, derived: true });
    }
  });
  const allNull = (r) => r.slice(1).every((v) => v == null);
  while (rows.length && allNull(rows[0])) rows.shift();
  while (rows.length && allNull(rows[rows.length - 1])) rows.pop();
  if (!series.some((s) => s.default)) series[0].default = true;
  return { rows, series };
}

// Campos de serie temporal a partir de filas base (frecuencia, fechas, vista mensual para series diarias).
export function timeseriesFields(entry, baseRows, frequencyHint) {
  const { rows, series } = finalizeTimeseries(entry, baseRows);
  const dates = rows.map((r) => r[0]);
  const frequency = frequencyHint ?? (!entry.frequency || entry.frequency === 'auto' ? inferFrequency(dates) : entry.frequency);
  const out = { frequency, lastDataDate: dates.at(-1) ?? null, firstDataDate: dates[0] ?? null, series, rows, rowCount: rows.length, monthlyRows: undefined, monthlyAggregate: undefined };
  if (frequency === 'daily') {
    out.monthlyAggregate = entry.aggregate ?? 'mean';
    out.monthlyRows = aggregateMonthly(rows, series.length, out.monthlyAggregate);
  }
  return out;
}

// ---- Fuente BCRA ----

// URL de una página de una variable del BCRA. `desde`/`hasta` son YYYY-MM-DD; la respuesta viene ordenada de más nuevo a más viejo.
export function bcraUrl(idVariable, desde, hasta, offset = 0) {
  return `${BCRA_API}${idVariable}?desde=${desde}&hasta=${hasta}&limit=${BCRA_LIMIT}&offset=${offset}`;
}

// Lee una página de respuesta del BCRA: { count, offset, detalle:[{fecha, valor}] }. Falla si el formato no es el esperado.
export function bcraPage(json) {
  const rs = json?.metadata?.resultset, det = json?.results?.[0]?.detalle;
  if (!rs || !Array.isArray(det)) throw new Error('respuesta del BCRA con formato inesperado');
  return { count: rs.count, offset: rs.offset, detalle: det };
}

// Une las series de varias variables (una lista `detalle` por variable, en el orden de `ids`) en la tabla posicional
// que espera toBaseRows: [fecha, v1, v2, …] ordenada por fecha, con null donde una variable no tiene dato ese día.
export function bcraRecords(detallesPorVariable) {
  const byDate = new Map(), n = detallesPorVariable.length;
  detallesPorVariable.forEach((det, j) => {
    for (const { fecha, valor } of det) {
      const d = isoDate(fecha); if (!d) continue;
      if (!byDate.has(d)) byDate.set(d, new Array(n).fill(null));
      byDate.get(d)[j] = valor ?? null;
    }
  });
  return [...byDate].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, vals]) => [d, ...vals]);
}

// Descarga todas las páginas de una variable. `getJson(url)` lo aporta quien llama (Node o navegador, con su timeout).
export async function bcraFetchVariable(getJson, idVariable, desde, hasta) {
  const all = [];
  for (let offset = 0; ; offset += BCRA_LIMIT) {
    const p = bcraPage(await getJson(bcraUrl(idVariable, desde, hasta, offset)));
    all.push(...p.detalle);
    if (!p.detalle.length || offset + BCRA_LIMIT >= p.count) break;
  }
  return all;
}

// Tabla posicional completa para una entrada `bcra`: una consulta (paginada) por variable, unidas por fecha.
export async function bcraTable(getJson, ids, desde, hasta) {
  return bcraRecords(await Promise.all(ids.map((id) => bcraFetchVariable(getJson, id, desde, hasta))));
}

// ---- Datos en vivo: sólo el tramo final, encima del snapshot ----

// Desde qué fecha pedir a la API: el último dato del snapshot menos una ventana de revisión
// (los organismos corrigen datos recientes, p. ej. el EMAE).
export function liveStartDate(snapshot) {
  const last = snapshot.lastDataDate;
  return snapshot.frequency === 'daily' || snapshot.frequency === 'weekly' ? shiftDays(last, -90) : shiftMonths(last, -24);
}

// URL de la API para el tramo (formato JSON: filas posicionales en el orden de `ids`; sin transformaciones ni `last=`).
export function liveUrl(entry, startDate, start = 0) {
  return `${SERIES_API}?ids=${entry.ids.join(',')}&format=json&limit=1000&start=${start}&start_date=${startDate}`;
}

// Combina el snapshot con el tramo en vivo: las filas del tramo reemplazan a las del snapshot desde su primera fecha,
// y se recalculan variaciones y vista mensual sobre la serie completa. Devuelve null si el tramo no sirve.
export function mergeLive(entry, snapshot, liveRecords) {
  const tail = toBaseRows(entry, { records: liveRecords, positional: true }).filter((r) => r.slice(1).some((v) => v != null));
  if (!tail.length || tail.at(-1)[0] < snapshot.lastDataDate) return null;
  const n = entry.series.length, cut = tail[0][0];
  const base = snapshot.rows.map((r) => r.slice(0, n + 1)).filter((r) => r[0] < cut).concat(tail);
  return { ...snapshot, ...timeseriesFields(entry, base, snapshot.frequency) };
}
