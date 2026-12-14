import { describe, expect, it } from "vitest";
import { evaluarIndexabilidad } from "./indexabilidad";

describe("evaluarIndexabilidad", () => {
  it("una respuesta 200 sin señales es indexable", () => {
    expect(evaluarIndexabilidad({ statusCode: 200, canonicalOtra: false })).toEqual({ indexable: true, motivo: null });
  });
  it("una respuesta que no es 2xx no es indexable y gana a las demás causas", () => {
    expect(evaluarIndexabilidad({ statusCode: 404, canonicalOtra: true, robots: "noindex" })).toEqual({ indexable: false, motivo: "estado-no-2xx" });
    expect(evaluarIndexabilidad({ statusCode: 301, canonicalOtra: false }).motivo).toBe("estado-no-2xx");
  });
  it("detecta noindex por meta robots, X-Robots-Tag o comprobación del proveedor", () => {
    expect(evaluarIndexabilidad({ statusCode: 200, canonicalOtra: false, robots: "NoIndex, follow" }).motivo).toBe("noindex");
    expect(evaluarIndexabilidad({ statusCode: 200, canonicalOtra: false, checks: ["is_noindex"] }).motivo).toBe("noindex");
  });
  it("detecta el bloqueo por robots.txt antes que el noindex", () => {
    expect(evaluarIndexabilidad({ statusCode: 200, canonicalOtra: false, robots: "noindex", checks: ["is_blocked_by_robots"] }).motivo).toBe("bloqueada-robots");
  });
  it("una canonical a otra URL no es indexable", () => {
    expect(evaluarIndexabilidad({ statusCode: 200, canonicalOtra: true })).toEqual({ indexable: false, motivo: "canonica-otra" });
  });
  it("sin estado ni señales queda desconocida", () => {
    expect(evaluarIndexabilidad({ statusCode: null, canonicalOtra: false })).toEqual({ indexable: null, motivo: null });
  });
});
