import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMatches, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { destinosVisibles, seccionEquivalente } from "@/components/panel/navegacion-web";
import { Combobox, type OpcionCombobox } from "@/components/ui/combobox";
import { fichaQuery, modulosWebQuery, websQuery } from "@/lib/queries";

const TODAS = "__todas__";

interface Propiedades {
  webId: string;
  workspaceId: string;
}

/**
 * Selector de web de la cabecera. Cambiar de web conserva la sección: precarga ficha y módulos de la web destino para
 * calcular las secciones que allí se ven y hace una sola navegación con historia nueva (atrás y adelante funcionan).
 */
export function SelectorWeb({ webId, workspaceId }: Propiedades) {
  const { data: webs } = useQuery(websQuery(workspaceId));
  const cliente = useQueryClient();
  const navigate = useNavigate();
  const matches = useMatches();
  const [cambiando, setCambiando] = useState(false);
  // Guard síncrono: el estado puede estar obsoleto en el cierre y `disabled` haría perder el foco del teclado.
  const enCurso = useRef(false);
  const opciones: OpcionCombobox[] = [
    { value: TODAS, label: "Todas las webs" },
    ...(webs ?? []).map((w) => ({ value: w.id, label: `${w.name} · ${w.domain}` })),
  ];
  const valor = webs?.some((w) => w.id === webId) ? webId : null;

  async function elegir(nueva: string | null) {
    if (!nueva || nueva === webId) return;
    if (nueva === TODAS) {
      await navigate({ to: "/inicio" });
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
    <div aria-busy={cambiando} className="w-full max-w-sm">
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
