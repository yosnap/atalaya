import { Keyring } from "../crypto/keyring";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { reportInputSchema, reportPeriodSchema, reportSectionSchema, reportUpdateSchema } from "../../shared/report-schema";
import type { ReportView } from "../../shared/report-view-schema";
import type { EnlaceEmitidoUi, EnlaceInformeUi, EnvioUi, PdfEstadoUi, InformeDetalleUi, InformesUi, InformeUi } from "../../shared/informes-ui";
import { esGestorDeEspacio } from "../../shared/roles";
import { getAuthDatabase } from "../db";
import { ReportNotFoundError } from "../db/errors";
import type { Report } from "../db/repositories/reports";
import { getEnv } from "../env";
import { activeLinkInfo, issueLink, revokeLink } from "../reports/links";
import { resolveBranding } from "../reports/branding";
import { servedSummary } from "../reports/ai-summary";
import { composeReport, periodRange } from "../reports/compose";
import { planPorTipo } from "../reports/plan";
import { impresionesDelPlan } from "../seo/gsc-impresiones";
import type { ReportPeriod } from "../../shared/report-schema";
import { pdfRangeKey, readPdfBytes, requestPdf } from "../reports/pdf/store";
import { createReport, updateReport } from "../reports/service";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance, type SesionConAlcance } from "./session";
import { AnaliticasPermissionError } from "./ui-errors";

const entradaWeb = z.object({ siteId: z.uuid() });
const entradaInforme = z.object({ siteId: z.uuid(), reportId: z.uuid() });

const aInforme = (r: Report): InformeUi => ({
  id: r.id,
  siteId: r.siteId,
  name: r.name,
  sections: r.sections,
  period: r.period as InformeUi["period"],
  schedule: r.schedule,
  nextSendAt: r.nextSendAt ? r.nextSendAt.toISOString() : null,
  aiSummary: r.aiSummary,
  active: r.active,
  createdAt: r.createdAt.toISOString(),
});

async function web(sesion: SesionConAlcance, siteId: string) {
  return exigirWeb(sesion, siteId, "informes");
}

/** Un informe de otra web o de otro espacio no existe; y leerlo exige el permiso de informes de esa web. */
async function informeDe(sesion: SesionConAlcance, siteId: string, reportId: string): Promise<Report> {
  await web(sesion, siteId);
  const informe = await sesion.data.reports.get(reportId);
  if (!informe || informe.siteId !== siteId) throw new ReportNotFoundError();
  return informe;
}

async function gestor(): Promise<SesionConAlcance> {
  const sesion = await requireSesionConAlcance();
  if (!esGestorDeEspacio(sesion.role)) throw new AnaliticasPermissionError();
  return sesion;
}

const deps = (s: SesionConAlcance) => ({ getData: () => s.data });

export const getInformesWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<InformesUi>("informes.listar", {}, async () => {
      const { siteId } = entradaWeb.parse(bruto);
      const sesion = await requireSesionConAlcance();
      const w = await web(sesion, siteId);
      const informes = await sesion.data.reports.listBySite(siteId);
      return { web: w, puedeGestionar: esGestorDeEspacio(sesion.role), informes: informes.map(aInforme) };
    }),
  );

export const getInformeWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<InformeDetalleUi>("informes.leer", {}, async () => {
      const { siteId, reportId } = entradaInforme.parse(bruto);
      const sesion = await requireSesionConAlcance();
      const w = await web(sesion, siteId);
      return { web: w, puedeGestionar: esGestorDeEspacio(sesion.role), informe: aInforme(await informeDe(sesion, siteId, reportId)) };
    }),
  );

export type VistaPreviaUi = InformeDetalleUi & { vista: ReportView };

/**
 * Vista previa del informe: compone la misma vista que verá el cliente, sin publicar enlace, sin enviar nada y
 * sin generar resumen por IA (usa el que ya esté guardado, si lo hay). Solo lectura.
 */
