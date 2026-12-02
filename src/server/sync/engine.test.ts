import { and, eq } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { describe, expect, it } from "vitest";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { splitRange } from "../../shared/sync-schema";
import { AuthExpiredError, TransientError, type SourceReader } from "../connectors/source-reader";
import { forWorkspace } from "../db";
import { PGBOSS_SCHEMA } from "../db/migrate";
import { metricDaily } from "../db/schema/core";
import { closeDatabasesAfterAll, expectPgError, ownerDb, webDb, workerDb } from "../db/test/helpers";
import { comprobarEtiquetasJob, processJob, syncFuenteJob, type JobContext } from "../worker/jobs";
import { enqueueJob, startAndVerify } from "../worker/queue-client";
import { buildJobContext, seedSpaceWithSite } from "../worker/test/helpers";
import { collectSyncRequests, requeueStaleBlocks } from "./collect";
import { withSourceLock } from "./engine";

closeDatabasesAfterAll();

type Dia = (dia: string) => { metric: string; dimensionValue?: string; value: number }[];

/** Lector de prueba: devuelve lo que diga `porDia` y cuenta las lecturas. */
function lector(source: string, porDia: Dia, fallo?: (dia: string) => Error | undefined) {
  const llamadas: string[] = [];
  const lectorFalso: SourceReader<never> = {
    source,
    module: "analiticas",
    async readDay(alcance, dia) {
      llamadas.push(dia);
      const error = fallo?.(dia);
      if (error) throw error;
      return porDia(dia).map((f) => ({ siteId: alcance.siteId, module: "analiticas" as const, source, metric: f.metric, dimensionKey: "pagina", dimensionValue: f.dimensionValue ?? "", date: dia, value: f.value }));
    },
  };
  return { lector: lectorFalso, llamadas };
}

async function preparar(source = "ga4", opciones: { activo?: boolean } = {}) {
  const s = await seedSpaceWithSite();
  if (opciones.activo !== false) {
    await s.data.modules.setForWorkspace("analiticas", true);
    await s.data.modules.setForSite(s.site.id, "analiticas", true);
  }
  const conexion = await s.data.connections.create({ siteId: s.site.id, source, credentials: "token-de-prueba" });
  await s.data.connections.setStatus(conexion.id, "active");
  return { ...s, conexion };
}

function contextoCon(lectores: SourceReader<never>[]): ReturnType<typeof buildJobContext> {
  const base = buildJobContext();
  const readers = new Map(lectores.map((l) => [l.source, l]));
  return { ...base, contexto: { ...base.contexto, readers } as JobContext };
}

async function cargaDe(s: Awaited<ReturnType<typeof preparar>>, source: string, from: string, to: string, kind: "diaria" | "relleno" = "diaria") {
  const registro = await workerData(s).syncJobs.create({ siteId: s.site.id, source: source as "ga4", kind, rangeFrom: from, rangeTo: to });
  return { workspaceId: s.workspaceId, siteId: s.site.id, source: source as "ga4", kind, rangeFrom: from, rangeTo: to, syncJobId: registro.id };
}

const workerData = (s: { workspaceId: string }) => forWorkspace(workerDb(), s.workspaceId);

const filasDe = (s: { workspaceId: string; site: { id: string } }, source: string) =>
  ownerDb().select().from(metricDaily).where(and(eq(metricDaily.workspaceId, s.workspaceId), eq(metricDaily.siteId, s.site.id), eq(metricDaily.source, source)));

