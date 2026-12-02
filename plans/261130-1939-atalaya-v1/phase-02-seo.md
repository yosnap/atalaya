# Fase 2 · SEO

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.3.0 (se sube al final de la rama, antes de integrar en `develop`) |
| Rama | `feat/0.3.0-modulo-seo` |
| Estado | ⚪ Pendiente |
| Inicio | — |
| Fin | — |
| Commits | — |
| Informes | — |
| Revisión de código | — |
| Pendiente | Aceptación de la fase 1. Cuenta y presupuesto de DataForSEO. |

## Alcance

- Flujos de open-seo adaptados al núcleo común (piezas MIT con su aviso; nada AGPL ni GPL).
- Search Console y Core Web Vitals dentro del módulo.
- Problemas de auditoría por API y MCP con un id estable.
- Cruce con las conversiones de Analíticas.

## Aceptación

Posiciones de 20 palabras y una auditoría de una web real. La lista de problemas sale por la API.

Detalle por tramos, prerrequisitos, red team y decisiones pendientes: [`phase-02-tramos.md`](phase-02-tramos.md).

## Decisiones

- 30/11/2026: versión 0.3.0.
- 02/12/2026: presupuesto por defecto de DataForSEO de 10 USD al mes por espacio, editable.
- 02/12/2026: posiciones con lectura diaria, España, español y móvil, con un máximo de 100 palabras activas por web.
- 02/12/2026: la auditoría es configurable por web: a demanda (por defecto) o mensual automática, con tope de páginas (500 por defecto) y la opción de ejecutar el JavaScript de la web (apagada por defecto).
- 02/12/2026: la investigación de palabras clave, los competidores, los enlaces entrantes y la visibilidad en IA quedan fuera de la 0.3.0.
- 02/12/2026: por coste, las posiciones se leen hasta el puesto 20 de Google (más allá cuenta como «fuera del top 20») y el presupuesto por defecto pasa a 15 USD al mes por espacio.
