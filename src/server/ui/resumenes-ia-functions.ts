import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { esGestorDeEspacio } from "../../shared/roles";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";
import { ResumenesIaPermissionError } from "./ui-errors";

export interface ResumenesIaUi {
  puedeGestionar: boolean;
  activo: boolean;
}

const entrada = z.object({ activo: z.boolean() });

export const getResumenesIa = createServerFn({ method: "GET" }).handler(() =>
  runUi<ResumenesIaUi>("resumenes-ia.leer", {}, async () => {
    const sesion = await requireSesionDePanel();
    const ajustes = await sesion.data.settings.get();
    return { puedeGestionar: esGestorDeEspacio(sesion.role), activo: ajustes.aiSummariesEnabled };
  }),
);

/** Activa o desactiva los resúmenes por IA del espacio. Apagados, no sale ninguna petición al proveedor. */
export const guardarResumenesIa = createServerFn({ method: "POST" })
  .validator((bruto: unknown) => bruto)
  .handler(({ data: bruto }) =>
    runUi<ResumenesIaUi>("resumenes-ia.guardar", {}, async () => {
      const sesion = await requireSesionDePanel();
      if (!esGestorDeEspacio(sesion.role)) throw new ResumenesIaPermissionError();
      const { activo } = entrada.parse(bruto);
      const ajustes = await sesion.data.settings.setAiSummariesEnabled(activo);
      return { puedeGestionar: true, activo: ajustes.aiSummariesEnabled };
    }),
  );
