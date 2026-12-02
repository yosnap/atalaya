# Fase 1 · Analíticas en lectura

## Seguimiento

| Campo | Valor |
|---|---|
| Versión | 0.2.0 |
| Rama | `feat/0.2.0-analiticas-lectura` |
| Estado | ✅ Terminada (02/12/2026), integración pendiente. Detalle por tramos en `phase-01-tramos.md` |
| Inicio | 01/12/2026 |
| Fin | 02/12/2026 |
| Commits | Tramos de implementación y correcciones de la revisión (`c8c6c8c` a `37ddda3`). Lista completa: `git log develop..feat/0.2.0-analiticas-lectura --oneline` |
| Informes | Revisión: [`261202-0349-GH-0-code-reviewer-revision-fase-1.md`](../reports/261202-0349-GH-0-code-reviewer-revision-fase-1.md). Correcciones: [`261202-0349-GH-0-stack-coder-correcciones-fase-1.md`](../reports/261202-0349-GH-0-stack-coder-correcciones-fase-1.md) |
| Revisión de código | 02/12/2026. Corregidos A1, M1 a M6, B1, B2, B5, B6 y B7. Sin tocar B3, B4 y B8. Verificación final: typecheck, lint y 744 pruebas en verde |
| Pendiente | Criterio 2 (datos reales en una web con GA4, Search Console, Cloudflare y Clarity) abierto: no consta verificación real en este seguimiento. Requiere P6 (web real), P7 (CRMDev) y los tokens P3 (Cloudflare) y P4 (Clarity). Lo verificado hasta ahora es con dobles, según el riesgo de la fase. De la revisión quedan sin tocar B3, B4 y B8. La retirada de `registration_state` (migración 0004) queda pendiente en producción (README, «Migraciones pendientes en producción»). |

## Alcance

- OAuth de Google y enlace de propiedades de GA4, contenedores de GTM y sitios de Search Console a una web.
- Lectores diarios de GA4, Search Console, Cloudflare y Clarity (foto diaria), idempotentes y con reintentos; `sync_job` por web y fuente.
- Auditoría de GTM y comprobador de etiquetas.
- Panel por web, objetivos, alertas y anotaciones.
- Herramientas MCP `listar_webs`, `resumen_web`, `metricas` y `alertas`.
- Solicitud de accesos de Google Ads, Meta y TikTok, que tardan semanas.

### Fuera de esta fase

- Tiempo real de GA4, panel por cliente (necesita el registro de clientes) e informes: fase 4.
- Cualquier escritura en plataformas externas, incluida la publicación en GTM: fase 5. Nada borra.
- Lectura de Google Ads, Meta y TikTok: fase 3. En esta fase solo se solicita el acceso.
- Escrituras en CRMDev (tickets, altas), panel por cliente e informes. De CRMDev solo se leen clientes y proyectos por su MCP (tramos 24 y 25).
- Correo u otros canales de alerta: las alertas se ven solo en la interfaz y por MCP.
- Módulos SEO y Campañas: Search Console se lee aquí bajo el módulo `analiticas`; la fase 2 decide cómo lo comparte con SEO.

## Aceptación

Una web real con las cuatro fuentes muestra 30 días de datos. Un módulo apagado no hace peticiones.
Ninguna fuente muestra un dato viejo como actual.

Criterios concretos (se repasan uno a uno antes de cerrar la fase; los marcados con (R) exigen la web real y los prerrequisitos de Paulo, el resto se verifica solo con dobles de prueba):

