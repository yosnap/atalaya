/** Horas sin ninguna ejecución, de cualquier fuente, a partir de las cuales se da el trabajador por parado. */
export const UMBRAL_TRABAJADOR_HORAS = 26;

export interface EstadoTrabajadorUi {
  /** `true` cuando hay que avisar de que el trabajador no corre. */
  parado: boolean;
  /** Última ejecución registrada en el espacio (ISO UTC), o `null` si nunca ha corrido. */
  ultimaEjecucion: string | null;
  /** Horas desde la última ejecución, calculadas en servidor; `null` si nunca ha corrido. */
  horasDesdeUltima: number | null;
}

/**
 * Decide si el trabajador está parado. El aviso solo tiene sentido si el espacio tiene fuentes conectadas que
 * deberían leerse cada día: sin ellas no hay nada que actualizar y el silencio es normal. Con fuentes y sin
 * ninguna ejecución registrada («nunca ha corrido») también avisa: es el caso de un despliegue nuevo sin trabajador.
 * El umbral es estricto: exactamente 26 horas todavía no avisa.
 */
export function evaluarTrabajador(ultimaEjecucion: Date | null, hayFuentesConectadas: boolean, ahora: Date): EstadoTrabajadorUi {
  if (!ultimaEjecucion) return { parado: hayFuentesConectadas, ultimaEjecucion: null, horasDesdeUltima: null };
  const horas = Math.max(0, (ahora.getTime() - ultimaEjecucion.getTime()) / 3_600_000);
  return {
    parado: hayFuentesConectadas && horas > UMBRAL_TRABAJADOR_HORAS,
    ultimaEjecucion: ultimaEjecucion.toISOString(),
    horasDesdeUltima: Math.floor(horas),
  };
}
