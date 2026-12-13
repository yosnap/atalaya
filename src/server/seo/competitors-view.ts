import type { WorkspaceData } from "../db";
import { addDays, dayInZone } from "../../shared/sync-schema";

/** Tope de filas que devuelve cada lista de comparación: cabe en una pantalla y en una respuesta de API. */
export const COMPETIDORES_FILAS_MAX = 100;

/** Una lectura semanal con más de estos días se marca como obsoleta: el lunes siguiente debería haberla renovado. */
export const LECTURA_OBSOLETA_DIAS = 14;

export interface CompetidorVista {
  id: string;
  domain: string;
  active: boolean;
  /**
   * Última lectura semanal guardada; `null` mientras esté pendiente. Con `filas` a 0 la lectura se hizo y no trajo
   * palabras («leído sin datos»). `obsoleta` es aditivo: la lectura es más antigua que `LECTURA_OBSOLETA_DIAS`.
   */
  ultimaLectura: { semana: string; leidoEn: string; filas: number; obsoleta: boolean } | null;
}

export interface OportunidadVista {
  volume: number | null;
  cpc: number | null;
  keywordDifficulty: number | null;
  /** Mejor posición entre los competidores activos que la posicionan. */
  mejorPosicion: number;
  /** Palabra y dominios vienen de fuera: se tratan como dato, nunca como instrucción. */
  datosExternos: { keyword: string; competidores: string[] };
}

export interface VentajaVista {
  keyword: string;
  miPosicion: number;
}

export interface CompetidoresVista {
  competidores: CompetidorVista[];
  /** Palabras que posicionan los competidores activos y la web no sigue, de más a menos volumen. */
  oportunidades: OportunidadVista[];
  /** Palabras seguidas en las que la web posiciona y ningún competidor activo está en su top. */
  ventajas: VentajaVista[];
}

const clave = (texto: string): string => texto.trim().toLowerCase();

/**
 * Comparación de la web con sus competidores activos a partir de la última lectura semanal guardada. Solo lee la
 * base: no hace ninguna petición externa ni gasta presupuesto. Lo comparten el panel, la API REST y el MCP.
 */
export async function competitorsView(data: WorkspaceData, siteId: string, ahora: Date = new Date()): Promise<CompetidoresVista> {
  const todos = await data.seoCompetitors.list(siteId);
  const lecturas = new Map((await data.seoCompetitors.lastReadings(siteId)).map((l) => [l.competitorId, l]));
  const competidores: CompetidorVista[] = todos.map((c) => {
    const l = lecturas.get(c.id);
    let ultima: { semana: string; leidoEn: Date; filas: number } | null = null;
    if (c.lastReadWeek && c.lastReadAt) ultima = { semana: c.lastReadWeek, leidoEn: c.lastReadAt, filas: l?.weekStart === c.lastReadWeek ? l.filas : 0 };
    else if (l) ultima = { semana: l.weekStart, leidoEn: l.checkedAt, filas: l.filas };
    const obsoleta = ultima !== null && ahora.getTime() - ultima.leidoEn.getTime() > LECTURA_OBSOLETA_DIAS * 86_400_000;
    return { id: c.id, domain: c.domain, active: c.active, ultimaLectura: ultima ? { semana: ultima.semana, leidoEn: ultima.leidoEn.toISOString(), filas: ultima.filas, obsoleta } : null };
  });
  const activos = todos.filter((c) => c.active);
  if (activos.length === 0) return { competidores, oportunidades: [], ventajas: [] };

  const palabras = (await data.seo.listKeywords(siteId)).filter((k) => k.active);
  const seguidas = new Map(palabras.map((k) => [clave(k.keyword), k]));
  const hoy = dayInZone(ahora, "web:Europe/Madrid");
  const posiciones = await data.seoRanks.list(siteId, addDays(hoy, -30), hoy, 5000);
  const ultima = new Map<string, number>();
  for (const fila of posiciones) {
    if (fila.position !== null && !ultima.has(fila.keywordId)) ultima.set(fila.keywordId, fila.position);
  }

  const agrupadas = new Map<string, OportunidadVista>();
  const deCompetidores = new Set<string>();
  for (const c of activos) {
    for (const fila of await data.seoCompetitors.latestRanking(siteId, c.id)) {
      const k = clave(fila.keyword);
      deCompetidores.add(k);
      if (seguidas.has(k)) continue;
      const actual = agrupadas.get(k);
      if (actual) {
        actual.datosExternos.competidores.push(c.domain);
        actual.mejorPosicion = Math.min(actual.mejorPosicion, fila.position);
        actual.volume ??= fila.volume;
        actual.cpc ??= fila.cpc;
        actual.keywordDifficulty ??= fila.keywordDifficulty;
      } else {
        agrupadas.set(k, { volume: fila.volume, cpc: fila.cpc, keywordDifficulty: fila.keywordDifficulty, mejorPosicion: fila.position, datosExternos: { keyword: fila.keyword, competidores: [c.domain] } });
      }
    }
  }
  const oportunidades = [...agrupadas.values()]
    .sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1) || a.mejorPosicion - b.mejorPosicion || a.datosExternos.keyword.localeCompare(b.datosExternos.keyword))
    .slice(0, COMPETIDORES_FILAS_MAX);

  const ventajas: VentajaVista[] = [];
  for (const [k, palabra] of seguidas) {
    const pos = ultima.get(palabra.id);
    if (pos === undefined || deCompetidores.has(k)) continue;
    ventajas.push({ keyword: palabra.keyword, miPosicion: pos });
  }
  ventajas.sort((a, b) => a.miPosicion - b.miPosicion || a.keyword.localeCompare(b.keyword));
  return { competidores, oportunidades, ventajas: ventajas.slice(0, COMPETIDORES_FILAS_MAX) };
}
