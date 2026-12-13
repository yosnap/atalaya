import { Globe, Plus } from "lucide-react";
import { useState } from "react";
import { Confirmar } from "@/components/alertas/confirmar";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Segmentado } from "@/components/ui/segmentado";
import { anadirCompetidor, cambiarCompetidor, type CompetidoresSeoUi } from "@/server/ui/competidores-functions";
import type { VISTAS_COMPETIDORES } from "@/shared/seo-ui";
import { EstadoVacio } from "./dato";
import { formatearDecimal, formatearEntero } from "./formato";
import { useEscrituraSeo } from "./use-escritura-seo";

type Vista = (typeof VISTAS_COMPETIDORES)[number];

const CAMPO = "min-h-11 w-full rounded-md border border-campo bg-panel px-3.5 py-2.5 text-texto placeholder:text-tenue disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-2 aria-[invalid=true]:border-error";
const formatearInstante = (iso: string): string => new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

function FormularioCompetidor({ siteId, deshabilitado, restantes }: { siteId: string; deshabilitado: boolean; restantes: number }) {
  const [dominio, setDominio] = useState("");
  const { mutacion, error } = useEscrituraSeo<string, { estado: string; domain: string }>(
    siteId,
    (domain) => anadirCompetidor({ data: { siteId, domain } }),
    (r) => (r.estado === "duplicado" ? `${r.domain} ya estaba en la lista.` : `${r.domain} añadido: se leerá el próximo lunes.`),
    "No hemos podido añadir el competidor. Inténtalo de nuevo.",
    () => setDominio(""),
  );
  return (
    <form
      noValidate
      aria-label="Añadir competidor"
      className="flex max-w-xl flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (dominio.trim() !== "") mutacion.mutate(dominio);
      }}
    >
      {error.general ? <InlineNotice nivel="error" title="No se ha añadido">{error.general}</InlineNotice> : null}
      <FormField id="competidor-dominio" label="Dominio del competidor" hint={`Por ejemplo competidor.com. Te quedan ${restantes}.`} errors={error.campos.domain ?? []}>
        {(a) => (
          <input {...a} type="text" inputMode="url" name="dominio" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className={CAMPO} value={dominio} placeholder="competidor.com" onChange={(e) => setDominio(e.target.value)} disabled={deshabilitado || restantes <= 0} />
        )}
      </FormField>
      <div>
        <Button type="submit" className="min-h-11" disabled={deshabilitado || restantes <= 0 || mutacion.isPending}>
          <Plus aria-hidden className="size-4" />
          Añadir competidor
        </Button>
      </div>
    </form>
  );
}

/** Distingue «pendiente» (aún sin leer), «leído sin datos» (se leyó y no trajo palabras) y lectura obsoleta. */
function EstadoLectura({ competidor: c }: { competidor: CompetidoresSeoUi["competidores"][number] }) {
  const l = c.ultimaLectura;
  if (!l) return <>{c.active ? "Pendiente: primera lectura el lunes siguiente" : "Sin lecturas"}</>;
  return (
    <>
      {formatearInstante(l.leidoEn)}
      {l.filas === 0 ? <span className="block text-tenue">Leído sin datos: no devolvió palabras</span> : null}
      {l.obsoleta ? <span className="block font-medium text-ambar-texto">Obsoleta: más de 14 días sin renovarse</span> : null}
    </>
  );
}

