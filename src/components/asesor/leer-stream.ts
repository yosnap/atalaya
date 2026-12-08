/**
 * Lee la respuesta en vivo línea a línea (NDJSON). Los trozos son para mirar: lo que se guarda es la respuesta final,
 * ya saneada en el servidor, y solo si el stream termina bien (D7 de la fase 9).
 */
export async function leerStream(respuesta: Response, alTrozo: (texto: string) => void, alFin: (threadId: string) => void): Promise<void> {
  const lector = respuesta.body?.getReader();
  if (!lector) throw new Error("sin_cuerpo");
  const decodificador = new TextDecoder();
  let pendiente = "";
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    pendiente += decodificador.decode(value, { stream: true });
    const lineas = pendiente.split("\n");
    pendiente = lineas.pop() ?? "";
    for (const linea of lineas) {
      if (linea.trim() === "") continue;
      const trozo = JSON.parse(linea) as { t: "delta" | "fin" | "error"; texto?: string; threadId?: string; mensaje?: string };
      if (trozo.t === "delta" && typeof trozo.texto === "string") alTrozo(trozo.texto);
      else if (trozo.t === "fin" && trozo.threadId) alFin(trozo.threadId);
      else if (trozo.t === "error") throw new Error(trozo.mensaje ?? "El asesor no ha podido responder.");
    }
  }
}