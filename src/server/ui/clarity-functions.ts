import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getGoogleDeps } from "../oauth/runtime";
import { linkClarityProject, unlinkClarityProject, type ClarityLinkDeps } from "../sources/clarity/link";
import { esGestorDeEspacio } from "../../shared/roles";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";
import { ConexionPermissionError } from "./ui-errors";

/** Token de exportación de datos de Clarity (JWT): letras, números, guion, guion bajo y puntos. Nunca se registra. */
const token = z
  .string()
  .trim()
  .min(20, "Pega el token completo de Clarity.")
  .max(4000, "El token de Clarity es más corto que eso. Revisa que has pegado solo el token.")
  .regex(/^[A-Za-z0-9_.-]+$/, "El token solo lleva letras, números, puntos, guiones y guiones bajos. Revisa que no sobran espacios ni comillas.");

const entradaVinculo = z.object({
  siteId: z.uuid(),
  projectId: z.string().trim().regex(/^[A-Za-z0-9]{4,32}$/, "El identificador del proyecto de Clarity lleva solo letras y números (lo ves en la dirección del proyecto)."),
  token,
});
const entradaDesvinculo = z.object({ connectionId: z.uuid() });

function clarityDeps(): ClarityLinkDeps {
  const { oauth } = getGoogleDeps();
  return { db: oauth.db, getData: oauth.getData, transport: oauth.transport };
}

async function gestorDeEspacio() {
  const sesion = await requireSesionDePanel();
  if (!esGestorDeEspacio(sesion.role)) throw new ConexionPermissionError();
  return sesion;
}

/** Enlaza el proyecto de Clarity de una web con el token pegado (verificado y cifrado en la conexión). */
export const vincularProyectoClarity = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    // Se valida dentro de runUi para que un campo inválido vuelva junto a su campo y quede registrado.
    runUi("clarity.vincular-proyecto", {}, async () => {
      const entrada = entradaVinculo.parse(data);
      const sesion = await gestorDeEspacio();
      const { connection } = await linkClarityProject(clarityDeps(), { ...entrada, workspaceId: sesion.workspaceId });
      return { connectionId: connection.id, label: connection.resourceLabel };
    }),
  );

/** Desvincula Clarity de una web: descarta el token y conserva las métricas. */
export const desvincularProyectoClarity = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaDesvinculo.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("clarity.desvincular-proyecto", entrada, async () => {
      const sesion = await gestorDeEspacio();
      await unlinkClarityProject(clarityDeps(), { workspaceId: sesion.workspaceId, connectionId: entrada.connectionId });
      return { desvinculada: true };
    }),
  );
