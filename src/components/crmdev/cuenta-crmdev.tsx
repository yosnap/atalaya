import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { unwrap } from "@/lib/app-error";
import { crmdevEstadoQuery } from "@/lib/queries";
import { cambiarCrmdev, guardarCrmdev } from "@/server/ui/crmdev-functions";
import { aErrorDeFormulario, type ErrorDeFormulario } from "@/components/conexiones/errores";

const SIN_ERROR: ErrorDeFormulario = { campos: {}, general: undefined };

/** Dirección y clave de CRMDev del espacio. La clave se pega, se verifica y se cifra; nunca se vuelve a mostrar. */
export function CuentaCrmdev() {
  const cliente = useQueryClient();
  const consulta = useQuery(crmdevEstadoQuery());
  const [url, setUrl] = useState<string | undefined>();
  const [clave, setClave] = useState("");
  const [error, setError] = useState(SIN_ERROR);

  const refrescar = () => cliente.invalidateQueries({ queryKey: ["crmdev"] });
  const guardar = useMutation({
    mutationFn: async (datos: { url: string; key?: string }) => unwrap(await guardarCrmdev({ data: datos })),
    onMutate: () => setError(SIN_ERROR),
    onSuccess: async () => {
      setClave("");
      setUrl(undefined);
      toast.success("CRMDev conectado y comprobado.");
      await refrescar();
    },
    onError: (e) => setError(aErrorDeFormulario(e, "No hemos podido guardar CRMDev. Inténtalo de nuevo.") ?? SIN_ERROR),
  });
  const cambiar = useMutation({
    mutationFn: async (enabled: boolean) => unwrap(await cambiarCrmdev({ data: { enabled } })),
    onSuccess: async (e) => {
      toast.success(e.enabled ? "CRMDev encendido." : "CRMDev apagado: Atalaya no le hará peticiones.");
      await refrescar();
    },
    onError: (e) => setError(aErrorDeFormulario(e, "No hemos podido cambiar el estado de CRMDev.") ?? SIN_ERROR),
  });

  if (consulta.isPending) return <p className="text-tenue" role="status">Cargando CRMDev…</p>;
  if (consulta.isError) return <InlineNotice nivel="error">No se ha podido leer el estado de CRMDev.</InlineNotice>;
  const estado = consulta.data;
  const urlActual = url ?? estado.url ?? "";
  const cambioDeUrl = estado.configurada && urlActual !== estado.url;

  return (
    <section aria-labelledby="t-crmdev" className="rounded-md border border-linea bg-panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="t-crmdev" className="text-lg font-semibold">CRMDev</h3>
          <p className="text-tenue">
            {!estado.configurada ? "Sin conectar." : estado.enabled ? "Conectado y encendido." : "Conectado pero apagado: no se hacen peticiones."}
          </p>
        </div>
        {estado.configurada && estado.puedeGestionar ? (
          <Button variant="secondary" disabled={cambiar.isPending} onClick={() => cambiar.mutate(!estado.enabled)}>
            {estado.enabled ? "Apagar" : "Encender"}
          </Button>
        ) : null}
      </div>
      {estado.puedeGestionar ? (
        <form
          noValidate
          className="mt-3 flex max-w-xl flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            guardar.mutate({ url: urlActual, ...(clave.trim() !== "" ? { key: clave } : {}) });
          }}
        >
          {error.general ? <InlineNotice nivel="error" title="No se ha guardado CRMDev">{error.general}</InlineNotice> : null}
          <FormField id="crmdev-url" label="Dirección del MCP de CRMDev" hint="Termina en /api/mcp/sse y es HTTPS, por ejemplo https://crmdev.tech/api/mcp/sse." errors={error.campos.url}>
            {(a) => (
              <Input {...a} name="crmdev-url" type="url" inputMode="url" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="font-mono" value={urlActual} onChange={(e) => setUrl(e.target.value)} />
            )}
          </FormField>
          <FormField
            id="crmdev-clave"
            label="Clave de API de CRMDev"
            hint={cambioDeUrl ? "Has cambiado la dirección: pega de nuevo la clave." : estado.configurada ? "Déjala vacía para conservar la actual. Se cifra y no se vuelve a mostrar." : "De solo lectura. Se cifra en el servidor y no se vuelve a mostrar."}
            errors={error.campos.key}
          >
            {(a) => (
              <Input {...a} name="crmdev-clave" type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="font-mono" value={clave} onChange={(e) => setClave(e.target.value)} />
            )}
          </FormField>
          <div>
            <Button type="submit" disabled={guardar.isPending || urlActual.trim() === ""}>
              {guardar.isPending ? "Comprobando…" : estado.configurada ? "Guardar y comprobar" : "Conectar CRMDev"}
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
