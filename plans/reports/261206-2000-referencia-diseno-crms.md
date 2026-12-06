# Referencia visual: CRMS (Dreams Technologies) — qué tomamos y qué no

Fecha: 06/12/2026. Referencia indicada por Paulo: `https://crms.dreamstechnologies.com/sales-crm/html/index.html`.

## Qué es

Plantilla **comercial** de panel de administración (Bootstrap 5) para CRM de ventas, con más de cien
páginas de demostración. Datos técnicos medidos sobre el HTML y el CSS servidos (06/12/2026):

| Aspecto | Valor real |
|---|---|
| Framework | Bootstrap 5 + CSS propio (`style.css`, 17.149 líneas) |
| Tipografía | **Golos Text** (14 px de base; 12–13 px en secundarios) |
| Acento | **Rojo** `#E41F07` (`--primary`), con amarillo `#FFA201` de secundario |
| Superficies | Barra lateral **blanca** de ~250 px con bordes `#E8E8E8`; barras y tarjetas blancas |
| Iconos | Tabler Icons (trazo fino) |
| Radios | 5 px en tarjeta, 8 px en algún control |
| Sombras | Sí, suaves y en todas las tarjetas (`0 4px 4px rgba(219,219,219,0.25)`) |
| Estructura del inicio | 4 tarjetas de KPI (3/6 columnas) → gráfica grande (8) + dona (4) → tres tarjetas iguales (4+4+4) → tabla de «últimos negocios» |

## Licencia

Es una plantilla **de pago** (Dreams Technologies vende licencias en sus canales). Por eso: **se copia
el patrón, nunca el código ni los assets**. Nada de su CSS, su HTML, sus iconos, su fuente ni sus
imágenes entran en el repositorio. La referencia sirve para decidir estructura, densidad y jerarquía;
la identidad sigue siendo la de `DESIGN.md`.

## Qué tomamos (con el motivo)

1. **Un panel de inicio de verdad.** Hoy la aplicación entra en el listado de webs y no hay portada.
   La referencia demuestra que una portada con «cómo va todo hoy» ahorra el primer clic. Nuestro
   panel no será un catálogo de tarjetas: será el «panel de salidas» del producto, con lo que ha
   cambiado primero.
2. **Rejilla de indicadores arriba.** Cuatro cifras grandes, una por pregunta (cuántas webs, cuántas
   con cambios sin ver, cuántas fuentes desfasadas, cuántos problemas SEO abiertos). Números reales,
   ninguno inventado.
3. **Composición 8/4 y luego 4/4/4.** Una tabla o lista ancha junto a un panel estrecho de estado, y
   debajo tres bloques. Es una rejilla que cabe bien en escritorio y se apila sola en móvil.
4. **Lista de actividad reciente** («Recent Deals» en la referencia) con la fecha a la derecha en
   monoespaciada y el estado como insignia: es exactamente el patrón que necesita «qué ha cambiado».
5. **Panel lateral de detalle** (lo usa en «company-details»): coincide con el que ya decide la fase 12.
6. **Barras de progreso y medidores por tramos** en lugar de donas: la referencia usa dona, nosotros
   barras (la dona no se lee bien a tamaño pequeño y no aporta sobre una cifra).

## Qué no tomamos (con el motivo)

1. **El rojo como acento.** En Atalaya el rojo es error o gravedad crítica; un acento rojo rompería la
   One Voice Rule y la escala de gravedad. Nuestro acento de selección es el violeta y el ámbar sigue
   reservado a «ha cambiado».
2. **La barra lateral blanca.** Nuestra barra azul noche es la firma que separa panel de contenido y
   sostiene el faro del logo. Cambiarla a blanca destrozaría la identidad recién cerrada en la 0.12.0.
3. **Las sombras suaves en todo.** `DESIGN.md` es plano por defecto: borde de 1 px y salto de tono. La
   referencia flota; nosotros no.
4. **Golos Text.** La tipografía de marca es IBM Plex Sans y Mono; no se cambia por una referencia.
5. **Tabler Icons.** Usamos `lucide-react`, y no se mezclan dos juegos.
6. **Tres tarjetas iguales sin jerarquía.** Es el patrón que el antislop señala como copia-pega
   (R-14). Nuestros tres bloques tendrán pesos distintos según lo que importe: problemas, fuentes y
   campañas no pesan lo mismo.
7. **Los «últimos negocios» con nombres y cifras de demostración.** Nada de datos que parezcan reales:
   el panel enseña solo lo que hay en la base.

## Lo que deja claro la referencia y ya estaba en casa

- Que el panel necesita **densidad con aire**: tarjetas con 16–20 px de relleno, títulos de 16 px en
  600, cifras grandes y secundarios tenues. Coincide con el contrato actual.
- Que la tabla es el corazón del producto, no un añadido. Coincide con «The Flat-By-Default Rule» y
  con la tabla de webs.

## Siguiente

Propuesta visual del panel de inicio en nuestra identidad: `.impeccable/propuesta-panel-inicio.html`
(con datos de ejemplo, marcados como tales). Paulo decide si el trabajo de diseño de esta tanda es esa
portada y, si sí, se abre su fase con plan propio.
