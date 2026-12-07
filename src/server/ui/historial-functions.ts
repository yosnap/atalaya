import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ETIQUETA_ALERTA, type EventoHistorialUi, type HistorialUi } from "../../shared/ui-contract";
import { busquedaHistorialSchema } from "../../shared/historial-schema";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";

/** Eventos por tipo que se leen como máximo antes de mezclar. */
const LIMITE_ALERTAS = 100;
const LIMITE_LECTURAS = 100;
const LIMITE_EVENTOS = 200;

/** Extremo inferior del rango: el día completo en UTC (la fecha viene de la URL, AAAA-MM-DD). */
function inicioDeDia(fecha: string): Date {
  return new Date(`${fecha}T00:00:00.000Z`);
}
function finDeDia(fecha: string): Date {
  return new Date(`${fecha}T23:59:59.999Z`);
}

const ETIQUETA_LECTURA: Record<string, string> = {
  diaria: "Lectura diaria",
  relleno: "Relleno histórico",
  foto: "Foto diaria",
};

/**
 * Une alertas y lecturas terminadas en una sola lista cronológica y aplica los filtros. Es pura: las pruebas
 * comprueban aquí la fusión y los filtros sin sesión ni base de datos.
 */
export function construirHistorial(
  alertas: readonly { id: string; code: string; state: string; createdAt: Date; resolvedAt: Date | null; fuente: string | null }[],
  lecturas: readonly { id: string; source: string; kind: string; status: string; finishedAt: Date | null; createdAt: Date; errorCode: string | null }[],
  filtros: { estado: "todas" | "abiertas" | "resueltas"; desde: Date | null; hasta: Date | null },
): EventoHistorialUi[] {
  const eventos: EventoHistorialUi[] = [];
  for (const a of alertas) {
    if (filtros.estado === "abiertas" && a.state !== "abierta") continue;
    if (filtros.estado === "resueltas" && a.state !== "resuelta") continue;
    eventos.push({
      id: `alerta-${a.id}`,
      tipo: "alerta",
      titulo: ETIQUETA_ALERTA[a.code] ?? a.code,
      fuente: a.fuente,
      fecha: a.createdAt.toISOString(),
      estado: a.state === "resuelta" ? "resuelta" : "abierta",
      detalle: a.state === "resuelta" && a.resolvedAt ? `Resuelta el ${a.resolvedAt.toISOString()}` : null,
    });
  }
  for (const l of lecturas) {
    // Solo los finales cuentan como «cambio de estado»: lo pendiente o en curso todavía no ha pasado nada.
    if (l.status !== "completado" && l.status !== "error") continue;
    eventos.push({
      id: `lectura-${l.id}`,
      tipo: "lectura",
      titulo: `${ETIQUETA_LECTURA[l.kind] ?? "Lectura"} de ${l.source}`,
      fuente: l.source,
      fecha: (l.finishedAt ?? l.createdAt).toISOString(),
      estado: l.status === "error" ? "error" : "correcta",
      detalle: l.status === "error" && l.errorCode ? `Código: ${l.errorCode}` : null,
    });
  }
  const enRango = (iso: string): boolean => {
    const t = Date.parse(iso);
    if (filtros.desde && t < filtros.desde.getTime()) return false;
    if (filtros.hasta && t > filtros.hasta.getTime()) return false;
    return true;
  };
  return eventos.filter((e) => enRango(e.fecha)).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, LIMITE_EVENTOS);
}

/**
 * Historial de seguimiento de una web: alertas (abiertas y resueltas) y lecturas de fuentes terminadas,
 * con filtros de estado y de fechas en la URL. Solo lectura: nada se marca como visto aquí.
 */
export const getHistorialWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => z.object({ siteId: z.uuid() }).merge(busquedaHistorialSchema).parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<HistorialUi>("historial.leer", { siteId: entrada.siteId }, async () => {
      const sesion = await requireSesionConAlcance();
      const web = await exigirWeb(sesion, entrada.siteId, "historial");
      const { data } = sesion;
      const estado = entrada.estado ?? "todas";
      const desde = entrada.desde ? inicioDeDia(entrada.desde) : null;
      const hasta = entrada.hasta ? finDeDia(entrada.hasta) : null;

      const [eventos, reglas, lecturas] = await Promise.all([
        data.alerts.events.list(web.id, { state: estado === "abiertas" ? "abierta" : undefined, limit: LIMITE_ALERTAS }),
        data.alerts.rules.list(web.id, { includeArchived: true }),
        data.syncJobs.list({ siteId: web.id, limit: LIMITE_LECTURAS }),
      ]);
      const fuenteDe = new Map(reglas.map((r) => [r.id, r.source]));
      return {
        web: { id: web.id, name: web.name, domain: web.domain },
        eventos: construirHistorial(
          eventos.map((e) => ({ id: e.id, code: e.code, state: e.state, createdAt: e.createdAt, resolvedAt: e.resolvedAt, fuente: e.ruleId ? (fuenteDe.get(e.ruleId) ?? null) : null })),
          lecturas,
          { estado, desde, hasta },
        ),
        estado,
        desde: entrada.desde ?? null,
        hasta: entrada.hasta ?? null,
      };
    }),
  );