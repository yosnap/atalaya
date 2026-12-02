import { lookup as resolverNombre } from "node:dns";
import type { IncomingMessage } from "node:http";
import { request } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { StringDecoder } from "node:string_decoder";
import {
  MAX_REQUEST_BODY_BYTES,
  ResponseTooLargeError,
  type ConnectorRequest,
  type ConnectorResponse,
  type ConnectorTransport,
} from "./connector";
import { isPrivateAddress } from "./private-address";

export { isPrivateAddress };

const TIEMPO_POR_DEFECTO_MS = 5000;
const CUERPO_POR_DEFECTO_BYTES = 64 * 1024;

/**
 * Resolución de nombres que usa la propia conexión: valida todas las direcciones y entrega solo
 * las ya comprobadas, así que no hay una segunda resolución entre la validación y la conexión que
 * un DNS malicioso pueda cambiar.
 */
export const lookupSeguro: LookupFunction = (nombre, opciones, respuesta) => {
  resolverNombre(nombre, { ...opciones, all: true }, (error, direcciones) => {
    if (error) return respuesta(error, "", 4);
    if (direcciones.length === 0 || direcciones.some((d) => isPrivateAddress(d.address))) {
      return respuesta(Object.assign(new Error("El destino resuelve a una dirección privada."), { code: "EACCES" }), "", 4);
    }
    if (opciones.all) return respuesta(null, direcciones);
    return respuesta(null, direcciones[0]!.address, direcciones[0]!.family);
  });
};

function cabecerasPlanas(respuesta: IncomingMessage): Record<string, string> {
  return Object.fromEntries(
    Object.entries(respuesta.headers).map(([nombre, valor]) => [nombre, Array.isArray(valor) ? valor.join(", ") : (valor ?? "")]),
  );
}

/** Entrega el cuerpo trozo a trozo, acotado en bytes totales; con un estado no 2xx no entrega nada. */
function leerFlujo(
  respuesta: IncomingMessage,
  alRecibir: (trozo: string, parar: () => void) => void,
  maximo: number,
  resolver: (r: ConnectorResponse) => void,
  rechazar: (e: unknown) => void,
): void {
  const estado = respuesta.statusCode ?? 0;
  const cabeceras = cabecerasPlanas(respuesta);
  let terminado = false;
  const terminar = () => {
    if (terminado) return;
    terminado = true;
    respuesta.destroy();
    resolver({ status: estado, headers: cabeceras, body: "" });
  };
  if (estado < 200 || estado >= 300) return terminar();
  let total = 0;
  const decodificador = new StringDecoder("utf8");
  respuesta.on("data", (trozo: Buffer) => {
    if (terminado) return;
    total += trozo.byteLength;
    if (total > maximo) {
      terminado = true;
      respuesta.destroy();
      return rechazar(new ResponseTooLargeError(maximo));
    }
    alRecibir(decodificador.write(trozo), terminar);
  });
  respuesta.on("end", () => {
    if (terminado) return;
    terminado = true;
    resolver({ status: estado, headers: cabeceras, body: "" });
  });
  respuesta.on("error", (error) => {
    if (!terminado) rechazar(error);
  });
}

/**
 * Transporte real de los conectores: solo HTTPS, sin seguir redirecciones (una respuesta 3xx se
 * devuelve tal cual, así que ninguna redirección llega a un destino sin validar), con tiempo y
 * tamaño máximos, y sin llegar nunca a direcciones privadas. La IP comprobada es la que se usa
 * para conectar y el certificado se valida contra el nombre original.
 */
export const safeFetchTransport: ConnectorTransport = (peticion: ConnectorRequest): Promise<ConnectorResponse> => {
  const url = new URL(peticion.url);
  if (url.protocol !== "https:") return Promise.reject(new Error("Solo se admiten destinos HTTPS."));
  const anfitrion = url.hostname.replace(/^\[|\]$/g, "");
  // Una IP literal no pasa por la resolución de nombres: se comprueba aquí.
  if (isIP(anfitrion) !== 0 && isPrivateAddress(anfitrion)) {
    return Promise.reject(new Error("El destino es una dirección privada."));
  }

  const tiempoMs = peticion.timeoutMs ?? TIEMPO_POR_DEFECTO_MS;
  const maximo = peticion.maxBytes ?? CUERPO_POR_DEFECTO_BYTES;
  if (peticion.body !== undefined && Buffer.byteLength(peticion.body) > MAX_REQUEST_BODY_BYTES) {
    return Promise.reject(new Error("El cuerpo de la petición supera el máximo permitido."));
  }
  const cabecerasSalida: Record<string, string> = { "user-agent": "Atalaya/1.0 (+comprobacion-de-disponibilidad)", accept: "text/html,*/*;q=0.5" };
  for (const [nombre, valor] of Object.entries(peticion.headers ?? {})) cabecerasSalida[nombre.toLowerCase()] = valor;
  if (peticion.body !== undefined) cabecerasSalida["content-length"] = String(Buffer.byteLength(peticion.body));

  return new Promise((resolver, rechazar) => {
    const peticionHttp = request(
      url,
      { method: peticion.method ?? "GET", lookup: lookupSeguro, signal: peticion.signal ? AbortSignal.any([AbortSignal.timeout(tiempoMs), peticion.signal]) : AbortSignal.timeout(tiempoMs), headers: cabecerasSalida },
      (respuesta) => {
        if (peticion.onData) return leerFlujo(respuesta, peticion.onData, maximo, resolver, rechazar);
        const declarado = Number(respuesta.headers["content-length"]);
        if (Number.isFinite(declarado) && declarado > maximo) {
          respuesta.destroy();
          return rechazar(new ResponseTooLargeError(maximo));
        }
        const trozos: Buffer[] = [];
        let total = 0;
        respuesta.on("data", (trozo: Buffer) => {
          total += trozo.byteLength;
          if (total > maximo) {
            respuesta.removeAllListeners("data");
            respuesta.destroy();
            return rechazar(new ResponseTooLargeError(maximo));
          }
          trozos.push(trozo);
        });
        respuesta.on("end", () => {
          resolver({ status: respuesta.statusCode ?? 0, headers: cabecerasPlanas(respuesta), body: Buffer.concat(trozos).toString("utf8") });
        });
        respuesta.on("error", rechazar);
      },
    );
    peticionHttp.on("error", rechazar);
    peticionHttp.end(peticion.body);
  });
};
