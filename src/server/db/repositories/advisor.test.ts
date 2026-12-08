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

const reserva = (advisor: Awaited<ReturnType<typeof espacio>>["advisor"], siteId: string, limit: number, actorId = "usuario-1") =>
  advisor.reserveCall({ siteId, threadId: null, surface: "chat", actorKind: "usuario", actorId, provider: "claude-agent-sdk", model: "m", limit });

describe("tope de llamadas de IA", () => {
  it("reserva hasta el tope del espacio y rechaza la siguiente (una persona por reserva, para no topar con la cota personal)", async () => {
    const { site, advisor } = await espacio();
    await reserva(advisor, site.id, 2, "persona-a");
    await reserva(advisor, site.id, 2, "persona-b");
    await expect(reserva(advisor, site.id, 2, "persona-c")).rejects.toBeInstanceOf(AiDailyLimitError);
  });

  it("dos reservas simultáneas no pueden pasar del tope: la reserva es atómica", async () => {
    const { site, advisor } = await espacio();
    const resultados = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => reserva(advisor, site.id, 3, `persona-${i}`)));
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

  it("D5: la cota por persona es la mitad del tope y no deja que uno gaste todo el del espacio", async () => {
    const { site, advisor } = await espacio();
    // Tope del espacio 4 → cota por persona 2.
    const porActor = (actorId: string) =>
      advisor.reserveCall({ siteId: site.id, threadId: null, surface: "chat", actorKind: "usuario", actorId, provider: "claude-agent-sdk", model: "m", limit: 4 });
    await porActor("nova");
    await porActor("nova");
    // Nova topa con su cota aunque el espacio aún tenga hueco.
    await expect(porActor("nova")).rejects.toBeInstanceOf(AiDailyLimitError);
    // Otra persona aún puede gastar dentro del tope del espacio.
    await porActor("otro");
    await porActor("otro");
    await expect(porActor("otro")).rejects.toBeInstanceOf(AiDailyLimitError);
  });

  it("D5: el consumo por persona se cuenta aparte del del espacio", async () => {
    const { site, advisor } = await espacio();
    const porActor = (actorId: string) =>
      advisor.reserveCall({ siteId: site.id, threadId: null, surface: "chat", actorKind: "usuario", actorId, provider: "p", model: "m", limit: 10 });
    await porActor("nova");
    await porActor("nova");
    await porActor("otro");
    const desde = new Date(Date.now() - 60_000);
    expect(await advisor.countCallsSince(desde)).toBe(3);
    expect(await advisor.countCallsSince(desde, "nova")).toBe(2);
    expect(await advisor.countCallsSince(desde, "otro")).toBe(1);
  });

  it("D5: una clave de API no tiene cota personal, solo la del espacio", async () => {
    const { site, advisor } = await espacio();
    // Tope del espacio 2, cota personal 1: una clave gasta las dos llamadas sin cota propia.
    for (let i = 0; i < 2; i += 1) {
      await advisor.reserveCall({ siteId: site.id, threadId: null, surface: "chat", actorKind: "clave", actorId: `clave-${i}`, provider: "p", model: "m", limit: 2 });
    }
    await expect(
      advisor.reserveCall({ siteId: site.id, threadId: null, surface: "chat", actorKind: "clave", actorId: "clave-2", provider: "p", model: "m", limit: 2 }),
    ).rejects.toBeInstanceOf(AiDailyLimitError);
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
    expect(listado).toMatchObject({ id: hilo.id, kind: "chat", messages: 2, createdBy: "usuario-1" });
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
