# Referencia: dashboard de Screpy (revisado el 07/12/2026)

Revisión del dashboard de Screpy (plan gratuito, cuenta temporal creada para la revisión) como referencia
de producto para Atalaya. Cuenta usada: `atalaya-ref-29006@euploading.com` (desechable), proyecto `codeia.dev`.

## Estructura de navegación (IA del producto)

Barra lateral con secciones agrupadas; el proyecto se elige desde un selector propio:

- **Descripción general** — salud + uptime en una sola página.
- **Ganancias rápidas** — catálogo de 21 listas accionables (ver abajo).
- **Competidores**.
- **Rastreador** (submenú): Páginas · Enlaces · Imágenes.
- **Analytics** (submenú): Analítica web · Tráfico de IA y Bots · Search Console · Bing Webmaster ·
  Rastreador de rangos · SEO local · SERP Análisis · Estado de indexación.
- **Buscar**: Rastreador de rangos · Investigación (keywords).
- **AI Visibility** (submenú): Descripción general · Prompts · Menciones · Fuentes — es su capa GEO.
- **Investigación** · **Contenido** · **Backlinks**.
- **Disponibilidad** (submenú): Uptime (vive también en la descripción general).
- Cuenta: Integraciones · Equipo · Facturación · Recompensas · Configuración · Extensión de Chrome.

## Descripción general (la página que interesa como referencia)

Cabecera: nombre del proyecto, plan, último rastreo. Bloque superior en dos tarjetas: **Salud SEO** y **Uptime**.

Salud SEO:
- **Puntuación de salud `—/100`** con sparkline «Comparado entre rastreos exitosos».
- Rejilla de KPIs con **delta entre rastros**: Problemas críticos, Advertencias, Avisos,
  *Nuevo* (badge), Problemas **solucionados**, Páginas **agregadas/eliminadas**, URL únicas, Profundidad,
  Presupuesto de rastreo %, Respuesta promedio.
- «Problemas principales» con enlace «Ver» a la lista.
- Tarjetas de recuento: Enlaces (totales, internos, externos, rotos, nofollow, vía JS, href vacío) e
  Imágenes (total, WebP, data URI, sin alt, sin dimensiones, grandes, sin lazy).

Uptime: estado actual (Arriba), uptime 30 días %, respuesta promedio, última comprobación con hora.

Patrones que vale la pena robar:
1. **Un número de salud + su evolución** como primer dato, no una tabla. En la captura: `90/100` en
   verde grande, barra de progreso a la izquierda y sparkline debajo («Comparado entre rastros exitosos»).
2. **Delta por rastro en cada KPI** (nuevo / solucionado / agregado / eliminado): «qué ha cambiado» en
   números, igual que el panel de inicio de Atalaya pero por-web.
3. **Recuentos agrupados por tipo de objeto** (enlaces, imágenes) en tarjetas compactas.
4. La sección de salud y la de uptime conviven en una página: el estado técnico y el de disponibilidad
   son dos caras del mismo «cómo está la web».

## Ganancias rápidas (su equivalente a nuestro panel SEO accionable)

Catálogo de 21 listas, cada una un ángulo de acción sobre datos de GSC:
fallos de rastreo críticos, trampas de rastreo, consultas perdidas, páginas que caen, deterioro de
contenido, oportunidades de enlaces internos, consultas que caen, desperdicio de redirecciones, páginas
de ingresos lentas, páginas *striking distance*, oportunidades de CTR, riesgos de canibalización, nuevas
oportunidades de visibilidad, visibilidad sube/clics planos, palabras clave de 2.ª página, URLs más
costosas, nuevas oportunidades de contenido, páginas en ascenso, consultas crecientes.

Sin conectar Google solo muestra el catálogo con «Conectar Google» — patrón de **estado vacío que vende
la conexión**, no un «sin datos» muerto.

