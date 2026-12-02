import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getGoogleDeps } from "../oauth/runtime";
import { linkCloudflareZone, listCloudflareZones, unlinkCloudflareZone, type CloudflareZoneDeps } from "../sources/cloudflare/zones";
import { esGestorDeEspacio } from "../../shared/roles";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";
import { ConexionPermissionError } from "./ui-errors";

/** Token de la API de Cloudflare: solo caracteres de token, sin espacios. Nunca se registra. */
const token = z
  .string()
  .trim()
  .min(20, "Pega el token completo de Cloudflare.")
  .max(200, "El token de Cloudflare es más corto que eso. Revisa que has pegado solo el token.")
  .regex(/^[A-Za-z0-9_-]+$/, "El token solo lleva letras, números, guiones y guiones bajos. Revisa que no sobran espacios ni comillas.");

const entradaListado = z.object({ siteId: z.uuid(), token });
const entradaVinculo = entradaListado.extend({ zoneId: z.string().trim().regex(/^[a-f0-9]{32}$/, "Elige una zona de la lista.") });
const entradaDesvinculo = z.object({ connectionId: z.uuid() });

function cloudflareDeps(): CloudflareZoneDeps {
  const { oauth } = getGoogleDeps();
  return { db: oauth.db, getData: oauth.getData, transport: oauth.transport };
}

async function gestorDeEspacio() {
  const sesion = await requireSesionDePanel();
  if (!esGestorDeEspacio(sesion.role)) throw new ConexionPermissionError();
  return sesion;
}

/** Verifica el token pegado y lista las zonas de Cloudflare que ve. El token no se guarda ni se registra. */
export const listarZonasCloudflare = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    // Se valida dentro de runUi para que un campo inválido vuelva junto a su campo y quede registrado.
    runUi("cloudflare.listar-zonas", {}, async () => {
      const entrada = entradaListado.parse(data);
      const sesion = await gestorDeEspacio();
      const zonas = await listCloudflareZones(cloudflareDeps(), { workspaceId: sesion.workspaceId, siteId: entrada.siteId, token: entrada.token });
      return { items: zonas.map((z) => ({ id: z.zoneId, label: z.name, detail: z.accountName })) };
    }),
  );

/** Enlaza una zona a una web con el token pegado (cifrado en la conexión) y pide el relleno inicial. */
export const vincularZonaCloudflare = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    runUi("cloudflare.vincular-zona", {}, async () => {
      const entrada = entradaVinculo.parse(data);
      const sesion = await gestorDeEspacio();
      const { connection, backfillRequested } = await linkCloudflareZone(cloudflareDeps(), { ...entrada, workspaceId: sesion.workspaceId });
      return { connectionId: connection.id, label: connection.resourceLabel, backfillRequested };
    }),
  );

/** Desvincula Cloudflare de una web: descarta el token y conserva las métricas. */
export const desvincularZonaCloudflare = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaDesvinculo.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("cloudflare.desvincular-zona", entrada, async () => {
      const sesion = await gestorDeEspacio();
      await unlinkCloudflareZone(cloudflareDeps(), { workspaceId: sesion.workspaceId, connectionId: entrada.connectionId });
      return { desvinculada: true };
    }),
  );
