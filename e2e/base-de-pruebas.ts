/**
 * Comprueba que la base a la que apuntan las pruebas es la de pruebas local: nombre exacto
 * `atalaya_test`, host local y puerto 5460. El mensaje no incluye la URL ni credenciales.
 */
export function exigirBaseDePruebas(url: string | undefined): void {
  const rechazo = (motivo: string): never => {
    throw new Error(`Se cancela la preparación de las pruebas e2e sin borrar nada: ${motivo}. Se exige la base atalaya_test en localhost o 127.0.0.1, puerto 5460.`);
  };
  if (!url) return rechazo("DATABASE_URL no está definida");
  let destino: URL;
  try {
    destino = new URL(url);
  } catch {
    return rechazo("DATABASE_URL no es una URL válida");
  }
  if (destino.pathname !== "/atalaya_test") rechazo("el nombre de la base no es atalaya_test");
  if (destino.hostname !== "localhost" && destino.hostname !== "127.0.0.1") rechazo("el host de la base no es local");
  if (destino.port !== "5460") rechazo("el puerto de la base no es 5460");
}
