export interface SseEvent {
  event: string;
  data: string;
}

/** Acumula texto de un flujo `text/event-stream` y devuelve los eventos completos que ya han llegado. */
export function createSseParser() {
  let pendiente = "";
  return (trozo: string): SseEvent[] => {
    pendiente += trozo.replace(/\r\n?/g, "\n");
    const eventos: SseEvent[] = [];
    let corte = pendiente.indexOf("\n\n");
    while (corte !== -1) {
      const bloque = pendiente.slice(0, corte);
      pendiente = pendiente.slice(corte + 2);
      let evento = "message";
      const datos: string[] = [];
      for (const linea of bloque.split("\n")) {
        if (linea.startsWith(":")) continue;
        const dos = linea.indexOf(":");
        const campo = dos === -1 ? linea : linea.slice(0, dos);
        const valor = dos === -1 ? "" : linea.slice(dos + 1).replace(/^ /, "");
        if (campo === "event") evento = valor;
        else if (campo === "data") datos.push(valor);
      }
      if (datos.length > 0) eventos.push({ event: evento, data: datos.join("\n") });
      corte = pendiente.indexOf("\n\n");
    }
    return eventos;
  };
}