1. `bun run typecheck`, `lint`, `test`, `test:e2e` y `build` terminan sin errores. Con Node, `bun run start` sirve la web y el trabajador arranca y se apaga limpio con `SIGTERM` con las colas nuevas.
2. (R) Una web real con GA4, Search Console, Cloudflare y Clarity muestra 30 días de datos en la ficha de web con 0 días sin fila en el rango, salvo los marcados `sin_datos` con su causa. Clarity cuenta los días desde su primera foto (limitación de la fuente, dicha en pantalla).
3. Un módulo `analiticas` apagado, en el espacio o en la web, no hace ninguna petición saliente en ninguna vía: lector, listado de recursos de Google, comprobador de etiquetas (HTML y navegador), auditoría de GTM y trabajo ya encolado; con la cuenta de CRMDev apagada tampoco sale ninguna. La API de métricas responde vacío con aviso, las herramientas MCP del módulo no se listan y `tools/call` responde herramienta desconocida. Prueba automática que cuenta las salidas del transporte en cada vía (cero).
4. Ninguna credencial se filtra: refresh token y access token de Google, secreto del cliente OAuth, token de Cloudflare y token de Clarity (valores canario) no aparecen en la base de datos en claro, en los logs, en `sync_job.error`, en respuestas de la API, en salidas del MCP ni en HTML de la interfaz. Prueba automática.
5. Ninguna fuente muestra un dato viejo como actual: cada panel y cada respuesta de API/MCP lleva por fuente `ultimoDia`, `ultimaLecturaOk` y `estado` (`al_dia`, `desfasado`, `sin_datos`, `error`, `desconectada`). Retrasos fijos para el valor esperado: GA4 1 día, Search Console 3, Cloudflare 1, Clarity 1. Con una fuente caída las demás siguen y el panel dice qué falta (prueba con un lector que falla y otro que responde).
6. Idempotencia: repetir la lectura de un mismo día no duplica ni altera filas (prueba por lector). Un reintento tras fallo parcial deja el mismo resultado que una lectura limpia, y dos lecturas con top-N distinto dejan solo el conjunto de la segunda.
7. Aislamiento: con dos espacios, ningún lector, ruta, herramienta ni pantalla toca datos, conexiones, alertas o anotaciones del otro; un id ajeno responde 404. La prueba recorre el registro de rutas y herramientas, ahora ampliado.
8. OAuth: el `state` es de un solo uso y caduca; un `state` ajeno, caducado o repetido se rechaza y se registra; solo piden alcances de solo lectura; un `invalid_grant` marca la conexión como `error` con aviso «volver a conectar» sin tirar abajo las demás fuentes.
9. La auditoría de GTM detecta, con fixtures fieles a la API, etiquetas sin activador, ausencia de modo de consentimiento y cambios sin publicar, con hallazgos estables entre lecturas (mismo código y elemento, mismo id). Los nombres que vienen de GTM se tratan como datos.
10. El comprobador de etiquetas detecta GA4, GTM y Clarity en el HTML de las páginas clave, con petición solo de lectura, sin seguir redirecciones a otros hosts y con las protecciones de `safe-fetch`.
11. Objetivos y alertas: umbral y variación porcentual se evalúan tras cada lectura correcta y generan un evento de alerta por cruce (no uno por evaluación); una alerta nueva queda sin ver hasta que Paulo la ve, y «visto» se guarda en servidor.
12. Cada alcance nuevo de ruta y herramienta tiene su prueba de 403 por celda de la matriz; las herramientas MCP `listar_webs`, `resumen_web`, `metricas` y `alertas` responden con la misma clave y alcance `lectura`.
13. La interfaz cumple `AGENTS.md` 2.4, 2.5 y 2.14 y `DESIGN.md`: cada vista con URL propia y search params tipados, sin `useEffect` directo, sin diálogos nativos, sin `<select>` nativo, sin emoticonos, sin borde lateral de acento, axe sin errores en claro y oscuro y pasada solo con teclado. Informe de auditoría antislop (modo `after`) en `plans/reports/` por cada tramo de interfaz, sin hallazgos abiertos.
14. Las fechas se guardan en UTC y se muestran en Europe/Madrid. Cada conexión guarda su base de día (`day_basis`: zona de la propiedad de GA4, PT en Search Console, UTC en Cloudflare y Clarity), se relee la zona de GA4 en cada lectura, un cambio genera aviso y la pantalla no mezcla en una serie fuentes de bases distintas sin indicarlo.
15. Migraciones solo con `drizzle-kit generate`; `pg_dump` antes de aplicar; roles de base de datos revisados para cada tabla nueva (`roles.test.ts` actualizado).
16. Las solicitudes de acceso a Google Ads, Meta y TikTok están enviadas a nombre de la empresa de Paulo, con la política de privacidad ya publicada (o consta por escrito por qué no) y su estado figura en este documento.
17. CRMDev: la lectura de clientes y proyectos pasa por el MCP de CRMDev solo con herramientas de lectura descubiertas con `tools/list` y fijadas en una lista cerrada (verificación real con P7); con la cuenta apagada no sale ninguna petición; solo HTTPS y nunca a IP privadas, sin excepciones; cambiar la URL obliga a pegar de nuevo la clave; la clave de CRMDev no se filtra (canario); al vincular una web se elige cliente y proyecto y queda en `external_refs`; si CRMDev no responde, la web sigue funcionando y se dice que falta el dato.
18. Comprobador de etiquetas: activo por defecto, el navegador sin interfaz confirma que GA4, GTM y Clarity disparan en una página de prueba controlada y, como condición de aceptación, corre solo en el trabajador con sandbox activo, usuario sin privilegios, subproceso con entorno sin `DATABASE_*` ni `ATALAYA_MASTER_KEYS` y lista de hosts permitidos fijada con `--host-resolver-rules`; una página que redirige o hace rebinding a una IP privada produce cero conexiones; si falla o agota tiempo o memoria, cae a presencia en HTML y lo indica; sin Chromium vivo al terminar.
19. La hora de lectura diaria es configurable por espacio (por defecto 04:00 de Madrid), validada con Zod, y la ejecución se calcula en UTC también en los cambios de hora.
20. `registration_state`: sin usos en el código y migración generada con `drizzle-kit generate`, aplicada solo en local (Postgres 5460) con copia previa y sin pérdida de datos. Su aplicación en producción es posterior al primer despliegue y queda fuera de la fase (tramo 3).
21. Las gráficas usan la librería elegida, con tabla alternativa accesible, sin sombras ni degradados, en claro y oscuro y con axe sin errores.
22. Los criterios (R) se verifican desde local (`http://localhost:3060`) contra las APIs reales de las plataformas; ningún criterio exige producción.
23. Transporte: el cuerpo POST y las cabeceras llegan; una respuesta mayor que el máximo del endpoint falla con `ResponseTooLarge` y nunca se parsea; `Authorization` solo lo añade el requester y no aparece en errores ni logs; la prueba de enumeración cubre todos los hosts y métodos reales de `READ_ENDPOINTS`.
24. La web nunca accede a pg-boss: relleno, «comprobar ahora» y reprogramación se piden insertando en `sync_request` y el trabajador los recoge; el relleno de 30 días se ejecuta en bloques de 5 días reanudables.
25. Cuentas cifradas con contexto propio y rotación de clave maestra probada con filas de `connection` y `provider_account`; vincular una cuenta de otro espacio falla.
26. Texto externo (GTM, páginas, CRMDev, anotaciones) aparece solo bajo `datosExternos` en cada ruta y herramienta; prueba transversal con un canario de instrucción.
27. `roles.test.ts` falla si falta o si sobra un permiso; los únicos `DELETE` concedidos son los del trabajador sobre `metric_daily` y sobre `oauth_state` caducados.
28. Alertas idempotentes: dos evaluaciones concurrentes del mismo periodo generan un solo evento.

