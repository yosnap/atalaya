# Fase 2 · Barra lateral jerárquica (0.27.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Pendiente |
| Commit | — |
| Fecha | — |
| Verificación | — |

## Requisitos

La barra de la web pasa de grupos planos a **grupos con icono (`lucide-react`), chevron y sub-entradas sangradas con línea guía** (línea vertical fina continua más punto en la entrada activa, nunca franja de acento). Estructura propuesta, adaptada a lo que Atalaya tiene hoy:

| Grupo | Sub-entradas | Ruta actual |
|---|---|---|
| Resumen (sin grupo) | — | `/webs/$webId` |
| Asesor (sin grupo) | — | `/webs/$webId/asesor` |
| Descripción general, Ganancias rápidas, Competidores (sueltas, arriba; entran con 0.31.0, 0.32.0 y 0.36.0) | — | — |
| Rastreador | Páginas (0.29.0), Enlaces e Imágenes (0.30.0); en 0.27.0 Resumen SEO, Auditoría y Problemas | `/rastreador/*`, `/seo`, `/seo/auditoria`, `/seo/problemas` |
| Buscar | Search Console, Rastreador de rangos (hoy «Palabras clave»), Investigación; Estado de indexación (0.34.0) | `/seo/search-console`, `/seo/palabras-clave`, `/seo/investigacion` |
| Analytics | Analítica web, Etiquetas, Tráfico de IA y bots (0.35.0) | `/analiticas`, `/etiquetas` |
| Disponibilidad | Core Web Vitals; Uptime (0.33.0) | `/seo/core-web-vitals` |
| Contenido | Informes | `/informes` |
| Marketing | Campañas | `/campanas` |
| Seguimiento | Alertas, Objetivos, Anotaciones, Historial | actuales |

En la 0.27.0 las sub-entradas del rastreador aún no existen: el grupo muestra Auditoría y Problemas y las otras tres entran en la 0.29.0 añadiendo una línea al módulo de reglas. «SEO Resumen» (`/seo`) pasa a ser la primera sub-entrada de Rastreador con el nombre «Resumen SEO» (decisión D-p6: sin entradas vacías).

- Un grupo con una sola entrada visible se pinta como entrada simple (sin chevron).
- Estado plegado: botón con `aria-expanded` y `aria-controls`; grupos abiertos por defecto como en Screpy y plegado recordado por usuario en una cookie de interfaz leída en servidor (D-p8). Sin `useEffect`.
- Entradas hijas sin icono con un punto gris y la activa con fondo claro, como en Screpy; los grupos llevan icono y texto en negrita.
- Pie con iconos solos solo si se decide (la matriz lo marca Adaptar): cada icono llevaría `aria-label` y 44 px; no entra en esta fase salvo orden de Paulo.
- Barra plegable en móvil y teclado completo; colaboradores conservan su navegación reducida (Asesor, Informes, Historial).

## Ficheros

`src/components/panel/navegacion-web.ts` (tipo `GrupoWeb` con `icono`, `entradas` con `nivel`, reglas, `destinosVisibles`, `EQUIVALENCIAS` sin cambios de ruta), `src/components/panel/barra-web.tsx`, `src/components/panel/estilos-barra.ts`, `src/components/panel/navegacion-web.test.ts`, `DESIGN.md`.

## Pasos

1. Ampliar los tipos (`icono`, `colapsable`, `hijos`) y reescribir `entradasWeb` con la tabla de arriba y las mismas condiciones de módulo y permiso.
2. Componente `GrupoBarra` con chevron animado (`motion-safe`) y línea guía por CSS.
3. Mantener `destinosVisibles` aplanando hijos para que el cambio de web conserve la sección.
4. Pruebas unitarias de reglas (gestor, colaborador, módulos apagados) y de «una fila por ruta».

## Criterios de aceptación

1. Cada grupo con más de una entrada tiene icono y chevron, el plegado se recuerda al recargar y la entrada activa tiene `aria-current="page"`.
2. Ninguna ruta existente cambia de URL y el cambio de web conserva la sección equivalente (e2e existente en verde).
3. Con SEO apagado no aparecen Rastreador ni Buscar; con analíticas apagadas, no aparece Analytics; el colaborador solo ve lo concedido.
4. Teclado: Tab recorre entradas, Enter/Espacio pliega, foco visible; axe sin errores; objetivos >= 44 px.

## Pruebas

Vitest de reglas; Playwright con axe (gestor, colaborador, móvil, módulo apagado).

## Riesgo

Medio: regresión de permisos del colaborador. Mitigación: pruebas existentes de `entradasWeb` ampliadas, no sustituidas.

## Vuelta atrás

Revertir el commit; los datos y rutas no cambian.
