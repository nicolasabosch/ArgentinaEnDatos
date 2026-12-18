# ArgentinaEnDatos — brief de rediseño

El usuario vio la v1 y dijo que **es horrible**. Diagnóstico: parece una plantilla genérica (fondo beige, tarjetas blancas idénticas, todas las líneas del mismo azul), los números no dicen si subieron o bajaron, los mini gráficos no tienen escala ni fechas, y la estructura (Inicio / Catálogo / Acerca de) es plana.

El usuario eligió: **"Moderno con identidad"**: limpio y claro, pero con personalidad argentina, apto para público general. Le molesta: **se ve genérico, gráficos pobres, estructura/navegación**.

Mantener toda la capa de datos (`scripts/fetch-data.mjs`, `data/catalog.json`, `public/data/*.json`): el rediseño es de presentación, estructura y gráficos. Se pueden agregar campos al catálogo.

## 1. Identidad visual

- **Paleta base:** blanco y un celeste argentino como color de marca (partir de `#74ACDF`; derivar tonos más oscuros para texto/links que cumplan contraste AA). Acento cálido "sol de mayo" (`#F6B40E` aprox.) usado **con moderación** (destacados, un detalle del logo), nunca para texto sobre blanco.
- **Color por tema** (para chip, borde/acento de tarjeta y línea del gráfico), validados con la skill `dataviz` para que sean distinguibles y accesibles en claro y oscuro:
  Precios · Actividad · Dólar y BCRA · Comercio exterior · Trabajo e ingresos · Estado y finanzas.
- **Tipografía con carácter**, autoalojada con `@fontsource` (no CDN de Google): una display/grotesca con personalidad para títulos y números grandes (sugerencia: *Bricolage Grotesque* o *Space Grotesk*) + una sans muy legible para texto (*Inter*). Números con `font-variant-numeric: tabular-nums`.
- **Logo:** wordmark "Argentina en Datos" con un pequeño elemento gráfico propio (p. ej. un sol estilizado o barras de gráfico en celeste/dorado), SVG. Que no sea texto plano.
- **Íconos por tema** (SVG inline simple, coherentes entre sí, ej. Lucide o hechos a mano). Nada de emojis.
- Modo claro y oscuro, ambos cuidados (en la v1 el claro no se había revisado).

## 2. Estructura y navegación (nueva)

- **Header:** logo + navegación por **tema** (Precios, Actividad, Dólar y BCRA, Comercio, Trabajo, Estado) + "Todos los datos" + "Acerca". En mobile: menú desplegable accesible.
- **Inicio:**
  1. Hero corto y útil: "La economía argentina, hoy" + una línea de contexto + fecha del dato más reciente. Sin párrafos largos.
  2. **Indicador estrella** grande (IPC interanual): número enorme, variación vs mes anterior, y un gráfico real (con ejes, fechas y anotaciones, ver §4), no una sparkline.
  3. **Grilla tipo bento** con tarjetas de **tamaños distintos** (no 6 iguales): EMAE, tipo de cambio, desempleo, reservas, saldo comercial, haber mínimo, BADLAR, etc.
  4. Bloques por tema con acceso a cada página de tema.
  5. Franja final: qué es el sitio, fuente, licencia (breve).
- **Páginas de tema** nuevas: `/tema/<slug>`: intro de 1–2 líneas, tarjetas de todos los indicadores del tema.
- **"Todos los datos"** (reemplaza al catálogo): lista filtrable por tema y buscable por texto, con frecuencia y último dato.
- **Página de detalle** (rediseñada):
  - Título + chip de tema + "último dato: …".
  - Fila de cifras clave: último valor, variación vs período anterior, variación interanual (si aplica), máximo y mínimo del rango con fecha.
  - Gráfico grande (§4).
  - **"¿Qué es?"** y **"¿Cómo leerlo?"**: 2–4 líneas cada uno en lenguaje simple (agregar campos `whatIs` y `howToRead` al catálogo). Contenido factual y prudente; si no estás seguro, menos texto.
  - **Indicadores relacionados** (mismo tema).
  - Descargas y atribución (mantener: organismo, link, licencia, fecha).
