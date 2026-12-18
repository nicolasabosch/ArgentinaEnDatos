# ArgentinaEnDatos

Sitio en español (Astro, estático) que muestra datos abiertos del gobierno argentino (datos.gob.ar) y datos cargados a mano. `scripts/fetch-data.mjs` descarga, normaliza y guarda snapshots en `public/data/<id>.json`. Además, los indicadores de la **API de series** (`source: "seriesapi"`) y de la **API oficial del BCRA** (`source: "bcra"`) se **consultan en vivo desde el navegador** (ver «Datos en vivo»); el resto (CSV de CKAN y manuales) se muestran desde el snapshot.

## Cómo correrlo

```bash
npm install
npm run fetch-data   # descarga y normaliza todo el catálogo (sale con código 1 si algo falla)
npm run dev          # http://localhost:4321
npm run build        # sitio estático en dist/
```

Requiere Node 22+ (probado con Node 24). Si agregás o quitás datasets con el servidor de desarrollo corriendo, reiniciá el servidor (o guardá un archivo de `src/`) para que Astro regenere las rutas.

## Estructura

- `data/catalog.json`: única fuente de verdad. Una entrada = un dataset.
- `data/manual/*.csv`: datos cargados a mano.
- `scripts/fetch-data.mjs`: descarga y escritura de snapshots.
- `src/lib/normalize.js`: normalizador compartido entre el script (Node) y el navegador (datos en vivo). Sin dependencias de Node.
- `src/lib/stats.js`: cifras de los indicadores (último valor, variaciones, tarjetas, sparkline), compartidas entre build y navegador.
- `src/scripts/live.js`: consulta en vivo de la API de series y actualización de la página.
- `public/data/*.json`: snapshots generados (versionados para que el sitio funcione sin red).
- `src/`: páginas (Inicio, `/tema/<slug>`, `/datos` = Todos los datos, `/datos/<id>` detalle, Acerca). Gráficos en SVG propio (`src/scripts/linechart.js` + `detail.js`), sin librerías. Temas, íconos y orden en `src/lib/topics.js`; formato de valores/unidades en `src/lib/format.js`.

## Cómo agregar un dataset

Agregá una entrada a `data/catalog.json` y corré `npm run fetch-data`. Campos:

| Campo | Descripción |
|---|---|
| `id`, `title`, `description`, `category` | Identificador (URL: `/datos/<id>`), textos en español, tema del catálogo. |
| `kind` | `timeseries`, `categorical` o `pyramid` (pirámide poblacional de dos censos: usa `files` = `{"2010": ..., "2022": ...}` con JSON de filas `{ageGroup, female, male, total}`, `sources[]` y `censusDates`; no se consulta en vivo). |
| `source` | `datosgobar` (CSV de CKAN, usa `url`), `seriesapi` (API de series, usa `ids`), `bcra` (API de estadísticas monetarias del BCRA, usa `ids` numéricos de variable) o `manual` (usa `file`). |
| `datasetPage`, `sourceOrg`, `license` | Atribución. Para `datosgobar`, `datasetPage` debe terminar en el *name* del paquete CKAN: de ahí se toma `metadata_modified`. |
| `dateColumn` | Columna de fecha (por defecto `indice_tiempo`). |
| `series[]` | `{ column, label, unit, scale?, default?, derived? }`. `scale: 100` convierte fracciones a %. `derived: [{type:"yoy"\|"mom", label, unit, default}]` calcula variaciones interanual/mensual en el normalizador. |
| `ids` | Sólo `seriesapi` y `bcra`: IDs de serie (o de variable del BCRA); `series[].column` debe ser uno de esos IDs (mismo tipo: número en `bcra`). |
| `aggregate` | Para series diarias: `mean` (defecto) o `last`, usado para la vista mensual. |
| `labelColumn`, `valueColumn`, `valueLabel`, `unit` | Sólo `categorical`. |
| `chart` | `line` o `bar`. |
| `featured` | `true` para mostrarlo en Inicio. |
| `notes` | Aviso que se muestra en la página del dataset. |
| `topic` | `precios`, `actividad`, `dolar`, `comercio`, `trabajo`, `estado` o `poblacion`. |
| `shortTitle` | Nombre corto para tarjetas. |
| `goodDirection` | `up`, `down` o `neutral`: qué sentido de variación es "bueno" (colorea la tarjeta; `neutral` = gris). |
| `whatIs`, `howToRead` | Textos breves de "¿Qué es?" y "¿Cómo leerlo?". |
| `annotations` | `[{date,label}]`: eventos marcados en el gráfico (sólo los que caen en el rango visible). |
| `official`, `sourceNote` | `official: false` marca la fuente como **no oficial**: badge «Fuente no oficial» en tarjeta, detalle, listado y atribución (con `sourceNote`). Sin el campo = oficial. Hoy: `confianza-consumidor` (UTDT), `dolares-no-oficiales` (DolarAPI) y `licitaciones` (licitaciones.ar). |
| `hidden` | `true` lo oculta de listas, rutas y temas (ej.: dataset de prueba). |
| `historical` | `true`: serie discontinuada; va a "Series históricas" en `/datos`. |

