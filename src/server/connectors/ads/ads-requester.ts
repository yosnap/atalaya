import { createHmac } from "node:crypto";
import type { Database } from "../../db";
import { createGuardedRequester, type ConnectorScope, type ConnectorTransport } from "../connector";
import { withReadAllowlist } from "../read-endpoints";
import {
  AuthExpiredError,
  NotFoundError,
  PermissionDeniedError,
  QuotaExceededError,
  RequestRejectedError,
  TransientError,
  errorFromStatus,
} from "../source-reader";
import type { AdPlatform } from "../../../shared/campaigns";
import { META_PERMISSION_CODES, META_QUOTA_CODES, TIKTOK_AUTH_CODES, TIKTOK_PERMISSION_CODES, TIKTOK_QUOTA_CODES } from "./constants";
import { assertReadOnlyGaql } from "./gaql";

/** Credenciales de una cuenta de anuncios, ya descifradas. Solo viven en memoria durante la llamada. */
export type AdsCredentials =
  | { platform: "google_ads"; accessToken: string; developerToken: string; loginCustomerId?: string }
  | { platform: "meta_ads"; accessToken: string; appSecret?: string }
  | { platform: "tiktok_ads"; accessToken: string };

export interface AdsCall {
  url: string;
  method?: "GET" | "POST";
  /** Cuerpo JSON de `searchStream` (Google). */
  body?: string;
  /** Recibe las cabeceras de la respuesta (p. ej. el uso de cuota de Meta) antes de clasificarla. */
  onHeaders?: (cabeceras: Record<string, string>) => void;
}

export interface AdsRequesterDeps {
  transport: ConnectorTransport;
  /** Cerrojo del módulo `campanas`. Si falta se consulta la base de datos con `db`. */
  isActive?: (scope: ConnectorScope) => Promise<boolean> | boolean;
  db?: Database;
}

/** Cuerpo JSON de una respuesta, o `undefined` si no lo es. Nunca lanza con el texto de la respuesta. */
export function parseJson(texto: string): unknown {
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    return undefined;
  }
}

function asRecord(valor: unknown): Record<string, unknown> | undefined {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : undefined;
}

function classifyGoogle(status: number, cuerpo: unknown): Error | undefined {
  const bruto = Array.isArray(cuerpo) ? asRecord(cuerpo[0]) : asRecord(cuerpo);
  const estado = asRecord(bruto?.error)?.status;
  if (estado === "UNAUTHENTICATED") return new AuthExpiredError("La credencial de Google Ads ha caducado o fue revocada.", status);
  if (estado === "PERMISSION_DENIED" && JSON.stringify(bruto).includes("DEVELOPER_TOKEN_NOT_APPROVED")) {
    return new PermissionDeniedError("El token de desarrollador de Google Ads no está aprobado para cuentas reales: solicita el acceso básico en Google Ads.", status);
  }
  if (estado === "PERMISSION_DENIED") return new PermissionDeniedError("Google Ads rechazó el permiso (token de desarrollador o acceso a la cuenta).", status);
  if (estado === "RESOURCE_EXHAUSTED") return new QuotaExceededError("Cuota de Google Ads agotada.", status);
  if (status === 403) return new PermissionDeniedError("Google Ads rechazó el permiso.", status);
  return errorFromStatus(status);
}

function classifyMeta(status: number, cuerpo: unknown): Error | undefined {
  const error = asRecord(asRecord(cuerpo)?.error);
  if (error) {
    const codigo = typeof error.code === "number" ? error.code : undefined;
    const subcodigo = typeof error.error_subcode === "number" ? error.error_subcode : undefined;
    if (codigo === 190) return new AuthExpiredError("El token de Meta ha caducado o fue revocado.", status);
    if (codigo !== undefined && (META_PERMISSION_CODES.has(codigo) || (codigo >= 200 && codigo <= 299))) return new PermissionDeniedError("Meta rechazó el permiso.", status);
    if (codigo !== undefined && META_QUOTA_CODES.has(codigo)) return new QuotaExceededError("Límite de peticiones de Meta alcanzado.", status);
    if (codigo === 100 && subcodigo === 33) return new NotFoundError("La cuenta o el objeto no existe o no es accesible en Meta.", status);
    if (codigo === 1 || codigo === 2) return new TransientError("Fallo pasajero de Meta.", status);
    return new RequestRejectedError(`Meta rechazó la petición (código ${codigo ?? "desconocido"}).`, status);
  }
  return errorFromStatus(status);
}

function classifyTikTok(status: number, cuerpo: unknown): Error | undefined {
  const registro = asRecord(cuerpo);
  const codigo = typeof registro?.code === "number" ? registro.code : undefined;
  if (codigo === undefined) return errorFromStatus(status);
  if (codigo === 0) return undefined;
  if (TIKTOK_AUTH_CODES.has(codigo)) return new AuthExpiredError("El token de TikTok ha caducado o es inválido.", status);
  if (TIKTOK_QUOTA_CODES.has(codigo)) return new QuotaExceededError("Límite de peticiones de TikTok alcanzado.", status);
  if (TIKTOK_PERMISSION_CODES.has(codigo)) return new PermissionDeniedError("TikTok rechazó el permiso.", status);
  if (codigo >= 50000) return new TransientError("Fallo pasajero de TikTok.", status);
  return new RequestRejectedError(`TikTok rechazó la petición (código ${codigo}).`, status);
}

