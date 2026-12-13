# Fase 2 · Barra lateral jerárquica (0.27.0)

Índice del plan: [plan.md](plan.md)

## Seguimiento

| Campo | Valor |
|---|---|
| Estado | Publicada como 0.27.0 |
| Commit | `a27ea8a` (tag `v0.27.0`) |
| Fecha | 2026-12-11 |
| Verificación | tsc, lint, unitarias, build y e2e con axe en local; migración 0033 tras copia previa |

## Requisitos

La barra de la web pasa de grupos planos a **grupos con icono (`lucide-react`), chevron y sub-entradas sangradas con línea guía** (línea vertical fina continua más punto en la entrada activa, nunca franja de acento). Estructura propuesta, adaptada a lo que Atalaya tiene hoy:

| Grupo | Sub-entradas | Ruta actual |
|---|---|---|
| Resumen (sin grupo) | — | `/webs/$webId` |
| Asesor (sin grupo) | — | `/webs/$webId/asesor` |
| Descripción general, Ganancias rápidas, Competidores (sueltas, arriba; entran con 0.31.0, 0.32.0 y 0.37.0) | — | — |
| Rastreador | Páginas (0.29.0), Enlaces e Imágenes (0.30.0); en 0.27.0 Resumen SEO, Auditoría y Problemas | `/rastreador/*`, `/seo`, `/seo/auditoria`, `/seo/problemas` |
| Buscar | Search Console, Rastreador de rangos (hoy «Palabras clave»), Investigación; Estado de indexación (0.35.0) | `/seo/search-console`, `/seo/palabras-clave`, `/seo/investigacion` |
| Analytics | Analítica web, Etiquetas, Tráfico de IA y bots (0.36.0) | `/analiticas`, `/etiquetas` |
| Disponibilidad | Core Web Vitals; Uptime (0.34.0) | `/seo/core-web-vitals` |
| Contenido | Informes | `/informes` |
| Marketing | Campañas | `/campanas` |
| Seguimiento | Alertas, Objetivos, Anotaciones, Historial | actuales |

En la 0.27.0 las sub-entradas del rastreador aún no existen: el grupo muestra Auditoría y Problemas y las otras tres entran en la 0.29.0 añadiendo una línea al módulo de reglas. «SEO Resumen» (`/seo`) pasa a ser la primera sub-entrada de Rastreador con el nombre «Resumen SEO» (decisión D-p6: sin entradas vacías).

- Un grupo con una sola entrada visible se pinta como entrada simple (sin chevron).
- Estado plegado: botón con `aria-expanded` y `aria-controls`; grupos abiertos por defecto como en Screpy. **El plegado se recuerda por usuario, guardado en servidor** (decisión C3, corrige D-p8): tabla nueva `user_ui_preference` (usuario, clave, valor `jsonb` acotado a 2 KB, `updated_at`; clave `barra.grupos`), migración 0033 con `drizzle-kit generate` y copia previa (`/tmp/atalaya-antes-0033.dump`); el valor llega con el loader de la ruta (sin destello ni `useEffect`) y se guarda con una server function validada con Zod que solo escribe la fila del usuario de la sesión. Es dato del usuario, no del espacio: ninguna lectura cruza usuarios.
- Entradas hijas sin icono con un punto gris y la activa con fondo claro, como en Screpy; los grupos llevan icono y texto en negrita.
- **Pie de la barra en fila de iconos como Screpy** (decisión C5): Configuración de la web, Integraciones, Ajustes del espacio, Claves de API, usuario y tema pasan de entradas con texto a una fila de iconos de `lucide-react`; cada uno con `aria-label`, tooltip accesible (visible con foco de teclado y con Escape para cerrarlo), 44 x 44 px y `aria-current="page"` cuando es la ruta activa. El colaborador conserva solo los que le corresponden.
- Barra plegable en móvil y teclado completo; colaboradores conservan su navegación reducida (Asesor, Informes, Historial).

## Ficheros

`src/components/panel/navegacion-web.ts` (tipo `GrupoWeb` con `icono`, `entradas` con `nivel`, reglas, `destinosVisibles`, `EQUIVALENCIAS` sin cambios de ruta), `src/components/panel/barra-web.tsx`, `src/components/panel/estilos-barra.ts`, `src/components/panel/navegacion-web.test.ts`, `DESIGN.md`, `src/server/db/schema/preferencias.ts` (nuevo), `src/server/db/roles.ts` (rol web: `user_ui_preference` con SELECT, INSERT, UPDATE; el trabajador no la usa), `src/server/functions/preferencias.ts`, migración 0033.

## Pasos

0. Tabla `user_ui_preference`, migración 0033 con copia previa y permisos en `roles.ts` con su prueba.
1. Ampliar los tipos (`icono`, `colapsable`, `hijos`) y reescribir `entradasWeb` con la tabla de arriba y las mismas condiciones de módulo y permiso.
2. Componente `GrupoBarra` con chevron animado (`motion-safe`) y línea guía por CSS.
3. Mantener `destinosVisibles` aplanando hijos para que el cambio de web conserve la sección.
4. Pruebas unitarias de reglas (gestor, colaborador, módulos apagados) y de «una fila por ruta».

## Criterios de aceptación

1. Cada grupo con más de una entrada tiene icono y chevron, el plegado se recuerda al recargar **y en otro navegador con el mismo usuario** (prueba), y la entrada activa tiene `aria-current="page"`.
1b. Un usuario no lee ni escribe las preferencias de otro (prueba de aislamiento) y el rol web no tiene `DELETE` sobre la tabla (prueba de `roles.ts`).
1c. El pie es una fila de iconos, cada uno con `aria-label`, tooltip y 44 px (axe y prueba de teclado).
2. Ninguna ruta existente cambia de URL y el cambio de web conserva la sección equivalente (e2e existente en verde).
3. Con SEO apagado no aparecen Rastreador ni Buscar; con analíticas apagadas, no aparece Analytics; el colaborador solo ve lo concedido.
4. Teclado: Tab recorre entradas, Enter/Espacio pliega, foco visible; axe sin errores; objetivos >= 44 px.

## Pruebas

Vitest de reglas, de preferencias y de permisos de roles; Playwright con axe (gestor, colaborador, móvil, módulo apagado).

## Riesgo

Medio: regresión de permisos del colaborador. Mitigación: pruebas existentes de `entradasWeb` ampliadas, no sustituidas.

## Vuelta atrás

Revertir el commit; la migración 0033 es aditiva (la tabla queda sin uso) y los datos y rutas no cambian.
