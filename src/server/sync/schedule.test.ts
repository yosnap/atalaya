import { eq } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { describe, expect, it } from "vitest";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { syncHourSchema } from "../../shared/sync-schema";
import { PGBOSS_SCHEMA } from "../db/migrate";
import { closeDatabasesAfterAll, expectPgError, ownerDb } from "../db/test/helpers";
import { workspaceSetting } from "../db/schema/analytics";
import { startWorker } from "../worker/main";
import { buildJobContext, seedSpaceWithSite } from "../worker/test/helpers";
import { cronOfHour, madridInstant, planDailyRead, reconcileSchedules, scheduleKey } from "./schedule";

closeDatabasesAfterAll();

describe("hora de lectura", () => {
  it("rechaza las 02:00 a 02:59 y el formato inválido, y acepta el resto", () => {
    for (const mala of ["02:00", "02:30", "02:59", "4:00", "24:00", "04:60", ""]) expect(syncHourSchema.safeParse(mala).success, mala).toBe(false);
    for (const buena of ["00:00", "01:59", "03:00", "04:00", "23:59"]) expect(syncHourSchema.safeParse(buena).success, buena).toBe(true);
  });

  it("el repositorio y la base de datos rechazan las 02:30", async () => {
    const s = await seedSpaceWithSite();
    await expect(s.data.settings.setSyncHourMadrid("02:30")).rejects.toThrow();
    expect((await s.data.settings.setSyncHourMadrid("05:15")).syncHourMadrid).toBe("05:15");
    await expectPgError(ownerDb().update(workspaceSetting).set({ syncHourMadrid: "02:30" }).where(eq(workspaceSetting.workspaceId, s.workspaceId)), "23514", "workspace_setting_sync_hour_ck");
  });

  it("convierte la hora a cron", () => {
    expect(cronOfHour("04:00")).toBe("0 4 * * *");
    expect(cronOfHour("13:05")).toBe("5 13 * * *");
  });
});

describe("cambio de hora de la UE", () => {
  it("las 04:00 de Madrid caen en la hora UTC correcta el 28/03/2027 y el 31/10/2027", () => {
    expect(madridInstant("2027-03-27", "04:00").toISOString()).toBe("2027-03-27T03:00:00.000Z"); // CET
    expect(madridInstant("2027-03-28", "04:00").toISOString()).toBe("2027-03-28T02:00:00.000Z"); // CEST tras el salto
    expect(madridInstant("2027-10-30", "04:00").toISOString()).toBe("2027-10-30T02:00:00.000Z"); // CEST
    expect(madridInstant("2027-10-31", "04:00").toISOString()).toBe("2027-10-31T03:00:00.000Z"); // CET tras el retroceso
  });
});

describe("rango de la lectura diaria", () => {
  const ahora = new Date("2026-12-10T10:00:00Z");
  it("relee 3 días en GA4 y 4 en Search Console terminando en el día esperado", () => {
    expect(planDailyRead("ga4", "ga4:UTC", ahora)).toMatchObject({ kind: "diaria", rangeFrom: "2026-12-07", rangeTo: "2026-12-09" });
    expect(planDailyRead("search_console", "gsc:PT", ahora)).toMatchObject({ kind: "diaria", rangeFrom: "2026-12-04", rangeTo: "2026-12-07" });
  });
  it("Cloudflare un día y Clarity una foto; GTM no se lee a diario", () => {
    expect(planDailyRead("cloudflare", "cf:UTC", ahora)).toMatchObject({ rangeFrom: "2026-12-09", rangeTo: "2026-12-09" });
    expect(planDailyRead("clarity", "clarity:UTC", ahora)).toMatchObject({ kind: "foto", rangeFrom: "2026-12-09", rangeTo: "2026-12-09" });
    expect(planDailyRead("gtm", null, ahora)).toBeUndefined();
  });
});

describe("horarios en pg-boss", () => {
  const cliente = () => new PgBoss({ connectionString: ENTORNO_DE_PRUEBA.DATABASE_WORKER_URL, schema: PGBOSS_SCHEMA, migrate: false, supervise: false, schedule: false });
  const propios = async (boss: PgBoss, ws: string) => (await boss.getSchedules()).filter((h) => h.key === scheduleKey(ws));

  it("crea, cambia sin duplicar y retira, con la zona de Madrid", async () => {
    const boss = cliente();
    await boss.start();
    const ws = `espacio-prueba-${Date.now()}`;
    try {
      expect(await reconcileSchedules(boss, [{ workspaceId: ws, syncHourMadrid: "04:00" }])).toMatchObject({ creados: 1, cambiados: 0 });
      let h = await propios(boss, ws);
      expect(h).toHaveLength(1);
      expect(h[0]).toMatchObject({ cron: "0 4 * * *", timezone: "Europe/Madrid" });

      expect(await reconcileSchedules(boss, [{ workspaceId: ws, syncHourMadrid: "04:00" }])).toMatchObject({ creados: 0, cambiados: 0, retirados: 0 });

      expect(await reconcileSchedules(boss, [{ workspaceId: ws, syncHourMadrid: "05:30" }])).toMatchObject({ creados: 0, cambiados: 1 });
      h = await propios(boss, ws);
      expect(h).toHaveLength(1);
      expect(h[0]?.cron).toBe("30 5 * * *");

      await reconcileSchedules(boss, []);
      expect(await propios(boss, ws)).toHaveLength(0);
    } finally {
      await reconcileSchedules(boss, []).catch(() => undefined);
      await boss.stop();
    }
  }, 60_000);

  it("el trabajador programa cada espacio con webs según su hora y aplica un cambio tras una solicitud de reprogramar", async () => {
    const s = await seedSpaceWithSite();
    await s.data.settings.setSyncHourMadrid("06:10");
    const { contexto } = buildJobContext();
    const trabajador = await startWorker(contexto);
    try {
      let h = await propios(trabajador.boss, s.workspaceId);
      expect(h).toHaveLength(1);
      expect(h[0]).toMatchObject({ cron: "10 6 * * *", timezone: "Europe/Madrid" });

      await s.data.settings.setSyncHourMadrid("07:20");
      await s.data.syncRequests.create({ siteId: s.site.id, source: "ga4", kind: "reprogramar" });
      const { syncSchedules } = await import("./schedule");
      await syncSchedules(trabajador.boss, contexto.db, contexto.logger);
      h = await propios(trabajador.boss, s.workspaceId);
      expect(h).toHaveLength(1);
      expect(h[0]?.cron).toBe("20 7 * * *");
      expect(await s.data.syncRequests.listPending()).toHaveLength(0);
    } finally {
      await reconcileSchedules(trabajador.boss, []).catch(() => undefined);
      await trabajador.stop();
    }
  }, 60_000);
});
