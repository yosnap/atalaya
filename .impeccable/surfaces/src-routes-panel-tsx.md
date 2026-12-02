---
version: 1
slug: "src-routes-panel-tsx"
primary_target: "src/routes/_panel.tsx"
related_targets: ["src/routes/_panel/webs","src/routes/_panel/integraciones","src/routes/_panel/claves-de-api","src/routes/acceder.tsx"]
---

# Panel de Atalaya: marco, webs, analíticas, integraciones y claves

Ámbito: el marco común del panel y todas sus pantallas (`/acceder`, `/webs` y la ficha y analíticas de una web, `/integraciones/*`, `/claves-de-api/*`). Modo: operate.

Quién y para qué: Paulo, única cuenta; agencia de marketing, SEO y analíticas. Escritorio y móvil con el mismo peso. Tarea: ver el estado de sus webs, leer sus métricas y saber de un vistazo si cada dato está al día.

## Direction contract

THESIS: Cada fuente se lee como un recuento: cuánto se ha escrutado y qué dice ya. Un dato viejo nunca pasa por actual. Sustituye a «Panel de salidas» (decisión de Paulo del 01/12/2026: navegación lateral, datos densos y pulido general, con el listón de Plausible y Fathom).

OWN-WORLD: Noche de escrutinio (gráficos de noche electoral). Barra lateral azul noche #0F1F3A con texto #C9D3E6; fondo de trabajo #F7F7F4, paneles #FFFFFF con borde de 1 px #DCDFE4 y radio de 8 px, sin sombras. Texto #0F1F3A, secundario #4B5A73. Color de serie por fuente: GA4 #1F6FEB, Search Console #E0662D, Cloudflare #2A9D6F, otras #8A5CD6 y siguientes. Un único color reservado a la selección activa #6D3FC0 (navegación y fila o pestaña seleccionada); nada más lo usa. Estados encima de la paleta solo con significado: retraso o aviso ámbar (fondo #FFF4E0, texto #7A4500), error rojo, positivo #1D7A54. Oscuro con la misma lógica: barra #0A1428, fondo #10161F, paneles #161E2A, líneas #2A3445. IBM Plex Sans en la interfaz e IBM Plex Mono para cifras grandes de KPI, dominios, prefijos de clave y fechas; cifras tabulares siempre.

SIGNATURE: la barra de «escrutado» por fuente: cada fuente muestra con su color de serie cuánto del periodo ha llegado y cuándo se leyó; si va con retraso, el texto lo dice en ámbar. Aparece en la columna «Fuentes» de la web y como estado compacto en el listado de webs.

RAISES: un solo color para lo activo; las comparaciones de periodos comparten escala; los días incompletos van en línea discontinua, nunca en otro color.

STORY: Paulo abre una web, lee los KPI con su minigráfica, comprueba en la columna de fuentes que todo está escrutado y, si una fuente va con retraso, lo ve antes de fiarse de la cifra.

FIRST VIEWPORT: barra lateral de 224 px (Atalaya; Webs, Integraciones; Claves de API abajo; espacio de trabajo y cerrar sesión al pie). Cabecera de 60 px con el título o selector de web y el rango. Contenido: aviso si lo hay, fila de KPI, gráfica y tabla densa; a la derecha, columna de fuentes de 300 px en la ficha de una web. En móvil la barra lateral pasa a un menú desplegable desde la cabecera y la columna de fuentes baja bajo los KPI.

FORM: boceto elegido por Paulo, `.impeccable/mocks/decision/assigned.html`. seed:0f3a37790ec89d68

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Sin resolver

- Las secciones SEO y Campañas no existen aún: no se enlazan desde la navegación hasta que existan.
