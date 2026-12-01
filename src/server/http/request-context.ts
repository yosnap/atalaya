import { BlockList, isIP } from "node:net";

/** Política de transporte compartida por la API REST, el MCP y las rutas de acceso. */
export interface TransportConfig {
  /** IP o redes CIDR cuyas cabeceras `X-Forwarded-*` se aceptan. */
  trustedProxies: readonly string[];
  /** Orígenes (`https://host`) a los que se permite hacer peticiones desde un navegador. */
  trustedOrigins: readonly string[];
  /** En producción se emite HSTS. */
  production: boolean;
  /** Tamaño máximo del cuerpo en bytes. */
  maxBodyBytes: number;
}

export const DEFAULT_MAX_BODY_BYTES = 256 * 1024;

export interface RequestContext {
  /** IP del cliente: la del socket, o la que reenvía un proxy de confianza. */
  ip: string;
  /** IP del socket que conectó con nosotros. */
  peer: string | null;
  /** El tráfico llegó cifrado hasta nosotros o hasta un proxy de confianza. */
  secure: boolean;
  /** La conexión viene directamente de loopback y no trae cabeceras de reenvío (no hay proxy delante). */
  loopback: boolean;
}

const LOOPBACK = new BlockList();
LOOPBACK.addSubnet("127.0.0.0", 8, "ipv4");
LOOPBACK.addAddress("::1", "ipv6");

function normalizar(ip: string): string {
  const limpia = ip.trim().replace(/^\[|\]$/g, "");
  // IPv4 mapeada en IPv6 (::ffff:1.2.3.4)
  const mapeada = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(limpia);
  return mapeada ? mapeada[1]! : limpia;
}

function familia(ip: string): "ipv4" | "ipv6" | undefined {
  const tipo = isIP(ip);
  return tipo === 4 ? "ipv4" : tipo === 6 ? "ipv6" : undefined;
}

export function isLoopbackIp(ip: string | null): boolean {
  if (!ip) return false;
  const limpia = normalizar(ip);
  const fam = familia(limpia);
  return fam !== undefined && LOOPBACK.check(limpia, fam);
}

/** Lista de proxies de confianza (IP o CIDR). Las entradas mal formadas se ignoran y se devuelven aparte. */
export function buildProxyList(entradas: readonly string[]): { list: BlockList; invalid: string[] } {
  const list = new BlockList();
  const invalid: string[] = [];
  for (const entrada of entradas) {
    const [direccion, prefijo, ...resto] = entrada.split("/");
    const limpia = direccion ? normalizar(direccion) : "";
    const fam = familia(limpia);
    const bits = prefijo === undefined ? undefined : Number(prefijo);
    const maximo = fam === "ipv4" ? 32 : 128;
    if (!fam || resto.length > 0 || (bits !== undefined && (!Number.isInteger(bits) || bits < 0 || bits > maximo))) {
      invalid.push(entrada);
      continue;
    }
    if (bits === undefined) list.addAddress(limpia, fam);
    else list.addSubnet(limpia, bits, fam);
  }
  return { list, invalid };
}

function perteneceA(lista: BlockList, ip: string | null): boolean {
  if (!ip) return false;
  const limpia = normalizar(ip);
  const fam = familia(limpia);
  return fam !== undefined && lista.check(limpia, fam);
}

/** Dirección del socket de la petición, sin tener en cuenta ninguna cabecera. */
export function peerAddress(request: Request): string | null {
  const conIp = request as Request & {
    ip?: string;
    runtime?: { node?: { req?: { socket?: { remoteAddress?: string } } } };
  };
  const ip = conIp.ip ?? conIp.runtime?.node?.req?.socket?.remoteAddress;
  return ip ? normalizar(ip) : null;
}

/**
 * Resuelve IP del cliente, protocolo y loopback. Las cabeceras `X-Forwarded-For` y
 * `X-Forwarded-Proto` solo cuentan si el socket es un proxy de la lista de confianza; si no,
 * se ignoran por completo. El loopback se decide por la IP del socket y solo vale si la
 * petición no trae ninguna cabecera de reenvío: un proxy local que reenvía tráfico externo no
 * convierte esa petición en local.
 */
export function resolveRequestContext(
  request: Request,
  config: Pick<TransportConfig, "trustedProxies">,
  peerOverride?: string | null,
): RequestContext {
  const peer = peerOverride === undefined ? peerAddress(request) : peerOverride;
  const { list } = buildProxyList(config.trustedProxies);
  const viaProxyDeConfianza = perteneceA(list, peer);
  const reenviado = request.headers.get("x-forwarded-for");

  let ip = peer ?? "desconocida";
  if (viaProxyDeConfianza && reenviado) {
    const saltos = reenviado.split(",").map(normalizar).filter((salto) => familia(salto) !== undefined);
    // De derecha a izquierda: el primer salto que no es un proxy de confianza es el cliente.
    const cliente = [...saltos].reverse().find((salto) => !perteneceA(list, salto));
    ip = cliente ?? saltos[0] ?? ip;
  }

  const protoUrl = new URL(request.url).protocol === "https:";
  const protoReenviado = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const secure = viaProxyDeConfianza && protoReenviado !== undefined ? protoReenviado === "https" : protoUrl;

  const traeReenvio = reenviado !== null || request.headers.has("forwarded") || request.headers.has("x-forwarded-proto");
  const loopback = isLoopbackIp(peer) && !traeReenvio;
  return { ip, peer, secure, loopback };
}
