import { createSummaryProvider } from "../connectors/ai/factory";
import { getEnv } from "../env";
import { getLogger } from "../logger";
import { ASESOR_STREAM_IP_LIMITS, ASESOR_STREAM_USER_LIMITS, type RateLimiter } from "../http/rate-limiter";
import { transportConfigFromEnv } from "../http/config";
import { resolveRequestContext } from "../http/request-context";
import { esGestorDeEspacio } from "../../shared/roles";
import { entradaPreguntaAsesorSchema } from "../../shared/asesor-ui";
import { getAsesorStreamRuntime, datosDelEspacio } from "./asesor-stream-runtime";
import { cargarAlcance, exigirWeb, resolveSesion } from "./session";
import { mapUiError } from "./ui-errors";

/** Cuerpo máximo de la petición: pregunta, web e hilo. Nada más viaja por esta ruta. */
const CUERPO_MAX = 32 * 1024;

/**
 * Una línea JSON por trozo. Se usa NDJSON y no SSE por simplicidad de parseo en el cliente; el contenido va sin
 * interpretar y el cliente lo pinta como Markdown seguro.
 */
type Linea = { t: "delta"; texto: string } | { t: "fin"; threadId: string; usadas: number; tope: number } | { t: "error"; codigo: string; mensaje: string };

const linea = (valor: Linea) => `${JSON.stringify(valor)}\n`;

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

/**
 * Respuesta en vivo del asesor: `POST /api/asesor/stream`.
 *
 * Por qué POST y no un GET con `EventSource`: un GET con cookie se puede abrir desde cualquier web que visite el
 * gestor y cada apertura gasta tope de IA. Con POST, el navegador manda `Origin` y se comprueba; además se exige la
 * sesión, el permiso de la web, el módulo y los interruptores, igual que la server function de siempre.
 */