describe("lectura de una fuente", () => {
  it("es idempotente: leer dos veces el mismo bloque deja las mismas filas", async () => {
    const s = await preparar();
    const { lector: l } = lector("ga4", () => [{ metric: "sesiones", value: 10 }]);
    const { contexto } = contextoCon([l]);
    const carga = await cargaDe(s, "ga4", "2026-11-01", "2026-11-02");
    expect(await processJob(syncFuenteJob, carga, contexto)).toBe("procesado");
    const primera = (await filasDe(s, "ga4")).map((f) => [f.date, f.metric, f.value]);
    // Se reabre el registro (como un reintento tras un corte) y se vuelve a leer.
    await ownerDb().execute(`update sync_job set status = 'pendiente' where id = '${carga.syncJobId}'`);
    await processJob(syncFuenteJob, carga, contexto);
    expect((await filasDe(s, "ga4")).map((f) => [f.date, f.metric, f.value])).toEqual(primera);
    expect(primera).toHaveLength(2);
    expect((await workerData(s).syncJobs.get(carga.syncJobId))?.status).toBe("completado");
  });

  it("un bloque ya completado no vuelve a leer", async () => {
    const s = await preparar();
    const { lector: l, llamadas } = lector("ga4", () => [{ metric: "sesiones", value: 1 }]);
    const { contexto } = contextoCon([l]);
    const carga = await cargaDe(s, "ga4", "2026-11-01", "2026-11-01");
    await processJob(syncFuenteJob, carga, contexto);
    await processJob(syncFuenteJob, carga, contexto);
    expect(llamadas).toEqual(["2026-11-01"]);
  });

  it("dos lecturas con top-N distinto dejan solo el conjunto de la segunda", async () => {
    const s = await preparar();
    let ronda = 0;
    const { lector: l } = lector("ga4", () =>
      ronda === 0
        ? [{ metric: "vistas", dimensionValue: "/a", value: 5 }, { metric: "vistas", dimensionValue: "/b", value: 3 }, { metric: "vistas", dimensionValue: "(otros)", value: 1 }]
        : [{ metric: "vistas", dimensionValue: "/a", value: 6 }, { metric: "vistas", dimensionValue: "(otros)", value: 3 }],
    );
    const { contexto } = contextoCon([l]);
    const uno = await cargaDe(s, "ga4", "2026-11-03", "2026-11-03");
    await processJob(syncFuenteJob, uno, contexto);
    ronda = 1;
    const dos = await cargaDe(s, "ga4", "2026-11-03", "2026-11-03");
    await processJob(syncFuenteJob, dos, contexto);
    const filas = await filasDe(s, "ga4");
    expect(filas.map((f) => f.dimensionValue).sort()).toEqual(["(otros)", "/a"]);
    expect(filas.reduce((t, f) => t + f.value, 0)).toBe(9);
  });

  it("una relectura dentro de la ventana de la diaria no se descarta: su clave es distinta", () => {
    const base = { workspaceId: "e", siteId: crypto.randomUUID(), source: "ga4" as const, syncJobId: crypto.randomUUID() };
    const diaria = syncFuenteJob.dedupeKey({ ...base, kind: "diaria", rangeFrom: "2026-11-05", rangeTo: "2026-11-05" });
    const relectura = syncFuenteJob.dedupeKey({ ...base, kind: "diaria", rangeFrom: "2026-11-03", rangeTo: "2026-11-05" });
    const relleno = syncFuenteJob.dedupeKey({ ...base, kind: "relleno", rangeFrom: "2026-11-05", rangeTo: "2026-11-05" });
    expect(new Set([diaria, relectura, relleno]).size).toBe(3);
  });

  it("la diaria caduca a los 900 s y un bloque de relleno a los 1800 s", () => {
    const c = { workspaceId: "e", siteId: crypto.randomUUID(), source: "ga4" as const, syncJobId: crypto.randomUUID(), rangeFrom: "2026-11-01", rangeTo: "2026-11-05" };
    expect(syncFuenteJob.options?.({ ...c, kind: "diaria" })).toEqual({ expireInSeconds: 900 });
    expect(syncFuenteJob.options?.({ ...c, kind: "relleno" })).toEqual({ expireInSeconds: 1800 });
  });

  it("una fuente que falla no cancela a las demás", async () => {
    const s = await preparar("ga4");
    const cf = await s.data.connections.create({ siteId: s.site.id, source: "cloudflare", credentials: "t" });
    await s.data.connections.setStatus(cf.id, "active");
    const roto = lector("ga4", () => [], () => new TransientError("caído", 503));
    const sano = lector("cloudflare", () => [{ metric: "peticiones", value: 7 }]);
    const { contexto } = contextoCon([roto.lector, sano.lector]);
    const cargaRota = await cargaDe(s, "ga4", "2026-11-01", "2026-11-01");
    const cargaSana = await cargaDe(s, "cloudflare", "2026-11-01", "2026-11-01");
    await expect(processJob(syncFuenteJob, cargaRota, contexto)).rejects.toThrow("caído");
    expect(await processJob(syncFuenteJob, cargaSana, contexto)).toBe("procesado");
    expect((await workerData(s).syncJobs.get(cargaRota.syncJobId))?.status).toBe("error");
    expect((await workerData(s).syncJobs.get(cargaRota.syncJobId))?.errorCode).toBe("transitorio");
    expect((await workerData(s).syncJobs.get(cargaSana.syncJobId))?.status).toBe("completado");
    expect((await filasDe(s, "cloudflare")).length).toBe(1);
  });

  it("un fallo de autorización pone la conexión en error y no se reintenta; uno pasajero no la toca", async () => {
    const s = await preparar();
    const auth = lector("ga4", () => [], () => new AuthExpiredError("caducada", 401));
    const { contexto, lineas } = contextoCon([auth.lector]);
    const carga = await cargaDe(s, "ga4", "2026-11-01", "2026-11-01");
    expect(await processJob(syncFuenteJob, carga, contexto)).toBe("procesado");
    const conexion = await s.data.connections.get(s.conexion.id);
    expect(conexion?.status).toBe("error");
    expect(conexion?.lastErrorCode).toBe("auth_expirada");
    expect(lineas.some((l) => l.includes("no se reintenta"))).toBe(true);

    const t = await preparar();
    const transitorio = lector("ga4", () => [], () => new TransientError("x", 500));
    const ctx2 = contextoCon([transitorio.lector]);
    const c2 = await cargaDe(t, "ga4", "2026-11-01", "2026-11-01");
    await expect(processJob(syncFuenteJob, c2, ctx2.contexto)).rejects.toThrow();
    expect((await t.data.connections.get(t.conexion.id))?.status).toBe("active");
    expect((await t.data.connections.get(t.conexion.id))?.lastErrorCode).toBe("transitorio");
  });

  it("el error guardado en el registro va redactado y sin saltos de línea", async () => {
    const s = await preparar();
    const filtrador = lector("ga4", () => [], () => new TransientError("fallo con Bearer abcdef123456.zz\nsegunda línea", 500));
    const { contexto } = contextoCon([filtrador.lector]);
    const carga = await cargaDe(s, "ga4", "2026-11-01", "2026-11-01");
    await expect(processJob(syncFuenteJob, carga, contexto)).rejects.toThrow();
    const detalle = (await workerData(s).syncJobs.get(carga.syncJobId))?.errorDetail ?? "";
    expect(detalle).not.toContain("abcdef123456");
    expect(detalle).not.toContain("\n");
  });

  it("con el módulo apagado y el trabajo ya encolado no sale a la red y queda anotado", async () => {
    const s = await preparar("ga4", { activo: false });
    const { lector: l, llamadas } = lector("ga4", () => [{ metric: "m", value: 1 }]);
    const { contexto } = contextoCon([l]);
    const carga = await cargaDe(s, "ga4", "2026-11-01", "2026-11-01");
    expect(await processJob(syncFuenteJob, carga, contexto)).toBe("modulo-apagado");
    expect(llamadas).toEqual([]);
    expect((await workerData(s).syncJobs.get(carga.syncJobId))?.errorCode).toBe("descartado_modulo_apagado");
  });

  it("si el módulo se apaga a mitad de un bloque, no se hace la siguiente petición", async () => {
    const s = await preparar();
    const { lector: l, llamadas } = lector("ga4", () => [{ metric: "m", value: 1 }]);
    const apagaTrasPrimera: SourceReader<never> = {
      ...l,
      async readDay(alcance, dia) {
        const filas = await l.readDay(alcance, dia);
        await s.data.modules.setForSite(s.site.id, "analiticas", false);
        return filas;
      },
    };
    const { contexto: base } = contextoCon([apagaTrasPrimera]);
    const evaluaciones: unknown[] = [];
    const contexto: JobContext = { ...base, enqueueEvaluation: async (e) => void evaluaciones.push(e) };
    const carga = await cargaDe(s, "ga4", "2026-11-01", "2026-11-03");
    await processJob(syncFuenteJob, carga, contexto);
    expect(llamadas).toEqual(["2026-11-01"]);
    // Con el módulo apagado no hay nada que evaluar: no se encola ninguna evaluación de alertas.
    expect(evaluaciones).toEqual([]);
    expect((await workerData(s).syncJobs.get(carga.syncJobId))?.errorCode).toBe("modulo_apagado");
  });

  it("desconectar la cuenta o la conexión corta los trabajos ya encolados", async () => {
    const s = await preparar();
    const cuenta = await s.data.providerAccounts.create({ provider: "google", label: "Cuenta" });
    await s.data.providerAccounts.setStatus(cuenta.id, "activa");
    const vinculada = await s.data.connections.create({ siteId: s.site.id, source: "search_console", providerAccountId: cuenta.id, credentials: "t" });
    await s.data.connections.setStatus(vinculada.id, "active");
    const { lector: l, llamadas } = lector("search_console", () => [{ metric: "clics", value: 1 }]);
    const { contexto } = contextoCon([l]);
    const carga = await cargaDe(s, "search_console", "2026-11-01", "2026-11-01");
    await s.data.providerAccounts.setStatus(cuenta.id, "revocada");
    await processJob(syncFuenteJob, carga, contexto);
    expect(llamadas).toEqual([]);
    expect((await workerData(s).syncJobs.get(carga.syncJobId))?.errorCode).toBe("cuenta_desconectada");

    await s.data.providerAccounts.setStatus(cuenta.id, "activa");
    await s.data.connections.setStatus(vinculada.id, "revoked");
    const otra = await cargaDe(s, "search_console", "2026-11-02", "2026-11-02");
    await processJob(syncFuenteJob, otra, contexto);
    expect(llamadas).toEqual([]);
    expect((await workerData(s).syncJobs.get(otra.syncJobId))?.errorCode).toBe("conexion_desconectada");
  });

  it("sin lector registrado la fuente se anota y no falla", async () => {
    const s = await preparar();
    const { contexto } = contextoCon([]);
    const carga = await cargaDe(s, "ga4", "2026-11-01", "2026-11-01");
    expect(await processJob(syncFuenteJob, carga, contexto)).toBe("procesado");
    const registro = await workerData(s).syncJobs.get(carga.syncJobId);
    expect(registro).toMatchObject({ status: "error", errorCode: "sin_lector" });
  });
});

