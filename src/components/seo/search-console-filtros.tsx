import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select } from "@/components/ui/select";
import {
  GSC_FILTRO_DIMENSION_ETIQUETA,
  GSC_FILTRO_DIMENSIONES,
  GSC_FILTROS_MAX,
  GSC_OPERADOR_ETIQUETA,
  GSC_OPERADORES,
  type GscFiltro,
  type GscFiltroDimension,
  type GscOperador,
} from "@/shared/search-console-ui";

/** Formulario de un filtro nuevo: dimensión, operador y valor. Se envía con Intro o con el botón. */
function FormularioFiltro({ alAgregar }: { alAgregar: (filtro: GscFiltro) => void }) {
  const [dimension, setDimension] = useState<GscFiltroDimension>("consulta");
  const [operador, setOperador] = useState<GscOperador>("contiene");
  const [valor, setValor] = useState("");
  const limpio = valor.trim();
  return (
    <form
      className="flex w-72 flex-col gap-3"
      aria-label="Agregar filtro"
      onSubmit={(e) => {
        e.preventDefault();
        if (limpio) alAgregar({ dimension, operador, valor: limpio });
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="gsc-filtro-dimension" className="text-sm font-medium">Dimensión</label>
        <Select id="gsc-filtro-dimension" value={dimension} onValueChange={(v) => setDimension(v as GscFiltroDimension)} options={GSC_FILTRO_DIMENSIONES.map((d) => ({ value: d, label: GSC_FILTRO_DIMENSION_ETIQUETA[d] }))} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="gsc-filtro-operador" className="text-sm font-medium">Condición</label>
        <Select id="gsc-filtro-operador" value={operador} onValueChange={(v) => setOperador(v as GscOperador)} options={GSC_OPERADORES.map((o) => ({ value: o, label: GSC_OPERADOR_ETIQUETA[o] }))} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="gsc-filtro-valor" className="text-sm font-medium">Valor</label>
        <input
          id="gsc-filtro-valor"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          maxLength={200}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          placeholder={dimension === "pais" ? "Código de país, por ejemplo ESP" : dimension === "dispositivo" ? "DESKTOP, MOBILE o TABLET" : "Texto a buscar"}
          className="min-h-11 rounded-md border border-campo bg-panel px-3.5 py-2.5 text-texto placeholder:text-tenue"
        />
      </div>
      <Button type="submit" disabled={!limpio}>Aplicar filtro</Button>
    </form>
  );
}

/** Filtros activos como chips quitables y el botón «Agregar filtro» (máximo 4, uno por clic en la URL). */
export function FiltrosSearchConsole({ filtros, alCambiar }: { filtros: GscFiltro[]; alCambiar: (filtros: GscFiltro[]) => void }) {
  const [abierto, setAbierto] = useState(false);
  const lleno = filtros.length >= GSC_FILTROS_MAX;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ul className="contents" aria-label="Filtros activos">
        {filtros.map((f, i) => (
          <li key={`${f.dimension}:${f.operador}:${f.valor}`} className="inline-flex items-center gap-1 rounded-full border border-linea-fuerte bg-panel py-0.5 pr-0.5 pl-3 text-sm">
            <span>
              {GSC_FILTRO_DIMENSION_ETIQUETA[f.dimension]} {GSC_OPERADOR_ETIQUETA[f.operador]} «{f.valor}»
            </span>
            <button
              type="button"
              aria-label={`Quitar el filtro ${GSC_FILTRO_DIMENSION_ETIQUETA[f.dimension]} ${GSC_OPERADOR_ETIQUETA[f.operador]} ${f.valor}`}
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-hover md:size-8"
              onClick={() => alCambiar(filtros.filter((_, j) => j !== i))}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <Popover open={abierto} onOpenChange={setAbierto}>
        <PopoverTrigger render={<Button variant="secondary" size="sm" disabled={lleno} />}>
          <Plus aria-hidden="true" />
          Agregar filtro
        </PopoverTrigger>
        <PopoverContent>
          <FormularioFiltro
            alAgregar={(f) => {
              alCambiar([...filtros, f]);
              setAbierto(false);
            }}
          />
          <PopoverClose className="sr-only">Cerrar</PopoverClose>
        </PopoverContent>
      </Popover>
      {lleno ? <span className="text-sm text-tenue">Máximo {GSC_FILTROS_MAX} filtros.</span> : null}
    </div>
  );
}
