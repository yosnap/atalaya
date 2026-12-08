import { safeFetchTransport } from "../connectors/safe-fetch";
import type { ResendDeps } from "../connectors/resend/account";
import { getAuthDatabase, getWorkspaceData } from "../db";
import { createRateLimiter } from "../http/rate-limiter";

interface InvitationRuntime {
  db: ReturnType<typeof getAuthDatabase>;
  resend: ResendDeps;
  limiter: ReturnType<typeof createRateLimiter>;
}

let compartido: InvitationRuntime | undefined;

/**
 * Dependencias reales de las invitaciones (rol web, transporte seguro, contadores en Postgres);
 * se crean al primer uso, igual que las de la parte pública de los informes.
 */
export function getInvitationRuntime(): InvitationRuntime {
  compartido ??= (() => {
    const db = getAuthDatabase();
    const getData = (workspaceId: string) => getWorkspaceData(workspaceId, "web");
    return {
      db,
      resend: { db, getData, transport: safeFetchTransport },
      limiter: createRateLimiter({ db }),
    };
  })();
  return compartido;
}