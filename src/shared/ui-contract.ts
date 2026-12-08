import type { DesgloseUi, SerieMetricaUi } from "./analiticas";
import type { CollaboratorPermission } from "./collaborators";
import type { ConnectionSource } from "./connection-sources";
import type { Scope } from "./scopes";
import type { SeoIssueSeverity } from "./seo";

/** Módulos de datos de una web. */
export type ModuloWeb = "seo" | "analiticas" | "campanas";

export type CodigoErrorUi =
  | "sesion_caducada"
  | "sin_permiso"
  | "invitacion_no_valida"
  | "credenciales_invalidas"
  | "correo_no_enviado"
  | "demasiadas_peticiones"
  | "validacion"
  | "dominio_duplicado"
  | "referencia_duplicada"
  | "no_encontrada"
  | "crmdev_no_disponible"
  | "asesor_modulo"
  | "asesor_interruptor"
  | "asesor_superficie"
  | "asesor_credenciales"
  | "asesor_sin_datos"
  | "asesor_tope"
  | "dataforseo_sin_cuenta"
  | "cambio_estado_cambiado"
  | "cambio_cuenta_cambiada"
  | "cambio_cerrado"
  | "cambio_limite"
  | "cambio_rechazado"
  | "interno";

/** Error que ve la interfaz: mensaje concreto para la persona; el detalle técnico va al registro. */
export interface ErrorUi {
  code: CodigoErrorUi;
  message: string;
  /** Mensajes por campo (`name`, `domain`, `scopes`...) para mostrarlos junto al campo. */
  fields?: Record<string, string[]>;
}

export type ResultadoUi<T> = { ok: true; data: T } | { ok: false; error: ErrorUi };

export interface EspacioUi {
  workspaceId: string;
  workspaceName: string;
  userName: string;
  /** Si es gestor del espacio: la barra lateral y las secciones de gestión solo existen para ellos. */
  esGestor: boolean;
}

/** Un evento del historial de seguimiento: una alerta o una lectura de fuente terminada. */
export interface EventoHistorialUi {
  id: string;
  tipo: "alerta" | "lectura";
  /** Texto en claro del suceso (la etiqueta de la alerta o «Lectura de …»). */
  titulo: string;
  /** Fuente afectada (la de la alerta o la leída); null si no aplica. */
  fuente: string | null;
  /** Instante en ISO 8601 (UTC). */
  fecha: string;
  estado: "abierta" | "resuelta" | "correcta" | "error";
  detalle: string | null;
}

export interface HistorialUi {
  web: { id: string; name: string; domain: string };
  /** Máximo 200 eventos, del más reciente al más antiguo. */
  eventos: EventoHistorialUi[];
  estado: "todas" | "abiertas" | "resueltas";
  desde: string | null;
  hasta: string | null;
}

export interface CrmdevWebUi {
  /** Logo (URL https) del proyecto vinculado, o el del cliente si el proyecto no tiene; null si ninguno. */
  logo: string | null;
  clientName: string | null;
  projectName: string | null;
}

export interface WebUi {
  id: string;
  name: string;
  domain: string;
  /** Instantes en ISO 8601 (UTC). */
  createdAt: string;
  updatedAt: string;
  lastReadAt: string | null;
  modules: ModuloWeb[];
  /** Peor estado de frescura entre sus fuentes; `sin_fuentes` si no tiene ninguna conectada. */
  estado: EstadoWebUi;
  /** Alertas abiertas que la persona aún no ha visto. */
  alertasSinVer: number;
  /** Vínculo con CRMDev si lo tiene; null si no. Sale de lo guardado, sin consulta a CRMDev. */
  crmdev: CrmdevWebUi | null;
}

/** Colaborador de una web: la persona, sus permisos y el estado de su acceso. */
/** Filtros del historial en la URL (2.14): estado de las alertas y rango de fechas AAAA-MM-DD. */
export interface FiltrosHistorialUi {
  estado: "todas" | "abiertas" | "resueltas";
  desde: string | null;
  hasta: string | null;
}

