import { createServerFn } from "@tanstack/react-start";
import { entradaConsumoSchema, entradaValorarEncendidoSchema, type ConsumoUi, type ValoracionEncendidoUi } from "../../shared/consumo-ui";
import { leerConsumoDeWeb, valorarEncendido } from "../seo/consumo-lectura";
import { runUi } from "./run-ui";
import { compartidos } from "./seo-functions";
import { exigirWeb, requireSesionConAlcance } from "./session";

/** Consumo de datos de pago de una web: estimación por función, gasto real del mes y compromiso del espacio. Solo gestores. */
export const leerConsumo = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ConsumoUi>("consumo.leer", {}, async () => {
      const q = entradaConsumoSchema.parse(bruto);
      await exigirWeb(await requireSesionConAlcance(), q.siteId);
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
      await exigirWeb(await requireSesionConAlcance(), q.siteId);
      const c = compartidos();
      const s = await c.seccion(q.siteId);
      const ahora = new Date();
      return valorarEncendido({ db: c.dataforseoDeps().db, data: s.data, workspaceId: s.workspaceId, siteId: q.siteId, feature: q.feature, ahora, hoyMadrid: c.fechaMadrid(ahora) });
    }),
  );
