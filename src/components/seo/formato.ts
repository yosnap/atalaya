const entero = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });

export const formatearEntero = (n: number): string => entero.format(n);
export const formatearDecimal = (n: number): string => decimal.format(n);
export const formatearUsd = (n: number): string => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} USD`;
/** Un día `AAAA-MM-DD` como `DD/MM/AAAA`. */
export function formatearDia(dia: string): string {
  const [a, m, d] = dia.split("-");
  return `${d}/${m}/${a}`;
}

export const ETIQUETA_GRAVEDAD: Record<string, string> = { critica: "Crítica", alta: "Alta", media: "Media", baja: "Baja" };
export const ETIQUETA_ESTADO_AUDITORIA: Record<string, string> = {
  solicitada: "Solicitada",
  rastreando: "Rastreando",
  procesando: "Procesando",
  terminada: "Terminada",
  fallida: "Fallida",
  cancelada_por_presupuesto: "Cancelada por presupuesto",
};
export const ETIQUETA_DISPOSITIVO: Record<string, string> = { escritorio: "Escritorio", movil: "Móvil" };
