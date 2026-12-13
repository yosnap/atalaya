import type { Logger } from "pino";
import { consumeRateLimit, purgeRateLimits, type Database } from "../db";
import { getLogger } from "../logger";
import { ApiError } from "./api-error";

/** Una ventana fija: como mucho `max` golpes cada `seconds` segundos. */
export interface RateWindow {
  seconds: number;
  max: number;
}

/** Reglas de la fase 0, compartidas por el acceso, la API REST y el MCP. */
export const AUTH_LIMITS: readonly RateWindow[] = [
  { seconds: 60, max: 5 },
  { seconds: 3600, max: 20 },
];
/** Rutas de consentimiento OAuth (inicio y vuelta): por IP, y el inicio además por espacio. */
export const OAUTH_IP_LIMITS: readonly RateWindow[] = [
  { seconds: 60, max: 10 },
  { seconds: 3600, max: 60 },
];
export const OAUTH_WORKSPACE_LIMITS: readonly RateWindow[] = [{ seconds: 3600, max: 10 }];
export const API_KEY_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 120 }];
/** Respuestas en vivo del asesor: cada una gasta tope de IA, así que se acota por persona y por espacio. */
export const ASESOR_STREAM_USER_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 6 }];
export const ASESOR_STREAM_IP_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 12 }];
/** Subida de adjuntos del chat: no gastan tope de IA por sí solas, pero tampoco se dejan libre. */
export const ASESOR_ADJUNTOS_USER_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 10 }];
export const ASESOR_ADJUNTOS_IP_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 20 }];
/** Guardar la clave de Google verifica contra CrUX: se limita para no spamear la API (D8 de la fase 15). */
export const GOOGLE_PUBLIC_SAVE_USER_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 5 }];
/** Cada investigación de palabras clave gasta unos 0,15 USD del presupuesto SEO: se limita por usuario. */
/** Exportaciones CSV del panel: por persona. */
export const CSV_EXPORT_USER_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 6 }];
/** Listas y paneles del rastreador (páginas, enlaces, imágenes y orígenes): lecturas pesadas con búsqueda, acotadas por persona. */
export const RASTREADOR_LECTURA_USER_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 120 }];
/** Botón «Inspeccionar» de una URL: solo marca la petición, pero se limita por persona. */
export const INSPECCION_PEDIR_USER_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 20 }];
export const SEO_RESEARCH_USER_LIMITS: readonly RateWindow[] = [{ seconds: 3600, max: 10 }];
export const API_ANONYMOUS_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 30 }];

/** Informes públicos: petición de código por IP y por enlace, verificación por IP y por enlace, y vista por IP. */
export const REPORT_CODE_IP_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 10 }];
export const REPORT_CODE_LINK_LIMITS: readonly RateWindow[] = [
  { seconds: 900, max: 3 },
  { seconds: 86_400, max: 10 },
];
export const REPORT_VERIFY_IP_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 10 }];
export const REPORT_VERIFY_LINK_LIMITS: readonly RateWindow[] = [{ seconds: 86_400, max: 20 }];
export const REPORT_VIEW_IP_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 60 }];
/** Descargas del PDF de un informe: 5 por minuto y sesión. */
export const REPORT_PDF_SESSION_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 5 }];

/** Invitaciones de colaboradores: ver el enlace y aceptar, por IP y por invitación (por el hash del token). */
export const INVITATION_VIEW_IP_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 10 }];
export const INVITATION_ACCEPT_IP_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 10 }];
export const INVITATION_ACCEPT_LINK_LIMITS: readonly RateWindow[] = [
  { seconds: 900, max: 5 },
  { seconds: 86_400, max: 10 },
];

export interface RateLimiterDeps {
  db: Database;
  logger?: Logger;
  /** Reloj inyectable para simular el paso del tiempo en las pruebas. */
  now?: () => Date;
}

export type RateDecision = { ok: true } | { ok: false; retryAfterSeconds: number; window: RateWindow };

const PURGA_CADA_MS = 5 * 60 * 1000;
const RETENCION_MS = 2 * 3600 * 1000;
let ultimaPurga = 0;

/**
 * Limitador de ventana fija con contadores en Postgres: se comparte entre procesos y sobrevive
 * a los reinicios. Consume todas las ventanas de la regla; basta una superada para rechazar.
 */
export function createRateLimiter(deps: RateLimiterDeps) {
  const reloj = deps.now ?? (() => new Date());
  const log = () => deps.logger ?? getLogger();

  /** Borra contadores de ventanas ya cerradas, como mucho una vez cada cinco minutos por proceso. */
  async function purgeIfDue(ahora: Date): Promise<void> {
    if (ahora.getTime() - ultimaPurga < PURGA_CADA_MS) return;
    ultimaPurga = ahora.getTime();
    await purgeRateLimits(deps.db, new Date(ahora.getTime() - RETENCION_MS)).catch((error: unknown) =>
      log().error({ err: error }, "No se pudieron purgar los contadores de límites"),
    );
  }

  return {
    async consume(bucket: string, windows: readonly RateWindow[]): Promise<RateDecision> {
      const ahora = reloj();
      let superada: { window: RateWindow; retryAfterSeconds: number } | undefined;
      for (const window of windows) {
        const { hits, windowStart } = await consumeRateLimit(deps.db, bucket, window.seconds, ahora);
        if (hits > window.max) {
          const reinicio = windowStart.getTime() + window.seconds * 1000;
          const retryAfterSeconds = Math.max(1, Math.ceil((reinicio - ahora.getTime()) / 1000));
          if (!superada || retryAfterSeconds > superada.retryAfterSeconds) superada = { window, retryAfterSeconds };
        }
      }
      await purgeIfDue(ahora);
      return superada ? { ok: false, ...superada } : { ok: true };
    },

    /** Convierte el rechazo en el 429 del formato único y lo deja en el log. */
    exceeded(decision: Extract<RateDecision, { ok: false }>, contexto: Record<string, unknown>): ApiError {
      log().warn(
        {
          evento: "http.limite",
          causa: "limite-superado",
          ventanaSegundos: decision.window.seconds,
          maximo: decision.window.max,
          reintentarEnSegundos: decision.retryAfterSeconds,
          ...contexto,
        },
        "Petición rechazada por límite de peticiones",
      );
      return new ApiError(429, "demasiadas_peticiones", `Has superado el límite de peticiones. Vuelve a intentarlo en ${decision.retryAfterSeconds} segundos.`, {
        headers: { "retry-after": String(decision.retryAfterSeconds) },
        logged: true,
      });
    },
  };
}

export type RateLimiter = ReturnType<typeof createRateLimiter>;

/** Search Console del panel: lecturas a Google por usuario y minuto (los aciertos de caché no consumen). */
export const GSC_INFORME_USUARIO_LIMITS: readonly RateWindow[] = [{ seconds: 60, max: 60 }];
