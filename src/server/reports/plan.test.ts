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

  it("con impresiones, ordena antes de recortar al tope y no deja fuera las URL con más tráfico", async () => {
    // 450 URL del mismo problema en orden alfabético; la de más tráfico es la última y debe entrar en las 400.
    const urls = Array.from({ length: 450 }, (_, i) => `https://web.example/p${String(i).padStart(3, "0")}`);
    const topes: number[] = [];
    const data = {
      seoIssues: {
        abiertosParaPlan: async (_s: string, tope: number, checkCodes?: string[]) => {
          topes.push(tope);
          if (!checkCodes?.includes("no_title")) return [];
          return urls.slice(0, tope).map((url) => ({ checkCode: "no_title", severity: "alta", url }));
        },
        countAbiertos: async (_s: string, o: { checkCodes?: string[] }) => (o.checkCodes?.includes("no_title") ? 450 : 0),
      },
    } as unknown as WorkspaceData;
    const impresiones = new Map<string, number>([["web.example/p449", 9000]]);

    const plan = await planPorTipo(data, "sitio-1", "web.example", new Date("2026-12-06T10:00:00Z"), impresiones);

    expect(Math.min(...topes)).toBeGreaterThan(450);
    expect(plan.contenido).toContain("https://web.example/p449");
    expect(plan.contenido).not.toContain("https://web.example/p399");
    expect(plan.incluidos.contenido).toBe(400);
    expect(plan.fuera.contenido).toBe(50);
  });
});
