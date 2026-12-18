// Cotizaciones del dólar no oficial (DolarAPI): modelo, brecha contra el oficial minorista del BCRA y HTML del panel.
// Puro (sin APIs de Node ni del DOM): lo usan el build (Astro) y el navegador (datos en vivo), así el panel es idéntico en ambos.
// IMPORTANTE: la cotización "oficial" que devuelve DolarAPI NO se usa en ningún lado; el oficial es el del BCRA.

export const DOLARAPI = 'https://dolarapi.com/v1/dolares';

const TZ = 'America/Argentina/Buenos_Aires';
const nf = (x, min, max = min) => x.toLocaleString('es-AR', { minimumFractionDigits: min, maximumFractionDigits: max });
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (v) => (v == null ? 'sin dato' : `$ ${nf(v, 2)}`);
export const dmy = (iso) => iso.slice(0, 10).split('-').reverse().join('/');
const dtf = new Intl.DateTimeFormat('es-AR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
// "18/12 17:03" en hora argentina
export function fmtStamp(iso) {
  const p = Object.fromEntries(dtf.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month} ${p.hour}:${p.minute}`;
}

// Último dato de la serie de referencia (BCRA minorista = variable 4 del dataset "tipo-cambio"): { value, date } o null.
export function latestReference(ds, column) {
  if (!ds?.series || !ds.rows) return null;
  const i = ds.series.findIndex((s) => String(s.key) === String(column));
  if (i < 0) return null;
  for (let k = ds.rows.length - 1; k >= 0; k--) { const v = ds.rows[k][i + 1]; if (v != null) return { value: v, date: ds.rows[k][0] }; }
  return null;
}

// Filas del snapshot [casa, label, compra, venta, fechaActualizacion] -> objetos.
export const quotesFromRows = (rows) => rows.map(([casa, label, compra, venta, fecha]) => ({ casa, label, compra, venta, fecha }));

// Respuesta de DolarAPI -> cotizaciones, en el orden y con los rótulos de `base` (las del snapshot). Sin la casa o sin venta: se omite.
export function quotesFromApi(list, base) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  if (!Array.isArray(list)) return [];
  return base.map((b) => { const r = list.find((x) => x.casa === b.casa); return r && num(r.venta) != null && r.fechaActualizacion ? { casa: b.casa, label: b.label, compra: num(r.compra), venta: num(r.venta), fecha: r.fechaActualizacion } : null; }).filter(Boolean);
}

// Brecha (%) de la venta contra el oficial minorista del BCRA. null si falta alguno de los dos datos.
export const gapPct = (venta, ref) => (venta != null && ref?.value ? (venta / ref.value - 1) * 100 : null);

export function quotesHTML(quotes, ref) {
  const cards = quotes.map((q) => {
    const g = gapPct(q.venta, ref);
    const gap = g == null ? '<p class="qgap muted">Brecha: sin dato</p>'
      : `<p class="qgap"><b>${g >= 0 ? '+' : '−'}${nf(Math.abs(g), 1)} %</b><span> de brecha<span class="sr-only"> (${g >= 0 ? 'más caro' : 'más barato'} que el oficial minorista del BCRA)</span></span></p>`;
    return `<li class="qcard"><h3>${esc(q.label)}</h3>
      <p class="qval"><b class="nowrap">${money(q.venta)}</b><span>venta</span></p>
      <p class="qsub">Compra <b class="nowrap">${money(q.compra)}</b></p>${gap}
      <p class="qtime">Actualizado ${fmtStamp(q.fecha)} (hora argentina)</p></li>`;
  }).join('');
  const refTxt = ref ? `<p class="qref">Brecha contra el oficial minorista del BCRA (dato del ${dmy(ref.date)}): <b class="nowrap">${money(ref.value)}</b>. Se calcula sobre la cotización de venta de cada dólar.</p>`
    : '<p class="qref">No hay dato del oficial minorista del BCRA para calcular la brecha.</p>';
  return `<ul class="qgrid">${cards}</ul>${refTxt}<p class="qnote">El dólar tarjeta es el oficial con impuestos y percepciones: su brecha refleja esos recargos, no una cotización libre.</p>`;
}
