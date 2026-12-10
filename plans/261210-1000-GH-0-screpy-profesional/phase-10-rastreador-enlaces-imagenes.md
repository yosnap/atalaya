# Fase 10 · Rastreador: Enlaces, Imágenes y cierre de la 0.29.0

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- `/rastreador/enlaces`: filtros de enlaces (fase 8); tabla con página de origen, destino, ancla, tipo, dirección, atributos y estado del destino; enlaces rotos destacados con enlace a la página de origen.
- `/rastreador/imagenes`: filtros de imágenes; tabla con miniatura opcional cargada solo al pulsar (nunca carga automática de recursos externos), URL, alt, tamaño, estado y página de origen.
- Cierre de la 0.29.0: entradas en la barra, versión, CHANGELOG, `DESIGN.md`, registro de decisiones, revisión de código con informe, merge a `develop` y `main`, tag `v0.29.0`; push solo con confirmación de Paulo.
- Informe de coste real del primer rastreo con recursos contra el precio estimado.

## Ficheros

`src/routes/_panel/webs/$webId/rastreador/{enlaces,imagenes}.tsx`, `src/components/rastreador/{enlace-tabla,imagen-tabla}.tsx`, `navegacion-web.ts`, `package.json`, `CHANGELOG.md`, `DESIGN.md`, `AGENTS.md`.

## Pasos

1. Pantallas con los componentes de la fase 9.
2. Texto de ancla y URL externa tratados como dato (escapados, enlaces con `noopener`).
3. Regresión completa, revisión y cierre.

## Criterios de aceptación

1. Recuento de cada filtro igual a las filas listadas en ambas pantallas.
2. Un texto de ancla con HTML o instrucciones se muestra como texto escapado (canario con prueba).
3. No se pide ninguna imagen externa sin acción del usuario.
4. Verde: `typecheck`, `test`, `build`, Playwright con axe, y comprobación local de que la API de claves y MCP no cambian.

## Pruebas

Playwright con datos sembrados (enlaces rotos, imágenes sin alt) y axe; Vitest del canario.

## Riesgo

Medio: tablas de 50.000 filas. Mitigación: paginación en servidor y límite de página.

## Vuelta atrás

Revertir los commits de las dos pantallas; las tablas se quedan con datos sin uso.
