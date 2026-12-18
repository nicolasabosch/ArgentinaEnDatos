// Gráfico interactivo de un indicador (detalle e indicador estrella del inicio). Texto en español.
import { LineChart } from './linechart.js';
import { fmtDate, fmtValue, unitLabel } from '../lib/format.js';
import { getData } from './live.js';

const $ = (root, sel) => root.querySelector(sel);
const MAX_TABLE_ROWS = 400;

export async function initChartApp(root) {
  const status = $(root, '[data-status]'), host = $(root, '[data-chart]');
  const cfg = JSON.parse(root.dataset.config || '{}');
  let d;
  // Snapshot + tramo en vivo de la API de series cuando corresponde (ver live.js); si la API falla, queda el snapshot.
  try { ({ d } = await getData(root.dataset.id)); }
  catch (e) { if (status) status.textContent = 'No se pudieron cargar los datos (' + e.message + ').'; return; }

  const isCat = d.kind === 'categorical';
  if (isCat) return renderBars(root, d);

  const st = { view: d.monthlyRows ? 'monthly' : 'base', unit: null, visible: new Set(), preset: 'all', from: null, to: null };
  const rowsOf = () => (st.view === 'monthly' ? d.monthlyRows : d.rows);
  const freqOf = () => (st.view === 'monthly' ? 'monthly' : d.frequency);
  const multi = d.series.length > 1 && !cfg.single;
  const css = (n) => getComputedStyle(root).getPropertyValue(n).trim();
  const slot = (i) => css('--s' + ((i % 5) + 1));
  // Color: serie por defecto = color del tema; el resto, categórica validada (slots 1–5, saltando el hue del tema).
  // Si el tema no valida junto a la paleta (Trabajo: violeta junto al azul), todas las series usan los slots.
  const themeIdx = Math.max(0, d.series.findIndex((s) => s.default)), SKIP = { precios: 1, actividad: 2, dolar: 0, estado: 4 }[cfg.topic];
  const palette = d.series.map((_, i) => { if (!multi) return null; if (i === themeIdx && !cfg.plain) return 'theme'; return null; });
  { let k = 0; palette.forEach((p, i) => { if (!multi || p) return; if (!cfg.plain && k === SKIP) k++; palette[i] = k++; }); }
  const colorOf = (i) => (!multi || palette[i] === 'theme' ? css('--tc') : slot(palette[i]));

  const units = [...new Set(d.series.map((s) => s.unit))];
  const setUnit = (u) => { st.unit = u; st.visible = new Set(); d.series.forEach((s, i) => { if (s.unit === u && s.default) st.visible.add(i); }); if (!st.visible.size) st.visible.add(d.series.findIndex((s) => s.unit === u)); };
  setUnit(cfg.unit ?? d.series.find((s) => s.default)?.unit ?? units[0]);
  if (cfg.series != null) st.visible = new Set([cfg.series]);

  { const r = rowsOf(); if ((Date.parse(r.at(-1)[0]) - Date.parse(r[0][0])) / 31557600000 > 12 && cfg.preset !== 'all') st.preset = '10'; }
  const chart = new LineChart(host, { annotations: cfg.annotations ?? [], seriesColor: colorOf, height: cfg.height ?? null });
  const controls = $(root, '[data-controls]'), legend = $(root, '[data-legend]');

  function seg(label, options, current, onPick) {
    const g = document.createElement('div'); g.className = 'seg'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
    for (const [val, text] of options) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-pressed', String(val === current)); b.addEventListener('click', () => onPick(val)); g.append(b); }
    return g;
  }
  function rangeBounds() {
    const rows = rowsOf(), first = rows[0][0], last = rows.at(-1)[0];
    if (st.preset === 'custom') return { from: st.from, to: st.to, first, last };
    if (st.preset === 'all') return { from: null, to: null, first, last };
    const dt = new Date(last + 'T00:00:00Z'); dt.setUTCFullYear(dt.getUTCFullYear() - Number(st.preset));
    return { from: dt.toISOString().slice(0, 10), to: null, first, last };
  }
  function buildControls() {
    if (!controls) return;
    controls.replaceChildren();
    const rows = rowsOf(), first = rows[0][0], last = rows.at(-1)[0], yrs = (Date.parse(last) - Date.parse(first)) / 31557600000;
    const presets = [];
    for (const [n, t] of [[1, '1A'], [5, '5A'], [10, '10A']]) if (yrs > n + (n === 1 ? 0.4 : 1.5) && (st.view !== 'base' || true)) presets.push([String(n), t]);
    presets.push(['all', 'Todo']);
    const row = document.createElement('div'); row.className = 'ctl-row';
    row.append(seg('Rango de fechas', presets, st.preset, (p) => { st.preset = p; st.from = st.to = null; buildControls(); render(); }));
    if (units.length > 1 && !cfg.compact) row.append(seg('Medida', units.map((u) => [u, u === '%' ? 'Variación (%)' : u.startsWith('índice') ? 'Nivel del índice' : unitLabel(u)]), st.unit, (u) => { setUnit(u); buildControls(); buildLegend(); render(); }));
    if (d.monthlyRows && !cfg.compact) row.append(seg('Frecuencia', [['monthly', 'Mensual'], ['base', 'Diaria']], st.view, (v) => { st.view = v; st.preset = 'all'; st.from = st.to = null; buildControls(); render(); }));
    controls.append(row);
    if (!cfg.compact) {
      const det = document.createElement('details'); det.className = 'adv'; det.open = st.preset === 'custom';
      const lim = (v) => `min="${first}" max="${last}" value="${v}"`;
      det.innerHTML = `<summary>Rango personalizado</summary><div class="adv-in"><label>Desde <input type="date" id="f-from" ${lim(st.from ?? first)}></label><label>Hasta <input type="date" id="f-to" ${lim(st.to ?? last)}></label></div>`;
      const apply = () => { st.preset = 'custom'; st.from = det.querySelector('#f-from').value || null; st.to = det.querySelector('#f-to').value || null; render(); controls.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', 'false')); };
      det.querySelectorAll('input').forEach((i) => i.addEventListener('change', apply));
      controls.append(det);
    }
  }
  function buildLegend() {
    if (!legend) return; legend.replaceChildren();
    const mine = d.series.map((s, i) => [s, i]).filter(([s]) => s.unit === st.unit);
    if (mine.length < 2) { legend.hidden = true; return; }
    legend.hidden = false;
    for (const [s, i] of mine) {
      const l = document.createElement('label'); l.className = 'chip-toggle';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = st.visible.has(i);
      cb.addEventListener('change', () => { if (!cb.checked && st.visible.size === 1) { cb.checked = true; return; } cb.checked ? st.visible.add(i) : st.visible.delete(i); render(); });
      const sw = document.createElement('i'); sw.dataset.i = i; sw.style.background = colorOf(i);
      l.append(cb, sw, document.createTextNode(s.label)); legend.append(l);
    }
  }

  const eventsBox = $(root, '[data-events]');
  function render() {
    const rows = rowsOf(), b = rangeBounds();
    const vis = rows.filter((r) => (b.from == null || r[0] >= b.from) && (b.to == null || r[0] <= b.to));
    const idx = [...st.visible].sort((a, c) => a - c), fr = freqOf();
    legend?.querySelectorAll('i[data-i]').forEach((el) => { el.style.background = colorOf(+el.dataset.i); });
    chart.set({ rows: vis, idx, series: d.series, unit: st.unit, freq: fr, onDraw: (evs, mode) => {
      if (!eventsBox) return;
      eventsBox.hidden = mode !== 'num';
      eventsBox.innerHTML = mode === 'num' ? '<span class="ev-h">Eventos:</span> ' + evs.map((e, k) => `<span><b>${k + 1}</b> ${e.label} (${fmtDate(e.date, 'monthly')})</span>`).join('') : '';
    } });
    const live = vis.filter((r) => idx.some((i) => r[i + 1] != null));
    // accesibilidad: descripción textual del gráfico
    const first = idx[0], pv = live.map((r) => [r[0], r[first + 1]]).filter((x) => x[1] != null);
    if (pv.length) {
      let mx = pv[0], mn = pv[0]; for (const p of pv) { if (p[1] > mx[1]) mx = p; if (p[1] < mn[1]) mn = p; }
      host.setAttribute('role', 'img');
      host.setAttribute('aria-label', `Gráfico de ${d.title}, ${d.series[first].label}, de ${fmtDate(pv[0][0], fr)} a ${fmtDate(pv.at(-1)[0], fr)}. Último valor: ${fmtValue(pv.at(-1)[1], st.unit)}. Máximo: ${fmtValue(mx[1], st.unit)} (${fmtDate(mx[0], fr)}). Mínimo: ${fmtValue(mn[1], st.unit)} (${fmtDate(mn[0], fr)}). Usá las flechas del teclado para recorrer los valores, o abrí «Ver como tabla».`);
      setFig(root, 'max', mx, st.unit, fr); setFig(root, 'min', mn, st.unit, fr);
    }
    if (status) status.textContent = live.length ? `${live.length.toLocaleString('es-AR')} observaciones · ${fmtDate(live[0][0], fr)} a ${fmtDate(live.at(-1)[0], fr)}. Los huecos son períodos sin dato.` : 'No hay datos en el rango elegido.';
    renderTable(live, idx, fr);
  }
  function renderTable(rows, idx, fr) {
    const t = $(root, '[data-table]'); if (!t) return;
    const head = ['Fecha', ...idx.map((i) => `${d.series[i].label}${d.series[i].unit ? ' (' + d.series[i].unit + ')' : ''}`)];
    const shown = rows.slice(-MAX_TABLE_ROWS).reverse(), cell = (v, u) => (v == null ? 'sin dato' : fmtValue(v, u, true));
    t.innerHTML = `<caption class="sr-only">Valores de ${d.title}</caption><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${shown.map((r) => `<tr><th scope="row">${fmtDate(r[0], fr)}</th>${idx.map((i) => `<td>${cell(r[i + 1], d.series[i].unit)}</td>`).join('')}</tr>`).join('')}</tbody>`;
    const note = $(root, '[data-table-note]'); if (note) note.textContent = rows.length > MAX_TABLE_ROWS ? `Se muestran los últimos ${MAX_TABLE_ROWS} de ${rows.length.toLocaleString('es-AR')} valores; el CSV tiene la serie completa.` : '';
  }
  $(root, '[data-dl-csv]')?.addEventListener('click', () => {
    const esc = (v) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ['fecha', ...d.series.map((s) => `${s.label}${s.unit ? ' (' + s.unit + ')' : ''}`)];
    const lines = [head.map(esc).join(','), ...d.rows.map((r) => r.map((v) => (v == null ? '' : esc(v))).join(','))];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = d.id + '.csv'; a.click(); URL.revokeObjectURL(a.href);
  });
  $(root, '[data-dl-json]')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(d)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = d.id + '.json'; a.click(); URL.revokeObjectURL(a.href);
  });
  buildControls(); buildLegend(); render();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(render, 0));
}

