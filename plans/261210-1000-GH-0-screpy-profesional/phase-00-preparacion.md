# Fase 0 · Preparación: ramas, precios y spikes

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Publicada como 0.27.0 |
| Commit | `a27ea8a` (tag `v0.27.0`) |
| Fecha | 2026-12-11 |
| Verificación | tsc, lint, unitarias, build y e2e con axe en local; migración 0033 tras copia previa |

## Requisitos

- Crear `feat/0.27.0-screpy-navegacion` desde `develop` (con 0.26.0 integrada). Cada versión siguiente, su rama.
- Reverificar precios de On-Page en la página oficial **antes de cambiar nada** y corregir `DATAFORSEO_PRICES` (`src/server/seo/prices.ts:19-20`: hoy 0,000125 y 0,00125; la página oficial indica base 0,00015, JavaScript 0,0015 y recursos 0,00045 en total). Añadir el precio de `load_resources` y ampliar `estimateAuditUsd(maxPages, javascript)` (`prices.ts:47`) para admitir recursos, respetando `satisfies Record<SeoCostKind, ...>` (`prices.ts:97`).
- Spike de DataForSEO con una auditoría real de pocas páginas (saldo): confirmar que `load_resources: true` es necesario para `/resources`, los campos reales de `/pages` (`meta.description`, `meta.htags`, `meta.canonical`, `click_depth`, `plain_text_rate`, `plain_text_word_count`, `page_timing`, `size`), de `/links` y de `/resources`, y **que la lectura es gratuita comprobando el `cost` real devuelto por cada respuesta** (criterio de entrada: si `/links` o `/resources` cuestan algo, se replantean los topes y D-p4 antes de la 0.29.0). Medir además el tamaño real de la respuesta de `/links` y `/resources` con 100, 500 y 1.000 filas para fijar `maxBytes` y el tamaño de página (de 100 a 500) en la fase 7. Guardar las respuestas como fixtures en `src/server/sources/dataforseo/fixtures/`.
- Confirmar en el mismo spike, campo por campo, lo que la matriz marca «verificar» (D-p12): `meta.social_media_tags` (OG y Twitter), `meta.canonical`, `checks.has_micromarkup`, `meta.htags` (saltos de encabezado y H1 duplicado), idioma (`meta.lang`), cabeceras de seguridad, `size` y dimensiones/`srcset` de imágenes; lo no confirmado se omite del catálogo.
- Spike de Cloudflare (insumo de la fase 15): consultar el esquema GraphQL de la cuenta de desarrollo y comprobar (a) que el token guardado tiene permiso de analíticas de zona, (b) si `httpRequestsAdaptiveGroups` ofrece `userAgent` o categoría de bot verificado y (c) qué retención da el plan de la zona.
- Copia previa de la base de desarrollo antes de **cada** migración del plan (`pg_dump` a `/tmp/atalaya-antes-{número}.dump`, con la tabla de «Migraciones previstas» de [plan.md](plan.md)); la fase 0 deja el procedimiento y la comprobación de que `drizzle/` termina en 0032.

## Ficheros

``src/server/seo/prices.ts`, `src/server/seo/budget.test.ts`, fixtures de DataForSEO, informe del spike en `plans/reports/`.

## Pasos

1. Rama y comprobación de que `develop` está limpio.
2. Ajustar precios con prueba que fija el estimador: 500 páginas con recursos = 500 x 0,00045 x 1,2 + 0,01 fijo = **0,28 USD**; con JavaScript y recursos, 1,09 USD.
3. Ejecutar los spikes y anotar resultados en el informe; actualizar la fase 7 y la 11 si los campos cambian.

## Criterios de aceptación

1. `estimateAuditUsd` coincide con la página oficial de precios (0,28 USD para 500 páginas con recursos), con prueba, y el tipo `estimateUsd` sigue satisfaciendo `Record<SeoCostKind, ...>`.
2. Fixtures reales de `/pages`, `/links` y `/resources` en el repositorio y el esquema de las fases 7 y 8 ajustado a ellos.
3. Informe del spike de Cloudflare con veredicto go/no-go provisional (permiso del token, agente de usuario o bot y retención).
4. `cost` real de `/links` y `/resources` anotado: si no es 0, queda registrado el replanteo de topes antes de seguir.

## Pruebas

Vitest de precios; sin Playwright.

## Riesgo

Medio: sin saldo en DataForSEO el spike no se puede hacer. Mitigación: si falta saldo, las fases 7 y 8 se construyen sobre la documentación y los fixtures se sustituyen antes de cerrar la 0.29.0.

## Vuelta atrás

Revertir el commit de precios; los spikes no tocan el código.
