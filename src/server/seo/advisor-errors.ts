/**
 * Errores del asesor con IA en un módulo sin dependencias: los usa la interfaz (y su mapa de errores), y así el
 * paquete del cliente no arrastra el servicio, el logger ni el proveedor.
 */

/** Motivos por los que el asesor no responde. Cada uno se cuenta al usuario con un mensaje distinto. */
export type AsesorApagadoMotivo = "modulo" | "interruptor" | "superficie" | "credenciales" | "sin_datos";

export class AsesorApagadoError extends Error {
  constructor(readonly motivo: AsesorApagadoMotivo) {
    super("El asesor con IA no está disponible.");
    this.name = "AsesorApagadoError";
  }
}

/**
 * La reserva no cabe: o el espacio ya gastó su tope de llamadas de IA en las últimas 24 horas, o la persona
 * agotó su cota diaria (la mitad del tope del espacio, D5).
 */
export class AiDailyLimitError extends Error {
  constructor(readonly usadas: number, readonly tope: number, readonly personal = false) {
    super(
      personal
        ? "Se ha alcanzado la cota diaria de llamadas al asesor por IA de esta persona."
        : "Se ha alcanzado el tope diario de llamadas al asesor por IA.",
    );
    this.name = "AiDailyLimitError";
  }
}

/** Ya hay una generación viva en esta conversación (R10): no se llama al proveedor ni se gasta tope. */
export class AiGeneracionEnCursoError extends Error {
  constructor() {
    super("Ya hay una respuesta en curso en esta conversación. Espera a que termine.");
    this.name = "AiGeneracionEnCursoError";
  }
}
