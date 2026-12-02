import { createServerFn } from "@tanstack/react-start";
import { esGestorDeEspacio } from "../../shared/roles";
import { getAuthDatabase } from "../db";
import { resolveBranding, saveBranding } from "../reports/branding";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";
import { MarcaPermissionError } from "./ui-errors";

export interface MarcaUi {
  puedeGestionar: boolean;
  /** `false` si el espacio todavía no ha guardado una marca: los informes llevan solo el nombre del espacio. */
  configurada: boolean;
  nombre: string;
  logo: string | null;
}

export const getMarca = createServerFn({ method: "GET" }).handler(() =>
  runUi<MarcaUi>("marca.leer", {}, async () => {
    const sesion = await requireSesionDePanel();
    const guardada = await sesion.data.reportBranding.get();
    const marca = await resolveBranding(getAuthDatabase(), sesion.data, sesion.workspaceId);
    return { puedeGestionar: esGestorDeEspacio(sesion.role), configurada: guardada !== undefined, nombre: marca.nombre, logo: marca.logo };
  }),
);

/** Guarda nombre y logo. El logo no entra en el registro: solo se anota qué acción se hizo. */
export const guardarMarca = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("marca.guardar", {}, async () => {
      const sesion = await requireSesionDePanel();
      if (!esGestorDeEspacio(sesion.role)) throw new MarcaPermissionError();
      await saveBranding(sesion.data, bruto);
      return { guardada: true };
    }),
  );
