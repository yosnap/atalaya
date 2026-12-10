import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Outlet,
  createFileRoute,
  redirect,
  useNavigate,
  useParams,
} from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { useRef, useState } from "react";
import { BarraLateral } from "@/components/panel/barra-lateral";
import { SelectorWeb } from "@/components/panel/selector-web";
import { LogoAtalaya } from "@/components/logo-atalaya";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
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

function Panel() {
  const { data: espacio } = useQuery(espacioQuery());
  const cliente = useQueryClient();
  const navigate = useNavigate();
  const { webId } = useParams({ strict: false }) as { webId?: string };
  const [menuAbierto, setMenuAbierto] = useState(false);
  // Tras navegar desde el cajón el foco va al contenido; con Escape sigue volviendo al disparador.
  const irAContenido = useRef(false);
  const salir = useMutation({
    mutationFn: async () => {
      await authClient.signOut();
    },
    onSettled: () => {
      cliente.clear();
      void navigate({
        to: "/acceder",
        search: { volver: undefined, error: undefined },
      });
    },
  });
  const barra = (onNavegar?: () => void) => (
    <BarraLateral
      nombreEspacio={espacio?.workspaceName}
      saliendo={salir.isPending}
      onSalir={() => salir.mutate()}
      onNavegar={onNavegar}
      esGestor={espacio?.esGestor ?? true}
      webId={webId}
    />
  );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[256px_minmax(0,1fr)]">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:border focus:border-texto focus:bg-panel focus:px-3 focus:py-2"
      >
        Saltar al contenido
      </a>
      <aside className="sticky top-0 hidden h-screen bg-barra md:block">
        {barra()}
      </aside>
      <div className="min-w-0">
        <header
          className={`h-[60px] items-center gap-2 border-b border-linea bg-panel px-4 md:px-8 ${webId ? "flex" : "flex md:hidden"}`}
        >
          <div className="md:hidden">
            <Sheet
              open={menuAbierto}
              onOpenChange={setMenuAbierto}
              onOpenChangeComplete={(abierto) => {
                // Tras navegar desde el cajón el foco va al contenido; con Escape vuelve al disparador (por defecto).
                if (abierto || !irAContenido.current) return;
                irAContenido.current = false;
                document.getElementById("contenido")?.focus();
              }}
            >
              <SheetTrigger
                aria-label="Abrir el menú"
                className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md hover:bg-hover"
              >
                <Menu className="size-5" aria-hidden="true" />
              </SheetTrigger>
              <SheetContent
                aria-label="Menú principal"
                className="w-72 max-w-[85vw] bg-barra text-barra-texto"
              >
                <SheetTitle className="sr-only">Menú principal</SheetTitle>
                {barra(() => {
                  irAContenido.current = true;
                  setMenuAbierto(false);
                })}
              </SheetContent>
            </Sheet>
          </div>
          {webId && espacio ? (
            <SelectorWeb webId={webId} workspaceId={espacio.workspaceId} />
          ) : (
            <LogoAtalaya className="text-lg font-semibold md:hidden" />
          )}
        </header>
        <main
          id="contenido"
          tabIndex={-1}
          className="px-4 py-6 md:px-8 md:py-8"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
