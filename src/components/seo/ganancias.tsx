import type { UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { FiltroLateral } from "@/components/panel/filtro-lateral";
import type { NivelGravedad } from "@/components/panel/punto-gravedad";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatearFechaHora } from "@/lib/format";
import { ZONA_RASTREO } from "@/shared/descripcion-general";
import { busquedaRastreadorSchema } from "@/shared/rastreador-busqueda";
import {
  COLUMNA_GANANCIA_ETIQUETA,
  definicionDeVista,
  esUrlHttp,
  GANANCIAS_CATALOGO,
  type ColumnaGanancia,
  type FilaGanancia,
  type GananciaVista,
  type GananciasUi,
  type NivelGanancia,
  usaRastreo,
} from "@/shared/ganancias";
import { EstadoVacio } from "./dato";
import { formatearDecimal, formatearDia, formatearEntero } from "./formato";
import { useSeguirConsulta } from "./search-console-tabla";

const NIVEL_GRAVEDAD: Record<NivelGanancia, NivelGravedad> = { grave: "alta", medio: "media", informativo: "informativa", positivo: "positivo" };
const NIVEL_TEXTO: Record<NivelGanancia, string> = { grave: "Grave", medio: "Medio", informativo: "Informativo", positivo: "Positivo" };
const SIN_DATO = "—";

function valor(columna: ColumnaGanancia, f: FilaGanancia): string {
  switch (columna) {
    case "clics": return formatearEntero(f.clics);
    case "clicsAnterior": return f.clicsAnterior === null ? SIN_DATO : formatearEntero(f.clicsAnterior);
    case "impresiones": return formatearEntero(f.impresiones);
    case "impresionesAnterior": return f.impresionesAnterior === null ? SIN_DATO : formatearEntero(f.impresionesAnterior);
    case "ctr": return `${formatearDecimal(f.ctr * 100)} %`;
    case "posicion": return f.posicion === null ? SIN_DATO : formatearDecimal(f.posicion);
    case "posicionAnterior": return f.posicionAnterior === null ? SIN_DATO : formatearDecimal(f.posicionAnterior);
    case "potencial": return f.potencial === null ? SIN_DATO : formatearEntero(f.potencial);
    case "enlacesEntrantes": return f.enlacesEntrantes === null ? SIN_DATO : formatearEntero(f.enlacesEntrantes);
    case "codigo": return f.codigo === null ? "Sin respuesta" : String(f.codigo);
    case "destino": return f.destino ?? SIN_DATO;
    case "variantes": return f.variantes === null ? SIN_DATO : formatearEntero(f.variantes);
  }
}

/** Texto, o enlace a pestaña nueva si es una URL http(s) y se pide enlazar (dato externo: nunca se enlaza otra cosa). */
function Enlace({ texto, enlazar }: { texto: string; enlazar: boolean }) {
  if (!enlazar || !esUrlHttp(texto)) return <span className="break-all">{texto}</span>;
  return (
    <a href={texto} target="_blank" rel="noreferrer noopener" className="break-all underline decoration-dotted underline-offset-4 hover:no-underline">
      {texto}
      <span className="sr-only"> (se abre en una pestaña nueva)</span>
    </a>
  );
}

/** Columna «Página» de los cruces: la URL de la fila o, en canibalización, la lista de URLs con sus impresiones y posición. */
function PaginasDeCruce({ fila }: { fila: FilaGanancia }) {
  if (!fila.urls) return fila.pagina ? <Enlace texto={fila.pagina} enlazar /> : <span>{SIN_DATO}</span>;
  const resto = (fila.urlsTotal ?? fila.urls.length) - fila.urls.length;
  return (
    <ul className="flex flex-col gap-1">
      {fila.urls.map((u) => (
        <li key={u.url}>
          <Enlace texto={u.url} enlazar />
          <span className="text-tenue"> · {formatearEntero(u.impresiones)} impr., posición {u.posicion === null ? SIN_DATO : formatearDecimal(u.posicion)}</span>
        </li>
      ))}
      {resto > 0 ? <li className="text-tenue">y {formatearEntero(resto)} más</li> : null}
    </ul>
  );
}

