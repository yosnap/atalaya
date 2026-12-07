import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { alertRuleInputSchema, annotationInputSchema, goalInputSchema, type AlertRuleState } from "../../shared/alert-schema";
import { esGestorDeEspacio } from "../../shared/roles";
import { ESTADOS_ALERTAS } from "../../shared/alertas-ui";
import type { AlertasUi, AnotacionesUi, EtiquetasUi, ObjetivosUi, SeccionUi } from "../../shared/alertas-ui";
import type { WorkspaceData } from "../db";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { AnaliticasPermissionError, ModuloApagadoError } from "./ui-errors";

const entradaWeb = z.object({ siteId: z.uuid() });
const entradaAlertas = z.object({ siteId: z.uuid(), estado: z.enum(ESTADOS_ALERTAS) });
const aIso = (fecha: Date): string => fecha.toISOString();

/** Sesión del panel, la web del espacio y los datos comunes de la sección. Una web de otro espacio no existe. */
async function seccion(siteId: string): Promise<{ data: WorkspaceData; comun: SeccionUi; role: string }> {
  const sesion = await requireSesionConAlcance();
  const web = await exigirWeb(sesion, siteId);
  const moduloActivo = await sesion.data.modules.isActive("analiticas", web.id);
  return {
    data: sesion.data,
    role: sesion.role,
    comun: { web: { id: web.id, name: web.name, domain: web.domain }, moduloActivo, puedeGestionar: esGestorDeEspacio(sesion.role) },
  };
}

/** Sesión de quien puede escribir: gestor del espacio y módulo de analíticas encendido en la web. */
async function escritura(siteId: string) {
  const s = await seccion(siteId);
  if (!s.comun.puedeGestionar) throw new AnaliticasPermissionError();
  if (!s.comun.moduloActivo) throw new ModuloApagadoError();
  return s.data;
}

/** Etiquetas de una web: hallazgos abiertos de GTM y última comprobación de cada página clave, con su modo. */
export const getEtiquetasWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<EtiquetasUi>("etiquetas.leer", {}, async () => {
      const entrada = entradaWeb.parse(bruto);
      const { data, comun } = await seccion(entrada.siteId);
      const [conexiones, hallazgos, paginas, comprobaciones] = await Promise.all([
        data.connections.list(comun.web.id),
        data.gtmFindings.list(comun.web.id),
        data.siteKeyPages.list(comun.web.id),
        data.tagChecks.latest(comun.web.id),
      ]);
      return {
        ...comun,
        gtmConectado: conexiones.some((c) => c.source === "gtm" && c.status === "active"),
        gtm: hallazgos.map((h) => ({
          id: h.id,
          code: h.code,
          severity: h.severity,
          element: h.element,
          datosExternos: h.datosExternos,
          detalle: h.detalle,
          firstDetectedAt: aIso(h.firstDetectedAt),
          lastDetectedAt: aIso(h.lastDetectedAt),
        })),
        paginasClave: paginas.map((p) => p.url),
        comprobaciones: comprobaciones.map((c) => ({
          id: c.id,
          url: c.url,
          checkedAt: aIso(c.checkedAt),
          httpStatus: c.httpStatus,
          durationMs: c.durationMs,
          mode: c.mode,
          hallazgos: c.findings,
        })),
      };
    }),
  );

/** Alertas de una web (abiertas o todas) y sus reglas vivas. */
export const getAlertasWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<AlertasUi>("alertas.leer", {}, async () => {
      const entrada = entradaAlertas.parse(bruto);
      const { data, comun } = await seccion(entrada.siteId);
      const [eventos, reglas, todasLasReglas] = await Promise.all([
        data.alerts.events.list(comun.web.id, { state: entrada.estado === "abiertas" ? "abierta" : undefined, limit: 100 }),
        data.alerts.rules.list(comun.web.id),
        data.alerts.rules.list(comun.web.id, { includeArchived: true }),
      ]);
      const porId = new Map(todasLasReglas.map((r) => [r.id, r]));
      return {
        ...comun,
        estado: entrada.estado,
        alertas: eventos.map((e) => {
          const regla = porId.get(e.ruleId);
          return {
            id: e.id,
            code: e.code,
            state: e.state === "resuelta" ? ("resuelta" as const) : ("abierta" as const),
            createdAt: aIso(e.createdAt),
            resolvedAt: e.resolvedAt ? aIso(e.resolvedAt) : null,
            seen: e.seenAt !== null,
            periodo: e.periodEvaluated,
            valores: (e.values ?? {}) as Record<string, number | string>,
            regla: regla ? { kind: regla.kind, source: regla.source, metric: regla.metric } : null,
          };
        }),
        reglas: reglas.map((r) => ({
          id: r.id,
          kind: r.kind,
          builtin: r.builtin,
          state: r.state as AlertRuleState,
          source: r.source,
          metric: r.metric,
          operator: r.operator as "mayor" | "menor" | null,
          threshold: r.threshold,
          direction: r.direction as "sube" | "baja" | null,
          percent: r.percent,
          windowDays: r.windowDays,
        })),
      };
    }),
  );

export const getObjetivosWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ObjetivosUi>("objetivos.leer", {}, async () => {
      const entrada = entradaWeb.parse(bruto);
      const { data, comun } = await seccion(entrada.siteId);
      const objetivos = await data.alerts.goals.list(comun.web.id, { includeArchived: true });
      return {
        ...comun,
        objetivos: objetivos.map((o) => ({
          id: o.id,
          source: o.source,
          metric: o.metric,
          aggregation: o.aggregation as "suma" | "media",
          period: o.period as "dia" | "semana" | "mes",
          direction: o.direction as "minimo" | "maximo",
          target: o.target,
          state: o.state === "archivado" ? ("archivado" as const) : ("activo" as const),
        })),
      };
    }),
  );

