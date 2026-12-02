import { spawn } from "node:child_process";
import { PgBoss } from "pg-boss";
import { beforeAll, describe, expect, it } from "vitest";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { buildScripts, builtScript, RAIZ } from "../cli/test/built-scripts";
import { PGBOSS_SCHEMA } from "../db/migrate";
import { closeDatabasesAfterAll, createWorkspace, withScratchDatabase } from "../db/test/helpers";
import { enqueueJob, QueueSchemaMissingError, startAndVerify } from "./queue-client";
import { comprobacionJob, comprobarWebJob } from "./jobs";
import { startWorker } from "./main";
import { buildJobContext, waitFor } from "./test/helpers";

closeDatabasesAfterAll();

const clienteDeCola = () =>
  new PgBoss({ connectionString: ENTORNO_DE_PRUEBA.DATABASE_WORKER_URL, schema: PGBOSS_SCHEMA, migrate: false, supervise: false, schedule: false });

describe("encolado", () => {
  it("rechaza al encolar una carga sin espacio o inválida", async () => {
    const boss = clienteDeCola();
    await startAndVerify(boss);
    try {
      await expect(enqueueJob(boss, comprobacionJob, {})).rejects.toThrow();
      await expect(enqueueJob(boss, comprobarWebJob, { workspaceId: "e", siteId: "x" })).rejects.toThrow();
    } finally {
      await boss.stop();
    }
  });
});

describe("trabajador en el mismo proceso", () => {
  it("el mantenimiento de pg-boss funciona con el rol sin DDL", async () => {
    const boss = clienteDeCola();
    const errores: unknown[] = [];
    boss.on("error", (e) => errores.push(e));
    await startAndVerify(boss);
    try {
      await boss.supervise();
    } finally {
      await boss.stop();
    }
    expect(errores).toEqual([]);
  });

  it("arranca con el rol sin DDL, procesa un trabajo y se para limpio", async () => {
    const { contexto, lineas } = buildJobContext();
    const espacio = await createWorkspace();
    const trabajador = await startWorker(contexto);
    try {
      const id = await enqueueJob(trabajador.boss, comprobacionJob, { workspaceId: espacio.workspaceId });
      expect(id).toBeTruthy();
      await waitFor(() => lineas.some((l) => l.includes("trabajo.comprobacion") && l.includes(espacio.workspaceId)));
    } finally {
      await trabajador.stop();
    }
    expect(lineas.some((l) => l.includes("trabajador.parado"))).toBe(true);
  }, 40_000);

  it("no arranca si falta el esquema de pg-boss", async () => {
    const sinEsquema = new PgBoss({
      connectionString: ENTORNO_DE_PRUEBA.DATABASE_WORKER_URL,
      schema: "pgboss_inexistente",
      migrate: false,
      supervise: false,
      schedule: false,
    });
    await expect(startAndVerify(sinEsquema)).rejects.toBeInstanceOf(QueueSchemaMissingError);
    await expect(startAndVerify(sinEsquema)).rejects.toThrow(/bun run db:migrate/);
    await sinEsquema.stop().catch(() => undefined);
  });
});

function lanzarTrabajador(entorno: Record<string, string>) {
  const salida: string[] = [];
  const hijo = spawn("node", [builtScript("worker")], { cwd: RAIZ, env: { ...process.env, ...entorno, LOG_LEVEL: "info" } });
  hijo.stdout.on("data", (b: Buffer) => salida.push(b.toString()));
  hijo.stderr.on("data", (b: Buffer) => salida.push(b.toString()));
  const termina = new Promise<number | null>((r) => hijo.on("exit", (codigo) => r(codigo)));
  return { hijo, salida, termina, texto: () => salida.join("") };
}

describe("proceso trabajador real", () => {
  beforeAll(buildScripts);

  it("arranca, procesa el trabajo de comprobación y sale con código 0 al recibir SIGTERM", async () => {
    const espacio = await createWorkspace();
    const proceso = lanzarTrabajador({});
    const cliente = clienteDeCola();
    try {
      await waitFor(() => proceso.texto().includes("trabajador.arrancado"), 30_000);
      await startAndVerify(cliente);
      await enqueueJob(cliente, comprobacionJob, { workspaceId: espacio.workspaceId });
      await waitFor(() => proceso.texto().includes("trabajo.comprobacion"), 30_000);
      proceso.hijo.kill("SIGTERM");
      expect(await proceso.termina).toBe(0);
      expect(proceso.texto()).toContain("trabajador.parado");
    } finally {
      await cliente.stop().catch(() => undefined);
      proceso.hijo.kill("SIGKILL");
    }
  }, 90_000);

  it("sin el esquema de pg-boss el proceso no arranca y lo explica", async () => {
    const vacia = "atalaya_test_sin_pgboss";
    await withScratchDatabase(vacia, async () => {
      const proceso = lanzarTrabajador({ DATABASE_WORKER_URL: ENTORNO_DE_PRUEBA.DATABASE_WORKER_URL.replace("/atalaya_test", `/${vacia}`) });
      expect(await proceso.termina).toBe(1);
      expect(proceso.texto()).toContain("bun run db:migrate");
    });
  }, 60_000);
});

describe("recogida de solicitudes en el trabajador", () => {
  it("queda programada cada minuto sin duplicarse al reiniciar y no deja trabajadores en marcha", async () => {
    const { contexto } = buildJobContext();
    for (let i = 0; i < 2; i++) {
      const trabajador = await startWorker(contexto);
      try {
        const horarios = (await trabajador.boss.getSchedules()).filter((h) => h.name === "recoger-solicitudes");
        expect(horarios).toHaveLength(1);
        expect(horarios[0]?.cron).toBe("* * * * *");
      } finally {
        await trabajador.stop();
      }
    }
  }, 60_000);
});
