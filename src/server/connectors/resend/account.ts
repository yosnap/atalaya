import type { Logger } from "pino";
import { z } from "zod";
import { resendAccountInputSchema } from "../../../shared/resend-schema";
import type { Database, WorkspaceData } from "../../db";
import type { ProviderAccountSummary } from "../../db/repositories/provider-accounts";
import { getEnv } from "../../env";
import { getLogger } from "../../logger";
import { ConnectorInactiveError, createGuardedRequester, type ConnectorTransport } from "../connector";
import { withReadAllowlist } from "../read-endpoints";
import { createResendClient, type ResendClient } from "./client";
import { createMailpitClient, MAILPIT_DEFAULT_FROM } from "./mailpit-client";

export interface ResendDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  logger?: Logger;
  /** Valores de respaldo cuando no hay cuenta; por defecto `RESEND_API_KEY` y `RESEND_FROM` del entorno validado. */
  respaldo?: { RESEND_API_KEY?: string; RESEND_FROM?: string };
  sleep?: (ms: number) => Promise<void>;
  /** Transporte de correo; por defecto `MAIL_TRANSPORT` y `MAILPIT_URL` del entorno validado. */
  mail?: { transport: "resend" | "mailpit"; mailpitUrl: string; fetch?: typeof fetch };
}

function mailDe(deps: ResendDeps): NonNullable<ResendDeps["mail"]> {
  if (deps.mail) return deps.mail;
  const entorno = getEnv();
  return { transport: entorno.MAIL_TRANSPORT, mailpitUrl: entorno.MAILPIT_URL };
}

const credencialesSchema = z.object({ key: z.string(), from: z.string() });

export interface ResendAccountState {
  /** Hay cuenta guardada en el espacio. */
  configurada: boolean;
  /** Se enviaría con la clave del entorno porque no hay cuenta. */
  usaEntorno: boolean;
  /** Remitente efectivo. La clave nunca. */
  from: string | null;
  enabled: boolean;
  status: "activa" | "error" | "revocada" | null;
  accountId: string | null;
}

function respaldoDe(deps: ResendDeps): { RESEND_API_KEY?: string; RESEND_FROM?: string } {
  if (deps.respaldo) return deps.respaldo;
  const entorno = getEnv();
  return { RESEND_API_KEY: entorno.RESEND_API_KEY, RESEND_FROM: entorno.RESEND_FROM };
}

async function cuentaDe(data: WorkspaceData): Promise<ProviderAccountSummary | undefined> {
  return (await data.providerAccounts.list("resend"))[0];
}

function estaActiva(cuenta: ProviderAccountSummary | undefined): cuenta is ProviderAccountSummary {
  return cuenta !== undefined && cuenta.enabled && cuenta.status === "activa" && cuenta.hasCredentials;
}

export async function getResendState(deps: ResendDeps, workspaceId: string): Promise<ResendAccountState> {
  const mail = mailDe(deps);
  if (mail.transport === "mailpit") return { configurada: false, usaEntorno: true, from: respaldoDe(deps).RESEND_FROM ?? MAILPIT_DEFAULT_FROM, enabled: true, status: null, accountId: null };
  const data = deps.getData(workspaceId);
  const cuenta = await cuentaDe(data);
  if (!cuenta) {
    const respaldo = respaldoDe(deps);
    const usaEntorno = Boolean(respaldo.RESEND_API_KEY && respaldo.RESEND_FROM);
    return { configurada: false, usaEntorno, from: usaEntorno ? (respaldo.RESEND_FROM ?? null) : null, enabled: usaEntorno, status: null, accountId: null };
  }
  const sellado = cuenta.hasCredentials ? await data.providerAccounts.readCredentials(cuenta.id) : undefined;
  const from = sellado ? credencialesSchema.parse(JSON.parse(sellado)).from : null;
  return { configurada: true, usaEntorno: false, from, enabled: cuenta.enabled, status: cuenta.status, accountId: cuenta.id };
}

