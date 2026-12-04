import type { Logger } from "pino";
import { CRMDEV_SSE_PATH, type CrmdevCliente, type CrmdevListado, type CrmdevProyecto } from "../../../shared/crmdev-schema";
import { getLogger } from "../../logger";
import { ConnectorInactiveError, type ConnectorRequest, type ConnectorResponse } from "../connector";
import { EndpointNotAllowedError, type ReadEndpoint } from "../read-endpoints";
import { assertReadTool, CRMDEV_TOOL_ARGS, CrmdevToolNotAllowedError, parseClients, parseProjectContacts, parseProjects, type CrmdevReadTool } from "./read-tools";
import { createSseParser } from "./sse";

export type CrmdevErrorCode = "clave_invalida" | "no_disponible" | "respuesta_no_valida";

/** Fallo hablando con CRMDev. El mensaje dice qué hacer y nunca lleva la clave ni el cuerpo de la respuesta. */
export class CrmdevError extends Error {
  constructor(readonly code: CrmdevErrorCode, mensaje: string) {
    super(mensaje);
    this.name = "CrmdevError";
  }
}

const PROTOCOLO = "2024-11-05";
const RUTA_MENSAJES = "/api/mcp/message";
const PREFIJO_PERMITIDO = "/api/mcp/";
/** Tiempo total de una sesión (apertura del flujo, handshake y llamada) y bytes máximos del flujo. */
export const CRMDEV_SESSION_TIMEOUT_MS = 15_000;
export const CRMDEV_STREAM_MAX_BYTES = 1024 * 1024;
const POST_TIMEOUT_MS = 10_000;
const POST_MAX_BYTES = 64 * 1024;

/** Entradas de la lista cerrada de lectura para el host configurado de CRMDev. */
export function crmdevReadEndpoints(host: string): ReadEndpoint[] {
  return [
    { id: "crmdev.sse", host, method: "GET", path: new RegExp(`^${CRMDEV_SSE_PATH}$`), example: CRMDEV_SSE_PATH, timeoutMs: CRMDEV_SESSION_TIMEOUT_MS, maxBytes: CRMDEV_STREAM_MAX_BYTES },
    { id: "crmdev.message", host, method: "POST", path: new RegExp(`^${RUTA_MENSAJES}$`), example: RUTA_MENSAJES, timeoutMs: POST_TIMEOUT_MS, maxBytes: POST_MAX_BYTES },
  ];
}

export interface CrmdevClientDeps {
  /** URL configurada del flujo (`https://host/api/mcp/sse`). Es el único origen al que se envía algo. */
  url: string;
  /** Requester con cerrojo, clave y lista cerrada ya aplicados. */
  request: (peticion: ConnectorRequest) => Promise<ConnectorResponse>;
  logger?: Logger;
  timeoutMs?: number;
  maxStreamBytes?: number;
}

/** Ruta y consulta del anuncio del servidor, siempre contra el origen configurado; cualquier otro origen anunciado se ignora. */
export function resolveMessageUrl(configurada: string, anunciada: string): string | undefined {
  let anuncio: URL;
  try {
    anuncio = new URL(anunciada, configurada);
  } catch {
    return undefined;
  }
  if (!anuncio.pathname.startsWith(PREFIJO_PERMITIDO) || anuncio.pathname.includes("..")) return undefined;
  return `${new URL(configurada).origin}${anuncio.pathname}${anuncio.search}`;
}

interface Pendiente {
  resolver: (valor: unknown) => void;
  rechazar: (error: Error) => void;
}

function estadoAError(estado: number): CrmdevError {
  if (estado === 401 || estado === 403) return new CrmdevError("clave_invalida", "CRMDev no acepta esta clave. Genera otra en CRMDev y pégala entera.");
  return new CrmdevError("no_disponible", "CRMDev no ha respondido bien. Inténtalo de nuevo en unos minutos.");
}

/** Los fallos propios (cerrojo cerrado, lista cerrada, CRMDev) pasan tal cual; el resto se resume sin detalle técnico. */
function traducir(error: unknown): Error {
  if (error instanceof CrmdevError || error instanceof ConnectorInactiveError || error instanceof EndpointNotAllowedError) return error;
  return new CrmdevError("no_disponible", "CRMDev no ha respondido bien. Inténtalo de nuevo en unos minutos.");
}

