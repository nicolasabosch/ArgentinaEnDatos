// Página de detalle: gráfico (Chart.js), controles, tabla y descargas. Todo el texto en español.
import { Chart, LineController, BarController, LineElement, PointElement, BarElement, CategoryScale, LinearScale, Tooltip } from 'chart.js';
import { fmtDate, fmtNum, fmtVal } from '../lib/format.js';

Chart.register(LineController, BarController, LineElement, PointElement, BarElement, CategoryScale, LinearScale, Tooltip);

const $ = (id) => document.getElementById(id);
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const DASHES = [[], [7, 3], [2, 3], [10, 3, 2, 3], [], [7, 3], [2, 3], [10, 3, 2, 3]]; // codificación secundaria: no sólo color
const MAX_TABLE_ROWS = 500;

export async function initDetail(root) {
  const status = $('status');
  let d;
  try {
    const res = await fetch(root.dataset.src);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    d = await res.json();
  } catch (e) { status.textContent = 'No se pudieron cargar los datos (' + e.message + ').'; return; }

  const isCat = d.kind === 'categorical';
  const st = { view: d.monthlyRows ? 'monthly' : 'base', unit: null, visible: new Set(), from: null, to: null };
  const color = (i) => css('--series-' + ((i % 8) + 1));
  const rowsOf = () => (st.view === 'monthly' ? d.monthlyRows : d.rows);
  const freqOf = () => (st.view === 'monthly' ? 'monthly' : d.frequency);

  // --- unidades (una sola escala por gráfico) ---
  const units = [...new Set(d.series.map((s) => s.unit))];
  st.unit = d.series.find((s) => s.default)?.unit ?? units[0];
  d.series.forEach((s, i) => { if (s.default && s.unit === st.unit) st.visible.add(i); });
  if (!st.visible.size) st.visible.add(d.series.findIndex((s) => s.unit === st.unit));

  let chart = null;
  const controls = $('controls');

  function seg(label, options, current, onPick) {
    const fs = document.createElement('fieldset');
    fs.innerHTML = `<legend>${label}</legend><div class="seg" role="group" aria-label="${label}"></div>`;
    const g = fs.querySelector('.seg');
    for (const [val, text] of options) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-pressed', String(val === current));
      b.addEventListener('click', () => { onPick(val); }); g.append(b);
    }
    return fs;
  }

  function buildControls() {
    controls.replaceChildren(); controls.hidden = false;
    if (units.length > 1) {
      controls.append(seg('Medida', units.map((u) => [u, u === '%' ? 'Variaciones (%)' : 'Nivel (' + u + ')']), st.unit, (u) => {
        st.unit = u; st.visible = new Set(); d.series.forEach((s, i) => { if (s.unit === u && s.default) st.visible.add(i); });
        if (!st.visible.size) st.visible.add(d.series.findIndex((s) => s.unit === u));
        buildToggles(); buildControls(); render();
      }));
    }
    if (isCat) { controls.hidden = units.length <= 1; return; }
    if (d.monthlyRows) {
      controls.append(seg('Frecuencia', [['monthly', d.monthlyAggregate === 'last' ? 'Mensual (último)' : 'Mensual (promedio)'], ['base', 'Diaria']], st.view, (v) => { st.view = v; st.from = st.to = null; buildControls(); render(); }));
    }
    const rows = rowsOf(); const first = rows[0][0], last = rows.at(-1)[0];
    const yrs = (new Date(last) - new Date(first)) / 31557600000;
    const presets = [['all', 'Todo']];
    for (const n of [20, 10, 5, 1]) if (yrs > n + 0.5) presets.push([String(n), n === 1 ? 'Último año' : `Últimos ${n} años`]);
    const cur = st.from == null ? 'all' : st.preset ?? '';
    controls.append(seg('Rango', presets, cur, (p) => {
      st.preset = p;
      if (p === 'all') { st.from = st.to = null; }
      else { const dt = new Date(last + 'T00:00:00Z'); dt.setUTCFullYear(dt.getUTCFullYear() - Number(p)); st.from = dt.toISOString().slice(0, 10); st.to = null; }
      buildControls(); render();
    }));
    const mk = (id, text, val, onc) => { const w = document.createElement('div'); w.innerHTML = `<label class="lbl" for="${id}">${text}</label><input type="date" id="${id}" min="${first}" max="${last}" value="${val}">`; w.querySelector('input').addEventListener('change', (e) => { onc(e.target.value || null); st.preset = null; buildControls(); render(); }); return w; };
    controls.append(mk('f-from', 'Desde', st.from ?? first, (v) => { st.from = v; }), mk('f-to', 'Hasta', st.to ?? last, (v) => { st.to = v; }));
  }

  function buildToggles() {
    const box = $('toggles'); box.replaceChildren();
    d.series.forEach((s, i) => {
      if (s.unit !== st.unit) return;
      const l = document.createElement('label'); const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = st.visible.has(i);
      cb.addEventListener('change', () => { if (!cb.checked && st.visible.size === 1) { cb.checked = true; return; } cb.checked ? st.visible.add(i) : st.visible.delete(i); render(); });
      const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = color(i); sw.dataset.i = i;
      l.append(cb, sw, document.createTextNode(s.label)); box.append(l);
    });
    if (isCat) box.hidden = true;
  }

  const crosshair = { id: 'crosshair', afterDatasetsDraw(c) { const a = c.tooltip?.getActiveElements?.(); if (!a?.length || c.config.type !== 'line') return; const x = a[0].element.x; const { top, bottom } = c.chartArea; const ctx = c.ctx; ctx.save(); ctx.strokeStyle = css('--muted'); ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore(); } };

  function visibleRows() {
    const rows = rowsOf();
    return rows.filter((r) => (st.from == null || r[0] >= st.from) && (st.to == null || r[0] <= st.to));
  }

  function render() {
    for (const sw of document.querySelectorAll('#toggles .sw')) sw.style.background = color(+sw.dataset.i);
    const grid = css('--grid'), muted = css('--muted'), surface = css('--surface'), ink = css('--ink');
    const idx = [...st.visible].sort((a, b) => a - b);
    const unit = st.unit;
    chart?.destroy();
    const canvas = $('chart');
    const common = { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false } } };
    const tick = (v) => (unit === '%' ? fmtNum(v, '%') : fmtNum(v, unit));

    if (isCat) {
      const rows = d.rows.filter((r) => r[1] != null).sort((a, b) => b[1] - a[1]);
      $('chart').parentElement.style.height = Math.max(180, rows.length * 38 + 60) + 'px';
      chart = new Chart(canvas, { type: 'bar', data: { labels: rows.map((r) => r[0]), datasets: [{ label: d.series[0].label, data: rows.map((r) => r[1]), backgroundColor: color(0), borderRadius: 4, borderSkipped: 'start', barThickness: 22 }] },
        options: { ...common, indexAxis: 'y', interaction: { mode: 'nearest', intersect: true },
          scales: { x: { beginAtZero: true, grid: { color: grid }, border: { display: false }, ticks: { color: muted, callback: (v) => fmtNum(v, d.series[0].unit) } }, y: { grid: { display: false }, ticks: { color: ink } } },
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtVal(c.parsed.x, d.series[0].unit)}` } } } } });
      const missing = d.rows.length - rows.length;
      status.textContent = `${rows.length} categorías${missing ? ` (${missing} sin dato, no se grafican)` : ''}. Fuente: ${d.sourceOrg}.`;
      return renderTable([...rows, ...d.rows.filter((r) => r[1] == null)], [d.series[0]], false);
    }

    const rows = visibleRows(); const fr = freqOf();
    const labels = rows.map((r) => fmtDate(r[0], fr));
    const datasets = idx.map((i, pos) => ({ label: d.series[i].label, data: rows.map((r) => r[i + 1]), borderColor: color(i), backgroundColor: color(i), borderWidth: 2, borderDash: DASHES[pos % 8], pointRadius: rows.length < 40 ? 3 : 0, pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBorderColor: surface, spanGaps: false, tension: 0 }));
    chart = new Chart(canvas, { type: 'line', data: { labels, datasets }, plugins: [crosshair], options: { ...common,
      scales: { x: { grid: { display: false }, border: { color: grid }, ticks: { color: muted, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } }, y: { grid: { color: grid }, border: { display: false }, ticks: { color: muted, callback: tick }, title: { display: true, text: unit, color: muted } } },
      plugins: { legend: { display: false }, tooltip: { backgroundColor: surface, titleColor: ink, bodyColor: ink, borderColor: grid, borderWidth: 1, padding: 10, boxPadding: 4, usePointStyle: true,
        callbacks: { title: (it) => it[0].label, label: (c) => `${c.dataset.label}: ${c.parsed.y == null ? 'sin dato' : fmtVal(c.parsed.y, unit)}` } } } } });
    const nulls = rows.length && idx.every((i) => rows.every((r) => r[i + 1] == null));
    status.textContent = nulls ? 'No hay datos en el rango elegido.' : `${rows.length.toLocaleString('es-AR')} observaciones · ${fmtDate(rows[0]?.[0], fr)} a ${fmtDate(rows.at(-1)?.[0], fr)}. Los huecos del gráfico son períodos sin dato.`;
    renderTable(rows, idx.map((i) => d.series[i]), true, idx, fr);
  }

  function renderTable(rows, series, isTs, idx = [], fr) {
    const t = $('tbl'); const head = ['Fecha', ...series.map((s) => `${s.label}${s.unit ? ' (' + s.unit + ')' : ''}`)];
    if (!isTs) head[0] = 'Categoría';
    const shown = isTs ? rows.slice(-MAX_TABLE_ROWS).reverse() : rows;
    const cell = (v, u) => (v == null ? 'sin dato' : fmtNum(v, u));
    t.innerHTML = `<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>` + shown.map((r) => `<tr><th scope="row" style="font-weight:400">${isTs ? fmtDate(r[0], fr) : r[0]}</th>${series.map((s, k) => `<td>${cell(isTs ? r[idx[k] + 1] : r[1], s.unit)}</td>`).join('')}</tr>`).join('') + '</tbody>';
  }

  // CSV: dataset normalizado completo (frecuencia original, todas las series), UTF-8 con BOM para Excel.
  $('dl-csv').addEventListener('click', () => {
    const esc = (v) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = isCat ? ['categoria', d.series[0].label] : ['fecha', ...d.series.map((s) => `${s.label}${s.unit ? ' (' + s.unit + ')' : ''}`)];
    const lines = [head.map(esc).join(','), ...d.rows.map((r) => r.map((v) => (v == null ? '' : esc(v))).join(','))];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = d.id + '.csv'; a.click(); URL.revokeObjectURL(a.href);
  });

  buildToggles(); buildControls(); render();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
}