## Lo ya construido que esta fase reutiliza (verificado el 01/12/2026)

- Esquema Drizzle en `src/server/db/schema/core.ts`: `site` (línea 49), `connection` (115, por web y fuente, credenciales cifradas, clave foránea compuesta `(site_id, workspace_id)`), `metric_daily` (141, clave primaria que hace idempotente la carga, módulo en `module_name`), `workspace_module` y `site_module`. Migraciones `drizzle/0000` a `0003`; la fase añade cuatro (tramos 3, 5, 14 y 18).
- Cifrado de credenciales con datos asociados (`src/server/crypto/credential-cipher.ts`, `encryptCredentials`, `decryptCredentials`, `reencryptCredentials`) y llavero rotable.
- Repositorio de métricas con `upsertMany` (`src/server/db/repositories/metrics.ts:102`) y función única `isModuleActive` (`src/server/db`), usada por conectores, MCP y trabajador.
- Conectores: `createGuardedRequester` (`src/server/connectors/connector.ts`) comprueba el módulo antes de tocar el transporte; `ConnectorRequest` (`connector.ts:6-9`) tiene hoy solo `url` y `method` (`"GET" | "HEAD"`). `safe-fetch.ts` resuelve y fija la dirección y no sigue redirecciones, pero tiene cabeceras fijas, sin cuerpo, 5 s y 64 KB con truncado silencioso: el tramo 4 lo reescribe.
- Trabajador: `defineJob` y `processJob` (`src/server/worker/jobs.ts`) con carga validada por Zod, descarte con módulo apagado y relanzado para reintento de pg-boss; colas en `src/server/worker/queues.ts`, creadas por el paso de migración con el rol propietario (decisión del 01/12/2026 de la fase 0).
- Registros enumerables: `API_ROUTES` (`src/server/api/routes.ts`, hoy `/health`, `GET /sites`, `POST /sites`, `GET /sites/:id/metrics`) y `MCP_TOOLS` (`src/server/mcp/tools.ts`, hoy `atalaya_ping` y `seo_comprobar_web`). De ellos salen las pruebas de 403 y de aislamiento.
- Alcances (`src/shared/scopes.ts`): `lectura`, `escritura:nucleo`, `escritura:seo`, `escritura:campanas`, `escritura:analiticas`.
- Interfaz: `/webs` (lista con «visto» por dispositivo en `src/lib/seen.ts`), `/webs/nueva`, `/claves-de-api`; componentes en `src/components/ui/` (no existen aún `Select` ni `Combobox`; no hay librería de gráficas en `package.json`).
- Roles de base de datos con permisos mínimos por tabla (`src/server/db/roles.ts`, concesiones por tabla alrededor de la línea 83): cada tabla nueva exige entrada ahí.

