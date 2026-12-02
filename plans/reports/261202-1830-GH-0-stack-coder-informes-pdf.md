# Informe: PDF, correo con logo e interruptor de IA

Rama `feat/0.5.0-informes`. Tres commits: PDF, interruptor de IA y logo en el correo.

## Hecho
- PDF: tabla `report_pdf` (migración 0018), hijo `pdf-child.mjs` con Chromium aislado (sandbox, sin JavaScript, sin red, 30 s y 10 MB), trabajador que recoge pendientes cada minuto, descarga en panel y página pública (con sesión de código, 5 por minuto por sesión, `attachment` y `no-store`).
- Interruptor de IA por espacio: columna `ai_summaries_enabled` (migración 0019, con copia previa en `backups/`), comprobada antes de crear el proveedor.
- Logo en el correo: adjunto en línea con `cid:logo-marca`, solo PNG o JPEG en `data:`; `attachments` añadido al esquema y cliente de Resend.
- Pruebas nuevas: render HTML escapado, lanzador del PDF, Chromium real sin peticiones de red, almacén y filtro por espacio, interruptor de IA, logo del correo.

## Sin hacer: enlace reutilizable y reentrada tras Resend
`links.ts` guarda solo el hash del token, así que un token ya emitido no se puede reutilizar. Hoy cada envío regenera el enlace y revoca el anterior; si el proceso cae tras llamar a Resend, el reintento (misma clave de idempotencia) devuelve el correo original, cuyo enlace ya está revocado por el nuevo.
Propuesta: derivar el token como HMAC de una clave del servidor y el id del enlace. Se puede recomputar para reutilizarlo sin guardar nada en claro, y el hash guardado sigue igual. Cambia la emisión de enlaces (pieza de seguridad), por eso se devuelve al orquestador.

## Preocupaciones
- El PDF tarda hasta un minuto en estar listo por el cron del trabajador.
- No hay control del interruptor de IA en la pantalla de ajustes.
- Hay que aplicar las migraciones 0018 y 0019 en producción tras `pg_dump`.

## Ampliación (02/12/2026): token derivado e interruptor de IA

- Token del enlace derivado: HMAC-SHA256 del id del enlace con una subclave HKDF del llavero (etiqueta `atalaya-enlaces-v1`, sin variable de entorno nueva). En la base solo se guarda el hash. `ensureLink` reutiliza el enlace activo si le quedan más de 14 días y su token recomputado coincide con el hash; si no, lo regenera con `issueLink`. `deliverReport` usa `ensureLink`, así que un reintento tras la llamada a Resend no revoca el enlace ya enviado. Consecuencia documentada en el README: retirar la versión más baja del llavero revoca todos los enlaces.
- Pruebas: derivación y hash, reutilización, regeneración a 14 días y con caducidad, reentrada tras caída sin revocar, y que el token no aparece en los logs.
- Interruptor de IA: pantalla `/ajustes/resumenes-ia` (enlace en la barra lateral), con `Checkbox` de `@/components/ui`, TanStack Query, sin `useEffect`, cursor `pointer`, solo gestores. Prueba e2e con teclado y accesibilidad.
- Verificación: suite completa 1205 pruebas en verde, typecheck, lint, build y e2e de informes y marca en el puerto 3061.
