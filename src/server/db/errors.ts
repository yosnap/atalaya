/** Errores tipados de la capa de acceso. Ningún mensaje incluye credenciales ni valores cifrados. */

export class SiteDomainTakenError extends Error {
  constructor(readonly domain: string) {
    super(`Ya existe una web con el dominio ${domain} en este espacio.`);
    this.name = "SiteDomainTakenError";
  }
}

export class ExternalRefTakenError extends Error {
  constructor() {
    super("Una de las referencias externas ya está asignada a otra web de este espacio.");
    this.name = "ExternalRefTakenError";
  }
}

export class SiteNotFoundError extends Error {
  constructor() {
    super("La web no existe en este espacio.");
    this.name = "SiteNotFoundError";
  }
}

export class InvalidCursorError extends Error {
  constructor() {
    super("El cursor de paginación no es válido. Empieza de nuevo sin cursor.");
    this.name = "InvalidCursorError";
  }
}

export class ConnectionNotFoundError extends Error {
  constructor() {
    super("La conexión no existe en este espacio.");
    this.name = "ConnectionNotFoundError";
  }
}

export class ProviderAccountNotFoundError extends Error {
  constructor() {
    super("La cuenta no existe en este espacio.");
    this.name = "ProviderAccountNotFoundError";
  }
}

export class ConnectionSourceTakenError extends Error {
  constructor(readonly source: string) {
    super(`Esta web ya tiene una conexión de la fuente ${source}.`);
    this.name = "ConnectionSourceTakenError";
  }
}

interface PgErrorLike {
  code?: string;
  constraint?: string;
}

/** Localiza el error de `pg` aunque Drizzle lo envuelva en `cause`. */
export function findPgError(error: unknown): PgErrorLike | undefined {
  let actual: unknown = error;
  for (let nivel = 0; nivel < 5 && actual && typeof actual === "object"; nivel += 1) {
    const candidato = actual as PgErrorLike & { cause?: unknown };
    if (typeof candidato.code === "string" && /^[0-9A-Z]{5}$/.test(candidato.code)) return candidato;
    actual = candidato.cause;
  }
  return undefined;
}
