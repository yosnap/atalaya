import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { REPORT_CODE_LENGTH } from "../../shared/report-schema";
import type { Keyring } from "../crypto/keyring";

/** Etiqueta HKDF de la clave de huellas de los informes. */
export const REPORT_KEY_LABEL = "atalaya-informes-v1";

type KeyringProvider = () => Keyring;
const claveDe = (keyring: KeyringProvider): Buffer => keyring().derive(REPORT_KEY_LABEL);

/** Etiqueta HKDF de la clave que deriva los tokens de enlace. */
export const REPORT_LINK_KEY_LABEL = "atalaya-enlaces-v1";

/**
 * Token del enlace derivado: HMAC-SHA256 del id del enlace con una subclave HKDF del llavero (256 bits, base64url).
 * No se guarda en claro en ningún sitio: se recomputa cuando hace falta reutilizar el enlace. Si se retira la versión
 * más baja del llavero, los enlaces ya emitidos siguen valiendo (se comparan contra el hash guardado); solo se deja de
 * poder recomputar su token, así que `ensureLink` no los reutiliza y emite otro.
 */
export function deriveLinkToken(keyring: KeyringProvider, linkId: string): string {
  return createHmac("sha256", keyring().derive(REPORT_LINK_KEY_LABEL)).update(`link\u0000${linkId}`).digest("base64url");
}

/** Token del enlace aleatorio (enlaces antiguos y pruebas): 32 bytes aleatorios en base64url (256 bits). */
export function newLinkToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Valor de la cookie de sesión del informe. */
export const newSessionToken = newLinkToken;

/** Hash SHA-256 en hexadecimal de un token de enlace o de sesión. En la base solo se guarda esto. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Código de acceso de 6 cifras, uniforme (con ceros a la izquierda). */
export function newAccessCode(): string {
  return randomInt(0, 10 ** REPORT_CODE_LENGTH).toString().padStart(REPORT_CODE_LENGTH, "0");
}

/** Normaliza lo que escribe la persona: sin espacios ni separadores. */
export function normalizeCode(entrada: string): string {
  return entrada.replace(/[\s-]/g, "");
}

export const isWellFormedCode = (codigo: string): boolean => new RegExp(`^[0-9]{${REPORT_CODE_LENGTH}}$`).test(codigo);

/** HMAC del código ligado al enlace: el mismo código en otro enlace da otra huella. */
export function hashCode(keyring: KeyringProvider, linkId: string, codigo: string): string {
  return createHmac("sha256", claveDe(keyring)).update(`code\u0000${linkId}\u0000${codigo}`).digest("hex");
}

/** Compara un código con su huella en tiempo constante. */
export function verifyCode(keyring: KeyringProvider, linkId: string, codigo: string, huella: string): boolean {
  if (!isWellFormedCode(codigo)) return false;
  const esperada = Buffer.from(hashCode(keyring, linkId, codigo), "hex");
  const recibida = Buffer.from(huella, "hex");
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
}

/** Huella del correo del contacto (minúsculas y sin espacios). El correo en claro nunca se guarda. */
export function recipientHash(keyring: KeyringProvider, correo: string): string {
  return createHmac("sha256", claveDe(keyring)).update(`recipient\u0000${correo.trim().toLowerCase()}`).digest("hex");
}

/** Comparación en tiempo constante de dos huellas hexadecimales. */
export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}
