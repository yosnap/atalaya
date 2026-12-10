import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMatches, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { destinosVisibles, seccionEquivalente } from "@/components/panel/navegacion-web";
import { Combobox, type OpcionCombobox } from "@/components/ui/combobox";
import { LogoWeb } from "@/components/webs/logo-web";
import { fichaQuery, modulosWebQuery, websQuery } from "@/lib/queries";

const ALTA = "__alta__";

interface Propiedades {
  /** Web activa; sin ella (pantallas del espacio) el selector se muestra sin selección. */
  webId?: string;
  workspaceId: string;
  /** Solo los gestores pueden añadir webs. */
  esGestor: boolean;
}

/**
 * Único selector de la cabecera: busca, cambia y añade webs, con el logo de cada una (la inicial si no tiene).
 * Es siempre el selector de proyectos; no hay otro ni un título con el nombre de la web. Cambiar de web conserva la sección: precarga ficha y módulos de la web destino para
 * calcular las secciones que allí se ven y hace una sola navegación con historia nueva (atrás y adelante funcionan).
 */
export function SelectorWeb({ webId, workspaceId, esGestor }: Propiedades) {
  const { data: webs } = useQuery(websQuery(workspaceId));
  const cliente = useQueryClient();
  const navigate = useNavigate();
  const matches = useMatches();
  const [cambiando, setCambiando] = useState(false);
  // Guard síncrono: el estado puede estar obsoleto en el cierre y `disabled` haría perder el foco del teclado.
  const enCurso = useRef(false);
  const opciones: OpcionCombobox[] = [
    ...(webs ?? []).map((w) => ({
      value: w.id,
      label: `${w.name} · ${w.domain}`,
      icono: <LogoWeb decorativo logo={w.crmdev?.logo ?? null} nombre={w.name} className="size-6" />,
    })),
    ...(esGestor ? [{ value: ALTA, label: "Añadir web", icono: <Plus className="size-4" aria-hidden="true" /> }] : []),
  ];
  const valor = webId && webs?.some((w) => w.id === webId) ? webId : null;

  async function elegir(nueva: string | null) {
    if (!nueva || nueva === webId) return;
    if (nueva === ALTA) {
      await navigate({ to: "/webs/nueva", search: { cliente: undefined, proyecto: undefined } });
      return;
    }
    if (enCurso.current) return;
    enCurso.current = true;
    setCambiando(true);
    try {
      let destino: string;
      let params: Record<string, string> = { webId: nueva };
      try {
        const [ficha, modulos] = await Promise.all([cliente.ensureQueryData(fichaQuery(nueva)), cliente.ensureQueryData(modulosWebQuery(nueva))]);
        const activos = new Set(modulos.modulos.filter((m) => m.activo).map((m) => m.modulo));
        const visibles = destinosVisibles({ gestor: ficha.puedeGestionar === true, permisos: ficha.permisos ?? [], activos });
        const ultimo = matches[matches.length - 1];
        destino = seccionEquivalente(ultimo?.routeId ?? "", visibles);
        // Las subvistas de campañas llevan `plataforma`; el resto de ids de la web anterior nunca viajan.
        const plataforma = (ultimo?.params as Record<string, string> | undefined)?.plataforma;
        if (destino.includes("$plataforma")) {
          if (plataforma) params = { webId: nueva, plataforma };
          else destino = "/webs/$webId/campanas";
        }
      } catch (error) {
        // Si alguna lectura falla, el Resumen de la web nueva redirige a lo que sí pueda abrir.
        console.error("No se pudo preparar el cambio de web; se abre su resumen.", { webId: nueva, error });
        destino = "/webs/$webId";
      }
      // `destino` sale de una tabla de rutas en texto (navegacion-web.ts): el tipo de `to` exige la unión literal de todas las rutas.
      await navigate({ to: destino as never, params: params as never, search: (destino === "/webs/$webId" ? { fuente: undefined } : undefined) as never });
    } finally {
      enCurso.current = false;
      setCambiando(false);
    }
  }

  return (
    <div aria-busy={cambiando} className="w-full max-w-sm" data-testid="selector-web">
      <Combobox
        aria-label="Cambiar de web"
        value={valor}
        onValueChange={(v) => void elegir(v)}
        options={opciones}
        placeholder="Elegir web"
        listLabel="Webs"
      />
    </div>
  );
}
