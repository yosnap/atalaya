# Fase 0 · Preparación: ramas, precios y spikes

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- Crear `feat/0.27.0-screpy-navegacion` desde `develop` (con 0.26.0 integrada). Cada versión siguiente, su rama.
- Reverificar precios de On-Page en la página oficial y corregir `DATAFORSEO_PRICES` si difieren (hoy: base 0,00015, JavaScript 0,0015, recursos 0,00045 en total); añadir el precio de `load_resources` y actualizar `estimateAuditUsd`.
- Spike de DataForSEO con una auditoría real de pocas páginas (saldo): confirmar que `load_resources: true` es necesario para `/resources`, los campos reales de `/pages` (`meta.description`, `meta.htags`, `meta.canonical`, `click_depth`, `plain_text_rate`, `plain_text_word_count`, `page_timing`, `size`), de `/links` y de `/resources`, y que la lectura es gratuita. Guardar las respuestas como fixtures en `src/server/sources/dataforseo/fixtures/`.
- Confirmar en el mismo spike, campo por campo, lo que la matriz marca «verificar» (D-p12): `meta.social_media_tags` (OG y Twitter), `meta.canonical`, `checks.has_micromarkup`, `meta.htags` (saltos de encabezado y H1 duplicado), idioma (`meta.lang`), cabeceras de seguridad, `size` y dimensiones/`srcset` de imágenes; lo no confirmado se omite del catálogo.
- Spike de Cloudflare (insumo de la fase 11): consultar el esquema GraphQL de la cuenta de desarrollo y comprobar si `httpRequestsAdaptiveGroups` ofrece `userAgent` o categoría de bot verificado y qué retención da la zona.
- Copia previa de la base de desarrollo antes de cualquier migración (`pg_dump` a `/tmp/atalaya-antes-0033.dump`).

## Ficheros

`src/server/seo/prices.ts`, `src/server/seo/budget.test.ts`, fixtures de DataForSEO, informe del spike en `plans/reports/`.

## Pasos

1. Rama y comprobación de que `develop` está limpio.
2. Ajustar precios con prueba que fija el estimador (500 páginas con recursos = 0,27 USD con margen).
3. Ejecutar los spikes y anotar resultados en el informe; actualizar la fase 7 y la 11 si los campos cambian.

## Criterios de aceptación

1. `estimateAuditUsd` coincide con la página oficial de precios, con prueba.
2. Fixtures reales de `/pages`, `/links` y `/resources` en el repositorio y el esquema de las fases 7 y 8 ajustado a ellos.
3. Informe del spike de Cloudflare con veredicto go/no-go provisional.

## Pruebas

Vitest de precios; sin Playwright.

## Riesgo

Medio: sin saldo en DataForSEO el spike no se puede hacer. Mitigación: si falta saldo, las fases 7 y 8 se construyen sobre la documentación y los fixtures se sustituyen antes de cerrar la 0.29.0.

## Vuelta atrás

Revertir el commit de precios; los spikes no tocan el código.
