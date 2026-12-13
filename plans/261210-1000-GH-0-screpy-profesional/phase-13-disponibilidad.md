# Fase 13 · Disponibilidad: Uptime y Core Web Vitals por varias URLs (0.34.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Publicada como 0.29.0 (adelantada) |
| Commit | `7582db5` (tag `v0.29.0`) |
| Fecha | 2026-12-13 |
| Verificación | 1.720 unitarias y 184 e2e con axe; migraciones 0036 y 0037 tras copia previa |

## Requisitos

- **Uptime en el trabajador** (D-p16): trabajo de pg-boss por web con intervalo configurable (5 a 60 min, por defecto 10) en la pestaña `?pestana=uptime` de la Configuración; tablas `uptime_check` (web, momento en UTC, código, ms), `uptime_incident` (abierto tras 3 fallos seguidos **más una segunda comprobación confirmatoria** para descartar fallos de la red del propio servidor, cerrado al recuperar, motivo) y `cwv_watched_url` (URL vigilada y sus lecturas), todas con `workspace_id`, `site_id`, FK compuesta y cascada. Migración 0037 con `drizzle-kit generate` y **copia previa** (`/tmp/atalaya-antes-0037.dump`); permisos en `src/server/db/roles.ts` (trabajador: SELECT, INSERT, UPDATE y DELETE para la poda; web: SELECT y, solo para URLs vigiladas, INSERT y UPDATE) con prueba; poda de comprobaciones a 90 días.
- Pantalla `/webs/{web}/disponibilidad/uptime` con **rango segmentado en la URL** (`?rango=24h|7d|30d|90d`, por defecto 30 días, con atrás/adelante): insignias de estado y de intervalo, cuatro tarjetas (estado actual, uptime a 30 días, respuesta promedio, última comprobación), gráfica de barras con línea de respuesta (Recharts con tabla alternativa), comprobaciones recientes e incidentes con estado, inicio y detalle. Las alertas de caída van **solo a la interfaz y a MCP, sin correo** (decisión C4).
- **Seguridad de la sonda (reutiliza lo existente, no se reimplementa)**: la sonda usa `safeFetchTransport` (`src/server/connectors/safe-fetch.ts:88`) con `lookupSeguro` y `isPrivateAddress` (`private-address.ts:52`), que **fijan la IP resuelta en la conexión** (sin el TOCTOU de comprobar antes y conectar después: DNS rebinding). Cada redirección se revalida con las mismas comprobaciones y se limita al dominio guardado; solo `http` y `https` y puertos 80 y 443; sin cookies ni cabeceras de Atalaya; tiempo máximo de 15 s; sin cuerpo guardado; **tope global de sondas concurrentes**. Al no ser una plataforma externa, no pasa por el conector de módulo, pero sí por el interruptor del módulo de la web.
- **CWV por varias URLs** (matriz, sección 17): lista de páginas vigiladas (hasta 25, «Agregar página» con `Combobox` de páginas del rastreador o URL libre del mismo dominio), seis tarjetas FCP, LCP, CLS, TTFB, TBT y SI con etiqueta «Bueno» o «Necesita mejorar» además del color, tabla con insignia PASS/FAIL por URL derivada de las métricas y mini línea de umbrales. Usa la clave de Google ya guardada; sin clave, explica cómo conseguirla. Lecturas diarias en el trabajador con tope de peticiones.
- «Páginas de ingresos lentas» de Ganancias rápidas (D-p13), cruzando estas URLs con sus clics.
- Entradas Uptime y Core Web Vitals en el grupo Disponibilidad; tarjeta de Uptime en la Descripción general.
- Cierre: versión 0.34.0, CHANGELOG, `DESIGN.md`, registro, revisión de código, merge, tag.

## Ficheros

`src/server/uptime/{probe,job,incidents}.ts` (la sonda envuelve `safeFetchTransport`), `src/server/db/schema/uptime.ts`, `src/server/db/roles.ts`, `src/routes/_panel/webs/$webId/disponibilidad/{uptime,core-web-vitals}.tsx`, `src/components/disponibilidad/*`, `src/server/sources/pagespeed/*`, `navegacion-web.ts`.

## Criterios de aceptación

1. Tres fallos seguidos más la comprobación confirmatoria abren un incidente y la primera respuesta correcta lo cierra (prueba con transport falso); un fallo aislado de la red del servidor no abre incidente.
2. Pruebas de la sonda: rechaza una URL que resuelve a IP privada; no cae en **DNS rebinding** (primera resolución pública, segunda privada); rechaza una redirección a IP privada o a otro dominio; rechaza esquemas distintos de http/https y puertos distintos de 80/443; no envía cookies ni cabeceras de Atalaya; respeta el tope global de concurrencia.
3. Un módulo apagado no sondea y el intervalo fuera de 5 a 60 min se rechaza en servidor.
4. Cada métrica de CWV lleva etiqueta textual; el PASS/FAIL coincide con los umbrales.
5. Fechas en UTC y mostradas en la zona del usuario; el rango del Uptime vive en la URL; axe sin errores.
6. **Ninguna lectura de `uptime_check`, `uptime_incident` ni `cwv_watched_url` cruza espacios** (prueba de aislamiento) y las alertas de caída no envían correo (prueba).

## Pruebas

Vitest de sonda, incidentes, poda e idempotencia del trabajo; Playwright de ambas pantallas.

## Riesgo

Alto/Medio: sondeo saliente y carga. Mitigación: intervalo mínimo, un trabajo por web, límite global y exclusión de IP privadas.

## Vuelta atrás

Desactivar el trabajo (interruptor del módulo) y revertir; la migración 0037 es aditiva y las tablas quedan sin uso.