/**
 * Cliente del MCP de CRMDev por el SSE antiguo: abre el flujo, lee el evento `endpoint`, envía
 * `initialize`, `notifications/initialized` y `tools/call` por POST y recoge cada respuesta del flujo
 * por `id`. Solo llama a la lista cerrada de lectura; cierra el flujo al terminar o fallar.
 */
export function createCrmdevClient(deps: CrmdevClientDeps) {
  const logger = () => deps.logger ?? getLogger();
  const timeoutMs = deps.timeoutMs ?? CRMDEV_SESSION_TIMEOUT_MS;

  /**
   * Abre una sola sesión, hace `initialize` una vez y envía cada llamada por turnos. Las herramientas se
   * comprueban todas contra la lista cerrada antes de abrir nada.
   */
  async function callTools(llamadas: { nombre: string; argumentos: Record<string, unknown> }[]): Promise<unknown[]> {
    for (const { nombre } of llamadas) {
      try {
        assertReadTool(nombre);
      } catch (error) {
        logger().warn({ evento: "crmdev.herramienta.rechazada", herramienta: nombre.slice(0, 80) }, "Herramienta de CRMDev fuera de la lista cerrada");
        throw error;
      }
    }
    const abortador = new AbortController();
    let abortado = false;
    const analizar = createSseParser();
    const pendientes = new Map<number, Pendiente>();
    let parar: (() => void) | undefined;
    let alAnunciar: ((url: string | undefined) => void) | undefined;
    const anuncio = new Promise<string | undefined>((resolver) => (alAnunciar = resolver));
    let causa: Error | undefined;

    const flujo = deps
      .request({
        url: deps.url,
        method: "GET",
        headers: { accept: "text/event-stream" },
        timeoutMs,
        maxBytes: deps.maxStreamBytes ?? CRMDEV_STREAM_MAX_BYTES,
        signal: abortador.signal,
        onData: (trozo, detener) => {
          parar = detener;
          for (const evento of analizar(trozo)) {
            if (evento.event === "endpoint") alAnunciar?.(evento.data.trim());
            else if (evento.event === "message") entregar(evento.data);
          }
        },
      })
      .then((r) => {
        if (r.status < 200 || r.status >= 300) causa = estadoAError(r.status);
      })
      .catch((error: unknown) => {
        causa = traducir(error);
        // Un corte pedido por nosotros (fallo antes del primer trozo) no es un fallo del flujo que haya que anotar.
        if (causa === error || abortado) return;
        logger().warn({ evento: "crmdev.flujo.fallo", causa: error instanceof Error ? error.name : "desconocido" }, "Fallo del flujo de CRMDev");
      })
      .finally(() => {
        alAnunciar?.(undefined);
        const fallo = causa ?? new CrmdevError("no_disponible", "CRMDev cerró la conexión antes de responder. Inténtalo de nuevo en unos minutos.");
        for (const p of pendientes.values()) p.rechazar(fallo);
        pendientes.clear();
      });

    function entregar(datos: string): void {
      let mensaje: unknown;
      try {
        mensaje = JSON.parse(datos);
      } catch {
        return;
      }
      if (typeof mensaje !== "object" || mensaje === null) return;
      const { id, result, error } = mensaje as { id?: unknown; result?: unknown; error?: unknown };
      if (typeof id !== "number") return;
      const p = pendientes.get(id);
      // Un id desconocido se ignora: nunca se interpreta como respuesta de otra petición.
      if (!p) return;
      pendientes.delete(id);
      if (error !== undefined) p.rechazar(new CrmdevError("respuesta_no_valida", "CRMDev rechazó la petición. Inténtalo de nuevo en unos minutos."));
      else p.resolver(result);
    }

    let urlMensajes: string | undefined;
    async function enviar(cuerpo: Record<string, unknown>): Promise<void> {
      const r = await deps
        .request({ url: urlMensajes!, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", ...cuerpo }) })
        .catch((error: unknown) => {
          throw traducir(error);
        });
      if (r.status !== 202 && r.status !== 200) throw estadoAError(r.status);
    }
    let siguienteId = 0;
    async function pedir(metodo: string, params: Record<string, unknown>): Promise<unknown> {
      const id = ++siguienteId;
      const respuesta = new Promise<unknown>((resolver, rechazar) => pendientes.set(id, { resolver, rechazar }));
      respuesta.catch(() => undefined);
      await enviar({ id, method: metodo, params });
      return respuesta;
    }

    try {
      const anunciada = await anuncio;
      if (anunciada === undefined) throw causa ?? new CrmdevError("no_disponible", "CRMDev no ha anunciado su canal de mensajes. Inténtalo de nuevo en unos minutos.");
      urlMensajes = resolveMessageUrl(deps.url, anunciada);
      if (!urlMensajes) {
        logger().warn({ evento: "crmdev.endpoint.rechazado" }, "CRMDev anunció una ruta de mensajes fuera de /api/mcp/");
        throw new CrmdevError("respuesta_no_valida", "CRMDev anunció una ruta de mensajes no válida.");
      }
      await pedir("initialize", { protocolVersion: PROTOCOLO, capabilities: {}, clientInfo: { name: "atalaya", version: "1.0.0" } });
      await enviar({ method: "notifications/initialized" });
      const resultados: unknown[] = [];
      for (const { nombre, argumentos } of llamadas) resultados.push(await pedir("tools/call", { name: nombre, arguments: argumentos }));
      return resultados;
    } finally {
      // Con el flujo ya abierto se cierra con `parar`; si falló antes del primer trozo no hay `parar` y se corta la
      // petición al momento, sin esperar al plazo de la sesión.
      if (parar) parar();
      else {
        abortado = true;
        abortador.abort();
      }
      await flujo;
    }
  }

  async function callTool(nombre: string, argumentos: Record<string, unknown>): Promise<unknown> {
    return (await callTools([{ nombre, argumentos }]))[0];
  }

  function textoDelResultado(resultado: unknown): unknown {
    const contenido = (resultado as { content?: unknown } | null)?.content;
    const bloque = Array.isArray(contenido) ? (contenido as { type?: unknown; text?: unknown }[]).find((b) => b?.type === "text") : undefined;
    if (typeof bloque?.text !== "string") throw new CrmdevError("respuesta_no_valida", "CRMDev devolvió una respuesta inesperada. Inténtalo de nuevo en unos minutos.");
    if ((resultado as { isError?: unknown }).isError === true) throw new CrmdevError("no_disponible", "CRMDev no ha podido atender la petición. Inténtalo de nuevo en unos minutos.");
    try {
      return JSON.parse(bloque.text);
    } catch {
      throw new CrmdevError("respuesta_no_valida", "CRMDev devolvió una respuesta inesperada. Inténtalo de nuevo en unos minutos.");
    }
  }

  function analizarResultado<T>(resultado: unknown, analizar: (json: unknown) => T): T {
    const json = textoDelResultado(resultado);
    try {
      return analizar(json);
    } catch {
      throw new CrmdevError("respuesta_no_valida", "CRMDev devolvió una respuesta inesperada. Inténtalo de nuevo en unos minutos.");
    }
  }

  async function leer<T>(herramienta: CrmdevReadTool, analizar: (json: unknown) => T): Promise<T> {
    return analizarResultado(await callTool(herramienta, { ...CRMDEV_TOOL_ARGS }), analizar);
  }

  /** Clientes y proyectos en una sola sesión: un `initialize` y dos `tools/call`. */
  async function listAll(): Promise<{ clientes: CrmdevListado<CrmdevCliente>; proyectos: CrmdevListado<CrmdevProyecto> }> {
    const [clientes, proyectos] = await callTools([
      { nombre: "list_clients", argumentos: { ...CRMDEV_TOOL_ARGS } },
      { nombre: "list_projects", argumentos: { ...CRMDEV_TOOL_ARGS } },
    ]);
    return { clientes: analizarResultado(clientes, parseClients), proyectos: analizarResultado(proyectos, parseProjects) };
  }

  /** Contactos del proyecto: el `projectId` es el único argumento y lo fija Atalaya, no quien llama a la ruta. */
  async function getProjectContacts(projectId: string): Promise<{ email: string; primary: boolean }[]> {
    return analizarResultado(await callTool("get_project", { projectId }), parseProjectContacts);
  }

  return {
    callTool,
    getProjectContacts,
    listAll,
    listClients: (): Promise<CrmdevListado<CrmdevCliente>> => leer("list_clients", parseClients),
    listProjects: (): Promise<CrmdevListado<CrmdevProyecto>> => leer("list_projects", parseProjects),
  };
}

export type CrmdevClient = ReturnType<typeof createCrmdevClient>;
export { CrmdevToolNotAllowedError };
