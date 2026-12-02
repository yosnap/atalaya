import type { Logger } from "pino";
import { z } from "zod";
import { crmdevAccountInputSchema, type CrmdevCliente, type CrmdevListado, type CrmdevProyecto } from "../../../shared/crmdev-schema";
import type { Database, WorkspaceData } from "../../db";
import type { ProviderAccountSummary } from "../../db/repositories/provider-accounts";
import { getLogger } from "../../logger";
import { ConnectorInactiveError, createGuardedRequester, type ConnectorTransport } from "../connector";
import { withReadAllowlist } from "../read-endpoints";
import { createCrmdevClient, crmdevReadEndpoints, CrmdevError, type CrmdevClient } from "./client";

export interface CrmdevDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  logger?: Logger;
}

/** Se cambió la URL (o no hay cuenta) sin pegar de nuevo la clave. */
export class CrmdevKeyRequiredError extends Error {
  constructor() {
    super("Has cambiado la URL de CRMDev: pega de nuevo la clave de API para que no viaje a otro servidor.");
    this.name = "CrmdevKeyRequiredError";
  }
}

const credencialesSchema = z.object({ url: z.string(), key: z.string() });

export interface CrmdevAccountState {
  configurada: boolean;
  /** URL del flujo configurada. Nunca la clave. */
  url: string | null;
  enabled: boolean;
  status: "activa" | "error" | "revocada" | null;
  accountId: string | null;
}

async function cuentaDe(data: WorkspaceData): Promise<ProviderAccountSummary | undefined> {
  return (await data.providerAccounts.list("crmdev"))[0];
}

function estaActiva(cuenta: ProviderAccountSummary | undefined): cuenta is ProviderAccountSummary {
  return cuenta !== undefined && cuenta.enabled && cuenta.status === "activa" && cuenta.hasCredentials;
}

function crearCliente(deps: CrmdevDeps, workspaceId: string, url: string, key: string, isActive: () => boolean | Promise<boolean>): CrmdevClient {
  const host = new URL(url).hostname;
  const request = createGuardedRequester({
    isActive,
    label: "crmdev",
    transport: withReadAllowlist(deps.transport, crmdevReadEndpoints(host)),
    getAuthorization: () => `Bearer ${key}`,
  });
  return createCrmdevClient({ url, request: (peticion) => request({ workspaceId }, peticion), logger: deps.logger });
}

/** Estado de la cuenta de CRMDev del espacio: la URL sí, la clave nunca. */
export async function getCrmdevState(deps: CrmdevDeps, workspaceId: string): Promise<CrmdevAccountState> {
  const cuenta = await cuentaDe(deps.getData(workspaceId));
  if (!cuenta) return { configurada: false, url: null, enabled: false, status: null, accountId: null };
  const sellado = cuenta.hasCredentials ? await deps.getData(workspaceId).providerAccounts.readCredentials(cuenta.id) : undefined;
  const url = sellado ? credencialesSchema.parse(JSON.parse(sellado)).url : null;
  return { configurada: true, url, enabled: cuenta.enabled, status: cuenta.status, accountId: cuenta.id };
}

/**
 * Versión de la cuenta de CRMDev (id y `updatedAt`) para ligar cachés a ella; cambia al guardar, reconectar o
 * apagar, también desde otro proceso. `null` si no hay cuenta o no está activa: entonces no se cachea nada.
 */
export async function getCrmdevVersion(deps: CrmdevDeps, workspaceId: string): Promise<string | null> {
  const cuenta = await cuentaDe(deps.getData(workspaceId));
  return estaActiva(cuenta) ? `${cuenta.id}:${cuenta.updatedAt.getTime()}` : null;
}

/**
 * Cliente de CRMDev de un espacio. Con la cuenta ausente, apagada o sin credenciales no se hace ninguna petición:
 * el cerrojo se comprueba antes de leer la clave y antes de cada salida.
 */
export async function getCrmdevClient(deps: CrmdevDeps, workspaceId: string): Promise<CrmdevClient> {
  const data = deps.getData(workspaceId);
  const cuenta = await cuentaDe(data);
  if (!estaActiva(cuenta)) throw new ConnectorInactiveError("crmdev");
  const sellado = await data.providerAccounts.readCredentials(cuenta.id);
  if (!sellado) throw new ConnectorInactiveError("crmdev");
  const creds = credencialesSchema.parse(JSON.parse(sellado));
  const activo = async () => estaActiva(await cuentaDe(data));
  return crearCliente(deps, workspaceId, creds.url, creds.key, activo);
}

