# Fase 10 · Rastreador: Enlaces e Imágenes y cierre de la 0.30.0

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

- `/rastreador/enlaces`: columnas Objetivo (dominio, ruta y etiqueta Interno o Externo), Estado, Uso, **Páginas de origen** (panel lateral con enlace a cada página origen), Seguir enlaces (solo **informativo**: dofollow o nofollow; el conmutador de Screpy se descarta porque Atalaya no escribe en el sitio del cliente) y Problemas (insignias como «Ancla vacía»). Subtítulo y recuentos como en la matriz; cifras de apariciones frente a destinos únicos rotuladas.
- `/rastreador/imagenes`: columnas Imagen (miniatura, dominio, ruta, Interno o Externo), Estado, Uso, Páginas de origen, Alt, Dimensiones, Srcset y Problemas («Falta alt», «Dimensiones faltantes», «Sin srcset»). La miniatura se carga solo al pulsar o con carga diferida y `alt` propio, nunca de hosts externos de forma automática.
- Exportar CSV en ambas, con el componente de la fase 9.
- Cierre de la 0.30.0: versión, CHANGELOG, `DESIGN.md`, registro, revisión de código con informe, merge, tag `v0.30.0`; push solo con confirmación. Informe del coste real del primer rastreo con recursos frente a la estimación.

## Ficheros

`src/routes/_panel/webs/$webId/rastreador/{enlaces,imagenes}.tsx`, `src/components/rastreador/{enlace-tabla,imagen-tabla,paginas-origen}.tsx`, `navegacion-web.ts`, `package.json`, `CHANGELOG.md`, `DESIGN.md`, `AGENTS.md`.

## Criterios de aceptación

1. El recuento de cada filtro es igual a las filas listadas en ambas pantallas.
2. Un texto de ancla con HTML o instrucciones se muestra como texto escapado (canario con prueba).
3. No se pide ninguna imagen externa sin acción del usuario.
4. «Páginas de origen» lista exactamente las páginas que contienen el destino.
5. Verde en `typecheck`, `test`, `build` y Playwright con axe; REST y MCP sin cambios.

## Pruebas

Playwright con enlaces rotos e imágenes sin alt sembrados y axe; Vitest del canario y de la exportación.

## Riesgo

Medio: tablas de 50.000 filas. Mitigación: paginación en servidor y límite de página.

## Vuelta atrás

Revertir los commits de las dos pantallas; las tablas siguen con datos sin uso.
