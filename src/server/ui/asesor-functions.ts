import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { esGestorDeEspacio } from "../../shared/roles";
import { topeDiarioPorPersona } from "../../shared/ai-advisor";
import type { AsesorUi, RespuestaAsesorUi } from "../../shared/asesor-ui";
import { entradaAsesorSchema, entradaFijarHiloAsesorSchema, entradaHiloAsesorSchema, entradaPlanAsesorSchema, entradaPreguntaAsesorSchema } from "../../shared/asesor-ui";

import { SiteNotFoundError, type WorkspaceData } from "../db";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { PlanNoEncontradoError, SeoModuloApagadoError, SeoPermissionError } from "./ui-errors";

const aIso = (fecha: Date): string => fecha.toISOString();

async function seccion(siteId: string): Promise<{ data: WorkspaceData; workspaceId: string; userId: string; role: string; gestor: boolean }> {
  const sesion = await requireSesionConAlcance();
  await exigirWeb(sesion, siteId, "asesor");
  return { data: sesion.data, workspaceId: sesion.workspaceId, userId: sesion.userId, role: sesion.role, gestor: esGestorDeEspacio(sesion.role) };
}

/**
 * Estado del asesor de una web: si está disponible y por qué no, el consumo del tope, la frescura de cada fuente, las
 * conversaciones y la que se esté viendo. No llama al proveedor.
 */
export const getAsesor = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entradaAsesorSchema.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<AsesorUi>("asesor.leer", { siteId: entrada.siteId, threadId: entrada.threadId ?? null }, async () => {
      const { data, userId, gestor } = await seccion(entrada.siteId);
      const web = (await data.sites.get(entrada.siteId))!;
      const moduloActivo = await data.modules.isActive("seo", web.id);
      const [{ estadoDelAsesor, proveedorConStream }, { buildAdvisorContext }] = await Promise.all([import("../seo/advisor"), import("../seo/advisor-context")]);
      const estado = await estadoDelAsesor(data, web.id);
      const ajustes = await data.settings.get();
      // El consumo que se muestra es el de esta persona y su cota (D5): cada uno ve y gasta su parte del tope.
      const usadas = await data.advisor.countCallsSince(new Date(Date.now() - 86_400_000), userId);
      // D6: quien no es gestor solo ve sus conversaciones; las de los demás no existen para él.
      const hilos = (await data.advisor.listThreads(web.id, { limit: 50 }))
        .filter((h) => gestor || h.createdBy === userId)
        .map((h) => ({
          id: h.id,
          titulo: h.title,
          superficie: h.kind,
          mensajes: h.messages,
          fijado: h.fijado,
          actualizado: aIso(h.updatedAt),
        }));
      const candidato = entrada.threadId ? await data.advisor.getThread(entrada.threadId) : null;
      const hilo = candidato && candidato.siteId === web.id && (gestor || candidato.createdBy === userId) ? candidato : null;
      const mensajes = hilo ? await data.advisor.listMessages(hilo.id) : [];
      // Los adjuntos se pintan junto a su mensaje: se agrupan por mensaje en memoria (son pocos por conversación).
      const adjuntos = hilo ? await data.advisor.listAttachmentsByThread(hilo.id) : [];
      const adjuntosPorMensaje = new Map<string, { nombre: string; truncado: boolean }[]>();
      for (const a of adjuntos) {
        if (!a.messageId) continue;
        const lista = adjuntosPorMensaje.get(a.messageId) ?? [];
        lista.push({ nombre: a.filename, truncado: a.truncated });
        adjuntosPorMensaje.set(a.messageId, lista);
      }
      // El contexto se cachea unos minutos: leerlo aquí no cuesta una lectura por pantalla.
      const contexto = moduloActivo ? await buildAdvisorContext(data, web.id) : null;
      // Los planes son material del gestor: el colaborador chatea, pero no gestiona planes.
      const planes = moduloActivo && gestor ? await data.advisor.listPlans(web.id, 5) : [];
      return {
        web: { id: web.id, name: web.name, domain: web.domain },
        moduloActivo,
        puedeGestionar: gestor,
        estado: { chat: estado.chat, plan: estado.plan, chatStream: estado.chat && proveedorConStream({ data }), motivo: estado.motivo },
        consumo: { usadas, tope: topeDiarioPorPersona(ajustes.aiAdvisorDailyLimit) },
        periodo: contexto?.periodo ?? { from: "", to: "" },
        fuentes: contexto?.fuentes.map((f) => ({ nombre: f.nombre, estado: f.estado, ultimoDia: f.ultimoDia })) ?? [],
        hilos,
        hilo: hilo ? { id: hilo.id, titulo: hilo.title, superficie: hilo.kind, mensajes: mensajes.map((m) => ({ id: m.id, rol: m.role, texto: m.content, fecha: aIso(m.createdAt), adjuntos: adjuntosPorMensaje.get(m.id) ?? [] })) } : null,
        planes: planes.map((p) => ({ id: p.id, threadId: p.threadId, extracto: p.content.split("\n").find((l) => l.trim() !== "")?.slice(0, 160) ?? "Plan", contenido: p.content, fecha: aIso(p.createdAt) })),
      };
    }),
  );