Patrones que vale la pena robar:
1. **Las acciones con nombre propio** («Páginas en ascenso», «Riesgos de canibalización») — ya lo hicimos
   en 0.10.0 con los problemas agrupados; aquí se ve aplicado también a *oportunidades*, no solo a fallos.
2. **Separar fallos de oportunidades** en el mismo catálogo: técnico/caída vs crecimiento.

## Diferencias con Atalaya (lo que NO copiamos)

- Screpy rastrea y audita por su cuenta (crawler propio, sin consentimientos); Atalaya **lee** plataformas
  del cliente (GA4, GSC, GTM, Ads…) vía conectores con interruptor. No hay «puntuación de salud global»:
  nuestra gravedad se calcula sobre comprobaciones concretas y cada dato muestra su frescura.
- Su «AI Visibility» (Prompts/Menciones/Fuentes) confirma la apuesta GEO de nuestra fase 7, pero ellos
  lo venden como sección de primer nivel; nosotros lo medimos antes contra presupuesto (D del red team).
- Tienen Equipo multiusuario de pago; Atalaya resuelve eso con colaboradores por web y permisos
  acotados (fase 14), más simple y sin oráculo.
- Estética: barra lateral densa, muchos números, badges y contadores por todas partes, y un aviso
  flotante de novedades permanente. Nosotros vamos más calmados (identidad A · Torre); de Screpy tomamos
  **estructura, jerarquía tipográfica y el uso semántico del color**, no su densidad.

## Lo que ya se ha aplicado en la fase 14 (colaboradores)

La pantalla de **Equipo** de Screpy confirma la dirección de nuestra pantalla de Colaboradores y aporta
tres detalles concretos que sí adoptamos:

1. **Tarjetas de recuento antes de la tabla** (miembros, propietarios, proyecto): dan contexto sin abrir nada.
2. **Badge de rol en la tabla** (`owner` en verde outline): el rol se ve de un vistazo, con color y no solo
   con texto.
3. **La acción destructiva a la derecha y en rojo**, separada de los datos: quitar un acceso no se pulsa
   por error.

Y una diferencia deliberada: ellos tienen un único rol por cuenta y de pago; nosotros damos **permisos por
web** (Asesor, Informes, Historial) a la misma persona, que es lo que pide D5.

## Dónde aplicar esta referencia

- **Panel de inicio (0.13.1)**: los deltas por web (nuevo/solucionado/agregado/eliminado) enriquecen
  «qué ha cambiado»; la puntuación de gravedad ya cumple el papel de «puntuación de salud».
- **Fase 11+ (identidad y paneles)**: la descripción general de Screpy es el mejor modelo de
  «cómo está esta web» en una página para la ficha de web.
- **Panel SEO accionable (0.10.0)**: añadir *oportunidades* (no solo problemas) al catálogo de acciones,
  empezando por las que ya tenemos datos para calcular (páginas en ascenso/caída, striking distance con
  posiciones de GSC).
- **Fase 9 (asesor)**: menos relevantes; su valor está en la estructura de listas, no en el chat.
## Capturas

En `docs/referencias/`:

| Fichero | Pantalla |
|---------|----------|
| `screpy-descripcion-general.png` | Descripción general › Salud SEO: puntuación, rejilla de 12 KPIs con delta, problemas principales |
| `screpy-descripcion-general-2.png` | Lo mismo desplazado: tarjetas de Enlaces e Imágenes y Uptime |
| `screpy-paginas.png` | Rastreador › Todas las páginas: filtros con recuento a la izquierda, tabla sin rejilla |
| `screpy-ganancias-rapidas.png` | Catálogo de 21 acciones con punto de severidad y panel de conexión de GSC |
| `screpy-equipo.png` | Equipo: tarjetas de recuento, tabla con badge de rol y acción destructiva a la derecha |
| `screpy-uptime.png` | Uptime: estado actual, 30 días, respuesta promedio y última comprobación |

Las capturas son de una cuenta gratuita desechable creada solo para esta revisión; no contienen datos de
clientes.
