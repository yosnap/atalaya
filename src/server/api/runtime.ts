import { safeFetchTransport } from "../connectors/safe-fetch";
import { getAuthDatabase, getWorkspaceData } from "../db";
import { transportConfigFromEnv } from "../http/config";
import { createRateLimiter } from "../http/rate-limiter";
import type { ApiDeps } from "./handler";

let compartido: ApiDeps | undefined;

/** Dependencias reales del proceso (entorno, base de datos con el rol web); se crean al primer uso. */
export function getApiDeps(): ApiDeps {
  compartido ??= (() => {
    const db = getAuthDatabase();
    return {
      db,
      config: transportConfigFromEnv(),
      limiter: createRateLimiter({ db }),
      transport: safeFetchTransport,
      getData: (workspaceId: string) => getWorkspaceData(workspaceId, "web"),
    };
  })();
  return compartido;
}
