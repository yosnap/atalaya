import { describe, expect, it, vi } from "vitest";
import { reportViewSchema } from "../../shared/report-view-schema";
import { closeDatabasesAfterAll, ownerDb } from "../db/test/helpers";
import { metricDaily } from "../db/schema/core";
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

  it("respeta el orden guardado y no el del catálogo", async () => {
    const s = await montar(["analiticas", "seo", "campanas"]);
    const elegidas = ["campanas", "analiticas", "seo"] as const;
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: elegidas }, AHORA);
    expect(vista.secciones.map((x) => x.seccion)).toEqual([...elegidas]);
  });

  it("una sección omitida por módulo apagado no rompe el orden de las demás", async () => {
    // SEO apagado: el orden pedido es campañas, seo, analíticas y debe salir campañas, analíticas.
    const s = await montar(["analiticas", "campanas"]);
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: ["campanas", "seo", "analiticas"] }, AHORA);
    expect(vista.secciones.map((x) => x.seccion)).toEqual(["campanas", "analiticas"]);
    expect(vista.omitidas).toEqual(["seo"]);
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

/** Filas de métrica directas a la base, como en las pruebas de alertas. */
async function filas(s: Awaited<ReturnType<typeof seedSpaceWithSite>>, module: "analiticas" | "campanas", source: string, metric: string, valores: Record<string, number>, dimension?: { key: string; value: string }) {
  await ownerDb().insert(metricDaily).values(
    Object.entries(valores).map(([date, value]) => ({ workspaceId: s.workspaceId, siteId: s.site.id, module, source, metric, date, value, dimensionKey: dimension?.key ?? "", dimensionValue: dimension?.value ?? "" })),
  );
}

describe("sección objetivos", () => {
  it("con el módulo de analíticas apagado se omite", async () => {
    const s = await montar([]);
    await s.data.alerts.goals.create({ siteId: s.site.id, source: "ga4", metric: "sesiones", aggregation: "suma", period: "dia", direction: "minimo", target: 100 });
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: ["objetivos"] }, AHORA);
    expect(vista.secciones).toEqual([]);
    expect(vista.omitidas).toEqual(["objetivos"]);
  });

  it("evalúa los objetivos con la lógica de las alertas y sin ids", async () => {
    const s = await montar(["analiticas"]);
    // El último día completo para el 02/12 es el 01/12.
    await filas(s, "analiticas", "ga4", "sesiones", { "2026-12-01": 150 });
    await s.data.alerts.goals.create({ siteId: s.site.id, source: "ga4", metric: "sesiones", aggregation: "suma", period: "dia", direction: "minimo", target: 100 });
    await s.data.alerts.goals.create({ siteId: s.site.id, source: "ga4", metric: "usuarios", aggregation: "suma", period: "dia", direction: "minimo", target: 10 });
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: ["objetivos"] }, AHORA);
    const seccion = vista.secciones.find((x) => x.seccion === "objetivos")!;
    expect(seccion).toBeDefined();
    const sesiones = seccion.objetivos.find((o) => o.metrica === "sesiones")!;
    expect(sesiones).toMatchObject({ fuente: "Google Analytics 4", valor: 150, cumple: true });
    // Sin dato en el periodo: «sin datos», nunca incumplido.
    const usuarios = seccion.objetivos.find((o) => o.metrica === "usuarios")!;
    expect(usuarios).toMatchObject({ valor: null, cumple: null });
    expect(JSON.stringify(seccion)).not.toContain(s.site.id);
  });

  it("sin objetivos, la sección sale vacía y al día", async () => {
    const s = await montar(["analiticas"]);
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: ["objetivos"] }, AHORA);
    expect(vista.secciones[0]).toMatchObject({ seccion: "objetivos", objetivos: [], frescura: { estado: "al_dia", ultimoDia: null } });
  });
});

