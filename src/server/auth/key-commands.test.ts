import { spawnSync } from "node:child_process";
import { Writable } from "node:stream";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { user } from "../db/schema/auth";
import { workspaceApiKey } from "../db/schema/access";
import { hashApiKey } from "./api-key-format";
import { authenticateApiKey } from "./api-key-auth";
import { KeyCommandError, issueKeyForOwner, listKeysForOwner, parseExpiry, parseScopes, revokeKeyForOwner } from "./key-commands";
import { closeDatabasesAfterAll, ownerDb, resetAccessState, seedMember, webDb } from "./test/helpers";

// Logger real (sin redacción de `atl_`) en nivel debug sobre un búfer, para ver todo lo que escribe el código.
const salidaDelLogger = vi.hoisted(() => ({ lineas: [] as string[] }));
vi.mock("../logger", async (original) => {
  const modulo = await original<Record<string, unknown>>();
  const { pino } = await import("pino");
  const destino = new Writable({
    write(trozo, _codificacion, listo) {
      salidaDelLogger.lineas.push(String(trozo));
      listo();
    },
  });
  const logger = pino({ level: "debug" }, destino);
  return { ...modulo, getLogger: () => logger };
});

closeDatabasesAfterAll();
beforeEach(async () => {
  salidaDelLogger.lineas.length = 0;
  await resetAccessState();
});

async function propietario() {
  const { userId, workspaceId } = await seedMember("owner");
  const [fila] = await ownerDb().select({ email: user.email }).from(user).where(eq(user.id, userId));
  return { userId, workspaceId, email: fila!.email };
}

describe("emisión, listado y revocación por comando", () => {
  it("emite una clave válida para el espacio del propietario y no la escribe en ningún log", async () => {
    const { email, workspaceId } = await propietario();
    const emitida = await issueKeyForOwner(webDb(), { email: email.toUpperCase(), name: "Primera", scopes: ["lectura", "escritura:nucleo"] });
    expect(emitida.key).toMatch(/^atl_[A-Za-z0-9_-]{43}$/);
    expect(emitida.workspaceId).toBe(workspaceId);
    expect(salidaDelLogger.lineas.join("")).toContain("claves.emitida");
    expect(salidaDelLogger.lineas.join("")).not.toContain(emitida.key);

    const entrada = await authenticateApiKey({ headers: new Headers({ authorization: `Bearer ${emitida.key}` }), route: "prueba" }, { db: webDb() });
    expect(entrada).toMatchObject({ ok: true, workspaceId, scopes: ["lectura", "escritura:nucleo"] });

  });

  it("lista sin la clave ni su hash y revoca por prefijo o por identificador", async () => {
    const { email } = await propietario();
    const a = await issueKeyForOwner(webDb(), { email, name: "A", scopes: ["lectura"] });
    const b = await issueKeyForOwner(webDb(), { email, name: "B", scopes: ["lectura"] });
    const listadas = await listKeysForOwner(webDb(), email);
    expect(listadas.map((c) => c.name).sort()).toEqual(["A", "B"]);
    expect(JSON.stringify(listadas)).not.toContain(a.key);
    expect(JSON.stringify(listadas)).not.toContain(hashApiKey(a.key));

    await revokeKeyForOwner(webDb(), { email, ref: b.id });
    await revokeKeyForOwner(webDb(), { email, ref: a.prefix });
    const rechazo = await authenticateApiKey({ headers: new Headers({ authorization: `Bearer ${a.key}` }), route: "prueba" }, { db: webDb() });
    expect(rechazo).toMatchObject({ ok: false, status: 401, cause: "revocada" });
    await expect(revokeKeyForOwner(webDb(), { email, ref: a.id })).rejects.toBeInstanceOf(KeyCommandError);
  });

  it("falla con mensajes claros: usuario inexistente, sin espacio propio, alcances y caducidad no válidos", async () => {
    await expect(issueKeyForOwner(webDb(), { email: "nadie@example.com", name: "X", scopes: ["lectura"] })).rejects.toThrow(/No existe ningún usuario/);
    const admin = await seedMember("admin");
    const [fila] = await ownerDb().select({ email: user.email }).from(user).where(eq(user.id, admin.userId));
    await expect(issueKeyForOwner(webDb(), { email: fila!.email, name: "X", scopes: ["lectura"] })).rejects.toThrow(/no es propietario/);
    const { email } = await propietario();
    await expect(issueKeyForOwner(webDb(), { email, name: "  ", scopes: ["lectura"] })).rejects.toThrow(/nombre/);
    expect(() => parseScopes("lectura,inventado")).toThrow(/Alcances válidos/);
    expect(() => parseScopes("")).toThrow(KeyCommandError);
    expect(() => parseExpiry("ayer")).toThrow(/fecha ISO/);
    expect(() => parseExpiry("2020-01-01T00:00:00Z")).toThrow(/futura/);
    expect(parseExpiry(undefined)).toBeNull();
  });

  it("revocar solo afecta a claves del espacio del propietario", async () => {
    const a = await propietario();
    const b = await propietario();
    const deB = await issueKeyForOwner(webDb(), { email: b.email, name: "B", scopes: ["lectura"] });
    await expect(revokeKeyForOwner(webDb(), { email: a.email, ref: deB.id })).rejects.toThrow(/No hay ninguna clave activa/);
    const [fila] = await ownerDb().select().from(workspaceApiKey).where(eq(workspaceApiKey.id, deB.id));
    expect(fila?.revokedAt).toBeNull();
  });
});

