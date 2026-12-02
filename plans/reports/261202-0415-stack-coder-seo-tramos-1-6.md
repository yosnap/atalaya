# Informe: módulo SEO, tramos 1 a 6

Rama `feat/0.3.0-modulo-seo`. Typecheck, lint y test en verde (86 ficheros, 803 tests). Sin push ni merge.

## Hecho
- Avisos de licencia de open-seo y esquema SEO (palabras, posiciones, auditorías, problemas).
- Salida a DataForSEO solo por el requester protegido: lista cerrada con llamadas de pago que exigen `SpendPermit`.
- Cuenta de DataForSEO verificada con `user_data` (gratuita), con saldo y credenciales cifradas.
- Clave opcional `GOOGLE_PUBLIC_DATA_API_KEY` (CrUX y PageSpeed): redactada en logs y errores; sin ella no sale ninguna petición y el aviso es "Falta la clave de Google para Core Web Vitals".
- Presupuesto (`src/server/seo/budget.ts`): reserva con `pg_advisory_xact_lock` por espacio, confirmación con coste real, liberación al fallar, reservas de más de 24 h contadas como gastadas con aviso, mes natural de Madrid, presupuesto 0 apaga el gasto.

## Decisiones
- La migración 0010 incluye `seo_cost_ledger` y los ajustes de presupuesto y saldo en `workspace_setting`; el tramo 6 solo añade la lógica.
- Ajustes de auditoría por web en `seo_site_setting` (modo, tope de páginas, JavaScript), con tope duro de 1000 páginas.

## Precios (documentación oficial de DataForSEO, 02/12/2026)
SERP orgánico regular 0,002 por SERP de 10 resultados (0,02 por palabra a profundidad 100); On-Page 0,000125 por página y 0,00125 con JavaScript. Las estimaciones llevan un 20 % de margen.

## Concerns y pendiente
- Desajuste precio/presupuesto: 100 palabras diarias cuestan unos 2 USD al día (60 USD al mes), por encima de los 10 USD del presupuesto. El presupuesto frenará las lecturas diarias a mitad de mes; hay que decidir frecuencia (p. ej. semanal) o subir el presupuesto.
- Sin verificar contra la API real: `location_code` de España (2724) y las rutas exactas de `on_page`.
