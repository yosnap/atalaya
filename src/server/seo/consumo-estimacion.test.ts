import { describe, expect, it } from "vitest";
import { SEO_BACKLINKS_TOP_LIMIT, SEO_COMPETITOR_RANK_LIMIT, SEO_RESEARCH_ITEMS_LIMIT, SEO_FEATURES } from "../../shared/seo";
import { ENRIQUECIMIENTO_LOTE, estimarFuncion, lunesRestantesDelMes, pendienteDelMes, type ConfiguracionDeWeb } from "./consumo-estimacion";
import { estimateAuditUsd, estimateBacklinksUsd, estimateCompetitorUsd, estimateLabsCallUsd, estimateRanksUsd, estimateResearchUsd } from "./prices";
import { ENRIQUECER_LOTE_MAX } from "../sources/dataforseo/enriquecer";

const base: ConfiguracionDeWeb = { palabrasActivas: 0, competidoresActivos: 0, preguntasIaActivas: 0, modelosIa: 0, auditMode: "demanda", auditMaxPages: 100, auditJavascript: false };

describe("estimación mensual por función", () => {
  it("posiciones: 0 palabras es 0 y 10 palabras son 10 x 30 x 0,0048", () => {
    expect(estimarFuncion("posiciones", base).mensualUsd).toBe(0);
    const e = estimarFuncion("posiciones", { ...base, palabrasActivas: 10 });
    expect(e.mensualUsd).toBeCloseTo(10 * 30 * estimateRanksUsd(1), 6);
    expect(e.mensualUsd).toBeCloseTo(1.44, 6);
    expect(e.formula).toBe("10 palabras x 30 días x 0,0048 USD");
  });

  it("auditoría: mensual cuesta una auditoría al mes y a demanda cuesta 0 con su coste por auditoría", () => {
    const porAuditoria = estimateAuditUsd(100, false);
    const demanda = estimarFuncion("auditoria", base);
    expect(demanda.mensualUsd).toBe(0);
    expect(demanda.porOperacionUsd).toBe(porAuditoria);
    const mensual = estimarFuncion("auditoria", { ...base, auditMode: "mensual" });
    expect(mensual.mensualUsd).toBe(porAuditoria);
    expect(estimarFuncion("auditoria", { ...base, auditMode: "mensual", auditJavascript: true }).mensualUsd).toBeGreaterThan(porAuditoria);
  });

  it("competidores: 3 competidores x lectura x 52/12", () => {
    const e = estimarFuncion("competidores", { ...base, competidoresActivos: 3 });
    expect(e.mensualUsd).toBeCloseTo(3 * estimateCompetitorUsd(SEO_COMPETITOR_RANK_LIMIT) * (52 / 12), 5);
    expect(estimarFuncion("competidores", base).mensualUsd).toBe(0);
  });

  it("backlinks es una lectura mensual fija", () => {
    expect(estimarFuncion("backlinks", base).mensualUsd).toBe(estimateBacklinksUsd(SEO_BACKLINKS_TOP_LIMIT));
  });

  it("investigación y enriquecimiento son a demanda: 0 al mes y coste por operación", () => {
    const i = estimarFuncion("investigacion", base);
    expect(i.mensualUsd).toBe(0);
    expect(i.porOperacionUsd).toBe(estimateResearchUsd(SEO_RESEARCH_ITEMS_LIMIT));
    const e = estimarFuncion("enriquecimiento", base);
    expect(e.mensualUsd).toBe(0);
    expect(e.porOperacionUsd).toBe(estimateLabsCallUsd(ENRIQUECIMIENTO_LOTE));
  });

  it("el lote de enriquecimiento coincide con el del cliente", () => {
    expect(ENRIQUECIMIENTO_LOTE).toBe(ENRIQUECER_LOTE_MAX);
  });

  it("todas las funciones tienen fórmula legible", () => {
    for (const f of SEO_FEATURES) expect(estimarFuncion(f, base).formula.length).toBeGreaterThan(5);
  });
});

describe("pendiente del mes", () => {
  const entorno = { diasRestantes: 10, lunesRestantes: 2, yaGastadoEsteMes: false };

  it("posiciones se prorratea por los días que quedan", () => {
    expect(pendienteDelMes("posiciones", { ...base, palabrasActivas: 5 }, entorno)).toBeCloseTo(5 * estimateRanksUsd(1) * 10, 6);
  });

  it("al final de mes solo queda un día de lecturas, sin doble cuenta", () => {
    expect(pendienteDelMes("posiciones", { ...base, palabrasActivas: 5 }, { ...entorno, diasRestantes: 1, lunesRestantes: 0 })).toBeCloseTo(5 * estimateRanksUsd(1), 6);
    expect(pendienteDelMes("competidores", { ...base, competidoresActivos: 2 }, { ...entorno, lunesRestantes: 0 })).toBe(0);
  });

  it("backlinks y auditoría mensual solo cuentan si aún no se gastaron este mes", () => {
    expect(pendienteDelMes("backlinks", base, entorno)).toBe(estimateBacklinksUsd(SEO_BACKLINKS_TOP_LIMIT));
    expect(pendienteDelMes("backlinks", base, { ...entorno, yaGastadoEsteMes: true })).toBe(0);
    expect(pendienteDelMes("auditoria", { ...base, auditMode: "mensual" }, entorno)).toBeGreaterThan(0);
    expect(pendienteDelMes("auditoria", { ...base, auditMode: "mensual" }, { ...entorno, yaGastadoEsteMes: true })).toBe(0);
    expect(pendienteDelMes("auditoria", base, entorno)).toBe(0);
  });

  it("las funciones a demanda no se prevén", () => {
    expect(pendienteDelMes("investigacion", base, entorno)).toBe(0);
    expect(pendienteDelMes("enriquecimiento", base, entorno)).toBe(0);
  });

  it("cuenta los lunes que quedan, hoy incluido", () => {
    expect(lunesRestantesDelMes("2026-12-01")).toBe(4); // 7, 14, 21, 28
    expect(lunesRestantesDelMes("2026-12-07")).toBe(4);
    expect(lunesRestantesDelMes("2026-12-08")).toBe(3);
    expect(lunesRestantesDelMes("2026-12-29")).toBe(0);
  });
});
