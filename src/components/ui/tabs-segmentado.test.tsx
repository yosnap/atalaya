import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import { FiltroLateral } from "@/components/panel/filtro-lateral";
import { PuntoGravedad } from "@/components/panel/punto-gravedad";
import { TarjetaKpi } from "@/components/panel/tarjeta-kpi";
import { Segmentado } from "./segmentado";
import { Tabs } from "./tabs";

async function aTexto(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(nodo);
  return new Response(prelude).text();
}

describe("Tabs", () => {
  it("marca la pestaña activa y deja solo esa en el orden de tabulación", async () => {
    const html = await aTexto(
      <Tabs etiqueta="Tipo" value="b" onValueChange={() => {}} items={[{ value: "a", etiqueta: "A" }, { value: "b", etiqueta: "B", panelId: "p" }]} />,
    );
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Tipo"');
    expect(html).toMatch(/id="pestana-b"[^>]*aria-selected="true"|aria-selected="true"[^>]*id="pestana-b"/);
    expect(html).toMatch(/tabindex="-1"/i);
    expect(html).toContain('aria-controls="p"');
  });
});

describe("Segmentado", () => {
  it("es un grupo de radio con la opción activa marcada", async () => {
    const html = await aTexto(<Segmentado etiqueta="Rango" value="7" onValueChange={() => {}} opciones={[{ value: "7", etiqueta: "7 días" }, { value: "28", etiqueta: "28 días" }]} />);
    expect(html).toContain('role="radiogroup"');
    expect(html.match(/role="radio"/g)).toHaveLength(2);
    expect(html).toMatch(/aria-checked="true"/);
    expect(html).toMatch(/aria-checked="false"/);
  });
});

describe("PuntoGravedad", () => {
  it("lleva texto accesible para cada nivel", async () => {
    for (const [nivel, texto] of [["critica", "Crítico"], ["alta", "Alto"], ["media", "Medio"], ["baja", "Bajo"], ["informativa", "Informativo"]] as const) {
      const html = await aTexto(<PuntoGravedad nivel={nivel} />);
      expect(html).toContain(texto);
      expect(html).toContain('aria-hidden="true"');
    }
  });
});

describe("TarjetaKpi", () => {
  it("es un botón conmutable cuando se le pasa alAlternar", async () => {
    const html = await aTexto(<TarjetaKpi rotulo="Clics" cifra="1.234" serie="clics" variacion={12.5} seleccionada alAlternar={() => {}} />);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("+12,5 %");
    expect(html).toContain("frente al periodo anterior");
  });

  it("sin alAlternar no es un botón y sin periodo anterior lo dice", async () => {
    const html = await aTexto(<TarjetaKpi rotulo="Posición" cifra="8,2" serie="posicion" variacion={null} />);
    expect(html).not.toContain("<button");
    expect(html).toContain("Sin periodo anterior");
  });
});

describe("FiltroLateral", () => {
  it("muestra recuento, punto de gravedad y estado activo", async () => {
    const html = await aTexto(
      <FiltroLateral
        titulo="Filtros del listado"
        grupos={[{ clave: "gravedad", titulo: "Gravedad", value: "alta", onValueChange: () => {}, opciones: [{ value: "alta", etiqueta: "Alta", cuenta: 4, gravedad: "alta" }, { value: "baja", etiqueta: "Baja", cuenta: 2 }] }]}
      />,
    );
    expect(html).toContain("Gravedad");
    expect(html).toContain("aria-pressed=\"true\"");
    expect(html).toContain(">4<");
  });
});
