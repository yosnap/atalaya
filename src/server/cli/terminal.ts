import { createInterface } from "node:readline";
import { Writable } from "node:stream";

/** Comprueba que hay un terminal interactivo; si no, avisa y devuelve `false`. */
export function requireTerminal(): boolean {
  if (process.stdin.isTTY && process.stdout.isTTY) return true;
  console.error("Este comando necesita un terminal interactivo: no se puede usar con una tubería ni sin TTY.");
  return false;
}

/** Pregunta por terminal. Con `silencioso` no muestra lo escrito (contraseñas): nunca queda en el historial ni en logs. */
export function ask(pregunta: string, silencioso: boolean): Promise<string> {
  let mudo = false;
  const salida = new Writable({
    write(trozo, _codificacion, listo) {
      if (!mudo) process.stdout.write(trozo);
      listo();
    },
  });
  const lector = createInterface({ input: process.stdin, output: salida, terminal: true });
  return new Promise((resolver) => {
    lector.question(pregunta, (respuesta) => {
      lector.close();
      if (silencioso) process.stdout.write("\n");
      resolver(respuesta);
    });
    mudo = silencioso;
  });
}
