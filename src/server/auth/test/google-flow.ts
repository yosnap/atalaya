import { createSign, generateKeyPairSync } from "node:crypto";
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

const CLAVE_GOOGLE = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KID = "clave-de-prueba";

/** JWT RS256 con la clave de prueba, con el emisor y la audiencia que Google pone en un `idToken` real. */
function firmarIdToken(perfil: GoogleProfile): string {
  const cabecera = base64Url({ alg: "RS256", typ: "JWT", kid: KID });
  const ahora = Math.floor(Date.now() / 1000);
  const carga = base64Url({ iss: "https://accounts.google.com", aud: GOOGLE.clientId, sub: "google-sub-1", name: "Persona", iat: ahora, exp: ahora + 3600, ...perfil });
  const firma = createSign("RSA-SHA256").update(`${cabecera}.${carga}`).sign(CLAVE_GOOGLE.privateKey).toString("base64url");
  return `${cabecera}.${carga}.${firma}`;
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
      if (url.includes("oauth2/v3/certs")) return Response.json({ keys: [{ ...CLAVE_GOOGLE.publicKey.export({ format: "jwk" }), kid: KID, alg: "RS256", use: "sig" }] });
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

/** Inicio de sesión social directo con `idToken`, sin redirección a Google. */
export async function entrarConIdToken(auth: Auth, perfil: GoogleProfile, opciones: { sinFirma?: boolean } = {}): Promise<Response> {
  const firmado = stubGoogle(perfil);
  const idToken = opciones.sinFirma ? `${firmado.split(".").slice(0, 2).join(".")}.firma-falsa` : firmado;
  return auth.handler(
    new Request(`${TEST_ORIGIN}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: TEST_ORIGIN },
      body: JSON.stringify({ provider: "google", idToken: { token: idToken } }),
    }),
  );
}
