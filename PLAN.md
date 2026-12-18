# ArgentinaEnDatos — plan de implementación

Sitio público para visualizar datos abiertos del gobierno argentino (datos.gob.ar) y datos cargados manualmente. Todo el texto del sitio en **español**.

## 1. Arquitectura

- **Snapshots, no fetch en el navegador.** Un script `scripts/fetch-data.mjs` (Node 24, ESM, sin dependencias externas si es posible) lee `data/catalog.json`, descarga cada CSV de datos.gob.ar, normaliza y escribe `public/data/<id>.json` + metadata. El sitio sólo lee esos JSON locales. Motivos: evita CORS y caídas de upstream.
- **Stack: Astro** (estático). Genera una página por dataset a partir del catálogo. Elegido, no comparar alternativas.
- **Una sola fuente de verdad: `data/catalog.json`.** Agregar un dataset = agregar una entrada, sin tocar código.
- **Datos manuales:** archivos en `data/manual/*.csv` que pasan por el mismo normalizador. Un dataset manual puede ser `timeseries` o `categorical` (no asumir serie temporal).

### Esquema de una entrada de `catalog.json`

```json
{
  "id": "exportaciones-anual",
  "title": "Exportaciones por rubro (anual)",
  "description": "Exportaciones FOB por rubro, valores anuales.",
  "category": "Economía",
  "kind": "timeseries",
  "source": "datosgobar",
  "url": "https://infra.datos.gob.ar/catalog/sspm/dataset/75/distribution/75.1/download/exportaciones-anual.csv",
  "datasetPage": "https://datos.gob.ar/dataset/exportaciones-fob-por-rubro",
  "sourceOrg": "Ministerio de Economía",
  "license": "CC BY 4.0",
  "dateColumn": "indice_tiempo",
  "series": [
    { "column": "ica_exportaciones_total_general", "label": "Total general", "unit": "millones USD" }
  ],
  "chart": "line",
  "frequency": "auto"
}
```

Para `source: "manual"` el campo `url` se reemplaza por `file` (ej. `data/manual/mi-dato.csv`). Para `kind: "categorical"` se usa `labelColumn` + `valueColumn` y `chart: "bar"` o `"table"`.

## 2. Reglas del normalizador (importante)

- Celdas vacías → `null`. **Nunca** `0`. (Ej.: `poblacion-empleada...trimestrales` tiene vacías al inicio para GBA/Córdoba/etc.)
- `indice_tiempo` = primer día del período. Formatear etiquetas según frecuencia real.
- **No confiar en el nombre del recurso.** El recurso `51.3` dice "mensuales" pero la URL dice `trimestrales`; sus filas son mensuales. Inferir frecuencia por la diferencia entre fechas.
- Leer y escribir **UTF-8 explícito**. En esta máquina la consola mostró tildes rotas; asegurar que no llegue al JSON.
- El archivo de exportaciones tiene decenas de columnas (`ica_exportaciones_*`). Elegir en el catálogo un set chico de categorías principales, no graficar todo.
- Usar `process.stdout` de forma limpia; el script debe fallar con código ≠ 0 si una descarga falla.

## 3. Atribución (obligatoria)

Los datasets son **CC BY 4.0**: cada gráfico debe mostrar organismo fuente, link a la página del dataset, licencia y fecha de última actualización (`metadata_modified` de CKAN, o la fecha de descarga si no hay).

## 4. Datasets confirmados para v1

Todas las URLs de CSV devolvieron 200 y tienen columna `indice_tiempo` salvo indicación.

