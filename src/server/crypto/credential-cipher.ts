import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Keyring } from "./keyring";

/** Datos que quedan autenticados junto al texto cifrado: moverlo a otro sitio lo invalida. */
export type CredentialContext =
  | { tipo: "conexion"; workspaceId: string; siteId: string; connectionId: string }
  | { tipo: "cuenta"; workspaceId: string; accountId: string }
  /** Verificador PKCE de un flujo OAuth en curso (`oauth_state`). */
  | { tipo: "oauth"; workspaceId: string; stateId: string };

/** El mensaje nunca incluye el texto cifrado, el claro ni la clave. */
export class CredentialCipherError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "CredentialCipherError";
  }
}

const NONCE_BYTES = 12; // 96 bits
const TAG_BYTES = 16;
const FORMATO = /^v(\d+):([A-Za-z0-9_-]+):([A-Za-z0-9_-]*):([A-Za-z0-9_-]+)$/;

/** AAD distinto por tipo: un valor de un tipo no descifra como otro. */
const aad = (contexto: CredentialContext) =>
  Buffer.from(JSON.stringify(partesDeAad(contexto)), "utf8");

function partesDeAad(contexto: CredentialContext): string[] {
  switch (contexto.tipo) {
    case "conexion":
      return ["atalaya.connection", contexto.workspaceId, contexto.siteId, contexto.connectionId];
    case "cuenta":
      return ["atalaya.provider_account", contexto.workspaceId, contexto.accountId];
    case "oauth":
      return ["atalaya.oauth_state", contexto.workspaceId, contexto.stateId];
  }
}

/** Cifra con AES-256-GCM y la clave activa. Formato `v<versión>:<nonce>:<texto cifrado>:<tag>` en base64url. */
export function encryptCredentials(claro: string, contexto: CredentialContext, llavero: Keyring): string {
  const { version, key } = llavero.active;
  const nonce = randomBytes(NONCE_BYTES);
  const cifrador = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG_BYTES });
  cifrador.setAAD(aad(contexto));
  const cifrado = Buffer.concat([cifrador.update(claro, "utf8"), cifrador.final()]);
  const tag = cifrador.getAuthTag();
  return `v${version}:${nonce.toString("base64url")}:${cifrado.toString("base64url")}:${tag.toString("base64url")}`;
}

/** Versión de clave con la que se cifró el valor, o `undefined` si el formato no es válido. */
export function keyVersionOf(sellado: string): number | undefined {
  const partes = FORMATO.exec(sellado);
  return partes ? Number(partes[1]) : undefined;
}

export function decryptCredentials(sellado: string, contexto: CredentialContext, llavero: Keyring): string {
  const partes = FORMATO.exec(sellado);
  if (!partes) throw new CredentialCipherError("Las credenciales guardadas no tienen un formato válido.");
  const [, version, nonceB64, cifradoB64, tagB64] = partes;
  const key = llavero.get(Number(version));
  if (!key) throw new CredentialCipherError(`La clave maestra de la versión ${version} no está en el llavero.`);

  const nonce = Buffer.from(nonceB64!, "base64url");
  const tag = Buffer.from(tagB64!, "base64url");
  if (nonce.length !== NONCE_BYTES || tag.length !== TAG_BYTES) {
    throw new CredentialCipherError("Las credenciales guardadas no tienen un formato válido.");
  }
  try {
    const descifrador = createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG_BYTES });
    descifrador.setAAD(aad(contexto));
    descifrador.setAuthTag(tag);
    return Buffer.concat([descifrador.update(Buffer.from(cifradoB64!, "base64url")), descifrador.final()]).toString("utf8");
  } catch {
    throw new CredentialCipherError(
      "No se pudieron descifrar las credenciales: la clave no coincide o el valor pertenece a otra conexión o cuenta.",
    );
  }
}

/** Vuelve a cifrar con la clave activa. Devuelve el mismo valor si ya la usa. */
export function reencryptCredentials(sellado: string, contexto: CredentialContext, llavero: Keyring): string {
  if (keyVersionOf(sellado) === llavero.activeVersion) return sellado;
  return encryptCredentials(decryptCredentials(sellado, contexto, llavero), contexto, llavero);
}