export const vistaPreviaInforme = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<VistaPreviaUi>("informes.vista-previa", {}, async () => {
      const { siteId, reportId } = entradaInforme.parse(bruto);
      const sesion = await requireSesionConAlcance();
      const w = await web(sesion, siteId);
      const informe = await informeDe(sesion, siteId, reportId);
      const vista = await composeReport(
        sesion.data,
        {
          marca: await resolveBranding(getAuthDatabase(), sesion.data, sesion.workspaceId),
          nombre: informe.name,
          periodo: reportPeriodSchema.parse(informe.period),
          siteId: informe.siteId,
          secciones: z.array(reportSectionSchema).parse(informe.sections),
          // Sin generación: si el informe no tiene resumen guardado, la vista previa sale sin resumen.
          resumen: informe.aiSummary ? servedSummary(sesion.data, informe.id) : undefined,
        },
        new Date(),
      );
      return { web: w, puedeGestionar: esGestorDeEspacio(sesion.role), informe: aInforme(informe), vista };
    }),
  );

export type InformeInternoUi = InformeDetalleUi & {
  /** Cifras del mismo periodo del informe (no «los últimos 30 días»): cliente e interno hablan del mismo tramo. */
  kpis: { nombre: string; valor: number | null; anterior: number | null; unidad: string | null }[];
  rango: { desde: string; hasta: string };
  plan: { tecnico: string; contenido: string; incluidos: { tecnico: number; contenido: number } };
  seoActivo: boolean;
};

/**
 * Informe interno: las cifras del periodo y el plan de acciones en dos documentos. Es solo para el panel (lo ve
 * quien gestiona) y nunca se sirve por el enlace público, que tiene sus propias acciones cerradas.
 */
export const informeInterno = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<InformeInternoUi>("informes.interno", {}, async () => {
      const { siteId, reportId } = entradaInforme.parse(bruto);
      const sesion = await gestor();
      const w = await web(sesion, siteId);
      const informe = await informeDe(sesion, siteId, reportId);
      const rango = periodRange(reportPeriodSchema.parse(informe.period), new Date());
      // Mismas cifras que el informe de cliente: se compone la vista y se aplanan sus KPI.
      const vista = await composeReport(
        sesion.data,
        { marca: await resolveBranding(getAuthDatabase(), sesion.data, sesion.workspaceId), nombre: informe.name, periodo: reportPeriodSchema.parse(informe.period), siteId, secciones: z.array(reportSectionSchema).parse(informe.sections) },
        new Date(),
      );
      const kpis = vista.secciones
        .filter((s) => s.seccion === "analiticas")
        .flatMap((s) => (s.seccion === "analiticas" ? s.fuentes.flatMap((f) => f.metricas.map((m) => ({ nombre: `${m.nombre} (${f.fuente})`, valor: m.valor, anterior: m.anterior ?? null, unidad: m.unidad }))) : []));
      const seoActivo = await sesion.data.modules.isActive("seo", siteId);
      const plan = seoActivo ? await planPorTipo(sesion.data, siteId, w.domain, new Date(), await impresionesDelPlan({ workspaceId: sesion.workspaceId, siteId })) : { tecnico: "", contenido: "", incluidos: { tecnico: 0, contenido: 0 }, fuera: { tecnico: 0, contenido: 0 } };
      return {
        web: w,
        puedeGestionar: true,
        informe: aInforme(informe),
        kpis,
        rango,
        plan: { tecnico: plan.tecnico, contenido: plan.contenido, incluidos: plan.incluidos },
        seoActivo,
      };
    }),
  );

export const crearInforme = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("informes.crear", {}, async () => {
      const { siteId, datos } = z.object({ siteId: z.uuid(), datos: reportInputSchema }).parse(bruto);
      const sesion = await gestor();
      await web(sesion, siteId);
      const creado = await createReport(deps(sesion), { workspaceId: sesion.workspaceId, siteId, datos });
      return { id: creado.id };
    }),
  );

