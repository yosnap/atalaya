import { randomBytes } from "node:crypto";
import { Writable } from "node:stream";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ConnectorInactiveError } from "../../connectors/connector";
import { createRecordingTransport } from "../../connectors/recording-transport";
import { AuthExpiredError } from "../../connectors/source-reader";
import { Keyring } from "../../crypto/keyring";
import { forWorkspace } from "../../db";
import { reencryptAll } from "../../db/reencrypt";
import { providerAccount } from "../../db/schema/accounts";
import { closeDatabasesAfterAll, ownerDb, testKeyring, webDb } from "../../db/test/helpers";
import { crearLogger } from "../../logger";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { getDataforseoCredentials, getDataforseoState, removeDataforseoAccount, saveDataforseoAccount } from "./account";

closeDatabasesAfterAll();

// El login real de la API de DataForSEO es un identificador generado (app.dataforseo.com/api-access), no un correo.
const LOGIN = "a2l8cikaajr312mmdn";
const PASSWORD = "canario-contrasena-dfs-9f3a";
const USER_DATA = "GET api.dataforseo.com/v3/appendix/user_data";
const bien = { body: JSON.stringify({ status_code: 20000, cost: 0, tasks: [{ status_code: 20000, cost: 0, result: [{ money: { balance: 37.5 } }] }] }) };

async function montar(fixture: { status?: number; body?: string } = bien) {
  const s = await seedSpaceWithSite();
  const rec = createRecordingTransport({ [USER_DATA]: fixture });
  const lineas: string[] = [];
  const logger = crearLogger({ level: "debug", destino: new Writable({ write(c, _e, cb) { lineas.push(String(c)); cb(); } }) });
  const deps = { db: webDb(), getData: (w: string) => forWorkspace(webDb(), w, testKeyring), transport: rec.transport, logger, now: () => new Date("2026-12-02T10:00:00Z") };
  return { ...s, rec, deps, lineas };
}

describe("cuenta de DataForSEO", () => {
  it("comprueba con user_data, guarda la cuenta cifrada y el saldo, y la contraseña no sale en claro", async () => {
    const s = await montar();
    const estado = await saveDataforseoAccount(s.deps, { workspaceId: s.workspaceId, login: LOGIN, password: PASSWORD });
    expect(estado).toMatchObject({ configurada: true, login: LOGIN, enabled: true, status: "activa", balanceUsd: 37.5 });
    expect(estado.balanceCheckedAt?.toISOString()).toBe("2026-12-02T10:00:00.000Z");
    expect(s.rec.count()).toBe(1);
    expect(s.rec.calls[0]?.headers?.authorization).toBe(`Basic ${Buffer.from(`${LOGIN}:${PASSWORD}`).toString("base64")}`);
    const [fila] = await webDb().select().from(providerAccount).where(eq(providerAccount.workspaceId, s.workspaceId));
    expect(fila!.credentialsEncrypted).toBeTruthy();
    for (const texto of [JSON.stringify(estado), JSON.stringify(fila), s.lineas.join("")]) {
      expect(texto).not.toContain(PASSWORD);
      expect(texto).not.toContain(Buffer.from(`${LOGIN}:${PASSWORD}`).toString("base64"));
    }
  });

  it("con credenciales erróneas no guarda nada y el error no lleva la contraseña", async () => {
    const s = await montar({ body: JSON.stringify({ status_code: 40100, tasks: [] }) });
    const e = await saveDataforseoAccount(s.deps, { workspaceId: s.workspaceId, login: LOGIN, password: PASSWORD }).catch((x: Error) => x);
    expect(e).toBeInstanceOf(AuthExpiredError);
    expect((e as Error).message).not.toContain(PASSWORD);
    expect((await getDataforseoState(s.deps, s.workspaceId)).configurada).toBe(false);
    expect(s.lineas.join("")).not.toContain(PASSWORD);
  });

  it("rechaza login o contraseña vacíos (o sólo espacios) o demasiado largos sin salir a la red", async () => {
    const s = await montar();
    for (const [login, password] of [["", PASSWORD], ["   ", PASSWORD], [LOGIN, ""], [LOGIN, "  ".repeat(200)], [LOGIN, "x".repeat(201)]]) {
      await expect(saveDataforseoAccount(s.deps, { workspaceId: s.workspaceId, login: login!, password: password! })).rejects.toBeInstanceOf(ZodError);
    }
    expect(s.rec.count()).toBe(0);
  });

  it("quitar la cuenta la deja revocada y sin credenciales, y no hay más salidas", async () => {
    const s = await montar();
    await saveDataforseoAccount(s.deps, { workspaceId: s.workspaceId, login: LOGIN, password: PASSWORD });
    const estado = await removeDataforseoAccount(s.deps, s.workspaceId);
    expect(estado).toMatchObject({ status: "revocada", login: null });
    const [fila] = await webDb().select().from(providerAccount).where(eq(providerAccount.workspaceId, s.workspaceId));
    expect(fila!.credentialsEncrypted).toBeNull();
    const antes = s.rec.count();
    await expect(getDataforseoCredentials(s.deps, s.workspaceId)).rejects.toBeInstanceOf(ConnectorInactiveError);
    expect(s.rec.count()).toBe(antes);
  });

  it("con la cuenta apagada no se entregan credenciales", async () => {
    const s = await montar();
    await saveDataforseoAccount(s.deps, { workspaceId: s.workspaceId, login: LOGIN, password: PASSWORD });
    const data = s.deps.getData(s.workspaceId);
    const [cuenta] = await data.providerAccounts.list("dataforseo");
    await data.providerAccounts.setEnabled(cuenta!.id, false);
    await expect(getDataforseoCredentials(s.deps, s.workspaceId)).rejects.toBeInstanceOf(ConnectorInactiveError);
  });

  it("la cuenta de un espacio no se ve desde otro", async () => {
    const a = await montar();
    const b = await seedSpaceWithSite();
    await saveDataforseoAccount(a.deps, { workspaceId: a.workspaceId, login: LOGIN, password: PASSWORD });
    expect((await getDataforseoState(a.deps, b.workspaceId)).configurada).toBe(false);
  });

  it("sobrevive a la rotación de la clave maestra", async () => {
    const s = await montar();
    await saveDataforseoAccount(s.deps, { workspaceId: s.workspaceId, login: LOGIN, password: PASSWORD });
    const antigua = testKeyring();
    const nueva = new Keyring(new Map([[1, antigua.get(1)!], [2, randomBytes(32)]]), 2);
    await reencryptAll(ownerDb(), nueva);
    const conNueva = forWorkspace(webDb(), s.workspaceId, () => new Keyring(new Map([[2, nueva.get(2)!]]), 2));
    const [cuenta] = await conNueva.providerAccounts.list("dataforseo");
    expect(JSON.parse((await conNueva.providerAccounts.readCredentials(cuenta!.id))!)).toEqual({ login: LOGIN, password: PASSWORD });
    await reencryptAll(ownerDb(), new Keyring(new Map([[1, antigua.get(1)!], [2, nueva.get(2)!]]), 1));
  });
});
