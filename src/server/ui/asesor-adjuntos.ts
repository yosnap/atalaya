import { z } from "zod";
import { ADJUNTOS_POR_DIA, ADJUNTOS_POR_MENSAJE_MAX, ADJUNTO_BYTES_MAX } from "../../shared/ai-advisor";
import { ASESOR_ADJUNTOS_IP_LIMITS, ASESOR_ADJUNTOS_USER_LIMITS, type RateLimiter } from "../http/rate-limiter";
import { transportConfigFromEnv } from "../http/config";
import { resolveRequestContext } from "../http/request-context";
import { getLogger } from "../logger";
import { analizarAdjunto } from "../seo/adjuntos";
import { datosDelEspacio, getAsesorStreamRuntime } from "./asesor-stream-runtime";
import { cargarAlcance, exigirWeb, resolveSesion } from "./session";
import { mapUiError } from "./ui-errors";

/**
 * Subida de adjuntos del chat (`POST /api/asesor/adjuntos`), multipart con hasta 3 archivos.
 *
 * Misma protección que la ruta del stream: POST y mismo origen, sesión, permiso de la web y comprobación del
 * módulo y del interruptor del chat. El límite de cuerpo se mide aquí (3 × 2 MB + margen de multipart); el
 * proxy de delante puede rechazear antes, y eso también se prueba sobre la imagen construida.
 */

/** 3 archivos × 2 MB, más el margen del propio multipart (nombres, cabeceras). */
const CUERPO_MAX = 3 * ADJUNTO_BYTES_MAX + 512 * 1024;
/** Los adjuntos que se suben y nunca se envían se limpian a la hora: no inundan la tabla ni el tope diario. */
const PENDIENTES_VIDA_MS = 60 * 60 * 1000;

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const responder = (status: number, cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...JSON_HEADERS, ...cabeceras } });

const sitioSchema = z.object({ siteId: z.uuid() });

