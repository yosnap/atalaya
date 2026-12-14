import type { WorkspaceData } from "../db";
import type { SeoIssueSeverity } from "../../shared/seo";
import { checkDefinition, OTHER_CHECK_CODE, SEO_CHECKS } from "../seo/checks";
import { ordenarPorImpresiones } from "../seo/gsc-impresiones";
import { construirPlanAccion, PLAN_TOPE_PROBLEMAS, type GrupoPlan } from "../seo/plan-accion";

export type TipoPlan = "tecnico" | "contenido";

const ORDEN_GRAVEDAD: Record<string, number> = { critica: 0, alta: 1, media: 2, baja: 3 };

/** Códigos del catálogo que pertenecen a cada tipo. Un código desconocido se trata como técnico. */
export function codesPorTipo(tipo: TipoPlan): string[] {
  return [...SEO_CHECKS.keys(), OTHER_CHECK_CODE].filter((code) => (checkDefinition(code)?.tipo ?? "tecnico") === tipo);
}

export interface PlanPorTipo {
  tecnico: string;
  contenido: string;
  incluidos: Record<TipoPlan, number>;
  fuera: Record<TipoPlan, number>;
}

/**
 * Plan de acción de una web en sus dos documentos (técnico y contenido). Un solo sitio para el montaje, que
 * comparten la pestaña de problemas y el informe interno: lee los abiertos sin `detail`, agrupa por
 * comprobación, ordena por gravedad y cuenta lo que queda fuera del tope de cada tipo. Con `impresiones` (Search Console por
 * página), las URL de cada grupo van de más a menos impresiones y las que no tienen dato al final, en orden estable.
 */
export async function planPorTipo(data: WorkspaceData, siteId: string, dominio: string, ahora = new Date(), impresiones?: ReadonlyMap<string, number>): Promise<PlanPorTipo> {
  const documentos = {
    tecnico: "",
    contenido: "",
    incluidos: { tecnico: 0, contenido: 0 },
    fuera: { tecnico: 0, contenido: 0 },
  } satisfies PlanPorTipo;

  for (const tipo of ["tecnico", "contenido"] as const) {
    const codes = codesPorTipo(tipo);
    // Un tope por tipo: un lote enorme de técnicos no deja el documento de contenido vacío.
    const abiertos = await data.seoIssues.abiertosParaPlan(siteId, PLAN_TOPE_PROBLEMAS, codes);
    const porCheck = new Map<string, GrupoPlan>();
    for (const i of abiertos) {
      let grupo = porCheck.get(i.checkCode);
      if (!grupo) {
        const def = checkDefinition(i.checkCode);
        grupo = {
          checkCode: i.checkCode,
          titulo: def?.title ?? i.checkCode,
          gravedad: def?.severity ?? (i.severity as SeoIssueSeverity),
          advice: def?.advice ?? "",
          tipo: def?.tipo ?? "tecnico",
          urls: [],
        };
        porCheck.set(i.checkCode, grupo);
      }
      grupo.urls.push(i.url);
    }
    if (impresiones) for (const g of porCheck.values()) g.urls = ordenarPorImpresiones(g.urls, impresiones);
    const grupos = [...porCheck.values()].sort(
      (a, b) => (ORDEN_GRAVEDAD[a.gravedad] ?? 9) - (ORDEN_GRAVEDAD[b.gravedad] ?? 9) || a.titulo.localeCompare(b.titulo),
    );
    const totalTipo = await data.seoIssues.countAbiertos(siteId, { checkCodes: codes });
    const fuera = Math.max(0, totalTipo - abiertos.length);
    documentos[tipo] = construirPlanAccion(grupos, { dominio, fuera, generadoEn: ahora, tipo });
    documentos.incluidos[tipo] = abiertos.length;
    documentos.fuera[tipo] = fuera;
  }
  return documentos;
}