import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { esSesionCaducada } from "@/lib/app-error";
import { authClient } from "@/lib/auth-client";
import { espacioQuery } from "@/lib/queries";
import { normalizarVolver } from "@/shared/volver";

export const Route = createFileRoute("/_panel")({
  beforeLoad: async ({ context, location }) => {
    try {
      await context.queryClient.fetchQuery(espacioQuery());
    } catch (error) {
      if (!esSesionCaducada(error)) throw error;
      const volver = normalizarVolver(location.href);
      throw redirect({ to: "/acceder", search: { volver, error: undefined } });
    }
  },
  component: Panel,
});

const ENLACE = "inline-flex min-h-11 items-center rounded-sm px-2 text-tenue sm:px-3 hover:bg-hover hover:text-texto aria-[current=page]:font-semibold aria-[current=page]:text-texto aria-[current=page]:underline aria-[current=page]:underline-offset-8";

function Panel() {
  const { data: espacio } = useQuery(espacioQuery());
  const cliente = useQueryClient();
  const navigate = useNavigate();
  const salir = useMutation({
    mutationFn: async () => {
      await authClient.signOut();
    },
    onSettled: () => {
      cliente.clear();
      void navigate({ to: "/acceder", search: { volver: undefined, error: undefined } });
    },
  });

  return (
    <>
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:border focus:border-texto focus:bg-panel focus:px-3 focus:py-2"
      >
        Saltar al contenido
      </a>
      <header className="border-b border-linea bg-panel">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-x-1 px-4 sm:gap-x-2">
          <Link to="/webs" className="mr-1 inline-flex min-h-11 items-center text-lg font-semibold sm:mr-2">
            Atalaya
          </Link>
          <nav aria-label="Principal" className="flex shrink-0 items-center">
            <Link to="/webs" className={ENLACE}>
              Webs
            </Link>
            <Link to="/integraciones/crmdev" className={ENLACE}>
              Integraciones
            </Link>
            <Link to="/claves-de-api" className={ENLACE}>
              Claves de API
            </Link>
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
            <span className="min-w-0 max-w-48 truncate text-tenue" title={espacio?.workspaceName}>
              {espacio?.workspaceName}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="size-11 shrink-0 p-0 sm:size-auto sm:px-3 sm:py-1"
              aria-label="Cerrar sesión"
              onClick={() => salir.mutate()}
              disabled={salir.isPending}
            >
              <LogOut aria-hidden="true" />
              <span className="hidden sm:inline">Cerrar sesión</span>
            </Button>
          </div>
        </div>
      </header>
      <main id="contenido" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>
    </>
  );
}
