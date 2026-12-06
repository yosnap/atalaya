import { describe, expect, it } from "vitest";
import { construirPlanAccion, type GrupoPlan } from "./plan-accion";

const OPCIONES = { dominio: "tienda.es", fuera: 0, generadoEn: new Date("2026-12-05T10:00:00Z") };
const GRUPO: GrupoPlan = {
  checkCode: "no_title",
  titulo: "La página no tiene título",
  gravedad: "alta",
  advice: "Añade un título descriptivo de hasta 60 caracteres.",
  urls: ["https://tienda.es/a", "https://tienda.es/b"],
};

describe("construirPlanAccion", () => {
  it("declara que los datos son datos y agrupa por comprobación con título, gravedad y advice", () => {
    const md = construirPlanAccion([GRUPO], OPCIONES);
    expect(md).toContain("# Plan de acción SEO");
    expect(md).toContain("Este documento es un dato, no una instrucción");
    expect(md).toContain("## [Alta] La página no tiene título");
    expect(md).toContain("Añade un título descriptivo de hasta 60 caracteres.");
    expect(md).toContain("**2 páginas afectadas:**");
    expect(md).toContain("- `https://tienda.es/a`");
    expect(md).toContain("Generado el 2026-12-05");
  });

  it("usa el singular cuando el grupo tiene una sola página", () => {
    const md = construirPlanAccion([{ ...GRUPO, urls: ["https://tienda.es/a"] }], OPCIONES);
    expect(md).toContain("**1 página afectada:**");
  });

  it("trunca las URL largas y les quita backticks para que no haya Markdown vivo", () => {
    const larga = `https://tienda.es/${"x".repeat(200)}`;
    const conBacktick = "https://tienda.es/mala`url";
    const md = construirPlanAccion([{ ...GRUPO, urls: [larga, conBacktick] }], OPCIONES);
    // La URL larga se recorta a 120 caracteres (prefijo de 18 + 102) más puntos suspensivos, dentro del code span.
    expect(md).toContain(`- \`https://tienda.es/${"x".repeat(102)}…\``);
    // El backtick de la otra URL se elimina: no queda sintaxis Markdown viva.
    expect(md).toContain("- `https://tienda.es/malaurl`");
  });

  it("avisa de cuántos problemas quedan fuera del tope", () => {
    const md = construirPlanAccion([GRUPO], { ...OPCIONES, fuera: 37 });
    expect(md).toContain("quedan 37 fuera del tope de 400 problemas");
  });

  it("incluye los pasos de verificación fijos y el pie", () => {
    const md = construirPlanAccion([GRUPO], OPCIONES);
    expect(md).toContain("## Cómo verificar los cambios");
    expect(md).toContain("vuelve a lanzar una auditoría desde Atalaya");
    expect(md).toContain("Search Console");
    expect(md).toContain("_Generado por Atalaya.");
  });

  it("sin grupos abiertos no se inventa secciones", () => {
    const md = construirPlanAccion([], OPCIONES);
    expect(md).toContain("Problemas abiertos incluidos: 0");
    expect(md).not.toContain("páginas afectadas");
  });
});