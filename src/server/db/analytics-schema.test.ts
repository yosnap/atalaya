import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { CredentialCipherError, keyVersionOf } from "../crypto/credential-cipher";
import { Keyring } from "../crypto/keyring";
import { ConnectionSourceTakenError, ProviderAccountNotFoundError, SiteNotFoundError } from "./errors";
import { reencryptAll } from "./reencrypt";
import { providerAccount } from "./schema/accounts";
import { connection } from "./schema/core";
import { closeDatabasesAfterAll, createWorkspace, expectPgError, ownerDb, testKeyring, uniqueDomain, webDb, workerDb } from "./test/helpers";
import { forWorkspace } from "./workspace-data";

closeDatabasesAfterAll();

const SECRETO = '{"refreshToken":"valor-de-prueba-cuenta"}';

async function espacioConWeb() {
  const espacio = await createWorkspace();
  const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });
  return { espacio, web };
}

const selladoDeCuenta = async (id: string) =>
  (await ownerDb().select({ valor: providerAccount.credentialsEncrypted }).from(providerAccount).where(eq(providerAccount.id, id)))[0]!.valor!;

describe("cuentas de proveedor", () => {
  it("guardan las credenciales cifradas con contexto de cuenta y no las devuelven por defecto", async () => {
    const { espacio } = await espacioConWeb();
    const cuenta = await espacio.providerAccounts.create({ provider: "google", label: "Google de Paulo", credentials: SECRETO });
    const sellado = await selladoDeCuenta(cuenta.id);
    expect(sellado).toMatch(/^v1:/);
    expect(JSON.stringify([cuenta, await espacio.providerAccounts.list()])).not.toContain(sellado);
    expect(JSON.stringify(cuenta)).not.toContain("valor-de-prueba");
    expect(cuenta).toMatchObject({ status: "activa", enabled: true, hasCredentials: true, scopesGranted: [] });
    expect(await espacio.providerAccounts.readCredentials(cuenta.id)).toBe(SECRETO);
  });

  it("rechaza un blob de conexión usado como cuenta", async () => {
    const { espacio, web } = await espacioConWeb();
    const conexion = await espacio.connections.create({ siteId: web.id, source: "cloudflare", credentials: SECRETO });
    const cuenta = await espacio.providerAccounts.create({ provider: "google", label: "Cuenta" });
    const selladoConexion = (await ownerDb().select({ v: connection.credentialsEncrypted }).from(connection).where(eq(connection.id, conexion.id)))[0]!.v;
    await ownerDb().update(providerAccount).set({ credentialsEncrypted: selladoConexion }).where(eq(providerAccount.id, cuenta.id));
    await expect(espacio.providerAccounts.readCredentials(cuenta.id)).rejects.toBeInstanceOf(CredentialCipherError);
    await ownerDb().delete(providerAccount).where(eq(providerAccount.id, cuenta.id));
  });

  it("el texto cifrado de una cuenta movido a otro espacio no se descifra", async () => {
    const { espacio } = await espacioConWeb();
    const ajeno = await createWorkspace();
    const cuenta = await espacio.providerAccounts.create({ provider: "google", label: "A", credentials: SECRETO });
    const destino = await ajeno.providerAccounts.create({ provider: "google", label: "B", credentials: SECRETO });
    await ownerDb()
      .update(providerAccount)
      .set({ credentialsEncrypted: await selladoDeCuenta(cuenta.id) })
      .where(eq(providerAccount.id, destino.id));
    await expect(ajeno.providerAccounts.readCredentials(destino.id)).rejects.toBeInstanceOf(CredentialCipherError);
    await ownerDb().delete(providerAccount).where(eq(providerAccount.id, destino.id));
  });

  it("la base rechaza texto en claro, proveedor y estado fuera de lista", async () => {
    const { espacio } = await espacioConWeb();
    const insertar = (valores: string) =>
      ownerDb().execute(
        sql.raw(`insert into provider_account (workspace_id, provider, label, ${valores.split("|")[0]}) values ('${espacio.workspaceId}', ${valores.split("|")[1]})`),
      );
    await expectPgError(insertar("credentials_encrypted|'google', 'x', '{\"token\":\"claro\"}'"), "23514", "provider_account_credentials_format_ck");
    await expectPgError(insertar("status|'google', 'x', 'rota'"), "23514", "provider_account_status_ck");
    await expectPgError(insertar("status|'otro', 'x', 'activa'"), "23514", "provider_account_provider_ck");
  });

  it("no ve ni modifica cuentas de otro espacio", async () => {
    const { espacio } = await espacioConWeb();
    const otro = await createWorkspace();
    const cuenta = await espacio.providerAccounts.create({ provider: "crmdev", label: "CRM" });
    expect(await otro.providerAccounts.get(cuenta.id)).toBeUndefined();
    expect(await otro.providerAccounts.list()).toEqual([]);
    await expect(otro.providerAccounts.readCredentials(cuenta.id)).rejects.toBeInstanceOf(ProviderAccountNotFoundError);
    await expect(otro.providerAccounts.setStatus(cuenta.id, "revocada")).rejects.toBeInstanceOf(ProviderAccountNotFoundError);
  });
});

