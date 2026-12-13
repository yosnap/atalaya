# Revisión 0.33.0 Ganancias rápidas I (develop...feat/0.33.0-ganancias-rapidas)

Sin Alto. Permisos y aislamiento verificados (ver al final).

## Medio

M1. src/server/seo/ganancias/vistas.ts:12-17 (enAmbos) y :32-39 (caidas), con CLASIFICADORES en index.ts:14.
Una página que desaparece (por ejemplo 200 clics antes y menos de 10 impresiones ahora) no sale en ninguna vista.
«Páginas que caen» exige `suficiente(a)` en el periodo actual. Solo existe «perdidas» para consultas, no para páginas.
«Deterioro» y «ascensos» tienen el mismo filtro, pero ahí no importa.
El caso más grave (página deindexada o redirigida) queda invisible justo en la vista grave.
Corrección: en `caidas` para páginas, aceptar `a` ausente o con pocas impresiones si `p.clics >= clicsPrevios`.
Tratar `a` como 0 clics con `fila(a, p, clave)`. Si no, documentar en el criterio que no cubre páginas perdidas y añadir esa vista.

M2. src/server/seo/ganancias/index.ts:38.
La regla de no fiabilidad solo cubre «consultas-perdidas» y «nuevas-oportunidades».
Con la lectura de PÁGINAS truncada, «paginas-que-caen» y «paginas-en-ascenso» se calculan sobre intersecciones.
Eso es correcto, pero el recuento mostrado en la lista lateral (ganancias.tsx:132) es de un conjunto potencialmente incompleto sin marca por vista.
Solo hay un aviso global (`g.truncado`), que además se activa también si trunca una lectura ajena a la vista elegida.
Corrección: marcar por vista `incompleto` según las lecturas que usa, y mostrar el recuento como «≥N».
Es menor si el aviso global se considera suficiente.

## Bajo

B1. src/shared/ganancias.ts:167-169 y route ganancias-rapidas.tsx:9.
El plan (R9) promete registrar el `?tipo=` inválido (regla 2.7). `.catch(undefined)` lo traga sin log, y el filtro de vista no se normaliza en la URL (`?tipo=xx` se queda así).
Corrección: `registrarValoresInvalidos` como en Search Console, o redirigir con `replace` al valor válido.

B2. src/server/ui/search-console-functions.ts:94-106 y src/shared/ganancias.ts:172.
`entradaGanancias.parse` con `z.uuid()` lanza ZodError dentro de `runUi`. Un `webId` malformado en la URL da un error genérico, no un 404 de la web. Es lo mismo que en las funciones hermanas, así que es coherente.

B3. src/components/seo/ganancias.tsx:43.
`href={fila.clave}` pinta como enlace cualquier cadena que devuelva Google. GSC devuelve http(s), pero es dato externo (regla 6 de AGENTS).
Corrección: renderizar como enlace solo si `/^https?:\/\//i` y, si no, como texto.

B4. Lectura de la deuda con el plan.
- El plan dice que los umbrales están en `src/server/seo/ganancias/umbrales.ts`, pero el código los tiene en `src/shared/ganancias.ts`. Actualizar el plan.
- El plan dice que las consultas enlazan a Search Console filtrado. La UI solo ofrece «Seguir».

B5. src/server/seo/ganancias/vistas.ts:36 y :46. Comparaciones de flotantes en el límite exacto (`p.clics * (1 - 0.3)`, `* 1.3`).
En valores como 30 clics, 30*1.3 = 39.00000000000001 deja fuera un caso que debería entrar.
Corrección: comparar `a.clics * 10 <= p.clics * 7`, o redondear con un épsilon. Las pruebas actuales usan valores que casualmente cuadran.

B6. src/server/seo/ganancias/lectura.ts:22-27.
Cuatro lecturas en paralelo, cada una consume 1 del límite de 60/min por usuario si falla la caché. Sin single-flight, abrir «Cambios en búsquedas» y «Ganancias» a la vez duplica las peticiones de consulta a Google (ambas leen la misma clave antes de que se guarde).
Impacto bajo: son gratuitas y están limitadas.

## Verificado sin hallazgos

- Permisos: `seccion()` en seo-functions.ts:60-63 exige `esGestorDeEspacio`, así que un colaborador (asesor, informes, historial) recibe `SeoPermissionError` aunque `exigirWeb` no pase permiso. La barra solo muestra la entrada a gestores con SEO activo.
- Aislamiento: `exigirWeb` valida la web contra el espacio. La caché y la propiedad se resuelven con `{workspaceId, siteId}` (hay prueba con dos espacios, ganancias.test.ts:155).
- Módulo apagado y sin conexión: no se llega a Google (`seccion` y `propiedadDe` retornan antes).
- Gasto: solo Search Console (gratuita), sin libro de gasto. El límite por usuario pasa por `antesDeGoogle`, y el error de límite se propaga (`esErrorDeLimite`).
- Truncado: «perdidas» y «nuevas» no se listan si la lectura relevante vino truncada. El caso está probado.
- Rendimiento: mapas por clave, una pasada por vista, 100 filas por vista. Aceptable con 4x25.000 filas.
- `?tipo=` inválido cae a la primera vista (sin error). `(otros)`, claves vacías y posición 0 se ignoran.
- Sin `useEffect`, sin controles nativos, `th scope`, `caption` sr-only, 44 px vía `Button size="sm"` (confirmar en e2e/axe).

Ficheros: todos < 1000 líneas.
