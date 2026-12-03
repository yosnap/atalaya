/**
 * Constantes y esquemas de las escrituras con confirmación, compartidos por servidor, interfaz y pruebas.
 */

/** Plataformas sobre las que se puede escribir. Lista cerrada. */
export const WRITE_PLATFORMS = ["google_ads", "meta", "gtm"] as const;
export type WritePlatform = (typeof WRITE_PLATFORMS)[number];

/** Acciones permitidas. Ninguna borra: pausar, reactivar, cambiar presupuesto y publicar una versión. */
export const WRITE_ACTIONS = ["pausar", "reactivar", "presupuesto", "publicar_version"] as const;
export type WriteAction = (typeof WRITE_ACTIONS)[number];

/**
 * Estados de un cambio previsualizado y confirmado:
 * - `pendiente`: previsualizado y esperando confirmación; caduca a los 15 minutos.
 * - `aplicando`: reclamado por un apply en curso (toma recuperable a los 5 minutos).
 * - `aplicada`: la plataforma lo aceptó **y** la relectura lo confirma.
 * - `fallida`: la petición no llegó a salir (validación, módulo apagado, 4xx definitivo, permiso).
 * - `dudosa`: salió y no sabemos si se aplicó (timeout, 5xx tras enviar) o la relectura no coincide.
 * - `caducada`: se calcula al leer; nunca se escribe.
 */
export const PENDING_STATES = ["pendiente", "aplicando", "aplicada", "fallida", "dudosa"] as const;
export type PendingState = (typeof PENDING_STATES)[number];
/** Estados que se guardan en la base. `caducada` no está: se deduce. */
export const STORED_PENDING_STATES = PENDING_STATES;

/** Quién confirma: una persona del panel o una clave de API (que solo puede proponer). */
export const WRITE_ACTOR_KINDS = ["usuario", "clave"] as const;
export type WriteActorKind = (typeof WRITE_ACTOR_KINDS)[number];

/** Resultado que se guarda en la auditoría. */
export const AUDIT_RESULTS = ["ok", "error", "dudosa"] as const;
export type AuditResult = (typeof AUDIT_RESULTS)[number];

/** El preview caduca a los 15 minutos; una toma en `aplicando` se puede retomar a los 5. */
export const PENDING_TTL_MS = 15 * 60_000;
export const CLAIM_RECOVERY_MS = 5 * 60_000;
/** Previews por espacio y minuto, separados del límite de lectura para no gastar cuota del trabajador. */
export const PREVIEWS_PER_MINUTE = 20;
