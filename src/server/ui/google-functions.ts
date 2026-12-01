import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { disconnectGoogleAccount } from "../oauth/google";
import { getGoogleDeps, getGoogleTokens } from "../oauth/runtime";
import { esGestorDeEspacio } from "../../shared/roles";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";
import { ConexionPermissionError } from "./ui-errors";

const entradaDesconexion = z.object({ accountId: z.uuid() });

/** Desconecta una cuenta de Google del espacio (solo propietario o administrador). Conserva las métricas. */
export const desconectarGoogle = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaDesconexion.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("google.desconectar", { accountId: entrada.accountId }, async () => {
      const sesion = await requireSesionDePanel();
      if (!esGestorDeEspacio(sesion.role)) throw new ConexionPermissionError();
      const tokens = getGoogleTokens();
      return disconnectGoogleAccount({ ...getGoogleDeps().oauth, ...(tokens ? { tokens } : {}) }, { workspaceId: sesion.workspaceId, accountId: entrada.accountId });
    }),
  );
