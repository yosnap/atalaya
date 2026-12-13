import type { SeoDevice } from "../../shared/seo";
import { resumirPosiciones, type LecturaPosicion, type ResumenPosiciones } from "../../shared/ranks-calc";

/** Entrada mínima de una palabra: lo que hace falta para armar su fila, sin depender de la base de datos. */
export interface PalabraRango {
  id: string;
  keyword: string;
  locationCode: number;
  languageCode: string;
  device: string;
  active: boolean;
}

export interface LecturaDePalabra extends LecturaPosicion {
  keywordId: string;
}

export interface FilaRango extends ResumenPosiciones {
  id: string;
  keyword: string;
  device: SeoDevice;
  mercado: string;
  /** Hay otra fila activa de la misma palabra (mismo mercado) en el otro dispositivo. */
  otroDispositivoActivo: boolean;
}

const PAISES: Record<number, string> = { 2724: "España", 2840: "Estados Unidos", 2826: "Reino Unido", 2250: "Francia", 2276: "Alemania", 2380: "Italia", 2620: "Portugal", 2484: "México" };

/** «España · es»: país conocido por su código de DataForSEO e idioma. */
export function mercadoDe(locationCode: number, languageCode: string): string {
  return `${PAISES[locationCode] ?? `Mercado ${locationCode}`} · ${languageCode}`;
}

const esDispositivo = (d: string): d is SeoDevice => d === "escritorio" || d === "movil";

/**
 * Una fila por palabra activa y dispositivo, con su cambio, tendencia, rasgos de SERP y URL. Las lecturas se
 * asocian por id de palabra: la de otro dispositivo nunca se mezcla.
 */
export function construirFilasRangos(palabras: readonly PalabraRango[], lecturas: readonly LecturaDePalabra[]): FilaRango[] {
  const porPalabra = new Map<string, LecturaDePalabra[]>();
  for (const l of lecturas) {
    const lista = porPalabra.get(l.keywordId);
    if (lista) lista.push(l);
    else porPalabra.set(l.keywordId, [l]);
  }
  const activas = palabras.filter((p) => p.active && esDispositivo(p.device));
  const clave = (p: PalabraRango) => `${p.keyword}|${p.locationCode}|${p.languageCode}`;
  const dispositivosPorClave = new Map<string, Set<string>>();
  for (const p of activas) {
    const set = dispositivosPorClave.get(clave(p)) ?? new Set<string>();
    set.add(p.device);
    dispositivosPorClave.set(clave(p), set);
  }
  return activas
    .map((p) => ({
      id: p.id,
      keyword: p.keyword,
      device: p.device as SeoDevice,
      mercado: mercadoDe(p.locationCode, p.languageCode),
      otroDispositivoActivo: (dispositivosPorClave.get(clave(p))?.size ?? 0) > 1,
      ...resumirPosiciones(porPalabra.get(p.id) ?? []),
    }))
    .sort((a, b) => a.keyword.localeCompare(b.keyword, "es"));
}