/**
 * Pregunta al asesor en el chat. Gestor y colaborador con permiso `asesor`: cada pregunta gasta tope, del de la
 * persona y del del espacio (D5). Solo se continúa una conversación propia si no se es gestor (D6).
 */
export const preguntarAsesor = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaPreguntaAsesorSchema.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<RespuestaAsesorUi>("asesor.preguntar", { siteId: entrada.siteId, threadId: entrada.threadId ?? null }, async () => {
      const { data, userId, gestor } = await seccion(entrada.siteId);
      if (!(await data.modules.isActive("seo", entrada.siteId))) throw new SeoModuloApagadoError();
      if (entrada.threadId && !gestor) {
        const hilo = await data.advisor.getThread(entrada.threadId);
        if (!hilo || hilo.siteId !== entrada.siteId || hilo.createdBy !== userId) throw new SiteNotFoundError();
      }
      const { preguntarAlAsesor } = await import("../seo/advisor");
      const { threadId, respuesta, usadas, tope } = await preguntarAlAsesor(
        { data },
        { siteId: entrada.siteId, threadId: entrada.threadId ?? null, pregunta: entrada.pregunta, adjuntos: entrada.adjuntos, superficie: "chat", actor: { kind: "usuario", id: userId } },
      );
      return { threadId, respuesta, usadas, tope };
    }),
  );

/** Genera el plan SEO a demanda y lo guarda congelado. Solo un gestor del espacio. */
export const generarPlanAsesorFn = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaAsesorSchema.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<RespuestaAsesorUi>("asesor.plan", { siteId: entrada.siteId }, async () => {
      const { data, userId, gestor } = await seccion(entrada.siteId);
      if (!gestor) throw new SeoPermissionError();
      if (!(await data.modules.isActive("seo", entrada.siteId))) throw new SeoModuloApagadoError();
      const { preguntarAlAsesor } = await import("../seo/advisor");
      const resultado = await preguntarAlAsesor(
        { data },
        { siteId: entrada.siteId, threadId: null, pregunta: "Genera el plan SEO de esta web.", superficie: "plan", actor: { kind: "usuario", id: userId } },
      );
      await data.advisor.savePlan({ threadId: resultado.threadId, content: resultado.respuesta, generatedBy: userId });
      return resultado;
    }),
  );

/** Fija o suelta una conversación en la barra: el gestor cualquiera del espacio; el colaborador, solo la suya (D6). */
export const fijarHiloAsesorFn = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaFijarHiloAsesorSchema.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<{ fijado: boolean }>("asesor.fijar", { siteId: entrada.siteId, threadId: entrada.threadId }, async () => {
      const { data, userId, gestor } = await seccion(entrada.siteId);
      const hilo = await data.advisor.getThread(entrada.threadId);
      if (!hilo || hilo.siteId !== entrada.siteId) throw new SiteNotFoundError();
      if (!gestor && hilo.createdBy !== userId) throw new SiteNotFoundError();
      const fijado = await data.advisor.setFijado(entrada.threadId, entrada.fijar);
      if (!fijado) throw new SiteNotFoundError();
      return { fijado: entrada.fijar };
    }),
  );

