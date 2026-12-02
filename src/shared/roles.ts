/** Roles del espacio que pueden gestionar conexiones con plataformas externas y claves de API. */
export const ROLES_GESTORES = ["owner", "admin"] as const;

export function esGestorDeEspacio(rol: string | null | undefined): boolean {
  return rol !== null && rol !== undefined && (ROLES_GESTORES as readonly string[]).includes(rol);
}
