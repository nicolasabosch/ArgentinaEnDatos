// Formato en español (es-AR). Compartido entre build (servidor) y navegador.
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const FREQ_LABEL = { daily: 'Diaria', weekly: 'Semanal', monthly: 'Mensual', quarterly: 'Trimestral', semiannual: 'Semestral', annual: 'Anual', irregular: 'Irregular' };

export function fmtDate(iso, freq) {
  if (!iso) return '—';
  const y = iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10);
  if (freq === 'annual') return y;
  if (freq === 'quarterly') return `T${Math.floor((m - 1) / 3) + 1} ${y}`;
  if (freq === 'daily' || freq === 'weekly') return `${d} ${MESES[m - 1]} ${y}`;
  return `${MESES[m - 1]} ${y}`;
}

export function fmtNum(v, unit = '') {
  if (v == null || Number.isNaN(v)) return '—';
  const a = Math.abs(v), u = unit.toLowerCase(), already = u.includes('millones');
  const nf = (x, max) => x.toLocaleString('es-AR', { maximumFractionDigits: max });
  if (unit === '%') return nf(v, 1) + ' %';
  if (!already && a >= 1e12) return nf(v / 1e12, 1) + ' billones';
  if (!already && a >= 1e9) return nf(v / 1e6, 0) + ' millones';
  if (!already && a >= 1e7) return nf(v / 1e6, 1) + ' millones';
  if (a >= 1e5) return nf(v, 0);
  if (a >= 1000) return nf(v, 0);
  if (a >= 100) return nf(v, 1);
  return nf(v, 2);
}

export const fmtVal = (v, unit) => { const n = fmtNum(v, unit); return v == null || unit === '%' || !unit || unit.startsWith('índice') ? n : `${n} ${unit}`; };
