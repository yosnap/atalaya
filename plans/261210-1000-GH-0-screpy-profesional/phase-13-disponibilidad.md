# Fase 13 · Disponibilidad: Uptime y Core Web Vitals por varias URLs (0.33.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- **Uptime en el trabajador** (D-p16): trabajo de pg-boss por web con intervalo configurable (5 a 60 min, por defecto 10) en la pestaña `?pestana=uptime` de la Configuración; tablas `uptime_check` (web, momento en UTC, código, ms) y `uptime_incident` (abierto tras 3 fallos seguidos, cerrado al recuperar, motivo), migración con copia previa y permisos del rol del trabajador; poda de comprobaciones a 90 días.
- Pantalla `/webs/{web}/disponibilidad/uptime`: insignias de estado y de intervalo, cuatro tarjetas (estado actual, uptime a 30 días, respuesta promedio, última comprobación), gráfica de barras con línea de respuesta (Recharts con tabla alternativa), comprobaciones recientes e incidentes con estado, inicio y detalle. Las alertas de caída van a la interfaz y a MCP; el correo se decide aparte.
- **Seguridad de la sonda**: solo el dominio guardado, redirecciones limitadas a ese dominio, resolución que rechaza IP privadas y de enlace local, tiempo máximo de 15 s, sin cuerpo guardado.
- **CWV por varias URLs** (matriz, sección 17): lista de páginas vigiladas (hasta 25, «Agregar página» con `Combobox` de páginas del rastreador o URL libre del mismo dominio), seis tarjetas FCP, LCP, CLS, TTFB, TBT y SI con etiqueta «Bueno» o «Necesita mejorar» además del color, tabla con insignia PASS/FAIL por URL derivada de las métricas y mini línea de umbrales. Usa la clave de Google ya guardada; sin clave, explica cómo conseguirla. Lecturas diarias en el trabajador con tope de peticiones.
- «Páginas de ingresos lentas» de Ganancias rápidas (D-p13), cruzando estas URLs con sus clics.
- Entradas Uptime y Core Web Vitals en el grupo Disponibilidad; tarjeta de Uptime en la Descripción general.
- Cierre: versión 0.33.0, CHANGELOG, `DESIGN.md`, registro, revisión de código, merge, tag.

## Ficheros

`src/server/uptime/{probe,job,incidents}.ts`, `src/server/db/schema/uptime.ts`, `src/server/db/roles.ts`, `src/routes/_panel/webs/$webId/disponibilidad/{uptime,core-web-vitals}.tsx`, `src/components/disponibilidad/*`, `src/server/sources/pagespeed/*`, `navegacion-web.ts`.

## Criterios de aceptación

1. Tres fallos seguidos abren un incidente y la primera respuesta correcta lo cierra (prueba con transport falso).
2. La sonda rechaza una URL que resuelve a IP privada y no sigue una redirección a otro dominio (pruebas).
3. Un módulo apagado no sondea y el intervalo fuera de 5 a 60 min se rechaza en servidor.
4. Cada métrica de CWV lleva etiqueta textual; el PASS/FAIL coincide con los umbrales.
5. Fechas en UTC y mostradas en la zona del usuario; axe sin errores.

## Pruebas

Vitest de sonda, incidentes, poda e idempotencia del trabajo; Playwright de ambas pantallas.

## Riesgo

Alto/Medio: sondeo saliente y carga. Mitigación: intervalo mínimo, un trabajo por web, límite global y exclusión de IP privadas.

## Vuelta atrás

Desactivar el trabajo (interruptor del módulo) y revertir; las tablas aditivas quedan sin uso.
