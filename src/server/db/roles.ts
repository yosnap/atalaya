import type { Pool } from "pg";

/**
 * Roles de base de datos con permisos mínimos.
 * - Propietario del esquema: crea y altera tablas, solo en el paso de migración.
 * - `web`: lo que necesitan la web, la API y el MCP.
 * - `worker`: lo que necesita el trabajador.
 * Ni la web ni el trabajador pueden crear ni alterar tablas.
 */

export interface RoleCredentials {
  name: string;
  password: string;
}

type Privilegio = "SELECT" | "INSERT" | "UPDATE" | "DELETE";
const DML: Privilegio[] = ["SELECT", "INSERT", "UPDATE", "DELETE"];

type MapaDePermisos = Record<string, Privilegio[]>;

/**
 * Permisos por tabla del esquema `public`. Toda tabla nueva debe aparecer aquí (una
 * prueba lo comprueba): lo que no está listado no se concede a nadie.
 */
export const PERMISOS_WEB: MapaDePermisos = {
  user: DML,
  session: DML,
  account: DML,
  verification: DML,
  organization: DML,
  member: DML,
  workspace_api_key: ["SELECT", "INSERT", "UPDATE"],
  site: DML,
  site_external_ref: DML,
  // Ninguna de estas tablas da DELETE a la web: las cuentas y conexiones se revocan, no se borran.
  provider_account: ["SELECT", "INSERT", "UPDATE"],
  connection: ["SELECT", "INSERT", "UPDATE"],
  oauth_state: ["SELECT", "INSERT", "UPDATE"],
  workspace_setting: ["SELECT", "INSERT", "UPDATE"],
  sync_request: ["SELECT", "INSERT"],
  sync_job: ["SELECT"],
  workspace_module: DML,
  site_module: DML,
  // La web solo lee las métricas; las carga el trabajador.
  metric_daily: ["SELECT"],
  // Los hallazgos y las comprobaciones los escribe el trabajador; la web elige las páginas clave.
  gtm_finding: ["SELECT"],
  tag_check: ["SELECT"],
  goal: ["SELECT", "INSERT", "UPDATE"],
  alert_rule: ["SELECT", "INSERT", "UPDATE"],
  annotation: ["SELECT", "INSERT", "UPDATE"],
  alert_event: ["SELECT", "UPDATE"],
  site_key_page: ["SELECT", "INSERT", "UPDATE"],
  rate_limit_counter: DML,
  // SEO: la web gestiona palabras clave y ajustes y solicita auditorías; las posiciones las escribe el trabajador.
  // Los problemas los escribe el trabajador (detección) y la web solo los actualiza para resolver o ignorar a mano.
  // Las palabras clave se desactivan, no se borran: ninguna de estas tablas da DELETE.
  seo_site_setting: ["SELECT", "INSERT", "UPDATE"],
  seo_keyword: ["SELECT", "INSERT", "UPDATE"],
  seo_rank: ["SELECT"],
  seo_audit: ["SELECT", "INSERT"],
  // Detalle del rastreo: solo lectura para la web; escribe el trabajador.
  seo_page: ["SELECT"],
  seo_link: ["SELECT"],
  seo_link_source: ["SELECT"],
  seo_image: ["SELECT"],
  seo_image_source: ["SELECT"],
  seo_audit_check_count: ["SELECT"],
  seo_issue: ["SELECT", "UPDATE"],
  seo_cost_ledger: ["INSERT", "SELECT", "UPDATE"],
  // Interruptor de cada función de pago por web: la web lo enciende y apaga; nunca se borra.
  seo_site_feature: ["SELECT", "INSERT", "UPDATE"],
  seo_site_exclusion: ["SELECT", "INSERT", "UPDATE"],
  // La web gestiona investigación (con poda al insertar: DELETE solo para podar el histórico de 500 filas),
  // competidores y preguntas de GEO; los rankings, tareas y menciones los escribe el trabajador.
  // Competidores y preguntas se desactivan, nunca se borran: sin DELETE.
  seo_keyword_research: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  seo_competitor: ["SELECT", "INSERT", "UPDATE"],
  seo_competitor_ranking: ["SELECT"],
  seo_backlink_snapshot: ["SELECT"],
  seo_backlink_domain: ["SELECT"],
  seo_llm_question: ["SELECT", "INSERT", "UPDATE"],
  seo_llm_task: ["SELECT"],
  seo_llm_mention: ["SELECT"],
  // Asesor con IA: la web gestiona sus conversaciones y planes, y apunta cada llamada antes de hacerla.
  // DELETE solo en la conversación que el propio usuario borra (mensajes y planes caen en cascada).
  seo_advisor_thread: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  seo_advisor_message: ["SELECT", "INSERT"],
  seo_advisor_plan: ["SELECT", "INSERT"],
  // Adjuntos del chat: la web los sube, los liga al mensaje y limpia los que quedaron pendientes; el trabajador no los toca.
  seo_advisor_attachment: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  ai_call: ["SELECT", "INSERT", "UPDATE"],
  // Escrituras con confirmación: la web previsualiza, aplica y apunta la auditoría. Sin DELETE: caducar es un estado
  // y la auditoría no se toca ni se borra.
  pending_action: ["SELECT", "INSERT", "UPDATE"],
  audit_log: ["SELECT", "INSERT"],
  // Campañas: la web descubre y liga cuentas; las campañas y los tipos de cambio los escribe el trabajador.
  // Las cuentas se retiran con `status`, nunca se borran.
  ad_account: ["SELECT", "INSERT", "UPDATE"],
  ad_campaign: ["SELECT"],
  fx_rate_daily: ["SELECT"],
  // Informes: la web gestiona informes, enlaces, códigos y sesiones; el trabajador planifica y envía.
  // DELETE solo en códigos y sesiones: purga diaria de los caducados (excepción aceptada el 02/12/2026).
  report: ["SELECT", "INSERT", "UPDATE"],
  report_link: ["SELECT", "INSERT", "UPDATE"],
  report_access_code: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  report_session: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  report_delivery: ["SELECT"],
  report_recipient_state: ["SELECT", "INSERT", "UPDATE"],
  report_branding: ["SELECT", "INSERT", "UPDATE"],
  report_ai_summary: ["SELECT"],
  // PDF temporal: la web pide (INSERT) y sirve (SELECT); el trabajador lo genera y purga los caducados.
  report_pdf: ["SELECT", "INSERT", "UPDATE"],
  // Colaboradores: la web invita y revoca. Sin DELETE: revocar es un estado y la invitación usada se marca.
  site_collaborator: ["SELECT", "INSERT", "UPDATE"],
  collaborator_invitation: ["SELECT", "INSERT", "UPDATE"],
  // Preferencias de interfaz por usuario (grupos plegados de la barra): la web las lee y escribe; el trabajador no las usa.
  // Sin DELETE: una preferencia se sobrescribe.
  user_ui_preference: ["SELECT", "INSERT", "UPDATE"],
  // Search Console: la web guarda la lectura cruda (12 h) y las métricas de «Enriquecer». Sin DELETE: con el tope de
  // entradas alcanzado se sobrescribe la más antigua y el trabajador poda las caducadas.
  gsc_report_cache: ["SELECT", "INSERT", "UPDATE"],
  gsc_query_enrichment: ["SELECT", "INSERT", "UPDATE"],
  // Disponibilidad: la web lee las comprobaciones e incidentes que escribe el trabajador, fija el intervalo y gestiona las
  // URLs vigiladas de Core Web Vitals (se desactivan, nunca se borran). Sin DELETE en ninguna.
  uptime_setting: ["SELECT", "INSERT", "UPDATE"],
  uptime_check: ["SELECT"],
  uptime_incident: ["SELECT"],
  cwv_watched_url: ["SELECT", "INSERT", "UPDATE"],
  cwv_url_reading: ["SELECT"],
  // Indexación: la web lee el estado y marca `requested_at` al pedir inspeccionar una URL; sin DELETE.
  seo_url_index_status: ["SELECT", "INSERT", "UPDATE"],
};

