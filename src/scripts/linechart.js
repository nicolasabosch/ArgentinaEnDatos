// Gráfico de líneas/área en SVG propio: ejes con fechas y unidad, grilla sutil, crosshair + tooltip (mouse, tocar y teclado),
// anotaciones de eventos, primer y último punto del tramo con su valor. Sin dependencias.
import { fmtValue, fmtAxis, fmtDate, unitLabel, axisSpec } from '../lib/format.js';

const NS = 'http://www.w3.org/2000/svg';
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const T = (iso) => Date.parse(iso + 'T00:00:00Z');
const YEAR = 365.25 * 864e5;
const css = (el, n) => getComputedStyle(el).getPropertyValue(n).trim();
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || Math.abs(hi) || 1, raw = span / (n - 1), pow = 10 ** Math.floor(Math.log10(raw)), f = raw / pow;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, out = [];
  for (let v = a; v <= b + step / 2; v += step) out.push(+v.toPrecision(12));
  return out;
}

export class LineChart {
  constructor(host, { annotations = [], seriesColor, accent = '#74ACDF', height = null } = {}) {
    Object.assign(this, { host, annotations, seriesColor, accent, fixedH: height, cur: -1, data: null });
    host.classList.add('lc');
    host.innerHTML = '<p class="lc-unit"></p><svg class="lc-svg" aria-hidden="true"></svg><div class="lc-tip" hidden></div><div class="sr-only" aria-live="polite" data-sr></div>';
    this.svg = host.querySelector('svg'); this.unitEl = host.querySelector('.lc-unit'); this.tip = host.querySelector('.lc-tip'); this.live = host.querySelector('[data-sr]');
    new ResizeObserver(() => this.draw()).observe(host);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.draw());
    host.tabIndex = 0;
    host.addEventListener('keydown', (e) => this.key(e));
    host.addEventListener('blur', () => this.hide());
  }

  // data: { rows, idx:[serie...], series, unit, freq, onRange }
  set(data) { this.data = data; this.cur = -1; this.draw(); }

  draw() {
    const D = this.data, host = this.host; if (!D) return;
    const W = host.clientWidth; if (!W) return;
    const { rows, idx, series, unit, freq } = D;
    const narrow = W < 520;
    
    const ink = css(host, '--ink'), muted = css(host, '--muted'), grid = css(host, '--grid'), surface = css(host, '--surface');
    const H = this.fixedH ? (narrow ? Math.min(this.fixedH, 260) : this.fixedH) : narrow ? 270 : Math.round(Math.min(420, Math.max(310, W * 0.38)));
    const live = rows.filter((r) => idx.some((i) => r[i + 1] != null));
    this.rows = live;
    if (!live.length) { this.svg.innerHTML = ''; return; }
    const t0 = T(live[0][0]), t1 = T(live.at(-1)[0]);

    // dominio Y
    let lo = Infinity, hi = -Infinity;
    for (const r of live) for (const i of idx) { const v = r[i + 1]; if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; } }
    if (lo >= 0 && lo <= hi * 0.5) lo = 0;
    else if (lo < 0 && hi > 0) { /* cruza el cero */ } else { const p = (hi - lo || Math.abs(hi) || 1) * 0.08; lo -= p; if (lo < 0 && lo + p >= 0) lo = 0; }
    if (hi <= 0 && lo < 0) hi = Math.max(hi, 0);
    const ax = axisSpec(unit, Math.max(Math.abs(lo), Math.abs(hi)));
    this.unitEl.textContent = ax.label;
    const ticks = niceTicks(lo, hi + (hi - lo) * 0.04, narrow ? 4 : 5);
    const y0 = ticks[0], y1 = ticks.at(-1);

    // eventos dentro del rango
    const evs = this.annotations.map((a) => ({ ...a, t: T(a.date) })).filter((a) => a.t >= t0 && a.t <= t1);
    const charW = 6.2; let mode = 'none', levels = 0;
    const tickLabels = ticks.map((v) => ax.f(v));
    const ml = Math.max(...tickLabels.map((s) => s.length)) * 6.4 + 12, mr = narrow ? 14 : 18, mb = 26;
    const pw = W - ml - mr;
    const X = (t) => ml + ((t - t0) / (t1 - t0 || 1)) * pw;
    if (evs.length) {
      if (narrow) mode = 'num';
      else {
        const ends = []; let clash = false;
        for (const e of evs) e._x = X(e.t);
        for (const e of evs) { const w = e.label.length * charW + 8, x = e._x;
          // Lado de la etiqueta: preferir la derecha; evitar salirse del gráfico y cruzar la línea de otro evento.
          const crosses = (l) => evs.some((o) => o !== e && o._x > l - 2 && o._x < l + w + 2);
          const right = x + 4, leftSide = x - w - 4;
          const fitsR = right + w <= W - 2, fitsL = leftSide >= 2; // las etiquetas pueden ocupar los márgenes del gráfico
          const okR = fitsR && !crosses(right), okL = fitsL && !crosses(leftSide);
          if (!okR && !okL) clash = true; // ningún lado limpio: se usan marcadores numerados con lista debajo
          const left = okR ? right : okL ? leftSide : fitsR ? right : leftSide;
          e._w = w; e._l = left;
          let lv = ends.findIndex((end) => end.every(([a, b]) => left + w < a || left > b)); if (lv < 0) { lv = ends.length; ends.push([]); } ends[lv].push([left, left + w]); e._lv = lv; }
        levels = ends.length; mode = levels > 3 || clash ? 'num' : 'text';
      }
    }
    const mt = mode === 'text' ? 10 + levels * 15 : mode === 'num' ? 26 : 14;
    const ph = H - mt - mb;
    const Y = (v) => mt + (1 - (v - y0) / (y1 - y0 || 1)) * ph;
    this.geom = { ml, mt, pw, ph, W, H, X, Y, t0, t1 };

    const color = (i) => this.seriesColor(i);
    const single = idx.length === 1;
    let s = `<defs>${idx.map((i) => `<linearGradient id="lc-g${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color(i)}" stop-opacity=".26"/><stop offset="1" stop-color="${color(i)}" stop-opacity="0"/></linearGradient>`).join('')}</defs>`;
    // grilla + eje Y
    for (const v of ticks) { const y = Y(v).toFixed(1); s += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" stroke="${grid}" stroke-width="1"/><text x="${ml - 8}" y="${y}" dy=".32em" text-anchor="end" class="lc-tick" fill="${muted}">${esc(ax.f(v))}</text>`; }
    if (y0 < 0 && y1 > 0) s += `<line x1="${ml}" x2="${W - mr}" y1="${Y(0)}" y2="${Y(0)}" stroke="${muted}" stroke-opacity=".55" stroke-width="1"/>`;
    // eje X
    const span = (t1 - t0) / YEAR, xt = [];
    if (span <= 3) { const step = span <= 1.3 ? 2 : span <= 2 ? 3 : 6; const d = new Date(t0); d.setUTCDate(1); for (; d.getTime() <= t1; d.setUTCMonth(d.getUTCMonth() + 1)) if (d.getTime() >= t0 && d.getUTCMonth() % step === 0) xt.push([d.getTime(), `${MES[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`]); }
    else { const maxN = Math.max(2, Math.floor(pw / 62)); const st = [1, 2, 5, 10, 20, 25, 50].find((n) => span / n <= maxN) ?? 50; const y = new Date(t0).getUTCFullYear(); for (let yy = Math.ceil(y / st) * st; yy <= new Date(t1).getUTCFullYear(); yy += st) { const t = Date.UTC(yy, 0, 1); if (t >= t0 && t <= t1) xt.push([t, String(yy)]); } }
    for (const [t, lab] of xt) { const x = X(t).toFixed(1); s += `<line x1="${x}" x2="${x}" y1="${mt + ph}" y2="${mt + ph + 4}" stroke="${muted}" stroke-opacity=".6"/><text x="${x}" y="${H - 8}" text-anchor="middle" class="lc-tick" fill="${muted}">${lab}</text>`; }
    s += `<line x1="${ml}" x2="${W - mr}" y1="${mt + ph}" y2="${mt + ph}" stroke="${muted}" stroke-opacity=".5"/>`;

    // anotaciones
    evs.forEach((e, k) => {
      const x = X(e.t).toFixed(1);
      // En modo texto, la línea sube hasta la fila de su propia etiqueta, para que se vea a qué evento corresponde.
      s += `<line x1="${x}" x2="${x}" y1="${mode === 'text' ? 4 + e._lv * 15 : mt}" y2="${mt + ph}" stroke="${muted}" stroke-width="1" stroke-dasharray="3 3" opacity=".75"/>`;
      if (mode === 'text') s += `<text x="${e._l < e._x ? e._x - 4 : e._x + 4}" y="${6 + e._lv * 15 + 9}" text-anchor="${e._l < e._x ? 'end' : 'start'}" class="lc-ev" fill="${ink}">${esc(e.label)}</text>`;
      else if (mode === 'num') s += `<g><circle cx="${x}" cy="12" r="9" fill="${surface}" stroke="${muted}"/><text x="${x}" y="12" dy=".35em" text-anchor="middle" class="lc-ev" fill="${ink}">${k + 1}</text></g>`;
    });
    this.evs = evs; this.evMode = mode;

    // series
    const stride = Math.max(1, Math.floor(live.length / (pw * 1.5)));
    const ends = [], starts = [];
    for (const i of idx) {
      const c = color(i); let d = '', area = '', started = false, lastX = 0, firstX = 0;
      const base = Y(y0 < 0 && y1 > 0 ? 0 : y0).toFixed(1);
      live.forEach((r, k) => {
        const v = r[i + 1];
        if (v == null) { if (started && single) area += `L${lastX},${base}Z`; started = false; return; }
        if (stride > 1 && k % stride && k !== live.length - 1) return;
        const x = X(T(r[0])).toFixed(1), y = Y(v).toFixed(1);
        d += `${started ? 'L' : 'M'}${x},${y}`;
        if (single) { area += started ? `L${x},${y}` : `M${x},${base}L${x},${y}`; }
        started = true; lastX = x;
      });
      if (started && single) area += `L${lastX},${base}Z`;
      if (single) s += `<path d="${area}" fill="url(#lc-g${i})"/>`;
      s += `<path d="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      // último tramo más grueso + punto final
      let k = live.length - 1; while (k >= 0 && live[k][i + 1] == null) k--;
      if (k >= 0) {
        const from = Math.max(0, k - Math.max(2, Math.round(live.length * 0.08)));
        let dd = ''; for (let q = from; q <= k; q++) if (live[q][i + 1] != null) dd += `${dd ? 'L' : 'M'}${X(T(live[q][0])).toFixed(1)},${Y(live[q][i + 1]).toFixed(1)}`;
        s += `<path d="${dd}" fill="none" stroke="${c}" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"/>`;
        ends.push({ i, x: X(T(live[k][0])), y: Y(live[k][i + 1]), v: live[k][i + 1], c });
      }
      // primer valor del tramo elegido
      let f = 0; while (f < live.length && live[f][i + 1] == null) f++;
      if (f < live.length && f < k) starts.push({ x: X(T(live[f][0])), y: Y(live[f][i + 1]), v: live[f][i + 1], c });
    }
    // etiquetas de valor inicial (punto hueco, texto a la derecha del punto)
    starts.sort((a, b) => a.y - b.y); let prevS = -99;
    for (const e of starts) {
      s += `<circle cx="${e.x.toFixed(1)}" cy="${e.y.toFixed(1)}" r="4" fill="${surface}" stroke="${e.c}" stroke-width="2"/>`;
      let ty = e.y - 10; if (ty < mt + 8) ty = e.y + 16; if (ty - prevS < 14 && ty > prevS) ty = prevS + 14; prevS = ty;
      s += `<text x="${(e.x + 6).toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="start" class="lc-end lc-start" fill="${muted}" stroke="${surface}" stroke-width="4" paint-order="stroke">${esc(fmtValue(e.v, unit))}</text>`;
    }
    // etiquetas de valor final (sin colisión)
    ends.sort((a, b) => a.y - b.y); let prev = -99;
    for (const e of ends) {
      s += `<circle cx="${e.x.toFixed(1)}" cy="${e.y.toFixed(1)}" r="5" fill="${e.c}" stroke="${surface}" stroke-width="2"/>`;
      let ty = e.y - 11; if (ty < mt + 8) ty = e.y + 17; if (ty - prev < 14 && ty > prev) ty = prev + 14; prev = ty;
      s += `<text x="${(e.x - 8).toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="end" class="lc-end" fill="${ink}" stroke="${surface}" stroke-width="4" paint-order="stroke">${esc(fmtValue(e.v, unit))}</text>`;
    }
    // capa de hover
    s += `<g class="lc-hover" hidden><line y1="${mt}" y2="${mt + ph}" stroke="${ink}" stroke-opacity=".55" stroke-dasharray="3 3"/></g>`;
    s += `<rect class="lc-hit" x="${ml}" y="${mt}" width="${pw}" height="${ph}" fill="transparent" style="touch-action:pan-y"/>`;
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`); this.svg.setAttribute('width', W); this.svg.setAttribute('height', H);
    this.svg.innerHTML = s;
    const hit = this.svg.querySelector('.lc-hit');
    const at = (e) => { const r = this.svg.getBoundingClientRect(); this.show(this.nearest(((e.clientX - r.left) / r.width) * W)); };
    hit.addEventListener('pointermove', at); hit.addEventListener('pointerdown', at);
    hit.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.hide(); });
    if (this.cur >= 0) this.show(Math.min(this.cur, live.length - 1), true);
    D.onDraw?.(this.evs, mode);
  }

  nearest(px) {
    const { X } = this.geom, rows = this.rows; let a = 0, b = rows.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; (X(T(rows[m][0])) < px ? (a = m) : (b = m)); }
    return Math.abs(X(T(rows[a][0])) - px) <= Math.abs(X(T(rows[b][0])) - px) ? a : b;
  }

  show(k, quiet) {
    const D = this.data, r = this.rows[k]; if (!r) return;
    this.cur = k; const { X, Y, mt, ph, W } = this.geom, x = X(T(r[0]));
    const g = this.svg.querySelector('.lc-hover'); g.removeAttribute('hidden');
    g.querySelector('line').setAttribute('x1', x); g.querySelector('line').setAttribute('x2', x);
    g.querySelectorAll('circle').forEach((c) => c.remove());
    const surface = css(this.host, '--surface');
    let rowsHtml = '', txt = `${fmtDate(r[0], D.freq)}`;
    for (const i of D.idx) {
      const v = r[i + 1], c = this.seriesColor(i);
      if (v != null) { const e = document.createElementNS(NS, 'circle'); e.setAttribute('cx', x); e.setAttribute('cy', Y(v)); e.setAttribute('r', 5); e.setAttribute('fill', c); e.setAttribute('stroke', surface); e.setAttribute('stroke-width', 2); g.append(e); }
      const val = v == null ? 'sin dato' : fmtValue(v, D.unit, true);
      rowsHtml += `<div class="lc-row"><i style="background:${c}"></i><span>${esc(D.series[i].label)}</span><b>${esc(val)}</b></div>`; txt += `. ${D.series[i].label}: ${val}`;
    }
    const ev = this.evs.find((e) => Math.abs(T(r[0]) - e.t) < 20 * 864e5);
    this.tip.innerHTML = `<div class="lc-date">${esc(fmtDate(r[0], D.freq))}</div>${rowsHtml}${ev ? `<div class="lc-evt">${esc(ev.label)}</div>` : ''}`;
    this.tip.hidden = false;
    const tw = this.tip.offsetWidth, left = x > W / 2 ? x - tw - 14 : x + 14;
    this.tip.style.transform = `translate(${Math.max(4, Math.min(W - tw - 4, left))}px, ${mt + 6 + (this.svg.getBoundingClientRect().top - this.host.getBoundingClientRect().top)}px)`;
    if (!quiet && document.activeElement === this.host) this.live.textContent = txt;
  }

  hide() { this.cur = -1; this.tip.hidden = true; const g = this.svg.querySelector('.lc-hover'); if (g) g.setAttribute('hidden', ''); }

  key(e) {
    if (!this.rows?.length) return;
    const n = this.rows.length; let k = this.cur < 0 ? n - 1 : this.cur;
    if (e.key === 'ArrowLeft') k -= e.shiftKey ? 12 : 1; else if (e.key === 'ArrowRight') k += e.shiftKey ? 12 : 1;
    else if (e.key === 'Home') k = 0; else if (e.key === 'End') k = n - 1; else if (e.key === 'Escape') return this.hide(); else return;
    e.preventDefault(); this.show(Math.max(0, Math.min(n - 1, k)));
  }
}
export { unitLabel };
