import { isIP } from "node:net";
import type { ConnectorTransport } from "../connectors/connector";
import { isPrivateAddress } from "../connectors/private-address";

/** Tiempo máximo de toda la comprobación, redirecciones incluidas. */
export const SONDEO_TIMEOUT_MS = 15_000;
/** Redirecciones que se siguen como máximo. */
export const SONDEO_MAX_REDIRECCIONES = 5;
/** Sondeos simultáneos como máximo en todo el trabajador. */
export const SONDEOS_SIMULTANEOS_MAX = 8;

export interface ResultadoSondeo {
  ok: boolean;
  statusCode: number | null;
  responseMs: number | null;
  /** Causa corta del fallo, sin datos del servidor sin acotar. */
  error: string | null;
}

export interface Semaforo {
  run<T>(tarea: () => Promise<T>): Promise<T>;
}

/** Limita las tareas en vuelo; el resto espera en cola. */
export function crearSemaforo(maximo: number): Semaforo {
  let activas = 0;
  const cola: Array<() => void> = [];
  // Al liberar, el hueco pasa directamente al primero de la cola sin decrementar: así ninguna tarea nueva puede
  // colarse entre la liberación y el despertar del que esperaba.
  const liberar = () => {
    const siguiente = cola.shift();
    if (siguiente) siguiente();
    else activas -= 1;
  };
  return {
    async run<T>(tarea: () => Promise<T>): Promise<T> {
      if (activas >= maximo) await new Promise<void>((resolver) => cola.push(resolver));
      else activas += 1;
      try {
        return await tarea();
      } finally {
        liberar();
      }
    },
  };
}

export const semaforoGlobal = crearSemaforo(SONDEOS_SIMULTANEOS_MAX);

/** Estados que cuentan como «responde»: la web está viva aunque un cortafuegos, la autenticación o el límite de peticiones la frenen. */
const ESTADOS_QUE_RESPONDEN = new Set([401, 403, 429]);

/** `true` si el estado HTTP final cuenta como que la web responde. */
export const respondeConEstado = (status: number): boolean => (status >= 200 && status < 400) || ESTADOS_QUE_RESPONDEN.has(status);

const REDIRECCIONES = new Set([301, 302, 303, 307, 308]);

/** Destino permitido: HTTPS, puerto 443 y el dominio guardado (con o sin `www.`). Devuelve el motivo del rechazo. */
export function motivoDestinoNoPermitido(destino: URL, dominio: string): string | null {
  if (destino.protocol !== "https:") return "solo se admite HTTPS";
  if (destino.port !== "" && destino.port !== "443") return "puerto no permitido";
  if (destino.username !== "" || destino.password !== "") return "credenciales en la URL";
  const anfitrion = destino.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (isIP(anfitrion) !== 0 && isPrivateAddress(anfitrion)) return "destino privado";
  if (anfitrion !== dominio && anfitrion !== `www.${dominio}`) return "redirige fuera del dominio guardado";
  return null;
}

/**
 * Sondea la portada de un dominio. Cada salto se revalida (esquema, puerto y dominio) antes de pedirse y el transporte
 * resuelve y fija la IP comprobada, de modo que ni una redirección ni un cambio de DNS llegan a una dirección privada.
 * No envía cookies ni cabeceras propias, no lee el cuerpo y respeta el máximo de sondeos simultáneos.
 */
export async function sondear(opciones: {
  dominio: string;
  transport: ConnectorTransport;
  semaforo?: Semaforo;
  ahora?: () => number;
  timeoutMs?: number;
}): Promise<ResultadoSondeo> {
  const { dominio, transport } = opciones;
  const reloj = opciones.ahora ?? Date.now;
  const limite = opciones.timeoutMs ?? SONDEO_TIMEOUT_MS;
  const semaforo = opciones.semaforo ?? semaforoGlobal;
  return semaforo.run(async () => {
    const inicio = reloj();
    let actual = new URL(`https://${dominio}/`);
    try {
      for (let salto = 0; salto <= SONDEO_MAX_REDIRECCIONES; salto++) {
        const motivo = motivoDestinoNoPermitido(actual, dominio);
        if (motivo) return { ok: false, statusCode: null, responseMs: null, error: motivo };
        const restante = limite - (reloj() - inicio);
        if (restante <= 0) return { ok: false, statusCode: null, responseMs: null, error: "tiempo agotado" };
        const respuesta = await transport({
          url: actual.href,
          method: "GET",
          timeoutMs: restante,
          maxBytes: 1024,
          headers: { accept: "*/*" },
          // El cuerpo no se guarda: se corta en cuanto llega el primer trozo.
          onData: (_trozo, parar) => parar(),
        });
        const lugar = respuesta.headers["location"];
        if (REDIRECCIONES.has(respuesta.status) && lugar) {
          try {
            actual = new URL(lugar, actual);
          } catch {
            return { ok: false, statusCode: respuesta.status, responseMs: null, error: "redirección no válida" };
          }
          continue;
        }
        const ms = reloj() - inicio;
        if (respondeConEstado(respuesta.status)) return { ok: true, statusCode: respuesta.status, responseMs: ms, error: null };
        return { ok: false, statusCode: respuesta.status, responseMs: ms, error: `respuesta ${respuesta.status}` };
      }
      return { ok: false, statusCode: null, responseMs: null, error: "demasiadas redirecciones" };
    } catch (error) {
      const nombre = error instanceof Error ? error.name : "";
      const mensaje = error instanceof Error ? error.message : "";
      const causa = nombre === "TimeoutError" || nombre === "AbortError" || /timed out|aborted/i.test(mensaje) ? "tiempo agotado" : /privada/i.test(mensaje) ? "destino privado" : "sin conexión";
      return { ok: false, statusCode: null, responseMs: null, error: causa };
    }
  });
}
