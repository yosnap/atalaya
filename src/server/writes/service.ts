import { createHash } from "node:crypto";
import type { Logger } from "pino";
import { PREVIEWS_PER_MINUTE, type WriteAction, type WriteActorKind, type WritePlatform } from "../../shared/writes";
import type { ModuleName, WorkspaceData } from "../db";
import { ModuleDisabledError } from "../connectors/connector";
import { issueWritePermit, type WritePermit } from "../connectors/write-permit";
import { WriteEndpointNotAllowedError } from "../connectors/write-endpoints";
import { getLogger } from "../logger";
import { AccountChangedError, PendingActionNotFoundError, SnapshotChangedError, type PendingActionSnapshot } from "../db/repositories/writes";
import { SiteNotFoundError } from "../db";

/** La plataforma rechazó el cambio y no se aplicó nada: 4xx definitivo, permiso o validación. */
export class WriteDefinitivelyFailedError extends Error {
  constructor(readonly code: string) {
    super(`La plataforma ha rechazado el cambio (${code}).`);
    this.name = "WriteDefinitivelyFailedError";
  }
}

/** Se han pedido demasiados previews en el último minuto para este espacio. */
export class TooManyPreviewsError extends Error {
  constructor(readonly limite: number) {
    super(`Como máximo ${limite} previsualizaciones por minuto y espacio.`);
    this.name = "TooManyPreviewsError";
  }
}

/** El estado leído para el preview, con lo que hay que volver a comprobar antes de aplicar. */
export interface EstadoObservado {
  /** Valores actuales, en lenguaje del usuario (`{ estado: "activa", presupuesto: 12.4 }`). */
  antes: Record<string, unknown>;
  /** Valores tras el cambio propuesto. */
  despues: Record<string, unknown>;
  /** Cuenta publicitaria (GTM no tiene). */
  adAccountId: string | null;
  providerAccountId: string | null;
  connectionId: string | null;
}

/**
 * Una acción del registro cerrado. El servicio no sabe de plataformas: cada acción lee, escribe y verifica.
 * `write` debe lanzar `WriteDefinitivelyFailedError` cuando sabe que la plataforma no aplicó nada; cualquier
 * otro error se trata como ambiguo.
 */
export interface WriteActionDefinition {
  platform: WritePlatform;
  action: WriteAction;
  /** Módulo que debe estar encendido para previsualizar y aplicar. */
  module: ModuleName;
  /** Lee el estado actual y calcula el cambio propuesto. */
  previsualizar(entrada: { workspaceId: string; siteId: string; target: string; cambio: Record<string, unknown> }): Promise<EstadoObservado>;
  /** Ejecuta el cambio ya confirmado. */
  escribir(entrada: { workspaceId: string; siteId: string; target: string; antes: Record<string, unknown>; despues: Record<string, unknown>; permit: WritePermit }): Promise<void>;
  /** Relee la plataforma para comprobar que el cambio está. Si falta, el resultado no se da por bueno. */
  verificar(entrada: { workspaceId: string; siteId: string; target: string; despues: Record<string, unknown> }): Promise<{ coincide: boolean; observado: Record<string, unknown> }>;
}

export type RegistroEscrituras = Record<string, WriteActionDefinition>;

/** Huella del estado observado: si la plataforma cambia entre preview y apply, no coincide. */
export const huellaDeEstado = (estado: Record<string, unknown>): string => createHash("sha256").update(JSON.stringify(estado)).digest("hex");

/**
 * Errores que garantizan que la petición **no salió**: validación, permiso, módulo apagado, lista cerrada o un
 * rechazo definitivo de la plataforma. Cualquier otro error es ambiguo y el cambio queda `dudosa`.
 */
export function esFalloDefinitivo(error: unknown): boolean {
  return (
    error instanceof WriteDefinitivelyFailedError ||
    error instanceof WriteEndpointNotAllowedError ||
    error instanceof ModuleDisabledError ||
    error instanceof Error && (error.name === "WritePermitRequiredError" || error.name === "ConnectorInactiveError" || error.name === "ZodError")
  );
}

export interface WriteServiceDeps {
  data: WorkspaceData;
  acciones: RegistroEscrituras;
  logger?: Logger;
  ahora?: () => Date;
  /** Permite bajar el límite en pruebas. */
  limitePreviews?: number;
}

export interface ResultadoAplicar {
  estado: "aplicada" | "fallida" | "dudosa";
  observado: Record<string, unknown>;
  detail?: Record<string, unknown>;
}

const idDeAccion = (platform: string, action: string) => `${platform}:${action}`;

/**
 * Previsualiza un cambio: comprueba módulo y límite de previews, lee el estado real, guarda la huella y la cuenta,
 * y deja el cambio pendiente de confirmación. No escribe nada.
 */
export async function previsualizarCambio(
  deps: WriteServiceDeps,
  entrada: { siteId: string; plataforma: WritePlatform; accion: WriteAction; target: string; cambio: Record<string, unknown>; actor: { kind: WriteActorKind; id: string } },
): Promise<PendingActionSnapshot> {
  const definicion = deps.acciones[idDeAccion(entrada.plataforma, entrada.accion)];
  if (!definicion) throw new WriteDefinitivelyFailedError("accion_no_permitida");
  const web = await deps.data.sites.get(entrada.siteId);
  if (!web) throw new SiteNotFoundError();
  if (!(await deps.data.modules.isActive(definicion.module, web.id))) throw new ModuleDisabledError(definicion.module);

  const ahora = deps.ahora?.() ?? new Date();
  const limite = deps.limitePreviews ?? PREVIEWS_PER_MINUTE;
  if ((await deps.data.writes.countRecentPreviews(ahora)) >= limite) throw new TooManyPreviewsError(limite);

  const estado = await definicion.previsualizar({ workspaceId: deps.data.workspaceId, siteId: web.id, target: entrada.target, cambio: entrada.cambio });
  return deps.data.writes.createPending({
    siteId: web.id,
    adAccountId: estado.adAccountId,
    providerAccountId: estado.providerAccountId,
    connectionId: estado.connectionId,
    platform: definicion.platform,
    action: definicion.action,
    target: entrada.target,
    payload: { antes: estado.antes, despues: estado.despues },
    snapshotHash: huellaDeEstado(estado.antes),
    createdBy: entrada.actor.kind === "usuario" ? entrada.actor.id : null,
    ahora,
  });
}

