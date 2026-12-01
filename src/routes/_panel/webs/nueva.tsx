import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { SelectorCrmdev } from "@/components/crmdev/selector-crmdev";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppError, esSesionCaducada, unwrap } from "@/lib/app-error";
import { useBorrador } from "@/lib/drafts";
import { espacioQuery, websQuery } from "@/lib/queries";
import { camposDeZod } from "@/lib/zod-fields";
import { vincularCrmdev } from "@/server/ui/crmdev-functions";
import { createWeb } from "@/server/ui/ui-functions";
import { siteInputSchema } from "@/shared/site-schema";

export const Route = createFileRoute("/_panel/webs/nueva")({
  head: () => ({ meta: [{ title: "Añadir web · Atalaya" }] }),
  component: NuevaWeb,
});

function NuevaWeb() {
  const navigate = useNavigate();
  const cliente = useQueryClient();
  const borrador = useBorrador("web-nueva", { name: "", domain: "" });
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [general, setGeneral] = useState<string | undefined>();
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [proyectoId, setProyectoId] = useState<string | null>(null);

  const crear = useMutation({
    mutationFn: async (datos: { name: string; domain: string; projectId: string | null }) => {
      // Fija la referencia de «visto» con las webs que ya existían, para que la nueva salga encendida.
      const espacio = await cliente.fetchQuery(espacioQuery());
      await cliente.fetchQuery(websQuery(espacio.workspaceId));
      const web = unwrap(await createWeb({ data: { name: datos.name, domain: datos.domain } }));
      // La web ya está guardada: si CRMDev falla, se avisa y se puede vincular después desde Conexiones.
      let vinculada = datos.projectId === null;
      if (datos.projectId !== null) {
        try {
          unwrap(await vincularCrmdev({ data: { siteId: web.id, projectId: datos.projectId } }));
          vinculada = true;
        } catch {
          vinculada = false;
        }
      }
      return { ...web, vinculada };
    },
    onSuccess: async (web) => {
      borrador.descartar();
      await cliente.invalidateQueries({ queryKey: ["webs"] });
      toast.success(`Web ${web.domain} añadida.`);
      if (!web.vinculada) toast.warning("La web se ha guardado, pero no se ha podido vincular con CRMDev. Vincúlala después desde Conexiones.");
      void navigate({ to: "/webs", search: { buscar: undefined } });
    },
    onError: (error) => {
      // La sesión caducada la atiende el punto único; el borrador se conserva.
      if (esSesionCaducada(error)) return;
      if (error instanceof AppError && Object.keys(error.fields).length > 0) setCampos(error.fields);
      else setGeneral(error instanceof AppError ? error.message : "No hemos podido guardar la web. Inténtalo de nuevo.");
    },
  });

  return (
    <div className="max-w-xl">
      <Link to="/webs" search={{ buscar: undefined }} className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-3" })}>
        <ArrowLeft aria-hidden="true" />
        Webs
      </Link>
      <h1 className="mt-2 text-3xl leading-tight font-semibold">Añadir web</h1>
      <form
        noValidate
        className="mt-6 flex flex-col gap-4"
        onSubmit={(evento) => {
          evento.preventDefault();
          setGeneral(undefined);
          const resultado = siteInputSchema.safeParse(borrador.valor);
          if (!resultado.success) {
            setCampos(camposDeZod(resultado.error));
            return;
          }
          setCampos({});
          crear.mutate({ name: borrador.valor.name, domain: borrador.valor.domain, projectId: proyectoId });
        }}
      >
        {general ? <InlineNotice nivel="error" title="No se ha guardado la web">{general}</InlineNotice> : null}
        <FormField id="name" label="Nombre" errors={campos.name}>
          {(a) => (
            <Input {...a} name="name" autoComplete="off" value={borrador.valor.name} onChange={(e) => borrador.cambiar({ name: e.target.value })} />
          )}
        </FormField>
        <FormField id="domain" label="Dominio" hint="Sin esquema ni ruta, por ejemplo ejemplo.com." errors={campos.domain}>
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
              value={borrador.valor.domain}
              onChange={(e) => borrador.cambiar({ domain: e.target.value })}
            />
          )}
        </FormField>
        <SelectorCrmdev idBase="nueva" clienteId={clienteId} proyectoId={proyectoId} onClienteChange={setClienteId} onProyectoChange={setProyectoId} />
        <div className="flex gap-3">
          <Button type="submit" disabled={crear.isPending}>
            {crear.isPending ? "Guardando…" : "Guardar web"}
          </Button>
          <Link to="/webs" search={{ buscar: undefined }} className={buttonVariants({ variant: "secondary" })}>
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  );
}
