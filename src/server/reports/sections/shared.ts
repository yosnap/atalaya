import { escapeHtml } from "../../connectors/resend/client";
import type { WorkspaceData } from "../../db";

export interface SectionContext {
  data: WorkspaceData;
  siteId: string;
  rango: { desde: string; hasta: string };
  ahora: Date;
}

/** Frescura de cualquier fuente: solo se usan el estado y el último día con datos. */
export interface FrescuraEntrada {
  estado: string;
  ultimoDia: string | null;
}

export type FrescuraPublica = { estado: "al_dia" | "desfasado" | "error"; ultimoDia: string | null };

const ORDEN = { error: 2, desfasado: 1, al_dia: 0 } as const;

/** Cualquier estado distinto de al día o error (sin datos, desconectada) se muestra como desfasado: nunca como actual. */
export function vistaFrescura(f: FrescuraEntrada): FrescuraPublica {
  const estado = f.estado === "al_dia" || f.estado === "error" ? f.estado : "desfasado";
  return { estado, ultimoDia: f.ultimoDia };
}

/** El peor estado de varios: error, luego desfasado, luego al día. Sin entradas, desfasado. */
export function peorFrescura(lista: FrescuraEntrada[]): FrescuraPublica {
  const vistas = lista.map(vistaFrescura);
  const peor = [...vistas].sort((a, b) => ORDEN[b.estado] - ORDEN[a.estado])[0];
  const ultimoDia = vistas.map((f) => f.ultimoDia).filter((d): d is string => d !== null).sort().at(-1) ?? null;
  return { estado: peor?.estado ?? "desfasado", ultimoDia };
}

/** Texto de fuera: sin caracteres de control, acotado y escapado para HTML. Es dato, nunca instrucciones. */
export function textoExterno(valor: string | null | undefined, max = 120): string {
  const sinControl = Array.from(valor ?? "", (c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c)).join("");
  const limpio = sinControl.replace(/\s+/g, " ").trim().slice(0, max);
  return escapeHtml(limpio);
}

export const actualizadoEl = (f: FrescuraEntrada): string | null => (f.ultimoDia ? `${f.ultimoDia}T00:00:00.000Z` : null);