/** Promesa que se resuelve desde fuera: sincroniza las pruebas sin depender de tiempos. */
function diferida() {
  let resolver!: () => void;
  const promesa = new Promise<void>((r) => (resolver = r));
  return { promesa, resolver };
}

/** Espera, consultando `pg_locks`, a que haya `n` bloqueos consultivos esperando a que otro los suelte. */
async function esperarBloqueosEnEspera(n: number): Promise<void> {
  const limite = Date.now() + 10_000;
  for (;;) {
    const r = await ownerDb().execute("select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted");
    if (((r.rows[0] as { n: number }).n ?? 0) >= n) return;
    if (Date.now() > limite) throw new Error("El segundo trabajo no llegó a quedar bloqueado.");
    await new Promise((resolver) => setImmediate(resolver));
  }
}

describe("bloqueo por web y fuente", () => {
  it("dos trabajos de la misma web y fuente se ejecutan uno tras otro", async () => {
    const db = workerDb();
    const orden: string[] = [];
    const entrado = diferida();
    const soltar = diferida();
    const uno = withSourceLock(db, "clave-a", async () => {
      orden.push("a-entra");
      entrado.resolver();
      await soltar.promesa;
      orden.push("a-sale");
    });
    // El primero ya tiene el bloqueo cuando se lanza el segundo.
    await entrado.promesa;
    const dos = withSourceLock(db, "clave-a", async () => {
      orden.push("b-entra");
      orden.push("b-sale");
    });
    // El segundo está de verdad esperando el bloqueo en la base de datos, no solo "pasado un rato".
    await esperarBloqueosEnEspera(1);
    expect(orden).toEqual(["a-entra"]);
    soltar.resolver();
    await Promise.all([uno, dos]);
    expect(orden).toEqual(["a-entra", "a-sale", "b-entra", "b-sale"]);
  });

  it("claves distintas no se bloquean entre sí", async () => {
    const db = workerDb();
    const orden: string[] = [];
    const entrado = diferida();
    const soltar = diferida();
    const uno = withSourceLock(db, "clave-x", async () => {
      entrado.resolver();
      await soltar.promesa;
      orden.push("x");
    });
    await entrado.promesa;
    await withSourceLock(db, "clave-y", async () => void orden.push("y"));
    soltar.resolver();
    await uno;
    expect(orden).toEqual(["y", "x"]);
  });
});