export interface ColaboradorUi {
  id: string;
  userId: string;
  nombre: string;
  email: string;
  permisos: CollaboratorPermission[];
  state: "activo" | "revocado";
  invitedAt: string | null;
  revokedAt: string | null;
}

/** Invitación pendiente de una web: a quién se envió, con qué permisos y cuándo caduca. */
export interface InvitacionPendienteUi {
  id: string;
  email: string;
  permisos: CollaboratorPermission[];
  createdAt: string;
  expiresAt: string;
}

export interface ColaboradoresUi {
  colaboradores: ColaboradorUi[];
  pendientes: InvitacionPendienteUi[];
}

/** Datos mínimos de la invitación que ve quien abre el enlace (página pública). */
export interface InvitacionPublicaUi {
  web: string;
  email: string;
  permisos: CollaboratorPermission[];
  expiresAt: string;
}

export type EstadoFuenteUi = "al_dia" | "desfasado" | "sin_datos" | "error" | "desconectada";
export type EstadoWebUi = EstadoFuenteUi | "sin_fuentes";

/** Fila de la tabla de la portada de inicio: lo justo para reconocer la web y su estado. */
export interface WebInicioUi {
  id: string;
  name: string;
  domain: string;
  estado: EstadoWebUi;
  modules: ModuloWeb[];
  /** Instante ISO 8601 (UTC) de la última lectura, o null si no hay. */
  lastReadAt: string | null;
  /** Instante ISO 8601 (UTC) del último cambio de la web: ordena la tabla de la portada. */
  updatedAt: string;
  alertasSinVer: number;
}

/** Portada de inicio: una sola llamada con todo lo que la pantalla necesita. */
export interface InicioUi {
  webs: { total: number; conDatos: number; sinFuentes: number };
  /** Alertas abiertas sin ver de todo el espacio. */
  sinVer: number;
  /** Peor estado por plataforma y en cuántas webs, con los módulos apagados fuera. */
  fuentes: { plataforma: ConnectionSource; estado: EstadoFuenteUi; webs: number }[];
  seo: { total: number; porGravedad: Record<SeoIssueSeverity, number>; websConProblemas: number };
  /** Últimas alertas abiertas sin ver. `source` y `code` se resuelven en la interfaz, no en el servidor. */
  cambios: { id: string; siteId: string; web: string; source: ConnectionSource | null; code: string; cuando: string }[];
  websRecientes: WebInicioUi[];
  /** Cuántas webs tienen cada módulo encendido (contadas sobre todas, no solo sobre las de la tabla). */
  modulos: Record<ModuloWeb, number>;
  proximoEnvio: { web: string; informe: string; cuando: string } | null;
  puedeGestionar: boolean;
}

export const ETIQUETA_FUENTE: Record<string, string> = {
  ga4: "Google Analytics 4",
  gtm: "Google Tag Manager",
  search_console: "Search Console",
  cloudflare: "Cloudflare",
  clarity: "Microsoft Clarity",
};

export const ETIQUETA_ALERTA: Record<string, string> = {
  umbral_superado: "Un valor ha superado su umbral",
  umbral_no_alcanzado: "Un valor no ha llegado a su umbral",
  variacion_sube: "Una métrica ha subido más de lo esperado",
  variacion_baja: "Una métrica ha bajado más de lo esperado",
  objetivo_no_cumplido: "Un objetivo no se está cumpliendo",
  fuente_desfasada: "Una fuente lleva días sin datos nuevos",
  zona_horaria_cambiada: "Ha cambiado la zona horaria de la propiedad de GA4",
};

export interface FuenteFichaUi {
  connectionId: string;
  source: string;
  label: string | null;
  estado: EstadoFuenteUi;
  ultimoDia: string | null;
  ultimaLecturaOk: string | null;
}

export interface KpiUi {
  id: string;
  source: string;
  nombre: string;
  /** Suma de los últimos 30 días con datos. */
  valor: number;
  /** Zona del día de la fuente. */
  baseDia: string;
}

export interface AlertaUi {
  id: string;
  code: string;
  createdAt: string;
  seen: boolean;
}

