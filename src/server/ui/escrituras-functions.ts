import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { esGestorDeEspacio } from "../../shared/roles";
import { WRITE_ACTIONS, WRITE_PLATFORMS } from "../../shared/writes";
import { aValores, type EscriturasUi, type ValoresCambio } from "../../shared/escrituras-ui";
import { SiteNotFoundError } from "../db";
import { getGoogleDeps } from "../oauth/runtime";
import { aplicarCambio, previsualizarCambio } from "../writes/service";
import { registroDeEscrituras } from "../writes/runtime";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { SeoModuloApagadoError, SeoPermissionError } from "./ui-errors";

const aIso = (fecha: Date): string => fecha.toISOString();

const entrada = z.object({ siteId: z.uuid() });

const entradaPrevia = z.object({
  siteId: z.uuid(),
  plataforma: z.enum(WRITE_PLATFORMS),
  accion: z.enum(WRITE_ACTIONS),
  target: z.string().trim().min(1).max(256),
  cambio: z.record(z.string(), z.unknown()).default({}),
});

const entradaAplicar = z.object({ siteId: z.uuid(), pendingId: z.uuid() });

async function seccion(siteId: string) {
  const sesion = await requireSesionConAlcance();
  const web = await exigirWeb(sesion, siteId);
  if (!web) throw new SiteNotFoundError();
  return { sesion, web, puedeGestionar: esGestorDeEspacio(sesion.role) };
}

/** Registro de escrituras montado sobre las conexiones reales del espacio. */
function escrituras() {
  const { oauth } = getGoogleDeps();
  return registroDeEscrituras({ db: oauth.db, getData: oauth.getData, transport: oauth.transport });
}

/**
 * Cambios pendientes de confirmar y lo ya aplicado de una web. Es la bandeja que hace útil que una clave pueda
 * proponer: el gestor ve la propuesta, con su caducidad, y decide.
 */
export const getEscrituras = createServerFn({ method: "GET" })
  .validator((bruto: unknown) => entrada.parse(bruto))
  .handler(({ data: datos }) =>
    runUi<EscriturasUi>("escrituras.leer", { siteId: datos.siteId }, async () => {
      const { sesion, web, puedeGestionar } = await seccion(datos.siteId);
      const moduloActivo = await sesion.data.modules.isActive("campanas", web.id);
      const [pendientes, auditoria] = await Promise.all([sesion.data.writes.listPending(web.id), sesion.data.writes.listAudit(web.id, 20)]);
      return {
        web: { id: web.id, name: web.name, domain: web.domain },
        moduloActivo,
        puedeGestionar,
        pendientes: pendientes.map((p) => ({
          id: p.id,
          plataforma: p.platform as EscriturasUi["pendientes"][number]["plataforma"],
          accion: p.action as EscriturasUi["pendientes"][number]["accion"],
          target: p.target,
          antes: aValores(p.payload.antes as Record<string, unknown>),
          despues: aValores(p.payload.despues as Record<string, unknown>),
          caduca: aIso(p.expiresAt),
          caducada: p.caducada,
          creado: aIso(p.createdAt),
        })),
        auditoria: auditoria.map((a) => ({
          id: a.id,
          plataforma: a.platform as EscriturasUi["auditoria"][number]["plataforma"],
          accion: a.action as EscriturasUi["auditoria"][number]["accion"],
          target: a.target,
          resultado: a.result as EscriturasUi["auditoria"][number]["resultado"],
          actor: a.actorId,
          fecha: aIso(a.createdAt),
        })),
      };
    }),
  );

/** Previsualiza un cambio: no escribe nada, deja el cambio pendiente de confirmar. Solo un gestor. */
export const previsualizarCambioFn = createServerFn({ method: "POST" })
  .validator((bruto: unknown) => entradaPrevia.parse(bruto))
  .handler(({ data: datos }) =>
    runUi<{ pendingId: string; antes: ValoresCambio; despues: ValoresCambio }>("escrituras.previsualizar", { siteId: datos.siteId, plataforma: datos.plataforma, accion: datos.accion }, async () => {
      const { sesion, web, puedeGestionar } = await seccion(datos.siteId);
      if (!puedeGestionar) throw new SeoPermissionError();
      if (!(await sesion.data.modules.isActive("campanas", web.id))) throw new SeoModuloApagadoError();
      const pendiente = await previsualizarCambio(
        { data: sesion.data, acciones: escrituras() },
        { siteId: web.id, plataforma: datos.plataforma, accion: datos.accion, target: datos.target, cambio: datos.cambio, actor: { kind: "usuario", id: sesion.userId } },
      );
      return { pendingId: pendiente.id, antes: aValores(pendiente.payload.antes as Record<string, unknown>), despues: aValores(pendiente.payload.despues as Record<string, unknown>) };
    }),
  );

/** Aplica un cambio confirmado. Solo un gestor: una clave de API no aplica nunca. */
export const aplicarCambioFn = createServerFn({ method: "POST" })
  .validator((bruto: unknown) => entradaAplicar.parse(bruto))
  .handler(({ data: datos }) =>
    runUi<{ estado: "aplicada" | "fallida" | "dudosa"; observado: ValoresCambio }>("escrituras.aplicar", { siteId: datos.siteId, pendingId: datos.pendingId }, async () => {
      const { sesion, web, puedeGestionar } = await seccion(datos.siteId);
      if (!puedeGestionar) throw new SeoPermissionError();
      const pendiente = await sesion.data.writes.get(datos.pendingId);
      if (!pendiente || pendiente.siteId !== web.id) throw new SiteNotFoundError();
      const r = await aplicarCambio({ data: sesion.data, acciones: escrituras() }, { pendingId: datos.pendingId, actor: { kind: "usuario", id: sesion.userId } });
      return { estado: r.estado, observado: aValores(r.observado) };
    }),
  );