**Unidades:** el formateador (`src/lib/format.js`) escala por el texto de `unit` (`millones USD`, `millones de pesos`, `pesos corrientes`, `pesos por USD`, `%`, `índice…`). La `unit` debe describir cómo vienen los valores crudos; una unidad no reconocida se muestra sin escalar.

Para encontrar URLs de CSV: `https://datos.gob.ar/api/3/action/package_show?id=<name>` → `resources[].url`.

## Cómo agregar un CSV manual

1. Guardá el CSV en UTF-8 en `data/manual/` (con encabezado; celdas vacías = sin dato).
2. Agregá una entrada con `"source": "manual"` y `"file": "data/manual/tu-archivo.csv"` (ver `prueba-superficie-provincias` en el catálogo). Para series de tiempo usá `kind: "timeseries"`, `dateColumn` y `series`; para categorías, `kind: "categorical"` con `labelColumn` y `valueColumn`.
3. `npm run fetch-data`.

## Datos en vivo

- **Qué se consulta en vivo:** los indicadores con `source: "seriesapi"` (IPC, EMAE, base monetaria, desempleo, recaudación, resultado primario y financiero, haber mínimo, saldo comercial, importaciones, PIB trimestral y pobreza) y con `source: "bcra"` (tipo de cambio oficial mayorista y minorista, reservas y BADLAR, de la API oficial del BCRA, `api.bcra.gob.ar/estadisticas/v4.0/monetarias/{idVariable}`). Ambas APIs responden con `Access-Control-Allow-Origin: *`.
- **Qué no:** los CSV de CKAN (`infra.datos.gob.ar`) y la API de CKAN no envían cabeceras CORS, así que exportaciones, empleo por aglomerado, PIB en USD, expectativas de inflación y las series históricas sólo se actualizan al correr `npm run fetch-data`. Los manuales (p. ej. indigencia), también.
- **Cómo funciona:** la página llega con los números del snapshot (build). En el navegador, `live.js` pide a la API **sólo el tramo final** de cada serie (desde el último dato del snapshot menos 24 meses, o 90 días en series diarias, para tomar revisiones), con `format=json&limit=1000&start_date=…` y sin transformaciones de la API (BCRA: una consulta por variable con `desde`/`hasta`/`limit=3000`/`offset`, unidas por fecha en `bcraTable`). Ese tramo reemplaza las filas del snapshot desde su primera fecha y se recalculan variaciones y vista mensual con el mismo normalizador del build (`src/lib/normalize.js`). Después se actualizan tarjetas, cifras, «Último dato», gráfico y descargas.
- **Una consulta por indicador (por variable, en el BCRA) y por página**, con caché de 15 minutos por pestaña (`sessionStorage`).
- **Si la API falla** (timeout de 8 s, error HTTP o sin datos nuevos), queda el snapshot y la página dice «Copia del dd/mm/aaaa (no se pudo consultar la API en vivo)».
- **Para probar el caso de falla:** en la consola del navegador, `localStorage.setItem('aed-api-base', 'https://host-inexistente.invalid/')` y recargar (redirige tanto la API de series como la del BCRA); para volver, `localStorage.removeItem('aed-api-base')`.
- Elementos que se actualizan: los marcados con `data-live="<id>"` y `data-live-kind` (`card`, `figs`, `star`, `last`, `row`, `status`) y `data-live-asof` («Último dato publicado»).