- **Breadcrumbs** en tema y detalle.

## 3. Tarjetas de indicador

Cada tarjeta debe "contar" el dato:
- Nombre corto + ícono/chip de tema.
- Valor grande con unidad compacta (ej. `$ 435.749`, `1.514 $/USD`, `7,9 %`, `US$ 41.200 M`). **Nunca** que el valor se parta en dos líneas: formatos compactos y `white-space: nowrap`.
- **Variación** vs período anterior con flecha y texto ("▼ 0,4 pp vs sep"). Ojo con el color: subir no siempre es malo ni bueno (inflación baja = bueno; reservas bajan = malo). Usar un campo `goodDirection: "up" | "down" | "neutral"` en el catálogo; si es `neutral` o hay duda, color neutro.
- Sparkline **con contexto**: rango de fechas debajo (ej. "2017 – 2026") y punto marcado en el último valor.
- Toda la tarjeta clickeable, con foco visible.

## 4. Gráficos

Cargar `dataviz` antes de tocar gráficos. Requisitos:
- Ejes con fechas legibles y valores con unidad; grilla sutil.
- **Tooltip con crosshair** al pasar el mouse/tocar (fecha + valor + unidad de cada serie).
- Botones de rango (1A, 5A, 10A, Todo) en lugar de los inputs de fecha nativos como control principal (los inputs pueden quedar como avanzado).
- Color del tema del indicador; si hay varias series, paleta validada.
- Relleno de área suave en series únicas; línea más gruesa en el último tramo o punto final destacado con su valor.
- **Anotaciones de eventos** (línea vertical punteada + etiqueta corta) configurables por dataset en el catálogo (`annotations: [{ "date": "YYYY-MM-DD", "label": "..." }]`). Usar **sólo** estos eventos, que son hechos verificables, y sólo donde el rango de la serie los incluya:
  - 2002-01: Fin de la convertibilidad
  - 2018-05: Crisis cambiaria
  - 2020-03: Pandemia (ASPO)
  - 2023-12: Devaluación oficial
  - 2025-04: Bandas cambiarias
  No agregar otros eventos. Cada indicador lleva sólo los que tienen relación directa con él (por ejemplo, la pandemia en actividad y empleo; la devaluación y las bandas en dólar y precios), no los cinco en todos.
- Cada serie muestra el valor del primer punto (punto hueco) y del último (punto lleno) del tramo elegido.
- Barras para categóricos.
- Accesible: `role="img"` + descripción textual, tabla alternativa "Ver como tabla".

## 5. Contenido a limpiar

- El dataset de prueba (`prueba-superficie-provincias`) **no debe aparecer en el sitio público**: agregar `"hidden": true` en el catálogo (dejar el archivo y la entrada, para seguir probando la carga manual) y respetarlo en todas las listas, rutas y sitemap.
- `pobreza-gba` (termina en 2003) e `indice-salarios` (termina en 2016): no mostrarlos en el inicio ni en temas; agruparlos en una sección "Series históricas" al final de "Todos los datos", con aviso claro.
- Quitar notas técnicas del texto público (ej. "El recurso se llama «trimestrales» pero sus filas son mensuales" → mover a un comentario en el catálogo o al README).

## 6. Calidad y verificación

- Cargar antes de codear: `dataviz`, `modern-web-guidance:modern-web-guidance`, `web-design-skills:web-design-engineer` (si están disponibles).
- Responsive real: probar 375 px, 768 px y escritorio.
- Revisar **modo claro y oscuro** (usar `resize_window` con `colorScheme`).
- Sin errores en consola; `astro build` sin errores.
- Lighthouse-ish: imágenes/SVG livianos, fuentes con `font-display: swap`, sin JS innecesario en páginas que no lo necesitan.
- Al terminar, guardar capturas (inicio desktop claro, inicio mobile, una página de tema, una de detalle con tooltip y anotaciones visibles, modo oscuro) en `docs/screenshots/` para que el revisor las vea.
- Commit local con trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Sin push, sin deploy.