/** Borra una conversación: el gestor cualquiera del espacio; el colaborador, solo la suya (D6). */
export const borrarHiloAsesor = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaHiloAsesorSchema.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<{ borrado: boolean }>("asesor.borrar", { siteId: entrada.siteId, threadId: entrada.threadId }, async () => {
      const { data, userId, gestor } = await seccion(entrada.siteId);
      const hilo = await data.advisor.getThread(entrada.threadId);
      if (!hilo || hilo.siteId !== entrada.siteId) throw new SiteNotFoundError();
      if (!gestor && hilo.createdBy !== userId) throw new SiteNotFoundError();
      return { borrado: await data.advisor.removeThread(entrada.threadId) };
    }),
  );

/** Congela la conversación abierta como plan guardado. Solo un gestor del espacio. */
export const guardarChatComoPlanFn = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaHiloAsesorSchema.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<{ planId: string; contenido: string }>("asesor.congelar", { siteId: entrada.siteId, threadId: entrada.threadId }, async () => {
      const { data, userId, gestor } = await seccion(entrada.siteId);
      if (!gestor) throw new SeoPermissionError();
      if (!(await data.modules.isActive("seo", entrada.siteId))) throw new SeoModuloApagadoError();
      const { congelarChatComoPlan } = await import("../seo/advisor");
      return congelarChatComoPlan({ data }, { siteId: entrada.siteId, threadId: entrada.threadId, actor: { kind: "usuario", id: userId } });
    }),
  );

/** Abre un chat nuevo con el plan como primer mensaje. Solo un gestor del espacio. */
export const seguirPlanEnChatFn = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaPlanAsesorSchema.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<{ threadId: string }>("asesor.seguir_plan", { siteId: entrada.siteId, planId: entrada.planId }, async () => {
      const { data, userId, gestor } = await seccion(entrada.siteId);
      if (!gestor) throw new SeoPermissionError();
      if (!(await data.modules.isActive("seo", entrada.siteId))) throw new SeoModuloApagadoError();
      const { abrirPlanEnChat } = await import("../seo/advisor");
      return abrirPlanEnChat({ data }, { siteId: entrada.siteId, planId: entrada.planId, actor: { kind: "usuario", id: userId } });
    }),
  );



/** Un plan guardado, con su web y su fecha: la página propia del plan (regla 2.14). Solo gestores. */
export const getPlanAsesor = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => z.object({ siteId: z.uuid(), planId: z.uuid() }).parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<{ plan: { id: string; threadId: string; contenido: string; fecha: string }; web: { id: string; name: string; domain: string }; puedeSeguir: boolean }>(
      "asesor.plan",
      { siteId: entrada.siteId, plan: entrada.planId },
      async () => {
        const sesion = await requireSesionConAlcance();
        const web = await exigirWeb(sesion, entrada.siteId, "asesor");
        if (!esGestorDeEspacio(sesion.role)) throw new SeoPermissionError();
        if (!(await sesion.data.modules.isActive("seo", web.id))) throw new SeoModuloApagadoError();
        const plan = await sesion.data.advisor.getPlan(web.id, entrada.planId);
        if (!plan) throw new PlanNoEncontradoError();
        const { estadoDelAsesor } = await import("../seo/advisor");
        const estado = await estadoDelAsesor(sesion.data, web.id);
        return {
          plan: { id: plan.id, threadId: plan.threadId, contenido: plan.content, fecha: aIso(plan.createdAt) },
          web: { id: web.id, name: web.name, domain: web.domain },
          puedeSeguir: estado.chat,
        };
      },
    ),
  );
