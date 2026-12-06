import { describe, expect, it } from "vitest";
import type { WorkspaceData } from "../db";
import { codesPorTipo, planPorTipo } from "./plan";

describe("plan por tipo", () => {
  it("separa las comprobaciones del catálogo en técnico y contenido", () => {
    expect(codesPorTipo("contenido")).toEqual(expect.arrayContaining(["no_title", "no_description", "no_h1_title"]));
    expect(codesPorTipo("contenido")).not.toContain("broken_links");
    expect(codesPorTipo("tecnico")).toEqual(expect.arrayContaining(["broken_links", "is_4xx_code", "large_page_size"]));
    expect(codesPorTipo("tecnico")).toContain("otro");
    // Ningún código se queda fuera de los dos documentos.
    expect(codesPorTipo("contenido").length + codesPorTipo("tecnico").length).toBe(29);
  });

  it("monta dos documentos, cada uno con lo suyo, y avisa de lo que queda fuera del tope", async () => {
    const llamadas: { checkCodes?: string[] }[] = [];
    const data = {
      seoIssues: {
        abiertosParaPlan: async (_siteId: string, _tope: number, checkCodes?: string[]) => {
          llamadas.push({ checkCodes });
          // Un problema de contenido y otro técnico, ambos abiertos.
          if (checkCodes?.includes("no_title")) return [{ checkCode: "no_title", severity: "alta", url: "https://web.example/a" }];
          return [{ checkCode: "broken_links", severity: "media", url: "https://web.example/b" }];
        },
        countAbiertos: async (_siteId: string, opciones: { checkCodes?: string[] }) =>
          opciones.checkCodes?.includes("no_title") ? 3 : 1,
      },
    } as unknown as WorkspaceData;

    const plan = await planPorTipo(data, "sitio-1", "web.example", new Date("2026-12-06T10:00:00Z"));

    expect(plan.tecnico).toContain("Plan de acción técnico");
    expect(plan.tecnico).toContain("La página enlaza a páginas rotas");
    expect(plan.tecnico).not.toContain("Falta el título de la página");
    expect(plan.contenido).toContain("Plan de acción de contenido");
    expect(plan.contenido).toContain("Falta el título de la página");
    expect(plan.contenido).not.toContain("La página enlaza a páginas rotas");
    // El contenido tiene tres abiertos y el tope deja uno: dos fuera.
    expect(plan.incluidos).toEqual({ tecnico: 1, contenido: 1 });
    expect(plan.fuera).toEqual({ tecnico: 0, contenido: 2 });
    // Se piden los dos tipos por separado, con sus códigos.
    expect(llamadas).toHaveLength(2);
  });

  it("sin problemas abiertos devuelve los dos documentos vacíos de contenido pero con cabecera", async () => {
    const data = {
      seoIssues: {
        abiertosParaPlan: async () => [],
        countAbiertos: async () => 0,
      },
    } as unknown as WorkspaceData;

    const plan = await planPorTipo(data, "sitio-1", "web.example", new Date("2026-12-06T10:00:00Z"));
    expect(plan.incluidos).toEqual({ tecnico: 0, contenido: 0 });
    expect(plan.fuera).toEqual({ tecnico: 0, contenido: 0 });
    expect(plan.tecnico).toContain("Plan de acción técnico");
    expect(plan.contenido).toContain("Plan de acción de contenido");
  });
});