describe("conexiones ampliadas", () => {
  it("vincula una cuenta propia, guarda recurso y base de día, y no expone credenciales", async () => {
    const { espacio, web } = await espacioConWeb();
    const cuenta = await espacio.providerAccounts.create({ provider: "google", label: "Google" });
    const conexion = await espacio.connections.create({
      siteId: web.id,
      source: "ga4",
      providerAccountId: cuenta.id,
      resourceId: "properties/123",
      resourceLabel: "Propiedad",
      resourceMeta: { zona: "Europe/Madrid" },
      dayBasis: "ga4:Europe/Madrid",
    });
    expect(conexion).toMatchObject({
      providerAccountId: cuenta.id,
      resourceId: "properties/123",
      dayBasis: "ga4:Europe/Madrid",
      lastOkAt: null,
      lastErrorCode: null,
      hasCredentials: false,
    });
  });

  it("impide vincular una cuenta de otro espacio", async () => {
    const { espacio, web } = await espacioConWeb();
    const ajeno = await createWorkspace();
    const cuentaAjena = await ajeno.providerAccounts.create({ provider: "google", label: "Ajena" });
    await expect(espacio.connections.create({ siteId: web.id, source: "ga4", providerAccountId: cuentaAjena.id })).rejects.toBeInstanceOf(
      ProviderAccountNotFoundError,
    );
    await expectPgError(
      ownerDb().execute(
        sql`insert into connection (workspace_id, site_id, source, provider_account_id)
            values (${espacio.workspaceId}, ${web.id}, 'ga4', ${cuentaAjena.id})`,
      ),
      "23503",
      "connection_provider_account_fk",
    );
  });

  it("una web no repite fuente y la lista de fuentes está cerrada", async () => {
    const { espacio, web } = await espacioConWeb();
    await espacio.connections.create({ siteId: web.id, source: "clarity" });
    await expect(espacio.connections.create({ siteId: web.id, source: "clarity" })).rejects.toBeInstanceOf(ConnectionSourceTakenError);
    await expect(espacio.connections.create({ siteId: web.id, source: "facebook" })).rejects.toThrow(/fuente debe ser una de/);
    await expectPgError(
      ownerDb().execute(sql`insert into connection (workspace_id, site_id, source) values (${espacio.workspaceId}, ${web.id}, 'clarity')`),
      "23505",
      "connection_site_source_uq",
    );
  });

  it("la base rechaza una base de día no reconocida", async () => {
    const { espacio, web } = await espacioConWeb();
    await expectPgError(
      ownerDb().execute(
        sql`insert into connection (workspace_id, site_id, source, day_basis) values (${espacio.workspaceId}, ${web.id}, 'gtm', 'local:Madrid')`,
      ),
      "23514",
      "connection_day_basis_ck",
    );
    await expect(espacio.connections.create({ siteId: web.id, source: "ga4", dayBasis: "ga4:Europe/Madrid" })).resolves.toBeDefined();
    await expect(espacio.connections.create({ siteId: crypto.randomUUID(), source: "gtm" })).rejects.toBeInstanceOf(SiteNotFoundError);
  });
});

