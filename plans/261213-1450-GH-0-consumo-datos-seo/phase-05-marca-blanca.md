# Fase 5 · Marca blanca y URL neutra

Índice: [plan.md](plan.md)

## Contexto

El nombre del proveedor aparece en textos visibles. Debe desaparecer del panel; sigue en código, logs y documentación interna. En el panel se
habla de «Datos SEO» o del nombre de la función; en Integraciones, «Datos SEO avanzados».

## Requisitos

- Sustituir en textos visibles (re-grep antes de editar: `grep -rniE "dataforseo" src/components src/routes src/shared src/server/ui src/server/seo`):
  - `src/components/seo/{rangos-activar,investigacion,resumen,search-console-tabla,auditoria,cuenta-dataforseo}.tsx`;
    `rangos-activar.tsx` solo importa el símbolo `DATAFORSEO_SERP_USD_POR_PALABRA_Y_DIA` (identificador, no texto: se puede renombrar a
    `SERP_USD_POR_PALABRA_Y_DIA` por limpieza, opcional).
  - `src/routes/_panel/integraciones/{dataforseo,route}.tsx`: título «Datos SEO avanzados», pestaña con el mismo nombre.
  - Mensajes de `src/server/ui/ui-errors.ts:117,157,279,446,449`, etiquetas de `src/shared/seo.ts:34,49,50` y avisos de
    `src/server/seo/checks.ts:85` y `src/server/seo/plan-accion.ts:48` (texto que llega al plan de acción descargable).
  - Archivo `cuenta-dataforseo.tsx` se renombra a `cuenta-datos-seo.tsx` y el componente a `CuentaDatosSeo`.
- **Única excepción documentada (decisión de Paulo, A3)**: el nombre y la web del proveedor pueden aparecer solo en la pantalla de credenciales de
  `/integraciones/datos-seo` (el texto del formulario que dice dónde sacar el login y la contraseña de la API, hoy `cuenta-dataforseo.tsx:25`), visible solo
  para gestores. La prueba de marca blanca la lista como allowlist explícita y acotada a ese componente (además de la ruta de redirección); el resto de la
  pantalla (título, pestaña, saldo, presupuesto) habla de «Datos SEO avanzados».
- URL: la ruta nueva `/integraciones/datos-seo` (fichero `src/routes/_panel/integraciones/datos-seo.tsx`); `dataforseo.tsx` queda como
  redirección (`beforeLoad` con `redirect` **308** (permanente, no 307) a la nueva, conservando búsqueda) para enlaces y favoritos antiguos. Regenerar
  `src/routeTree.gen.ts` con el flujo habitual del proyecto, sin editarlo a mano. Actualizar enlaces: `investigacion.tsx:195`, `integraciones/route.tsx:14` y los de
  `auditoria.tsx`/`resumen.tsx`.
- Las llamadas siguen en el conector y los endpoints conservan sus ids internos (`read-endpoints.ts`); nada de eso es visible.
- REST y MCP: verificado que no exponen el nombre (`src/server/mcp`, `src/routes/api`). Propuesta: no cambiar contratos y proteger con prueba la
  salida del catálogo de herramientas MCP y del esquema REST. Si al implementar se detecta alguna salida con `provider: "dataforseo"`
  (`PROVIDERS` en `src/shared/connection-sources.ts:22`), añadir un alias aditivo `datos_seo` en la salida pública, sin romper el valor
  de entrada actual, y proponerlo a Paulo antes.
- Códigos de error máquina como `dataforseo_sin_cuenta` (`src/shared/ui-contract.ts:27`) no se muestran: se dejan, o se renombran a
  `datos_seo_sin_cuenta` si no hay consumidores externos (decidir con grep al implementar).
- Documentación pública del producto (README, `PRODUCT.md`): revisar si algo visible al cliente menciona al proveedor; la interna (`docs/`,
  planes, `AGENTS.md`) conserva el nombre.

- Mensajes de `src/server/ui/ui-errors.ts:487-495` (`AuthExpiredError`, `NotFoundError`, `QuotaExceededError`, `TransientError`) dicen «Google» aunque vengan del
  proveedor SEO (`envelope.ts:25-34`): mensaje neutro por origen («Datos SEO avanzados no ha respondido bien»). Los mensajes de `envelope.ts` acaban en
  `sync_job.error_detail` (redactado, no expuesto por REST/MCP/componentes) y no se tocan.
- Referencias antiguas en pruebas: `e2e/seo.pantallas.spec.ts`, `e2e/rangos-indexacion.spec.ts`, `src/server/ui/ui-errors.test.ts` y la tour con axe de Integraciones
  contienen el nombre o la ruta `/integraciones/dataforseo`; se actualizan a la ruta nueva.

## Ficheros

Modifica los listados arriba; crea `src/routes/_panel/integraciones/datos-seo.tsx` y la prueba `src/shared/marca-blanca.test.ts`; renombra
`cuenta-dataforseo.tsx`. `src/routes/_panel/integraciones/dataforseo.tsx` pasa a ser solo la redirección.

## Pasos

1. Prueba primero (roja): `marca-blanca.test.ts` analiza con la API de TypeScript los literales de cadena, plantillas y texto JSX de
   `src/components`, `src/routes`, `src/shared`, `src/server/ui/ui-errors.ts`, `src/server/seo/{checks,plan-accion}.ts`, buscando
   `/dataforseo/i`; allowlist explícita con dos entradas: la ruta de redirección y el componente de credenciales (A3).
2. Cambiar textos y renombres hasta ponerla en verde.
3. Ruta nueva, redirección y enlaces; regenerar el árbol de rutas.
4. Prueba del catálogo MCP y del esquema REST sin el nombre.

## Validación

- Vitest `marca-blanca.test.ts` en verde; prueba del catálogo MCP y REST.
- Playwright: recorrer Integraciones, Resumen SEO, Auditoría, Investigación, Search Console, Rangos y Consumo comprobando que el texto
  de la página no contiene «dataforseo» (insensible a mayúsculas), con axe.
- Playwright: `/integraciones/dataforseo` termina en `/integraciones/datos-seo`; pestaña activa correcta; atrás del navegador funciona.
- Los logs conservan el nombre (no se tocan los eventos `seo.*` ni los campos).

## Riesgos

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Un texto dinámico (respuesta del proveedor) vuelve a mostrar el nombre | Media | Medio | Mensajes de error del proveedor no se muestran en bruto; revisar `ui-errors.ts` y `detalle` de auditorías |
| Enlaces antiguos guardados | Baja | Bajo | Redirección 308 en la ruta antigua |
| El árbol de rutas generado queda desfasado | Media | Bajo | Regenerar y comprobar con `bun run build` |

## Rollback

Revertir el merge; la redirección y los textos vuelven a su estado anterior sin migración.
