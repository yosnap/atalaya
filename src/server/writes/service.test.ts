import { afterAll, describe, expect, it } from "vitest";
import { forWorkspace } from "../db/workspace-data";
import { workerDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { closeDatabasesAfterAll } from "../db/test/helpers";

afterAll(closeDatabasesAfterAll);
import { ModuleDisabledError } from "../connectors/connector";
import { PendingActionNotFoundError, SnapshotChangedError, AccountChangedError } from "../db/repositories/writes";
import { crearDobleEscritura } from "./test-support";
import { TooManyPreviewsError, WriteDefinitivelyFailedError, aplicarCambio, previsualizarCambio, type RegistroEscrituras } from "./service";

/** Doble compartido por el test en curso; `montar` lo recrea para que no haya estado entre pruebas. */
let doble = crearDobleEscritura();

async function montar(opciones: { acciones?: RegistroEscrituras; modulo?: boolean } = {}) {
  doble = crearDobleEscritura();
  const m = await seedSpaceWithSite();
  if (opciones.modulo !== false) {
    await m.data.modules.setForWorkspace("campanas", true);
    await m.data.modules.setForSite(m.site.id, "campanas", true);
  }
  return { ...m, trabajador: forWorkspace(workerDb(), m.workspaceId), acciones: opciones.acciones ?? doble.acciones };
}

const actor = { kind: "usuario" as const, id: "usuario-1" };
const cambio = (m: Awaited<ReturnType<typeof montar>>, extra: { accion?: "pausar" | "reactivar"; cambio?: Record<string, unknown> } = {}) =>
  previsualizarCambio({ data: m.data, acciones: m.acciones }, { siteId: m.site.id, plataforma: "google_ads", accion: extra.accion ?? "pausar", target: "1234567890", cambio: extra.cambio ?? {}, actor });

describe("previsualizar", () => {
  it("guarda la huella del estado y la cuenta, y no escribe nada", async () => {
    const m = await montar();
    const pendiente = await cambio(m);
    expect(pendiente).toMatchObject({ state: "pendiente", platform: "google_ads", action: "pausar", target: "1234567890" });
    expect(pendiente.snapshotHash).toMatch(/^[a-f0-9]{64}$/);
    expect(pendiente.adAccountId).toBeNull();
    expect(pendiente.providerAccountId).toBe("00000000-0000-4000-8000-0000000000bb");
    expect(pendiente.payload).toMatchObject({ antes: { estado: "activa" }, despues: { estado: "pausada" } });
    expect(doble.escrituras()).toBe(0);
  });

  it("con el módulo apagado no se previsualiza", async () => {
    const m = await montar({ modulo: false });
    await expect(cambio(m)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(await m.data.writes.listPending(m.site.id)).toEqual([]);
  });

  it("una acción fuera del registro se rechaza", async () => {
    const m = await montar({ acciones: {} });
    await expect(cambio(m)).rejects.toBeInstanceOf(WriteDefinitivelyFailedError);
  });

  it("una web de otro espacio no existe", async () => {
    const uno = await montar();
    const dos = await montar();
    await expect(previsualizarCambio({ data: dos.data, acciones: dos.acciones }, { siteId: uno.site.id, plataforma: "google_ads", accion: "pausar", target: "1", cambio: {}, actor })).rejects.toMatchObject({ name: "SiteNotFoundError" });
  });

  it("limita los previews por minuto", async () => {
    const m = await montar();
    await cambio(m);
    await expect(previsualizarCambio({ data: m.data, acciones: m.acciones, limitePreviews: 1 }, { siteId: m.site.id, plataforma: "google_ads", accion: "pausar", target: "1", cambio: {}, actor })).rejects.toBeInstanceOf(TooManyPreviewsError);
  });
});

describe("aplicar", () => {
  it("camino feliz: escribe, verifica, marca aplicada y apunta la auditoría", async () => {
    const m = await montar();
    const pendiente = await cambio(m);
    const r = await aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente.id, actor });
    expect(r.estado).toBe("aplicada");
    expect(r.observado).toEqual({ estado: "pausada" });
    expect(doble.escrituras()).toBe(1);
    expect((await m.data.writes.get(pendiente.id))?.state).toBe("aplicada");
    const [auditoria] = await m.data.writes.listAudit(m.site.id);
    expect(auditoria).toMatchObject({ result: "ok", action: "pausar", before: { estado: "activa" }, after: { estado: "pausada" }, pendingActionId: pendiente.id });
  });

  it("el segundo apply no ejecuta nada", async () => {
    const m = await montar();
    const pendiente = await cambio(m);
    await aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente.id, actor });
    await expect(aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente.id, actor })).rejects.toBeInstanceOf(PendingActionNotFoundError);
    expect(doble.escrituras()).toBe(1);
  });

  it("dos applies simultáneos: uno solo escribe", async () => {
    const m = await montar();
    const pendiente = await cambio(m);
    const resultados = await Promise.allSettled([aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente.id, actor }), aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente.id, actor })]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(doble.escrituras()).toBe(1);
  });

  it("si la plataforma cambió entre preview y apply, no se escribe y se pide volver a mirar", async () => {
    const m = await montar();
    const pendiente = await cambiarEstadoHaciaFuera(m);
    await expect(aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente, actor })).rejects.toBeInstanceOf(SnapshotChangedError);
    expect(doble.escrituras()).toBe(0);
    expect((await m.data.writes.get(pendiente))?.state).toBe("fallida");
    const [auditoria] = await m.data.writes.listAudit(m.site.id);
    expect(auditoria).toMatchObject({ result: "error", detail: { motivo: "estado_cambiado" } });
  });

  it("si la cuenta cambió, tampoco", async () => {
    const m = await montar();
    const pendiente = await cambio(m);
    doble.cambiarCuenta("00000000-0000-4000-8000-0000000000dd");
    await expect(aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente.id, actor })).rejects.toBeInstanceOf(AccountChangedError);
    expect(doble.escrituras()).toBe(0);
  });

  it("un rechazo definitivo queda fallido y no se reintenta solo", async () => {
    const m = await montar();
    doble.fallarAlEscribir(new WriteDefinitivelyFailedError("permiso"));
    const pendiente = await cambio(m);
    const r = await aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente.id, actor });
    expect(r.estado).toBe("fallida");
    expect(doble.escrituras()).toBe(0);
  });

  it("un error ambiguo queda dudoso, nunca «hecho»", async () => {
    const m = await montar();
    doble.fallarAlEscribir(new Error("socket hang up"));
    const pendiente = await cambio(m);
    const r = await aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente.id, actor });
    expect(r.estado).toBe("dudosa");
    const [auditoria] = await m.data.writes.listAudit(m.site.id);
    expect(auditoria).toMatchObject({ result: "dudosa", detail: { motivo: "ambiguo" } });
  });

  it("si la relectura no confirma el cambio, queda dudosa", async () => {
    const m = await montar();
    doble.verificarSiempre(false);
    const pendiente = await cambio(m);
    const r = await aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente.id, actor });
    expect(r.estado).toBe("dudosa");
    expect(r.detail).toMatchObject({ motivo: "verificacion_no_coincide" });
  });

  it("con el módulo apagado entre el preview y el apply no se escribe", async () => {
    const m = await montar();
    const pendiente = await cambio(m);
    await m.data.modules.setForSite(m.site.id, "campanas", false);
    const r = await aplicarCambio({ data: m.data, acciones: m.acciones }, { pendingId: pendiente.id, actor });
    expect(r.estado).toBe("fallida");
    expect(doble.escrituras()).toBe(0);
  });
});

/** Previsualiza y luego simula que alguien cambió la campaña por fuera. */
async function cambiarEstadoHaciaFuera(m: Awaited<ReturnType<typeof montar>>): Promise<string> {
  const pendiente = await cambio(m);
  doble.cambiarEstado("pausada");
  return pendiente.id;
}