export const PERMISOS_TRABAJADOR: MapaDePermisos = {
  organization: ["SELECT"],
  site: ["SELECT"],
  workspace_module: ["SELECT"],
  site_module: ["SELECT"],
  provider_account: ["SELECT", "UPDATE"],
  connection: ["SELECT", "UPDATE"],
  // Limpieza de estados caducados.
  oauth_state: ["SELECT", "DELETE"],
  workspace_setting: ["SELECT"],
  sync_request: ["SELECT", "UPDATE"],
  sync_job: ["SELECT", "INSERT", "UPDATE"],
  // DELETE: reemplazo transaccional del conjunto leído de una web y fuente (excepción a «nada borra»,
  // que se refiere a plataformas externas).
  metric_daily: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  gtm_finding: ["SELECT", "INSERT", "UPDATE"],
  tag_check: ["SELECT", "INSERT", "UPDATE"],
  goal: ["SELECT"],
  alert_rule: ["SELECT"],
  annotation: ["SELECT"],
  alert_event: ["SELECT", "INSERT", "UPDATE"],
  site_key_page: ["SELECT"],
  seo_site_setting: ["SELECT"],
  seo_keyword: ["SELECT"],
  seo_rank: ["SELECT", "INSERT", "UPDATE"],
  // INSERT: la auditoría mensual la programa el trabajador; las demás las solicita la web.
  seo_audit: ["SELECT", "INSERT", "UPDATE"],
  // El detalle de las auditorías se reemplaza entero por auditoría y se poda a las dos últimas terminadas: de ahí el DELETE.
  seo_page: ["SELECT", "INSERT", "DELETE"],
  seo_link: ["SELECT", "INSERT", "DELETE"],
  seo_link_source: ["SELECT", "INSERT", "DELETE"],
  seo_image: ["SELECT", "INSERT", "DELETE"],
  seo_image_source: ["SELECT", "INSERT", "DELETE"],
  seo_audit_check_count: ["SELECT", "INSERT", "DELETE"],
  seo_issue: ["SELECT", "INSERT", "UPDATE"],
  seo_cost_ledger: ["SELECT", "INSERT", "UPDATE"],
  // El trabajador solo lee los interruptores: apagado, no encola ni lee.
  seo_site_feature: ["SELECT"],
  seo_site_exclusion: ["SELECT"],
  // Poda de la caché de Search Console caducada.
  gsc_report_cache: ["SELECT", "DELETE"],
  // El trabajador lee competidores y preguntas confirmadas, y escribe rankings, tareas y menciones.
  // DELETE en rankings: reemplazo transaccional del conjunto semanal releído (excepción como `metric_daily`).
  seo_competitor: ["SELECT", "UPDATE"],
  seo_competitor_ranking: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  seo_backlink_snapshot: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  seo_backlink_domain: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  seo_llm_question: ["SELECT"],
  seo_llm_task: ["SELECT", "INSERT", "UPDATE"],
  seo_llm_mention: ["SELECT", "INSERT", "UPDATE"],
  ad_account: ["SELECT", "UPDATE"],
  ad_campaign: ["SELECT", "INSERT", "UPDATE"],
  fx_rate_daily: ["SELECT", "INSERT"],
  report: ["SELECT", "UPDATE"],
  // El envío programado regenera el enlace que caduca en menos de 14 días y revoca sus sesiones.
  report_link: ["SELECT", "INSERT", "UPDATE"],
  // La purga diaria de caducados corre en el trabajador: DELETE solo en códigos y sesiones.
  report_access_code: ["SELECT", "DELETE"],
  report_session: ["SELECT", "UPDATE", "DELETE"],
  report_delivery: ["SELECT", "INSERT", "UPDATE"],
  report_recipient_state: ["SELECT", "INSERT", "UPDATE"],
  report_branding: ["SELECT"],
  report_ai_summary: ["SELECT", "INSERT"],
  report_pdf: ["SELECT", "UPDATE", "DELETE"],
  // Disponibilidad: el trabajador sondea, abre y cierra incidentes y poda las comprobaciones de más de 90 días (DELETE).
  uptime_setting: ["SELECT"],
  uptime_check: ["SELECT", "INSERT", "DELETE"],
  uptime_incident: ["SELECT", "INSERT", "UPDATE"],
  cwv_watched_url: ["SELECT"],
  cwv_url_reading: ["SELECT", "INSERT", "UPDATE"],
  seo_url_index_status: ["SELECT", "INSERT", "UPDATE"],
};

