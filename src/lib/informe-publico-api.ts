import type { PdfEstadoUi } from "@/shared/informes-ui";
import { reportViewSchema, type ReportView } from "@/shared/report-view-schema";

/** Fallo de la parte pública del informe: el servidor siempre responde con `{ error: { code, message } }`. */
export class ErrorInformePublico extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ErrorInformePublico";
  }
}

const RUTA = (token: string, accion: string) => `/informe/${encodeURIComponent(token)}/${accion}`;

async function llamar(token: string, accion: string, cuerpo?: unknown): Promise<unknown> {
  let respuesta: Response;
  try {
    respuesta = await fetch(RUTA(token, accion), {
      method: accion === "datos" ? "GET" : "POST",
      credentials: "same-origin",
      referrerPolicy: "no-referrer",
      ...(cuerpo === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }),
    });
  } catch {
    throw new ErrorInformePublico(0, "sin_conexion", "No hemos podido conectar. Comprueba tu conexión e inténtalo de nuevo.");
  }
  const datos: unknown = await respuesta.json().catch(() => undefined);
  if (!respuesta.ok) {
    const e = (datos as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new ErrorInformePublico(respuesta.status, e?.code ?? "error", e?.message ?? "No hemos podido completar la operación. Inténtalo de nuevo.");
  }
  return datos;
}

export const leerInforme = async (token: string): Promise<ReportView> => reportViewSchema.parse(await llamar(token, "datos"));

export async function pedirCodigo(token: string): Promise<string> {
  const r = (await llamar(token, "codigo")) as { mensaje?: string };
  return r.mensaje ?? "Si el enlace es válido, hemos enviado un código al correo del cliente.";
}

export const verificarCodigo = async (token: string, codigo: string): Promise<void> => void (await llamar(token, "verificar", { codigo }));

export const salirDelInforme = async (token: string): Promise<void> => void (await llamar(token, "salir", {}));

/** Pide el PDF del informe (lo genera el trabajador) o consulta su estado. */
export async function pedirPdf(token: string): Promise<PdfEstadoUi> {
  const r = (await llamar(token, "pdf", {})) as { status?: PdfEstadoUi["estado"]; errorCode?: string | null };
  return { estado: r.status ?? "pendiente", codigoError: r.errorCode ?? null };
}

/** Descarga los bytes del PDF listo con la sesión del informe. */
export async function descargarPdf(token: string): Promise<Blob> {
  let respuesta: Response;
  try {
    respuesta = await fetch(RUTA(token, "descargar"), { method: "POST", referrerPolicy: "no-referrer" });
  } catch {
    throw new ErrorInformePublico(0, "sin_conexion", "No hemos podido conectar. Comprueba tu conexión e inténtalo de nuevo.");
  }
  if (!respuesta.ok) {
    const datos = (await respuesta.json().catch(() => undefined)) as { error?: { code?: string; message?: string } } | undefined;
    throw new ErrorInformePublico(respuesta.status, datos?.error?.code ?? "error", datos?.error?.message ?? "No hemos podido descargar el PDF.");
  }
  return respuesta.blob();
}
