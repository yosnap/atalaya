# Prediction Report: plan de la fase 0 de Atalaya (núcleo, API con claves y MCP)

Objeto: `plans/261130-1939-atalaya-v1/phase-00-nucleo-api-mcp.md` y `plans/261130-1939-atalaya-v1/plan.md`,
ya corregidos tras el red team (`261130-2245-redteam-plan-fase-0.md`). Fecha: 30/11/2026.

## Verdict: CAUTION

El diseño es coherente y no aparece ningún motivo de parada: no hay salto de autenticación sin
mitigación, ni incompatibilidad de arquitectura, ni coste de rendimiento inasumible. Se puede
implementar. Quedan seis huecos de especificación que se corrigen en el propio plan sin tocar el
alcance, y dos decisiones que corresponden a Paulo. El predict es un análisis sobre el texto del
plan: no hay código todavía, así que nada de lo que sigue está probado, solo razonado.

### Agreements

- Las cinco perspectivas coinciden en que probar desde la primera fase el aislamiento por espacio
  de trabajo, el interruptor de módulo y la no filtración de claves es lo correcto: son las tres
  propiedades que más cuesta añadir después.
- Coinciden en que el primer paso del tramo 1 (comprobar Better Auth, TanStack Start y pg-boss con
  Bun como gestor y Node como runtime) es la mayor fuente de incertidumbre, y en que la regla ya
  escrita (parar y subir a Paulo con opciones) es la respuesta adecuada.
- Coinciden en que servir web, API y MCP en un único proceso y puerto (3060) simplifica el
  despliegue en Coolify y no crea un problema de escala para un solo usuario.
- Coinciden en que las escrituras externas fuera de la fase 0 eliminan el riesgo más grave del
  producto en esta entrega.

### Conflicts & Resolutions

| Tema | Arquitectura | Seguridad | Rendimiento | UX | Abogado del diablo | Resolución |
|---|---|---|---|---|---|---|
| Amplitud de la fase 0 (17 criterios, 7 tramos) | Aceptable: las piezas se apoyan entre sí | Prefiere tenerlo todo desde el principio | Indiferente | Indiferente | Demasiado para una persona; `connection` y `metric_daily` no tienen lector real hasta la fase 1 | Decisión de Paulo. Se recomienda mantener el alcance aprobado y ordenar la entrega por tramos verificables. |
| Contadores de límites de peticiones en Postgres | Correcto: sin Redis, una sola pieza | Imprescindible que sobrevivan a reinicios | Una escritura por petición; aceptable con el volumen previsto | — | Contadores en memoria bastarían con una sola réplica | Postgres, como dice el plan. En memoria se pierden al redesplegar y fallarían con una segunda réplica. |
| Ruta de métricas en la fase 0 | Hace falta: el criterio 7 la exige y el tramo 4 no la define | Debe filtrar por espacio y por interruptor | Paginada | — | No hay datos que leer todavía | Se añade una ruta mínima de lectura; devuelve vacío con aviso cuando el módulo está apagado. |
| Rescate de contraseña por línea de órdenes | Sencillo | Correcto: sin eco y sin argumento | — | Incómodo dentro de un contenedor de Coolify | Un enlace por correo sería más cómodo | Se mantiene (decisión de Paulo de la ronda A). Se documenta que exige terminal interactiva. |
| Rechazo de HTTP con 400 | — | Correcto: una clave enviada en claro está comprometida | — | Un fallo de configuración del proxy deja toda la API en 400 | Redirigir sería más tolerante | Se mantiene el 400. Se documenta la variable de proxies de confianza y se prueba. |
| Tabla propia de claves frente al complemento de Better Auth | Depende de la comprobación del tramo 1 | Exige hash SHA-256, prefijo visible y alcances propios | Una consulta indexada por petición | — | El complemento puede no encajar con alcances y espacios | Se decide con el resultado de la comprobación; si no encaja, se sube a Paulo. |

### Risk Summary