export async function handleAsesorStream(request: Request, deps: { limiter?: RateLimiter } = {}): Promise<Response> {
  const logger = getLogger();
  const url = new URL(request.url);

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: { code: "metodo_no_permitido", message: "Esta ruta solo admite POST." } }), {
      status: 405,
      headers: { ...JSON_HEADERS, allow: "POST" },
    });
  }

  // Mismo origen: si el navegador manda `Origin`, tiene que ser el suyo. Sin cabecera (clientes que no la mandan) se
  // sigue adelante: la sesión por cookie es `SameSite` y la petición tendría que ser del propio sitio.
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
      return new Response(JSON.stringify({ error: { code: "origen_no_permitido", message: "La petición no viene de esta aplicación." } }), {
        status: 403,
        headers: JSON_HEADERS,
      });
    }
  }

  // B3 aceptado: el cuerpo se mide después de leerlo entero; el proxy de delante acota y una petición
  // directa ya está autenticada (sesión + límite por usuario). Medir el stream antes de leerlo sería la corrección.
  const bruto = await request.text();
  if (bruto.length > CUERPO_MAX) {
    return new Response(JSON.stringify({ error: { code: "cuerpo_demasiado_grande", message: "La pregunta es demasiado larga." } }), {
      status: 413,
      headers: JSON_HEADERS,
    });
  }
  let entrada: unknown;
  try {
    entrada = JSON.parse(bruto);
  } catch {
    return new Response(JSON.stringify({ error: { code: "cuerpo_invalido", message: "La petición no se puede leer." } }), {
      status: 400,
      headers: JSON_HEADERS,
    });
  }

  const valida = entradaPreguntaAsesorSchema.safeParse(entrada);
  if (!valida.success) {
    return new Response(JSON.stringify({ error: { code: "validacion", message: "Revisa la pregunta y vuelve a intentarlo." } }), {
      status: 400,
      headers: JSON_HEADERS,
    });
  }
  const datos = valida.data;

  const sesion = await resolveSesion(request.headers);
  if (!sesion) {
    return new Response(JSON.stringify({ error: { code: "sesion_caducada", message: "Tu sesión ha caducado. Identifícate de nuevo para continuar." } }), {
      status: 401,
      headers: JSON_HEADERS,
    });
  }

  const runtime = getAsesorStreamRuntime();
  const limiter = deps.limiter ?? runtime.limiter;
  const porUsuario = await limiter.consume(`asesor-stream:usuario:${sesion.userId}`, ASESOR_STREAM_USER_LIMITS);
  if (!porUsuario.ok) {
    return new Response(JSON.stringify({ error: { code: "demasiadas_peticiones", message: "Demasiadas respuestas seguidas. Espera un minuto y vuelve a preguntar." } }), {
      status: 429,
      headers: JSON_HEADERS,
    });
  }
  // La IP sale del contexto de transporte (proxy de confianza), no de una cabecera que el cliente forgea.
  const ipCliente = resolveRequestContext(request, transportConfigFromEnv()).ip;
  const porIp = await limiter.consume(`asesor-stream:ip:${ipCliente}`, ASESOR_STREAM_IP_LIMITS);
  if (!porIp.ok) {
    return new Response(JSON.stringify({ error: { code: "demasiadas_peticiones", message: "Demasiadas respuestas seguidas desde esta conexión. Espera un minuto." } }), {
      status: 429,
      headers: JSON_HEADERS,
    });
  }

  const espacio = datosDelEspacio(sesion.workspaceId);
  const conAlcance = await cargarAlcance({ ...sesion, data: espacio });
  let web;
  try {
    web = await exigirWeb(conAlcance, datos.siteId, "asesor");
  } catch (error) {
    const { error: mapeado } = mapUiError(error);
    return new Response(JSON.stringify({ error: mapeado }), { status: mapeado.code === "sesion_caducada" ? 401 : 404, headers: JSON_HEADERS });
  }
  // Un colaborador solo puede continuar sus propias conversaciones (D6), igual que en la server function.
  if (datos.threadId && !esGestorDeEspacio(sesion.role)) {
    const hilo = await espacio.advisor.getThread(datos.threadId);
    if (!hilo || hilo.siteId !== web.id || hilo.createdBy !== sesion.userId) {
      return new Response(JSON.stringify({ error: { code: "no_encontrada", message: "Esa conversación no existe." } }), { status: 404, headers: JSON_HEADERS });
    }
  }

  const provider = createSummaryProvider(getEnv(), {
    fetch: async (destino, init) => {
      const r = await fetch(destino, { method: init.method, headers: init.headers, body: init.body, signal: init.signal, redirect: "error" });
      return { status: r.status, text: () => r.text() };
    },
  });

  const control = new AbortController();
  // Si el navegador se va (pestaña cerrada o «Cancelar»), se aborta la llamada y la reserva se cierra como cancelada.
  request.signal.addEventListener("abort", () => control.abort(), { once: true });

  const { preguntarAlAsesorEnStream } = await import("../seo/advisor");
  let stream;
  try {
    stream = await preguntarAlAsesorEnStream({ data: espacio, provider: provider ?? null }, {
      siteId: datos.siteId,
      threadId: datos.threadId ?? null,
      pregunta: datos.pregunta,
      adjuntos: datos.adjuntos,
      superficie: "chat",
      actor: { kind: "usuario", id: sesion.userId },
    }, { signal: control.signal });
  } catch (error) {
    const { error: mapeado, nivel } = mapUiError(error);
    logger[nivel]({ evento: "asesor.stream.rechazada", siteId: datos.siteId, codigo: mapeado.code }, "No se ha podido abrir la respuesta en vivo");
    return new Response(JSON.stringify({ error: mapeado }), { status: mapeado.code === "sin_permiso" ? 403 : 400, headers: JSON_HEADERS });
  }

  const encoder = new TextEncoder();
  const cuerpo = new ReadableStream<Uint8Array>({
    async start(contralor) {
      try {
        for await (const trozo of stream.texto) {
          if (control.signal.aborted) break;
          contralor.enqueue(encoder.encode(linea({ t: "delta", texto: trozo })));
        }
        if (!control.signal.aborted) {
          contralor.enqueue(encoder.encode(linea({ t: "fin", threadId: stream.threadId, usadas: stream.usadas, tope: stream.tope })));
        }
      } catch (error) {
        const { error: mapeado, nivel } = mapUiError(error);
        logger[nivel]({ evento: "asesor.stream.fallida", siteId: datos.siteId, codigo: mapeado.code }, "La respuesta en vivo se ha cortado");
        if (!control.signal.aborted) {
          contralor.enqueue(encoder.encode(linea({ t: "error", codigo: mapeado.code, mensaje: mapeado.message })));
        }
      } finally {
        contralor.close();
      }
    },
    cancel() {
      // El cliente se ha ido: se corta la llamada y la reserva queda como cancelada (D7: no se guarda el parcial).
      control.abort();
    },
  });

  return new Response(cuerpo, {
    status: 200,
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      // Sin bufferizar en el proxy de delante: si se bufferiza, el texto no aparece hasta el final.
      "x-accel-buffering": "no",
    },
  });
}
