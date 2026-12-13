import { useQuery } from "@tanstack/react-query";
import { formatearCoste, TIPO_CAMBIO_POR_DEFECTO, type CosteFormateado } from "@/shared/coste";
import { tipoCambioQuery } from "@/lib/queries";

/** Formateador de importes con el tipo de cambio del espacio (el por defecto mientras carga). */
export function useCoste(): (usd: number) => CosteFormateado {
  const tasa = useQuery(tipoCambioQuery()).data?.tasa ?? TIPO_CAMBIO_POR_DEFECTO;
  return (usd) => formatearCoste(usd, tasa);
}
