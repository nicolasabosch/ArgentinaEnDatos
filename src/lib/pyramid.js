// Pirámide poblacional (Censo 2010 vs 2022): cifras de resumen y alineación de grupos de edad.
// Puro (sin APIs de Node): lo usan el build (scripts/fetch-data.mjs) y el navegador.
// Lógica portada de buildCensusSummary (PruebaMercado/sources/census.mjs). Los valores faltantes son null, nunca 0.

// Edad de inicio del grupo: "0-4" -> 0, "100+" -> 100. null si el rótulo no se entiende.
export function ageGroupStart(ageGroup) {
  const m = /^(\d+)/.exec(String(ageGroup).trim());
  return m ? Number(m[1]) : null;
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const sum = (rows, pick) => { let s = 0, any = false; for (const r of rows) { const v = num(pick(r)); if (v != null) { s += v; any = true; } } return any ? s : null; };

// rows: [{ ageGroup, female, male, total }]
export function summarizeCensusRows(rows) {
  const withStart = rows.map((r) => ({ ...r, start: ageGroupStart(r.ageGroup) })).filter((r) => r.start != null);
  const total = sum(rows, (r) => r.total);
  const share = (pred) => (total ? (sum(withStart.filter(pred), (r) => r.total) ?? 0) / total * 100 : null);
  const older = withStart.filter((r) => r.start >= 65);
  const oF = sum(older, (r) => r.female), oM = sum(older, (r) => r.male);
  const oT = oF != null && oM != null ? oF + oM : null;
  return {
    total,
    // Igual que PruebaMercado: start <= 10 abarca los grupos 0-4, 5-9 y 10-14, o sea 0 a 14 años.
    children: share((r) => r.start <= 10),
    workingAge: share((r) => r.start >= 15 && r.start < 65),
    older: share((r) => r.start >= 65),
    olderFemale: oT ? (oF / oT) * 100 : null,
  };
}

const delta = (c, p) => (c == null || p == null ? null : c - p);
const pair = (c, p) => ({ current: c, previous: p, delta: delta(c, p) });

export function buildCensusSummary(currentRows, previousRows) {
  const c = summarizeCensusRows(currentRows), p = summarizeCensusRows(previousRows);
  return {
    totals: pair(c.total, p.total),
    totalChangePct: c.total != null && p.total ? (c.total / p.total - 1) * 100 : null,
    shares: { children: pair(c.children, p.children), workingAge: pair(c.workingAge, p.workingAge), older: pair(c.older, p.older), olderFemale: pair(c.olderFemale, p.olderFemale) },
  };
}

// Alinea los grupos de edad de ambos censos por rótulo (no por posición): [grupo, f10, m10, t10, f22, m22, t22], null si falta.
export const PYRAMID_COLUMNS = ['ageGroup', 'female2010', 'male2010', 'total2010', 'female2022', 'male2022', 'total2022'];
export function alignCensuses(rows2010, rows2022) {
  const by = (rows) => new Map(rows.map((r) => [String(r.ageGroup).trim(), r]));
  const a = by(rows2010), b = by(rows2022);
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => (ageGroupStart(x) ?? 1e9) - (ageGroupStart(y) ?? 1e9));
  return keys.map((k) => { const x = a.get(k), y = b.get(k); return [k, num(x?.female), num(x?.male), num(x?.total), num(y?.female), num(y?.male), num(y?.total)]; });
}
// Filas de un censo (year 2010|2022) desde la tabla alineada.
export function rowsOfYear(aligned, year) {
  const o = year === 2010 ? 1 : 4;
  return aligned.map((r) => ({ ageGroup: r[0], female: r[o], male: r[o + 1], total: r[o + 2] }));
}
