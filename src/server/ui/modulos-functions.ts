import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { esGestorDeEspacio } from "../../shared/roles";
import { MODULES, type ModuleName } from "../../shared/modules";
import { SiteNotFoundError } from "../db";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { SeoPermissionError } from "./ui-errors";

export interface ModuloUi {
  modulo: ModuleName;
  nombre: string;
  descripcion: string;
  /** Interruptor del espacio: si está apagado, la web no puede leer aunque lo encienda. */
  espacio: boolean;
  /** Interruptor de esta web. */
  web: boolean;
  /** Activo de verdad: espacio y web encendidos. */
  activo: boolean;
}

export interface ModulosUi {
  web: { id: string; name: string; domain: string };
  puedeGestionar: boolean;
  modulos: ModuloUi[];
}

const NOMBRE: Record<ModuleName, string> = { seo: "SEO", analiticas: "Analíticas", campanas: "Campañas" };
const DESCRIPCION: Record<ModuleName, string> = {
  seo: "Search Console, posiciones, auditoría técnica, problemas y el asesor con IA.",
  analiticas: "GA4, GTM, Cloudflare, Clarity, etiquetas, alertas y objetivos.",
  campanas: "Cuentas de anuncios, inversión, conversiones y cruce con GA4.",
};

const entradaWeb = z.object({ siteId: z.uuid() });
const entradaCambio = z.object({ siteId: z.uuid(), modulo: z.enum(MODULES), activo: z.boolean() });

async function seccion(siteId: string) {
  const sesion = await requireSesionConAlcance();
  const web = await exigirWeb(sesion, siteId);
  if (!web) throw new SiteNotFoundError();
  return { sesion, web, puedeGestionar: esGestorDeEspacio(sesion.role) };
}

/** Estado de los tres módulos en una web: qué está encendido en el espacio y qué en la web. */
export const getModulosWeb = createServerFn({ method: "GET" })
  .validator((bruto: unknown) => entradaWeb.parse(bruto))
  .handler(({ data: datos }) =>
    runUi<ModulosUi>("modulos.leer", { siteId: datos.siteId }, async () => {
      const { sesion, web, puedeGestionar } = await seccion(datos.siteId);
      const [espacio, sitio] = await Promise.all([sesion.data.modules.listEnabledForWorkspace(), sesion.data.modules.listEnabledForSite(web.id)]);
      return {
        web: { id: web.id, name: web.name, domain: web.domain },
        puedeGestionar,
        modulos: MODULES.map((modulo) => ({
          modulo,
          nombre: NOMBRE[modulo],
          descripcion: DESCRIPCION[modulo],
          espacio: espacio.has(modulo),
          web: sitio.has(modulo),
          activo: espacio.has(modulo) && sitio.has(modulo),
        })),
      };
    }),
  );

/**
 * Enciende o apaga un módulo en esta web. Al encenderlo se enciende también el del espacio: activar «Campañas» en una
 * web es una acción que se entiende así, y no cambia el estado de las demás webs, que tienen su propio interruptor.
 * Al apagarlo solo se apaga el de la web.
 */
export const setModuloWeb = createServerFn({ method: "POST" })
  .validator((bruto: unknown) => entradaCambio.parse(bruto))
  .handler(({ data: datos }) =>
    runUi<{ activo: boolean }>("modulos.cambiar", { siteId: datos.siteId, modulo: datos.modulo, activo: datos.activo }, async () => {
      const { sesion, web, puedeGestionar } = await seccion(datos.siteId);
      if (!puedeGestionar) throw new SeoPermissionError();
      if (datos.activo) await sesion.data.modules.setForWorkspace(datos.modulo, true);
      await sesion.data.modules.setForSite(web.id, datos.modulo, datos.activo);
      return { activo: datos.activo };
    }),
  );