| id sugerido | Tema | URL CSV | Columnas relevantes |
|---|---|---|---|
| exportaciones-anual | Economía | https://infra.datos.gob.ar/catalog/sspm/dataset/75/distribution/75.1/download/exportaciones-anual.csv | `ica_exportaciones_total_general`, `ica_exportaciones_total_productos_primarios` (+ elegir 3–5 más) |
| exportaciones-mensual | Economía | https://infra.datos.gob.ar/catalog/sspm/dataset/75/distribution/75.3/download/exportaciones-mensual.csv | idem |
| expectativas-inflacion | Inflación | https://infra.datos.gob.ar/catalog/sspm/dataset/431/distribution/431.1/download/expectativas-inflacion-a-doce-mes.csv | `expectativa_inflacion_mediana`, `expectativa_inflacion_promedio` (mensual, desde 2006-08) |
| empleo-aglomerados-mensual | Empleo | https://infra.datos.gob.ar/catalog/sspm/dataset/51/distribution/51.3/download/poblacion-empleada-total-por-aglomerado-urbano-encuesta-indicadores-laborales-trimestrales.csv | `indice_gran_buenos_aires`, `indice_gran_cordoba`, `indice_gran_rosario`, `indice_gran_mendoza` (son índices, base ~100; desde 1995-12) |
| empleo-aglomerados-anual | Empleo | https://infra.datos.gob.ar/catalog/sspm/dataset/51/distribution/51.1/download/poblacion-empleada-total-por-aglomerado-urbano-encuesta-indicadores-laborales-anual.csv | idem |
| pobreza-gba | Pobreza | https://infra.datos.gob.ar/catalog/sspm/dataset/60/distribution/60.1/download/hogares-por-debajo-linea-pobreza-e-indigencia-eph-puntual.csv | revisar columnas al descargar (aglomerado GBA) |
| indice-salarios | Salarios | buscar en CKAN `indice-de-salarios-base-2012` (tiene 2 CSV) | revisar columnas |
| pib-usd | Economía | buscar en CKAN `producto-interno-bruto-en-dolares-producto-interno-bruto-per-capita-y-poblacion` (2 CSV) | revisar columnas |

**Inferencia de URL:** `https://infra.datos.gob.ar/catalog/sspm/dataset/<N>/distribution/<N>.<k>/download/<nombre>.csv`. Para cualquier otro dataset, obtener las URLs con:
`https://datos.gob.ar/api/3/action/package_show?id=<name>` → campo `resources[].url` con `format == "CSV"`.

**Búsqueda CKAN:** `https://datos.gob.ar/api/3/action/package_search?q=<texto>&rows=10` (parámetro `fl` NO funciona, devuelve todo). Responde JSON UTF-8.

## 5. API de series de tiempo (RESUELTO: IPC y más indicadores económicos)

La API `https://apis.datos.gob.ar/series/api/` funciona y tiene datos hasta 2026. Es una **segunda fuente** además de los CSV de CKAN: agregar `source: "seriesapi"` al catálogo con un campo `ids` (lista de IDs de serie).

- Datos: `https://apis.datos.gob.ar/series/api/series/?ids=<id1>,<id2>&format=csv` (devuelve `indice_tiempo` + una columna por serie).
- Metadata (unidad, fechas, organismo): mismo endpoint con `&metadata=only&format=json` → `meta[1..].field` y `.dataset`.
- Búsqueda: `.../series/api/search/?q=<texto>&limit=5` (ruidosa; mejor usar los IDs verificados abajo).
- **No usar** `:percent_change` / `:percent_change_a_year_ago` ni `last=` de la API: con `last=` las variaciones devolvieron fechas desfasadas. **Descargar la serie completa y calcular las variaciones (mensual e interanual) en el normalizador.**

### Indicadores económicos verificados (v1)

Todos devolvieron metadata y datos. "Hasta" = último dato visto al investigar.

| id sugerido | Indicador | ID de serie | Unidad | Frecuencia | Hasta | Organismo |
|---|---|---|---|---|---|---|
| ipc | IPC nivel general nacional (base dic 2016) | `148.3_INIVELNAL_DICI_M_26` | índice | mensual | 2026-10 | INDEC |
| emae | EMAE original, base 2004 | `143.3_NO_PR_2004_A_21` | índice 2004=100 | mensual | 2026-08 | INDEC |
| emae-desest | EMAE desestacionalizado | `143.3_NO_PR_2004_A_31` | índice 2004=100 | mensual | 2026-08 | INDEC |
| tipo-cambio | Tipo de cambio de valuación (oficial) | `92.2_TIPO_CAMBIION_0_0_21_24` | pesos por USD | diaria | 2026-09 | BCRA |
| reservas | Reservas internacionales BCRA | `174.1_RRVAS_IDOS_0_0_36` | millones USD | variable | 2026-04 | BCRA |
| desempleo | Tasa de desempleo total (EPH continua) | `45.2_ECTDT_0_T_33` | % (viene como fracción, ej. 0.079) | trimestral | 2026-04 | INDEC |
| recaudacion | Recaudación tributaria total | `172.3_TL_RECAION_M_0_0_17` | millones de pesos | mensual | 2026-10 | Sec. Hacienda |
| haber-minimo | Haber mínimo jubilatorio | `58.1_MP_0_M_13` | pesos corrientes | mensual | 2026-10 | ANSES |
| saldo-comercial | Saldo comercial | `74.3_ISC_0_M_19` | millones USD | mensual | 2026-08 | INDEC |
| importaciones | Importaciones totales (USD FOB) | `78.3_IIT_0_A_25` | USD FOB | mensual | 2026-08 | INDEC |
| pib-trimestral | PIB a precios constantes 2004 | `9.2_PP2_2004_T_16` | millones de pesos | trimestral | 2026-04 | INDEC |
| badlar | Tasa BADLAR | `89.1_TIB_0_0_20` | % | mensual | 2026-08 | BCRA |
| base-monetaria | Saldo de la base monetaria | `331.1_SALDO_BASERIA__15` | (confirmar unidad) | mensual | 2026-05 | BCRA |

