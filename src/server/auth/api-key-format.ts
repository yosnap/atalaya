import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** Prefijo fijo de las claves de API de Atalaya. */
export const API_KEY_PREFIX = "atl_";
/** Bytes aleatorios de la clave (generador criptográfico). */
export const API_KEY_BYTES = 32;
/** Caracteres visibles de la clave que se guardan para identificarla. */
export const API_KEY_VISIBLE_LENGTH = 8;

/** `atl_` más 32 bytes en base64url sin relleno (43 caracteres). */
const API_KEY_PATTERN = /^atl_[A-Za-z0-9_-]{43}$/;

export interface GeneratedApiKey {
  /** Clave completa: solo se devuelve al crearla. */
  key: string;
  prefix: string;
  hash: string;
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

export function generateApiKey(): GeneratedApiKey {
  const key = `${API_KEY_PREFIX}${randomBytes(API_KEY_BYTES).toString("base64url")}`;
  return { key, prefix: key.slice(0, API_KEY_VISIBLE_LENGTH), hash: hashApiKey(key) };
}

export function isWellFormedApiKey(valor: string): boolean {
  return API_KEY_PATTERN.test(valor);
}

/** Compara dos hashes hexadecimales en tiempo constante. */
export function hashesMatch(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, "utf8");
  const bufferB = Buffer.from(b, "utf8");
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}
