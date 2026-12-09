# Fase 16 · Tramo 1 · Módulo puro y pruebas unitarias

Índice de la fase: [phase-16-navegacion-screpy.md](phase-16-navegacion-screpy.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | ✅ Implementado |
| Commit | `0e3297a` (2 ficheros, +265 líneas) |
| Fecha | 09/12/2026 |
| Verificación | Pruebas unitarias del módulo dentro de la regresión global de la 0.25.0 (1.592 unitarias y 176 e2e, antes de la revisión). Sin cifra propia por tramo |

## Contexto

La barra lateral y el selector de web necesitan las mismas reglas de visibilidad y el mismo cálculo de sección
equivalente. Un único módulo puro evita que cada componente las reimplemente (DRY) y permite probarlas con Vitest.

Reglas de partida en `src/routes/_panel/webs/$webId/route.tsx` (líneas 22-30 y 62-124).

## Requisitos

- `entradasWeb({ gestor, permisos, activos })` devuelve los grupos y entradas visibles, en este orden: Resumen y Asesor;
  SEO (7 entradas); Analíticas y Etiquetas; Campañas; Seguimiento (Alertas, Objetivos, Anotaciones, Historial, Informes).
- Corrección incluida: Informes se muestra solo con permiso `informes` o gestor.
- `seccionEquivalente(routeId, visibles)`, pura, con una tabla `routeId → destino`. Los search params no se conservan.
  Si el destino no es visible, cae en la primera entrada visible.
- Un grupo sin entradas visibles no se pinta.

## Ficheros

- `src/components/panel/navegacion-web.ts` (nuevo)
- `src/components/panel/navegacion-web.test.ts` (nuevo)

## Pasos

1. Implementar `entradasWeb` con las reglas de `route.tsx`.
2. Implementar `seccionEquivalente` con la tabla de rutas.
3. Escribir pruebas: gestor con todos los módulos (5 grupos y 17 entradas); módulo SEO apagado; colaborador con cada
   permiso aislado; `activos = null`; una fila por cada ruta de `src/routes/_panel/webs/$webId/**` generada desde
   `src/routeTree.gen.ts`, para que una ruta nueva sin mapear haga fallar la prueba.

## Criterios de aceptación que le tocan

- 4 (parte lógica): cada entrada apunta a la URL de su sección, sin rutas renombradas.
- 5 (parte lógica): el colaborador ve solo las entradas concedidas.
- 6 (parte lógica): un módulo apagado oculta su grupo o entradas.

## Validación

- `bun run test` sobre los dos ficheros.
- Revisión de que `routeTree.gen.ts` cubre todas las rutas de la web.

## Riesgo

- Divergir de las reglas actuales (Media × Alto). Mitigado con pruebas por caso. La seguridad real sigue en
  `exigirWeb` del servidor; la barra solo oculta.

## Vuelta atrás

- Revertir `0e3297a`. Sin efectos en datos ni en URLs. Requiere revertir también `0c4e277`, que lo consume.
