/** Permisos que se pueden dar a un colaborador en una web. Lista cerrada: no hay escrituras. */
export const COLLABORATOR_PERMISSIONS = ["asesor", "informes", "historial"] as const;
export type CollaboratorPermission = (typeof COLLABORATOR_PERMISSIONS)[number];

export const COLLABORATOR_PERMISSION_LABELS: Record<CollaboratorPermission, { titulo: string; detalle: string }> = {
  asesor: { titulo: "Asesor de chat", detalle: "Puede preguntarle al asesor sobre esta web." },
  informes: { titulo: "Informes", detalle: "Puede ver los informes de esta web." },
  historial: { titulo: "Historial de seguimiento", detalle: "Puede ver qué ha cambiado en esta web y cuándo." },
};

/** Estado del acceso de un colaborador a una web. Revocar no borra la fila: es un estado. */
export const COLLABORATOR_STATES = ["activo", "revocado"] as const;
export type CollaboratorState = (typeof COLLABORATOR_STATES)[number];

/** Cuánto vive una invitación desde que se envía. */
export const INVITATION_TTL_DAYS = 7;

export const esPermisoDeColaborador = (valor: unknown): valor is CollaboratorPermission =>
  typeof valor === "string" && (COLLABORATOR_PERMISSIONS as readonly string[]).includes(valor);