**Comentarios por indicador:**
- **IPC:** mostrar nivel, variación mensual e interanual (calculadas). Es el indicador estrella del sitio.
- **Tipo de cambio:** es el de *valuación oficial* del BCRA, **no** el dólar blue ni el MEP. Decirlo en pantalla. Serie diaria: agregar a mensual para el gráfico principal y permitir ver diario.
- **Desempleo:** la API devuelve fracciones (0.079); mostrar como 7,9 %.
- **Reservas / base monetaria:** el último dato es anterior al resto (2026-04 / 2026-05); mostrar la fecha del último dato, no la de hoy.
- **Haber mínimo:** en pesos corrientes; aclarar que no está ajustado por inflación (ofrecer, opcional, versión deflactada con el IPC).

### Cosas que NO se incluyen (verificado, y por qué)

- **Dólar blue / MEP / CCL:** no aparecen en la API de series. No inventar ni scrapear otras fuentes.
- **Merval:** la serie termina en abril de 2024.
- **Riesgo país:** no se encontró serie.
- **Canasta básica / pobreza nacional:** canasta básica total regional llega a 2025-12 y la nacional a 2025-02 (desactualizadas); pobreza sólo para GBA (CKAN). Dejar como "posible v2".
- **Resultado fiscal y deuda pública:** las series encontradas son históricas cortas (hasta 2023 o menos); no incluir hasta encontrar una serie vigente.

Si algún ID falla o devuelve vacío al implementar, documentarlo en el README y seguir con el resto.

## 6. Páginas v1 (en español)

- **Inicio:** 4–6 indicadores destacados (cada uno con mini gráfico + último valor + fecha).
- **Catálogo:** datasets agrupados por categoría.
- **Detalle por dataset:** selector de rango de fechas, toggles de series, botones "Descargar CSV" y "Descargar JSON", bloque de atribución (sección 3).
- **Acerca de:** qué es, de dónde salen los datos, licencia, cómo agregar datos manuales.
- **No incluir** en v1: búsqueda en vivo de todo el catálogo de datos.gob.ar.

## 7. Gráficos

Skills a cargar antes de escribir código (si están disponibles en tu sesión):
- **`dataviz`**: obligatoria antes de cualquier gráfico.
- **`modern-web-guidance:modern-web-guidance`**: antes de escribir HTML/CSS/JS del lado del cliente.
- **`web-design-skills:web-design-engineer`**: para el diseño visual de las páginas y la QA en el navegador.

Si alguna no está disponible, seguí sin ella y mencionalo en el reporte. Chart.js o similar; un solo gráfico por dataset en la página de detalle, líneas para series temporales y barras para categóricos. Accesible: colores con buen contraste, leyenda clara, tooltips con fecha y unidad.

## 8. Verificación obligatoria (antes de reportar "listo")

1. Correr `node scripts/fetch-data.mjs` → cada entrada del catálogo produce un JSON no vacío. Reportar cuántas filas tiene cada uno.
2. Levantar el sitio con `preview_start` (crear `.claude/launch.json` si hace falta; no usar Bash para el server).
3. Abrir: inicio, catálogo y **cada página de detalle**. Revisar consola en busca de errores.
4. Revisar una página en ancho mobile.
5. Agregar **un CSV manual de prueba** en `data/manual/` y verificar que aparece en el sitio tras re-correr el script.
6. Reportar explícitamente qué quedó sin verificar.

## 9. Límites / no hacer sin permiso

- `git init` y commits locales: OK.
- **No** hacer push, **no** deploy a Vercel, **no** crear jobs programados de actualización sin confirmación del usuario. Mencionarlos como próximos pasos.
- Atribución de commits: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## 10. Entregables

- Proyecto funcionando en `D:\Proyectos\ArgentinaEnDatos`.
- `README.md` con: cómo correr, cómo agregar un dataset en `catalog.json`, cómo agregar un CSV manual, cómo actualizar datos.
- Lista de lo que quedó pendiente o no verificado.
