import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { PERMISOS_TRABAJADOR, PERMISOS_WEB } from "./roles";
import { closeDatabasesAfterAll, createWorkspace, expectPgError, ownerDb, uniqueDomain, webDb, workerDb } from "./test/helpers";

closeDatabasesAfterAll();

describe("roles de base de datos", () => {
  it("toda tabla de public tiene entrada explícita en los permisos de la web", async () => {
    const { rows } = await ownerDb().execute(
      sql`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    const tablas = (rows as { table_name: string }[]).map((r) => r.table_name).sort();
    expect(Object.keys(PERMISOS_WEB).sort()).toEqual(tablas);
    for (const tabla of Object.keys(PERMISOS_TRABAJADOR)) expect(tablas).toContain(tabla);
  });

  it("ni la web ni el trabajador pueden crear ni alterar tablas", async () => {
    for (const db of [webDb(), workerDb()]) {
      // 42501 = permiso insuficiente; 42P01 no valdría: la tabla existe.
      await expectPgError(db.execute(sql`create table intruso (id int)`), "42501");
      await expectPgError(db.execute(sql`alter table site add column intruso int`), "42501");
      await expectPgError(db.execute(sql`drop table site`), "42501");
      await expectPgError(db.execute(sql`create schema intruso`), "42501");
    }
  });

  it("ni la web ni el trabajador son superusuarios ni pueden crear roles o bases", async () => {
    const { rows } = await ownerDb().execute(
      sql`select rolname, rolsuper, rolcreaterole, rolcreatedb from pg_roles where rolname in ('atalaya_test_web', 'atalaya_test_worker')`,
    );
    expect(rows).toHaveLength(2);
    for (const rol of rows as { rolsuper: boolean; rolcreaterole: boolean; rolcreatedb: boolean }[]) {
      expect(rol).toMatchObject({ rolsuper: false, rolcreaterole: false, rolcreatedb: false });
    }
  });

  it("el trabajador no puede escribir en las webs ni leer las claves de API, y la web no escribe métricas", async () => {
    const espacio = await createWorkspace();
    const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });
    await expect(workerDb().execute(sql`delete from site where id = ${web.id}`)).rejects.toThrow();
    await expect(workerDb().execute(sql`select * from workspace_api_key limit 1`)).rejects.toThrow();
    await expect(workerDb().execute(sql`select * from session limit 1`)).rejects.toThrow();
    await expect(
      webDb().execute(
        sql`insert into metric_daily (workspace_id, site_id, module, source, metric, date, value)
            values (${espacio.workspaceId}, ${web.id}, 'seo', 'x', 'y', '2026-11-30', 1)`,
      ),
    ).rejects.toThrow();
  });

  it("solo el trabajador opera sobre el esquema de pg-boss", async () => {
    await expect(workerDb().execute(sql`select count(*) from pgboss.version`)).resolves.toBeDefined();
    await expect(webDb().execute(sql`select count(*) from pgboss.version`)).rejects.toThrow();
    await expect(workerDb().execute(sql`create table pgboss.intruso (id int)`)).rejects.toThrow();
  });

  it("el esquema de pg-boss queda instalado por el paso de migración", async () => {
    const { rows } = await ownerDb().execute(sql`select version from pgboss.version`);
    expect((rows as { version: number }[])[0]?.version).toBeGreaterThan(0);
  });

  describe("tabla de permisos de la lectura de analíticas", () => {
    // Copia literal de la tabla cerrada del plan: lo no listado es sin permiso y esta prueba falla si falta o sobra.
    const ESPERADO: Record<string, { web: string[]; worker: string[] }> = {
      provider_account: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT", "UPDATE"] },
      connection: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT", "UPDATE"] },
      oauth_state: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["DELETE", "SELECT"] },
      workspace_setting: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      sync_request: { web: ["INSERT", "SELECT"], worker: ["SELECT", "UPDATE"] },
      sync_job: { web: ["SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      metric_daily: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT", "UPDATE"] },
      gtm_finding: { web: ["SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      tag_check: { web: ["SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      goal: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      alert_rule: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      annotation: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      alert_event: { web: ["SELECT", "UPDATE"], worker: ["INSERT", "SELECT", "UPDATE"] },
      site_key_page: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      seo_site_setting: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      seo_keyword: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      seo_rank: { web: ["SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      seo_audit: { web: ["INSERT", "SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      seo_issue: { web: ["SELECT", "UPDATE"], worker: ["INSERT", "SELECT", "UPDATE"] },
      seo_site_feature: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      seo_cost_ledger: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["INSERT", "SELECT", "UPDATE"] },
      gsc_report_cache: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["DELETE", "SELECT"] },
      gsc_query_enrichment: { web: ["INSERT", "SELECT", "UPDATE"], worker: [] },
      // Disponibilidad: la web gestiona el intervalo y las URLs vigiladas; el trabajador escribe comprobaciones, incidentes y lecturas.
      uptime_setting: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      uptime_check: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT"] },
      uptime_incident: { web: ["SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      cwv_watched_url: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      cwv_url_reading: { web: ["SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      seo_page: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT"] },
      seo_link: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT"] },
      seo_link_source: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT"] },
      seo_image: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT"] },
      seo_image_source: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT"] },
      seo_audit_check_count: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT"] },
      seo_url_index_status: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["INSERT", "SELECT", "UPDATE"] },
      // Fase 7: investigación (la web poda el histórico al insertar), competidores y GEO.
      seo_keyword_research: { web: ["DELETE", "INSERT", "SELECT", "UPDATE"], worker: [] },
      seo_competitor: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT", "UPDATE"] },
      seo_competitor_ranking: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT", "UPDATE"] },
      seo_backlink_snapshot: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT", "UPDATE"] },
      seo_backlink_domain: { web: ["SELECT"], worker: ["DELETE", "INSERT", "SELECT", "UPDATE"] },
      seo_llm_question: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      seo_llm_task: { web: ["SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      seo_llm_mention: { web: ["SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      ad_account: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT", "UPDATE"] },
      ad_campaign: { web: ["SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      fx_rate_daily: { web: ["SELECT"], worker: ["INSERT", "SELECT"] },
      report: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT", "UPDATE"] },
      report_link: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["INSERT", "SELECT", "UPDATE"] },
      report_access_code: { web: ["DELETE", "INSERT", "SELECT", "UPDATE"], worker: ["DELETE", "SELECT"] },
      report_session: { web: ["DELETE", "INSERT", "SELECT", "UPDATE"], worker: ["DELETE", "SELECT", "UPDATE"] },
      report_delivery: { web: ["SELECT"], worker: ["INSERT", "SELECT", "UPDATE"] },
      report_recipient_state: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["INSERT", "SELECT", "UPDATE"] },
      report_branding: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["SELECT"] },
      report_ai_summary: { web: ["SELECT"], worker: ["INSERT", "SELECT"] },
      report_pdf: { web: ["INSERT", "SELECT", "UPDATE"], worker: ["DELETE", "SELECT", "UPDATE"] },
      seo_advisor_thread: { web: ["DELETE", "INSERT", "SELECT", "UPDATE"], worker: [] },
      seo_advisor_message: { web: ["INSERT", "SELECT"], worker: [] },
      seo_advisor_plan: { web: ["INSERT", "SELECT"], worker: [] },
      ai_call: { web: ["INSERT", "SELECT", "UPDATE"], worker: [] },
      pending_action: { web: ["INSERT", "SELECT", "UPDATE"], worker: [] },
      audit_log: { web: ["INSERT", "SELECT"], worker: [] },
    };

    async function concedidos(rol: string, tabla: string): Promise<string[]> {
      const { rows } = await ownerDb().execute(
        sql`select privilege_type from information_schema.role_table_grants
            where grantee = ${rol} and table_schema = 'public' and table_name = ${tabla} order by 1`,
      );
      return (rows as { privilege_type: string }[]).map((r) => r.privilege_type);
    }

    it("cada tabla concede exactamente lo previsto a la web y al trabajador", async () => {
      for (const [tabla, { web, worker }] of Object.entries(ESPERADO)) {
        expect(await concedidos("atalaya_test_web", tabla), `web en ${tabla}`).toEqual(web);
        expect(await concedidos("atalaya_test_worker", tabla), `trabajador en ${tabla}`).toEqual(worker);
      }
    });

    it("ningún DELETE ni UPDATE fuera de lo previsto", async () => {
      const { rows } = await ownerDb().execute(
        sql`select grantee, table_name, privilege_type from information_schema.role_table_grants
            where grantee in ('atalaya_test_web', 'atalaya_test_worker') and table_schema = 'public'
              and privilege_type in ('DELETE', 'UPDATE') order by 1, 2, 3`,
      );
      const concesiones = (rows as { grantee: string; table_name: string; privilege_type: string }[]).map(
        (r) => `${r.grantee === "atalaya_test_web" ? "web" : "trabajador"}:${r.table_name}:${r.privilege_type}`,
      );
      // Tablas de analíticas: solo lo de la tabla del plan.
      const nuevas = new Set(Object.keys(ESPERADO));
      const deAnaliticas = concesiones.filter((c) => nuevas.has(c.split(":")[1]!));
      const previstas = Object.entries(ESPERADO).flatMap(([tabla, { web, worker }]) => [
        ...web.filter((p) => p === "DELETE" || p === "UPDATE").map((p) => `web:${tabla}:${p}`),
        ...worker.filter((p) => p === "DELETE" || p === "UPDATE").map((p) => `trabajador:${tabla}:${p}`),
      ]);
      expect(deAnaliticas.sort()).toEqual(previstas.sort());
      // El trabajador nunca borra ni actualiza fuera de las tablas del plan, salvo las de la 0.1.x que ya tenía.
      const trabajadorFuera = concesiones.filter((c) => c.startsWith("trabajador:") && !nuevas.has(c.split(":")[1]!));
      expect(trabajadorFuera).toEqual([]);
    });
  });
});
