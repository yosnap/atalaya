import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, expectPgError, workerDb } from "../db/test/helpers";
import { comprobacionJob, comprobarWebJob, JOBS, processJob } from "./jobs";
import { QUEUE_NAMES } from "./queues";
import { buildJobContext, seedSpaceWithSite } from "./test/helpers";

closeDatabasesAfterAll();

describe("cargas de los trabajos", () => {
  it("todo trabajo exige el espacio de trabajo en su carga", () => {
    for (const trabajo of JOBS) {
      expect(trabajo.schema.safeParse({}).success, trabajo.queue).toBe(false);
      expect(trabajo.schema.safeParse({ workspaceId: "  " }).success, trabajo.queue).toBe(false);
    }
  });

  it("rechaza campos desconocidos y una web que no es un identificador", () => {
    expect(comprobacionJob.schema.safeParse({ workspaceId: "e1", extra: 1 }).success).toBe(false);
    expect(comprobarWebJob.schema.safeParse({ workspaceId: "e1", siteId: "no-es-uuid" }).success).toBe(false);
  });

  it("una carga inválida se descarta y se registra sin ejecutar nada", async () => {
    const { contexto, lineas, salidas } = buildJobContext();
    expect(await processJob(comprobarWebJob, { siteId: crypto.randomUUID() }, contexto, "t1")).toBe("carga-invalida");
    expect(await processJob(comprobacionJob, "texto", contexto, "t2")).toBe("carga-invalida");
    expect(salidas).toHaveLength(0);
    expect(lineas.filter((l) => l.includes("trabajo.carga_invalida"))).toHaveLength(2);
  });
});

describe("ejecución con el rol del trabajador", () => {
  it("un trabajo de módulo apagado se descarta, se registra y no hace ninguna petición", async () => {
    const { contexto, lineas, salidas } = buildJobContext();
    const s = await seedSpaceWithSite();
    const carga = { workspaceId: s.workspaceId, siteId: s.site.id };
    expect(await processJob(comprobarWebJob, carga, contexto, "t3")).toBe("modulo-apagado");

    // Encendido solo en el espacio: la web sigue apagada.
    await s.data.modules.setForWorkspace("seo", true);
    expect(await processJob(comprobarWebJob, carga, contexto, "t4")).toBe("modulo-apagado");
    expect(salidas).toHaveLength(0);
    expect(lineas.filter((l) => l.includes("modulo-apagado"))).toHaveLength(2);
  });

  it("con el módulo encendido en espacio y web el trabajo sí hace su petición", async () => {
    const { contexto, salidas } = buildJobContext();
    const s = await seedSpaceWithSite();
    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForSite(s.site.id, "seo", true);
    expect(await processJob(comprobarWebJob, { workspaceId: s.workspaceId, siteId: s.site.id }, contexto)).toBe("procesado");
    expect(salidas).toEqual([{ url: `https://${s.site.domain}/`, method: "GET", maxBytes: 2 * 1024 * 1024 }]);
  });

  it("una web de otro espacio no se comprueba", async () => {
    const { contexto, salidas, lineas } = buildJobContext();
    const a = await seedSpaceWithSite();
    const b = await seedSpaceWithSite();
    for (const s of [a, b]) await s.data.modules.setForWorkspace("seo", true);
    await b.data.modules.setForSite(b.site.id, "seo", true);
    await processJob(comprobarWebJob, { workspaceId: a.workspaceId, siteId: b.site.id }, contexto);
    expect(salidas).toHaveLength(0);
    expect(lineas.some((l) => l.includes("trabajo.descartado"))).toBe(true);
  });

  it("la comprobación lee con el rol del trabajador y lo deja registrado", async () => {
    const { contexto, lineas } = buildJobContext();
    const s = await seedSpaceWithSite();
    expect(await processJob(comprobacionJob, { workspaceId: s.workspaceId }, contexto)).toBe("procesado");
    expect(lineas.some((l) => l.includes("trabajo.comprobacion") && l.includes(s.workspaceId))).toBe(true);
  });

  it("el rol del trabajador no puede crear ni alterar tablas y aun así funciona", async () => {
    await expectPgError(workerDb().execute(sql`create table prueba_trabajador (id int)`), "42501");
    await expectPgError(workerDb().execute(sql`alter table site add column prueba_trabajador int`), "42501");
    await expectPgError(workerDb().execute(sql`create table pgboss.prueba_trabajador (id int)`), "42501");
    const { contexto } = buildJobContext();
    const s = await seedSpaceWithSite();
    expect(await processJob(comprobacionJob, { workspaceId: s.workspaceId }, contexto)).toBe("procesado");
  });

  it("las colas de los trabajos existen tras la migración", () => {
    // La recogida de solicitudes y la lectura diaria se registran aparte en queue-client.
    // Las colas de informes se crean ya y sus trabajos se registran en JOBS al llegar cada manejador.
    const informesPendientes: string[] = [QUEUE_NAMES.informesPlanificar, QUEUE_NAMES.informeEnviar, QUEUE_NAMES.informesPurgar, QUEUE_NAMES.informePdf, QUEUE_NAMES.informeResumen];
    const aparte: string[] = [QUEUE_NAMES.recogerSolicitudes, QUEUE_NAMES.lecturaDiaria, ...informesPendientes.filter((cola) => !JOBS.some((t) => t.queue === cola))];
    const sinRecogida = Object.values(QUEUE_NAMES).filter((cola) => !aparte.includes(cola));
    expect(JOBS.map((t) => t.queue).sort()).toEqual(sinRecogida.sort());
  });
});
