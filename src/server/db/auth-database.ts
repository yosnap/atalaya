import { getDatabase, type Database } from "./connection";

/**
 * Base de datos con el rol de la web para quien necesita el manejador SQL directo: el adaptador
 * de Better Auth, que gestiona sus propias tablas (usuario, sesión, cuenta) y su transacción.
 * El resto del servidor accede a los datos del núcleo solo mediante `forWorkspace`.
 */
export function getAuthDatabase(): Database {
  return getDatabase("web");
}
