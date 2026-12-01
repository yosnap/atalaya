import { lookup as resolverNombre } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import {
  MAX_REQUEST_BODY_BYTES,
  ResponseTooLargeError,
  type ConnectorRequest,
  type ConnectorResponse,
  type ConnectorTransport,
} from "./connector";

const TIEMPO_POR_DEFECTO_MS = 5000;
const CUERPO_POR_DEFECTO_BYTES = 64 * 1024;

/**
 * Redes que nunca son un destino público: «este equipo», privadas, bucle local, enlace local,
 * CGNAT, rangos de documentación y de pruebas, reservados, multidifusión, y los prefijos IPv6 que
 * encapsulan IPv4 (compatible, traducida, NAT64, 6to4, Teredo) porque esconden una dirección que
 * habría que comprobar aparte. Una IPv4 mapeada en IPv6, en cualquier notación, se comprueba contra
 * las redes IPv4 (así lo hace `BlockList`).
 */
const REDES_NO_PERMITIDAS = new BlockList();
for (const [red, prefijo] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  REDES_NO_PERMITIDAS.addSubnet(red, prefijo, "ipv4");
}
for (const [red, prefijo] of [
  ["::", 96], // sin especificar, bucle local e IPv4 compatible
  ["::ffff:0:0:0", 96], // IPv4 traducida (SIIT)
  ["64:ff9b::", 96], // NAT64
  ["64:ff9b:1::", 48], // NAT64 local
  ["100::", 64], // descarte
  ["2001::", 32], // Teredo
  ["2001:db8::", 32], // documentación
  ["2002::", 16], // 6to4
  ["3fff::", 20], // documentación
  ["fc00::", 7], // local única
  ["fe80::", 10], // enlace local
  ["fec0::", 10], // local de sitio (en desuso)
  ["ff00::", 8], // multidifusión
] as const) {
  REDES_NO_PERMITIDAS.addSubnet(red, prefijo, "ipv6");
}

/**
 * Direcciones que nunca son un destino público. Cualquier texto que no sea una IP válida cuenta
 * como no permitido: ante la duda, se rechaza.
 */
export function isPrivateAddress(direccion: string): boolean {
  const limpia = direccion.trim().replace(/^\[|\]$/g, "").replace(/%.*$/, "").toLowerCase();
  const familia = isIP(limpia);
  if (familia === 0) return true;
  return REDES_NO_PERMITIDAS.check(limpia, familia === 4 ? "ipv4" : "ipv6");
}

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
      { method: peticion.method ?? "GET", lookup: lookupSeguro, signal: AbortSignal.timeout(tiempoMs), headers: cabecerasSalida },
      (respuesta) => {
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
          const cabeceras = Object.fromEntries(
            Object.entries(respuesta.headers).map(([nombre, valor]) => [nombre, Array.isArray(valor) ? valor.join(", ") : (valor ?? "")]),
          );
          resolver({ status: respuesta.statusCode ?? 0, headers: cabeceras, body: Buffer.concat(trozos).toString("utf8") });
        });
        respuesta.on("error", rechazar);
      },
    );
    peticionHttp.on("error", rechazar);
    peticionHttp.end(peticion.body);
  });
};
