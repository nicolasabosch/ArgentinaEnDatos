// Licitaciones del Tesoro: scraping de licitaciones.ar (sitio de terceros, armado con datos del Ministerio de Economía).
// Sólo corre en Node (el sitio no permite CORS y no hay API oficial). Portado de PruebaMercado/sources/auctions.mjs.
// Unidad de los montos (totalAdjudicatedARS, maturityAmountARS, totalOfferedARS, effectiveValue): MILLONES de pesos.
export const AUCTIONS_URL = 'https://licitaciones.ar/';

function unescapeNextPayload(html) {
  return html.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\u003c/g, '<').replace(/\\u003e/g, '>').replace(/\\u0026/g, '&');
}

function sliceBalancedJsonArray(source, startIndex) {
  let depth = 0, inString = false, escaped = false;
  for (let i = startIndex; i < source.length; i++) {
    const c = source[i];
    if (inString) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === '"') inString = false; continue; }
    if (c === '"') inString = true;
    else if (c === '[') depth++;
    else if (c === ']') { depth--; if (depth === 0) return source.slice(startIndex, i + 1); }
  }
  throw new Error('No se pudo encontrar el cierre del arreglo de licitaciones');
}

export function extractAuctionsFromHtml(html) {
  const payload = unescapeNextPayload(html);
  const key = '"licitaciones":';
  const keyIndex = payload.indexOf(key);
  if (keyIndex === -1) throw new Error('No se encontró la lista de licitaciones');
  const arrayStart = payload.indexOf('[', keyIndex + key.length);
  if (arrayStart === -1) throw new Error('No se encontró el inicio del arreglo de licitaciones');
  return JSON.parse(sliceBalancedJsonArray(payload, arrayStart));
}

// Total adjudicado por tipo de instrumento (los valores faltantes no suman; si ninguno trae valor, queda null).
export function getAuctionTypeTotals(auction) {
  const totals = new Map();
  for (const ins of auction.instruments || []) {
    const label = ins.type || 'otros';
    const v = Number(ins.effectiveValue);
    const prev = totals.get(label);
    totals.set(label, Number.isFinite(v) && ins.effectiveValue != null ? (prev ?? 0) + v : (prev ?? null));
  }
  return [...totals.entries()].map(([type, value]) => ({ type, value })).sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
}

export function getRolloverSeries(auctions) {
  const n = (x) => (x != null && Number.isFinite(Number(x)) ? Number(x) : null);
  return auctions.filter((a) => n(a.rolloverPercent) != null).slice(0, 12).reverse()
    .map((a) => ({ id: a.id, date: a.date, rolloverPercent: n(a.rolloverPercent), totalAdjudicatedARS: n(a.totalAdjudicatedARS), maturityAmountARS: n(a.maturityAmountARS) }));
}

// Arma el snapshot a partir de la lista de licitaciones (más reciente primero). Lanza error si no hay licitaciones válidas.
export function buildSnapshot(auctions, extra = {}) {
  const regular = auctions.filter((a) => a?.date && Number(a.totalAdjudicatedARS) > 0);
  if (!regular.length) throw new Error('sin licitaciones válidas');
  regular.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const latest = regular[0];
  // La última a veces llega sin desglose por instrumento: la composición usa la más reciente que sí lo tenga.
  const detailed = regular.find((a) => (a.instruments || []).length > 0) || latest;
  return {
    source: 'licitaciones.ar, con datos del Ministerio de Economía', sourceUrl: AUCTIONS_URL, unit: 'millones de pesos',
    fetchedAt: new Date().toISOString(), isFallback: false,
    latest, detailed, detailedIsLatest: detailed === latest,
    typeTotals: getAuctionTypeTotals(detailed), rolloverSeries: getRolloverSeries(regular), items: regular.slice(0, 24), ...extra,
  };
}