/** Tablas del esquema `public` que ningún rol de ejecución puede tocar. */
export const TABLAS_SIN_PERMISOS = new Set<string>();

const IDENTIFICADOR = /^[a-z_][a-z0-9_]{0,62}$/;

export function quoteIdent(nombre: string): string {
  if (!IDENTIFICADOR.test(nombre)) throw new Error(`Identificador de base de datos no válido: ${nombre}`);
  return `"${nombre}"`;
}

/** Crea los roles de web y trabajador si no existen y fija sus atributos y su contraseña. */
export async function ensureRoles(owner: Pool, roles: { web: RoleCredentials; worker: RoleCredentials }): Promise<void> {
  if (roles.web.name === roles.worker.name) throw new Error("Los roles de la web y del trabajador deben ser distintos.");
  for (const rol of [roles.web, roles.worker]) {
    quoteIdent(rol.name);
    const existe = await owner.query("select 1 from pg_roles where rolname = $1", [rol.name]);
    const verbo = existe.rowCount === 0 ? "create" : "alter";
    // El servidor escapa nombre y contraseña; la sentencia no pasa por ningún log. La contraseña
    // sale de la URL de conexión, así que rotarla en el entorno y migrar mantiene el rol al día.
    const sentencia = await owner.query<{ sql: string }>(
      `select format('${verbo} role %I login nosuperuser nocreatedb nocreaterole noinherit password %L', $1::text, $2::text) as sql`,
      [rol.name, rol.password],
    );
    await owner.query(sentencia.rows[0]!.sql);
  }
}

