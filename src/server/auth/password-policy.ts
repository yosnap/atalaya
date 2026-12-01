import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./create-auth";

/** Mensaje de error si la contraseña no cumple la longitud exigida, o `null` si es válida. */
export function passwordLengthProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (password.length > MAX_PASSWORD_LENGTH) return `La contraseña no puede pasar de ${MAX_PASSWORD_LENGTH} caracteres.`;
  return null;
}
