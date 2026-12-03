import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Combobox } from "@/components/ui/combobox";
import { crmdevEstadoQuery, crmdevListadoQuery } from "@/lib/queries";

interface Propiedades {
  /** Prefijo de los ids de los campos, para poder tener dos selectores en pantallas distintas. */
  idBase: string;
  clienteId: string | null;
  proyectoId: string | null;
  onClienteChange: (id: string | null) => void;
  onProyectoChange: (id: string | null) => void;
  errores?: string[];
  /** En pantallas anchas pone cliente y proyecto uno al lado del otro; en móvil siempre apilados. */
  horizontal?: boolean;
}

/**
 * Elige cliente y proyecto de CRMDev. Si CRMDev no está configurado o no responde, avisa y deja
 * seguir sin vínculo: nunca bloquea el formulario ni borra lo escrito.
 */
export function SelectorCrmdev({ idBase, clienteId, proyectoId, onClienteChange, onProyectoChange, errores, horizontal = false }: Propiedades) {
  const estado = useQuery(crmdevEstadoQuery());
  const activo = estado.data?.configurada === true && estado.data.enabled;
  const listado = useQuery({ ...crmdevListadoQuery(), enabled: activo });

  if (estado.isPending) return <p className="text-tenue" role="status">Comprobando CRMDev…</p>;
  if (estado.isError || !activo) {
    return (
      <InlineNotice nivel="info" title="CRMDev no está conectado">
        Puedes guardar la web sin vincularla. Para vincular, un gestor del espacio debe configurar la cuenta.{" "}
        <Link to="/integraciones/crmdev" className="inline-flex min-h-11 items-center underline underline-offset-4">Configurar CRMDev</Link>
      </InlineNotice>
    );
  }
  if (listado.isPending) return <p className="text-tenue" role="status">Cargando clientes y proyectos de CRMDev…</p>;
  if (listado.isError) {
    return (
      <InlineNotice nivel="aviso" title="CRMDev no responde">
        No hemos podido cargar clientes y proyectos. Puedes guardar la web sin vincular y hacerlo después; lo escrito se conserva.
        <button type="button" className="ml-2 cursor-pointer underline" onClick={() => void listado.refetch()}>Reintentar</button>
      </InlineNotice>
    );
  }
  const { clientes, proyectos, posiblesMas } = listado.data;
  const nombreCliente = (id: string | null) => clientes.find((c) => c.id === id)?.name;
  // Un id que no está en la lista (por ejemplo, venido de la URL) deja el selector vacío, sin error.
  const clienteValido = clientes.some((c) => c.id === clienteId) ? clienteId : null;
  const visibles = clienteValido ? proyectos.filter((p) => p.clientId === clienteValido) : proyectos;
  const proyectoValido = visibles.some((p) => p.id === proyectoId) ? proyectoId : null;
  return (
    <div className="flex flex-col gap-4">
      {posiblesMas ? <InlineNotice nivel="aviso">La lista de CRMDev llega al máximo de 200 resultados: puede haber más clientes o proyectos que no aparecen aquí.</InlineNotice> : null}
      <div className={horizontal ? "grid gap-4 md:grid-cols-2 md:items-start" : "flex flex-col gap-4"} data-testid="selector-crmdev">
        <FormField id={`${idBase}-cliente`} label="Cliente de CRMDev (opcional)" hint="Filtra los proyectos. Escribe para buscar.">
          {(a) => (
            <Combobox {...a} value={clienteValido} onValueChange={(v) => { onClienteChange(v); onProyectoChange(null); }} listLabel="Clientes de CRMDev" emptyText="Ningún cliente coincide." options={clientes.map((c) => ({ value: c.id, label: c.name }))} />
          )}
        </FormField>
        <FormField id={`${idBase}-proyecto`} label="Proyecto de CRMDev (opcional)" errors={errores}>
          {(a) => (
            <Combobox
              {...a}
              value={proyectoValido}
              onValueChange={(v) => {
                onProyectoChange(v);
                const elegido = proyectos.find((p) => p.id === v);
                if (elegido?.clientId) onClienteChange(elegido.clientId);
              }}
              listLabel="Proyectos de CRMDev"
              emptyText="Ningún proyecto coincide."
              options={visibles.map((p) => ({ value: p.id, label: !clienteValido && nombreCliente(p.clientId) ? `${p.name} (${nombreCliente(p.clientId)})` : p.name }))}
            />
          )}
        </FormField>
      </div>
    </div>
  );
}
