import type { Logger } from "pino";
import { z } from "zod";
import type { Database, WorkspaceData } from "../../db";
import type { ProviderAccountSummary } from "../../db/repositories/provider-accounts";
import { getLogger } from "../../logger";
import type { ConnectorTransport } from "../../connectors/connector";
import { createGooglePublicRequester } from "./requester";

/**
 * Cuenta de las APIs públicas de Google (CrUX y PageSpeed) por espacio: una clave de Google Cloud, cifrada en
 * reposo como las credenciales de DataForSEO. Vive en Integraciones, no en una variable de entorno global: cada
 * espacio aporta la suya y la clave nunca vuelve al cliente.
 */

export const googleAccountInputSchema = z.object({
  apiKey: z.string().trim().min(1, "Pega la clave de la API de Google."),
});

const credencialesSchema = z.object({ apiKey: z.string().min(1) });

/** La clave no es válida, o el proyecto de Google no tiene la API de CrUX activada: la API no los distingue de
 * forma fiable para quien configura, así que el mensaje cubre los dos casos. */
export class GooglePublicKeyInvalidError extends Error {
  constructor() {
    super("La clave no es válida, o el proyecto de Google no tiene la API de CrUX activada. Compruébalo en Google Cloud y vuelve a intentarlo.");
    this.name = "GooglePublicKeyInvalidError";
  }
}

/** La verificación no pudo hacerse (red): no se guarda nada y se avisa para reintentar. */
export class GooglePublicKeyTransientError extends Error {
  constructor() {
    super("No se ha podido verificar la clave contra Google. Inténtalo de nuevo en un momento.");
    this.name = "GooglePublicKeyTransientError";
  }
}

export interface GooglePublicDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  logger?: Logger;
}

export interface GooglePublicAccountState {
  configurada: boolean;
  /** Cuándo se guardó/verificó por última vez, en ISO. La clave no se devuelve nunca, ni siquiera enmascarada. */
  verificadaEl: string | null;
  enabled: boolean;
  status: "activa" | "error" | "revocada" | null;
}

async function cuentaDe(data: WorkspaceData): Promise<ProviderAccountSummary | undefined> {
  return (await data.providerAccounts.list("google_public"))[0];
}

const estaActiva = (c: ProviderAccountSummary | undefined): c is ProviderAccountSummary => c !== undefined && c.enabled && c.status === "activa" && c.hasCredentials;

/** Origen con datos de campo conocidos: sirve para comprobar que la clave se acepta, no que el origen tenga datos. */
const ORIGEN_VERIFICACION = "https://web.dev";

/** Guarda la clave tras comprobarla contra CrUX. Si falla la verificación no se guarda nada (como DataForSEO). */
async function verificarClave(deps: GooglePublicDeps, workspaceId: string, apiKey: string): Promise<void> {
  const pedir = createGooglePublicRequester({ transport: deps.transport, apiKey });
  let respuesta: { status: number };
  try {
    respuesta = await pedir(
      { workspaceId },
      {
        url: "https://chromeuxreport.googleapis.com/v1/records:queryRecord",
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ origin: ORIGEN_VERIFICACION, formFactor: "DESKTOP", metrics: ["largest_contentful_paint"] }),
      },
    );
  } catch {
    throw new GooglePublicKeyTransientError();
  }
  // 200: la clave se aceptó. 404: el origen no tiene datos de campo, pero la clave también funcionó.
  if (respuesta.status === 200 || respuesta.status === 404) return;
  // 5xx: fallo temporal de Google, no de la clave; se reintenta. El resto (4xx): la clave o el proyecto no valen.
  if (respuesta.status >= 500) throw new GooglePublicKeyTransientError();
  throw new GooglePublicKeyInvalidError();
}

/** Estado de la cuenta para la interfaz: si hay clave, cuándo se verificó. Nunca la clave. */
export async function getGoogleAccountState(deps: GooglePublicDeps, workspaceId: string): Promise<GooglePublicAccountState> {
  const cuenta = await cuentaDe(deps.getData(workspaceId));
  return {
    configurada: estaActiva(cuenta),
    verificadaEl: cuenta?.updatedAt ? cuenta.updatedAt.toISOString() : null,
    enabled: cuenta?.enabled ?? false,
    status: cuenta?.status ?? null,
  };
}

/**
 * La clave del espacio para las lecturas (CrUX, PageSpeed): `undefined` si no hay cuenta activa, que es lo que el
 * lector ya trata como «sin clave» (no hace ninguna petición). Descifra con el keyring, como DataForSEO.
 */
export async function getGooglePublicKey(deps: GooglePublicDeps, workspaceId: string): Promise<string | undefined> {
  const data = deps.getData(workspaceId);
  const cuenta = await cuentaDe(data);
  if (!estaActiva(cuenta)) return undefined;
  const sellado = await data.providerAccounts.readCredentials(cuenta.id);
  if (!sellado) return undefined;
  try {
    const parsed = credencialesSchema.safeParse(JSON.parse(sellado));
    return parsed.success ? parsed.data.apiKey : undefined;
  } catch {
    return undefined;
  }
}

/** Guarda la clave verificada, cifrada. Reutiliza la fila si ya existía (revocada incluida) y la reactiva. */
export async function saveGoogleAccount(deps: GooglePublicDeps, input: { workspaceId: string; userId?: string; apiKey: string }): Promise<GooglePublicAccountState> {
  const datos = googleAccountInputSchema.parse(input);
  await verificarClave(deps, input.workspaceId, datos.apiKey);
  const logger = deps.logger ?? getLogger();
  const data = deps.getData(input.workspaceId);
  const existente = await cuentaDe(data);
  const credenciales = JSON.stringify({ apiKey: datos.apiKey });
  if (existente) {
    await data.providerAccounts.reconnect(existente.id, { credentials: credenciales, scopesGranted: [] });
    await data.providerAccounts.setEnabled(existente.id, true);
  } else {
    await data.providerAccounts.create({ provider: "google_public", label: "Google Cloud (APIs públicas)", credentials: credenciales, createdBy: input.userId });
  }
  logger.info({ evento: "google_public.cuenta.guardada", workspaceId: input.workspaceId }, "Clave de las APIs públicas de Google guardada");
  return getGoogleAccountState(deps, input.workspaceId);
}

/** Quitar = revocar (como DataForSEO): la fila se queda para el rastro, pero deja de usarse. */
export async function removeGoogleAccount(deps: GooglePublicDeps, workspaceId: string): Promise<GooglePublicAccountState> {
  const data = deps.getData(workspaceId);
  const cuenta = await cuentaDe(data);
  if (cuenta) await data.providerAccounts.markRevoked(cuenta.id);
  (deps.logger ?? getLogger()).info({ evento: "google_public.cuenta.quitada", workspaceId }, "Clave de las APIs públicas de Google quitada");
  return getGoogleAccountState(deps, workspaceId);
}