import { BlockList, isIP } from "node:net";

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
