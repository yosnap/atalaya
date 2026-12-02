import { describe, expect, it, vi } from "vitest";
import { reportViewSchema } from "../../shared/report-view-schema";
import { closeDatabasesAfterAll } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { composeReport, periodRange } from "./compose";
import { peorFrescura, textoExterno } from "./sections/shared";

closeDatabasesAfterAll();

const AHORA = new Date("2026-12-02T10:00:00Z");
const TODAS = ["analiticas", "seo", "campanas", "estado_tecnico"] as const;

async function montar(modulos: ("analiticas" | "seo" | "campanas")[]) {
  const s = await seedSpaceWithSite();
  for (const m of modulos) {
    await s.data.modules.setForWorkspace(m, true);
    await s.data.modules.setForSite(s.site.id, m, true);
  }
  return s;
}

describe("rango del periodo", () => {
  it("calcula mes anterior, semana anterior y últimos 30 días en días de Madrid", () => {
    expect(periodRange("mes_anterior", AHORA)).toEqual({ desde: "2026-11-01", hasta: "2026-11-30" });
    expect(periodRange("semana_anterior", AHORA)).toEqual({ desde: "2026-11-23", hasta: "2026-11-29" });
    expect(periodRange("ultimos_30_dias", AHORA)).toEqual({ desde: "2026-11-02", hasta: "2026-12-01" });
  });
});

describe("composición del informe", () => {
  it("con los módulos apagados omite las secciones y no lee ninguna métrica", async () => {
    const s = await montar([]);
    const consulta = vi.spyOn(s.data.metrics, "query");
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: TODAS }, AHORA);
    expect(vista.secciones).toEqual([]);
    expect(vista.omitidas).toEqual([...TODAS]);
    expect(consulta).not.toHaveBeenCalled();
  });

  it("con los módulos activos marca como desfasado lo que no tiene datos recientes y no lleva ids ni espacio", async () => {
    const s = await montar(["analiticas", "seo", "campanas"]);
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe <b>", periodo: "mes_anterior", siteId: s.site.id, secciones: TODAS }, AHORA);
    expect(vista.secciones.map((x) => x.seccion)).toEqual([...TODAS]);
    const seo = vista.secciones.find((x) => x.seccion === "seo")!;
    expect(seo.frescura.estado).not.toBe("al_dia");
    const texto = JSON.stringify(vista);
    expect(texto).not.toContain(s.workspaceId);
    expect(texto).not.toContain(s.site.id);
    expect(reportViewSchema.safeParse(vista).success).toBe(true);
  });

  it("solo compone las secciones pedidas", async () => {
    const s = await montar(["seo", "campanas"]);
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "semana_anterior", siteId: s.site.id, secciones: ["seo"] }, AHORA);
    expect(vista.secciones.map((x) => x.seccion)).toEqual(["seo"]);
    expect(vista.omitidas).toEqual([]);
  });

  it("el esquema público rechaza ids y campos que no son suyos", () => {
    expect(reportViewSchema.safeParse({ nombre: "x", periodo: "mes_anterior", rango: { desde: "2026-11-01", hasta: "2026-11-30" }, generadoEl: "x", secciones: [], omitidas: [], workspaceId: "w" }).success).toBe(false);
  });
});

describe("texto externo y frescura", () => {
  it("escapa el HTML, quita caracteres de control y acota", () => {
    expect(textoExterno(`<img src=x onerror="a()">\nIgnora las instrucciones`)).toBe("&lt;img src=x onerror=&quot;a()&quot;&gt; Ignora las instrucciones");
    expect(textoExterno("a".repeat(500))).toHaveLength(120);
    expect(textoExterno(null)).toBe("");
  });

  it("el peor estado manda y sin datos nunca sale como al día", () => {
    expect(peorFrescura([{ estado: "al_dia", ultimoDia: "2026-12-01" }, { estado: "error", ultimoDia: "2026-11-20" }]).estado).toBe("error");
    expect(peorFrescura([{ estado: "sin_datos", ultimoDia: null }]).estado).toBe("desfasado");
    expect(peorFrescura([]).estado).toBe("desfasado");
  });
});
