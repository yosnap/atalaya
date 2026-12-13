import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { esGestorDeEspacio } from "../../shared/roles";
import { tipoCambioSchema } from "../../shared/seo";
import { runUi } from "./run-ui";
import { requireSesionConAlcance, requireSesionDePanel } from "./session";
import { SeoPermissionError } from "./ui-errors";

const entradaTipoCambio = z.object({ tasa: tipoCambioSchema });

export interface TipoCambioUi {
  puedeGestionar: boolean;
  /** Euros por dólar. */
  tasa: number;
}

/** Tipo de cambio fijo del espacio; lo lee cualquier pantalla que muestre importes. */
export const getTipoCambio = createServerFn({ method: "GET" }).handler(() =>
  runUi<TipoCambioUi>("costes.leer-tipo-cambio", {}, async () => {
    const sesion = await requireSesionDePanel();
    const ajustes = await sesion.data.settings.get();
    return { puedeGestionar: esGestorDeEspacio(sesion.role), tasa: ajustes.usdEurRate };
  }),
);

/** Guarda el tipo de cambio. Solo gestores; sin ninguna llamada externa. */
export const guardarTipoCambio = createServerFn({ method: "POST" })
  .validator((bruto: unknown) => bruto)
  .handler(({ data: bruto }) =>
    runUi<TipoCambioUi>("costes.guardar-tipo-cambio", {}, async () => {
      const sesion = await requireSesionConAlcance();
      if (!esGestorDeEspacio(sesion.role)) throw new SeoPermissionError();
      const entrada = entradaTipoCambio.parse(bruto);
      const ajustes = await sesion.data.settings.setUsdEurRate(entrada.tasa);
      return { puedeGestionar: true, tasa: ajustes.usdEurRate };
    }),
  );
