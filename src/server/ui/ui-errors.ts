import { ZodError } from "zod";
import { ApiKeyNotFoundError, KeyPermissionError } from "../auth/api-keys";
import { ExternalRefTakenError, SiteDomainTakenError, SiteNotFoundError } from "../db";
import { ProviderAccountNotFoundError } from "../db/errors";
import { fieldsFromZod } from "../http/api-error";
import type { ErrorUi } from "../../shared/ui-contract";

/** Falta una sesión válida o el usuario no pertenece a ningún espacio. */
export class SesionCaducadaError extends Error {
  constructor() {
    super("La sesión ha caducado.");
    this.name = "SesionCaducadaError";
  }
}

/** El rol del usuario no permite gestionar conexiones con plataformas externas. */
export class ConexionPermissionError extends Error {
  constructor() {
    super("Solo el propietario y los administradores pueden gestionar las conexiones.");
    this.name = "ConexionPermissionError";
  }
}

export interface ErrorUiMapeado {
  error: ErrorUi;
  /** Nivel con el que se registra; los errores inesperados son `error`. */
  nivel: "warn" | "error";
}

/** Nombres de campo de la interfaz para las rutas de los esquemas compartidos. */
function campoUi(ruta: string): string {
  return ruta.split(".")[0] ?? ruta;
}

function camposDeZod(error: ZodError): Record<string, string[]> {
  const campos: Record<string, string[]> = {};
  for (const [ruta, mensajes] of Object.entries(fieldsFromZod(error))) {
    const campo = campoUi(ruta);
    campos[campo] = [...(campos[campo] ?? []), ...mensajes];
  }
  return campos;
}

/**
 * Traduce cualquier fallo de una función de servidor a un error que la interfaz sabe mostrar.
 * Los mensajes dicen qué está mal y cómo corregirlo; nada técnico llega al navegador.
 */
export function mapUiError(error: unknown): ErrorUiMapeado {
  if (error instanceof SesionCaducadaError) {
    return {
      nivel: "warn",
      error: { code: "sesion_caducada", message: "Tu sesión ha caducado. Identifícate de nuevo para continuar." },
    };
  }
  if (error instanceof ZodError) {
    const fields = camposDeZod(error);
    return {
      nivel: "warn",
      error: { code: "validacion", message: "Revisa los campos marcados y vuelve a intentarlo.", fields },
    };
  }
  if (error instanceof SiteDomainTakenError) {
    return {
      nivel: "warn",
      error: {
        code: "dominio_duplicado",
        message: "Ese dominio ya está dado de alta en este espacio.",
        fields: { domain: [`Ya existe una web con el dominio ${error.domain}. Escribe otro dominio o abre la que ya existe.`] },
      },
    };
  }
  if (error instanceof ExternalRefTakenError) {
    return {
      nivel: "warn",
      error: { code: "referencia_duplicada", message: "Una referencia externa ya está asignada a otra web de este espacio." },
    };
  }
  if (error instanceof KeyPermissionError) {
    return {
      nivel: "warn",
      error: {
        code: "sin_permiso",
        message: "Solo el propietario y los administradores del espacio pueden gestionar las claves de API.",
      },
    };
  }
  if (error instanceof ConexionPermissionError) {
    return {
      nivel: "warn",
      error: { code: "sin_permiso", message: "Solo el propietario y los administradores del espacio pueden gestionar las conexiones." },
    };
  }
  if (error instanceof ProviderAccountNotFoundError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Esa cuenta ya no existe en este espacio. Recarga la lista para ver el estado actual." } };
  }
  if (error instanceof ApiKeyNotFoundError || error instanceof SiteNotFoundError) {
    return {
      nivel: "warn",
      error: { code: "no_encontrada", message: "Ese elemento ya no existe o ya estaba revocado. Recarga la lista para ver el estado actual." },
    };
  }
  return {
    nivel: "error",
    error: { code: "interno", message: "No hemos podido completar la operación. Inténtalo de nuevo en unos segundos." },
  };
}