export async function handleAsesorAdjuntos(request: Request, deps: { limiter?: RateLimiter } = {}): Promise<Response> {
  const logger = getLogger();
  const url = new URL(request.url);

  if (request.method !== "POST") {
    return responder(405, { error: { code: "metodo_no_permitido", message: "Esta ruta solo admite POST." } }, { allow: "POST" });
  }

  // Mismo origen que el stream: si el navegador manda `Origin`, tiene que ser el suyo.
  const origen = request.headers.get("origin");
  if (origen) {
    const hostOrigen = (() => {
      try {
        return new URL(origen).host;
      } catch {
        return "";
      }
    })();
    if (hostOrigen !== url.host) {
      return responder(403, { error: { code: "origen_no_permitido", message: "La petición no viene de esta aplicación." } });
    }
  }

  const sesion = await resolveSesion(request.headers);
  if (!sesion) {
    return responder(401, { error: { code: "sesion_caducada", message: "Tu sesión ha caducado. Identifícate de nuevo para continuar." } });
  }

  const runtime = getAsesorStreamRuntime();
  const limiter = deps.limiter ?? runtime.limiter;
  const porUsuario = await limiter.consume(`asesor-adjuntos:usuario:${sesion.userId}`, ASESOR_ADJUNTOS_USER_LIMITS);
  if (!porUsuario.ok) {
    return responder(429, { error: { code: "demasiadas_peticiones", message: "Demasiadas subidas seguidas. Espera un minuto y vuelve a intentarlo." } });
  }
  // La IP sale del contexto de transporte (proxy de confianza), no de una cabecera que el cliente forgea.
  const ipCliente = resolveRequestContext(request, transportConfigFromEnv()).ip;
  const porIp = await limiter.consume(`asesor-adjuntos:ip:${ipCliente}`, ASESOR_ADJUNTOS_IP_LIMITS);
  if (!porIp.ok) {
    return responder(429, { error: { code: "demasiadas_peticiones", message: "Demasiadas subidas desde esta conexión. Espera un minuto." } });
  }

  let bruto: ArrayBuffer;
  try {
    bruto = await request.arrayBuffer();
  } catch {
    return responder(400, { error: { code: "cuerpo_invalido", message: "La petición no se puede leer." } });
  }
  if (bruto.byteLength > CUERPO_MAX) {
    return responder(413, { error: { code: "cuerpo_demasiado_grande", message: "Has enviado demasiado: como máximo 3 archivos de 2 MB cada uno." } });
  }
  let formulario: FormData;
  try {
    // El cuerpo se re-construye con el content-type original: sin él, `formData()` no reconoce el multipart.
    formulario = await new Response(bruto, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
  } catch {
    return responder(400, { error: { code: "cuerpo_invalido", message: "La petición no se puede leer." } });
  }

  const valida = sitioSchema.safeParse({ siteId: formulario.get("siteId") });
  if (!valida.success) {
    return responder(400, { error: { code: "validacion", message: "Falta la web a la que pertenece el adjunto." } });
  }
  const siteId = valida.data.siteId;

  const espacio = datosDelEspacio(sesion.workspaceId);
  const conAlcance = await cargarAlcance({ ...sesion, data: espacio });
  let web;
  try {
    web = await exigirWeb(conAlcance, siteId, "asesor");
  } catch (error) {
    const { error: mapeado } = mapUiError(error);
    return responder(mapeado.code === "sesion_caducada" ? 401 : 404, { error: mapeado });
  }

  // Sin módulo ni chat encendidos no tiene sentido subir nada: se dice antes, no después.
  if (!(await espacio.modules.isActive("seo", web.id))) {
    return responder(403, { error: { code: "modulo_apagado", message: "El módulo SEO está apagado para esta web: enciéndelo para usar el asesor." } });
  }
  const ajustes = await espacio.settings.get();
  if (!ajustes.aiSummariesEnabled || !ajustes.aiAdvisorChatEnabled) {
    return responder(403, { error: { code: "asesor_apagado", message: "El chat del asesor está apagado en este espacio." } });
  }

  const archivos = formulario.getAll("archivos").filter((valor): valor is File => valor instanceof File);
  if (archivos.length === 0) {
    return responder(400, { error: { code: "sin_archivos", message: "No has seleccionado ningún archivo." } });
  }
  if (archivos.length > ADJUNTOS_POR_MENSAJE_MAX) {
    return responder(400, { error: { code: "demasiados_archivos", message: `Como máximo ${ADJUNTOS_POR_MENSAJE_MAX} archivos por mensaje.` } });
  }

  // Tope diario de 20 adjuntos por espacio (D3): cuenta lo ya subido hoy, no lo que se va a enviar.
  // El conteo y el guardado van juntos bajo el mismo manejo de errores: un fallo de base de datos no puede
  // escaparse como un 500 genérico sin log (regla 2.7).
  // B1 aceptado: el conteo no es atómico (dos subidas concurrentes podrían pasar de 20). Lo acotan los
  // límites por minuto y el coste es basura temporal, no fuga; un cerrojo en la tabla sería la corrección.
  try {
    const subidosHoy = await espacio.advisor.countAttachmentsSince(new Date(Date.now() - 86_400_000));
    if (subidosHoy + archivos.length > ADJUNTOS_POR_DIA) {
      return responder(429, { error: { code: "tope_diario", message: `Has subido ${subidosHoy} de ${ADJUNTOS_POR_DIA} adjuntos de hoy. El tope se renueva cada 24 horas.` } });
    }

    // Limpieza de los que se subieron y nunca se enviaron, para no acumular basura ni contarlos doble.
    await espacio.advisor
      .deletePendingAttachmentsOlderThan(new Date(Date.now() - PENDIENTES_VIDA_MS))
      .catch((error: unknown) => {
        logger.warn(
          { evento: "asesor.adjuntos.limpieza_fallida", siteId, codigo: error instanceof Error ? error.name : "desconocido" },
          "La limpieza de adjuntos pendientes ha fallado",
        );
        return 0;
      });

    const guardados: { id: string; nombre: string; extension: string; caracteres: number; truncado: boolean }[] = [];
    for (const archivo of archivos) {
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await archivo.arrayBuffer());
      } catch {
        return responder(400, { error: { code: "archivo_ilegible", message: `No se ha podido leer «${archivo.name}». Vuelve a subirlo.` } });
      }
      const analizado = analizarAdjunto(archivo.name, bytes);
      if (!analizado.ok) {
        logger.warn({ evento: "asesor.adjunto.rechazado", siteId, codigo: analizado.error.code }, "Un adjunto ha sido rechazado");
        return responder(400, { error: analizado.error });
      }
      const fila = await espacio.advisor.saveAttachment({
        siteId: web.id,
        filename: analizado.adjunto.nombre,
        extension: analizado.adjunto.extension,
        sizeBytes: analizado.adjunto.sizeBytes,
        content: analizado.adjunto.contenido,
        truncated: analizado.adjunto.truncado,
      });
      guardados.push({ id: fila.id, nombre: fila.filename, extension: fila.extension, caracteres: fila.content.length, truncado: fila.truncated });
    }

    logger.info({ evento: "asesor.adjuntos.subidos", siteId, numero: guardados.length }, "Adjuntos del chat subidos");
    return responder(200, { adjuntos: guardados });
  } catch (error) {
    const { error: mapeado, nivel } = mapUiError(error);
    logger[nivel]({ evento: "asesor.adjuntos.fallo", siteId, codigo: mapeado.code }, "La subida de adjuntos ha fallado");
    return responder(500, { error: { code: "fallo_al_subir", message: "No se han podido guardar los adjuntos. Inténtalo de nuevo en un momento." } });
  }
}