function concesiones(rol: string, permisos: MapaDePermisos): string[] {
  return Object.entries(permisos).map(
    ([tabla, privilegios]) => `grant ${privilegios.join(", ")} on public.${quoteIdent(tabla)} to ${quoteIdent(rol)}`,
  );
}

/**
 * Deja exactamente los permisos de los mapas: revoca todo y vuelve a conceder. Se ejecuta
 * en cada migración, así que las tablas nuevas quedan cubiertas sin permisos por defecto.
 */
export async function applyGrants(
  owner: Pool,
  roles: { web: string; worker: string },
  pgbossSchema: string,
): Promise<void> {
  const { rows } = await owner.query<{ base: string }>("select current_database() as base");
  const base = quoteIdent(rows[0]!.base);
  const web = quoteIdent(roles.web);
  const worker = quoteIdent(roles.worker);
  const boss = quoteIdent(pgbossSchema);

  const sentencias = [
    `revoke create on schema public from public`,
    `revoke all on database ${base} from public`,
    `grant connect on database ${base} to ${web}, ${worker}`,
    `revoke all on schema public from ${web}, ${worker}`,
    `grant usage on schema public to ${web}, ${worker}`,
    `revoke all on all tables in schema public from ${web}, ${worker}`,
    `revoke all on all sequences in schema public from ${web}, ${worker}`,
    ...concesiones(roles.web, PERMISOS_WEB),
    ...concesiones(roles.worker, PERMISOS_TRABAJADOR),
    // pg-boss: solo el trabajador opera sobre su esquema.
    `revoke all on schema ${boss} from ${web}, ${worker}`,
    `revoke all on all tables in schema ${boss} from ${web}, ${worker}`,
    `grant usage on schema ${boss} to ${worker}`,
    `grant select, insert, update, delete on all tables in schema ${boss} to ${worker}`,
    `grant usage, select, update on all sequences in schema ${boss} to ${worker}`,
    `grant execute on all functions in schema ${boss} to ${worker}`,
  ];
  for (const sentencia of sentencias) await owner.query(sentencia);
}
