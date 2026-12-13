import { createServerFn } from "@tanstack/react-start";
import { entradaCambiarFuncionSchema, entradaConsumoSchema, type ResultadoCambioUi, entradaValorarEncendidoSchema, type ConsumoUi, type ValoracionEncendidoUi } from "../../shared/consumo-ui";
import { leerConsumoDeWeb, valorarEncendido } from "../seo/consumo-lectura";
import { runUi } from "./run-ui";
import { compartidos } from "./seo-functions";
import { getLogger } from "../logger";
import { esGestorDeEspacio } from "../../shared/roles";
import { ConsumoSuperaTopeError, SeoPermissionError } from "./ui-errors";
import { exigirWeb, requireSesionConAlcance } from "./session";

/** Sesión de un gestor del espacio con acceso a la web: un colaborador, con el permiso que tenga, nunca ve ni cambia el consumo. */
async function gestorDeWeb(siteId: string) {
  const sesion = await requireSesionConAlcance();
  await exigirWeb(sesion, siteId);
  if (!esGestorDeEspacio(sesion.role)) throw new SeoPermissionError();
  return sesion;
}

/** Consumo de datos de pago de una web: estimación por función, gasto real del mes y compromiso del espacio. Solo gestores. */
export const leerConsumo = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ConsumoUi>("consumo.leer", {}, async () => {
      const q = entradaConsumoSchema.parse(bruto);
      await gestorDeWeb(q.siteId);
      const c = compartidos();
      const s = await c.seccion(q.siteId);
      const ahora = new Date();
      return leerConsumoDeWeb({ db: c.dataforseoDeps().db, data: s.data, workspaceId: s.workspaceId, siteId: q.siteId, moduloActivo: s.comun.moduloActivo, ahora, hoyMadrid: c.fechaMadrid(ahora) });
    }),
  );

/** Aviso previo a encender una función: no escribe nada ni llama al proveedor. */
export const valorarEncendidoFuncion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ValoracionEncendidoUi>("consumo.valorar-encendido", {}, async () => {
      const q = entradaValorarEncendidoSchema.parse(bruto);
      await gestorDeWeb(q.siteId);
      const c = compartidos();
      const s = await c.seccion(q.siteId);
      const ahora = new Date();
      return valorarEncendido({ db: c.dataforseoDeps().db, data: s.data, workspaceId: s.workspaceId, siteId: q.siteId, feature: q.feature, ahora, hoyMadrid: c.fechaMadrid(ahora) });
    }),
  );

/**
 * Enciende o apaga una función de pago de la web. Apagar nunca pide confirmación; encender recalcula en el servidor si
 * supera el tope del mes y, si es así, exige `confirmarSuperaTope`. El valor es absoluto, no una alternancia.
 */
export const cambiarFuncion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ResultadoCambioUi>("consumo.cambiar-funcion", {}, async () => {
      const q = entradaCambiarFuncionSchema.parse(bruto);
      const sesion = await gestorDeWeb(q.siteId);
      const c = compartidos();
      const s = await c.seccion(q.siteId);
      const ahora = new Date();
      if (q.enabled && !q.confirmarSuperaTope) {
        const v = await valorarEncendido({ db: c.dataforseoDeps().db, data: s.data, workspaceId: s.workspaceId, siteId: q.siteId, feature: q.feature, ahora, hoyMadrid: c.fechaMadrid(ahora) });
        if (v.superaTope) throw new ConsumoSuperaTopeError(v.proyectadoUsd, v.topeUsd);
      }
      const { previo } = await s.data.seoFeatures.set(q.siteId, q.feature, q.enabled);
      getLogger().info({ evento: "seo.consumo.cambio", usuario: sesion.userId, siteId: q.siteId, feature: q.feature, previo, nuevo: q.enabled, confirmadoSuperaTope: q.confirmarSuperaTope }, "Cambio de una función de pago");
      return { feature: q.feature, enabled: q.enabled, previo };
    }),
  );