describe("relleno y recogida de solicitudes", () => {
  it("el relleno de 30 días se parte en bloques de 5 días consecutivos", () => {
    const bloques = splitRange("2026-11-01", "2026-11-30");
    expect(bloques).toHaveLength(6);
    expect(bloques[0]).toEqual({ from: "2026-11-01", to: "2026-11-05" });
    expect(bloques[5]).toEqual({ from: "2026-11-26", to: "2026-11-30" });
  });

  it("la web inserta una solicitud con su rol, sin acceso a pg-boss, y el trabajador la recoge una sola vez", async () => {
    const s = await preparar();
    await expectPgError(webDb().execute(`select count(*) from ${PGBOSS_SCHEMA}.job`), "42501");
    const solicitud = await s.data.syncRequests.create({ siteId: s.site.id, source: "ga4", kind: "relleno", range: { rangeFrom: "2026-11-01", rangeTo: "2026-11-30" } });
    const { contexto } = contextoCon([lector("ga4", () => []).lector]);
    const encoladas: { syncJobId: string; rangeFrom: string; rangeTo: string; kind: string }[] = [];
    const encolar = async (c: (typeof encoladas)[number]) => void encoladas.push(c);
    const resultado = await collectSyncRequests(contexto, encolar as never);
    expect(resultado.fallidas).toBe(0);
    expect(encoladas.filter((e) => e.kind === "relleno")).toHaveLength(6);
    expect((await s.data.syncRequests.listPending()).find((p) => p.id === solicitud.id)).toBeUndefined();
    const previas = encoladas.length;
    await collectSyncRequests(contexto, encolar as never);
    expect(encoladas.length).toBe(previas);
    expect((await s.data.syncJobs.list({ siteId: s.site.id })).filter((j) => j.kind === "relleno")).toHaveLength(6);
  });

  it("un reinicio retoma el bloque pendiente y no repite los completados", async () => {
    const s = await preparar();
    const completado = await cargaDe(s, "ga4", "2026-11-01", "2026-11-05", "relleno");
    const pendiente = await cargaDe(s, "ga4", "2026-11-06", "2026-11-10", "relleno");
    await workerData(s).syncJobs.markStarted(completado.syncJobId);
    await workerData(s).syncJobs.markCompleted(completado.syncJobId, 1);
    await ownerDb().execute(`update sync_job set created_at = now() - interval '2 hours' where id = '${pendiente.syncJobId}'`);
    const { contexto } = contextoCon([]);
    const encoladas: string[] = [];
    await requeueStaleBlocks(contexto, async (c) => void encoladas.push(c.syncJobId));
    expect(encoladas).toContain(pendiente.syncJobId);
    expect(encoladas).not.toContain(completado.syncJobId);
  });

  it("una solicitud de demanda sin rango lee el último día completo", async () => {
    const s = await preparar();
    await s.data.syncRequests.create({ siteId: s.site.id, source: "ga4", kind: "demanda" });
    const { contexto } = contextoCon([]);
    await collectSyncRequests(contexto, async () => undefined, new Date("2026-11-20T12:00:00Z"));
    const [job] = await s.data.syncJobs.list({ siteId: s.site.id });
    expect(job).toMatchObject({ kind: "diaria", rangeFrom: "2026-11-19", rangeTo: "2026-11-19" });
  });

  it("el último día completo se calcula en Europe/Madrid cuando la web no tiene base de día", async () => {
    // 00:30 del 15 de julio en Madrid son las 22:30 del 14 en UTC: ayer es el 14, no el 13.
    const s = await preparar();
    await s.data.syncRequests.create({ siteId: s.site.id, source: "ga4", kind: "demanda" });
    const { contexto } = contextoCon([]);
    await collectSyncRequests(contexto, async () => undefined, new Date("2026-07-14T22:30:00Z"));
    const [job] = await s.data.syncJobs.list({ siteId: s.site.id });
    expect(job).toMatchObject({ rangeFrom: "2026-07-14", rangeTo: "2026-07-14" });
  });

  it("el último día completo se calcula en la zona de la conexión de la web", async () => {
    const s = await seedSpaceWithSite();
    await s.data.modules.setForWorkspace("analiticas", true);
    await s.data.modules.setForSite(s.site.id, "analiticas", true);
    const conexion = await s.data.connections.create({ siteId: s.site.id, source: "ga4", credentials: "t", dayBasis: "ga4:Pacific/Auckland" });
    await s.data.connections.setStatus(conexion.id, "active");
    await s.data.syncRequests.create({ siteId: s.site.id, source: "ga4", kind: "demanda" });
    const { contexto } = contextoCon([]);
    // En Auckland ya es 15 de julio a las 00:00; en Madrid todavía es 14 a las 14:00.
    await collectSyncRequests(contexto, async () => undefined, new Date("2026-07-14T12:00:00Z"));
    const [job] = await s.data.syncJobs.list({ siteId: s.site.id });
    expect(job).toMatchObject({ rangeFrom: "2026-07-14", rangeTo: "2026-07-14" });
  });

  it("un fallo a mitad de un relleno no deja bloques sueltos: la solicitud vuelve entera y no se duplica", async () => {
    const s = await preparar();
    const sufijo = s.site.id.replaceAll("-", "");
    const nombre = `atalaya_test_fallo_${sufijo}`;
    await s.data.syncRequests.create({ siteId: s.site.id, source: "ga4", kind: "relleno", range: { rangeFrom: "2026-11-01", rangeTo: "2026-11-30" } });
    // El cuarto bloque (empieza el 16) falla al insertarse, como un error transitorio de Postgres.
    await ownerDb().execute(
      `create function ${nombre}() returns trigger language plpgsql as $$ begin if new.site_id = '${s.site.id}' and new.range_from = '2026-11-16' then raise exception 'fallo simulado'; end if; return new; end $$`,
    );
    await ownerDb().execute(`create trigger ${nombre} before insert on sync_job for each row execute function ${nombre}()`);
    const { contexto } = contextoCon([]);
    const encoladas: { siteId: string }[] = [];
    const propias = () => encoladas.filter((c) => c.siteId === s.site.id);
    try {
      const fallida = await collectSyncRequests(contexto, async (c) => void encoladas.push(c as { siteId: string }));
      expect(fallida.fallidas).toBe(1);
      expect(propias()).toHaveLength(0);
      expect(await s.data.syncJobs.list({ siteId: s.site.id })).toHaveLength(0);
      expect(await s.data.syncRequests.listPending()).toHaveLength(1);
    } finally {
      await ownerDb().execute(`drop trigger if exists ${nombre} on sync_job`);
      await ownerDb().execute(`drop function if exists ${nombre}()`);
    }
    const buena = await collectSyncRequests(contexto, async (c) => void encoladas.push(c as { siteId: string }));
    expect(buena.fallidas).toBe(0);
    expect((await s.data.syncJobs.list({ siteId: s.site.id })).filter((j) => j.kind === "relleno")).toHaveLength(6);
    expect(propias()).toHaveLength(6);
  });

  it("una solicitud de comprobación de etiquetas se encola como tarea, sin rango, y se retoma si queda sin atender", async () => {
    const s = await preparar();
    await s.data.syncRequests.create({ siteId: s.site.id, source: "etiquetas", kind: "demanda" });
    const { contexto } = contextoCon([]);
    const encoladas: Record<string, unknown>[] = [];
    await collectSyncRequests(contexto, async (c) => void encoladas.push(c));
    const [job] = await s.data.syncJobs.list({ siteId: s.site.id });
    expect(encoladas).toContainEqual({ workspaceId: s.workspaceId, siteId: s.site.id, source: "etiquetas", syncJobId: job!.id });
    await ownerDb().execute(`update sync_job set created_at = now() - interval '2 hours' where id = '${job!.id}'`);
    const retomadas: Record<string, unknown>[] = [];
    await requeueStaleBlocks(contexto, async (c) => void retomadas.push(c));
    expect(retomadas).toContainEqual({ workspaceId: s.workspaceId, siteId: s.site.id, source: "etiquetas", syncJobId: job!.id });
  });
});

describe("cola real de pg-boss", () => {
  it("encola el trabajo en la cola real con el rol del trabajador", async () => {
    const boss = new PgBoss({ connectionString: ENTORNO_DE_PRUEBA.DATABASE_WORKER_URL, schema: PGBOSS_SCHEMA, migrate: false, supervise: false, schedule: false });
    await startAndVerify(boss);
    try {
      const s = await preparar();
      const carga = await cargaDe(s, "ga4", "2026-11-01", "2026-11-05", "relleno");
      const id = await enqueueJob(boss, syncFuenteJob, carga);
      expect(id).toBeTruthy();
      const tarea = await enqueueJob(boss, comprobarEtiquetasJob, { workspaceId: s.workspaceId, siteId: s.site.id, syncJobId: carga.syncJobId });
      expect(tarea).toBeTruthy();
      // Se consulta por id: `fetch` pasaría a activos todos los trabajos de la cola, también los ajenos.
      const trabajo = await boss.getJobById("sync-fuente", id as string);
      expect(trabajo).toMatchObject({ id });
    } finally {
      await boss.stop();
    }
  });
});