describe("comando auth:issue-key como proceso", () => {
  const ejecutar = (...args: string[]) =>
    spawnSync("bun", ["scripts/api-keys.ts", ...args], {
      env: { ...process.env, ...ENTORNO_DE_PRUEBA, LOG_LEVEL: "debug" },
      encoding: "utf8",
      timeout: 60_000,
    });

  it("imprime la clave una sola vez por la salida estándar y nunca por stderr ni en los logs", async () => {
    const { email } = await propietario();
    const emitida = ejecutar("issue", "--correo", email, "--nombre", "Desde comando", "--alcances", "lectura,escritura:nucleo");
    expect(emitida.status).toBe(0);
    const claves = emitida.stdout.match(/atl_[A-Za-z0-9_-]{43}/g) ?? [];
    expect(claves).toHaveLength(1);
    const clave = claves[0]!;
    expect(emitida.stdout.trimEnd().split("\n").at(-1)).toBe(clave);
    expect(emitida.stderr).not.toContain(clave);
    expect(emitida.stdout.split("\n").filter((l) => l.startsWith("{") && l.includes(clave))).toHaveLength(0);

    const listado = ejecutar("list", "--correo", email);
    expect(listado.status).toBe(0);
    expect(listado.stdout + listado.stderr).not.toContain(clave);
    expect(listado.stdout).toContain(clave.slice(0, 8));

    const revocada = ejecutar("revoke", "--correo", email, "--clave", clave.slice(0, 8));
    expect(revocada.status).toBe(0);
    expect(revocada.stdout + revocada.stderr).not.toContain(clave);
  });

  it("sale con código 1 y un mensaje claro ante datos no válidos, sin emitir nada", async () => {
    const { email } = await propietario();
    const mal = ejecutar("issue", "--correo", email, "--nombre", "X", "--alcances", "inventado");
    expect(mal.status).toBe(1);
    expect(mal.stderr).toContain("Alcances válidos");
    expect(mal.stdout).not.toMatch(/atl_/);
    expect(ejecutar("issue", "--correo", email).status).toBe(1);
    expect(ejecutar("otra").status).toBe(1);
    expect(await ownerDb().select().from(workspaceApiKey)).toHaveLength(0);
  });
});