export interface FichaWebUi {
  web: { id: string; name: string; domain: string };
  desde: string;
  hasta: string;
  fuentes: FuenteFichaUi[];
  kpis: KpiUi[];
  alertas: AlertaUi[];
  puedeGestionar: boolean;
  /** Permisos de colaborador en esta web; `null` para un gestor (ve toda la web). */
  permisos: string[] | null;
}

export interface ConexionUi {
  id: string;
  source: string;
  status: string;
  label: string | null;
  providerAccountId: string | null;
  lastErrorCode: string | null;
  lastOkAt: string | null;
}

export interface CuentaGoogleUi {
  id: string;
  label: string;
  email: string | null;
  status: string;
}

export interface ConexionesUi {
  web: { id: string; name: string; domain: string };
  conexiones: ConexionUi[];
  cuentasGoogle: CuentaGoogleUi[];
  googleConfigurado: boolean;
  puedeGestionar: boolean;
}

export interface ClaveUi {
  id: string;
  name: string;
  prefix: string;
  scopes: Scope[];
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
}

export interface ClaveEmitidaUi extends ClaveUi {
  /** Clave completa: solo existe en esta respuesta. */
  key: string;
}

/** Texto de cada módulo, tal como lo ve la persona. */
export const ETIQUETA_MODULO: Record<ModuloWeb, string> = {
  seo: "SEO",
  analiticas: "Analítica",
  campanas: "Campañas",
};

export const ETIQUETA_ALCANCE: Record<Scope, string> = {
  lectura: "Lectura",
  "escritura:nucleo": "Escritura del núcleo",
  "escritura:seo": "Escritura de SEO",
  "escritura:campanas": "Escritura de campañas",
  "escritura:analiticas": "Escritura de analítica",
};

/** Pantalla de analíticas de una web para una fuente y un periodo. */
export interface AnaliticasUi {
  web: { id: string; name: string; domain: string };
  periodo: string;
  fuente: string;
  /** Rango de días consultado (`AAAA-MM-DD`), contado en Madrid; cada fuente guarda su día en su propia zona. */
  desde: string;
  hasta: string;
  comparando: boolean;
  /** Estado de cada fuente de métricas de la web, para el aviso de las que faltan o fallan. */
  fuentes: FuenteFichaUi[];
  /** Fuente pedida: su conexión, o `null` si la web no la tiene enlazada. */
  conexion: (FuenteFichaUi & { baseDia: string; conectada: boolean }) | null;
  moduloActivo: boolean;
  series: SerieMetricaUi[];
  desgloses: DesgloseUi[];
  anotaciones: { dia: string; texto: string }[];
}

/** Estado de la cuenta de CRMDev del espacio: la URL sí, la clave nunca. */
export interface CrmdevEstadoUi {
  configurada: boolean;
  url: string | null;
  enabled: boolean;
  status: string | null;
  puedeGestionar: boolean;
}

export interface CrmdevOpcionUi {
  id: string;
  name: string;
}

export interface CrmdevProyectoUi extends CrmdevOpcionUi {
  status: string | null;
  clientId: string | null;
}

/** Clientes y proyectos de CRMDev; `posiblesMas` avisa de que se llegó al tope pedido y puede haber más. */
export interface CrmdevListadoUi {
  clientes: CrmdevOpcionUi[];
  proyectos: CrmdevProyectoUi[];
  posiblesMas: boolean;
}

/** Web de Atalaya vinculada a un proyecto de CRMDev (dato guardado, no consulta a CRMDev). */
export interface CrmdevProyectoVinculadoUi {
  projectId: string;
  siteId: string;
  siteName: string;
}

/** Vínculo guardado de una web con CRMDev: los nombres son los últimos leídos, con su fecha (ISO, UTC). */
export interface CrmdevVinculoUi {
  clientId: string | null;
  clientName: string | null;
  projectId: string;
  projectName: string | null;
  /** Logo (URL https) guardado al vincular; null si proyecto y cliente no lo tenían. */
  logo: string | null;
  nameAt: string | null;
}
