import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { ErrorPanelBarra } from "@/components/panel/error-panel-barra";
import { ENLACE, ENLACE_HIJO } from "@/components/panel/estilos-barra";
import { InsigniaContador } from "@/components/panel/insignia-contador";
import { contadorDeEntrada, entradasWeb, type EntradaWeb, type GrupoWeb } from "@/components/panel/navegacion-web";
import { Skeleton } from "@/components/ui/skeleton";
import { barraGruposQuery, contadoresBarraQuery, fichaQuery, modulosWebQuery } from "@/lib/queries";
import { unwrap } from "@/lib/app-error";
import { cn } from "@/lib/utils";
import { setBarraGrupos } from "@/server/ui/preferencias-functions";
import type { ContadorBarra } from "@/shared/contadores-barra";
import type { BarraGrupos } from "@/shared/preferencias-barra";

interface PropiedadesEntrada {
  entrada: EntradaWeb;
  webId: string;
  onNavegar?: () => void;
  /** Clase del enlace y contenido; las sueltas y las de un grupo se pintan distinto. */
  clase: string;
  hijo?: boolean;
  Icono?: GrupoWeb["icono"];
  contadores?: Record<string, ContadorBarra>;
}

function EnlaceEntrada({ entrada, webId, onNavegar, clase, hijo, Icono, contadores }: PropiedadesEntrada) {
  const IconoFinal = entrada.icono ?? Icono;
  const contador = contadorDeEntrada(entrada.clave, contadores);
  return (
    // `to` viene del módulo de navegación (rutas tipadas del árbol); los search son opcionales en ejecución.
    <Link
      to={entrada.to as never}
      params={{ webId } as never}
      search={{} as never}
      activeOptions={{ exact: entrada.exacta === true }}
      onClick={onNavegar}
      className={clase}
    >
      {hijo ? <span aria-hidden="true" className="punto-hijo" /> : IconoFinal ? <IconoFinal className="size-4 shrink-0" aria-hidden="true" /> : null}
      {entrada.etiqueta}
      {contador ? <InsigniaContador total={contador.total} nivel={contador.nivel} texto={contador.texto} /> : null}
    </Link>
  );
}

interface PropiedadesGrupo {
  grupo: GrupoWeb;
  webId: string;
  plegado: boolean;
  alAlternar: (clave: string) => void;
  onNavegar?: () => void;
  contadores?: Record<string, ContadorBarra>;
}

/** Grupo de la barra: icono, texto en negrita y chevron; sus entradas cuelgan con una guía fina y un punto gris. */
function GrupoBarra({ grupo, webId, plegado, alAlternar, onNavegar, contadores }: PropiedadesGrupo) {
  const Icono = grupo.icono;
  const unica = grupo.entradas.length === 1 ? grupo.entradas[0] : undefined;
  // Un grupo con una sola entrada visible no necesita desplegable: se pinta como entrada simple.
  if (unica) return <EnlaceEntrada entrada={unica} webId={webId} onNavegar={onNavegar} clase={ENLACE} Icono={Icono} contadores={contadores} />;
  const idLista = `barra-grupo-${grupo.clave}`;
  return (
    <div className="flex flex-col gap-0.5">
      <button type="button" aria-expanded={!plegado} aria-controls={idLista} onClick={() => alAlternar(grupo.clave)} className={cn(ENLACE, "w-full font-semibold")}>
        {Icono ? <Icono className="size-4 shrink-0" aria-hidden="true" /> : null}
        <span className="flex-1 text-left">{grupo.titulo}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-barra-tenue motion-safe:transition-transform", plegado && "-rotate-90")} aria-hidden="true" />
      </button>
      <ul
        id={idLista}
        // Plegado oculta las hijas salvo la de la ruta activa, para no perder la referencia de dónde estás.
        className={cn("ml-[1.1875rem] flex flex-col gap-0.5 border-l border-barra-hover pl-2", plegado && "[&>li:not(:has([aria-current=page]))]:hidden")}
      >
        {grupo.entradas.map((entrada) => (
          <li key={entrada.clave}>
            <EnlaceEntrada entrada={entrada} webId={webId} onNavegar={onNavegar} clase={ENLACE_HIJO} hijo contadores={contadores} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Cuadros de mando de la web activa. Solo se pinta con la ficha cargada: mientras carga hay un esqueleto y, si la
 * web es ajena o falla, no se ofrece ninguna entrada (así no hay entradas de otra web ni parpadeo de permisos).
 * Los grupos plegados se recuerdan por usuario en el servidor; el valor llega ya en la carga de la ruta.
 */
export function BarraWeb({ webId, onNavegar }: { webId: string; onNavegar?: () => void }) {
  const ficha = useQuery(fichaQuery(webId));
  const modulos = useQuery(modulosWebQuery(webId));
  const preferencia = useQuery(barraGruposQuery());
  // Solo los gestores ven las secciones que se cuentan; un colaborador no lanza la consulta.
  const contadoresConsulta = useQuery({ ...contadoresBarraQuery(webId), enabled: ficha.data?.puedeGestionar === true });
  const contadores = contadoresConsulta.data?.contadores;
  const cliente = useQueryClient();
  const guardar = useMutation({
    mutationFn: async (plegados: string[]) => unwrap(await setBarraGrupos({ data: { plegados } })),
    onMutate: (plegados) => {
      cliente.setQueryData<BarraGrupos>(barraGruposQuery().queryKey, { plegados });
    },
    // Si falla el guardado la barra sigue funcionando en esta sesión; se vuelve a leer lo que hay en el servidor.
    onError: () => void cliente.invalidateQueries({ queryKey: barraGruposQuery().queryKey }),
  });
  if (ficha.isError) return <ErrorPanelBarra />;
  if (!ficha.isSuccess) {
    return <Skeleton role="status" aria-label="Cargando las secciones de la web" className="h-40 w-full bg-barra-hover" />;
  }
  const plegados = preferencia.data?.plegados ?? [];
  // Parte siempre del último valor de la caché (ya actualizado de forma optimista): dos clics seguidos no se pisan.
  const alternar = (clave: string) => {
    const actuales = cliente.getQueryData<BarraGrupos>(barraGruposQuery().queryKey)?.plegados ?? [];
    guardar.mutate(actuales.includes(clave) ? actuales.filter((c) => c !== clave) : [...actuales, clave]);
  };
  // `null` mientras cargan los módulos o si la lectura falla: entonces se muestra todo, como siempre.
  const activos = modulos.data ? new Set(modulos.data.modulos.filter((m) => m.activo).map((m) => m.modulo)) : null;
  const grupos = entradasWeb({ gestor: ficha.data.puedeGestionar === true, permisos: ficha.data.permisos ?? [], activos });
  return (
    <nav aria-label="Secciones de la web" className="flex flex-col gap-0.5">
      {grupos.map((grupo) =>
        grupo.titulo === null ? (
          grupo.entradas.map((entrada) => <EnlaceEntrada key={entrada.clave} entrada={entrada} webId={webId} onNavegar={onNavegar} clase={ENLACE} contadores={contadores} />)
        ) : (
          <GrupoBarra key={grupo.clave} grupo={grupo} webId={webId} plegado={plegados.includes(grupo.clave)} alAlternar={alternar} onNavegar={onNavegar} contadores={contadores} />
        ),
      )}
    </nav>
  );
}
