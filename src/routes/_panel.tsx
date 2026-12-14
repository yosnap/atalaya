import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Outlet,
  createFileRoute,
  useNavigate,
  useParams,
} from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { useRef, useState } from "react";
import { BarraLateral } from "@/components/panel/barra-lateral";
import { AvisoTrabajador } from "@/components/panel/aviso-trabajador";
import { IndicadorRastreo } from "@/components/panel/indicador-rastreo";
import { SelectorWeb } from "@/components/panel/selector-web";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { alAccesoSiCaducada } from "@/lib/acceso-caducada";
import { authClient } from "@/lib/auth-client";
import { barraGruposQuery, espacioQuery } from "@/lib/queries";
import { olvidarUltimaWebEnCliente } from "@/lib/ultima-web-cliente";

export const Route = createFileRoute("/_panel")({
  beforeLoad: async ({ context, location }) => {
    try {
      await context.queryClient.fetchQuery(espacioQuery());
    } catch (error) {
      alAccesoSiCaducada(error, location.href);
    }
    // Los grupos plegados de la barra llegan con la carga de la ruta, para pintar la barra sin destello. Si falla,
    // la barra se pinta con todo abierto: no merece bloquear la pantalla.
    await context.queryClient.prefetchQuery(barraGruposQuery());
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
      olvidarUltimaWebEnCliente();
      void navigate({
        to: "/acceder",
        search: { volver: undefined, error: undefined },
      });
    },
  });
  const alNavegarDesdeMenu = () => {
    irAContenido.current = true;
    setMenuAbierto(false);
  };
  const propsBarra = {
    nombreEspacio: espacio?.workspaceName,
    saliendo: salir.isPending,
    onSalir: () => salir.mutate(),
    esGestor: espacio?.esGestor ?? false,
    webId,
  };

  return (
    <div className="min-h-screen md:grid md:grid-cols-[256px_minmax(0,1fr)]">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:border focus:border-texto focus:bg-panel focus:px-3 focus:py-2"
      >
        Saltar al contenido
      </a>
      <aside className="sticky top-0 hidden h-screen bg-barra md:block">
        <BarraLateral {...propsBarra} />
      </aside>
      <div className="min-w-0">
        <header
          className="flex h-[60px] items-center gap-2 border-b border-linea bg-panel px-4 md:px-8"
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
                <BarraLateral {...propsBarra} onNavegar={alNavegarDesdeMenu} />
              </SheetContent>
            </Sheet>
          </div>
          {espacio ? <SelectorWeb webId={webId} workspaceId={espacio.workspaceId} esGestor={espacio.esGestor} /> : null}
        </header>
        <AvisoTrabajador esGestor={espacio?.esGestor ?? false} />
        {webId ? <IndicadorRastreo webId={webId} esGestor={espacio?.esGestor ?? false} /> : null}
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