/**
 * Aplica un cambio confirmado. Orden: reclamar (atómico), comprobar que la plataforma y la cuenta siguen como en el
 * preview, escribir con el permiso emitido aquí, releer para verificar, cerrar el estado y apuntar la auditoría.
 *
 * - Si el estado o la cuenta cambiaron: `fallida` (no salió nada) y se pide volver a previsualizar.
 * - Si la plataforma rechaza de forma definitiva: `fallida`.
 * - Si sale y no sabemos qué pasó, o la relectura no coincide: `dudosa`, nunca «hecho».
 */
export async function aplicarCambio(
  deps: WriteServiceDeps,
  entrada: { pendingId: string; actor: { kind: WriteActorKind; id: string } },
): Promise<ResultadoAplicar> {
  const logger = deps.logger ?? getLogger();
  const ahora = () => deps.ahora?.() ?? new Date();
  const pendiente = await deps.data.writes.claim(entrada.pendingId, entrada.actor.id, ahora());
  const definicion = deps.acciones[idDeAccion(pendiente.platform, pendiente.action)];

  const cerrar = async (estado: ResultadoAplicar["estado"], observado: Record<string, unknown>, detail?: Record<string, unknown>): Promise<ResultadoAplicar> => {
    await deps.data.writes.appendAudit({
      siteId: pendiente.siteId,
      adAccountId: pendiente.adAccountId,
      platform: pendiente.platform,
      action: pendiente.action,
      target: pendiente.target,
      before: pendiente.payload.antes as Record<string, unknown>,
      after: pendiente.payload.despues as Record<string, unknown>,
      actorKind: entrada.actor.kind,
      actorId: entrada.actor.id,
      result: estado === "aplicada" ? "ok" : estado === "dudosa" ? "dudosa" : "error",
      detail: { ...detail, observado },
      pendingActionId: pendiente.id,
    });
    await deps.data.writes.finish(pendiente.id, { state: estado, ahora: ahora() });
    logger[estado === "aplicada" ? "info" : "warn"](
      { evento: "escritura.aplicada", pendingId: pendiente.id, plataforma: pendiente.platform, accion: pendiente.action, estado },
      estado === "aplicada" ? "Cambio aplicado y verificado" : "Cambio no confirmado",
    );
    return { estado, observado, ...(detail ? { detail } : {}) };
  };

  if (!definicion) return cerrar("fallida", {}, { motivo: "accion_no_permitida" });
  if (!(await deps.data.modules.isActive(definicion.module, pendiente.siteId))) {
    return cerrar("fallida", {}, { motivo: "modulo_apagado" });
  }

  const antes = pendiente.payload.antes as Record<string, unknown>;
  const despues = pendiente.payload.despues as Record<string, unknown>;

  // Se relee antes de escribir: la plataforma puede haber cambiado en los últimos minutos.
  let actual: EstadoObservado;
  try {
    actual = await definicion.previsualizar({ workspaceId: deps.data.workspaceId, siteId: pendiente.siteId, target: pendiente.target, cambio: despues });
  } catch (error) {
    return cerrar("fallida", {}, { motivo: "no_se_pudo_leer", causa: error instanceof Error ? error.name : "desconocida" });
  }
  if (huellaDeEstado(actual.antes) !== pendiente.snapshotHash) {
    await cerrar("fallida", actual.antes, { motivo: "estado_cambiado" });
    throw new SnapshotChangedError();
  }
  if (actual.adAccountId !== pendiente.adAccountId || actual.providerAccountId !== pendiente.providerAccountId || actual.connectionId !== pendiente.connectionId) {
    await cerrar("fallida", actual.antes, { motivo: "cuenta_cambiada" });
    throw new AccountChangedError();
  }

  const permit = issueWritePermit({ workspaceId: deps.data.workspaceId, actionId: pendiente.id, platform: pendiente.platform });
  try {
    await definicion.escribir({ workspaceId: deps.data.workspaceId, siteId: pendiente.siteId, target: pendiente.target, antes, despues, permit });
  } catch (error) {
    const definitivo = esFalloDefinitivo(error);
    return cerrar(definitivo ? "fallida" : "dudosa", {}, { motivo: definitivo ? "rechazado" : "ambiguo", causa: error instanceof Error ? error.name : "desconocida" });
  }

  try {
    const { coincide, observado } = await definicion.verificar({ workspaceId: deps.data.workspaceId, siteId: pendiente.siteId, target: pendiente.target, despues });
    return coincide ? cerrar("aplicada", observado) : cerrar("dudosa", observado, { motivo: "verificacion_no_coincide" });
  } catch (error) {
    // La escritura salió pero no se pudo comprobar: nunca se da por buena.
    return cerrar("dudosa", {}, { motivo: "verificacion_ilegible", causa: error instanceof Error ? error.name : "desconocida" });
  }
}

export type { PendingActionSnapshot };
export { PendingActionNotFoundError, SnapshotChangedError, AccountChangedError };
