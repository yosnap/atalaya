# Fase 10 · Rastreador: Enlaces e Imágenes y cierre de la 0.30.0

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- `/rastreador/enlaces`: columnas Objetivo (dominio, ruta y etiqueta Interno o Externo), Estado, Uso, **Páginas de origen** (panel lateral con enlace a cada página origen), Seguir enlaces (solo **informativo**: dofollow o nofollow; el conmutador de Screpy se descarta porque Atalaya no escribe en el sitio del cliente) y Problemas (insignias como «Ancla vacía»). Subtítulo y recuentos como en la matriz; cifras de apariciones frente a destinos únicos rotuladas y, si la auditoría quedó truncada por el tope de apariciones (D-p20), aviso visible.
- `/rastreador/imagenes`: columnas Imagen (miniatura, dominio, ruta, Interno o Externo), Estado, Uso, Páginas de origen, Alt, Dimensiones, Srcset y Problemas («Falta alt», «Dimensiones faltantes», «Sin srcset»). **Sin miniaturas de hosts externos**: se muestra la ruta y un enlace que se abre en pestaña nueva (cargar la imagen expondría la IP del gestor a terceros y obligaría a ampliar `img-src`); las imágenes internas se ven como texto con su enlace.
- Exportar CSV en ambas, con el componente y la ruta en streaming de la fase 9 (ancla, título y alt son dato no confiable y pasan el canario `=HYPERLINK(...)`).
- Cierre de la 0.30.0: versión, CHANGELOG, `DESIGN.md`, registro, revisión de código con informe, merge, tag `v0.30.0`; push solo con confirmación. Informe del coste real del primer rastreo con recursos frente a la estimación.

## Ficheros

`src/routes/_panel/webs/$webId/rastreador/{enlaces,imagenes}.tsx`, `src/components/rastreador/{enlace-tabla,imagen-tabla,paginas-origen}.tsx`, `navegacion-web.ts`, `package.json`, `CHANGELOG.md`, `DESIGN.md`, `AGENTS.md`.

## Criterios de aceptación

1. El recuento de cada filtro es igual a las filas listadas en ambas pantallas.
2. Un texto de ancla con HTML o instrucciones se muestra como texto escapado (canario con prueba).
3. La pantalla no pide ninguna imagen externa (prueba de que no hay peticiones a hosts ajenos) y la CSP no se amplía.
4. «Páginas de origen» lista exactamente las páginas que contienen el destino, y un filtro («Ancla vacía», «No seguir») cuenta el destino si **alguna aparición** lo cumple, con el recuento igual a las filas (prueba).
5. Medida la lectura de 50.000 destinos y 300.000 apariciones con fixtures antes de cerrar la versión, con el tiempo anotado en el seguimiento.
6. Verde en `typecheck`, `test`, `build` y Playwright con axe; REST y MCP sin cambios.

## Pruebas

Playwright con enlaces rotos e imágenes sin alt sembrados y axe; Vitest del canario y de la exportación.

## Riesgo

Medio: tablas de 50.000 filas. Mitigación: paginación en servidor y límite de página.

## Vuelta atrás

Revertir los commits de las dos pantallas; las tablas siguen con datos sin uso.

## Seguimiento

Hecha en la 0.36.0. Lectura de 50.000 destinos y 300.000 apariciones: 29 ms (la siembra de la fixture tarda unos 16 s). Srcset omitido (no hay dato guardado). Imágenes sin carga alguna: ruta y enlace a pestaña nueva. Verificación con datos reales pendiente de saldo.

Pendiente: índice `pg_trgm` sobre `seo_link.url` y `seo_image.url` para la búsqueda por texto (`ilike '%q%'`). No se añade migración porque con 50.000 destinos la lectura mide 29 ms; se reevalúa con auditorías reales de cientos de miles de destinos. Mientras tanto las lecturas de las listas y los orígenes llevan un límite de 120 por minuto y persona.
