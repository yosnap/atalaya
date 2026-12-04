import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import { z } from "zod";
import { REPORT_CODE_INVALID_MESSAGE, REPORT_CODE_REQUEST_MESSAGE, reportPeriodSchema, reportSectionSchema } from "../../shared/report-schema";
import type { Database, WorkspaceData } from "../db";
import { ApiError } from "../http/api-error";
import { REPORT_PDF_SESSION_LIMITS, REPORT_VIEW_IP_LIMITS } from "../http/rate-limiter";
import { resolveRequestContext, type TransportConfig } from "../http/request-context";
import { reportHeaders } from "../http/report-headers";
import { errorResponse, jsonResponse, type ErrorLogContext } from "../http/responses";
import { guardTransport, readLimitedBody } from "../http/transport-guard";
import { getLogger } from "../logger";
import { requestAccessCode, verifyAccessCode, type AccessCodeDeps } from "./access-code";
import { resolveBranding } from "./branding";
import { servedSummary } from "./ai-summary";
import { composeReport } from "./compose";
import { pdfRangeKey, readPdfBytes, requestPdf } from "./pdf/store";
import { resolveLink } from "./links";
import { clearSessionCookie, closeReportSession, openReportSession, readSessionCookie, sessionCookie, validateReportSession } from "./session";

export interface ReportPublicDeps extends AccessCodeDeps {
  db: Database;
  config: TransportConfig;
  getData: (workspaceId: string) => WorkspaceData;
}

const cuerpoCodigo = z.object({ codigo: z.string().max(32) }).strict();
const ACCIONES = ["codigo", "verificar", "datos", "pdf", "descargar", "salir"] as const;

/** Muestra del token para el log: nunca el valor, solo el id del enlace cuando se llegó a resolver. */
const SIN_SESION = new ApiError(401, "sesion_no_valida", "Tu acceso al informe ha caducado. Pide un código nuevo para volver a entrar.");

async function leerCuerpo<T>(request: Request, esquema: z.ZodType<T>, max: number): Promise<T> {
  let datos: unknown;
  try {
    datos = JSON.parse(new TextDecoder().decode(await readLimitedBody(request, max)));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "cuerpo_no_valido", "La petición no es válida.");
  }
  const r = esquema.safeParse(datos);
  if (!r.success) throw new ApiError(400, "cuerpo_no_valido", "La petición no es válida.");
  return r.data;
}

/**
 * Atiende `/informe/<token>/<acción>`: pedir código, verificarlo, leer el informe con la sesión y salir. Todo sale
 * con las cabeceras de `/informe/*` y con el formato de error único. El token nunca se registra: en el log solo
 * entra el id del enlace cuando se resolvió.
 */
