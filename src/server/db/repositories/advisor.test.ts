import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, createWorkspace } from "../test/helpers";
import { AiCallNotFoundError } from "./advisor";
import { AiDailyLimitError } from "../../seo/advisor-errors";

closeDatabasesAfterAll();

async function espacio() {
  const data = await createWorkspace();
  const site = await data.sites.create({ name: "Web", domain: `avisor-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.ejemplo.com` });
  return { data, site, advisor: data.advisor };
}

const reserva = (advisor: Awaited<ReturnType<typeof espacio>>["advisor"], siteId: string, limit: number) =>
  advisor.reserveCall({ siteId, threadId: null, surface: "chat", actorKind: "usuario", actorId: "usuario-1", provider: "claude-agent-sdk", model: "m", limit });

describe("tope de llamadas de IA", () => {
  it("reserva hasta el tope y rechaza la siguiente", async () => {
    const { site, advisor } = await espacio();
    await reserva(advisor, site.id, 2);
    await reserva(advisor, site.id, 2);
    await expect(reserva(advisor, site.id, 2)).rejects.toBeInstanceOf(AiDailyLimitError);
  });

  it("dos reservas simultáneas no pueden pasar del tope: la reserva es atómica", async () => {
    const { site, advisor } = await espacio();
    const resultados = await Promise.allSettled(Array.from({ length: 8 }, () => reserva(advisor, site.id, 3)));
    const exitos = resultados.filter((r) => r.status === "fulfilled").length;
    const fallos = resultados.filter((r) => r.status === "rejected" && r.reason instanceof AiDailyLimitError).length;
    expect(exitos).toBe(3);
    expect(fallos).toBe(5);
    expect(await advisor.countCallsSince(new Date(Date.now() - 60_000))).toBe(3);
  });

  it("una llamada cancelada libera el tope; una con error lo sigue gastando", async () => {
    const { site, advisor } = await espacio();
    const primera = await reserva(advisor, site.id, 1);
    await advisor.finishCall(primera.id, { state: "cancelada" });
    expect(await advisor.countCallsSince(new Date(Date.now() - 60_000))).toBe(0);
    const segunda = await reserva(advisor, site.id, 1);
    await advisor.finishCall(segunda.id, { state: "error" });
    expect(await advisor.countCallsSince(new Date(Date.now() - 60_000))).toBe(1);
    await expect(reserva(advisor, site.id, 1)).rejects.toBeInstanceOf(AiDailyLimitError);
  });

  it("cada espacio tiene su propio tope", async () => {
    const uno = await espacio();
    const dos = await espacio();
    await reserva(uno.advisor, uno.site.id, 1);
    await expect(reserva(uno.advisor, uno.site.id, 1)).rejects.toBeInstanceOf(AiDailyLimitError);
    await expect(reserva(dos.advisor, dos.site.id, 1)).resolves.toMatchObject({ usadas: 1 });
  });

  it("cerrar dos veces la misma reserva falla y no cambia nada", async () => {
    const { site, advisor } = await espacio();
    const r = await reserva(advisor, site.id, 5);
    await advisor.finishCall(r.id, { state: "ok", inputTokens: 10, outputTokens: 20 });
    await expect(advisor.finishCall(r.id, { state: "ok" })).rejects.toBeInstanceOf(AiCallNotFoundError);
    const [llamada] = await advisor.listCalls(1);
    expect(llamada).toMatchObject({ state: "ok", inputTokens: 10, outputTokens: 20 });
  });

  it("el tope a cero bloquea todo gasto", async () => {
    const { site, advisor } = await espacio();
    await expect(reserva(advisor, site.id, 0)).rejects.toBeInstanceOf(AiDailyLimitError);
  });
});

describe("conversaciones del asesor", () => {
  it("crea, lista, renombra y borra, y el borrado se lleva mensajes y planes", async () => {
    const { site, advisor } = await espacio();
    const hilo = await advisor.createThread({ siteId: site.id, kind: "chat", title: "Keywords de codeia", createdBy: "usuario-1" });
    await advisor.appendMessage({ threadId: hilo.id, role: "user", content: "¿Qué keywords me faltan?" });
    await advisor.appendMessage({ threadId: hilo.id, role: "assistant", content: "Tres: cursos, bootcamp y academia." });
    await advisor.savePlan({ threadId: hilo.id, content: "1. Cursos", generatedBy: "usuario-1" });

    const [listado] = await advisor.listThreads(site.id);
    expect(listado).toMatchObject({ id: hilo.id, kind: "chat", messages: 2 });
    expect(await advisor.renameThread(hilo.id, "Otro título")).toBe(true);
    expect((await advisor.getThread(hilo.id))?.title).toBe("Otro título");
    expect(await advisor.removeThread(hilo.id)).toBe(true);
    expect(await advisor.getThread(hilo.id)).toBeNull();
    expect(await advisor.listMessages(hilo.id)).toEqual([]);
    expect(await advisor.listPlans(site.id)).toEqual([]);
  });

  it("no deja leer ni borrar la conversación de otro espacio", async () => {
    const uno = await espacio();
    const dos = await espacio();
    const hilo = await uno.advisor.createThread({ siteId: uno.site.id, kind: "chat", title: "Privado", createdBy: null });
    expect(await dos.advisor.getThread(hilo.id)).toBeNull();
    expect(await dos.advisor.removeThread(hilo.id)).toBe(false);
    expect(await dos.advisor.listThreads(uno.site.id)).toEqual([]);
  });

  it("guarda varios planes y devuelve el último", async () => {
    const { site, advisor } = await espacio();
    const hilo = await advisor.createThread({ siteId: site.id, kind: "plan", title: "Plan", createdBy: null });
    const primero = await advisor.savePlan({ threadId: hilo.id, content: "Plan uno", generatedBy: null });
    const segundo = await advisor.savePlan({ threadId: hilo.id, content: "Plan dos", generatedBy: null });
    expect((await advisor.latestPlan(site.id))?.id).toBe(segundo.id);
    expect((await advisor.listPlans(site.id)).map((p) => p.content)).toEqual(["Plan dos", "Plan uno"]);
    expect(primero.content).toBe("Plan uno");
  });

  it("filtra las conversaciones por superficie", async () => {
    const { site, advisor } = await espacio();
    await advisor.createThread({ siteId: site.id, kind: "chat", title: "Chat", createdBy: null });
    await advisor.createThread({ siteId: site.id, kind: "plan", title: "Plan", createdBy: null });
    expect((await advisor.listThreads(site.id, { kind: "plan" })).map((h) => h.title)).toEqual(["Plan"]);
  });
});