## Prerrequisitos externos (los aporta Paulo)

Ninguno bloquea empezar: los tramos 3 a 7 y la lógica de todos los lectores se hacen con dobles. Bloquean la verificación con datos reales.

| # | Prerrequisito | Detalle | Bloquea |
|---|---|---|---|
| P1 | Proyecto de Google Cloud | Activar Analytics Data API, Analytics Admin API, Tag Manager API y Search Console API. Pantalla de consentimiento y cliente OAuth tipo «aplicación web» con URI de redirección de desarrollo (`http://localhost:3060/...`) y de producción. Para que el token de renovación no caduque a los 7 días, la app debe pasar de «Pruebas» a «En producción» (sin verificar sirve para uso propio, con aviso de Google). Cliente OAuth propio, distinto del del acceso (login), con su secreto y sus URIs. Alcances de solo lectura (GA4, GTM y Search Console; Ads en la fase 3 con consentimiento incremental). La app se deja «En producción» sin verificar (decidido el 01/12/2026). | Verificación real de los tramos 8, 9, 10, 11 y 14 y del 26 |
| P2 | Dominio público con HTTPS de Atalaya | Ya no bloquea esta fase: la verificación real se hace en local con la URI de redirección de desarrollo. Lo necesitan la política de privacidad (P2b) y el primer despliegue, que queda fuera de la fase (decidido el 01/12/2026: primero todo en local). | Solicitudes de P5 y primer despliegue; no el tramo 26 |
| P2b | Política de privacidad publicada | En el dominio de Atalaya, antes de enviar las solicitudes. Decidido el 01/12/2026: las solicitudes van a nombre de la empresa de Paulo. | Envío a Meta (y a Google y TikTok si la piden); tramo 2 |
| P7 | URL del MCP de CRMDev y su clave de API | Clave de solo lectura (decidido el 01/12/2026: Paulo la emite así). Se pega en la interfaz de conexiones; nunca en el repositorio ni en `.env`. | Verificación real de los tramos 24 y 25 |
| P3 | Token de Cloudflare | Solo lectura (Analytics:Read y Zone:Read; para Web Analytics, lectura de cuenta). Creado por Paulo y pegado en la interfaz de conexiones, nunca en el repositorio ni en `.env`. | Verificación real del tramo 12 |
| P4 | Proyecto y token de Clarity | Token de exportación de datos del proyecto (JWT) por web. | Verificación real del tramo 13 |
| P5 | Solicitudes de acceso | Google Ads (token de desarrollador y revisión), Meta (revisión de la app para gestionar cuentas de terceros, verificación de empresa) y TikTok (aplicación de desarrolladores). Las prepara el tramo 2; las envía Paulo. Tardan semanas. | Fase 3 (no esta) |
| P6 | Una web real con GA4, GTM, Search Console, Cloudflare y Clarity | Acceso del usuario de Google a las tres propiedades. | Criterio 2 y tramo 26 |

