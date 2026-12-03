import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AppError, esSesionCaducada, unwrap } from "@/lib/app-error";
import { camposDeZod } from "@/lib/zod-fields";
import { updateWeb } from "@/server/ui/ui-functions";
import { siteInputSchema } from "@/shared/site-schema";

interface Web {
  id: string;
  name: string;
  domain: string;
}

const esquemaEdicion = siteInputSchema.pick({ name: true, domain: true });

function FormularioEdicion({ web, onListo }: { web: Web; onListo: () => void }) {
  const cliente = useQueryClient();
  const [name, setName] = useState(web.name);
  const [domain, setDomain] = useState(web.domain);
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [general, setGeneral] = useState<string | undefined>();

  const guardar = useMutation({
    mutationFn: async (datos: { name: string; domain: string }) => unwrap(await updateWeb({ data: { siteId: web.id, ...datos } })),
    onSuccess: async (actualizada) => {
      await Promise.all([cliente.invalidateQueries({ queryKey: ["ficha", web.id] }), cliente.invalidateQueries({ queryKey: ["conexiones", web.id] }), cliente.invalidateQueries({ queryKey: ["webs"] })]);
      toast.success(`Web ${actualizada.domain} actualizada.`);
      onListo();
    },
    onError: (error) => {
      if (esSesionCaducada(error)) return;
      if (error instanceof AppError && Object.keys(error.fields).length > 0) setCampos(error.fields);
      else setGeneral(error instanceof AppError ? error.message : "No hemos podido guardar los cambios. Inténtalo de nuevo.");
    },
  });

  // Aviso orientativo: el servidor normaliza el dominio (minúsculas, sin esquema ni `www.`).
  const cambiaDominio = domain.trim() !== "" && domain.trim().toLowerCase().replace(/^www\./, "") !== web.domain;

  return (
    <form
      noValidate
      className="mt-4 flex flex-col gap-4"
      onSubmit={(evento) => {
        evento.preventDefault();
        setGeneral(undefined);
        const resultado = esquemaEdicion.safeParse({ name, domain });
        if (!resultado.success) {
          setCampos(camposDeZod(resultado.error));
          return;
        }
        setCampos({});
        guardar.mutate({ name, domain });
      }}
    >
      {general ? <InlineNotice nivel="error" title="No se han guardado los cambios">{general}</InlineNotice> : null}
      <FormField id="editar-web-nombre" label="Nombre" errors={campos.name}>
        {(a) => <Input {...a} name="name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />}
      </FormField>
      <FormField id="editar-web-dominio" label="Dominio" hint="Sin esquema ni ruta, por ejemplo ejemplo.com." errors={campos.domain}>
        {(a) => (
          <Input
            {...a}
            name="domain"
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="font-mono"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
          />
        )}
      </FormField>
      {cambiaDominio ? (
        <InlineNotice nivel="aviso" title="Las conexiones no cambian solas">
          Cambiar el dominio no modifica las fuentes ya enlazadas (GA4, Search Console, GTM, CRMDev). Revísalas en la pestaña Conexiones.
        </InlineNotice>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onListo}>Cancelar</Button>
        <Button type="submit" disabled={guardar.isPending}>{guardar.isPending ? "Guardando…" : "Guardar cambios"}</Button>
      </DialogFooter>
    </form>
  );
}

/** Acción «Editar» de la ficha: abre un diálogo con el nombre y el dominio de la web. */
export function EditarWeb({ web }: { web: Web }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger render={<Button variant="secondary" size="sm" />}>
        <Pencil aria-hidden="true" />
        Editar
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Editar web</DialogTitle>
        <DialogDescription>Cambia el nombre o el dominio de {web.name}.</DialogDescription>
        <FormularioEdicion web={web} onListo={() => setAbierto(false)} />
      </DialogContent>
    </Dialog>
  );
}
