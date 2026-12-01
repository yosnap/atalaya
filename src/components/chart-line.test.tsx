import { prerender } from "react-dom/static";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartLine } from "@/components/chart-line";
import { basesDeDia, unirSeries, type SerieLinea } from "@/components/chart-line-data";
import { FreshnessBadge } from "@/components/freshness-badge";
import { Combobox } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";

const ga4: SerieLinea = {
  id: "sesiones",
  nombre: "Sesiones",
  baseDia: "Europe/Madrid",
  puntos: [
    { dia: "2026-11-30", valor: 12 },
    { dia: "2026-11-29", valor: 7 },
  ],
};
const gsc: SerieLinea = { id: "clics", nombre: "Clics", baseDia: "America/Los_Angeles", puntos: [{ dia: "2026-11-30", valor: 3 }] };

async function aTexto(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(nodo);
  return new Response(prelude).text();
}

describe("unirSeries y bases de día", () => {
  it("une por día y ordena", () => {
    const filas = unirSeries([ga4, { ...ga4, id: "otra", puntos: [{ dia: "2026-11-28", valor: 1 }] }]);
    expect(filas.map((f) => f.dia)).toEqual(["2026-11-28", "2026-11-29", "2026-11-30"]);
  });
  it("detecta bases distintas", () => {
    expect(basesDeDia([ga4, gsc])).toHaveLength(2);
  });
});

describe("ChartLine en servidor", () => {
  it("renderiza sin errores, con base de día y botón de tabla cerrado", async () => {
    const html = await aTexto(<ChartLine titulo="Sesiones" series={[ga4]} />);
    expect(html).toContain("Día según");
    expect(html).toContain("Europe/Madrid");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Ver como tabla");
  });
  it("no mezcla series de bases de día distintas", async () => {
    const html = await aTexto(<ChartLine titulo="Mezcla" series={[ga4, gsc]} />);
    expect(html).toContain("Series con bases de día distintas");
    expect(html).not.toContain("Ver como tabla");
  });
  it("sin datos lo dice en lugar de dibujar una gráfica vacía", async () => {
    const html = await aTexto(<ChartLine titulo="Vacía" series={[{ ...ga4, puntos: [{ dia: "2026-11-30", valor: null }] }]} />);
    expect(html).toContain("No hay datos en este periodo.");
  });
});

describe("componentes de formulario y frescura", () => {
  it("Select y Combobox se renderizan en servidor", () => {
    const opciones = [{ value: "a", label: "Opción A" }];
    expect(renderToString(<Select id="s" value="a" onValueChange={() => {}} options={opciones} />)).toContain("Opción A");
    expect(renderToString(<Combobox id="c" value={null} onValueChange={() => {}} options={opciones} aria-label="Propiedad" />)).toContain('aria-label="Propiedad"');
  });
  it("la frescura dice el estado con texto", () => {
    const html = renderToString(<FreshnessBadge estado="desfasado" ultimoDia="2026-11-28" ultimaLecturaOk="2026-12-01T03:00:00.000Z" />);
    expect(html).toContain("Desfasado");
    expect(html).toContain("28/11/2026");
  });
});
