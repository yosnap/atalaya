import { createServerFn } from "@tanstack/react-start";
import { entradaContadoresBarra, type ContadoresBarraUi } from "../../shared/contadores-barra";
import { contadoresDeWeb } from "./contadores-barra";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";

/**
 * Contadores de la barra y rastreo en curso de la web, en una sola llamada. Solo para gestores: un colaborador
 * no ve las secciones contadas, así que recibe el resultado vacío sin consultar nada.
 */
export const getContadoresBarra = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ContadoresBarraUi>("barra.contadores", {}, async () => {
      const { siteId } = entradaContadoresBarra.parse(bruto);
      const sesion = await requireSesionConAlcance();
      const web = await exigirWeb(sesion, siteId);
      return contadoresDeWeb(sesion.data, sesion.role, web.id);
    }),
  );
