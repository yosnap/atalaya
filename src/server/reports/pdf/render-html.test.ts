import { describe, expect, it } from "vitest";
import type { ReportView } from "../../../shared/report-view-schema";
import { esc, renderReportHtml } from "./render-html";

const base: ReportView = {
  marca: { nombre: "Estudio <script>alert(1)</script>", logo: null },
  nombre: 'Informe "mensual" <img src=http://evil.test/x>',
  periodo: "mes_anterior",
  rango: { desde: "2026-11-01", hasta: "2026-11-30" },
  generadoEl: "2026-12-02T10:00:00.000Z",
  resumen: "Resumen <script>fetch('http://evil.test')</script>",
  secciones: [],
  omitidas: ["campanas"],
};

describe("HTML del PDF", () => {
  it("escapa el texto externo: sin etiquetas ni recursos de red", () => {
    const html = renderReportHtml(base);
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/<img[^>]*src="?http/);
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img src=http://evil.test/x&gt;");
    expect(esc(`<a href="x">'&`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
  });

  it("lleva una política de contenido que solo admite datos en línea", () => {
    const html = renderReportHtml(base);
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/(src|href)="https?:/);
  });

  it("un módulo apagado no deja sección y se avisa como omitida", () => {
    const html = renderReportHtml(base);
    expect(html).not.toContain("<h2>Campañas</h2>");
    expect(html).toContain("campanas");
  });

  it("pinta el texto de campañas externas escapado dentro de la tabla", () => {
    const html = renderReportHtml({
      ...base,
      omitidas: [],
      secciones: [
        { seccion: "campanas", frescura: { estado: "al_dia" }, actualizadoEl: null, gasto: 10, clics: 1, conversiones: 1, cpa: 10, roas: null, sinConversionAEur: false, anterior: null, campanas: [{ plataforma: "google_ads", nombre: "<img src=http://evil.test/p>", gasto: 10, conversiones: 1 }] },
      ] as unknown as ReportView["secciones"],
    });
    expect(html).toContain("<h2>Campañas</h2>");
    expect(html).not.toMatch(/<img[^>]*src="?http/);
  });

  it("pinta objetivos y anotaciones, con el texto de las anotaciones escapado", () => {
    const html = renderReportHtml({
      ...base,
      omitidas: [],
      secciones: [
        { seccion: "objetivos", frescura: { estado: "al_dia" }, actualizadoEl: null, objetivos: [{ metrica: "Sesiones", fuente: "Google Analytics 4", periodo: "dia", valor: 150, objetivo: 100, direccion: "minimo", cumple: true }] },
        { seccion: "anotaciones", frescura: { estado: "al_dia" }, actualizadoEl: null, anotaciones: [{ fecha: "2026-11-10", texto: "<img src=http://evil.test/a>" }], mas: 2 },
      ] as unknown as ReportView["secciones"],
    });
    expect(html).toContain("<h2>Objetivos</h2>");
    expect(html).toContain("Google Analytics 4");
    expect(html).toContain("sí");
    expect(html).toContain("<h2>Anotaciones</h2>");
    expect(html).toContain("Y 2 anotación(es) más en este periodo.");
    expect(html).not.toMatch(/<img[^>]*src="?http/);
    expect(html).toContain("&lt;img src=http://evil.test/a&gt;");
  });
});
