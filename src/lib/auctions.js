// Licitaciones del Tesoro: rótulos y cifras para la página. Los montos vienen en MILLONES de pesos (ver scripts/sources/licitaciones.mjs).
export const TYPE_LABEL = {
  lecap: 'Lecap (letras capitalizables en pesos)', boncap: 'Boncap (bonos capitalizables en pesos)', tamar: 'Bonos TAMAR (tasa de bancos)', cer: 'Bonos CER (ajustan por inflación)',
  dolar_linked: 'Dólar linked (atados al dólar oficial)', dual: 'Bonos duales', hard_dollar: 'Hard dollar (en dólares)', otros: 'Otros',
};
export const typeLabel = (t) => TYPE_LABEL[t] ?? t.replace(/_/g, ' ');
export const num = (x) => (x != null && Number.isFinite(Number(x)) ? Number(x) : null);
export const dmyShort = (iso) => iso.slice(0, 10).split('-').reverse().join('/');