export const getAnotacionesWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<AnotacionesUi>("anotaciones.leer", {}, async () => {
      const entrada = entradaWeb.parse(bruto);
      const { data, comun } = await seccion(entrada.siteId);
      const notas = await data.alerts.annotations.list(comun.web.id);
      return { ...comun, anotaciones: [...notas].reverse().map((a) => ({ id: a.id, date: a.date, text: a.text })) };
    }),
  );

/** Marca alertas como vistas en el servidor: cualquier miembro del espacio, solo las de su espacio. Sin ids, todas las de la web. */
export const marcarAlertasVistas = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    runUi("alertas.marcar-vistas", {}, async () => {
      const entrada = z.object({ siteId: z.uuid(), ids: z.array(z.uuid()).max(500).optional() }).parse(data);
      const { data: datos, comun } = await seccion(entrada.siteId);
      return { marcadas: await datos.alerts.events.markSeen(comun.web.id, entrada.ids) };
    }),
  );

// Las escrituras se validan dentro de `runUi` con los mismos esquemas que la API REST, para que un campo
// inválido vuelva junto a su campo y quede registrado.
const entradaId = z.object({ siteId: z.uuid(), id: z.uuid() });

function escribir<T>(accion: string, entrada: unknown, hacer: (datos: WorkspaceData) => Promise<T>) {
  return runUi(accion, {}, async () => hacer(await escritura(z.object({ siteId: z.uuid() }).parse(entrada).siteId)));
}

export const crearObjetivo = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) => escribir("objetivos.crear", data, async (d) => ({ id: (await d.alerts.goals.create(goalInputSchema.parse(data))).id })));

export const crearRegla = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) => escribir("reglas.crear", data, async (d) => ({ id: (await d.alerts.rules.create(alertRuleInputSchema.parse(data))).id })));

export const crearAnotacion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) => escribir("anotaciones.crear", data, async (d) => ({ id: (await d.alerts.annotations.create(annotationInputSchema.parse(data))).id })));

export const cambiarEstadoObjetivo = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    escribir("objetivos.estado", data, async (d) => {
      const { id, estado } = entradaId.extend({ estado: z.enum(["activo", "archivado"]) }).parse(data);
      await d.alerts.goals.setState(id, estado);
      return { id };
    }),
  );

export const cambiarEstadoRegla = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    escribir("reglas.estado", data, async (d) => {
      const { id, estado } = entradaId.extend({ estado: z.enum(["activa", "pausada", "archivada"]) }).parse(data);
      await d.alerts.rules.setState(id, estado);
      return { id };
    }),
  );

export const archivarAnotacion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    escribir("anotaciones.archivar", data, async (d) => {
      await d.alerts.annotations.archive(entradaId.parse(data).id);
      return { id: entradaId.parse(data).id };
    }),
  );

/**
 * Páginas clave del comprobador de etiquetas: rutas de la propia web que se vigilan (`/`, `/precios`,
 * `/contacto`...). Sin ninguna, el comprobador mira la portada. Solo gestores y con el módulo encendido.
 */
export const anadirPaginaClave = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    runUi<{ url: string }>("etiquetas.pagina-clave.crear", { siteId: z.object({ siteId: z.uuid() }).parse(data).siteId }, async () => {
      const { siteId, url } = z.object({ siteId: z.uuid(), url: z.string().trim().min(1).max(2048) }).parse(data);
      const datos = await escritura(siteId);
      const guardada = await datos.siteKeyPages.add({ siteId, url });
      return { url: guardada.url };
    }),
  );

export const quitarPaginaClave = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    runUi<{ ok: true }>("etiquetas.pagina-clave.quitar", { siteId: z.object({ siteId: z.uuid() }).parse(data).siteId }, async () => {
      const { siteId, url } = z.object({ siteId: z.uuid(), url: z.string().trim().min(1).max(2048) }).parse(data);
      const datos = await escritura(siteId);
      await datos.siteKeyPages.remove(siteId, url);
      return { ok: true as const };
    }),
  );

/**
 * «Comprobar etiquetas ahora»: pide al trabajador la comprobación de etiquetas y la auditoría de GTM de esta web.
 * Hace falta porque esos hallazgos solo se recalculan al leer; sin esto, corregir GTM (o una regla) no cambia nada
 * hasta la lectura diaria.
 */
export const comprobarEtiquetasAhora = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    runUi<{ solicitadas: string[] }>("etiquetas.comprobar-ahora", { siteId: z.object({ siteId: z.uuid() }).parse(data).siteId }, async () => {
      const siteId = z.object({ siteId: z.uuid() }).parse(data).siteId;
      const datos = await escritura(siteId);
      const conexiones = await datos.connections.list(siteId);
      const gtm = conexiones.some((c) => c.source === "gtm" && c.status === "active");
      const solicitadas = gtm ? ["etiquetas", "auditoria_gtm"] : ["etiquetas"];
      for (const fuente of solicitadas) {
        await datos.syncRequests.create({ siteId, source: fuente as "etiquetas" | "auditoria_gtm", kind: "demanda" });
      }
      return { solicitadas };
    }),
  );