export const editarInforme = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("informes.editar", {}, async () => {
      const { siteId, reportId, cambios } = entradaInforme.extend({ cambios: reportUpdateSchema }).parse(bruto);
      const sesion = await gestor();
      await informeDe(sesion, siteId, reportId);
      await updateReport(deps(sesion), { workspaceId: sesion.workspaceId, reportId, cambios });
      return { id: reportId };
    }),
  );

export const getEnlaceInforme = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<EnlaceInformeUi>("informes.enlace", {}, async () => {
      const { siteId, reportId } = entradaInforme.parse(bruto);
      const sesion = await requireSesionConAlcance();
      await informeDe(sesion, siteId, reportId);
      const info = await activeLinkInfo(getAuthDatabase(), sesion.workspaceId, reportId);
      return info ? { activo: true, createdAt: info.createdAt.toISOString(), expiresAt: info.expiresAt.toISOString() } : { activo: false, createdAt: null, expiresAt: null };
    }),
  );

export const getEnviosInforme = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<EnvioUi[]>("informes.envios", {}, async () => {
      const { siteId, reportId } = entradaInforme.parse(bruto);
      const sesion = await requireSesionConAlcance();
      await informeDe(sesion, siteId, reportId);
      const envios = await sesion.data.reports.listDeliveries(reportId);
      return envios.map((e) => ({
        id: e.id,
        periodKey: e.periodKey,
        scheduledFor: e.scheduledFor.toISOString(),
        status: e.status as EnvioUi["status"],
        attempts: e.attempts,
        errorCode: e.errorCode,
        sentAt: e.sentAt ? e.sentAt.toISOString() : null,
      }));
    }),
  );

/** Emite un enlace nuevo (revoca el anterior). La URL con el token solo viaja en esta respuesta y no se registra. */
export const emitirEnlaceInforme = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<EnlaceEmitidoUi>("informes.enlace.emitir", {}, async () => {
      const { siteId, reportId } = entradaInforme.parse(bruto);
      const sesion = await gestor();
      await informeDe(sesion, siteId, reportId);
      const emitido = await issueLink(getAuthDatabase(), { workspaceId: sesion.workspaceId, reportId, keyring: () => Keyring.fromEnv() });
      return { url: `${new URL(getEnv().BETTER_AUTH_URL).origin}/informe/${emitido.token}`, expiresAt: emitido.expiresAt.toISOString() };
    }),
  );

export const revocarEnlaceInforme = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ revocado: boolean }>("informes.enlace.revocar", {}, async () => {
      const { siteId, reportId } = entradaInforme.parse(bruto);
      const sesion = await gestor();
      await informeDe(sesion, siteId, reportId);
      return { revocado: await revokeLink(getAuthDatabase(), { workspaceId: sesion.workspaceId, reportId }) };
    }),
  );

/** Pide el PDF del informe (lo genera el trabajador) y devuelve su estado. */
export const pedirPdfInforme = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<PdfEstadoUi>("informes.pdf.pedir", {}, async () => {
      const { siteId, reportId } = entradaInforme.parse(bruto);
      const sesion = await gestor();
      const informe = await informeDe(sesion, siteId, reportId);
      const estado = await requestPdf(getAuthDatabase(), sesion.workspaceId, informe.id, pdfRangeKey(informe.period as ReportPeriod, new Date()));
      return { estado: estado.status, codigoError: estado.errorCode };
    }),
  );

/** Bytes del PDF listo, en base64 (la descarga del panel va por función de servidor). */
export const descargarPdfInforme = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ base64: string }>("informes.pdf.descargar", {}, async () => {
      const { siteId, reportId } = entradaInforme.parse(bruto);
      const sesion = await requireSesionConAlcance();
      const informe = await informeDe(sesion, siteId, reportId);
      const pdf = await readPdfBytes(getAuthDatabase(), sesion.workspaceId, informe.id, pdfRangeKey(informe.period as ReportPeriod, new Date()));
      if (!pdf) throw new ReportNotFoundError();
      return { base64: pdf.toString("base64") };
    }),
  );
