import { describe, expect, it } from "vitest";
import { MAX_EXTERNAL_REFS, externalRefsSchema, siteInputSchema } from "./site-schema";

describe("externalRefsSchema", () => {
  it("acepta referencias válidas con organización opcional", () => {
    const refs = externalRefsSchema.parse([
      { source: "central", id: "abc" },
      { source: "crmdev", id: "42", org: "acme" },
    ]);
    expect(refs).toHaveLength(2);
  });

  it("rechaza fuentes desconocidas, ids vacíos, ids largos y campos extra", () => {
    expect(externalRefsSchema.safeParse([{ source: "otra", id: "1" }]).success).toBe(false);
    expect(externalRefsSchema.safeParse([{ source: "central", id: "  " }]).success).toBe(false);
    expect(externalRefsSchema.safeParse([{ source: "central", id: "x".repeat(129) }]).success).toBe(false);
    expect(externalRefsSchema.safeParse([{ source: "central", id: "1", extra: true }]).success).toBe(false);
  });

  it("acepta exactamente el máximo y rechaza una más", () => {
    const hechas = (cuantas: number) => Array.from({ length: cuantas }, (_, i) => ({ source: "central", id: `ref-${i}` }));
    expect(externalRefsSchema.safeParse(hechas(MAX_EXTERNAL_REFS)).success).toBe(true);
    expect(externalRefsSchema.safeParse(hechas(MAX_EXTERNAL_REFS + 1)).success).toBe(false);
  });

  it("rechaza referencias (fuente, id) repetidas en la misma web", () => {
    const resultado = externalRefsSchema.safeParse([
      { source: "central", id: "1" },
      { source: "central", id: "1", org: "otra" },
    ]);
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.path).toEqual([1]);
  });
});

describe("siteInputSchema", () => {
  it("normaliza el dominio y completa las referencias vacías", () => {
    expect(siteInputSchema.parse({ name: " Mi web ", domain: "WWW.Ejemplo.com" })).toEqual({
      name: "Mi web",
      domain: "ejemplo.com",
      externalRefs: [],
    });
  });

  it("rechaza nombre vacío y campos desconocidos", () => {
    expect(siteInputSchema.safeParse({ name: " ", domain: "ejemplo.com" }).success).toBe(false);
    expect(siteInputSchema.safeParse({ name: "a", domain: "ejemplo.com", otro: 1 }).success).toBe(false);
  });
});
