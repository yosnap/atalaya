import { getAuthDatabase, getWorkspaceData } from "../db";
import { safeFetchTransport } from "../connectors/safe-fetch";
import { getApiDeps } from "../api/runtime";
import { resolveSesion } from "../ui/session";
import { googleConfigFromEnv } from "./google-config";
import { createGoogleTokenManager, type GoogleTokenManager } from "./google-tokens";
import type { GoogleEndpointDeps } from "./google-endpoint";
import type { GoogleOAuthDeps } from "./google";

let compartido: { endpoint: GoogleEndpointDeps; oauth: GoogleOAuthDeps } | undefined;

/** Dependencias reales del proceso web para el OAuth de Google; se crean al primer uso. */
export function getGoogleDeps() {
  compartido ??= (() => {
    const { config, limiter } = getApiDeps();
    const db = getAuthDatabase();
    const getData = (workspaceId: string) => getWorkspaceData(workspaceId, "web");
    const oauth: GoogleOAuthDeps = { db, getData, config: googleConfigFromEnv(), transport: safeFetchTransport };
    return { oauth, endpoint: { config, limiter, oauth, resolveSession: resolveSesion } };
  })();
  return compartido;
}

let gestor: GoogleTokenManager | undefined;

/** Gestor de tokens del proceso web (el trabajador crea el suyo con su propia base de datos). */
export function getGoogleTokens(): GoogleTokenManager | undefined {
  const { oauth } = getGoogleDeps();
  if (!oauth.config) return undefined;
  gestor ??= createGoogleTokenManager({ db: oauth.db, getData: oauth.getData, config: oauth.config, transport: oauth.transport });
  return gestor;
}
