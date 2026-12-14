import { createServerFn } from "@tanstack/react-start";
import { esGestorDeEspacio } from "../../shared/roles";
import { entradaAnadirExclusionesSchema, entradaExclusionesSchema, entradaQuitarExclusionSchema, type ExclusionesUi, type ResultadoExclusionesUi } from "../../shared/exclusiones-ui";
import { anadirExclusiones, leerExclusionesDeWeb, quitarExclusion } from "../seo/exclusiones";
import { getLogger } from "../logger";
import { runUi } from "./run-ui";
import { compartidos } from "./seo-functions";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { SeoPermissionError } from "./ui-errors";

/** Sesión de un gestor del espacio con acceso a la web: las exclusiones cambian lo que ven todos. */
async function gestorDeWeb(siteId: string) {
  const sesion = await requireSesionConAlcance();
  await exigirWeb(sesion, siteId);
  if (!esGestorDeEspacio(sesion.role)) throw new SeoPermissionError();
  return sesion;
}

const baseDeDatos = () => compartidos().dataforseoDeps().db;

/** Reglas de exclusión de la web, sugerencia de páginas legales y problemas ocultos hoy. */
export const leerExclusiones = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ExclusionesUi>("exclusiones.leer", {}, async () => {
      const q = entradaExclusionesSchema.parse(bruto);
      const sesion = await gestorDeWeb(q.siteId);
      return leerExclusionesDeWeb(baseDeDatos(), { workspaceId: sesion.workspaceId, siteId: q.siteId });
    }),
  );

/** Añade una regla o las páginas legales sugeridas y reaplica las reglas a los problemas guardados. */
export const anadirExclusion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ResultadoExclusionesUi>("exclusiones.anadir", {}, async () => {
      const q = entradaAnadirExclusionesSchema.parse(bruto);
      const sesion = await gestorDeWeb(q.siteId);
      const r = await anadirExclusiones(baseDeDatos(), { workspaceId: sesion.workspaceId, siteId: q.siteId }, { patron: q.patron, legales: q.legales });
      getLogger().info({ evento: "seo.exclusiones.anadir", usuario: sesion.userId, siteId: q.siteId, patron: q.patron ?? null, legales: q.legales, ...r }, "Reglas de exclusión añadidas");
      return r;
    }),
  );

/** Quita una regla (queda desactivada) y reabre los problemas que solo ella ocultaba. */
export const quitarExclusionRegla = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ResultadoExclusionesUi>("exclusiones.quitar", {}, async () => {
      const q = entradaQuitarExclusionSchema.parse(bruto);
      const sesion = await gestorDeWeb(q.siteId);
      const r = await quitarExclusion(baseDeDatos(), { workspaceId: sesion.workspaceId, siteId: q.siteId }, q.id);
      getLogger().info({ evento: "seo.exclusiones.quitar", usuario: sesion.userId, siteId: q.siteId, regla: q.id, ...r }, "Regla de exclusión quitada");
      return r;
    }),
  );
