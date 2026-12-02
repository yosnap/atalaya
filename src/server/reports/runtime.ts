import { safeFetchTransport } from "../connectors/safe-fetch";
import { Keyring } from "../crypto/keyring";
import { getAuthDatabase, getWorkspaceData } from "../db";
import { transportConfigFromEnv } from "../http/config";
import { createRateLimiter } from "../http/rate-limiter";
import type { ReportPublicDeps } from "./public-handlers";

let compartido: ReportPublicDeps | undefined;

/** Dependencias reales de la parte pública de los informes (rol web, transporte seguro); se crean al primer uso. */
export function getReportPublicDeps(): ReportPublicDeps {
  compartido ??= (() => {
    const db = getAuthDatabase();
    const getData = (workspaceId: string) => getWorkspaceData(workspaceId, "web");
    return {
      db,
      config: transportConfigFromEnv(),
      limiter: createRateLimiter({ db }),
      keyring: () => Keyring.fromEnv(),
      getData,
      crmdev: { db, getData, transport: safeFetchTransport },
      resend: { db, getData, transport: safeFetchTransport },
    };
  })();
  return compartido;
}
