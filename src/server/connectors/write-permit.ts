/**
 * Permiso de escritura: prueba de que el cambio se ha previsualizado y confirmado por una persona antes de
 * tocar la plataforma. Solo se emite con `issueWritePermit` (lo hace el servicio de escrituras al aplicar un
 * `pending_action`); una copia hecha a mano o un objeto con la misma forma no pasa `isIssuedWritePermit`.
 */
export interface WritePermit {
  readonly workspaceId: string;
  /** Id del `pending_action` reclamado: liga la petición con la confirmación. */
  readonly actionId: string;
  readonly platform: string;
}

const emitidos = new WeakSet<object>();

export function issueWritePermit(datos: WritePermit): WritePermit {
  const permiso = Object.freeze({ ...datos });
  emitidos.add(permiso);
  return permiso;
}

export function isIssuedWritePermit(valor: unknown): valor is WritePermit {
  return typeof valor === "object" && valor !== null && emitidos.has(valor);
}

/** Una escritura intenta salir sin permiso emitido tras la confirmación: no se hizo ninguna petición. */
export class WritePermitRequiredError extends Error {
  constructor(readonly endpointId: string) {
    super(`La escritura ${endpointId} necesita un permiso emitido tras confirmar el cambio.`);
    this.name = "WritePermitRequiredError";
  }
}
