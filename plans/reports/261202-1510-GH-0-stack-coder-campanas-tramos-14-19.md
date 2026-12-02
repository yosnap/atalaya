# Informe: campañas, tramos 14 a 19

Rama `feat/0.4.0-campanas-lectura`. Sin push ni merge.

## Hecho (commits convencionales, sin códigos de tramo)

- Alertas por umbral de campaña (regla de CPA sin conversiones) y aviso `token_por_caducar`: 523a55c.
- KPIs con aritmética decimal, conversión a euros y cruce con GA4: a9452b4.
- API REST de solo lectura: 8578e5a.
- Herramientas MCP de solo lectura (`campanas_resumen`, `campanas_campana`, `campanas_cruce_ga4`, `campanas_alertas`): 56b5cb7.
- Interfaz bajo `/webs/$webId/campanas`: 4594529.
  - Resumen (`/campanas`), plataformas (`/campanas/google-ads|meta|tiktok`; una desconocida redirige al resumen), detalle (`/campanas/campana/$plataforma/$campanaId`), `cruce-ga4`, `cuentas` y `alertas`.
  - Estado de vista en la URL con search params tipados en español (`?rango=30-dias&orden=gasto&pagina=2`); una URL por pestaña; pestaña "Campañas" en la ficha de la web.
  - Totales solo en EUR convertido; lo que no tiene tipo de cambio sale como "Sin convertir" con aviso y nunca se suma. Ratios sin denominador: "Sin dato". CPA sin conversiones: "Sin conversiones".
  - Moneda y zona del día de cada cuenta visibles, frescura por plataforma, estados vacíos concretos, tabla alternativa en gráficas.
  - Umbrales: formulario con `Combobox` de campaña, importe en la moneda de la cuenta, errores junto al campo, borrador, pausa/reactivación y archivado con `AlertDialog`. Escritura solo para gestores de espacio y con módulo `campanas` activo.
  - Sin `useEffect` directo; nombres de campaña solo bajo `datosExternos`.

## Verificación

- `bun run typecheck`, `bun run lint`, `bunx vitest run` (118 ficheros, 1047 tests) y `bun run build`: en verde.
- Pruebas nuevas de componentes (`src/components/campanas/campanas.test.tsx`), de API y de MCP.

## Desviaciones y pendiente

- Las rutas REST van bajo `/sites/:id/campanas` y no `/webs/`, por coherencia con las rutas existentes.
- Cuentas: la pantalla muestra estado (activa, con error, revocada, caduca el...) pero NO incluye los botones de conexión de Meta, TikTok y Google Ads ni el descubrimiento y vinculación de cuentas; las server functions ya existen en `src/server/ui/anuncios-functions.ts` y falta su interfaz. La pantalla remite a Conexiones.
- Playwright, axe y pasada manual solo con teclado: no ejecutados (requieren servidor en el puerto 3060, que no he tocado). Pendiente.
- Aviso `token_por_caducar` en la lista de cuentas: se muestra la fecha de caducidad del token siempre que exista (sin comparar con el reloj, por pureza de render).
- Proceso `vite dev` (PID 89432) de Atalaya activo desde antes de esta tarea y escuchando en el puerto 3060; no lo arranqué yo y no lo he tocado.

Status: DONE_WITH_CONCERNS
Summary: Tramos 14 a 17 completos y la interfaz de campañas (resumen, plataformas, detalle, cruce GA4, cuentas y alertas con umbrales) commiteada con typecheck, lint, 1047 tests y build en verde. Faltan la interfaz de conexión/vinculación de cuentas de anuncios y las pruebas Playwright, axe y de teclado.
