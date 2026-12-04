import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Prueba de contrato entre los llamadores externos (API REST y MCP) y las acciones de escritura.
 *
 * El bug que evita: la ruta y la herramienta MCP enviaban `cambio: { presupuestoDiario }` mientras la acción de
 * Google Ads leía `cambio.presupuestoDiarioEur`, de modo que todo preview de presupuesto fallaba con 422. Las
 * pruebas unitarias de la acción no lo pillaban porque llamaban a la acción con la clave equivocada a mano.
 */
const leer = (fichero: string): string => readFileSync(new URL(`../${fichero}`, import.meta.url), "utf8");

/** La clave que cada llamador pone en el `cambio` del preview de presupuesto. */
const claveEnviada = (fuente: string): string | null => {
  const m = fuente.match(/cambio:\s*[^,\n]*presupuestoDiario(\w*)\s*:/);
  return m ? `presupuestoDiario${m[1] ?? ""}` : null;
};

describe("el payload del preview llega a la acción con la clave que lee", () => {
  const ruta = leer("api/routes-campaigns.ts");
  const mcp = leer("mcp/tools-campaigns.ts");
  const googleAds = leer("writes/google-ads.ts");
  const meta = leer("writes/meta.ts");

  it("la API y el MCP mandan `presupuestoDiario` en el preview", () => {
    expect(claveEnviada(ruta), "routes-campaigns.ts").toBe("presupuestoDiario");
    expect(claveEnviada(mcp), "tools-campaigns.ts").toBe("presupuestoDiario");
  });

  it("la acción de Google Ads lee la misma clave que reciben", () => {
    expect(googleAds, "google-ads.ts lee presupuestoDiario").toContain("cambio.presupuestoDiario");
    expect(googleAds).not.toContain("presupuestoDiarioEur");
  });

  it("la acción de Meta lee la misma clave que reciben", () => {
    expect(meta, "meta.ts lee presupuestoDiario").toContain("cambio.presupuestoDiario");
  });

  it("el cuerpo del preview del llamador no se desvía de lo que valida la acción", () => {
    // El esquema del body de la ruta exige `presupuestoDiario` positivo; la acción lo rechaza si no es finito y > 0.
    expect(ruta).toContain("presupuestoDiario: z.number().positive().optional()");
    expect(googleAds).toContain("if (!Number.isFinite(eur) || eur <= 0) throw new WriteDefinitivelyFailedError(\"presupuesto_no_valido\")");
  });
});