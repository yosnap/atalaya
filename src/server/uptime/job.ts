import { z } from "zod";
import type { PgBoss } from "pg-boss";
import { listUptimeDue, type Database } from "../db";
import type { JobContext } from "../worker/jobs";
import { decidirIncidente } from "./logic";
import { sondear, type ResultadoSondeo } from "./probe";

export const cargaUptimeSchema = z.object({ workspaceId: z.string().trim().min(1), siteId: z.uuid(), slot: z.number().int().nonnegative() }).strict();
export type CargaUptime = z.infer<typeof cargaUptimeSchema>;

/**
 * Una comprobación de disponibilidad de una web: sondea, guarda y evalúa el incidente. Las caídas solo quedan en el
 * panel y en MCP: no hay ningún envío de correo en este camino (C4).
 */
export async function runUptimeCheck(carga: CargaUptime, contexto: JobContext, ahora: () => Date = () => new Date()): Promise<void> {
  const datos = contexto.getData(carga.workspaceId);
  const web = await datos.sites.get(carga.siteId);
  if (!web) return;
  const guardar = async (r: ResultadoSondeo, confirmation: boolean) => {
    await datos.uptime.insertCheck(carga.siteId, { checkedAt: ahora(), ok: r.ok, statusCode: r.statusCode, responseMs: r.responseMs, error: r.error, confirmation });
  };
  const resultado = await sondear({ dominio: web.domain, transport: contexto.transport });
  await guardar(resultado, false);
  const abierto = await datos.uptime.openIncident(carga.siteId);
  let decision = decidirIncidente(await datos.uptime.recentChecks(carga.siteId, 10), abierto !== undefined);
  if (decision === "confirmar") {
    // Segunda comprobación inmediata: solo si también falla se abre el incidente.
    const confirmacion = await sondear({ dominio: web.domain, transport: contexto.transport });
    await guardar(confirmacion, true);
    decision = decidirIncidente(await datos.uptime.recentChecks(carga.siteId, 10), false);
    if (decision === "abrir") {
      const abierta = await datos.uptime.openIncidentRow(carga.siteId, ahora(), confirmacion.error ?? "sin respuesta");
      if (abierta) contexto.logger.warn({ evento: "uptime.incidente_abierto", espacio: carga.workspaceId, siteId: carga.siteId, motivo: confirmacion.error }, "Incidente de disponibilidad abierto");
    }
  } else if (decision === "cerrar") {
    await datos.uptime.closeIncident(carga.siteId, ahora());
    contexto.logger.info({ evento: "uptime.incidente_cerrado", espacio: carga.workspaceId, siteId: carga.siteId }, "Incidente de disponibilidad cerrado");
  }
}

const OPCIONES_UPTIME = { retryLimit: 0, expireInSeconds: 120, singletonSeconds: 45 } as const;

/** Encola las comprobaciones vencidas (se llama cada minuto). La clave por web y franja evita duplicados. */
export async function enqueueUptimeDue(boss: PgBoss, db: Database, cola: string, ahora: Date, registrar: (e: unknown, c: { siteId: string }) => void): Promise<number> {
  const vencidas = await listUptimeDue(db, ahora);
  for (const v of vencidas) {
    const slot = Math.floor(ahora.getTime() / (v.intervalMinutes * 60_000));
    try {
      await boss.send(cola, cargaUptimeSchema.parse({ workspaceId: v.workspaceId, siteId: v.siteId, slot }), { ...OPCIONES_UPTIME, singletonKey: `${v.workspaceId}:${v.siteId}:${slot}` });
    } catch (error) {
      registrar(error, { siteId: v.siteId });
    }
  }
  return vencidas.length;
}
