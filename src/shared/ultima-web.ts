/** Nombre de la cookie con la última web abierta. Es solo una preferencia: nunca da acceso a nada. */
export const COOKIE_ULTIMA_WEB = "atalaya_ultima_web";

/** Un año, en segundos. */
export const DURACION_COOKIE_ULTIMA_WEB = 60 * 60 * 24 * 365;

/**
 * Web con la que abre la aplicación: la de la cookie si sigue entre las que la persona puede ver y, si no
 * (cookie ausente, manipulada, de otro espacio o de una web a la que ya no accede), la primera accesible.
 * Sin ninguna web accesible devuelve `null`. `accesibles` ya viene acotada por espacio y permisos.
 */
export function elegirWebInicial(cookie: string | undefined, accesibles: readonly { id: string }[]): string | null {
  if (cookie && accesibles.some((w) => w.id === cookie)) return cookie;
  return accesibles[0]?.id ?? null;
}
