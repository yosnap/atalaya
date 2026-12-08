import { getAuthDatabase, getWorkspaceData } from "../db";
import { createRateLimiter } from "../http/rate-limiter";

interface AsesorStreamRuntime {
  db: ReturnType<typeof getAuthDatabase>;
  limiter: ReturnType<typeof createRateLimiter>;
}

let compartido: AsesorStreamRuntime | undefined;

/**
 * Dependencias de la ruta de respuesta en vivo del asesor: base con el rol de web (solo lee y escribe lo suyo) y
 * contadores de peticiones en Postgres, como el resto de rutas públicas.
 */
export function getAsesorStreamRuntime(): AsesorStreamRuntime {
  compartido ??= (() => {
    const db = getAuthDatabase();
    return { db, limiter: createRateLimiter({ db }) };
  })();
  return compartido;
}

/** El espacio de una petición, con los permisos ya cargados. */
export const datosDelEspacio = (workspaceId: string) => getWorkspaceData(workspaceId);
