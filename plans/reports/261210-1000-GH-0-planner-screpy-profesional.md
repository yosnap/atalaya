# Informe del planificador: Atalaya al nivel profesional de Screpy (10/12/2026)

Plan: `plans/261210-1000-GH-0-screpy-profesional/plan.md` (13 ficheros: índice y fases 0 a 12).

## Resultado
- 0.27.0: componentes base, barra jerárquica y segmentados (fases 1 a 3).
- 0.28.0: Search Console (fases 4 a 6; se revisará contra codeia.dev, basada en la captura de Paulo).
- 0.29.0: rastreador, esquema, ingesta, filtros y Páginas con Exportar y «Consultas» (fases 7 a 9).
- 0.30.0: Enlaces e Imágenes (fase 10).
- 0.31.0: comparativa entre rastreos y Descripción general (fase 11).
- 0.32.0: Ganancias rápidas (fase 12).
- 0.33.0: Uptime y Core Web Vitals por varias URLs (fase 13).
- 0.34.0: rastreador de rangos e indexación (fase 14).
- 0.35.0: tráfico de IA y bots, con go/no-go (fase 15). Tramo C de la fase 7 pasa a 0.36.0. Decisiones D-p1 a D-p18.


## Verificado
- Última migración: 0032 (`drizzle/`); las nuevas son 0033 (caché de Search Console) y 0034 (páginas, enlaces, imágenes).
- Documentación de DataForSEO: `/links` y `/resources` son gratuitas de leer, 1.000 filas por petición.
- Precios oficiales hoy: base 0,00015, `load_resources` 0,00045 en total, JavaScript 0,0015. `src/server/seo/prices.ts` tiene 0,000125 y 0,00125: discrepancia a corregir en la fase 0. Un rastreo de 500 páginas con recursos cuesta unos 0,23 USD (0,27 con margen), muy por debajo de los 40 USD de D-i.
- Cloudflare: no verificado; depende del plan de la zona (spike en la fase 0).

## Decisiones abiertas para Paulo (recomendación en el plan)
- D-p2: datos de Search Console bajo demanda con caché de 12 h, sin guardar país ni dispositivo por día.
- D-p3: umbrales de «Cambios en búsquedas» (mejora de 1 puesto con 10 impresiones o más; cerca del top 10 entre 10,1 y 20).
- D-p4 y D-p5: activar `load_resources` siempre y conservar el detalle de las dos últimas auditorías.
- D-p6: sin entradas de barra vacías (Uptime, SERP análisis e Indexación aparecen cuando existan).
- D-p7: la tráfico de IA sale solo si el spike de Cloudflare es favorable.
- D-p10: el tramo C se desplaza a 0.31.0.

## Pendiente
- Red team antes de implementar (AGENTS.md 2.13).
- Alinear las fases con `docs/referencias-screpy-detalle.md` cuando exista; no se ha tocado `docs/`.
- Sin saldo de DataForSEO, el spike de la fase 0 no se puede hacer.
