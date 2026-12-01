/** Postgres no admite el carácter NUL en texto: un valor así acabaría en un error de base de datos. */
export function containsNul(valor: unknown): boolean {
  if (typeof valor === "string") return valor.includes("\u0000");
  if (Array.isArray(valor)) return valor.some(containsNul);
  if (valor !== null && typeof valor === "object") {
    return Object.entries(valor).some(([clave, hijo]) => clave.includes("\u0000") || containsNul(hijo));
  }
  return false;
}
