import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { esSesionCaducada } from "@/lib/app-error";
import { atenderSesionCaducada } from "@/lib/session-expiry";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const alFallar = (error: unknown) => {
    if (typeof window === "undefined" || !esSesionCaducada(error)) return;
    atenderSesionCaducada(
      queryClient,
      (destino) => void router.navigate({ href: destino }),
      () => `${window.location.pathname}${window.location.search}`,
    );
  };

  // Único punto donde se detecta una sesión caducada: cualquier consulta o mutación que falle así.
  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError: alFallar }),
    // Cualquier mutación puede cambiar lo que cuenta la barra: se vuelve a leer en este único punto.
    mutationCache: new MutationCache({ onError: alFallar, onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["barra"] }) }),
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: false,
        retry: (intentos, error) => intentos < 1 && !(error instanceof Error && error.name === "AppError"),
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    Wrap: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