| Riesgo | Gravedad | Señal temprana | Mitigación |
|---|---|---|---|
| El criterio 7 no se puede verificar porque no existe ruta de métricas en el tramo 4. | Alta | Ya es cierto en el texto del plan. | Añadir al tramo 4 una ruta de lectura de `metric_daily` con alcance `lectura`. |
| La prueba del criterio 8 («recorre todas las rutas y herramientas») se queda corta si la lista se mantiene a mano. | Alta | Una ruta nueva pasa sin prueba de aislamiento. | Registro enumerable de rutas y herramientas con alcance y módulo; la prueba y la matriz de 403 salen de él. |
| La lista de proxies de confianza mal configurada tras Coolify hace que toda petición parezca HTTP. | Alta | 400 en todas las llamadas a la API nada más desplegar. | Variable de entorno documentada, prueba con cabecera desde una IP de confianza y desde una que no lo es. |
| Alguna de las comprobaciones del primer paso falla (Better Auth, TanStack Start o pg-boss con Bun y Node). | Alta | Error de instalación o de arranque en el andamiaje. | Ya previsto: parar y subir a Paulo con opciones antes de seguir. |
| Las migraciones se ejecutan con el rol de la web o del trabajador y no hay rol propietario. | Media | La web necesita permisos de `CREATE` o `ALTER` para arrancar. | Tercer rol, propietario y migrador, usado solo en el paso de migración. |
| El rescate de contraseña falla en producción porque la lectura sin eco necesita terminal. | Media | El comando termina sin pedir la contraseña. | Documentar la ejecución interactiva en el contenedor; el comando falla con mensaje claro si no hay terminal. |
| Pérdida de la clave maestra de cifrado o del valor de `ATALAYA_ADMIN_EMAIL`. | Media | Credenciales ilegibles tras recrear el servicio. | Custodia documentada en el `README.md` y copia fuera del servidor. |
| La clave de API se muestra una sola vez y se pierde. | Baja | Se crean claves repetidas para el mismo uso. | Aviso claro en la interfaz, botón de copiar y revocación sencilla. |
| El coste por petición (hash de la clave, consulta, interruptor efectivo y contador) crece. | Baja | Latencia de `GET /health` por encima de lo esperado en local. | Índice por hash, interruptor resuelto en una consulta, una sola escritura para el contador. |
| La fase se alarga y la interfaz se queda fuera. | Media | El tramo 6 no ha empezado al terminar el 5 y el 7. | Ya previsto: cerrar la 0.1.0 sin interfaz y sacarla como 0.1.1. |

### Recommendations

1. Añadir al tramo 4 una ruta mínima de lectura de métricas, porque el criterio 7 la da por
   existente y hoy no hay nada que la defina.
2. Definir un registro enumerable de rutas y de herramientas MCP, con su alcance y su módulo, del
   que salgan la prueba de aislamiento, la matriz de 403 y `tools/list`. Evita que una ruta nueva
   quede sin cubrir.
3. Separar un rol de base de datos propietario para las migraciones, además de los de la web y el
   trabajador, para que ningún proceso en servicio pueda alterar el esquema.
4. Precisar la comprobación de los límites de peticiones: lo relevante es que los contadores sean
   compartidos y sobrevivan a reinicios, no que el trabajador participe, porque no sirve HTTP.
5. Documentar la variable de proxies de confianza y la ejecución interactiva del rescate de
   contraseña, que son los dos puntos donde el despliegue en Coolify puede fallar sin que el
   código esté mal.
6. Mantener el alcance aprobado de la fase 0. La alternativa de diferir `connection` y
   `metric_daily` a la fase 1 ahorra poco y deja sin probar el interruptor de módulo sobre datos.

Las recomendaciones 1 a 5 se han aplicado al plan como correcciones de especificación. La 6 no
cambia nada y queda como decisión de Paulo.

## Preguntas sin resolver

- ¿Se mantiene el alcance completo de la fase 0 o se difieren `connection` y `metric_daily` a la
  fase 1? Recomendación: mantenerlo.
- ¿Las claves de API usan el complemento de Better Auth o una tabla propia? Depende de la
  comprobación del primer paso del tramo 1; no se puede responder antes.