/** Traduce la respuesta de una plataforma en un error tipado sin copiar su cuerpo. */
export function classifyAdsResponse(platform: AdPlatform, status: number, cuerpo: string): Error | undefined {
  const json = parseJson(cuerpo);
  if (platform === "google_ads") return status >= 200 && status < 300 ? undefined : classifyGoogle(status, json);
  if (platform === "meta_ads") return status >= 200 && status < 300 ? undefined : classifyMeta(status, json);
  return classifyTikTok(status, json);
}

/** `appsecret_proof` de Meta: HMAC-SHA256 del token con el secreto de la app, en hexadecimal. */
export function appSecretProof(accessToken: string, appSecret: string): string {
  return createHmac("sha256", appSecret).update(accessToken).digest("hex");
}

/**
 * Valida el enlace `paging.next` de Meta: solo el mismo host y la misma ruta que la llamada actual. Quita
 * cualquier `access_token` o `appsecret_proof` de la consulta (los pone el requester). Devuelve la URL a usar.
 */
export function safeNextUrl(actual: string, siguiente: string): string {
  const base = new URL(actual);
  const next = new URL(siguiente);
  if (next.protocol !== "https:" || next.host !== base.host || next.pathname !== base.pathname || next.username !== "" || next.password !== "") {
    throw new RequestRejectedError("El enlace de paginación apunta fuera de la llamada original.");
  }
  next.searchParams.delete("access_token");
  next.searchParams.delete("appsecret_proof");
  return next.toString();
}

export function sinSecretos(error: unknown, secretos: string[]): unknown {
  if (!(error instanceof Error)) return error;
  let mensaje = error.message;
  for (const secreto of secretos) if (secreto && mensaje.includes(secreto)) mensaje = mensaje.split(secreto).join("[REDACTADO]");
  if (mensaje === error.message) return error;
  // Se limpia el propio error para no perder su clase (los lectores deciden por ella).
  error.message = mensaje;
  error.stack = `${error.name}: ${mensaje}`;
  return error;
}

/**
 * Único camino hacia las plataformas de anuncios: cerrojo del módulo `campanas`, lista cerrada de lectura,
 * credenciales solo en cabeceras (`Authorization`, `developer-token`, `Access-Token`) y errores tipados sin
 * cuerpo de respuesta. Devuelve el JSON ya validado como éxito.
 */
export function createAdsRequester(deps: AdsRequesterDeps) {
  if (!deps.isActive && !deps.db) throw new Error("Hace falta el cerrojo del módulo o la base de datos.");
  const transport = withReadAllowlist(deps.transport);

  return async function call(scope: ConnectorScope, credenciales: AdsCredentials, llamada: AdsCall): Promise<unknown> {
    const secretos = [credenciales.accessToken];
    const headers: Record<string, string> = { accept: "application/json" };
    let url = llamada.url;
    if (credenciales.platform === "google_ads") {
      if (llamada.body !== undefined) {
        const consulta = asRecord(parseJson(llamada.body))?.query;
        if (typeof consulta !== "string") throw new Error("El cuerpo de searchStream debe llevar una consulta.");
        assertReadOnlyGaql(consulta);
      }
      headers["developer-token"] = credenciales.developerToken;
      if (credenciales.loginCustomerId) headers["login-customer-id"] = credenciales.loginCustomerId;
      if (llamada.body !== undefined) headers["content-type"] = "application/json";
      secretos.push(credenciales.developerToken);
    } else if (credenciales.platform === "tiktok_ads") {
      headers["access-token"] = credenciales.accessToken;
    } else if (credenciales.appSecret) {
      const proof = appSecretProof(credenciales.accessToken, credenciales.appSecret);
      const objetivo = new URL(url);
      objetivo.searchParams.set("appsecret_proof", proof);
      url = objetivo.toString();
      secretos.push(proof, credenciales.appSecret);
    }

    const pedir = createGuardedRequester({
      transport,
      module: "campanas",
      ...(deps.isActive ? { isActive: deps.isActive } : { db: deps.db! }),
      // TikTok usa su propia cabecera `Access-Token`; el resto, `Authorization: Bearer`.
      getAuthorization: () => (credenciales.platform === "tiktok_ads" ? undefined : `Bearer ${credenciales.accessToken}`),
    } as Parameters<typeof createGuardedRequester>[0]);

    let respuesta;
    try {
      respuesta = await pedir(scope, { url, method: llamada.method ?? (llamada.body === undefined ? "GET" : "POST"), headers, ...(llamada.body === undefined ? {} : { body: llamada.body }) });
    } catch (error) {
      throw sinSecretos(error, secretos);
    }
    llamada.onHeaders?.(respuesta.headers);
    const fallo = classifyAdsResponse(credenciales.platform, respuesta.status, respuesta.body);
    if (fallo) throw fallo;
    const json = parseJson(respuesta.body);
    if (json === undefined) throw new RequestRejectedError("La respuesta de la plataforma no es JSON.", respuesta.status);
    return json;
  };
}

export type AdsRequester = ReturnType<typeof createAdsRequester>;
