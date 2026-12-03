import { ZodError } from "zod";
import {
  AlertItemNotFoundError,
  ArchivedGoalRuleError,
  BuiltinRuleError,
  ConnectionNotFoundError,
  ExternalRefTakenError,
  InvalidCursorError,
  ReportNotFoundError,
  SiteDomainTakenError,
  SiteNotFoundError,
} from "../db";

/** Detalle de validación por campo: ruta del campo y mensajes que dicen qué corregir. */
export type FieldErrors = Record<string, string[]>;

/**
 * Error de API con el formato único de respuesta. El `message` es lo que ve el cliente, así que
 * nunca lleva trazas, SQL ni valores internos; el detalle técnico va al log.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly options: {
      fields?: FieldErrors;
      headers?: Record<string, string>;
      cause?: unknown;
      /** Quien lo lanzó ya dejó la línea de log de este rechazo. */
      logged?: boolean;
    } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ApiError";
  }
}

/** Cuerpo de error único para la API REST y el MCP. */
export interface ErrorBody {
  error: { code: string; message: string; requestId: string; fields?: FieldErrors };
}

export function errorBody(error: ApiError, requestId: string): ErrorBody {
  return {
    error: {
      code: error.code,
      message: error.message,
      requestId,
      ...(error.options.fields ? { fields: error.options.fields } : {}),
    },
  };
}

/** Agrupa las incidencias de Zod por campo (`a.b.0`); las de la raíz van en `_`. */
export function fieldsFromZod(error: ZodError, prefix?: string): FieldErrors {
  const campos: FieldErrors = {};
  for (const incidencia of error.issues) {
    const ruta = [...(prefix ? [prefix] : []), ...incidencia.path.map(String)].join(".") || "_";
    (campos[ruta] ??= []).push(incidencia.message);
  }
  return campos;
}

/**
 * Traduce un fallo conocido a su `ApiError` o devuelve `undefined` si es inesperado (500).
 * Los errores de dominio ya traen un mensaje apto para el cliente.
 */
export function toApiError(error: unknown): ApiError | undefined {
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError) {
    return new ApiError(400, "entrada_invalida", "Hay campos con valores no válidos. Revisa el detalle por campo.", {
      fields: fieldsFromZod(error),
    });
  }
  if (error instanceof SiteDomainTakenError) {
    return new ApiError(409, "dominio_en_uso", error.message, { fields: { domain: [error.message] } });
  }
  if (error instanceof ExternalRefTakenError) {
    return new ApiError(409, "referencia_en_uso", error.message, { fields: { externalRefs: [error.message] } });
  }
  if (error instanceof SiteNotFoundError || error instanceof ConnectionNotFoundError) {
    return new ApiError(404, "no_encontrado", error.message);
  }
  if (error instanceof AlertItemNotFoundError || error instanceof ReportNotFoundError) return new ApiError(404, "no_encontrado", error.message);
  if (error instanceof BuiltinRuleError) return new ApiError(409, "regla_incorporada", error.message);
  if (error instanceof ArchivedGoalRuleError) return new ApiError(409, "objetivo_archivado", error.message);
  if (error instanceof InvalidCursorError) {
    return new ApiError(400, "cursor_invalido", error.message, { fields: { cursor: [error.message] } });
  }
  return undefined;
}
