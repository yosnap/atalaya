import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { ConnectorRequest, ConnectorResponse, ConnectorTransport } from "./connector";

const TIEMPO_MAXIMO_MS = 5000;
const CUERPO_MAXIMO_BYTES = 64 * 1024;

/** Direcciones que nunca son un destino público: bucle local, redes privadas, enlace local y reservadas. */
export function isPrivateAddress(direccion: string): boolean {
  const ip = direccion.toLowerCase().replace(/^::ffff:/, "");
  if (isIP(ip) === 4) {
    const [a = 0, b = 0] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  return ip === "::" || ip === "::1" || ip.startsWith("fc") || ip.startsWith("fd") || /^fe[89ab]/.test(ip);
}

/**
 * Transporte real de los conectores: solo HTTPS, sin seguir redirecciones, con tiempo y tamaño
 * máximos, y sin llegar nunca a direcciones privadas. La dirección se resuelve y se comprueba antes
 * de pedir; un nombre que apunte a una red interna se rechaza.
 */
export const safeFetchTransport: ConnectorTransport = async (peticion: ConnectorRequest): Promise<ConnectorResponse> => {
  const url = new URL(peticion.url);
  if (url.protocol !== "https:") throw new Error("Solo se admiten destinos HTTPS.");
  if (isIP(url.hostname.replace(/^\[|\]$/g, "")) !== 0 && isPrivateAddress(url.hostname.replace(/^\[|\]$/g, ""))) {
    throw new Error("El destino es una dirección privada.");
  }
  const direcciones = await lookup(url.hostname, { all: true });
  if (direcciones.length === 0 || direcciones.some((d) => isPrivateAddress(d.address))) {
    throw new Error("El destino resuelve a una dirección privada.");
  }

  const respuesta = await fetch(url, {
    method: peticion.method ?? "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    headers: { "user-agent": "Atalaya/1.0 (+comprobacion-de-disponibilidad)", accept: "text/html,*/*;q=0.5" },
  });

  const trozos: Uint8Array[] = [];
  let total = 0;
  const lector = respuesta.body?.getReader();
  while (lector) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    trozos.push(value.byteLength > CUERPO_MAXIMO_BYTES ? value.subarray(0, CUERPO_MAXIMO_BYTES) : value);
    if (total >= CUERPO_MAXIMO_BYTES) {
      await lector.cancel().catch(() => undefined);
      break;
    }
  }
  const cuerpo = new TextDecoder().decode(Buffer.concat(trozos)).slice(0, CUERPO_MAXIMO_BYTES);
  return { status: respuesta.status, headers: Object.fromEntries(respuesta.headers), body: cuerpo };
};
