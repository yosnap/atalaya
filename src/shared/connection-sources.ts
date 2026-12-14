import { z } from "zod";

/** Fuentes de lectura que puede tener una conexión de web. Lista cerrada: la comprueba el repositorio. */
export const CONNECTION_SOURCES = ["ga4", "gtm", "search_console", "cloudflare", "clarity", "google_ads", "meta_ads", "tiktok_ads"] as const;
export type ConnectionSource = (typeof CONNECTION_SOURCES)[number];

export const connectionSourceSchema = z.enum(CONNECTION_SOURCES, {
  error: `La fuente debe ser una de: ${CONNECTION_SOURCES.join(", ")}`,
});

/**
 * Tareas diarias que no leen métricas por día (comprobación de etiquetas, auditoría de GTM): comparten el
 * registro `sync_job` y las solicitudes a demanda con las fuentes, pero no pasan por un lector.
 */
export const TASK_SOURCES = ["etiquetas", "auditoria_gtm", "seo_posiciones", "seo_competidores", "seo_backlinks", "seo_geo", "seo_auditoria", "crux", "tipos_cambio"] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];
export const SYNC_SOURCES = [...CONNECTION_SOURCES, ...TASK_SOURCES] as const;
export const syncSourceSchema = z.enum(SYNC_SOURCES, { error: `La fuente debe ser una de: ${SYNC_SOURCES.join(", ")}` });
export const isTaskSource = (fuente: string): fuente is TaskSource => (TASK_SOURCES as readonly string[]).includes(fuente);

/** Proveedores de cuenta con credenciales propias. */
export const PROVIDERS = ["google", "google_public", "crmdev", "dataforseo", "meta", "tiktok", "resend", "anthropic", "openai"] as const;
export type Provider = (typeof PROVIDERS)[number];

export const PROVIDER_ACCOUNT_STATUSES = ["activa", "error", "revocada"] as const;
export type ProviderAccountStatus = (typeof PROVIDER_ACCOUNT_STATUSES)[number];

/** Tipos de trabajo de sincronización y de solicitud de la web al trabajador. */
export const SYNC_REQUEST_KINDS = ["relleno", "demanda", "reprogramar"] as const;
export type SyncRequestKind = (typeof SYNC_REQUEST_KINDS)[number];
export const SYNC_JOB_KINDS = ["diaria", "relleno", "foto"] as const;
export type SyncJobKind = (typeof SYNC_JOB_KINDS)[number];
export const SYNC_JOB_STATUSES = ["pendiente", "en_curso", "completado", "error"] as const;
export type SyncJobStatus = (typeof SYNC_JOB_STATUSES)[number];

/** Hora diaria de lectura en Madrid, por defecto las 04:00. */
export const DEFAULT_SYNC_HOUR_MADRID = "04:00";

/** Gravedad de un hallazgo de la auditoría de etiquetas. */
export const FINDING_SEVERITIES = ["info", "aviso", "alto"] as const;
export type FindingSeverity = (typeof FINDING_SEVERITIES)[number];

/** Modo con el que se comprobó una página: lectura del HTML o navegador sin interfaz. */
export const TAG_CHECK_MODES = ["html", "navegador"] as const;
export type TagCheckMode = (typeof TAG_CHECK_MODES)[number];
