// Pirámide poblacional (Censo 2010 vs 2022) en SVG propio: barras espejadas (varones a la izquierda, mujeres a la derecha),
// 2022 lleno y 2010 como contorno, o un solo censo. Eje en % de la población total de cada censo (misma escala en ambos lados).
// Tooltip (mouse, tocar y teclado), tabla alternativa en la página. Sin dependencias. Texto en español.
import { fmtValue } from '../lib/format.js';

const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const css = (el, n) => getComputedStyle(el).getPropertyValue(n).trim();
const pct = (x) => `${x.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const cnt = (v) => (v == null ? 'sin dato' : fmtValue(v, 'personas', true));
const COL = { 2010: 1, 2022: 4 }; // primera columna (mujeres) de cada censo en las filas alineadas: [grupo, f, m, t] × 2

export class PyramidChart {
  constructor(host, { rows, summary }) {
    Object.assign(this, { host, rows, summary, mode: 'both', cur: -1 });
    this.totals = { 2010: rows.reduce((s, r) => s + (r[3] ?? 0), 0), 2022: rows.reduce((s, r) => s + (r[6] ?? 0), 0) };
    host.classList.add('lc', 'pyr');
    host.innerHTML = '<svg class="lc-svg" aria-hidden="true"></svg><div class="lc-tip" hidden></div><div class="sr-only" aria-live="polite" data-sr></div>';
    this.svg = host.querySelector('svg'); this.tip = host.querySelector('.lc-tip'); this.live = host.querySelector('[data-sr]');
    host.tabIndex = 0;
    host.setAttribute('role', 'img');
    host.setAttribute('aria-label', this.describe());
    host.addEventListener('keydown', (e) => this.key(e));
    host.addEventListener('blur', () => this.hide());
    new ResizeObserver(() => this.draw()).observe(host);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(() => this.draw(), 0));
  }

  years() { return this.mode === 'both' ? [2022, 2010] : [Number(this.mode)]; }
  setMode(m) { this.mode = m; this.draw(); }
  // porcentaje de la población total de ese censo
  share(i, year, sex) { const v = this.rows[i][COL[year] + (sex === 'f' ? 0 : 1)]; return v == null || !this.totals[year] ? null : (v / this.totals[year]) * 100; }

  describe() {
    const s = this.summary?.shares, f = (x) => x.toLocaleString('es-AR', { maximumFractionDigits: 1 });
    const top = this.rows.reduce((b, r, i) => ((r[6] ?? 0) > (this.rows[b][6] ?? 0) ? i : b), 0);
    return `Pirámide poblacional de la Argentina, Censo 2010 y Censo 2022: varones a la izquierda, mujeres a la derecha, por grupo de edad, en porcentaje de la población de cada censo. `
      + (s ? `Las personas de 0 a 14 años pasaron de ${f(s.children.previous)} % a ${f(s.children.current)} % y las de 65 años o más, de ${f(s.older.previous)} % a ${f(s.older.current)} %. ` : '')
      + `El grupo más numeroso en 2022 es el de ${this.rows[top][0]} años. Usá las flechas arriba y abajo para recorrer los grupos de edad, o abrí «Ver como tabla».`;
  }

  draw() {
    const host = this.host, W = host.clientWidth; if (!W) return;
    const narrow = W < 520, n = this.rows.length, years = this.years();
    const ink = css(host, '--ink'), muted = css(host, '--muted'), grid = css(host, '--grid'), surface = css(host, '--surface');
    // Varones y mujeres: slots 1 y 2 de la categórica validada del sitio (azul y naranja), claro y oscuro.
    const cV = css(host, '--s1'), cM = css(host, '--s2');
    const ml = narrow ? 6 : 14, mr = ml, gw = narrow ? 38 : 48, mt = 28, mb = 26, rh = narrow ? 15 : 19, gap = 2;
    const half = (W - ml - mr - gw) / 2, H = mt + n * rh + mb;
    // escala simétrica, común a ambos censos y ambos sexos
    let mx = 0; for (let i = 0; i < n; i++) for (const y of [2010, 2022]) for (const sx of ['f', 'm']) mx = Math.max(mx, this.share(i, y, sx) ?? 0);
    const step = narrow ? 2 : mx > 3 ? 1 : 0.5, top = Math.ceil(mx / step) * step || step;
    const xL = (p) => ml + half - (p / top) * half, xR = (p) => ml + half + gw + (p / top) * half, cx = ml + half + gw / 2;
    const yRow = (i) => mt + (n - 1 - i) * rh, plotB = mt + n * rh;
    this.geom = { W, H, mt, rh, n, cx };

    const bar = (x0, w, y, h, dir) => {
      if (!(w > 0.3)) return '';
      const r = Math.min(4, w, h / 2), x1 = x0 + dir * w;
      return `M${x0.toFixed(1)},${y.toFixed(1)}H${(x1 - dir * r).toFixed(1)}Q${x1.toFixed(1)},${y.toFixed(1)} ${x1.toFixed(1)},${(y + r).toFixed(1)}V${(y + h - r).toFixed(1)}Q${x1.toFixed(1)},${(y + h).toFixed(1)} ${(x1 - dir * r).toFixed(1)},${(y + h).toFixed(1)}H${x0.toFixed(1)}Z`;
    };
    let s = '';
    // grilla vertical y eje X (mismo en ambos lados)
    for (let t = step; t <= top + 1e-9; t += step) {
      const lbl = `${t.toLocaleString('es-AR')} %`;
      for (const x of [xL(t), xR(t)]) s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${mt}" y2="${plotB}" stroke="${grid}"/><text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" class="lc-tick" fill="${muted}">${lbl}</text>`;
    }
    s += `<line x1="${ml}" x2="${W - mr}" y1="${plotB}" y2="${plotB}" stroke="${muted}" stroke-opacity=".5"/>`;
    // encabezados de cada lado (rotulado directo)
    s += `<rect x="${ml}" y="6" width="10" height="10" rx="3" fill="${cV}"/><text x="${ml + 15}" y="15" class="lc-ev" fill="${ink}">Varones</text>`;
    s += `<rect x="${W - mr - 10}" y="6" width="10" height="10" rx="3" fill="${cM}"/><text x="${W - mr - 15}" y="15" text-anchor="end" class="lc-ev" fill="${ink}">Mujeres</text>`;
    // fondo de la fila resaltada
    s += `<rect class="pyr-hi" x="${ml}" width="${W - ml - mr}" height="${rh}" rx="4" fill="${ink}" opacity=".07" hidden/>`;
    for (let i = 0; i < n; i++) {
      const y = yRow(i) + gap / 2, h = rh - gap;
      s += `<text x="${cx.toFixed(1)}" y="${(yRow(i) + rh / 2).toFixed(1)}" dy=".34em" text-anchor="middle" class="lc-tick" fill="${muted}">${esc(this.rows[i][0])}</text>`;
      // 2022 (o el único censo elegido) lleno; en «ambos», 2010 va arriba, como contorno
      const filled = years[0], outline = years[1];
      for (const [sx, c, x0, dir, X] of [['m', cV, xL(0), -1, xL], ['f', cM, xR(0), 1, xR]]) {
        const pf = this.share(i, filled, sx); if (pf != null) s += `<path d="${bar(x0, Math.abs(X(pf) - x0), y, h, dir)}" fill="${c}"/>`;
        if (outline) { const po = this.share(i, outline, sx); if (po != null) s += `<path d="${bar(x0, Math.abs(X(po) - x0), y, h, dir)}" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>`; }
      }
    }
    s += `<rect class="pyr-hit" x="${ml}" y="${mt}" width="${W - ml - mr}" height="${n * rh}" fill="transparent" style="touch-action:pan-y"/>`;
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`); this.svg.setAttribute('width', W); this.svg.setAttribute('height', H);
    this.svg.innerHTML = s;
    this.colors = { cV, cM, surface };
    const hit = this.svg.querySelector('.pyr-hit');
    const at = (e) => { const r = this.svg.getBoundingClientRect(), y = ((e.clientY - r.top) / r.height) * H; this.show(Math.max(0, Math.min(n - 1, n - 1 - Math.floor((y - mt) / rh)))); };
    hit.addEventListener('pointermove', at); hit.addEventListener('pointerdown', at);
    hit.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.hide(); });
    if (this.cur >= 0) this.show(this.cur, true);
  }

  show(i, quiet) {
    const r = this.rows[i]; if (!r) return;
    this.cur = i; const { W, H, mt, rh, n } = this.geom, { cV, cM } = this.colors, years = this.years();
    const hi = this.svg.querySelector('.pyr-hi'); hi.removeAttribute('hidden'); hi.setAttribute('y', mt + (n - 1 - i) * rh);
    let html = `<div class="lc-date">${esc(r[0])} años</div>`, txt = `${r[0]} años`;
    for (const y of years) {
      const o = COL[y], f = r[o], m = r[o + 1], t = r[o + 2], sh = (v) => (v == null || !this.totals[y] ? '' : ` · ${pct((v / this.totals[y]) * 100)}`);
      html += `<div class="pyr-yr">Censo ${y}</div>`
        + `<div class="lc-row"><i style="background:${cV}"></i><span>Varones</span><b>${esc(cnt(m))}${sh(m)}</b></div>`
        + `<div class="lc-row"><i style="background:${cM}"></i><span>Mujeres</span><b>${esc(cnt(f))}${sh(f)}</b></div>`
        + `<div class="lc-row"><i style="background:transparent"></i><span>Total</span><b>${esc(cnt(t))}${sh(t)}</b></div>`;
      txt += `. Censo ${y}: varones ${cnt(m)}${sh(m)}, mujeres ${cnt(f)}${sh(f)}`;
    }
    html += `<div class="lc-evt">Porcentaje sobre la población total de cada censo (${years.map((y) => `${this.totals[y].toLocaleString('es-AR')} en ${y}`).join('; ')}).</div>`;
    this.tip.innerHTML = html; this.tip.hidden = false;
    const tw = this.tip.offsetWidth, th = this.tip.offsetHeight, off = this.svg.getBoundingClientRect().top - this.host.getBoundingClientRect().top;
    const yRowTop = off + mt + (n - 1 - i) * rh;
    let top = yRowTop + rh + 8; if (top + th > off + H) top = Math.max(off + 4, yRowTop - th - 8);
    this.tip.style.transform = `translate(${Math.max(4, (W - tw) / 2)}px, ${top}px)`;
    if (!quiet && document.activeElement === this.host) this.live.textContent = txt;
  }

  hide() { this.cur = -1; this.tip.hidden = true; this.svg.querySelector('.pyr-hi')?.setAttribute('hidden', ''); }

  key(e) {
    const n = this.rows.length; let k = this.cur < 0 ? 0 : this.cur;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') k += 1; else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') k -= 1;
    else if (e.key === 'Home') k = 0; else if (e.key === 'End') k = n - 1; else if (e.key === 'Escape') return this.hide(); else return;
    e.preventDefault(); this.show(Math.max(0, Math.min(n - 1, k)));
  }
}

const HEAD = ['grupo_edad', 'mujeres_2010', 'varones_2010', 'total_2010', 'mujeres_2022', 'varones_2022', 'total_2022'];
// Orden de las columnas alineadas: [grupo, f, m, t] por censo; los nombres de columna del CSV van en español.
export function initPyramid(root) {
  const host = root.querySelector('[data-chart]'), status = root.querySelector('[data-status]');
  const { rows, summary, id } = JSON.parse(root.dataset.pyramid);
  const chart = new PyramidChart(host, { rows, summary });
  const controls = root.querySelector('[data-controls]'), legend = root.querySelector('[data-legend]');
  const OPTS = [['both', 'Ambos censos'], ['2022', 'Censo 2022'], ['2010', 'Censo 2010']];
  const g = document.createElement('div'); g.className = 'seg'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Censo a mostrar');
  const btns = OPTS.map(([v, t]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', () => pick(v)); g.append(b); return [v, b]; });
  const row = document.createElement('div'); row.className = 'ctl-row'; row.append(g); controls.append(row);
  function pick(v) {
    btns.forEach(([k, b]) => b.setAttribute('aria-pressed', String(k === v)));
    chart.setMode(v);
    legend.innerHTML = '<span class="pyr-lg"><i class="sw sw-v"></i>Varones</span><span class="pyr-lg"><i class="sw sw-m"></i>Mujeres</span>'
      + (v === 'both' ? '<span class="pyr-lg"><i class="sw sw-fill"></i>Barra llena: 2022</span><span class="pyr-lg"><i class="sw sw-out"></i>Contorno: 2010</span>' : `<span class="pyr-lg">Censo ${v}</span>`);
    const ys = chart.years().map((y) => `${chart.totals[y].toLocaleString('es-AR')} personas en ${y}`).join('; ');
    if (status) status.textContent = `${rows.length} grupos de edad. Cada barra es el porcentaje de la población total de ese censo (${ys}). Pasá el mouse o tocá una fila para ver las cantidades exactas.`;
  }
  pick('both');
  const csv = () => {
    const esc = (v) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return [HEAD.join(','), ...rows.map((r) => r.map((v) => (v == null ? '' : esc(v))).join(','))].join('\r\n') + '\r\n';
  };
  const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href); };
  root.querySelector('[data-dl-csv]')?.addEventListener('click', () => save(new Blob(['\uFEFF' + csv()], { type: 'text/csv;charset=utf-8' }), id + '.csv'));
  root.querySelector('[data-dl-json]')?.addEventListener('click', () => fetch(`${document.documentElement.dataset.base ?? ''}/data/${id}.json`).then((r) => r.blob()).then((b) => save(b, id + '.json')));
}