Orden recomendado para Paulo: P5 y P1 el primer día (P5 por los plazos), P3 y P4 mientras se programa, P6 antes del tramo 26; P2 y P2b cuando se quieran enviar las solicitudes de P5.

## Tramos

El detalle de cada tramo (objetivo, ficheros, pasos, pruebas, riesgo y rollback) está en [`phase-01-tramos.md`](phase-01-tramos.md). Son 26 tramos, un commit verificable cada uno, con un solo agente de código a la vez.

| Tramo | Título | Depende de |
|---|---|---|
| 1 | D1 y documentación | nada |
| 2 | Guía de solicitudes de acceso | nada (en paralelo) |
| 3 | Retirada de `registration_state` | 1 |
| 4 | Transporte de lectura (reescritura) | 1 |
| 5 | Esquema de conexiones, cifrado y sincronización | 3 |
| 6 | Motor de sincronización | 4, 5 |
| 7 | Frescura y programación configurable | 6 |
| 8 | OAuth de Google y cuenta | 4, 5 |
| 9 | Recursos de Google y vínculos | 6, 8 |
| 10 | Lector de GA4 | 7, 9 |
| 11 | Lector de Search Console | 7, 9 |
| 12 | Lector de Cloudflare | 6, 7 |
| 13 | Lector de Clarity | 6, 7 |
| 14 | Auditoría de GTM y esquema de etiquetas | 7, 9 |
| 15 | Comprobador de etiquetas por HTML | 6, 14 |
| 16 | Imagen del trabajador con Chromium | 15 |
| 17 | Comprobador con navegador sin interfaz | 15, 16 |
| 18 | Objetivos, alertas y anotaciones | 7, 10 |
| 19 | API REST y MCP | 14, 15, 18 |
| 20 | Interfaz: componentes base y gráfica | 19 (por orden) |
| 21 | Interfaz: ficha de web y conexiones | 9, 19, 20 |
| 22 | Interfaz: analíticas | 19, 20 |
| 23 | Interfaz: etiquetas, alertas, objetivos y anotaciones | 18, 19, 20, 21 |
| 24 | CRMDev: descubrimiento | 4, 5 y P7 |
| 25 | CRMDev: cliente y selección | 21, 24 |
| 26 | Verificación real y cierre | todos |

Migraciones (en serie, numeración que asigna `drizzle-kit generate`, copia previa con `pg_dump`): tramo 3 (retirada de `registration_state`), tramo 5 (conexiones y sincronización), tramo 14 (etiquetas) y tramo 18 (alertas). La tabla de permisos por rol y tabla está en el tramo 5 y la amplían los tramos 14 y 18.

## Orden y dependencias

```
1 ─► 3 ─► 5 ─► 6 ─► 7 ─► 10, 11 (tras 9), 12, 13, 14 ─► 15 ─► 16 ─► 17
1 ─► 4 ─► 5, 8 (4 y 5) ─► 9 (6 y 8)
7 + 10 ─► 18;  14 + 15 + 18 ─► 19 ─► 20 ─► 21 ─► 22, 23 ─► 25 ─► 26
4 + 5 ─► 24 (necesita P7) ─► 25
2 (en paralelo desde el primer día, no bloquea nada)
```

Avance sin Paulo: todo hasta el tramo 25 se construye y prueba con dobles. Con P1 se verifica 8, 9, 10, 11 y 14 contra Google; con P3 y P4, el 12 y el 13; con P7, el 24 y el 25. El tramo 2 es el único que Paulo necesita ya.

Paralelismo: ninguno de código (un solo agente pesado a la vez). `routes.ts`, `tools.ts` y `roles.ts` cambian en tramos distintos y por eso van en serie; `roles.ts` solo lo tocan los tramos 3, 5, 14 y 18.

