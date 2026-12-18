// Página /mercado: datos de Data912 (fuente privada, no oficial) consultados en vivo desde el navegador.
// Sin caché ni snapshot: si todo falla se muestra un mensaje claro. Refresco cada ~60 s sólo con la pestaña visible.
// Para probar el camino de error: localStorage.setItem('aed-api-base', 'https://host-inexistente.invalid/') y recargar.
import { DATA912, KEYS, KEY_LABEL, MARKETS, MARKET_TITLE, num, fmtPrice, fmtCompact, fmtPct, fmtDollar, hhmm, normalizeRows, tickerOf, movers, volumeLeaders, implied, median, searchRows, sortRows, esc, NA } from '../lib/mercado.js';

const TIMEOUT = 8000, REFRESH = 60 * 1000;
const apiOverride = () => { try { return localStorage.getItem('aed-api-base'); } catch { return null; } };
const urlFor = (key) => { const u = `${DATA912}live/${key}`, o = apiOverride(); return o ? u.replace(DATA912, o) : u; };
const $ = (id) => document.getElementById(id);

const data = Object.fromEntries(KEYS.map((k) => [k, { rows: null, at: null, error: null }]));
const ui = { market: 'arg_stocks', dollar: 'mep', query: '', sort: 'vol', dir: 'desc' };
let inflight = null, timer = null, lastRun = 0;

