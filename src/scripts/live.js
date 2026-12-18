// Datos en vivo: los indicadores de la API de series (apis.datos.gob.ar) y de la API del BCRA (api.bcra.gob.ar), ambas con CORS, se consultan desde el navegador.
// La página ya viene con los números del snapshot (build); acá se pide sólo el tramo final de cada serie,
// se combina con el snapshot con la misma normalización que el build y se actualizan los elementos [data-live*].
// Si la API falla, tarda o no trae nada nuevo, queda el snapshot y se indica "copia del …".
import { mergeLive, liveStartDate, liveUrl, bcraTable, BCRA_API, SERIES_API } from '../lib/normalize.js';
import { stats, cardModel, sparkGeometry, ARROW, srDelta } from '../lib/stats.js';
import { fmtDate, fmtParts, fmtValue, fmtDelta } from '../lib/format.js';
import { DOLARAPI, quotesFromApi, quotesFromRows, latestReference, quotesHTML } from '../lib/quotes.js';

const TTL = 15 * 60 * 1000; // caché por pestaña entre páginas, para no consultar la API en cada navegación
const TIMEOUT = 8000;
const BASE = document.documentElement.dataset.base ?? '';
let SPECS = null;
const specs = () => (SPECS ??= JSON.parse(document.getElementById('live-specs')?.textContent || '{}'));
// Para probar el camino de error: localStorage.setItem('aed-api-base', 'https://host-inexistente.invalid/')
const apiOverride = () => { try { return localStorage.getItem('aed-api-base'); } catch { return null; } };