## Matriz de pruebas

| Capa | Qué se prueba | Herramienta |
|---|---|---|
| Unidad | Normalización de cada lector, recorte a N, posición ponderada, reglas de GTM, evaluación de alertas, frescura, redacción de tokens, esquemas Zod | Vitest |
| Integración | Migraciones y permisos de roles (con prueba de que no sobra ningún `DELETE`), rotación de clave maestra con las dos tablas cifradas, repositorios con aislamiento, motor de sincronización con Postgres de pruebas y pg-boss, OAuth con `state`, matriz de 403 y aislamiento sobre el registro ampliado | Vitest con Postgres de pruebas |
| Obligatorias transversales | Una clave o token no se filtra (canarios en base de datos, logs, `sync_job`, API, MCP, HTML, y `GET /sites/:id/connections`); un módulo o cuenta apagados no hacen peticiones (contador de transporte cero en lectores, listado de recursos, comprobador, navegador, auditoría, CRMDev, trabajo encolado, API y MCP); un texto externo con forma de instrucción aparece solo bajo `datosExternos`; `playwright` no entra en el paquete de la web | Vitest |
| Flujos | Vincular fuentes, ver paneles, search params y navegación atrás, crear regla, anotación y alerta, sesión caducada, axe y teclado | Playwright con transporte doble solo en pruebas |
| Real | Criterios (R) con una web real y revisión manual de cifras | Manual en el tramo 26 |

## Riesgos de la fase

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Reescritura del transporte y «solo GET» relajado para POST de lectura | Media | Alto | Lista cerrada de hosts, rutas y método; `ResponseTooLarge` en vez de truncar; prueba que enumera cada llamada de cada lector |
| La web no puede encolar trabajos (sin acceso a pg-boss) | Alta si no se resuelve | Alto | Tabla `sync_request` con solo `INSERT` y recogida por el trabajador (tramo 6) |
| Filas viejas por top-N cambiante y relectura descartada por `singletonSeconds` | Media | Medio | Reemplazo transaccional por día y fuente; opciones de pg-boss por trabajo; relleno en bloques de 5 días |
| Credenciales de cuenta fuera del cifrado con contexto o de la rotación | Media | Alto | Contexto de cifrado como unión y rotación sobre las dos tablas (tramo 5) |
| Texto externo leído como instrucción por un agente | Media | Alto | `datosExternos` obligatorio por esquema y mensajes de alerta solo con códigos |
| Filtración de tokens de Google, Cloudflare o Clarity | Baja | Alto | Cifrado con datos asociados, access token solo en memoria, redacción, canarios en todas las salidas |
| Retraso de aprobaciones de Ads, Meta y TikTok | Alta | Medio (afecta a la fase 3) | Tramo 2 el primer día |
| Refresh token de Google caduca a los 7 días con la app en «Pruebas» | Alta | Medio | P1 exige pasar a «En producción» (decidido); el aviso «volver a conectar» está en el criterio 8 |
| Límites de Clarity más duros de lo supuesto | Media | Medio | Verificación previa, una foto por día, presupuesto de intentos |
| Zona horaria de GA4 distinta de UTC desfasa un día | Media | Medio | Se guarda la zona de la propiedad, se indica en pantalla y se usa su día; no se mezcla con Cloudflare sin avisar |
| Datos tardíos de GA4 y Search Console | Alta | Bajo | Relectura de una ventana de 3 y 4 días, idempotente |
| Cardinalidad de dimensiones (páginas, consultas) | Media | Medio | N mayores más fila `(otros)`, índices existentes de `metric_daily` |
| Ruido de alertas | Media | Medio | Antirrebote y ventana mínima |
| Navegador sin interfaz en el trabajador (JavaScript ajeno cerca de las credenciales, SSRF, memoria, imagen grande) | Media | Alto | Puntuación 6 de 9. Activo por defecto con el aislamiento como condición de aceptación del tramo 17: sandbox, usuario sin privilegios, subproceso con entorno mínimo, lista de hosts permitidos con `--host-resolver-rules`; respaldo en HTML e interruptor |
| Empaquetado del trabajador con Chromium (sin Dockerfile, `bun build` no empaqueta `playwright-core`) | Alta | Medio | Tramo 16 propio, con `--external` y objetivos `web` y `worker` |
| Días distintos por fuente (GA4 en su zona, Search Console en PT, Cloudflare y Clarity en UTC) | Alta | Medio | `day_basis` por conexión, relectura de la zona y no mezclar series sin indicarlo |
| Contrato desconocido del MCP de CRMDev (sesión, SSE) y SSRF por su URL | Media | Medio | Tramo 24 de descubrimiento, modo JSON, lista cerrada, IP privadas sin excepciones, nueva clave al cambiar la URL |
| Cambio de hora (verano) mueve la lectura | Media | Bajo | Zona de Madrid en el cron, horas 02:00 a 02:59 prohibidas, `unschedule` por `key`, prueba el 28/03/2027 y el 31/10/2027 |
| Alertas duplicadas por reintentos | Media | Bajo | Clave única `(rule_id, period_evaluated)` y bloqueo de la regla |
| Migración destructiva de `registration_state` | Baja | Alto | Tramo 3, solo en local con copia previa; en producción tras el primer despliegue |
| Librería de gráficas pesa o rompe el SSR | Baja | Medio | Prueba de SSR, carga perezosa de la ruta, medir el build |
| Esquemas de APIs que cambian (Cloudflare GraphQL, GTM, Clarity) | Media | Medio | Verificación con documentación vigente al empezar cada tramo y fixtures fieles |
| Archivos grandes (`routes.ts`, `tools.ts`) | Media | Bajo | Dividir por módulo antes de pasar de 1000 líneas |