describe("ajustes, solicitudes y trabajos de sincronización", () => {
  it("los ajustes tienen 04:00 por defecto, se cambian y validan el formato", async () => {
    const { espacio } = await espacioConWeb();
    expect(await espacio.settings.get()).toMatchObject({ syncHourMadrid: "04:00" });
    expect(await espacio.settings.setSyncHourMadrid("05:30")).toMatchObject({ syncHourMadrid: "05:30" });
    expect(await espacio.settings.setSyncHourMadrid("06:00")).toMatchObject({ syncHourMadrid: "06:00" });
    expect(await espacio.settings.get()).toMatchObject({ syncHourMadrid: "06:00" });
    await expect(espacio.settings.setSyncHourMadrid("25:00")).rejects.toThrow(/HH:MM/);
    expect(await espacio.settings.get()).toMatchObject({ seoMonthlyBudgetUsd: 40, dataforseoBalanceUsd: null });
    expect((await espacio.settings.setSeoMonthlyBudgetUsd(0)).seoMonthlyBudgetUsd).toBe(0);
    expect((await espacio.settings.setSeoMonthlyBudgetUsd(25.5)).seoMonthlyBudgetUsd).toBe(25.5);
    await expect(espacio.settings.setSeoMonthlyBudgetUsd(-1)).rejects.toThrow();
  });

  it("las claves foráneas compuestas impiden mezclar espacios en solicitudes y trabajos", async () => {
    const { web } = await espacioConWeb();
    const otro = await createWorkspace();
    await expectPgError(
      ownerDb().execute(sql`insert into sync_request (workspace_id, site_id, source, kind) values (${otro.workspaceId}, ${web.id}, 'ga4', 'demanda')`),
      "23503",
      "sync_request_site_fk",
    );
    await expectPgError(
      ownerDb().execute(sql`insert into sync_job (workspace_id, site_id, source, kind) values (${otro.workspaceId}, ${web.id}, 'ga4', 'diaria')`),
      "23503",
      "sync_job_site_fk",
    );
  });

  it("la foto diaria de Clarity es única por web, fuente y día; las lecturas diarias no", async () => {
    const { espacio, web } = await espacioConWeb();
    const insertar = (kind: string, dia: string) =>
      ownerDb().execute(
        sql`insert into sync_job (workspace_id, site_id, source, kind, range_from, range_to)
            values (${espacio.workspaceId}, ${web.id}, 'clarity', ${kind}, ${dia}, ${dia})`,
      );
    await insertar("foto", "2026-11-30");
    await expectPgError(insertar("foto", "2026-11-30"), "23505", "sync_job_foto_dia_uq");
    await insertar("foto", "2026-12-01");
    await insertar("diaria", "2026-11-30");
    await insertar("diaria", "2026-11-30");
  });

  it("la base rechaza tipos, estados y rangos fuera de lo permitido", async () => {
    const { espacio, web } = await espacioConWeb();
    const base = (columnas: string, valores: string) =>
      ownerDb().execute(
        sql.raw(`insert into sync_job (workspace_id, site_id, source, kind, ${columnas}) values ('${espacio.workspaceId}', '${web.id}', 'ga4', ${valores})`),
      );
    await expectPgError(base("status", "'diaria', 'colgado'"), "23514", "sync_job_status_ck");
    await expectPgError(base("status", "'otra', 'pendiente'"), "23514", "sync_job_kind_ck");
    await expectPgError(base("range_from, range_to", "'relleno', '2026-12-02', '2026-12-01'"), "23514", "sync_job_range_ck");
    await expectPgError(
      ownerDb().execute(sql`insert into sync_request (workspace_id, site_id, source, kind) values (${espacio.workspaceId}, ${web.id}, 'ga4', 'borrar')`),
      "23514",
      "sync_request_kind_ck",
    );
  });
});

