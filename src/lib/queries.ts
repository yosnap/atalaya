import { queryOptions } from "@tanstack/react-query";
import { unwrap } from "@/lib/app-error";
import { vistoActions } from "@/lib/seen";
import { getConexionesWeb, getFichaWeb } from "@/server/ui/ficha-functions";
import { getEspacio, listClaves, listWebs } from "@/server/ui/ui-functions";

export const espacioQuery = () =>
  queryOptions({
    queryKey: ["espacio"],
    queryFn: async () => unwrap(await getEspacio()),
    staleTime: 20_000,
  });

export const websQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: ["webs"],
    queryFn: async () => {
      const webs = unwrap(await listWebs());
      // La referencia de «visto» se fija con el primer listado que llega al navegador.
      vistoActions.asegurarReferencia(workspaceId, webs);
      return webs;
    },
  });

export const clavesQuery = () =>
  queryOptions({
    queryKey: ["claves"],
    queryFn: async () => unwrap(await listClaves()),
  });

export const fichaQuery = (siteId: string) =>
  queryOptions({
    queryKey: ["ficha", siteId],
    queryFn: async () => unwrap(await getFichaWeb({ data: { siteId } })),
  });

export const conexionesQuery = (siteId: string) =>
  queryOptions({
    queryKey: ["conexiones", siteId],
    queryFn: async () => unwrap(await getConexionesWeb({ data: { siteId } })),
  });
