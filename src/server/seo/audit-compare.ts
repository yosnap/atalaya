import { SEO_CHECKS } from "./checks";
import type { AlcanceComparativaUi, AlcanceRastreoUi, ComparativaUi, DeltaReglaUi } from "../../shared/descripcion-general";

export interface ConteoRegla {
  checkCode: string;
  count: number;
}

/** Regla de auditoría -> filtro de Páginas con el mismo criterio. Solo las equivalencias exactas (las comprueba una prueba contra la lista destino); el resto no enlaza.
 * La cifra de las reglas de metadatos cuenta también páginas con error y las duplicadas cuentan grupos distintos, y la lista destino solo mira las que responden bien. */
export const FILTRO_POR_REGLA: Readonly<Record<string, string>> = {
  is_4xx_code: "errores-cliente-4xx",
  is_5xx_code: "errores-servidor-5xx",
  title_too_long: "titulo-largo",
  title_too_short: "titulo-corto",
};

const ORDEN_SEVERIDAD = { critica: 0, alta: 1, media: 2, baja: 3 } as const;

/**
 * Cambio por regla entre dos auditorías. `anterior = null` (primera auditoría o sin recuentos guardados) devuelve los recuentos
 * actuales sin delta: nunca se inventa un cero. Solo cuentan las reglas del catálogo que son problema. Orden: gravedad y
 * después número de páginas afectadas.
 */
export function compararConteos(actual: readonly ConteoRegla[], anterior: readonly ConteoRegla[] | null): DeltaReglaUi[] {
  const ahora = new Map(actual.map((c) => [c.checkCode, c.count]));
  const antes = anterior ? new Map(anterior.map((c) => [c.checkCode, c.count])) : null;
  const codigos = new Set<string>([...ahora.keys(), ...(antes?.keys() ?? [])]);
  const reglas: DeltaReglaUi[] = [];
  for (const code of codigos) {
    const def = SEO_CHECKS.get(code);
    if (!def || !def.problemWhen) continue;
    const a = ahora.get(code) ?? 0;
    const p = antes ? (antes.get(code) ?? 0) : null;
    if (a === 0 && (p === null || p === 0)) continue;
    reglas.push({ code, titulo: def.title, severidad: def.severity, tipo: def.tipo, filtro: FILTRO_POR_REGLA[code] ?? null, actual: a, anterior: p, delta: p === null ? null : a - p });
  }
  return reglas.sort((x, y) => ORDEN_SEVERIDAD[x.severidad] - ORDEN_SEVERIDAD[y.severidad] || y.actual - x.actual || x.code.localeCompare(y.code));
}

/** Páginas afectadas por reglas críticas. */
export function totalCriticos(reglas: readonly DeltaReglaUi[]): number {
  return reglas.filter((r) => r.severidad === "critica").reduce((n, r) => n + r.actual, 0);
}

export type ComparativaSinHistorico = Omit<ComparativaUi, "historico" | "alcance">;

/** Une los recuentos de dos auditorías: sin anterior o sin recuentos en la anterior no hay comparativa. */
export function construirComparativa(auditId: string, anteriorId: string | null, actual: readonly ConteoRegla[], anterior: readonly ConteoRegla[]): ComparativaSinHistorico {
  const comparable = anteriorId !== null && anterior.length > 0;
  return { auditId, anteriorId: comparable ? anteriorId : null, comparable, reglas: compararConteos(actual, comparable ? anterior : null) };
}

/** Dos rastreos no son comparables en cifras absolutas si se lanzaron con otro máximo de páginas o con otro uso de JavaScript. */
export function compararAlcance(actual: AlcanceRastreoUi, anterior: AlcanceRastreoUi): AlcanceComparativaUi {
  const distinto = (a: unknown, b: unknown) => a !== null && b !== null && a !== b;
  return { actual, anterior, difiere: distinto(actual.maxPaginas, anterior.maxPaginas) || distinto(actual.javascript, anterior.javascript) };
}
