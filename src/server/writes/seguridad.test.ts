import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { API_ROUTES } from "../api/routes";
import { WRITE_ENDPOINTS } from "../connectors/write-endpoints";
import { MCP_TOOLS } from "../mcp/tools";

const DIRECTORIO = new URL(".", import.meta.url).pathname;

/** Código de producción de las escrituras, sin pruebas ni dobles. */
function codigoDeEscrituras(): { fichero: string; texto: string }[] {
  return readdirSync(DIRECTORIO)
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "test-support.ts" && f !== "service.ts" && f !== "runtime.ts" && f !== "google-ads.ts" && f !== "meta.ts" && f !== "gtm.ts")
    .map((fichero) => ({ fichero, texto: readFileSync(join(DIRECTORIO, fichero), "utf8") }));
}

const CONECTORS = ["google-ads.ts", "meta.ts", "gtm.ts"].map((fichero) => ({ fichero, texto: readFileSync(join(DIRECTORIO, fichero), "utf8") }));

describe("nada borra en una plataforma externa", () => {
  it("el código de los conectores de escritura no llama a nada destructivo", () => {
    const destructivo = /\.(remove|delete|destroy|purge)\s*\(|\b(removeOperations|deleteOperations)\b|:remove\b|:delete\b/i;
    for (const { fichero, texto } of [...CONECTORS, ...codigoDeEscrituras()]) {
      expect(destructivo.test(texto), `${fichero} contiene una llamada destructiva`).toBe(false);
    }
  });

  it("ninguna ruta de escritura apunta a un endpoint de borrado", () => {
    for (const endpoint of WRITE_ENDPOINTS) {
      expect(endpoint.path.source, endpoint.id).not.toMatch(/remove|delete|destroy|purge/i);
      // La lista de acciones es cerrada: no hay «borrar» entre ellas.
      expect(["pausar", "reactivar", "presupuesto", "publicar_version"]).toContain(endpoint.action);
    }
  });
});

describe("ninguna clave aplica un cambio", () => {
  it("no hay ninguna ruta de la API que aplique, ni con alcance de escritura", () => {
    const aplicadoras = API_ROUTES.filter((r) => /\/apply\b|aplicar/i.test(r.path));
    expect(aplicadoras).toEqual([]);
  });

  it("la única ruta de escritura de campañas es la de previsualizar", () => {
    const escriturasDeCampanas = API_ROUTES.filter((r) => r.module === "campanas" && r.scope !== "lectura");
    expect(escriturasDeCampanas.map((r) => `${r.method} ${r.path}`)).toEqual(["POST /sites/:id/campanas/:plataforma/:campanaId/preview"]);
    expect(escriturasDeCampanas.every((r) => r.scope === "escritura:campanas")).toBe(true);
  });

  it("del asesor y de las escrituras, MCP solo expone lo que no aplica ni genera", () => {
    const nombres = MCP_TOOLS.map((t) => t.name);
    expect(nombres.filter((n) => /aplicar|apply/i.test(n))).toEqual([]);
    expect(nombres.filter((n) => /generar|preguntar/i.test(n))).toEqual([]);
    // Lo único con alcance de escritura es la previsualización, que deja el cambio pendiente.
    const conEscritura = MCP_TOOLS.filter((t) => t.scope !== "lectura").map((t) => t.name);
    expect(conEscritura).toEqual(["campanas_previsualizar_cambio"]);
  });
});
