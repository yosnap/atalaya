import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, workerDb } from "../db/test/helpers";
import { forWorkspace } from "../db/workspace-data";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { CONSULTAS_POR_PAGINA, consultasView } from "./read-model";

closeDatabasesAfterAll();

const RANGO = { from: "2026-11-01", to: "2026-11-30" };

type Fila = Parameters<ReturnType<typeof seedSpaceWithSite> extends Promise<infer S> ? S["data"]["metrics"]["upsertMany"] : never>[0][number];

const fila = (siteId: string, metric: "clics" | "impresiones" | "posicion", consulta: string, date: string, value: number): Fila =>
  ({ siteId, module: "seo", source: "search_console", metric, dimensionKey: "consulta", dimensionValue: consulta, date, value });

async function semilla() {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("seo", true);
  await s.data.modules.setForSite(s.site.id, "seo", true);
  // Las métricas las carga el trabajador, con su propio rol de base de datos.
  const trabajador = forWorkspace(workerDb(), s.workspaceId);
  return { ...s, trabajador };
}

describe("lista completa de consultas de Search Console", () => {
  it("agrega por consulta el rango completo con la posición ponderada por impresiones y marca las seguidas", async () => {
    const s = await semilla();
    const id = s.site.id;
    // La palabra seguida se guarda normalizada en minúsculas; la consulta «Zapatos De Piel» debe casar con «zapatos de piel».
    await s.data.seoKeywords.addMany(id, "analítica web\nzapatos de piel");
    await s.trabajador.metrics.upsertMany([
      fila(id, "clics", "analítica web", "2026-11-01", 10),
      fila(id, "impresiones", "analítica web", "2026-11-01", 100),
      fila(id, "posicion", "analítica web", "2026-11-01", 2),
      fila(id, "clics", "analítica web", "2026-11-02", 5),
      fila(id, "impresiones", "analítica web", "2026-11-02", 300),
      fila(id, "posicion", "analítica web", "2026-11-02", 12),
      // El agrupado «(otros)» no es una consulta: no aparece.
      fila(id, "clics", "(otros)", "2026-11-02", 99),
      fila(id, "clics", "Zapatos De Piel", "2026-11-02", 1),
      fila(id, "impresiones", "Zapatos De Piel", "2026-11-02", 50),
    ]);

    const vista = await consultasView(s.data, id, RANGO, {});
    expect(vista.total).toBe(2);
    const analitica = vista.filas.find((f) => f.datosExternos.value === "analítica web");
    expect(analitica?.clics).toBe(15);
    expect(analitica?.impresiones).toBe(400);
    // Posición ponderada: (2×100 + 12×300) / 400 = 9,5.
    expect(analitica?.posicion).toBe(9.5);
    expect(analitica?.seguida).toBe(true);
    expect(analitica?.keywordSeguidaId).not.toBeNull();
    const zapatos = vista.filas.find((f) => f.datosExternos.value === "Zapatos De Piel");
    // Casa por texto normalizado: la consulta en mayúsculas sigue a la palabra guardada en minúsculas.
    expect(zapatos?.seguida).toBe(true);
    expect(zapatos?.keywordSeguidaId).not.toBeNull();
    expect(zapatos?.posicion).toBeNull();
    expect(vista.palabras.map((p) => p.keyword)).toEqual(["analítica web", "zapatos de piel"]);
  });

  it("filtra por texto, ordena y pagina", async () => {
    const s = await semilla();
    const id = s.site.id;
    const filas = [];
    for (let i = 0; i < 30; i++) {
      const nombre = i % 2 === 0 ? `corredor ${i}` : `zapatos ${i}`;
      filas.push(fila(id, "clics", nombre, "2026-11-02", i + 1));
      filas.push(fila(id, "impresiones", nombre, "2026-11-02", (i + 1) * 10));
    }
    await s.trabajador.metrics.upsertMany(filas);

    const porDefecto = await consultasView(s.data, id, RANGO, {});
    expect(porDefecto.total).toBe(30);
    expect(porDefecto.filas).toHaveLength(CONSULTAS_POR_PAGINA);
    expect(porDefecto.pagina).toBe(1);
    // Orden por defecto: más clics primero.
    expect(porDefecto.filas[0]?.datosExternos.value).toBe("zapatos 29");

    const pagina2 = await consultasView(s.data, id, RANGO, { pagina: 2 });
    expect(pagina2.filas).toHaveLength(30 - CONSULTAS_POR_PAGINA);
    // Una página fuera de rango se acota a la última sin error.
    const fuera = await consultasView(s.data, id, RANGO, { pagina: 99 });
    expect(fuera.pagina).toBe(2);

    const filtrado = await consultasView(s.data, id, RANGO, { filtro: "CORREDOR" });
    expect(filtrado.total).toBe(15);
    expect(filtrado.filas.every((f) => f.datosExternos.value.startsWith("corredor"))).toBe(true);

    const porPosicion = await consultasView(s.data, id, RANGO, { orden: "posicion" });
    // Sin posición ninguna, todas nulas: el desempate es por impresiones.
    expect(porPosicion.filas[0]?.datosExternos.value).toBe("zapatos 29");
  });
});