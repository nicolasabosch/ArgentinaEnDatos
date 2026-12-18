// Temas del sitio: orden, textos e íconos. El color de cada tema son variables CSS (--t-<slug>) definidas en global.css
// (paleta validada con la skill dataviz: pares adyacentes en el orden de navegación, claro y oscuro).
export const TOPICS = [
  { slug: 'precios', name: 'Precios', nav: 'Precios', intro: 'Cuánto suben los precios y qué esperan los analistas.',
    icon: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.2"/>' },
  { slug: 'actividad', name: 'Actividad', nav: 'Actividad', intro: 'Cuánto produce la economía y cómo evoluciona.',
    icon: '<path d="M22 12h-4l-3 8-6-16-3 8H2"/>' },
  { slug: 'dolar', name: 'Dólar y BCRA', nav: 'Dólar y BCRA', intro: 'Tipo de cambio oficial, reservas, base monetaria y tasas.',
    icon: '<circle cx="12" cy="12" r="9.5"/><path d="M15 9.2c0-1.2-1.3-2.2-3-2.2s-3 .9-3 2.2 1.3 2 3 2.3 3 1 3 2.3-1.3 2.2-3 2.2-3-1-3-2.2M12 5v2m0 10v2"/>' },
  { slug: 'comercio', name: 'Comercio exterior', nav: 'Comercio', intro: 'Qué exporta e importa el país, y el saldo entre ambos.',
    icon: '<path d="M7 4 3 8l4 4M3 8h15M17 20l4-4-4-4M21 16H6"/>' },
  { slug: 'trabajo', name: 'Trabajo e ingresos', nav: 'Trabajo', intro: 'Empleo, desempleo, jubilaciones y salarios.',
    icon: '<rect x="2.5" y="7" width="19" height="13" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2.5 13h19"/>' },
  { slug: 'estado', name: 'Estado y finanzas', nav: 'Estado', intro: 'Recaudación y cuentas del sector público.',
    icon: '<path d="M3 21h18M5 21V10m4 11V10m6 11V10m4 11V10M12 3 3 8h18Z"/>' },
  { slug: 'poblacion', name: 'Población', nav: 'Población', intro: 'Cuántos somos y cómo estamos compuestos por edad y sexo, según los censos.',
    icon: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20v-1.5A4.5 4.5 0 0 1 7.5 14h3a4.5 4.5 0 0 1 4.5 4.5V20"/><path d="M16 4.4a3.2 3.2 0 0 1 0 6.2M18 14.3A4.5 4.5 0 0 1 21 18.5V20"/>' },
];
export const topicBySlug = Object.fromEntries(TOPICS.map((t) => [t.slug, t]));
