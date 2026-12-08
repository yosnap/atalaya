import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { InicioUi } from "@/shared/ui-contract";
import { esGestorDeEspacio } from "@/shared/roles";
import { leerInicio } from "./inicio-agregado";
import { runUi } from "./run-ui";
import { AnaliticasPermissionError } from "./ui-errors";
import { requireSesionConAlcance } from "./session";

/** Portada de inicio: una sola llamada con todo lo que la pantalla necesita. */
export const getInicio = createServerFn({ method: "GET" }).handler(() =>
  runUi<InicioUi>("inicio.leer", {}, async () => {
    const sesion = await requireSesionConAlcance();
    // Un colaborador solo ve sus webs también en la portada.
    return leerInicio(sesion.data, sesion.role, new Date(), sesion.permisosPorWeb);
  }),
);

/** Marca como vistas las alertas del espacio (todas las no vistas o las indicadas). Solo gestores. */
export const marcarAlertasVistas = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => z.object({ ids: z.array(z.uuid()).max(500).optional() }).parse(entrada ?? {}))
  .handler(({ data: entrada }) =>
    runUi<{ actualizadas: number }>("inicio.marcar_alertas_vistas", {}, async () => {
      const sesion = await requireSesionConAlcance();
      if (!esGestorDeEspacio(sesion.role)) throw new AnaliticasPermissionError();
      const actualizadas = await sesion.data.alerts.events.markSeenByWorkspace(entrada.ids);
      return { actualizadas };
    }),
  );