function Panel({ siteId, vista, datos }: { siteId: string; vista: GananciaVista; datos: GananciasUi }) {
  const def = definicionDeVista(vista);
  const resultado = datos.ganancias!.vistas[vista];
  const seguir = useSeguirConsulta(siteId);
  const gestor = datos.puedeGestionar && datos.moduloActivo;
  const pagina = def.dimension === "pagina";
  const cruce = def.dimension === "cruce";
  const enlaces = def.slug === "oportunidades-enlaces-internos";
  const delRastreo = usaRastreo(vista);
  return (
    <section aria-labelledby="titulo-ganancia" className="flex min-w-0 flex-1 flex-col gap-3">
      <div>
        <h3 id="titulo-ganancia" className="text-base font-semibold">{def.etiqueta}</h3>
        <p className="text-tenue">{def.descripcion}</p>
        <p className="text-xs text-tenue">Criterio: {def.criterio}</p>
        {delRastreo && datos.ganancias!.rastreoFecha ? <p className="text-xs text-tenue">{enlaces ? "Enlaces internos" : "Datos"} del rastreo del {formatearFechaHora(datos.ganancias!.rastreoFecha, ZONA_RASTREO)}.</p> : null}
      </div>
      {resultado.sinCalcular ? (
        <div role="status"><span className="sr-only">Leyendo consulta y página</span><Skeleton className="h-40 w-full" /></div>
      ) : null}
      {resultado.fiable && resultado.incompleto ? (
        <InlineNotice nivel="aviso">Google ha devuelto el máximo de filas en una de las lecturas de esta vista: las filas con menos clics no se han podido clasificar y el recuento puede quedarse corto.</InlineNotice>
      ) : null}
      {delRastreo && datos.ganancias!.rastreoError ? (
        <InlineNotice nivel="aviso">No se ha podido leer el rastreo. El resto de vistas no se ve afectado; vuelve a intentarlo en unos minutos.</InlineNotice>
      ) : null}
      {delRastreo && datos.ganancias!.rastreoAntiguo ? (
        <InlineNotice nivel="aviso">El rastreo tiene más de 30 días: puede que ya hayas corregido estas páginas. Lanza un rastreo nuevo para tener cifras actuales.</InlineNotice>
      ) : null}
      {delRastreo && datos.ganancias!.rastreoIncompleto ? (
        <InlineNotice nivel="aviso">El rastreo quedó incompleto (detalle, enlaces o apariciones truncados), así que sus cifras (enlaces entrantes, páginas por ruta) pueden estar infracontadas y esta lista no se muestra. Vuelve a rastrear con más margen para obtener cifras fiables.</InlineNotice>
      ) : null}
      {resultado.sinRastreo && !datos.ganancias!.rastreoError ? (
        <InlineNotice nivel="info">
          Esta vista cruza Search Console con el rastreador y esta web todavía no tiene un rastreo con el detalle guardado. Lanza una auditoría con rastreo desde{" "}
          <Link to="/webs/$webId/rastreador/paginas" params={{ webId: siteId }} search={busquedaRastreadorSchema.parse({})} className="underline underline-offset-4">Rastreador</Link> y vuelve cuando termine.
        </InlineNotice>
      ) : null}
      {resultado.sinCalcular || resultado.sinRastreo || (delRastreo && !resultado.fiable) ? null : !resultado.fiable ? (
        <InlineNotice nivel="aviso">{def.slug === "riesgos-de-canibalizacion"
          ? "Google ha devuelto el máximo de filas en la lectura de consulta y página: pueden faltar URLs de cada consulta y no se puede afirmar cómo se reparten las impresiones, así que esta lista no se muestra."
          : "Google ha devuelto el máximo de filas en una de las lecturas: no se puede afirmar qué ha desaparecido o qué es nuevo, así que esta lista no se muestra."}</InlineNotice>
      ) : resultado.total === 0 ? (
        <EstadoVacio titulo="Sin resultados">{enlaces && resultado.descartadas
          ? `Ninguna de las páginas que el rastreo conoce cumple este criterio en el periodo; ${formatearEntero(resultado.descartadas)} más no aparecen en él.`
          : def.slug === "fallos-de-rastreo" ? "Ninguna página con error en el rastreo recibe búsquedas suficientes en el periodo."
          : def.slug === "trampas-de-rastreo" ? "Ninguna ruta del rastreo acumula tantas URLs de parámetros o paginación como para considerarse una trampa."
          : def.slug === "redirecciones-desperdiciadas" ? "Ninguna URL que redirige recibe enlaces internos ni búsquedas suficientes en el periodo."
          : enlaces ? "Todas las páginas con demanda y posición mejorable que el rastreo conoce ya reciben más de 2 enlaces internos." : "Nada cumple este criterio en el periodo."}</EstadoVacio>
      ) : (
        <>
          <p className="text-tenue">
            {resultado.incompleto ? "≥" : ""}{formatearEntero(resultado.total)} {resultado.total === 1 ? "resultado" : "resultados"}
            {resultado.total > resultado.filas.length ? `; se muestran los ${formatearEntero(resultado.filas.length)} primeros` : ""}.
          </p>
          {enlaces && resultado.descartadas ? <p className="text-xs text-tenue">{formatearEntero(resultado.descartadas)} {resultado.descartadas === 1 ? "página con demanda no aparece" : "páginas con demanda no aparecen"} en el rastreo (otra URL, parámetros de seguimiento o redirección) y no se han podido valorar.</p> : null}
          <div className="tarjeta overflow-x-auto">
            <table className="tabla-densa w-full">
              <caption className="sr-only">{def.etiqueta}</caption>
              <thead>
                <tr>
                  <th scope="col">{pagina ? "Página" : "Consulta"}</th>
                  {cruce ? <th scope="col">{def.slug === "riesgos-de-canibalizacion" ? "Páginas" : "Página"}</th> : null}
                  {def.columnas.map((c) => (
                    <th key={c} scope="col" className="text-right">{COLUMNA_GANANCIA_ETIQUETA[c]}</th>
                  ))}
                  {pagina ? null : <th scope="col" className="text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {resultado.filas.map((f) => (
                  <tr key={`${f.clave}\u0000${f.pagina ?? ""}`}>
                    <th scope="row" className="max-w-[26rem] font-normal"><Enlace texto={f.clave} enlazar={pagina} /></th>
                    {cruce ? <td className="max-w-[30rem]"><PaginasDeCruce fila={f} /></td> : null}
                    {def.columnas.map((c) => (
                      <td key={c} className="text-right tabular-nums">{valor(c, f)}</td>
                    ))}
                    {pagina ? null : (
                      <td className="text-right">
                        <Button variant="secondary" size="sm" disabled={!gestor || seguir.isPending} aria-label={`Seguir la consulta ${f.clave}`} onClick={() => seguir.mutate(f.clave)}>
                          Seguir
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

/** Ganancias rápidas: lista de vistas a la izquierda (punto de nivel, nombre y recuento) y la vista elegida a la derecha. */
export function GananciasRapidas({ siteId, consulta, vista, onVista }: { siteId: string; consulta: UseQueryResult<GananciasUi>; vista: GananciaVista; onVista: (v: GananciaVista) => void }) {
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando las ganancias rápidas</span>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar las ganancias rápidas" />;
  const d = consulta.data;
  const g = d.ganancias;
  if (d.estado !== "ok" || !g) {
    return <InlineNotice nivel={d.estado === "error" ? "error" : "info"}>{d.mensaje ?? "Todavía no hay datos para comparar."}</InlineNotice>;
  }
  const grupos = [
    {
      clave: "vistas",
      titulo: "Ganancias rápidas",
      value: vista,
      onValueChange: (v: string) => onVista(v as GananciaVista),
      opciones: GANANCIAS_CATALOGO.map((def) => ({ value: def.slug, etiqueta: `${def.etiqueta} (${NIVEL_TEXTO[def.nivel]})`, cuenta: g.vistas[def.slug].fiable ? g.vistas[def.slug].total : undefined, sinCifra: g.vistas[def.slug].sinCalcular === true || g.vistas[def.slug].sinRastreo === true, cuentaMinima: g.vistas[def.slug].incompleto, gravedad: NIVEL_GRAVEDAD[def.nivel] })),
    },
  ];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-tenue">
        Del {formatearDia(g.periodo.from)} al {formatearDia(g.periodo.to)} frente al {formatearDia(g.anterior.from)} – {formatearDia(g.anterior.to)}, solo búsquedas web. Para seguir una consulta en Palabras clave usa «Seguir»; el detalle de Search Console está en{" "}
        <Link to="/webs/$webId/seo/search-console" params={{ webId: siteId }} search={{}} className="underline underline-offset-4">Search Console</Link>.
      </p>
      <div className="flex flex-col gap-4 md:flex-row">
        <FiltroLateral grupos={grupos} titulo="Vistas" />
        <Panel siteId={siteId} vista={vista} datos={d} />
      </div>
    </div>
  );
}
