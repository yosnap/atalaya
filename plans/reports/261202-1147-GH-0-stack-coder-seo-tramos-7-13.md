# Informe: SEO, tramos 7 a 13 (rama feat/0.3.0-modulo-seo)

Un commit por tramo (7 y 8 juntos). Sin push ni merge.

## Entregado
- 7 y 8: palabras clave en bloque (tope de activas), lector de posiciones (profundidad 20, sin doble gasto en reintentos), presupuesto por defecto de 15 USD, migración 0011.
- 9: auditoría con DataForSEO On-Page, con caducidad y parada por presupuesto, sin doble gasto.
- 10: problemas de auditoría con id estable, reapertura y puntuación de salud.
- 11: Search Console compartida (`sharedWith` en el lector, `reader-gate`, lectura `sharedSource`), sitemaps, inspección con tope diario de 200 y relleno de 16 meses.
- 12: CrUX diario del origen (p75 LCP/INP/CLS, móvil y escritorio) y PageSpeed a demanda (portada + 5 páginas con más clics). Sin datos de CrUX no se escribe nada; sin clave, aviso y cero salidas.
- 13: consulta GA4 `pagina_entrada_organica` (canal Organic Search) y cruce por ruta normalizada (`src/server/seo/organic-conversions.ts`); sin Analíticas devuelve «Requiere Analíticas» y sin datos.

## Verificación
`bun run typecheck`, `bun run lint` y `bun run test` completos en verde (93 ficheros, 851 pruebas). Se actualizó una prueba existente al presupuesto por defecto de 15.

## Decisiones
- El relleno de 16 meses supera `MAX_RANGE_DAYS` (400), así que se divide en 2 solicitudes.
- Los datos de Search Console siguen guardándose con `module = analiticas`; SEO los lee con `sharedSource`.
- Sitemaps e inspección son funciones propias bajo el módulo `seo`, fuera del motor de lectura.

## Pendiente / avisos
- Server functions del tramo 7 pendientes de la interfaz (tramos 14 y siguientes).
- `location_code` 2724 y las rutas de `on_page` no se verificaron contra la API real de DataForSEO.
- Programación y reencolado de auditoría, sitemaps, inspección, CrUX y PageSpeed son de los tramos 14 y siguientes.
- No se portó nada de open-seo, por lo que no se tocaron `THIRD_PARTY_NOTICES.md` ni `docs/open-seo-piezas.md`. No hubo tablas nuevas en 11 a 13, así que `roles.ts` no cambia.
