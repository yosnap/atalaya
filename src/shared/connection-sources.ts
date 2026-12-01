import { z } from "zod";

/** Fuentes de lectura que puede tener una conexión de web. Lista cerrada: la comprueba el repositorio. */
export const CONNECTION_SOURCES = ["ga4", "gtm", "search_console", "cloudflare", "clarity"] as const;
export type ConnectionSource = (typeof CONNECTION_SOURCES)[number];

export const connectionSourceSchema = z.enum(CONNECTION_SOURCES, {
  error: `La fuente debe ser una de: ${CONNECTION_SOURCES.join(", ")}`,
});

/** Proveedores de cuenta con credenciales propias. */
export const PROVIDERS = ["google", "crmdev"] as const;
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