Marcha atrás general: la fase vive en su rama hasta el cierre. Las migraciones son aditivas; la restauración, desde el `pg_dump` previo. Una fuente se puede desactivar sin código nuevo apagando el módulo o desvinculando la conexión. No hay escrituras externas que deshacer.

## Preguntas abiertas para Paulo

Ninguna. Las preguntas de las rondas anteriores y las cuatro del red team están resueltas (ver «Decisiones», 01/12/2026). Queda un dato operativo que no es decisión: cómo construye hoy Coolify el contenedor del trabajador (tramo 16).

## Decisiones

- 30/11/2026: versión 0.2.0.
- 01/12/2026: **D1 decidida: el registro maestro de clientes y proyectos es CRMDev.** Atalaya toma de ahí clientes y proyectos; las webs siguen con `external_refs`. El tramo 1 de esta fase actualiza `AGENTS.md` (capa 3), la sección 3 del PRD y `PRODUCT.md` con esta decisión, y es el primer commit de la rama. esto queda ampliado por la decisión de más abajo: lectura por el MCP de CRMDev.
- 01/12/2026: detalle por tramos escrito. Propuestas de diseño de este plan pendientes de validar: tabla `provider_account` por espacio para el consentimiento de Google y `connection` como vínculo por web (tramo 3); `POST` de lectura solo mediante lista cerrada de endpoints (tramo 4); Search Console guardado bajo el módulo `analiticas` en esta fase.
- 01/12/2026: respuestas de Paulo a las preguntas abiertas (los números de tramo de estas tres rondas son los de la numeración anterior; la vigente es la de la cuarta ronda).
  1. CRMDev se lee por su MCP vía HTTP, con URL y clave de API cifradas y redactadas en logs, solo lectura y tras la interfaz de conector con interruptor. El tramo 17 pasa a ser lectura por MCP más selección de cliente y proyecto al vincular una web; los nombres de herramientas se descubren con `tools/list`, no se suponen. Nuevo prerrequisito P7.
  2. Google solo lectura (GA4, GTM, Search Console); Ads en la fase 3 con consentimiento incremental; cliente OAuth propio, distinto del del acceso; app en «En producción» sin verificar.
  3. El comprobador de etiquetas usa navegador sin interfaz para confirmar que disparan, en el trabajador (no en la web), con Chromium en su imagen, límites de tiempo y memoria y respaldo en presencia de HTML. Riesgo puntuado como alto (tramo 12).
  4. La lectura diaria es a las 04:00 de Madrid por defecto y configurable por espacio (guardada y validada con Zod, en hora de Madrid y ejecución calculada en UTC). Las alertas solo se ven en la interfaz y por MCP, sin correo.
  5. Gráficas con librería: recomendación Recharts 3 (versión vigente 3.11.3 comprobada el 01/12/2026 y compatible con React 19), añadida con Bun y con tabla alternativa accesible.
  6. Las solicitudes de Ads, Meta y TikTok van a nombre de la empresa de Paulo, tras publicar una política de privacidad (P2b, bloquea el envío a Meta).
  7. `registration_state` se retira dentro de la fase 1 (tramo 19), con copia previa y migración generada, aplicada después de desplegar el código que ya no la usa.
