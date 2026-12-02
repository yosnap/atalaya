import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { unwrap } from "@/lib/app-error";
import { vincularProyectoClarity } from "@/server/ui/clarity-functions";
import { listarZonasCloudflare, vincularZonaCloudflare } from "@/server/ui/cloudflare-functions";
import { aErrorDeFormulario, type ErrorDeFormulario } from "./errores";

const SIN_ERROR: ErrorDeFormulario = { campos: {}, general: undefined };

function useRefrescar(siteId: string) {
  const cliente = useQueryClient();
  return () =>
    Promise.all([cliente.invalidateQueries({ queryKey: ["conexiones", siteId] }), cliente.invalidateQueries({ queryKey: ["ficha", siteId] }), cliente.invalidateQueries({ queryKey: ["webs"] })]);
}

/** El token se pega, se verifica en el servidor y se cifra; no se guarda en el navegador ni se vuelve a mostrar. */
export function VinculoCloudflare({ siteId }: { siteId: string }) {
  const refrescar = useRefrescar(siteId);
  const [token, setToken] = useState("");
  const [zona, setZona] = useState<string | null>(null);
  const [error, setError] = useState(SIN_ERROR);

  const listar = useMutation({
    mutationFn: async () => unwrap(await listarZonasCloudflare({ data: { siteId, token } })),
    onMutate: () => { setError(SIN_ERROR); setZona(null); },
    onError: (e) => setError(aErrorDeFormulario(e, "No hemos podido verificar el token. Inténtalo de nuevo.") ?? error),
  });
  const vincular = useMutation({
    mutationFn: async (zoneId: string) => unwrap(await vincularZonaCloudflare({ data: { siteId, token, zoneId } })),
    onSuccess: async () => {
      setToken("");
      toast.success("Cloudflare enlazado. La primera lectura ya está pedida.");
      await refrescar();
    },
    onError: (e) => setError(aErrorDeFormulario(e, "No hemos podido enlazar la zona. Inténtalo de nuevo.") ?? error),
  });
  const items = listar.data?.items ?? [];

  return (
    <div className="mt-3 flex max-w-xl flex-col gap-4">
      {error.general ? <InlineNotice nivel="error" title="No se ha completado la acción">{error.general}</InlineNotice> : null}
      <FormField id="cloudflare-token" label="Token de la API de Cloudflare" hint="Con permiso de lectura de analíticas de la zona. Se cifra en el servidor y no se vuelve a mostrar." errors={error.campos.token}>
        {(a) => (
          <Input {...a} name="cloudflare-token" type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="font-mono" value={token} onChange={(e) => { setToken(e.target.value); listar.reset(); setZona(null); }} />
        )}
      </FormField>
      <div>
        <Button variant="secondary" disabled={token.trim() === "" || listar.isPending} onClick={() => listar.mutate()}>
          {listar.isPending ? "Verificando…" : "Verificar token y cargar zonas"}
        </Button>
      </div>
      {listar.data ? (
        items.length === 0 ? (
          <InlineNotice nivel="aviso">El token no ve ninguna zona de Cloudflare.</InlineNotice>
        ) : (
          <>
            <FormField id="cloudflare-zona" label="Zona" hint="Escribe para filtrar la lista." errors={error.campos.zoneId}>
              {(a) => (
                <Combobox {...a} value={zona} onValueChange={setZona} listLabel="Zonas de Cloudflare" emptyText="Ninguna zona coincide." options={items.map((i) => ({ value: i.id, label: i.detail ? `${i.label} (${i.detail})` : i.label }))} />
              )}
            </FormField>
            <div>
              <Button disabled={!zona || vincular.isPending} onClick={() => zona && vincular.mutate(zona)}>
                {vincular.isPending ? "Enlazando…" : "Enlazar a esta web"}
              </Button>
            </div>
          </>
        )
      ) : null}
    </div>
  );
}

export function VinculoClarity({ siteId }: { siteId: string }) {
  const refrescar = useRefrescar(siteId);
  const [projectId, setProjectId] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState(SIN_ERROR);
  const vincular = useMutation({
    mutationFn: async () => unwrap(await vincularProyectoClarity({ data: { siteId, projectId, token } })),
    onMutate: () => setError(SIN_ERROR),
    onSuccess: async () => {
      setToken("");
      toast.success("Clarity enlazado.");
      await refrescar();
    },
    onError: (e) => setError(aErrorDeFormulario(e, "No hemos podido enlazar Clarity. Inténtalo de nuevo.") ?? error),
  });
  return (
    <form
      noValidate
      className="mt-3 flex max-w-xl flex-col gap-4"
      onSubmit={(e) => { e.preventDefault(); vincular.mutate(); }}
    >
      {error.general ? <InlineNotice nivel="error" title="No se ha completado la acción">{error.general}</InlineNotice> : null}
      <FormField id="clarity-proyecto" label="Identificador del proyecto" hint="Lo ves en la dirección del proyecto en Clarity." errors={error.campos.projectId}>
        {(a) => <Input {...a} name="clarity-proyecto" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="font-mono" value={projectId} onChange={(e) => setProjectId(e.target.value)} />}
      </FormField>
      <FormField id="clarity-token" label="Token de exportación de datos" hint="Se cifra en el servidor y no se vuelve a mostrar." errors={error.campos.token}>
        {(a) => <Input {...a} name="clarity-token" type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="font-mono" value={token} onChange={(e) => setToken(e.target.value)} />}
      </FormField>
      <div>
        <Button type="submit" disabled={projectId.trim() === "" || token.trim() === "" || vincular.isPending}>
          {vincular.isPending ? "Enlazando…" : "Enlazar a esta web"}
        </Button>
      </div>
    </form>
  );
}