function ListaCompetidores({ siteId, datos }: { siteId: string; datos: CompetidoresSeoUi }) {
  const { mutacion } = useEscrituraSeo<{ competitorId: string; active: boolean }, { active: boolean }>(
    siteId,
    (v) => cambiarCompetidor({ data: { siteId, ...v } }),
    (r) => (r.active ? "Competidor reactivado." : "Competidor desactivado: deja de leerse. Su histórico se conserva."),
    "No hemos podido cambiar el competidor. Inténtalo de nuevo.",
  );
  if (datos.competidores.length === 0) return <EstadoVacio titulo="Aún no sigues a ningún competidor">Añade hasta {datos.maximo} dominios. La primera lectura se hace el lunes siguiente.</EstadoVacio>;
  return (
    <table className="tabla-densa w-full">
      <caption className="sr-only">Competidores de la web</caption>
      <thead>
        <tr>
          <th scope="col" className="text-left">Dominio</th>
          <th scope="col" className="text-left">Estado</th>
          <th scope="col" className="text-left">Última lectura</th>
          <th scope="col" className="text-right">Palabras</th>
          <th scope="col" className="text-right">Acción</th>
        </tr>
      </thead>
      <tbody>
        {datos.competidores.map((c) => (
          <tr key={c.id}>
            <th scope="row" className="text-left font-medium">{c.domain}</th>
            <td>{c.active ? "Activo" : "Desactivado"}</td>
            <td>
              <EstadoLectura competidor={c} />
            </td>
            <td className="text-right">{c.ultimaLectura ? formatearEntero(c.ultimaLectura.filas) : "—"}</td>
            <td className="text-right">
              {c.active ? (
                <Confirmar
                  etiqueta="Desactivar"
                  ariaLabel={`Desactivar ${c.domain}`}
                  titulo={`Desactivar ${c.domain}`}
                  descripcion="Dejará de leerse cada semana y sus palabras desaparecerán de las oportunidades. Su histórico se conserva y vuelve al reactivarlo."
                  accion="Desactivar"
                  pendiente={mutacion.isPending}
                  onConfirmar={() => mutacion.mutate({ competitorId: c.id, active: false })}
                  peligro
                />
              ) : (
                <Button variant="secondary" size="sm" aria-label={`Reactivar ${c.domain}`} disabled={mutacion.isPending} onClick={() => mutacion.mutate({ competitorId: c.id, active: true })}>
                  Reactivar
                </Button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TablaOportunidades({ datos }: { datos: CompetidoresSeoUi }) {
  if (datos.oportunidades.length === 0) {
    return <EstadoVacio titulo="Sin oportunidades todavía">Aparecerán cuando se haga la primera lectura semanal de un competidor activo, el lunes siguiente.</EstadoVacio>;
  }
  return (
    <table className="tabla-densa w-full">
      <caption className="sr-only">Palabras en las que posicionan tus competidores y tú no sigues</caption>
      <thead>
        <tr>
          <th scope="col" className="text-left">Palabra</th>
          <th scope="col" className="text-right">Volumen</th>
          <th scope="col" className="text-right">Dificultad</th>
          <th scope="col" className="text-right">Mejor posición</th>
          <th scope="col" className="text-left">Competidores</th>
        </tr>
      </thead>
      <tbody>
        {datos.oportunidades.map((o) => (
          <tr key={o.datosExternos.keyword}>
            <th scope="row" className="text-left font-medium">{o.datosExternos.keyword}</th>
            <td className="text-right">{o.volume === null ? "Sin dato" : formatearEntero(o.volume)}</td>
            <td className="text-right">{o.keywordDifficulty === null ? "Sin dato" : formatearDecimal(o.keywordDifficulty)}</td>
            <td className="text-right">{formatearEntero(o.mejorPosicion)}</td>
            <td>{o.datosExternos.competidores.join(", ")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TablaVentajas({ datos }: { datos: CompetidoresSeoUi }) {
  if (datos.ventajas.length === 0) return <EstadoVacio titulo="Sin ventajas detectadas">Aquí salen las palabras que sigues, en las que posicionas y que ningún competidor activo tiene en su top.</EstadoVacio>;
  return (
    <table className="tabla-densa w-full">
      <caption className="sr-only">Palabras en las que posicionas y tus competidores no</caption>
      <thead>
        <tr>
          <th scope="col" className="text-left">Palabra</th>
          <th scope="col" className="text-right">Tu posición</th>
        </tr>
      </thead>
      <tbody>
        {datos.ventajas.map((v) => (
          <tr key={v.keyword}>
            <th scope="row" className="text-left font-medium">{v.keyword}</th>
            <td className="text-right">{formatearEntero(v.miPosicion)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Competidores de la web: alta y baja, oportunidades y ventajas leídas de la última lectura semanal guardada. */
export function CompetidoresSeo({ siteId, datos, vista, onVista }: { siteId: string; datos: CompetidoresSeoUi; vista: Vista; onVista: (v: Vista) => void }) {
  const activos = datos.competidores.filter((c) => c.active).length;
  const deshabilitado = !datos.moduloActivo || !datos.puedeGestionar;
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-tenue">
        <Globe aria-hidden className="size-4" />
        Se leen una vez por semana, el lunes. Esta pantalla solo muestra lo guardado: no consulta ni gasta nada.
      </p>
      <FormularioCompetidor siteId={siteId} deshabilitado={deshabilitado} restantes={datos.maximo - activos} />
      <Segmentado
        etiqueta="Vista de competidores"
        value={vista}
        onValueChange={onVista}
        opciones={[
          { value: "oportunidades", etiqueta: "Oportunidades" },
          { value: "ventajas", etiqueta: "Ventajas" },
          { value: "competidores", etiqueta: "Competidores" },
        ]}
      />
      {vista === "oportunidades" ? <TablaOportunidades datos={datos} /> : vista === "ventajas" ? <TablaVentajas datos={datos} /> : <ListaCompetidores siteId={siteId} datos={datos} />}
    </div>
  );
}