## Mercado (Data912)

`/mercado` queda fuera de los temas y del inicio (link en el menú utilitario y en el pie). Muestra acciones, CEDEARs, bonos y dólar MEP/CCL implícitos con datos de [Data912](https://data912.com) (`/live/{mep,ccl,arg_stocks,arg_cedears,arg_bonds}`, CORS `*`), **fuente privada y no oficial** (aviso fijo + badge). Se consulta sólo desde el navegador (`src/scripts/mercado.js`, lógica pura en `src/lib/mercado.js`), sin snapshot: timeout de 8 s, error por mercado (se conserva la última lectura buena) y refresco cada ~60 s sólo con la pestaña visible. Respeta `localStorage 'aed-api-base'` para probar la falla; `?refresh=<ms>` acorta el intervalo para pruebas.

## Cómo actualizar los datos

Volvé a correr `npm run fetch-data` y hacé commit de `public/data/`. Es necesario para los datasets que no son de la API de series, y conviene igual para los de la API: el snapshot es el respaldo si la API no responde y define desde dónde se pide el tramo en vivo. Esto se hace solo todos los días con la GitHub Action `.github/workflows/update-data.yml` (06:00 de Argentina, también se puede lanzar a mano desde la pestaña Actions). Corre `fetch-data`, compila como control y, si cambió `public/data/`, commitea como `github-actions[bot]` y hace push; Vercel redeploya con cada push.

Protección de los datos: si una fuente falla, devuelve vacío, trae menos filas que la copia guardada o un último dato más viejo, se conserva el JSON anterior (el sitio sigue mostrándolo), se guardan los demás y el script termina con código 1, así la corrida queda marcada como fallida en GitHub.

## Reglas del normalizador

- Celdas vacías o no numéricas → `null` (nunca `0`); se muestran como «sin dato».
- Lectura y escritura en UTF-8 explícito (se descarta el BOM de entrada).
- La frecuencia se infiere por la mediana de diferencias entre fechas, no por el nombre del recurso (ej.: el recurso 51.3 se llama «trimestrales» pero es mensual).
- IPC: la variación **mensual** es la publicada por el INDEC (`145.3_INGNACUAL_DICI_M_38`, fracción con `scale: 100`); la **interanual** se calcula acá a partir del índice del INDEC (`148.3_INIVELNAL_DICI_M_26`), porque el INDEC no expone una serie interanual en la API. No se usan las transformaciones de la API.
- Semestres: la fecha del dato es el mes siguiente al cierre del semestre (`YYYY-01-01` = 2.º semestre del año anterior, `YYYY-07-01` = 1.º semestre), como en la API de series de pobreza; se muestran como «2S 2025» / «1S 2026».
- Series diarias: se guardan diarias y además un agregado mensual (vista por defecto).
- Se recortan filas iniciales/finales donde todas las series elegidas son nulas.
- La API de series se pagina de a 1000 filas (en el script y en la consulta en vivo).

## Atribución

Cada página de dataset muestra organismo fuente, enlace al dataset, licencia, fecha de última actualización (`metadata_modified` de CKAN; para la API de series, la del BCRA y los datos manuales, la fecha de descarga, y se aclara en pantalla) y fecha del último dato. La licencia declarada de los datasets de datos.gob.ar es CC BY 4.0.

## Observaciones sobre los datos (al 2026-12-18)

- `exportaciones-mensual`: la columna de combustibles se llama `ica_total_combustibles_energia` (en el anual es `total_combustibles_energia`).
- `pobreza-gba`: la serie termina en 2003 (EPH puntual, discontinuada); no es un indicador vigente.
- `indice-salarios`: el CSV mensual de base 2012 termina en 2016-12; para las columnas de sector no registrado, que terminan antes, hay huecos. No es un indicador vigente. Se usan las columnas «mod_decreto».
- `pib-usd`: el recurso 9.1 corresponde a «PIB a precios corrientes, valores anuales, base 2004» e incluye `pib_dolares_precios_corrientes` y `pib_per_capita_dolares_corrientes`; se usaron esas dos.
- `expectativas-inflacion` termina en 2026-01 y `base-monetaria` en 2026-05 (se muestra la fecha del último dato, no la de hoy). `reservas`, `tipo-cambio` y `badlar` vienen de la API del BCRA y llegan hasta diciembre de 2026.
- `indigencia` es una carga manual de dos semestres (2S 2025: 6,3 %; 1S 2026: 7,5 %, provisorio) del informe técnico del INDEC de septiembre de 2026; el INDEC no tiene una serie de indigencia vigente en su API de series.
- `pobreza` (`64.2_POBLACION_NUA_0_0_34_74`) es la EPH continua, total de 31 aglomerados urbanos, semestral desde 2003.
- `resultado-primario` y `resultado-financiero` (Secretaría de Hacienda, IMIG, base caja) terminan en 2026-09.
- La licencia de la API del BCRA no figura en la fuente; se muestra «No informada por la fuente».
- Las unidades de `exportaciones-*` («millones USD») y de `base-monetaria` («millones de pesos», según metadata de la API) provienen del catálogo/metadata; para exportaciones no se verificó la unidad contra el diccionario de la fuente.
- El tipo de cambio es el oficial publicado por el BCRA (mayorista de referencia A3500 y minorista promedio vendedor), no dólar blue/MEP/CCL. El minorista empieza en 2010; el mayorista, en 2002.
- Fuera de alcance (ver `PLAN.md`): dólar blue/MEP, Merval, riesgo país, canasta básica y deuda.

## Pendiente / no verificado

- La actualización diaria depende de que la Action tenga permiso de escritura en el repo y de que Vercel esté conectado al repo.
- Versión deflactada del haber mínimo con el IPC (opcional en el plan): no implementada.
- Se revisó el sitio en el navegador integrado (escritorio y un ancho mobile de 375 px en una página); no se probó en otros navegadores ni con lector de pantalla.
- El modo claro se implementó con CSS pero no se inspeccionó visualmente (el navegador de prueba usa modo oscuro). Los colores de series no se pasaron por `validate_palette.js`; se usan los slots de la paleta de referencia del skill `dataviz`.

## Notas técnicas de datos

- El recurso del INDEC de empleo por aglomerado se llama «trimestrales» pero sus filas son mensuales.
- `importaciones` (78.3_IIT_0_A_25) viene en millones de USD (FOB), no en dólares.

## Fuentes no oficiales (kinds `quotes` y `auctions`)

- **`dolares-no-oficiales`** (`kind: "quotes"`, `source: "dolarapi"`): cotizaciones del momento (blue, MEP, CCL, tarjeta) de `dolarapi.com/v1/dolares`, sin historia. Nunca se usa la cotización «oficial» de DolarAPI: la brecha se calcula contra el minorista del BCRA (variable 4 del dataset `tipo-cambio`). `fetch-data` guarda un snapshot diario de respaldo; el navegador consulta en vivo (timeout 8 s, caché de 5 min en `sessionStorage`, respeta `aed-api-base`) y si falla muestra «Copia del dd/mm/aaaa». Lógica compartida en `src/lib/quotes.js`.
- **`licitaciones`** (`kind: "auctions"`, `source: "licitaciones"`): scraping de `licitaciones.ar` en `scripts/sources/licitaciones.mjs` (sólo Node; no se consulta en vivo). Montos en **millones de pesos**. Si el scraping falla o no trae licitaciones se conserva el snapshot anterior; si no hay ninguno se siembra con `data/manual/licitaciones-respaldo.json` (`isFallback: true`).
