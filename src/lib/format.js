// Formato en español (es-AR). Compartido entre build (servidor) y navegador.
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const FREQ_LABEL = { daily: 'Diaria', weekly: 'Semanal', monthly: 'Mensual', quarterly: 'Trimestral', semiannual: 'Semestral', annual: 'Anual', irregular: 'Irregular', census: 'Censal (cada 10 años)' };
export const mesLargo = (m) => MESES_LARGO[m - 1];

export function fmtDate(iso, freq) {
  if (!iso) return '—';
  const y = iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10);
  if (freq === 'annual' || freq === 'census') return y;
  if (freq === 'quarterly') return `T${Math.floor((m - 1) / 3) + 1} ${y}`;
  // semestral: la fecha del dato es el mes siguiente al cierre del semestre (ene = 2.º semestre del año anterior, jul = 1.º); otras fechas semestrales (p. ej. EPH puntual) se muestran por mes
  if (freq === 'semiannual' && (m === 1 || m === 7)) return m <= 6 ? `2S ${+y - 1}` : `1S ${y}`;
  if (freq === 'daily' || freq === 'weekly') return `${d} ${MESES[m - 1]} ${y}`;
  return `${MESES[m - 1]} ${y}`;
}

// Etiqueta corta del período anterior ("sep", "T1", "2024") para "vs sep".
export function fmtPeriodShort(iso, freq) {
  const y = iso.slice(0, 4), m = +iso.slice(5, 7);
  if (freq === 'annual') return y;
  if (freq === 'quarterly') return `T${Math.floor((m - 1) / 3) + 1}`;
  if (freq === 'semiannual' && (m === 1 || m === 7)) return m <= 6 ? '2S' : '1S';
  return MESES[m - 1];
}

const nf = (x, max, min = 0) => x.toLocaleString('es-AR', { maximumFractionDigits: max, minimumFractionDigits: min });
const adaptive = (a) => (a >= 1000 ? 0 : a >= 100 ? 1 : 2);

// Devuelve las partes del valor compacto: pre (signo + moneda), num, mag (magnitud: M, mil M, bill.), tail (unidad).
// La tarjeta las muestra con white-space: nowrap; el eje usa sólo num + mag.
export function fmtParts(v, unit = '', precise = false) {
  if (v == null || Number.isNaN(v)) return { pre: '', num: '—', mag: '', tail: '' };
  const neg = v < 0 ? '−' : '', a = Math.abs(v), u = unit.toLowerCase();
  if (unit === '%') return { pre: neg, num: nf(a, precise ? 2 : 1), mag: '', tail: ' %' };
  // población: compacta en millones (45,6 M); exacta en tooltips y tablas
  if (u === 'personas') return a >= 1e6 && !precise ? { pre: neg, num: nf(a / 1e6, 1), mag: ' M', tail: '' } : { pre: neg, num: nf(a, 0), mag: '', tail: '' };
  if (u === 'pesos por usd') return { pre: neg, num: nf(a, precise ? 2 : adaptive(a)), mag: '', tail: ' $/USD', axisTail: '' };
  if (u === 'millones usd') {
    if (a >= 1e6) return { pre: neg + 'US$ ', num: nf(a / 1e6, 1), mag: ' bill.', tail: '' };
    if (a >= 1e5 && !precise) return { pre: neg + 'US$ ', num: nf(a / 1e3, 0), mag: ' mil M', tail: '' };
    return { pre: neg + 'US$ ', num: nf(a, 0), mag: ' M', tail: '' };
  }
  if (u === 'millones de pesos') {
    if (a >= 1e6) return { pre: neg + '$ ', num: nf(a / 1e6, precise ? 2 : 1), mag: ' bill.', tail: '' };
    return { pre: neg + '$ ', num: nf(a, 0), mag: ' M', tail: '' };
  }
  if (u === 'pesos corrientes') return { pre: neg + '$ ', num: nf(a, 0), mag: '', tail: '' };
  if (u === 'usd por habitante') return { pre: neg + 'US$ ', num: nf(a, 0), mag: '', tail: '' };
  if (u.startsWith('índice')) return { pre: neg, num: nf(a, a >= 100 ? 1 : 2), mag: '', tail: '' };
  return { pre: neg, num: nf(a, adaptive(a)), mag: '', tail: unit ? ' ' + unit : '' };
}

export const fmtValue = (v, unit, precise) => { const p = fmtParts(v, unit, precise); return p.pre + p.num + p.mag + p.tail; };
export const fmtAxis = (v, unit) => { const p = fmtParts(v, unit); return p.pre.replace(/(US)?\$ /, '') + p.num + p.mag + (unit === '%' ? ' %' : ''); };

// Nombre largo de la unidad, para ejes y tablas.
export function unitLabel(unit) {
  const u = unit.toLowerCase();
  if (u === 'millones usd') return 'millones de dólares';
  if (u === 'usd por habitante') return 'dólares por habitante';
  if (u === 'pesos por usd') return 'pesos por dólar';
  return unit;
}

export function fmtDelta(change) {
  if (!change) return null;
  const { kind, delta } = change;
  const r = Math.abs(delta) < 0.05 ? 0 : Math.abs(delta);
  const dir = r === 0 ? 'flat' : delta > 0 ? 'up' : 'down';
  if (kind === 'abs') return { dir, text: fmtValue(r, change.unit) };
  return { dir, text: `${nf(r, r >= 100 ? 0 : 1)}${kind === 'pp' ? ' pp' : ' %'}` };
}

// Escala del eje Y: formateador de ticks + rótulo de unidad coherentes entre sí (evita "M" sobre "millones").
export function axisSpec(unit, maxAbs) {
  const u = unit.toLowerCase();
  if (u === 'millones usd') return maxAbs >= 1e6 ? { f: (v) => nf(v / 1e6, 1), label: 'billones de dólares' } : { f: (v) => nf(v, 0), label: 'millones de dólares' };
  if (u === 'millones de pesos') return maxAbs >= 1e6 ? { f: (v) => nf(v / 1e6, 1), label: 'billones de pesos' } : { f: (v) => nf(v, 0), label: 'millones de pesos' };
  if (unit === '%') return { f: (v) => nf(v, Number.isInteger(v) ? 0 : 1) + ' %', label: '' };
  return { f: (v) => fmtAxis(v, unit), label: unitLabel(unit) };
}
