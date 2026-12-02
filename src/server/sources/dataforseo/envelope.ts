import { z } from "zod";
import type { ConnectorResponse } from "../../connectors/connector";
import { AuthExpiredError, NotFoundError, QuotaExceededError, TransientError, errorFromStatus } from "../../connectors/source-reader";

/**
 * Sobre de respuesta de DataForSEO (códigos comprobados en su documentación oficial, 02/12/2026).
 * Una respuesta HTTP 200 puede llevar errores por tarea en `status_code`; aquí se traducen a los
 * errores tipados de los lectores. Los errores solo llevan el código, nunca el cuerpo.
 */
export const DATAFORSEO_OK = 20000;
export const DATAFORSEO_TASK_CREATED = 20100;

/** DataForSEO rechazó la petición por sus campos o condiciones: repetirla igual no lo arregla. */
export class DataforseoRejectedError extends Error {
  readonly code = "peticion_rechazada";
  constructor(readonly providerCode: number) {
    super(`DataForSEO rechazó la petición (código ${providerCode}).`);
    this.name = "DataforseoRejectedError";
  }
}

/** Traduce un `status_code` de DataForSEO; `undefined` si es correcto. */
export function errorFromDataforseoCode(codigo: number): Error | undefined {
  if (codigo === DATAFORSEO_OK || codigo === DATAFORSEO_TASK_CREATED) return undefined;
  if (codigo === 40103) return new TransientError("DataForSEO pide reintentar la autenticación.", codigo);
  // 40201 acceso en pausa y 40207 IP no autorizada: problema de la cuenta, no de saldo.
  if (codigo === 40201 || codigo === 40207) return new AuthExpiredError("La cuenta de DataForSEO no tiene acceso.", codigo);
  if (codigo >= 40100 && codigo < 40200) return new AuthExpiredError("Credenciales de DataForSEO no válidas.", codigo);
  // 40200 pago requerido, 40202 límite por minuto, 40203 límite de coste, 40209 demasiadas peticiones simultáneas, 40210 saldo insuficiente.
  if (codigo >= 40200 && codigo < 40300) return new QuotaExceededError("Saldo o límite de DataForSEO agotado.", codigo);
  if (codigo >= 40400 && codigo < 40500) return new NotFoundError("DataForSEO no encontró el recurso.", codigo);
  // 40601 tarea aún sin encolar y 40602 en cola.
  if (codigo === 40601 || codigo === 40602) return new TransientError("La tarea de DataForSEO aún no está lista.", codigo);
  if (codigo >= 50000 && codigo < 60000) return new TransientError("Fallo del servidor de DataForSEO.", codigo);
  return new DataforseoRejectedError(codigo);
}

const tareaSchema = z.looseObject({
  id: z.string().optional(),
  status_code: z.number(),
  cost: z.number().nonnegative().optional(),
  result: z.array(z.unknown()).nullable().optional(),
});

const sobreSchema = z.looseObject({
  status_code: z.number(),
  cost: z.number().nonnegative().optional(),
  tasks: z.array(tareaSchema).default([]),
});

export interface DataforseoTask {
  id?: string;
  statusCode: number;
  cost: number;
  result: unknown[];
}

export interface DataforseoEnvelope {
  /** Coste real en USD cobrado por la respuesta. */
  cost: number;
  tasks: DataforseoTask[];
}

/** Valida la respuesta y devuelve el coste y las tareas, o lanza el error tipado que corresponda. */
export function parseDataforseoResponse(respuesta: ConnectorResponse): DataforseoEnvelope {
  // DataForSEO usa 402 para saldo agotado además de los códigos del cuerpo.
  if (respuesta.status === 402) throw new QuotaExceededError("Saldo de DataForSEO agotado.", 402);
  const fallo = errorFromStatus(respuesta.status);
  let json: unknown;
  try {
    json = JSON.parse(respuesta.body);
  } catch {
    throw fallo ?? new TransientError("Respuesta de DataForSEO ilegible.", respuesta.status);
  }
  const sobre = sobreSchema.safeParse(json);
  if (!sobre.success) throw fallo ?? new TransientError("Respuesta de DataForSEO con forma inesperada.", respuesta.status);
  const errorSobre = errorFromDataforseoCode(sobre.data.status_code);
  if (errorSobre) throw errorSobre;
  for (const tarea of sobre.data.tasks) {
    const errorTarea = errorFromDataforseoCode(tarea.status_code);
    if (errorTarea) throw errorTarea;
  }
  const tasks = sobre.data.tasks.map((t) => ({ id: t.id, statusCode: t.status_code, cost: t.cost ?? 0, result: t.result ?? [] }));
  return { cost: sobre.data.cost ?? tasks.reduce((suma, t) => suma + t.cost, 0), tasks };
}
