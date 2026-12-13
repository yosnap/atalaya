import type { NivelGravedad } from "@/components/panel/punto-gravedad";

/** Partes de una URL para mostrar el dominio destacado y la ruta atenuada; una URL no analizable se muestra entera. */
export function partesUrl(url: string): { dominio: string; ruta: string } {
  try {
    const u = new URL(url);
    return { dominio: u.host, ruta: `${u.pathname}${u.search}` };
  } catch {
    return { dominio: url, ruta: "" };
  }
}

export function nivelEstado(codigo: number | null): NivelGravedad {
  if (codigo === null) return "media";
  if (codigo >= 200 && codigo < 300) return "positivo";
  if (codigo >= 300 && codigo < 400) return "informativa";
  return "alta";
}

export const kilobytes = (bytes: number | null): string | null => (bytes === null ? null : `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`);

/** Solo se enlazan URL http o https: el dato viene de fuera y nunca se convierte en otro esquema. */
export const esUrlHttp = (valor: string): boolean => /^https?:\/\//i.test(valor);
