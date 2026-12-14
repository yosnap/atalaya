import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { forWorkspace } from "../workspace-data";
import { seoLlmQuestion } from "../schema/seo";
import { closeDatabasesAfterAll, createWorkspace, testKeyring, webDb, workerDb } from "../test/helpers";
import { GeoModelosLimiteError, GeoPreguntaInvalidaError, GeoPreguntasLimiteError, normalizarPregunta, preguntaDesdePalabra } from "./seo-geo";

closeDatabasesAfterAll();

async function web() {
  const data = await createWorkspace();
  const site = await data.sites.create({ name: "Tienda", domain: "tienda.es" });
  const trabajador = forWorkspace(workerDb(), data.workspaceId, testKeyring).seoGeo;
  return { data, site, trabajador };
}

describe("preguntas de visibilidad en IA", () => {
  it("añade, detecta duplicados sin distinguir mayúsculas y reactiva las desactivadas", async () => {
    const { data, site } = await web();
    const a = await data.seoGeo.addQuestion(site.id, "¿Mejor reforma en Valencia?");
    expect(a.estado).toBe("añadida");
    expect((await data.seoGeo.addQuestion(site.id, "  ¿MEJOR reforma   en valencia?")).estado).toBe("duplicada");
    await data.seoGeo.setActive(site.id, a.pregunta.id, false);
    expect((await data.seoGeo.addQuestion(site.id, "¿mejor reforma en valencia?")).estado).toBe("reactivada");
  });

  it("editar a un texto que ya existe da un error de validación y no cambia nada", async () => {
    const { data, site } = await web();
    const a = await data.seoGeo.addQuestion(site.id, "¿Mejor reforma en Valencia?");
    const b = await data.seoGeo.addQuestion(site.id, "¿Precio de una reforma?");
    await expect(data.seoGeo.edit(site.id, b.pregunta.id, "¿MEJOR reforma en valencia?")).rejects.toBeInstanceOf(GeoPreguntaInvalidaError);
    expect(a.pregunta.id).not.toBe(b.pregunta.id);
    expect((await data.seoGeo.edit(site.id, b.pregunta.id, "¿Cuánto cuesta reformar un piso?"))?.question).toBe("¿Cuánto cuesta reformar un piso?");
  });

  it("topa a 20 preguntas activas por web", async () => {
    const { data, site } = await web();
    for (let i = 0; i < 20; i += 1) await data.seoGeo.addQuestion(site.id, `pregunta número ${i} sobre reformas`);
    await expect(data.seoGeo.addQuestion(site.id, "una más sobre reformas")).rejects.toBeInstanceOf(GeoPreguntasLimiteError);
  });

  it("topa a 3 modelos y descarta los desconocidos", async () => {
    const { data, site } = await web();
    expect(await data.seoGeo.setProviders(site.id, ["chat_gpt", "chat_gpt", "otro"])).toEqual(["chat_gpt"]);
    await expect(data.seoGeo.setProviders(site.id, ["chat_gpt", "claude", "gemini", "perplexity"])).rejects.toBeInstanceOf(GeoModelosLimiteError);
  });

  it("solo las preguntas activas y confirmadas cuentan para el consumo y para crear tareas", async () => {
    const { data, site, trabajador } = await web();
    const a = await data.seoGeo.addQuestion(site.id, "pregunta uno sobre reformas");
    const b = await data.seoGeo.addQuestion(site.id, "pregunta dos sobre reformas");
    await data.seoGeo.setActive(site.id, b.pregunta.id, false);
    expect(await trabajador.ensureTasks(site.id, "2026-12-14")).toBe(0);
    await data.seoGeo.setProviders(site.id, ["chat_gpt", "claude"]);
    expect(a.pregunta.id).toBeTruthy();
    expect(await data.seoGeo.resumenDeConsumo(site.id)).toEqual({ preguntasConfirmadas: 1, modelos: 2 });
    expect(await trabajador.ensureTasks(site.id, "2026-12-14")).toBe(2);
    expect(await trabajador.ensureTasks(site.id, "2026-12-14")).toBe(0);
  });

  it("hasWork es cierto con tareas por crear o en curso y falso cuando todo está hecho", async () => {
    const { data, site, trabajador } = await web();
    expect(await data.seoGeo.hasWork(site.id, "2026-12-14")).toBe(false);
    const a = await data.seoGeo.addQuestion(site.id, "pregunta uno sobre reformas");
    await data.seoGeo.confirm(site.id, [a.pregunta.id]);
    await data.seoGeo.setProviders(site.id, ["chat_gpt"]);
    expect(await data.seoGeo.hasWork(site.id, "2026-12-14")).toBe(true);
    await trabajador.ensureTasks(site.id, "2026-12-14");
    const [t] = await trabajador.listTasks(site.id, ["pendiente"], "2026-12-14");
    await trabajador.markFailed(site.id, t!.id, "x");
    expect(await data.seoGeo.hasWork(site.id, "2026-12-14")).toBe(false);
  });

  it("no cruza webs ni espacios", async () => {
    const a = await web();
    const b = await web();
    const p = await a.data.seoGeo.addQuestion(a.site.id, "pregunta uno sobre reformas");
    expect(await b.data.seoGeo.listQuestions(a.site.id)).toEqual([]);
    expect(await b.data.seoGeo.confirm(a.site.id, [p.pregunta.id])).toBe(0);
  });

  it("normaliza y propone preguntas desde palabras", () => {
    expect(normalizarPregunta("  Hola   Mundo ")).toBe("Hola Mundo");
    expect(preguntaDesdePalabra("fontanero zaragoza").length).toBeGreaterThan("fontanero zaragoza".length);
  });

  it("editar con el mismo texto no cambia nada ni marca el histórico, y con confirmar deja la pregunta confirmada", async () => {
    const { data, site } = await web();
    const { pregunta } = await data.seoGeo.addQuestion(site.id, "¿Mejor reforma en Valencia?");
    const igual = await data.seoGeo.edit(site.id, pregunta.id, "  ¿Mejor reforma   en Valencia? ", { confirmar: true });
    expect(igual?.confirmada).toBe(true);
    const [fila] = await webDb().select({ editada: seoLlmQuestion.questionEditedAt }).from(seoLlmQuestion).where(eq(seoLlmQuestion.id, pregunta.id));
    expect(fila?.editada).toBeNull();
    expect((await data.seoGeo.edit(site.id, pregunta.id, "¿Otra reforma en Valencia?"))?.confirmada).toBe(false);
    expect((await data.seoGeo.edit(site.id, pregunta.id, "¿Tercera reforma en Valencia?", { confirmar: true }))?.confirmada).toBe(true);
  });

  it("weekView marca como redacción anterior solo lo enviado antes de editar, y las terminadas viejas no cuentan", async () => {
    const { data, site, trabajador } = await web();
    const a = (await data.seoGeo.addQuestion(site.id, "¿Pregunta enviada antes de editar?")).pregunta;
    const b = (await data.seoGeo.addQuestion(site.id, "¿Pregunta creada antes y enviada después?")).pregunta;
    await data.seoGeo.setProviders(site.id, ["chat_gpt"]);
    await trabajador.ensureTasks(site.id, "2026-12-14");
    const tareas = await trabajador.listTasks(site.id, ["pendiente"], "2026-12-14");
    const deA = tareas.find((t) => t.questionId === a.id);
    const deB = tareas.find((t) => t.questionId === b.id);
    if (!deA || !deB) throw new Error("faltan tareas");
    // A se envía y responde con la redacción original; después se edita.
    await trabajador.markSent(site.id, deA.id, "prov-a", new Date(Date.now() - 60_000));
    await trabajador.markDone(site.id, deA.id, { answer: "x", costUsd: 0, model: null }, { mentioned: true, cited: true, position: 1 });
    await data.seoGeo.edit(site.id, a.id, "¿Pregunta A reescrita?", { confirmar: true });
    // B se edita antes de enviarse: la respuesta es del texto nuevo.
    await data.seoGeo.edit(site.id, b.id, "¿Pregunta B reescrita?", { confirmar: true });
    await trabajador.markSent(site.id, deB.id, "prov-b", new Date(Date.now() + 1000));
    await trabajador.markDone(site.id, deB.id, { answer: "y", costUsd: 0, model: null }, { mentioned: true, cited: false, position: 2 });
    const filas = await data.seoGeo.weekView(site.id, "2026-12-14");
    expect(filas.find((f) => f.questionId === a.id)?.textoCambiado).toBe(true);
    expect(filas.find((f) => f.questionId === b.id)?.textoCambiado).toBe(false);
    const { geoView } = await import("../../seo/geo-view");
    const vista = await geoView(data, site.id, "2026-12-14");
    expect(vista.resumen.respondidas).toBe(1);
    expect(vista.resumen.conMencion).toBe(1);
  });
});
