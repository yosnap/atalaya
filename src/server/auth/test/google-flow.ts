import { vi } from "vitest";
import type { Auth } from "../create-auth";
import { TEST_ORIGIN, cookieHeader } from "./helpers";

export const GOOGLE = { clientId: "id-de-prueba", clientSecret: "secreto-de-google-de-prueba" };

export interface GoogleProfile {
  email: string;
  email_verified: boolean;
}

function base64Url(objeto: unknown): string {
  return Buffer.from(JSON.stringify(objeto)).toString("base64url");
}

/** JWT con el emisor y la audiencia que Google pone en un `idToken` real; la firma no se verifica en el flujo por redirección. */
function firmarIdToken(perfil: GoogleProfile): string {
  const cabecera = base64Url({ alg: "none", typ: "JWT" });
  const ahora = Math.floor(Date.now() / 1000);
  const carga = base64Url({ iss: "https://accounts.google.com", aud: GOOGLE.clientId, sub: "google-sub-1", name: "Persona", iat: ahora, exp: ahora + 3600, ...perfil });
  return `${cabecera}.${carga}.firma-de-prueba`;
}

/** Simula solo los endpoints de Google; el resto de peticiones sigue el camino real. */
export function stubGoogle(perfil: GoogleProfile) {
  const idToken = firmarIdToken(perfil);
  const fetchReal = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const url = String(entrada instanceof Request ? entrada.url : entrada);
      if (url.includes("oauth2.googleapis.com/token")) {
        return Response.json({ access_token: "token-de-acceso", refresh_token: "token-de-refresco", id_token: idToken, expires_in: 3600, token_type: "Bearer" });
      }
      if (url.includes("googleapis.com")) return Response.json({ sub: "google-sub-1", name: "Persona", ...perfil });
      return fetchReal(entrada, init);
    }),
  );
  return idToken;
}

export interface FlowOptions {
  /** Ruta que arranca el flujo: `/sign-in/social` (por defecto) o `/link-social`. */
  inicio?: "/sign-in/social" | "/link-social";
  /** Cookie de una sesión ya iniciada (necesaria en `/link-social`). */
  cookieSesion?: string;
}

/** Recorre el flujo real de Google: arranque (inicio de sesión o enlace) y callback con el estado emitido. */
export async function entrarConGoogle(auth: Auth, perfil: GoogleProfile, opciones: FlowOptions = {}): Promise<Response> {
  const cabeceras: Record<string, string> = { "content-type": "application/json", origin: TEST_ORIGIN };
  if (opciones.cookieSesion) cabeceras.cookie = opciones.cookieSesion;
  const inicio = await auth.handler(
    new Request(`${TEST_ORIGIN}/api/auth${opciones.inicio ?? "/sign-in/social"}`, {
      method: "POST",
      headers: cabeceras,
      body: JSON.stringify({ provider: "google", callbackURL: "/" }),
    }),
  );
  const { url } = (await inicio.json()) as { url: string };
  const state = new URL(url).searchParams.get("state");
  const cookies = [opciones.cookieSesion, cookieHeader(inicio)].filter(Boolean).join("; ");
  stubGoogle(perfil);
  return auth.handler(new Request(`${TEST_ORIGIN}/api/auth/callback/google?code=codigo&state=${state}`, { headers: { cookie: cookies, origin: TEST_ORIGIN } }));
}