async function loadKey(key) {
  const d = data[key];
  try {
    const res = await fetch(urlFor(key), { signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = normalizeRows(await res.json());
    if (!rows.length) throw new Error('sin datos');
    d.rows = rows; d.at = Date.now(); d.error = null;
  } catch (e) {
    d.error = e.name === 'TimeoutError' ? 'tiempo de espera agotado' : e instanceof TypeError ? 'sin conexión con el servicio' : e.message.replace('HTTP ', 'error HTTP '); // se conserva la última lectura buena, si hay
    console.warn(`[mercado] ${key}: ${d.error}`);
  }
}

function refresh() {
  if (inflight) return inflight;
  lastRun = Date.now();
  const btn = $('mk-refresh'); btn.disabled = true; btn.setAttribute('aria-busy', 'true');
  inflight = Promise.allSettled(KEYS.map(loadKey)).then(() => { renderAll(); }).finally(() => { inflight = null; btn.disabled = false; btn.removeAttribute('aria-busy'); });
  return inflight;
}

// ---------- estado ----------
function renderStatus() {
  const ok = KEYS.filter((k) => data[k].rows), bad = KEYS.filter((k) => data[k].error);
  const el = $('mk-status'), box = $('mk-fail');
  const latest = Math.max(0, ...ok.map((k) => data[k].at ?? 0));
  el.classList.toggle('is-live', ok.length > 0 && !bad.length);
  if (!ok.length && !bad.length) { el.textContent = 'Consultando Data912…'; box.hidden = true; return; }
  if (!ok.length) {
    el.textContent = 'Sin datos: no se pudo consultar Data912';
    box.hidden = false; box.textContent = 'No se pudo consultar Data912 (sin conexión, demora o servicio caído). Probá de nuevo en un rato con «Actualizar ahora».';
  } else {
    el.textContent = `Actualizado a las ${hhmm(latest)}` + (bad.length ? ' · con fallas parciales' : '');
    if (bad.length) { box.hidden = false; box.textContent = `No se pudo actualizar: ${bad.map((k) => KEY_LABEL[k]).join(', ')}. ${bad.every((k) => data[k].rows) ? 'Se muestra la última lectura disponible.' : 'Esas secciones quedan sin datos.'}`; }
    else box.hidden = true;
  }
}
const empty = (msg) => `<p class="mk-empty">${esc(msg)}</p>`;
const noData = (k) => (data[k].rows ? null : empty(data[k].error ? `Sin datos de ${KEY_LABEL[k]}: ${data[k].error}.` : 'Cargando…'));

// ---------- suben y bajan ----------
function moverList(list, max, cls, arrow) {
  if (!list.length) return empty('Ningún activo con volumen en este sentido.');
  return `<ol class="mk-bars ${cls}">${list.map((r) => {
    const w = Math.max(2, Math.round(Math.abs(r.pct_change) / max * 100));
    return `<li><span class="mk-t">${esc(tickerOf(r))}</span><span class="mk-track" aria-hidden="true"><i style="width:${w}%"></i></span><b><span aria-hidden="true">${arrow}</span> ${esc(fmtPct(r.pct_change))}</b></li>`;
  }).join('')}</ol>`;
}
function renderMovers() {
  const k = ui.market, nd = noData(k);
  $('mk-movers-title').textContent = `${MARKET_TITLE[k]}: variación diaria`;
  if (nd) { $('mk-up').innerHTML = nd; $('mk-down').innerHTML = ''; $('mk-movers-note').textContent = ''; return; }
  const m = movers(data[k].rows);
  const max = Math.max(1, ...[...m.up, ...m.down].map((r) => Math.abs(r.pct_change)));
  $('mk-up').innerHTML = moverList(m.up, max, 'up', '▲');
  $('mk-down').innerHTML = moverList(m.down, max, 'down', '▼');
  $('mk-movers-note').textContent = `Sólo activos con variación informada y volumen operado (${m.total} de ${data[k].rows.length}).`;
}

// ---------- volumen ----------
function renderVolume() {
  const k = ui.market, nd = noData(k);
  $('mk-vol-title').textContent = `${MARKET_TITLE[k]}: mayor volumen`;
  if (nd) { $('mk-vol').innerHTML = nd; return; }
  const rows = volumeLeaders(data[k].rows);
  $('mk-vol').innerHTML = rows.length ? `<div class="tbl-scroll"><table><caption class="sr-only">Activos con mayor volumen, ${esc(MARKET_TITLE[k])}</caption><thead><tr><th scope="col">Ticker</th><th scope="col">Precio</th><th scope="col">Variación</th><th scope="col">Volumen</th><th scope="col">Operaciones</th></tr></thead><tbody>${rows.map((r) => `<tr><th scope="row">${esc(tickerOf(r))}</th><td>${fmtPrice(r.c)}</td><td class="${cls(r.pct_change)}">${fmtPct(r.pct_change)}</td><td>${fmtCompact(r.v)}</td><td>${fmtCompact(r.q_op)}</td></tr>`).join('')}</tbody></table></div>` : empty('Sin activos con volumen.');
}
const cls = (v) => { const n = num(v); return n === null || n === 0 ? '' : n > 0 ? 'mk-up' : 'mk-down'; };

// ---------- dólar implícito ----------
function renderImplied() {
  const kind = ui.dollar, nd = noData(kind);
  if (nd) { $('mk-imp').innerHTML = nd; $('mk-imp-sum').innerHTML = ''; return; }
  const rows = implied(kind, data[kind].rows);
  if (!rows.length) { $('mk-imp').innerHTML = empty('Sin instrumentos con volumen.'); $('mk-imp-sum').innerHTML = ''; return; }
  const marks = rows.map((r) => r.mark);
  const stat = (l, v) => `<div class="fig"><dt>${l}</dt><dd><b>${fmtDollar(v)}</b></dd></div>`;
  $('mk-imp-sum').innerHTML = `${stat('Mediana', median(marks))}${stat('Mínimo', Math.min(...marks))}${stat('Máximo', Math.max(...marks))}<div class="fig"><dt>Instrumentos</dt><dd><b>${rows.length}</b></dd></div>`;
  const top = rows.slice(0, 15), isMep = kind === 'mep';
  $('mk-imp').innerHTML = `<div class="tbl-scroll"><table><caption class="sr-only">${isMep ? 'Dólar MEP implícito por bono' : 'Dólar CCL implícito por acción y CEDEAR'}, los 15 con más volumen</caption><thead><tr><th scope="col">${isMep ? 'Bono' : 'Ticker'}</th><th scope="col">Compra</th><th scope="col">Venta</th><th scope="col">Referencia</th><th scope="col">Volumen ($)</th></tr></thead><tbody>${top.map((r) => `<tr><th scope="row">${esc(r.ticker)}</th><td>${fmtDollar(r.bid)}</td><td>${fmtDollar(r.ask)}</td><td>${fmtDollar(r.mark)}</td><td>${fmtCompact(r.vol)}</td></tr>`).join('')}</tbody></table></div>`;
  $('mk-imp-note').textContent = `${isMep ? 'MEP implícito por bono' : 'CCL implícito por acción y CEDEAR'}: ${rows.length} instrumentos con volumen; la tabla muestra los 15 con más volumen. La mediana no es una cotización oficial.`;
}

// ---------- buscador ----------
const COLS = [['ticker', 'Ticker'], ['market', 'Mercado'], ['price', 'Precio'], ['pct', 'Variación'], ['vol', 'Volumen'], ['ops', 'Operaciones'], ['bid', 'Compra'], ['ask', 'Venta']];
function renderSearch() {
  const out = $('mk-search-out');
  if (!MARKETS.some((k) => data[k].rows)) { out.innerHTML = noData('arg_stocks') ?? ''; $('mk-search-count').textContent = ''; return; }
  const q = ui.query.trim().toUpperCase();
  const all = searchRows(data).filter((r) => !q || r.ticker.includes(q));
  const rows = sortRows(all, ui.sort, ui.dir).slice(0, 100);
  $('mk-search-count').textContent = all.length ? `${all.length} resultado${all.length === 1 ? '' : 's'}${all.length > rows.length ? ` · se muestran ${rows.length}` : ''}` : '';
  if (!rows.length) { out.innerHTML = empty(`Ningún ticker coincide con «${ui.query.trim()}».`); return; }
  const head = COLS.map(([k, l]) => `<th scope="col" aria-sort="${ui.sort === k ? (ui.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button type="button" class="mk-sort" data-sort="${k}">${l}<span aria-hidden="true">${ui.sort === k ? (ui.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span></button></th>`).join('');
  out.innerHTML = `<div class="tbl-scroll tall"><table><caption class="sr-only">Tickers de acciones, CEDEARs y bonos, ordenables por columna</caption><thead><tr>${head}</tr></thead><tbody>${rows.map((r) => `<tr><th scope="row">${esc(r.ticker)}</th><td class="mk-l">${esc(r.market)}</td><td>${fmtPrice(r.price)}</td><td class="${cls(r.pct)}">${fmtPct(r.pct)}</td><td>${fmtCompact(r.vol)}</td><td>${fmtCompact(r.ops)}</td><td>${fmtPrice(r.bid)}</td><td>${fmtPrice(r.ask)}</td></tr>`).join('')}</tbody></table></div>`;
}

function renderAll() { renderStatus(); renderMovers(); renderVolume(); renderImplied(); renderSearch(); }

// ---------- eventos ----------
function seg(id, key, after) {
  const root = $(id);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    ui[key] = b.dataset.v;
    root.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    after();
  });
}
seg('mk-market', 'market', () => { renderMovers(); renderVolume(); });
seg('mk-dollar', 'dollar', renderImplied);
$('mk-q').addEventListener('input', (e) => { ui.query = e.target.value; renderSearch(); });
$('mk-search-out').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-sort]'); if (!b) return;
  const k = b.dataset.sort;
  if (ui.sort === k) ui.dir = ui.dir === 'asc' ? 'desc' : 'asc'; else { ui.sort = k; ui.dir = k === 'ticker' || k === 'market' ? 'asc' : 'desc'; }
  renderSearch();
  $('mk-search-out').querySelector(`button[data-sort="${k}"]`)?.focus();
});
$('mk-refresh').addEventListener('click', () => refresh());

// Refresco automático sólo con la pestaña visible; al volver a verla se actualiza si pasó más de un minuto.
const REFRESH_MS = Number(new URLSearchParams(location.search).get('refresh')) || REFRESH; // ?refresh=ms (sólo para probar)
const tick = () => { if (document.visibilityState === 'visible' && Date.now() - lastRun >= REFRESH_MS - 500) refresh(); };
timer = setInterval(tick, Math.min(REFRESH_MS, 5000));
document.addEventListener('visibilitychange', tick);

renderAll();
refresh();