function setFig(root, key, p, unit, fr) {
  const el = root.closest('[data-page]')?.querySelector(`[data-fig="${key}"]`); if (!el) return;
  el.querySelector('b').textContent = fmtValue(p[1], unit); el.querySelector('small').textContent = fmtDate(p[0], fr);
}

// Categóricos: barras horizontales (HTML), ordenadas de mayor a menor.
function renderBars(root, d) {
  const host = $(root, '[data-chart]'), unit = d.series[0].unit;
  const rows = d.rows.filter((r) => r[1] != null).sort((a, b) => b[1] - a[1]), max = rows[0]?.[1] || 1;
  $(root, '[data-controls]')?.setAttribute('hidden', ''); $(root, '[data-legend]')?.setAttribute('hidden', '');
  host.classList.add('bars'); host.setAttribute('role', 'img'); host.setAttribute('aria-label', `Gráfico de barras: ${d.title}. ${rows.length} categorías; la mayor es ${rows[0]?.[0]}.`);
  host.innerHTML = rows.map((r) => `<div class="bar-row"><span class="bar-l">${r[0]}</span><span class="bar-t"><span style="width:${(r[1] / max) * 100}%"></span></span><b>${fmtValue(r[1], unit)}</b></div>`).join('');
  const t = $(root, '[data-table]'); if (t) t.innerHTML = `<thead><tr><th scope="col">Categoría</th><th scope="col">${d.series[0].label} (${unit})</th></tr></thead><tbody>${d.rows.map((r) => `<tr><th scope="row">${r[0]}</th><td>${r[1] == null ? 'sin dato' : fmtValue(r[1], unit, true)}</td></tr>`).join('')}</tbody>`;
  const s = $(root, '[data-status]'); if (s) s.textContent = `${rows.length} categorías${d.rows.length > rows.length ? ` (${d.rows.length - rows.length} sin dato, no se grafican)` : ''}. Fuente: ${d.sourceOrg}.`;
}
