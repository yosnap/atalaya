# Cuadros de mando de Screpy → Atalaya (09/12/2026)

Revisión en solo lectura de la sesión real de Paulo (`app.screpy.com/3fc07f2732/dashboard`, proyecto codeia.dev).
Complementa `docs/referencias-screpy-secciones.md` (que ya describe cada sección); aquí se centra en la
**estructura de navegación** y en la **composición de la descripción general**.

## 1. Estructura de Screpy

- **Cabecera**: selector del proyecto activo (`codeia.dev`) y aviso comercial. Todo lo de abajo es de ese proyecto;
  la URL lleva el proyecto (`/{proyecto}/...`).
- **Barra lateral = cuadros de mando del proyecto**, en grupos plegables:
  - Descripción general · Ganancias rápidas · Competidores
  - Rastreador: Páginas · Enlaces · Imágenes
  - Analytics: Analítica web · Tráfico de IA y Bots
  - Buscar: Search Console · Bing Webmaster · Rastreador de rangos · SEO local · SERP Análisis · Estado de indexación
  - Contenido: Generador de artículos · Informes
  - Backlinks: Construcción de enlaces
  - Disponibilidad: Core Web Vitals · Uptime
- **Pie de la barra**: Integraciones (global) · Equipo · Extensión · Facturación · Recompensas (global) · Configuración
  (del proyecto) · usuario.

## 2. Descripción general (portada del proyecto)

Barra de anclas arriba (Search Console · Salud SEO · Rastreador de rangos · Core Web Vitals · Uptime) y un bloque por
anclaje, cada uno con «Ver» hacia su cuadro de mando:

1. **Search Console**: 4 KPI conmutables (clics, impresiones, CTR, posición) que activan series en una gráfica diaria +
   panel lateral **«Cambios en búsquedas»** (7 días vs anterior: consultas nuevas, entraron/salieron del top 10,
   mejoraron, empeoraron, cerca del top 10).
2. **Salud SEO**: puntuación /100 con variación, rejilla de 12 contadores (páginas, críticos, advertencias, avisos,
   nuevos, solucionados, añadidas/eliminadas, URL únicas, profundidad, presupuesto de rastreo, respuesta media),
   evolución de la puntuación entre rastreos y «Problemas principales» con variación. Cada contador es un enlace a
   `pages?preset=...` (lista filtrada).
3. **Enlaces** e **Imágenes**: contadores con delta (rotos, nofollow, falta alt, sin dimensiones, grandes, no lazy…),
   cada uno enlazado a su lista filtrada.
4. **Rastreador de rangos**: primera página, top 3, posicionadas, presencia en AI Overview y distribución de posiciones.
5. **Core Web Vitals**: FCP, LCP, CLS, TTFB, TBT, SI de laboratorio con bueno/malo.
6. **Uptime**: estado, % a 30 días, respuesta media, última comprobación y franja de chequeos.

Patrón clave: **cada cifra es un enlace a una lista ya filtrada** (presets en la URL).

## 3. Atalaya hoy

- Barra lateral **global** (Inicio, Webs, Integraciones, Ajustes, Claves); la web se elige en `/webs` y sus secciones
  son **pestañas horizontales** dentro de `/webs/{web}` (Resumen, Conexiones, Analíticas, Etiquetas, Alertas, SEO,
  Asesor, Campañas, Informes, Historial, Objetivos, Anotaciones, Módulos, Colaboradores).
- `/inicio` es una portada de todo el espacio, no de una web.

## 4. Propuesta (lo que pide Paulo)

**Reestructurar la navegación al modelo de Screpy**:

- **Cabecera**: selector de web (combobox con búsqueda, `Combobox` de `@/components/ui/combobox`), persistente al
  cambiar de sección: cambiar de web conserva la sección (`/webs/{otra}/seo/problemas`).
- **Barra lateral**: los cuadros de mando de la web activa, en grupos, sustituyendo a las pestañas. Propuesta de grupos
  con lo que ya existe y lo planificado (las marcadas * aún no existen):
  - Descripción general (nueva portada por web) · Asesor · Ganancias rápidas*
  - SEO: Problemas · Auditoría · Palabras clave · Investigación · Search Console · Core Web Vitals · Competidores* ·
    Backlinks* · GEO* · Uptime*
  - Analíticas: Analíticas · Etiquetas · Tráfico de IA y bots*
  - Marketing: Campañas (por plataforma) · Cruce GA4
  - Seguimiento: Alertas · Objetivos · Anotaciones · Historial · Informes
- **Pie de la barra**: Configuración de la web (Conexiones, Módulos, Colaboradores en pestañas con URL propia) ·
  Integraciones · Ajustes del espacio · Claves de API · usuario y tema.
- Módulos apagados y permisos de colaborador ocultan sus entradas (ya se hace con las pestañas).
- `/inicio` se mantiene como vista de todas las webs, accesible desde el selector («Todas las webs»).
- Móvil: la barra pasa a cajón (ya existe `onNavegar`), con el selector arriba del cajón.

**Descripción general por web**: replicar la composición de §2 con los datos que ya tenemos (Search Console con
«Cambios en búsquedas», salud de la auditoría con contadores enlazados a `problemas?...`, palabras clave seguidas,
CWV) y huecos con estado vacío para lo pendiente (uptime, backlinks). Regla de diseño adoptada: toda cifra enlaza a su
lista filtrada.

## 5. Valoración de esfuerzo

| Pieza | Esfuerzo | Notas |
|---|---|---|
| Cabecera con selector de web + barra lateral contextual | Medio | Solo enrutado y layout; las rutas `/webs/{web}/…` ya existen. e2e con axe a revisar (navegación cambia). |
| Descripción general por web | Medio-alto | Una lectura agregada sin N+1, como `/inicio`. «Cambios en búsquedas» ya estaba en la ruta como candidata. |
| Cifras enlazadas a listas filtradas | Bajo | Los filtros ya van en search params. |
| Secciones nuevas (uptime, backlinks, competidores, GEO, bots) | Alto | Ya están en la ruta (fase 7 y siguientes); no dependen de la navegación. |

Recomendación: hacer primero la **navegación** (versión propia, PATCH/MINOR antes de seguir con el tramo C) y después
la **descripción general por web**; las secciones nuevas siguen el orden ya fijado (C → D → analíticas → SEO).

## Decisiones de Paulo (09/12/2026)

- Se entra por `/inicio`, que lista todas las webs; desde ahí se entra en una y aparece su barra lateral.
- Asesor e Informes van en la barra lateral de la web (Asesor arriba, junto a la descripción general; Informes en
  Seguimiento).
