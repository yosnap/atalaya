import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { metricDaily } from "./schema/core";
import { closeDatabasesAfterAll, createWorkspace, expectPgError, ownerDb, uniqueDomain, workerDb } from "./test/helpers";
import { forWorkspace } from "./workspace-data";

closeDatabasesAfterAll();

async function webConModulo(modulo: "seo" | "analiticas" | "campanas" = "seo") {
  const espacio = await createWorkspace();
  const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });
  await espacio.modules.setForWorkspace(modulo, true);
  await espacio.modules.setForSite(web.id, modulo, true);
  // Las métricas las carga el trabajador, con su propio rol de base de datos.
  const trabajador = forWorkspace(workerDb(), espacio.workspaceId);
  return { espacio, web, trabajador };
}

const fila = (siteId: string, valor: number, extra: Record<string, unknown> = {}) => ({
  siteId,
  module: "seo" as const,
  source: "search_console",
  metric: "clicks",
  date: "2026-11-30",
  value: valor,
  ...extra,
});

describe("interruptores de módulo", () => {
  it("todo módulo está apagado por defecto", async () => {
    const espacio = await createWorkspace();
    const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });
    for (const modulo of ["seo", "analiticas", "campanas"] as const) {
      expect(await espacio.modules.isActive(modulo)).toBe(false);
      expect(await espacio.modules.isActive(modulo, web.id)).toBe(false);
    }
  });

  it("solo está activo si lo está en el espacio y en la web", async () => {
    const espacio = await createWorkspace();
    const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });

    await espacio.modules.setForSite(web.id, "seo", true);
    expect(await espacio.modules.isActive("seo", web.id)).toBe(false);

    await espacio.modules.setForWorkspace("seo", true);
    expect(await espacio.modules.isActive("seo", web.id)).toBe(true);
    expect(await espacio.modules.isActive("analiticas", web.id)).toBe(false);

    await espacio.modules.setForSite(web.id, "seo", false);
    expect(await espacio.modules.isActive("seo", web.id)).toBe(false);

    await espacio.modules.setForSite(web.id, "seo", true);
    await espacio.modules.setForWorkspace("seo", false);
    expect(await espacio.modules.isActive("seo", web.id)).toBe(false);
  });

  it("un interruptor de otro espacio no activa el módulo", async () => {
    const { web } = await webConModulo();
    const otro = await createWorkspace();
    await otro.modules.setForWorkspace("seo", true);
    expect(await otro.modules.isActive("seo", web.id)).toBe(false);
  });
});

describe("métricas diarias", () => {
  it("la carga repetida es idempotente y la última carga actualiza el valor", async () => {
    const { espacio, web, trabajador } = await webConModulo();
    const carga = [fila(web.id, 10), fila(web.id, 7, { date: "2026-11-29" }), fila(web.id, 3, { dimensionKey: "query", dimensionValue: "atalaya" })];

    expect(await trabajador.metrics.upsertMany(carga)).toEqual({ written: 3, skipped: 0 });
    await trabajador.metrics.upsertMany(carga);
    await trabajador.metrics.upsertMany(carga);
    const conteo = await ownerDb().execute(sql`select count(*)::int as total from metric_daily where site_id = ${web.id}`);
    expect((conteo.rows as { total: number }[])[0]?.total).toBe(3);

    await trabajador.metrics.upsertMany([fila(web.id, 99)]);
    const { rows } = await espacio.metrics.query({ siteId: web.id, module: "seo", from: "2026-11-30", to: "2026-11-30", metric: "clicks" });
    expect(rows.filter((r) => r.dimensionKey === "")).toHaveLength(1);
    expect(rows.find((r) => r.dimensionKey === "")?.value).toBe(99);
  });

  it("dentro de una misma carga, la última fila con la misma clave gana", async () => {
    const { espacio, web, trabajador } = await webConModulo();
    await trabajador.metrics.upsertMany([fila(web.id, 1), fila(web.id, 2)]);
    const { rows } = await espacio.metrics.query({ siteId: web.id, module: "seo" });
    expect(rows.map((r) => r.value)).toEqual([2]);
  });

  it("con el módulo apagado no se escribe y la lectura lo indica en vez de devolver ceros", async () => {
    const espacio = await createWorkspace();
    const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });
    const trabajador = forWorkspace(workerDb(), espacio.workspaceId);
    expect(await trabajador.metrics.upsertMany([fila(web.id, 5)])).toEqual({ written: 0, skipped: 1 });
    expect(await espacio.metrics.query({ siteId: web.id, module: "seo" })).toEqual({ moduleActive: false, rows: [], nextCursor: null });
  });

  it("al apagar el módulo, las métricas ya cargadas dejan de leerse", async () => {
    const { espacio, web, trabajador } = await webConModulo();
    await trabajador.metrics.upsertMany([fila(web.id, 5)]);
    expect((await espacio.metrics.query({ siteId: web.id, module: "seo" })).rows).toHaveLength(1);
    await espacio.modules.setForSite(web.id, "seo", false);
    expect(await espacio.metrics.query({ siteId: web.id, module: "seo" })).toEqual({ moduleActive: false, rows: [], nextCursor: null });
  });

  it("no devuelve métricas de otro espacio aunque se conozca el identificador de la web", async () => {
    const { web, trabajador } = await webConModulo();
    await trabajador.metrics.upsertMany([fila(web.id, 5)]);
    const intruso = await createWorkspace();
    await intruso.modules.setForWorkspace("seo", true);
    await intruso.modules.setForSite(web.id, "seo", true).catch(() => undefined);
    expect(await intruso.metrics.query({ siteId: web.id, module: "seo" })).toMatchObject({ rows: [] });
  });

  it("la base de datos rechaza métricas cuyo espacio no coincide con el de la web", async () => {
    const { web } = await webConModulo();
    const otro = await createWorkspace();
    await expectPgError(
      ownerDb().insert(metricDaily).values({
        workspaceId: otro.workspaceId,
        siteId: web.id,
        module: "seo",
        source: "search_console",
        metric: "clicks",
        date: "2026-11-30",
        value: 1,
      }),
      "23503",
      "metric_daily_site_fk",
    );
  });

  it("valida las filas antes de escribir", async () => {
    const { web, trabajador } = await webConModulo();
    await expect(trabajador.metrics.upsertMany([fila(web.id, Number.NaN)])).rejects.toBeInstanceOf(ZodError);
    await expect(trabajador.metrics.upsertMany([fila(web.id, 1, { date: "30/11/2026" })])).rejects.toBeInstanceOf(ZodError);
    await expect(trabajador.metrics.upsertMany([fila(web.id, 1, { module: "otro" })])).rejects.toBeInstanceOf(ZodError);
  });
});
