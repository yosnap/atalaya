import { getAuthDatabase, getWorkspaceData } from "../../db";
import { getEnv } from "../../env";
import { getLogger } from "../../logger";
import { safeFetchTransport } from "../safe-fetch";
import type { ConnectorTransport } from "../connector";
import type { CrmdevDeps } from "./account";

let compartido: CrmdevDeps | undefined;

/**
 * El doble de CRMDev solo se activa con la variable de pruebas y contra una base cuyo nombre acaba en
 * `_test`: nunca con una base de desarrollo ni de producción.
 */
async function transporte(): Promise<ConnectorTransport> {
  const env = getEnv();
  const base = new URL(env.DATABASE_URL).pathname;
  if (process.env.ATALAYA_E2E_CRMDEV_DOBLE === "1" && base.endsWith("_test")) {
    const { createE2eCrmdevTransport } = await import("./e2e-double");
    return createE2eCrmdevTransport();
  }
  return safeFetchTransport;
}

/** Dependencias reales del conector de CRMDev en el proceso web; se crean al primer uso. */
export async function getCrmdevDeps(): Promise<CrmdevDeps> {
  compartido ??= {
    db: getAuthDatabase(),
    getData: (workspaceId: string) => getWorkspaceData(workspaceId, "web"),
    transport: await transporte(),
    logger: getLogger(),
  };
  return compartido;
}