export async function handleReportRequest(request: Request, deps: ReportPublicDeps, peerOverride?: string | null): Promise<Response> {
  const logger: Logger = deps.logger ?? getLogger();
  const ahora = (deps.now ?? (() => new Date()))();
  const requestId = randomUUID();
  const url = new URL(request.url);
  const [, , token = "", accion = ""] = url.pathname.split("/");
  const transporte = resolveRequestContext(request, deps.config, peerOverride);
  const contexto: ErrorLogContext = { ruta: `${request.method} /informe/[token]/${accion}`, requestId, ip: transporte.ip };
  const cabeceras = { ...reportHeaders(deps.config), "x-request-id": requestId };
  const salida = (status: number, cuerpo: unknown, extra: Record<string, string> = {}) => jsonResponse(status, cuerpo, { ...cabeceras, ...extra });

  try {
    guardTransport({ request, context: transporte, config: deps.config, scope: "informe", route: contexto.ruta, logger });
    if (!(ACCIONES as readonly string[]).includes(accion) || !token) throw new ApiError(404, "ruta_no_encontrada", "No hemos encontrado esta página.");
    const metodoEsperado = accion === "datos" ? "GET" : "POST";
    if (request.method !== metodoEsperado) {
      throw new ApiError(405, "metodo_no_permitido", `Esta ruta no admite ${request.method}.`, { headers: { allow: metodoEsperado } });
    }

    if (accion === "codigo") {
      const r = await requestAccessCode({ ...deps, marca: deps.marca ?? (async (workspaceId: string) => resolveBranding(deps.db, deps.crmdev.getData(workspaceId), workspaceId)) }, token, transporte.ip);
      if (!r.ok) throw deps.limiter.exceeded({ ok: false, retryAfterSeconds: r.retryAfterSeconds, window: { seconds: 0, max: 0 } }, { ruta: contexto.ruta, ip: transporte.ip });
      return salida(200, { ok: true, mensaje: REPORT_CODE_REQUEST_MESSAGE });
    }

    if (accion === "verificar") {
      const { codigo } = await leerCuerpo(request, cuerpoCodigo, 1024);
      const r = await verifyAccessCode(deps, token, codigo, transporte.ip);
      if (!r.ok && r.motivo === "limite") {
        throw deps.limiter.exceeded({ ok: false, retryAfterSeconds: r.retryAfterSeconds, window: { seconds: 0, max: 0 } }, { ruta: contexto.ruta, ip: transporte.ip });
      }
      if (!r.ok) throw new ApiError(401, "codigo_no_valido", REPORT_CODE_INVALID_MESSAGE);
      contexto.enlace = r.linkId;
      const sesion = await openReportSession(deps.db, { workspaceId: r.workspaceId, linkId: r.linkId, recipientHash: r.recipientHash, now: ahora });
      return salida(200, { ok: true }, { "set-cookie": sessionCookie(sesion.token, sesion.expiresAt, ahora) });
    }

    if (accion === "salir") {
      const valor = readSessionCookie(request.headers.get("cookie"));
      if (valor) await closeReportSession(deps.db, valor, ahora);
      return salida(200, { ok: true }, { "set-cookie": clearSessionCookie() });
    }

    // datos
    const porIp = await deps.limiter.consume(`informe-vista-ip:${transporte.ip}`, REPORT_VIEW_IP_LIMITS);
    if (!porIp.ok) throw deps.limiter.exceeded(porIp, { ruta: contexto.ruta, ip: transporte.ip });
    const sesion = await validateReportSession(deps.db, readSessionCookie(request.headers.get("cookie")), ahora);
    const enlace = sesion ? await resolveLink(deps.db, token, ahora) : undefined;
    if (!sesion || !enlace || enlace.linkId !== sesion.linkId) throw SIN_SESION;
    contexto.enlace = sesion.linkId;
    const data = deps.getData(sesion.workspaceId);
    const informe = await data.reports.get(sesion.reportId);
    if (!informe?.active) throw SIN_SESION;
    if (accion === "pdf" || accion === "descargar") {
      const periodo = reportPeriodSchema.parse(informe.period);
      const clave = pdfRangeKey(periodo, ahora);
      if (accion === "pdf") {
        const estado = await requestPdf(deps.db, sesion.workspaceId, informe.id, clave, ahora);
        return salida(estado.status === "listo" || estado.status === "fallido" ? 200 : 202, estado);
      }
      const porSesion = await deps.limiter.consume(`informe-pdf-sesion:${sesion.sessionId}`, REPORT_PDF_SESSION_LIMITS);
      if (!porSesion.ok) throw deps.limiter.exceeded(porSesion, { ruta: contexto.ruta, ip: transporte.ip });
      const pdf = await readPdfBytes(deps.db, sesion.workspaceId, informe.id, clave, ahora);
      if (!pdf) throw new ApiError(404, "pdf_no_disponible", "El PDF ya no está disponible. Genera uno nuevo.");
      return new Response(new Uint8Array(pdf), { status: 200, headers: { ...cabeceras, "content-type": "application/pdf", "content-disposition": 'attachment; filename="informe.pdf"', "content-length": String(pdf.byteLength) } });
    }
    const vista = await composeReport(
      data,
      { marca: await resolveBranding(deps.db, data, sesion.workspaceId), nombre: informe.name, periodo: reportPeriodSchema.parse(informe.period), siteId: informe.siteId, secciones: z.array(reportSectionSchema).parse(informe.sections), resumen: informe.aiSummary ? servedSummary(data, informe.id) : undefined },
      ahora,
    );
    return salida(200, vista);
  } catch (error) {
    const respuesta = errorResponse(error, contexto, deps.config, logger);
    const final = new Headers(respuesta.headers);
    for (const [k, v] of Object.entries(cabeceras)) final.set(k, v);
    return new Response(respuesta.body, { status: respuesta.status, headers: final });
  }
}
