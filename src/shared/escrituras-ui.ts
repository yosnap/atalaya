import type { WriteAction, WritePlatform } from "./writes";

/** Valores de un cambio ya listos para viajar a la interfaz: solo escalares y `null`. */
export type ValoresCambio = Record<string, string | number | boolean | null>;

/** Normaliza un cambio a valores que la interfaz puede pintar sin sorpresas. */
export function aValores(cambio: Record<string, unknown>): ValoresCambio {
  const salida: ValoresCambio = {};
  for (const [clave, valor] of Object.entries(cambio)) {
    salida[clave] =
      valor === null || typeof valor === "string" || typeof valor === "number" || typeof valor === "boolean"
        ? valor
        : typeof valor === "object"
          ? JSON.stringify(valor)
          : String(valor);
  }
  return salida;
}

/** Cambio pendiente de confirmar, tal como lo pinta la bandeja. */
export interface PendienteUi {
  id: string;
  plataforma: WritePlatform;
  accion: WriteAction;
  target: string;
  antes: ValoresCambio;
  despues: ValoresCambio;
  caduca: string;
  caducada: boolean;
  creado: string;
}

/** Una línea de la auditoría: qué se pidió, de qué plataforma y cómo acabó. */
export interface AuditoriaUi {
  id: string;
  plataforma: WritePlatform;
  accion: WriteAction;
  target: string;
  resultado: "ok" | "error" | "dudosa";
  actor: string;
  fecha: string;
}

export interface EscriturasUi {
  web: { id: string; name: string; domain: string };
  moduloActivo: boolean;
  puedeGestionar: boolean;
  pendientes: PendienteUi[];
  auditoria: AuditoriaUi[];
}

/** Nombre legible de cada acción, para no enseñar el código interno. */
export const ETIQUETA_ACCION: Record<WriteAction, string> = {
  pausar: "Pausar",
  reactivar: "Reactivar",
  presupuesto: "Cambiar presupuesto",
  publicar_version: "Publicar versión",
};

export const ETIQUETA_PLATAFORMA_ESCRITURA: Record<WritePlatform, string> = {
  google_ads: "Google Ads",
  meta: "Meta",
  gtm: "Tag Manager",
};
