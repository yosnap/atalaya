import type { Logger } from "pino";
import { z } from "zod";
import { dataforseoAccountInputSchema } from "../../../shared/dataforseo-schema";
import type { Database, WorkspaceData } from "../../db";
import type { ProviderAccountSummary } from "../../db/repositories/provider-accounts";
import { getLogger } from "../../logger";
import { ConnectorInactiveError, createGuardedRequester, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";
import { parseDataforseoResponse } from "./envelope";

export interface DataforseoDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  logger?: Logger;
  now?: () => Date;
}

const credencialesSchema = z.object({ login: z.string(), password: z.string() });
const USER_DATA_URL = "https://api.dataforseo.com/v3/appendix/user_data";

export interface DataforseoAccountState {
  configurada: boolean;
  /** Login guardado. Nunca la contraseña. */
  login: string | null;
  enabled: boolean;
  status: "activa" | "error" | "revocada" | null;
  accountId: string | null;
  /** Saldo en USD de la última comprobación y cuándo se hizo. */
  balanceUsd: number | null;
  balanceCheckedAt: Date | null;
}

const basic = (c: { login: string; password: string }) => `Basic ${Buffer.from(`${c.login}:${c.password}`).toString("base64")}`;

async function cuentaDe(data: WorkspaceData): Promise<ProviderAccountSummary | undefined> {
  return (await data.providerAccounts.list("dataforseo"))[0];
}

const estaActiva = (c: ProviderAccountSummary | undefined): c is ProviderAccountSummary => c !== undefined && c.enabled && c.status === "activa" && c.hasCredentials;

/** `user_data` es gratuita: comprueba las credenciales y devuelve el saldo sin gastar nada. */
async function consultarSaldo(deps: DataforseoDeps, workspaceId: string, creds: { login: string; password: string }): Promise<number> {
  const pedir = createGuardedRequester({
    isActive: () => true,
    label: "dataforseo",
    transport: withReadAllowlist(deps.transport),
    getAuthorization: () => basic(creds),
  });
  const respuesta = await pedir({ workspaceId }, { url: USER_DATA_URL });
  const sobre = parseDataforseoResponse(respuesta);
  const saldo = z.object({ money: z.object({ balance: z.number() }) }).safeParse(sobre.tasks[0]?.result[0]);
  return saldo.success ? saldo.data.money.balance : 0;
}

/** Estado de la cuenta del espacio: login y saldo sí, contraseña nunca. */
/** Se ha pedido una lectura de pago sin una cuenta de DataForSEO conectada y activa. */
export class DataforseoAccountRequiredError extends Error {
  constructor() {
    super("Hace falta la cuenta de DataForSEO conectada y activa.");
    this.name = "DataforseoAccountRequiredError";
  }
}

/** La cuenta está lista para usarse: conectada, activa y sin error. */
export const cuentaDataforseoLista = (estado: DataforseoAccountState): boolean => estado.configurada && estado.enabled && estado.status === "activa";

export async function getDataforseoState(deps: DataforseoDeps, workspaceId: string): Promise<DataforseoAccountState> {
  const data = deps.getData(workspaceId);
  const cuenta = await cuentaDe(data);
  if (!cuenta) return { configurada: false, login: null, enabled: false, status: null, accountId: null, balanceUsd: null, balanceCheckedAt: null };
  const sellado = cuenta.hasCredentials ? await data.providerAccounts.readCredentials(cuenta.id) : undefined;
  const login = sellado ? credencialesSchema.parse(JSON.parse(sellado)).login : null;
  const ajuste = await data.settings.get();
  return {
    configurada: true,
    login,
    enabled: cuenta.enabled,
    status: cuenta.status,
    accountId: cuenta.id,
    balanceUsd: ajuste.dataforseoBalanceUsd,
    balanceCheckedAt: ajuste.dataforseoBalanceAt,
  };
}

/** Credenciales de una cuenta activa para el conector; sin cuenta activa lanza `ConnectorInactiveError` y no sale nada. */
export async function getDataforseoCredentials(deps: DataforseoDeps, workspaceId: string): Promise<{ login: string; password: string }> {
  const data = deps.getData(workspaceId);
  const cuenta = await cuentaDe(data);
  if (!estaActiva(cuenta)) throw new ConnectorInactiveError("dataforseo");
  const sellado = await data.providerAccounts.readCredentials(cuenta.id);
  if (!sellado) throw new ConnectorInactiveError("dataforseo");
  return credencialesSchema.parse(JSON.parse(sellado));
}

/** Guarda la cuenta tras comprobar las credenciales con `user_data` (gratis). Si falla, no se guarda nada. */
export async function saveDataforseoAccount(deps: DataforseoDeps, input: { workspaceId: string; userId?: string; login: string; password: string }): Promise<DataforseoAccountState> {
  const datos = dataforseoAccountInputSchema.parse({ login: input.login, password: input.password });
  const logger = deps.logger ?? getLogger();
  let saldo: number;
  try {
    saldo = await consultarSaldo(deps, input.workspaceId, datos);
  } catch (error) {
    logger.warn({ evento: "dataforseo.cuenta.verificacion_fallida", workspaceId: input.workspaceId, codigo: error instanceof Error && "code" in error ? String(error.code) : (error as Error).name }, "No se pudo verificar la cuenta de DataForSEO");
    throw error;
  }
  const data = deps.getData(input.workspaceId);
  const existente = await cuentaDe(data);
  const credenciales = JSON.stringify(datos);
  let id: string;
  if (existente) {
    id = existente.id;
    await data.providerAccounts.reconnect(id, { credentials: credenciales, scopesGranted: [], accountEmail: datos.login });
    await data.providerAccounts.setEnabled(id, true);
  } else {
    id = (await data.providerAccounts.create({ provider: "dataforseo", label: "DataForSEO", credentials: credenciales, accountEmail: datos.login, createdBy: input.userId })).id;
  }
  await data.settings.setDataforseoBalance(saldo, (deps.now ?? (() => new Date()))());
  logger.info({ evento: "dataforseo.cuenta.guardada", workspaceId: input.workspaceId, accountId: id }, "Cuenta de DataForSEO guardada");
  return getDataforseoState(deps, input.workspaceId);
}

/** Quita la cuenta: queda revocada y sin credenciales. */
export async function removeDataforseoAccount(deps: DataforseoDeps, workspaceId: string): Promise<DataforseoAccountState> {
  const data = deps.getData(workspaceId);
  const cuenta = await cuentaDe(data);
  if (cuenta) {
    await data.providerAccounts.markRevoked(cuenta.id);
    (deps.logger ?? getLogger()).info({ evento: "dataforseo.cuenta.quitada", workspaceId, accountId: cuenta.id }, "Cuenta de DataForSEO quitada");
  }
  return getDataforseoState(deps, workspaceId);
}
