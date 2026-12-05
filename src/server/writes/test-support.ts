import type { WriteActionDefinition, RegistroEscrituras } from "./service";

/**
 * Doble de escritura para las pruebas: una campaña con estado, cuenta y proveedor, que se pueden cambiar desde
 * fuera para simular lo que pasa entre el preview y el apply. Cuenta las escrituras de verdad.
 */
export function crearDobleEscritura() {
  const estado = { estado: "activa", cuenta: "00000000-0000-4000-8000-0000000000aa", proveedor: "00000000-0000-4000-8000-0000000000bb", conexion: "00000000-0000-4000-8000-0000000000cc" };
  let escrituras = 0;
  let fallo: Error | undefined;
  let verifica = true;

  const leer = (): { antes: Record<string, unknown>; despues: Record<string, unknown>; adAccountId: string | null; providerAccountId: string | null; connectionId: string | null } => ({
    antes: { estado: estado.estado },
    despues: { estado: estado.estado === "activa" ? "pausada" : "activa" },
    // Sin fila real en `ad_account` en el doble: la cuenta se comprueba por la credencial del proveedor.
    adAccountId: null,
    providerAccountId: estado.proveedor,
    connectionId: estado.conexion,
  });

  const definicion: WriteActionDefinition = {
    platform: "google_ads",
    action: "pausar",
    module: "campanas",
    async previsualizar() {
      return leer();
    },
    async escribir() {
      if (fallo) throw fallo;
      escrituras += 1;
      estado.estado = "pausada";
    },
    async verificar() {
      return { coincide: verifica && estado.estado === "pausada", observado: { estado: estado.estado } };
    },
  };

  const acciones: RegistroEscrituras = { "google_ads:pausar": definicion };

  return {
    acciones,
    escrituras: () => escrituras,
    /** Simula un cambio hecho por fuera entre el preview y el apply. */
    cambiarEstado: (nuevo: string) => {
      estado.estado = nuevo;
    },
    cambiarCuenta: (proveedor: string) => {
      estado.proveedor = proveedor;
    },
    fallarAlEscribir: (error: Error) => {
      fallo = error;
    },
    verificarSiempre: (valor: boolean) => {
      verifica = valor;
    },
  };
}
