import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("visibilidad en IA: marca blanca", () => {
  it("los textos de la pantalla no nombran al proveedor de datos", () => {
    for (const ruta of ["./visibilidad-ia.tsx", "../../routes/_panel/webs/$webId/seo/visibilidad-ia.tsx"]) {
      const texto = readFileSync(new URL(ruta, import.meta.url), "utf8");
      expect(texto, ruta).not.toMatch(/dataforseo/i);
    }
  });
});
