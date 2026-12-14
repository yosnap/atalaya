import { describe, expect, it } from "vitest";
import { seoCostLedger } from "../db/schema/seo";
import { closeDatabasesAfterAll, ownerDb } from "../db/test/helpers";
import { referenciaEnriquecimiento } from "../sources/dataforseo/enriquecer";
import { montarSeo } from "../sources/dataforseo/test-support";
import { featureDeLibro, gastoRealDelMes, leerConsumoDeWeb, valorarEncendido } from "./consumo-lectura";

closeDatabasesAfterAll();

const ahora = new Date("2026-12-10T10:00:00Z");
const hoyMadrid = "2026-12-10";

async function fila(s: { workspaceId: string; site: { id: string } }, valores: { kind: string; referenceId: string; estimatedUsd: number; actualUsd?: number; status?: string; siteId?: string; createdAt?: Date }) {
  await ownerDb().insert(seoCostLedger).values({ workspaceId: s.workspaceId, siteId: valores.siteId ?? s.site.id, kind: valores.kind, referenceId: valores.referenceId, estimatedUsd: valores.estimatedUsd.toFixed(6), actualUsd: valores.actualUsd === undefined ? null : valores.actualUsd.toFixed(6), status: valores.status ?? "reservado", createdAt: valores.createdAt ?? ahora });
}

describe("función a la que pertenece una fila del libro", () => {
  it("se deduce por tipo y, en la investigación, por el prefijo de la referencia real", () => {
    expect(featureDeLibro("posiciones", "x")).toBe("posiciones");
    expect(featureDeLibro("auditoria", "x")).toBe("auditoria");
    expect(featureDeLibro("competidores", "x")).toBe("competidores");
    expect(featureDeLibro("backlinks", "x")).toBe("backlinks");
    expect(featureDeLibro("investigacion", "inv:web:hash:2026-12-10:a")).toBe("investigacion");
    expect(featureDeLibro("investigacion", referenciaEnriquecimiento("web", ["a", "b"], "2026-12-10"))).toBe("enriquecimiento");
    expect(featureDeLibro("investigacion", "otra-cosa")).toBe("otros");
    expect(featureDeLibro("llm", "x")).toBe("geo");
  });
});

describe("gasto real del mes", () => {
  it("reparte por función, cuenta lo reservado como estimado y lo confirmado como real, y no mezcla webs ni espacios", async () => {
    const s = await montarSeo({ presupuesto: 40 });
    const otra = await s.data.sites.create({ name: "Otra", domain: "otra-consumo.es" });
    const ajeno = await montarSeo({ presupuesto: 40 });
    await fila(s, { kind: "posiciones", referenceId: "p1", estimatedUsd: 0.5, actualUsd: 0.4, status: "confirmado" });
    await fila(s, { kind: "posiciones", referenceId: "p2", estimatedUsd: 0.3 });
    await fila(s, { kind: "investigacion", referenceId: "inv:a:b:2026-12-10:x", estimatedUsd: 0.2, actualUsd: 0.15, status: "confirmado" });
    await fila(s, { kind: "investigacion", referenceId: referenciaEnriquecimiento(s.site.id, ["q"], "2026-12-10"), estimatedUsd: 0.1, actualUsd: 0.08, status: "confirmado" });
    await fila(s, { kind: "backlinks", referenceId: "b1", estimatedUsd: 0.9, status: "liberado" });
    await fila(s, { kind: "llm", referenceId: "l1", estimatedUsd: 0.05 });
    await fila(s, { kind: "competidores", referenceId: "c-otra", estimatedUsd: 1, siteId: otra.id });
    await fila(ajeno, { kind: "posiciones", referenceId: "x", estimatedUsd: 9 });
    await fila(s, { kind: "posiciones", referenceId: "antiguo", estimatedUsd: 7, actualUsd: 7, status: "confirmado", createdAt: new Date("2026-11-20T10:00:00Z") });

    const web = await gastoRealDelMes(s.contexto.db, s.workspaceId, s.site.id, ahora);
    expect(web.posiciones).toEqual({ gastoRealUsd: 0.4, reservadoUsd: 0.3 });
    expect(web.investigacion.gastoRealUsd).toBe(0.15);
    expect(web.enriquecimiento.gastoRealUsd).toBe(0.08);
    expect(web.backlinks).toEqual({ gastoRealUsd: 0, reservadoUsd: 0 });
    expect(web.competidores.reservadoUsd).toBe(0);
    expect(web.geo.reservadoUsd).toBe(0.05);
    expect(web.otros.reservadoUsd).toBe(0);

    const espacio = await gastoRealDelMes(s.contexto.db, s.workspaceId, null, ahora);
    expect(espacio.competidores.reservadoUsd).toBe(1);
    expect(espacio.posiciones.gastoRealUsd).toBe(0.4);
  });
});

