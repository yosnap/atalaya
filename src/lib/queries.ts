import { queryOptions } from "@tanstack/react-query";
import { unwrap } from "@/lib/app-error";
import { vistoActions } from "@/lib/seen";
import { getEspacio, listClaves, listWebs } from "@/server/ui/ui-functions";

export const espacioQuery = () =>
  queryOptions({
    queryKey: ["espacio"],
    queryFn: async () => unwrap(await getEspacio()),
    staleTime: 20_000,
  });

export const websQuery = () =>
  queryOptions({
    queryKey: ["webs"],
    queryFn: async () => {
      const webs = unwrap(await listWebs());
      // La referencia de «visto» se fija con el primer listado que llega al navegador.
      vistoActions.asegurarReferencia(webs);
      return webs;
    },
  });

export const clavesQuery = () =>
  queryOptions({
    queryKey: ["claves"],
    queryFn: async () => unwrap(await listClaves()),
  });
