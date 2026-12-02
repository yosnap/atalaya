# Rediseño «Noche de escrutinio»: informe

## Ficheros
- Tokens: src/styles/app.css (claro y oscuro, activo #6D3FC0, series, ámbar, radio 8 px, selección, caret, foco, scrollbar, hover de fila).
- Nuevos: src/components/ui/sheet.tsx (Sheet sobre Base UI Dialog), src/components/panel/barra-lateral.tsx, src/components/escrutinio/barra-escrutado.tsx (BarraEscrutado, ColumnaFuentes, colorSerie).
- src/routes/_panel.tsx: barra lateral 224 px, cabecera móvil de 60 px con menú en Sheet; conserva «Saltar al contenido», salir y beforeLoad.
- src/routes/_panel/webs/$webId/index.tsx: columna «Fuentes» de 300 px (debajo de los KPI en móvil), KPI en Plex Mono; route.tsx: pestañas con subrayado de color activo.
- Gráficas: chart-line.tsx, chart-line-canvas.tsx, chart-line-data.ts, analiticas.tsx (color por fuente, tramo discontinuo para el día en curso, eje Y común con base 0).
- inline-notice.tsx (aviso ámbar con borde completo), acceder.tsx (panel), listado de webs (filas más densas), títulos y cabeceras de tabla sin mayúsculas en el resto de pantallas.

## Verificación
typecheck y lint sin errores; vitest de src/components en verde (7 tests). No se arrancó el servidor.

## No hecho / a revisar
- Listado de webs: sin barra compacta, porque WebUi no trae datos por fuente.
- El porcentaje escrutado se calcula con datos reales (días hasta el último con datos sobre días del periodo); sin ese dato se muestra «Sin leer».
- Día incompleto: se infiere como hoy en la zona de la fuente; los datos no traen una marca propia.
- Cabecera de 60 px con selector de web y rango solo existe en móvil; en escritorio cada pantalla conserva su título y filtros (no hay selector de web global).
- Sin pasada visual ni Lighthouse/axe; contraste de tokens calculado a mano.
- Pestañas/filas "seleccionadas" con #6D3FC0: solo pestaña de la ficha y navegación; no hay filas seleccionables.
