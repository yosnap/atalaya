import { ResponseTooLargeError, type ConnectorRequest, type ConnectorTransport } from "../connector";

export interface CrmdevDoubleOptions {
  host?: string;
  /** Clave que acepta el doble; con otra responde 401. */
  key?: string;
  /** Origen que anuncia el evento `endpoint` (CRMDev real anuncia `http://localhost:3000`). */
  announceOrigin?: string;
  /** Ruta que anuncia el evento `endpoint`. */
  announcePath?: string;
  clients?: unknown[];
  projects?: unknown[];
  /** Respuesta de `get_project` por id de proyecto. */
  contacts?: Record<string, unknown>;
  /** Eventos extra que el doble empuja por el flujo tras el `initialize` (p. ej. un `id` desconocido). */
  extraEvents?: string[];
  /** Bytes que el doble empuja de golpe tras el anuncio, para probar el tope del flujo. */
  flood?: number;
  /** El doble no responde nunca a `tools/call`: prueba el tiempo máximo. */
  silent?: boolean;
  /** El flujo se abre (200) pero no envía ningún trozo: ni siquiera el anuncio del canal. */
  mute?: boolean;
  /** El GET del flujo falla con este estado. */
  streamStatus?: number;
  /** Estado de los POST (por defecto 202). */
  postStatus?: number;
}

/**
 * Doble del MCP de CRMDev por SSE antiguo, a nivel de transporte: el GET abre el flujo y anuncia el
 * canal; los POST responden 202 y la respuesta JSON-RPC llega por el flujo. Cuenta las salidas.
 */
export function createCrmdevSseDouble(opciones: CrmdevDoubleOptions = {}) {
  const host = opciones.host ?? "crm.ejemplo.com";
  const calls: ConnectorRequest[] = [];
  const rpc: { method: string; params?: Record<string, unknown> }[] = [];
  // Una sesión por flujo abierto: permite sesiones simultáneas, como el servidor real.
  const sesiones = new Map<string, (texto: string) => void>();
  let ultima: ((texto: string) => void) | undefined;
  let contador = 0;
  let cierres = 0;

  const evento = (nombre: string, datos: string) => `event: ${nombre}\ndata: ${datos}\n\n`;
  const respuesta = (id: number, result: unknown) => evento("message", JSON.stringify({ jsonrpc: "2.0", id, result }));

  const transport: ConnectorTransport = async (peticion) => {
    calls.push(peticion);
    const url = new URL(peticion.url);
    if (url.hostname !== host) return { status: 404, headers: {}, body: "" };
    if (opciones.key && peticion.headers?.authorization !== `Bearer ${opciones.key}`) return { status: 401, headers: {}, body: "" };

    if (peticion.method === "GET" && url.pathname === "/api/mcp/sse") {
      if (opciones.streamStatus) return { status: opciones.streamStatus, headers: {}, body: "" };
      return new Promise((resolver, rechazar) => {
        const maximo = peticion.maxBytes ?? Infinity;
        let total = 0;
        let terminado = false;
        const cerrar = () => {
          if (terminado) return;
          terminado = true;
          cierres += 1;
          clearTimeout(reloj);
          resolver({ status: 200, headers: {}, body: "" });
        };
        peticion.signal?.addEventListener("abort", () => {
          if (terminado) return;
          terminado = true;
          cierres += 1;
          clearTimeout(reloj);
          rechazar(new DOMException("Abortada", "AbortError"));
        });
        const reloj = setTimeout(() => {
          if (terminado) return;
          terminado = true;
          cierres += 1;
          rechazar(new Error("timeout"));
        }, peticion.timeoutMs ?? 5000);
        const idSesion = `s${(contador += 1)}`;
        const empujar = (texto: string) => {
          if (terminado) return;
          total += Buffer.byteLength(texto);
          if (total > maximo) {
            terminado = true;
            cierres += 1;
            clearTimeout(reloj);
            return rechazar(new ResponseTooLargeError(maximo));
          }
          peticion.onData?.(texto, cerrar);
        };
        sesiones.set(idSesion, empujar);
        ultima = empujar;
        const anuncio = `${opciones.announceOrigin ?? "http://localhost:3000"}${opciones.announcePath ?? `/api/mcp/message?sessionId=${idSesion}`}`;
        queueMicrotask(() => {
          if (opciones.mute) return;
          empujar(evento("endpoint", anuncio));
          if (opciones.flood) empujar(`: ${"x".repeat(opciones.flood)}\n\n`);
        });
      });
    }

    if (peticion.method === "POST" && url.pathname === "/api/mcp/message") {
      const mensaje = JSON.parse(peticion.body ?? "{}") as { id?: number; method: string; params?: Record<string, unknown> };
      rpc.push({ method: mensaje.method, params: mensaje.params });
      if (opciones.postStatus && opciones.postStatus !== 202) return { status: opciones.postStatus, headers: {}, body: "" };
      const empujar = sesiones.get(url.searchParams.get("sessionId") ?? "") ?? ultima;
      queueMicrotask(() => {
        if (mensaje.id === undefined) return;
        if (mensaje.method === "initialize") {
          empujar?.(respuesta(mensaje.id, { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "CRMDev-MCP", version: "1.0.0" } }));
          for (const extra of opciones.extraEvents ?? []) empujar?.(extra);
        } else if (mensaje.method === "tools/call" && !opciones.silent) {
          const nombre = mensaje.params?.name;
          const argumentos = mensaje.params?.arguments as { clientId?: string } | undefined;
          const datos =
            nombre === "list_clients"
              ? (opciones.clients ?? [])
              : nombre === "list_projects"
                ? (opciones.projects ?? [])
                : nombre === "get_project"
                  ? (opciones.contacts?.[(argumentos as { projectId?: string } | undefined)?.projectId ?? ""] ?? { primaryClientContact: null, client: null })
                  : [];
          empujar?.(respuesta(mensaje.id, { content: [{ type: "text", text: JSON.stringify(datos) }] }));
        }
      });
      return { status: 202, headers: {}, body: "Accepted" };
    }
    return { status: 404, headers: {}, body: "" };
  };

  return {
    transport,
    calls,
    rpc,
    /** Herramientas llamadas con `tools/call`. */
    toolsCalled: () => rpc.filter((r) => r.method === "tools/call").map((r) => r.params?.name as string),
    /** URLs a las que se envió algo. */
    urls: () => calls.map((c) => c.url),
    cierres: () => cierres,
  };
}