const snaps = new Map(), results = new Map();
export function loadSnapshot(id) {
  if (!snaps.has(id)) snaps.set(id, fetch(`${BASE}/data/${id}.json`).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
  return snaps.get(id);
}

// Con `aed-api-base` se redirigen ambas APIs a otro host, para probar el camino de falla.
const redirect = (url, from) => { const o = apiOverride(); return o ? url.replace(from, o) : url; };

async function fetchSeriesTail(spec, startDate) {
  const records = [];
  for (let start = 0; ; start += 1000) { // la API devuelve hasta 1000 filas por llamada
    const res = await fetch(redirect(liveUrl(spec, startDate, start), SERIES_API), { signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const page = (await res.json()).data ?? [];
    records.push(...page);
    if (page.length < 1000) break;
  }
  return records;
}

// BCRA: una consulta por variable (paginada), unidas por fecha en la misma tabla posicional que usa el build.
function fetchBcraTail(spec, startDate) {
  const getJson = async (url) => {
    const res = await fetch(redirect(url, BCRA_API), { signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  };
  return bcraTable(getJson, spec.ids, startDate, new Date().toISOString().slice(0, 10));
}

async function fetchTail(spec, startDate) {
  const key = `aed-live:${spec.id}:${startDate}`;
  try { const c = JSON.parse(sessionStorage.getItem(key)); if (c && Date.now() - c.at < TTL) return c; } catch { /* sin caché */ }
  const records = spec.source === 'bcra' ? await fetchBcraTail(spec, startDate) : await fetchSeriesTail(spec, startDate);
  const c = { at: Date.now(), records };
  try { sessionStorage.setItem(key, JSON.stringify(c)); } catch { /* cuota llena: se ignora */ }
  return c;
}

// Datos de un indicador: { d, live, at, error }. d es el snapshot, o el snapshot + el tramo en vivo.
export function getData(id) {
  if (!results.has(id)) results.set(id, (async () => {
    const snap = await loadSnapshot(id), spec = specs()[id];
    if (!spec || snap.kind !== 'timeseries') return { d: snap, live: false };
    const withEditorial = (x) => ({ ...x, goodDirection: spec.goodDirection, changeKind: spec.changeKind });
    try {
      const { at, records } = await fetchTail(spec, liveStartDate(snap));
      const m = mergeLive(spec, snap, records);
      if (!m) return { d: withEditorial(snap), live: false, error: 'la API no devolvió datos' };
      return { d: withEditorial(m), live: true, at };
    } catch (e) {
      console.warn(`[datos en vivo] ${id}: se usa la copia (${e.message})`);
      return { d: withEditorial(snap), live: false, error: e.message };
    }
  })());
  return results.get(id);
}

// ---------- actualización de la página ----------
const hhmm = (t) => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
const dmy = (iso) => iso.slice(0, 10).split('-').reverse().join('/');
const setText = (el, s) => { if (el && el.textContent !== s) el.textContent = s; };
const setTone = (el, tone) => { if (!el) return; el.className = el.className.replace(/\btone-\w+/g, '').trim() + ` tone-${tone}`; };

function deltaHTML(dl, prevLabel) {
  return `<span aria-hidden="true">${ARROW[dl.dir]} ${dl.text} vs ${prevLabel}</span><span class="sr-only">${srDelta(dl, prevLabel)}</span>`;
}

function updateCard(el, d) {
  const st = stats(d); if (!st) return;
  const m = cardModel(d, st);
  setText(el.querySelector('.val .pre'), m.p.pre); setText(el.querySelector('.val .num'), m.p.num); setText(el.querySelector('.val .mag'), m.p.mag + m.p.tail);
  setText(el.querySelector('.what'), m.what);
  let dp = el.querySelector('.delta');
  if (m.dl) { if (!dp) { dp = document.createElement('p'); dp.className = 'delta'; el.querySelector('.what')?.after(dp); } dp.innerHTML = deltaHTML(m.dl, m.prevLabel); } else dp?.remove();
  setTone(el, m.tone);
  const g = sparkGeometry(m.values, el.dataset.big === 'true'), paths = el.querySelectorAll('.spark path'), dot = el.querySelector('.spark-dot');
  if (paths.length === 2) { paths[0].setAttribute('d', g.area); paths[1].setAttribute('d', g.line); }
  if (dot && g.dot) { dot.style.left = g.dot.x + '%'; dot.style.top = g.dot.y + '%'; }
  const f = el.querySelectorAll('.card-f > span'); setText(f[0], m.range); setText(f[1], m.lastLabel);
}

function updateFigs(root, d) {
  const st = stats(d); if (!st) return;
  const last = root.querySelector('[data-fig="last"]');
  if (last) { setText(last.querySelector('dt'), `Último valor · ${fmtDate(st.last[0], st.freq)}`); setText(last.querySelector('b'), fmtValue(st.last[1], st.series.unit)); }
  for (const [key, ch, label] of [['mom', st.mom, 'vs ' + st.prevLabel], ['yoy', st.yoy, 'vs ' + st.yoyLabel]]) {
    const el = root.querySelector(`[data-fig="${key}"]`), f = fmtDelta(ch); if (!el || !f) continue;
    el.querySelector('b').innerHTML = `<span aria-hidden="true">${ARROW[f.dir]}</span> ${f.text}`;
    setText(el.querySelector('small'), label); setTone(el, st.tone(ch));
  }
}

function updateStar(el, d) {
  // indicador estrella: la serie por defecto del IPC (variación interanual), igual que en el build
  const st = stats(d); if (!st) return;
  setText(el.querySelector('.bigval .num'), fmtParts(st.last[1], '%').num);
  setText(el.querySelector('[data-star-date]'), fmtDate(st.last[0], 'monthly'));
  const dl = fmtDelta(st.mom), dp = el.querySelector('.star-info .delta');
  if (dl && dp) { dp.innerHTML = deltaHTML(dl, st.prevLabel); setTone(dp, st.tone(st.mom)); }
  // variación mensual publicada por el INDEC (clave indicada en data-mom-key), no una derivada
  const momKey = el.dataset.momKey, momIdx = d.series.findIndex((s) => s.key === momKey), mom = momIdx >= 0 ? d.rows.filter((r) => r[momIdx + 1] != null).at(-1) : null;
  const aside = el.querySelector('[data-star-mom]');
  if (aside && mom) aside.innerHTML = `Variación mensual (INDEC) en ${fmtDate(mom[0], 'monthly')}: <b>${fmtParts(mom[momIdx + 1], '%').num} %</b>`;
}

function statusText(r, d) {
  if (r.live) return `En vivo · ${specs()[d.id]?.source === 'bcra' ? 'API del BCRA' : 'API de series de datos.gob.ar'}, consultada a las ${hhmm(r.at)}`;
  return `Copia del ${dmy(d.fetchedAt)}${r.error ? ' (no se pudo consultar la API en vivo)' : ''}`;
}

// ---------- dólares no oficiales (DolarAPI, CORS *) ----------
// Cotizaciones del momento, sin historia. Caché de 5 min en sessionStorage; timeout de 8 s; si falla, queda la copia del snapshot.
// Respeta el mismo override de pruebas que el resto (aed-api-base). La brecha usa el minorista del BCRA (dataset tipo-cambio, en vivo si se puede).
const QUOTES_ID = 'dolares-no-oficiales', QUOTES_TTL = 5 * 60 * 1000;
let quotesP = null;
export function getQuotes() {
  return (quotesP ??= (async () => {
    const snap = await loadSnapshot(QUOTES_ID), base = quotesFromRows(snap.rows);
    const ref = await getData(snap.reference.dataset).then((r) => latestReference(r.d, snap.reference.column)).catch(() => null);
    const copy = (error) => ({ quotes: base, ref, live: false, error, fetchedAt: snap.fetchedAt });
    try {
      let c = null; const key = 'aed-live:' + QUOTES_ID;
      try { c = JSON.parse(sessionStorage.getItem(key)); if (!c || Date.now() - c.at > QUOTES_TTL) c = null; } catch { c = null; }
      if (!c) {
        const res = await fetch(redirect(DOLARAPI, DOLARAPI), { signal: AbortSignal.timeout(TIMEOUT) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        c = { at: Date.now(), list: await res.json() };
        try { sessionStorage.setItem(key, JSON.stringify(c)); } catch { /* cuota llena */ }
      }
      const quotes = quotesFromApi(c.list, base);
      if (!quotes.length) return copy('DolarAPI no devolvió datos');
      return { quotes, ref, live: true, at: c.at };
    } catch (e) {
      console.warn(`[datos en vivo] ${QUOTES_ID}: se usa la copia (${e.message})`);
      return copy(e.message);
    }
  })());
}

async function hydrateQuotes(el) {
  const r = await getQuotes(), kind = el.dataset.liveKind;
  el.classList.toggle('is-live', r.live);
  if (kind === 'status') setText(el, r.live ? `En vivo · DolarAPI, consultada a las ${hhmm(r.at)}` : `Copia del ${dmy(r.fetchedAt)} (no se pudo consultar DolarAPI en vivo)`);
  else if (kind === 'quotes') {
    // con la copia también se vuelve a armar el panel: la brecha puede usar un oficial del BCRA más nuevo que el del build
    const html = quotesHTML(r.quotes, r.ref); if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
    el.dataset.state = r.live ? 'live' : 'copy';
  }
}

async function hydrate(el) {
  if (el.dataset.live === QUOTES_ID) return hydrateQuotes(el);
  const id = el.dataset.live, r = await getData(id).catch(() => null); if (!r) return;
  el.classList.toggle('is-live', r.live);
  const kind = el.dataset.liveKind;
  if (kind === 'status') { setText(el, statusText(r, r.d)); return; }
  if (!r.live) return; // sin dato en vivo, queda lo que vino del build
  const d = r.d;
  if (kind === 'card') updateCard(el, d);
  else if (kind === 'figs') updateFigs(el, d);
  else if (kind === 'star') updateStar(el, d);
  else if (kind === 'last') setText(el, fmtDate(d.lastDataDate, el.dataset.freq || d.frequency));
  else if (kind === 'row') { const st = stats(d); if (st) { const p = fmtParts(st.last[1], st.series.unit); setText(el.querySelector('b'), p.pre + p.num + p.mag + p.tail); setText(el.querySelector('small'), fmtDate(d.lastDataDate, d.frequency)); } }
}

// "Último dato publicado": el más reciente entre los indicadores en vivo de la página y el valor del build.
async function hydrateAsOf(el) {
  const ids = (el.dataset.ids || '').split(',').filter((id) => specs()[id]);
  const rs = await Promise.all(ids.map((id) => getData(id).catch(() => null)));
  const dates = rs.filter((r) => r?.live).map((r) => r.d.lastDataDate);
  const best = [el.dataset.date, ...dates].filter(Boolean).sort().at(-1);
  if (best) setText(el.querySelector('b') ?? el, fmtDate(best, 'monthly'));
}

export function hydrateAll(root = document) {
  root.querySelectorAll('[data-live]').forEach((el) => { hydrate(el); });
  root.querySelectorAll('[data-live-asof]').forEach((el) => { hydrateAsOf(el); });
}