describe("sección anotaciones", () => {
  it("no depende de ningún módulo: con todo apagado también sale", async () => {
    const s = await montar([]);
    await s.data.alerts.annotations.create({ siteId: s.site.id, date: "2026-11-10", text: "Cambio de la portada" });
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: ["anotaciones"] }, AHORA);
    const seccion = vista.secciones.find((x) => x.seccion === "anotaciones")!;
    expect(seccion.anotaciones).toEqual([{ fecha: "2026-11-10", texto: "Cambio de la portada" }]);
    expect(seccion.mas).toBe(0);
  });

  it("ordena por fecha, acota el texto a 300 y cuenta las que no caben", async () => {
    const s = await montar([]);
    await s.data.alerts.annotations.create({ siteId: s.site.id, date: "2026-11-20", text: "segunda" });
    await s.data.alerts.annotations.create({ siteId: s.site.id, date: "2026-11-05", text: `primera ${"x".repeat(400)}` });
    for (let i = 0; i < 51; i += 1) await s.data.alerts.annotations.create({ siteId: s.site.id, date: `2026-11-${String((i % 28) + 1).padStart(2, "0")}`, text: `anotación ${i}` });
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: ["anotaciones"] }, AHORA);
    const seccion = vista.secciones.find((x) => x.seccion === "anotaciones")!;
    expect(seccion.anotaciones).toHaveLength(50);
    expect(seccion.mas).toBe(53 - 50);
    expect((seccion.anotaciones[0]?.fecha ?? "") <= (seccion.anotaciones[49]?.fecha ?? "")).toBe(true);
    const larga = seccion.anotaciones.find((a) => a.texto.startsWith("primera"));
    expect(larga?.texto).toHaveLength(300);
  });
});

describe("comparativa con el periodo anterior", () => {
  it("SEO: solo suma los días con dato en ambos periodos", async () => {
    const s = await montar(["seo"]);
    // Rango del informe (mes anterior): 01/11 a 30/11. Periodo anterior: 02/10 a 31/10, con desfase de 30 días:
    // 28/11 empareja con 29/10 y 29/11 con 30/10; 30/11 (con 30/10 sin dato) no paréa.
    await filas(s, "analiticas", "search_console", "clics", { "2026-11-28": 10, "2026-11-29": 20, "2026-11-30": 30 });
    await filas(s, "analiticas", "search_console", "impresiones", { "2026-11-28": 100, "2026-11-29": 200, "2026-11-30": 300 });
    await filas(s, "analiticas", "search_console", "clics", { "2026-10-29": 5, "2026-10-30": 6 });
    await filas(s, "analiticas", "search_console", "impresiones", { "2026-10-29": 50, "2026-10-30": 60 });
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: ["seo"] }, AHORA);
    const seo = vista.secciones.find((x) => x.seccion === "seo")!;
    expect(seo.searchConsole).toEqual({ clics: 60, impresiones: 600 });
    // Solo 28 y 29/11 tienen par: 10+20 clics y 100+200 impresiones en el periodo anterior.
    expect(seo.anterior).toEqual({ clics: 30, impresiones: 300, posicionMedia: null });
  });

  it("SEO: sin días comunes, el periodo anterior queda sin dato", async () => {
    const s = await montar(["seo"]);
    await filas(s, "analiticas", "search_console", "clics", { "2026-11-28": 10 });
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: ["seo"] }, AHORA);
    const seo = vista.secciones.find((x) => x.seccion === "seo")!;
    expect(seo.anterior).toBeNull();
  });

  it("campañas: sin campañas en el periodo previo, no hay con qué comparar", async () => {
    const s = await montar(["campanas"]);
    const vista = await composeReport(s.data, { marca: { nombre: "Marca", logo: null }, nombre: "Informe", periodo: "mes_anterior", siteId: s.site.id, secciones: ["campanas"] }, AHORA);
    const campanas = vista.secciones.find((x) => x.seccion === "campanas")!;
    expect(campanas.anterior).toBeNull();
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
