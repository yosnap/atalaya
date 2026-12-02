import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { esGestorDeEspacio } from "../../shared/roles";
import { connectMetaSystemUser, revokeMetaAccount } from "../oauth/meta";
import { META_RESULT_MESSAGES } from "../oauth/meta-config";
import { getGoogleDeps, getGoogleTokens, getMetaDeps, getTikTokDeps } from "../oauth/runtime";
import { disconnectGoogleAccount } from "../oauth/google";
import { revokeTikTokAccount } from "../oauth/tiktok";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";
import { ConexionPermissionError } from "./ui-errors";

async function gestorDeEspacio() {
  const sesion = await requireSesionDePanel();
  if (!esGestorDeEspacio(sesion.role)) throw new ConexionPermissionError();
  return sesion;
}

const entradaMeta = z.object({ token: z.string().trim().min(1, "Pega el token del usuario del sistema.").max(2000), label: z.string().trim().max(120).optional() });
const entradaCuenta = z.object({ accountId: z.uuid() });

/** Conecta Meta Ads con el token de un usuario del sistema pegado por el administrador (solo propietario o administrador). */
export const conectarMeta = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaMeta.parse(entrada))
  .handler(({ data: entrada }) =>
    // El token no se registra: solo la presencia de etiqueta.
    runUi("meta.conectar", { conEtiqueta: entrada.label !== undefined }, async () => {
      const sesion = await gestorDeEspacio();
      const { result, accountId } = await connectMetaSystemUser(getMetaDeps(), { userId: sesion.userId, workspaceId: sesion.workspaceId, token: entrada.token, ...(entrada.label ? { label: entrada.label } : {}) });
      return { result, message: META_RESULT_MESSAGES[result], accountId: accountId ?? null };
    }),
  );

/** Desconecta la cuenta de Meta del espacio; conserva las métricas. */
export const desconectarMeta = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaCuenta.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("meta.desconectar", entrada, async () => {
      const sesion = await gestorDeEspacio();
      await revokeMetaAccount(getMetaDeps(), { workspaceId: sesion.workspaceId, accountId: entrada.accountId });
      return { desconectada: true };
    }),
  );

/** Desconecta la cuenta de TikTok del espacio; conserva las métricas. */
export const desconectarTikTok = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaCuenta.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("tiktok.desconectar", entrada, async () => {
      const sesion = await gestorDeEspacio();
      await revokeTikTokAccount(getTikTokDeps().oauth, { workspaceId: sesion.workspaceId, accountId: entrada.accountId });
      return { desconectada: true };
    }),
  );

/** Desconecta la cuenta de Google (incluido Google Ads) del espacio; conserva las métricas. */
export const desconectarGoogleAds = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaCuenta.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("google-ads.desconectar", entrada, async () => {
      const sesion = await gestorDeEspacio();
      const tokens = getGoogleTokens();
      await disconnectGoogleAccount({ ...getGoogleDeps().oauth, ...(tokens ? { tokens } : {}) }, { workspaceId: sesion.workspaceId, accountId: entrada.accountId });
      return { desconectada: true };
    }),
  );