- 01/12/2026: tercera ronda de respuestas de Paulo. (1) La clave de CRMDev se emite de solo lectura (P7) y se mantiene además la lista cerrada de herramientas de lectura aprobadas. (2) Hay 1 GB o más para el trabajador en Coolify: el navegador sin interfaz se activa por defecto al terminar el tramo 12, con el respaldo en HTML y el interruptor. (3) Nada está desplegado y Paulo quiere primero todo en local: la fase entera se desarrolla y verifica en local (Postgres 5460), los criterios con web real se comprueban desde `localhost` contra las APIs reales, P2 deja de bloquear la fase, y el tramo 19 aplica la migración de `registration_state` solo en local con copia previa; en producción se aplicará tras el primer despliegue, fuera de esta fase.
- 01/12/2026: cuarta ronda, tras el red team (`plans/reports/261201-0940-red-team-plan-fase-1.md`, CAUTION). Respuestas de Paulo: (1) el navegador sin interfaz se mantiene **activo por defecto**; el aislamiento (sandbox activo, usuario sin privilegios, subproceso con entorno mínimo sin credenciales ni base de datos, lista de hosts permitidos con `--host-resolver-rules`) es condición de aceptación del tramo 17, no un interruptor apagado. (2) El MCP de CRMDev tiene URL pública con HTTPS: se aplica la regla de IP privadas sin excepciones. (3) El trabajador recibe `DELETE` sobre `metric_daily` y reemplaza en una transacción las filas de la web y la fuente que relee (excepción documentada a «nada borra», que se refiere a plataformas externas). (4) El relleno de 30 días se hace en trabajos de 5 días.
- 01/12/2026: correcciones aplicadas del red team. C1: tramo 4 reescribe el transporte. C2 y C3: tramo 17 con aislamiento y lista de permitidos. C4: `sync_request` (tramo 5) y recogida (tramo 6). A1: opciones de pg-boss por trabajo (tramo 6). A2: reemplazo transaccional (tramos 5 y 6). A3: contexto de cifrado de cuenta y rotación (tramo 5). A4: `oauth_state`, `workspace_setting`, `sync_request` y tabla de permisos (tramo 5). A5: tramos 24 y 25 y modo JSON. A6: regla de `datosExternos` y prueba transversal (tramo 19). A7: tramo 16 con Dockerfile. A8: predicado `isActive` en el requester (tramo 4). M1 a M9 y B1 a B4 recogidos en los tramos 4, 5, 7, 8, 10, 13, 17, 18, 19, 20 y 25 y en los criterios 2, 5, 13, 17, 18, 20 y 22. Tramos partidos: el antiguo 6 en 8 y 9, el 12 en 15, 16 y 17, el 15 en 20 y 21, el 16 en 22 y 23, el 17 en 24 y 25, y el 3 en 3 y 5. La retirada de `registration_state` pasa a ser el tramo 3, antes del esquema nuevo.
- 01/12/2026: hallazgos no aplicados al pie de la letra. (a) A2, alternativa con `generation` sin borrado: descartada porque Paulo eligió conceder `DELETE`. (b) M3: se opta por prohibir las horas 02:00 a 02:59 en lugar de definir el comportamiento en la hora repetida o inexistente; es más simple y se prueba. (c) B3 (Recharts y `useEffect`): sin acción, la regla de lint solo mira código propio, y el peso se mide en el tramo 20. (d) C1 y M1, excepción de loopback para CRMDev: no se añade, porque la URL es pública con HTTPS (decisión 2).