describe("permisos de las tablas nuevas con los roles reales", () => {
  it("la web inserta solicitudes pero no las borra ni las marca; el trabajador las marca", async () => {
    const { espacio, web } = await espacioConWeb();
    await webDb().execute(
      sql`insert into sync_request (workspace_id, site_id, source, kind) values (${espacio.workspaceId}, ${web.id}, 'ga4', 'relleno')`,
    );
    await expectPgError(webDb().execute(sql`update sync_request set claimed_at = now()`), "42501");
    await expectPgError(webDb().execute(sql`delete from sync_request`), "42501");
    await expect(workerDb().execute(sql`update sync_request set claimed_at = now() where site_id = ${web.id}`)).resolves.toBeDefined();
    await expectPgError(workerDb().execute(sql`insert into sync_request (workspace_id, site_id, source, kind) values (${espacio.workspaceId}, ${web.id}, 'ga4', 'demanda')`), "42501");
  });

  it("el trabajador escribe trabajos y la web solo los lee", async () => {
    const { espacio, web } = await espacioConWeb();
    await workerDb().execute(sql`insert into sync_job (workspace_id, site_id, source, kind) values (${espacio.workspaceId}, ${web.id}, 'ga4', 'diaria')`);
    await expect(webDb().execute(sql`select count(*) from sync_job`)).resolves.toBeDefined();
    await expectPgError(webDb().execute(sql`insert into sync_job (workspace_id, site_id, source, kind) values (${espacio.workspaceId}, ${web.id}, 'ga4', 'diaria')`), "42501");
    await expectPgError(workerDb().execute(sql`delete from sync_job`), "42501");
  });

  it("el trabajador solo borra estados de OAuth caducados y métricas, y no toca cuentas ni ajustes más allá de lo suyo", async () => {
    await expect(workerDb().execute(sql`delete from oauth_state where expires_at < now()`)).resolves.toBeDefined();
    await expectPgError(workerDb().execute(sql`insert into oauth_state (state_hash, workspace_id, user_id, code_verifier_encrypted, return_to, expires_at) values ('a','b','c','d','/', now())`), "42501");
    await expectPgError(workerDb().execute(sql`delete from provider_account`), "42501");
    await expectPgError(workerDb().execute(sql`insert into provider_account (workspace_id, provider, label) values ('x', 'google', 'x')`), "42501");
    await expectPgError(workerDb().execute(sql`update workspace_setting set sync_hour_madrid = '05:00'`), "42501");
    await expect(workerDb().execute(sql`delete from metric_daily where false`)).resolves.toBeDefined();
    await expectPgError(webDb().execute(sql`delete from metric_daily where false`), "42501");
    await expectPgError(webDb().execute(sql`delete from connection where false`), "42501");
    await expectPgError(webDb().execute(sql`delete from provider_account where false`), "42501");
  });
});

describe("rotación de la clave maestra con conexiones y cuentas", () => {
  it("re-cifra las dos tablas, es idempotente y se descifra solo con la clave nueva", async () => {
    const { espacio, web } = await espacioConWeb();
    const cuenta = await espacio.providerAccounts.create({ provider: "google", label: "Google", credentials: SECRETO });
    const conexion = await espacio.connections.create({ siteId: web.id, source: "cloudflare", credentials: SECRETO });
    const claveNueva = randomBytes(32);
    const antigua = testKeyring();
    const rotado = new Keyring(new Map([[1, antigua.get(1)!], [2, claveNueva]]), 2);

    const primera = await reencryptAll(ownerDb(), rotado);
    expect(primera.updated).toBeGreaterThanOrEqual(2);
    expect(keyVersionOf(await selladoDeCuenta(cuenta.id))).toBe(2);
    expect(await reencryptAll(ownerDb(), rotado)).toMatchObject({ updated: 0 });

    const soloNueva = new Keyring(new Map([[2, claveNueva]]), 2);
    const conLlaveroNuevo = forWorkspace(webDb(), espacio.workspaceId, () => soloNueva);
    expect(await conLlaveroNuevo.providerAccounts.readCredentials(cuenta.id)).toBe(SECRETO);
    expect(await conLlaveroNuevo.connections.readCredentials(conexion.id)).toBe(SECRETO);

    await reencryptAll(ownerDb(), new Keyring(new Map([[1, antigua.get(1)!], [2, claveNueva]]), 1));
    expect(keyVersionOf(await selladoDeCuenta(cuenta.id))).toBe(1);
  });
});