/**
 * Guarda la cuenta de CRMDev del espacio tras comprobar que la clave funciona (una lectura de clientes).
 * Si ya había cuenta y la URL cambia, la clave es obligatoria; sin cambio de URL, la clave guardada se conserva.
 */
export async function saveCrmdevAccount(deps: CrmdevDeps, input: { workspaceId: string; userId?: string; url: string; key?: string }): Promise<CrmdevAccountState> {
  const datos = crmdevAccountInputSchema.parse({ url: input.url, key: input.key });
  const data = deps.getData(input.workspaceId);
  const existente = await cuentaDe(data);
  const host = new URL(datos.url).hostname;
  let key = datos.key;
  if (!key) {
    const sellado = existente ? await data.providerAccounts.readCredentials(existente.id) : undefined;
    const previa = sellado ? credencialesSchema.parse(JSON.parse(sellado)) : undefined;
    if (!previa || previa.url !== datos.url) throw new CrmdevKeyRequiredError();
    key = previa.key;
  }
  const cliente = crearCliente(deps, input.workspaceId, datos.url, key, () => true);
  try {
    await cliente.listClients();
  } catch (error) {
    (deps.logger ?? getLogger()).warn({ evento: "crmdev.cuenta.verificacion_fallida", workspaceId: input.workspaceId, host, codigo: error instanceof CrmdevError ? error.code : "desconocido" }, "No se pudo verificar la cuenta de CRMDev");
    throw error;
  }
  const credenciales = JSON.stringify({ url: datos.url, key });
  let id: string;
  if (existente) {
    id = existente.id;
    await data.providerAccounts.reconnect(id, { credentials: credenciales, scopesGranted: [] });
    await data.providerAccounts.setEnabled(id, true);
  } else {
    id = (await data.providerAccounts.create({ provider: "crmdev", label: host, credentials: credenciales, createdBy: input.userId })).id;
  }
  (deps.logger ?? getLogger()).info({ evento: "crmdev.cuenta.guardada", workspaceId: input.workspaceId, accountId: id, host }, "Cuenta de CRMDev guardada");
  return getCrmdevState(deps, input.workspaceId);
}

/** Enciende o apaga la cuenta. Apagada, no se hace ninguna petición a CRMDev. */
export async function setCrmdevEnabled(deps: CrmdevDeps, input: { workspaceId: string; enabled: boolean }): Promise<CrmdevAccountState> {
  const data = deps.getData(input.workspaceId);
  const cuenta = await cuentaDe(data);
  if (cuenta) await data.providerAccounts.setEnabled(cuenta.id, input.enabled);
  return getCrmdevState(deps, input.workspaceId);
}

async function leer<T>(deps: CrmdevDeps, workspaceId: string, accion: "clientes" | "proyectos" | "ambos", op: (c: CrmdevClient) => Promise<T>): Promise<T> {
  try {
    return await op(await getCrmdevClient(deps, workspaceId));
  } catch (error) {
    if (!(error instanceof ConnectorInactiveError)) {
      (deps.logger ?? getLogger()).warn({ evento: "crmdev.lectura.fallo", workspaceId, accion, codigo: error instanceof CrmdevError ? error.code : error instanceof Error ? error.name : "desconocido" }, "Lectura de CRMDev fallida");
    }
    throw error;
  }
}

/** Clientes y proyectos en una sola sesión con CRMDev. */
export const listCrmdevAll = (deps: CrmdevDeps, workspaceId: string) => leer(deps, workspaceId, "ambos", (c) => c.listAll());

export const listCrmdevClients = (deps: CrmdevDeps, workspaceId: string): Promise<CrmdevListado<CrmdevCliente>> => leer(deps, workspaceId, "clientes", (c) => c.listClients());
export const listCrmdevProjects = (deps: CrmdevDeps, workspaceId: string): Promise<CrmdevListado<CrmdevProyecto>> => leer(deps, workspaceId, "proyectos", (c) => c.listProjects());
