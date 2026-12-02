# Clarity: límites verificados y campos pendientes

Fuente: documentación oficial de Microsoft Learn de la Data Export API (actualizada el 05/12/2025).

## Confirmado en la documentación

- `GET https://www.clarity.ms/export-data/api/v1/project-live-insights` con `Authorization: Bearer <token>`.
- `numOfDays` 1, 2 o 3 (últimas 24, 48 o 72 horas desde la llamada, sin fecha en la respuesta). Hasta tres dimensiones (Browser, Device, Country/Region, OS, Source, Medium, Campaign, Channel, URL).
- Límite: 10 peticiones por proyecto y día; respuesta de hasta 1000 filas, sin paginar. Errores 400, 401, 403 y 429 ("Exceeded daily limit").
- Respuesta en UTC.

## Decisiones

- Una foto por web y día con `numOfDays=1`, asignada al día UTC anterior al de la lectura. Cualquier otro día lanza "sin historial" sin llamar a la red.
- Presupuesto fijo N = 8 intentos por proyecto y día UTC (suma de `sync_job.attempts` de todas las webs con el mismo proyecto). Deja 2 peticiones para verificar el token y uso manual. Al pasarlo, o ante un 429, se lanza un error sin reintento.
- Una sola petición por lectura (`dimension1=URL&dimension2=Device`). Al tope de 1000 filas se guardan las 100 mayores por métrica.

## No confirmado (pendiente de la verificación real, P4)

La documentación solo ejemplifica `Traffic`. Los nombres de campo de las demás métricas (`subTotal` en clics muertos, clics de rabia y vueltas atrás rápidas; `averageScrollDepth` en scroll), la capitalización de `Url` y `Device` y el nombre exacto de las métricas (`DeadClickCount`, `RageClickCount`, `QuickbackClick`, `ScrollDepth`) salen de la memoria de respuestas reales, no de la documentación. El lector los toma con tolerancia (sin distinguir mayúsculas en las dimensiones) e ignora métricas desconocidas; si ninguna se reconoce, lanza error en vez de dar un día vacío.

Tampoco está confirmada la ruta de las grabaciones; se guarda solo el enlace al panel del proyecto (`https://clarity.microsoft.com/projects/view/<id>/dashboard`) en `resourceMeta`.