/**
 * Cliente de Resend de un espacio. La credencial es la de la cuenta `resend` cifrada o, si no hay cuenta, la del
 * entorno. Con la cuenta apagada, con error o sin credencial no se hace ninguna petición: el cerrojo se comprueba
 * antes de leer la clave y antes de cada salida.
 */
export async function getResendClient(deps: ResendDeps, workspaceId: string): Promise<ResendClient> {
  // Desarrollo: Mailpit local, sin cuenta ni clave. La configuración lo rechaza en producción.
  const mail = mailDe(deps);
  if (mail.transport === "mailpit") return createMailpitClient({ baseUrl: mail.mailpitUrl, from: respaldoDe(deps).RESEND_FROM, logger: deps.logger, fetch: mail.fetch });
  const data = deps.getData(workspaceId);
  const cuenta = await cuentaDe(data);
  let key: string;
  let from: string;
  let activo: () => Promise<boolean>;
  if (cuenta) {
    if (!estaActiva(cuenta)) throw new ConnectorInactiveError("resend");
    const sellado = await data.providerAccounts.readCredentials(cuenta.id);
    if (!sellado) throw new ConnectorInactiveError("resend");
    ({ key, from } = credencialesSchema.parse(JSON.parse(sellado)));
    activo = async () => estaActiva(await cuentaDe(data));
  } else {
    const respaldo = respaldoDe(deps);
    if (!respaldo.RESEND_API_KEY || !respaldo.RESEND_FROM) throw new ConnectorInactiveError("resend");
    key = respaldo.RESEND_API_KEY;
    from = respaldo.RESEND_FROM;
    // Sin cuenta, el envío sigue activo mientras no se cree una (entonces rige su interruptor).
    activo = async () => (await cuentaDe(data)) === undefined;
  }
  const request = createGuardedRequester({
    isActive: activo,
    label: "resend",
    transport: withReadAllowlist(deps.transport),
    getAuthorization: () => `Bearer ${key}`,
  });
  return createResendClient({ request: (peticion) => request({ workspaceId }, peticion), from, logger: deps.logger, sleep: deps.sleep });
}

/**
 * Guarda la cuenta de Resend del espacio. Resend no tiene una llamada de comprobación sin enviar un correo (una
 * clave solo de envío no puede listar nada), así que no se verifica aquí: el primer envío real lo confirma.
 * Sin clave nueva se conserva la guardada.
 */
export async function saveResendAccount(deps: ResendDeps, input: { workspaceId: string; userId?: string; key?: string; from: string }): Promise<ResendAccountState> {
  const datos = resendAccountInputSchema.parse({ key: input.key, from: input.from });
  const data = deps.getData(input.workspaceId);
  const existente = await cuentaDe(data);
  let key = datos.key;
  if (!key) {
    const sellado = existente ? await data.providerAccounts.readCredentials(existente.id) : undefined;
    if (!sellado) throw new Error("Pega la clave de API de Resend para guardar la cuenta.");
    key = credencialesSchema.parse(JSON.parse(sellado)).key;
  }
  const credenciales = JSON.stringify({ key, from: datos.from });
  let id: string;
  if (existente) {
    id = existente.id;
    await data.providerAccounts.reconnect(id, { credentials: credenciales, scopesGranted: [] });
    await data.providerAccounts.setEnabled(id, true);
  } else {
    id = (await data.providerAccounts.create({ provider: "resend", label: "Resend", credentials: credenciales, createdBy: input.userId })).id;
  }
  (deps.logger ?? getLogger()).info({ evento: "resend.cuenta.guardada", workspaceId: input.workspaceId, accountId: id }, "Cuenta de Resend guardada");
  return getResendState(deps, input.workspaceId);
}

/** Enciende o apaga el correo saliente. Apagado, no se hace ninguna petición a Resend. */
export async function setResendEnabled(deps: ResendDeps, input: { workspaceId: string; enabled: boolean }): Promise<ResendAccountState> {
  const data = deps.getData(input.workspaceId);
  const cuenta = await cuentaDe(data);
  if (cuenta) await data.providerAccounts.setEnabled(cuenta.id, input.enabled);
  return getResendState(deps, input.workspaceId);
}
