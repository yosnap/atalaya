import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { CLAIM_RECOVERY_MS, PENDING_TTL_MS } from "../../../shared/writes";
import { closeDatabasesAfterAll, createWorkspace, ownerDb } from "../test/helpers";
import { pendingAction } from "../schema/writes";
import { estaCaducado, PendingActionNotFoundError } from "./writes";

closeDatabasesAfterAll();

async function espacio() {
  const data = await createWorkspace();
  const web = await data.sites.create({ name: "Web", domain: `escrituras-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.ejemplo.com` });
  return { data, web, writes: data.writes };
}

const alta = (writes: Awaited<ReturnType<typeof espacio>>["writes"], siteId: string, extra: Partial<Parameters<typeof writes.createPending>[0]> = {}) =>
  writes.createPending({
    siteId,
    adAccountId: null,
    providerAccountId: "00000000-0000-4000-8000-000000000001",
    connectionId: "00000000-0000-4000-8000-000000000002",
    platform: "google_ads",
    action: "pausar",
    target: "1234567890",
    payload: { antes: { estado: "activa" }, despues: { estado: "pausada" } },
    snapshotHash: "huella-1",
    createdBy: "usuario-1",
    ...extra,
  });

describe("cambio previsualizado", () => {
  it("nace pendiente, con caducidad de quince minutos y la credencial del preview", async () => {
    const { web, writes } = await espacio();
    const ahora = new Date();
    const pendiente = await alta(writes, web.id, { ahora });
    expect(pendiente).toMatchObject({ state: "pendiente", attempts: 0, connectionId: "00000000-0000-4000-8000-000000000002", createdBy: "usuario-1" });
    expect(pendiente.expiresAt.getTime() - ahora.getTime()).toBe(PENDING_TTL_MS);
    expect(estaCaducado(pendiente, ahora)).toBe(false);
  });

  it("solo se reclama una vez: el segundo intento inmediato no encuentra nada", async () => {
    const { web, writes } = await espacio();
    const pendiente = await alta(writes, web.id);
    const reclamado = await writes.claim(pendiente.id, "usuario-1");
    expect(reclamado).toMatchObject({ state: "aplicando", attempts: 1, usedBy: "usuario-1" });
    await expect(writes.claim(pendiente.id, "usuario-1")).rejects.toBeInstanceOf(PendingActionNotFoundError);
  });

  it("cinco applies simultáneos: solo uno se lo lleva", async () => {
    const { web, writes } = await espacio();
    const pendiente = await alta(writes, web.id);
    const resultados = await Promise.allSettled(Array.from({ length: 5 }, () => writes.claim(pendiente.id, "usuario-1")));
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(resultados.filter((r) => r.status === "rejected")).toHaveLength(4);
  });

  it("caducado no se aplica", async () => {
    const { web, writes } = await espacio();
    const ahora = new Date();
    const pendiente = await alta(writes, web.id, { ahora });
    await expect(writes.claim(pendiente.id, "usuario-1", new Date(ahora.getTime() + PENDING_TTL_MS + 1000))).rejects.toBeInstanceOf(PendingActionNotFoundError);
  });

  it("una toma abandonada se puede retomar y cuenta el intento", async () => {
    const { web, writes } = await espacio();
    const pendiente = await alta(writes, web.id);
    await writes.claim(pendiente.id, "usuario-1");
    // Se simula un proceso que murió: la toma queda vieja.
    const vieja = new Date(Date.now() - CLAIM_RECOVERY_MS - 60_000);
    await ownerDb().update(pendingAction).set({ claimedAt: vieja }).where(eq(pendingAction.id, pendiente.id));
    expect(await writes.listStaleClaims()).toHaveLength(1);
    const retomado = await writes.claim(pendiente.id, "usuario-1");
    expect(retomado).toMatchObject({ state: "aplicando", attempts: 2 });
  });

  it("solo se cierra desde «aplicando», y solo una vez", async () => {
    const { web, writes } = await espacio();
    const pendiente = await alta(writes, web.id);
    expect(await writes.finish(pendiente.id, { state: "aplicada" })).toBe(false);
    await writes.claim(pendiente.id, "usuario-1");
    expect(await writes.finish(pendiente.id, { state: "aplicada" })).toBe(true);
    expect(await writes.finish(pendiente.id, { state: "aplicada" })).toBe(false);
    expect((await writes.get(pendiente.id))?.state).toBe("aplicada");
  });

  it("otro espacio no lo ve ni lo puede reclamar", async () => {
    const uno = await espacio();
    const dos = await espacio();
    const pendiente = await alta(uno.writes, uno.web.id);
    expect(await dos.writes.get(pendiente.id)).toBeNull();
    await expect(dos.writes.claim(pendiente.id, "usuario-2")).rejects.toBeInstanceOf(PendingActionNotFoundError);
    expect(await dos.writes.listPending(uno.web.id)).toEqual([]);
  });

  it("la lista de pendientes marca los caducados y no los mezcla con los cerrados", async () => {
    const { web, writes } = await espacio();
    const viejo = await alta(writes, web.id, { ahora: new Date(Date.now() - PENDING_TTL_MS - 60_000) });
    const nuevo = await alta(writes, web.id);
    const cerrado = await alta(writes, web.id);
    await writes.claim(cerrado.id, "usuario-1");
    await writes.finish(cerrado.id, { state: "aplicada" });

    const pendientes = await writes.listPending(web.id);
    expect(pendientes.map((p) => p.id).sort()).toEqual([viejo.id, nuevo.id].sort());
    expect(pendientes.find((p) => p.id === viejo.id)?.caducada).toBe(true);
    expect(pendientes.find((p) => p.id === nuevo.id)?.caducada).toBe(false);
    expect((await writes.listClosed(web.id)).map((p) => p.id)).toEqual([cerrado.id]);
  });

  it("cuenta los previews del último minuto", async () => {
    const { web, writes } = await espacio();
    await alta(writes, web.id);
    await alta(writes, web.id);
    expect(await writes.countRecentPreviews()).toBe(2);
    expect(await writes.countRecentPreviews(new Date(Date.now() + 120_000))).toBe(0);
  });
});

describe("auditoría", () => {
  it("guarda lo pedido, lo observado y quién lo confirmó", async () => {
    const { web, writes } = await espacio();
    const pendiente = await alta(writes, web.id);
    await writes.appendAudit({
      siteId: web.id,
      adAccountId: null,
      platform: "google_ads",
      action: "pausar",
      target: pendiente.target,
      before: { estado: "activa" },
      after: { estado: "pausada" },
      actorKind: "usuario",
      actorId: "usuario-1",
      result: "ok",
      detail: { observado: { estado: "pausada" } },
      pendingActionId: pendiente.id,
    });
    const [fila] = await writes.listAudit(web.id);
    expect(fila).toMatchObject({ result: "ok", actorKind: "usuario", before: { estado: "activa" }, after: { estado: "pausada" }, pendingActionId: pendiente.id });
    expect(fila?.detail).toEqual({ observado: { estado: "pausada" } });
  });

  it("otro espacio no ve la auditoría de este", async () => {
    const uno = await espacio();
    const dos = await espacio();
    await uno.writes.appendAudit({ siteId: uno.web.id, adAccountId: null, platform: "gtm", action: "publicar_version", target: "3", before: {}, after: { version: 3 }, actorKind: "usuario", actorId: "u", result: "ok", pendingActionId: null });
    expect(await dos.writes.listAudit(uno.web.id)).toEqual([]);
  });
});