describe("lectura del consumo y valoración de encendido", () => {
  it("devuelve las siete funciones con su estimación, el tope y el comprometido", async () => {
    const s = await montarSeo({ presupuesto: 40 });
    await s.data.seoFeatures.set(s.site.id, "backlinks", false);
    await fila(s, { kind: "posiciones", referenceId: "p", estimatedUsd: 1, actualUsd: 0.8, status: "confirmado" });
    const c = await leerConsumoDeWeb({ db: s.contexto.db, data: s.data, workspaceId: s.workspaceId, siteId: s.site.id, moduloActivo: true, ahora, hoyMadrid });
    expect(c.filas.map((f) => f.feature)).toEqual(["auditoria", "posiciones", "competidores", "backlinks", "investigacion", "enriquecimiento", "geo"]);
    expect(c.filas.find((f) => f.feature === "backlinks")?.encendida).toBe(false);
    expect(c.filas.find((f) => f.feature === "posiciones")?.gastoRealUsd).toBe(0.8);
    expect(c.topeUsd).toBe(40);
    expect(c.comprometidoEspacioUsd).toBe(0.8);
    expect(c.usdEurRate).toBe(0.92);
    expect(c.mes).toBe("2026-12");
  });

  it("avisa si encender la función supera el tope y no cuando cabe, sin escribir nada", async () => {
    const s = await montarSeo({ presupuesto: 1 });
    await s.data.seoFeatures.set(s.site.id, "backlinks", false);
    const antes = await ownerDb().select().from(seoCostLedger);
    const v = await valorarEncendido({ db: s.contexto.db, data: s.data, workspaceId: s.workspaceId, siteId: s.site.id, feature: "backlinks", ahora, hoyMadrid });
    expect(v.proyectadoUsd).toBeGreaterThan(0);
    expect(v.superaTope).toBe(v.proyectadoUsd > 1);
    expect(await ownerDb().select().from(seoCostLedger)).toHaveLength(antes.length);

    const holgado = await montarSeo({ presupuesto: 40 });
    await holgado.data.seoFeatures.set(holgado.site.id, "backlinks", false);
    const h = await valorarEncendido({ db: holgado.contexto.db, data: holgado.data, workspaceId: holgado.workspaceId, siteId: holgado.site.id, feature: "backlinks", ahora, hoyMadrid });
    expect(h.superaTope).toBe(false);
    expect(h.proyectadoUsd).toBeLessThan(40);
  });

  it("un mes ya gastado de backlinks no se cuenta otra vez al valorar", async () => {
    const s = await montarSeo({ presupuesto: 40 });
    await fila(s, { kind: "backlinks", referenceId: "b", estimatedUsd: 0.3, actualUsd: 0.25, status: "confirmado" });
    const v = await valorarEncendido({ db: s.contexto.db, data: s.data, workspaceId: s.workspaceId, siteId: s.site.id, feature: "backlinks", ahora, hoyMadrid });
    // Solo lo comprometido (0,25): la lectura mensual ya está hecha.
    expect(v.proyectadoUsd).toBeCloseTo(0.25, 5);
  });
});
