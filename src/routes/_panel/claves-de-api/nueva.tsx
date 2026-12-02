import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { AppError, esSesionCaducada, unwrap } from "@/lib/app-error";
import { useBorrador } from "@/lib/drafts";
import { camposDeZod } from "@/lib/zod-fields";
import { createClave } from "@/server/ui/ui-functions";
import { SCOPES, scopeListSchema, type Scope } from "@/shared/scopes";
import { ETIQUETA_ALCANCE, type ClaveEmitidaUi } from "@/shared/ui-contract";

export const Route = createFileRoute("/_panel/claves-de-api/nueva")({
  head: () => ({ meta: [{ title: "Nueva clave de API · Atalaya" }] }),
  component: NuevaClave,
});

const esquema = z.object({ name: z.string().trim().min(1, "Escribe un nombre para reconocer la clave.").max(100, "Máximo 100 caracteres."), scopes: scopeListSchema });

function NuevaClave() {
  const cliente = useQueryClient();
  const borrador = useBorrador<{ name: string; scopes: Scope[]; expiresOn: string }>("clave-nueva", { name: "", scopes: [], expiresOn: "" });
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [general, setGeneral] = useState<string | undefined>();
  // La clave completa solo vive en memoria de este componente: nunca en URL, storage ni registros.
  const [emitida, setEmitida] = useState<ClaveEmitidaUi | null>(null);

  const crear = useMutation({
    // La clave completa no debe sobrevivir al componente en la caché de mutaciones.
    gcTime: 0,
    mutationFn: async () =>
      unwrap(
        await createClave({
          data: { name: borrador.valor.name, scopes: borrador.valor.scopes, expiresOn: borrador.valor.expiresOn || null },
        }),
      ),
    onSuccess: async (clave) => {
      borrador.descartar();
      setEmitida(clave);
      await cliente.invalidateQueries({ queryKey: ["claves"] });
    },
    onError: (error) => {
      if (esSesionCaducada(error)) return;
      if (error instanceof AppError && Object.keys(error.fields).length > 0) setCampos(error.fields);
      else setGeneral(error instanceof AppError ? error.message : "No hemos podido crear la clave. Inténtalo de nuevo.");
    },
  });

  if (emitida) return <ClaveCreada clave={emitida} />;

  const alternar = (scope: Scope, marcado: boolean) =>
    borrador.cambiar({ scopes: SCOPES.filter((s) => (s === scope ? marcado : borrador.valor.scopes.includes(s))) });

  return (
    <div className="max-w-xl">
      <Link to="/claves-de-api" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-3" })}>
        <ArrowLeft aria-hidden="true" />
        Claves de API
      </Link>
      <h1 className="mt-2 text-2xl leading-tight font-semibold">Nueva clave de API</h1>
      <form
        noValidate
        className="mt-6 flex flex-col gap-4"
        onSubmit={(evento) => {
          evento.preventDefault();
          setGeneral(undefined);
          const resultado = esquema.safeParse({ name: borrador.valor.name, scopes: borrador.valor.scopes });
          if (!resultado.success) {
            setCampos(camposDeZod(resultado.error));
            return;
          }
          setCampos({});
          crear.mutate();
        }}
      >
        {general ? <InlineNotice nivel="error" title="No se ha creado la clave">{general}</InlineNotice> : null}
        <FormField id="nombre-clave" label="Nombre" hint="Para reconocerla después, por ejemplo «Informe semanal»." errors={campos.name}>
          {(a) => <Input {...a} name="name" autoComplete="off" value={borrador.valor.name} onChange={(e) => borrador.cambiar({ name: e.target.value })} />}
        </FormField>

        <fieldset className="flex flex-col gap-2" aria-describedby={campos.scopes ? "alcances-error" : undefined}>
          <legend className="font-medium">Alcances</legend>
          {SCOPES.map((scope) => (
            <label key={scope} className="flex min-h-11 cursor-pointer items-center gap-3">
              <Checkbox checked={borrador.valor.scopes.includes(scope)} onCheckedChange={(marcado) => alternar(scope, marcado === true)} />
              <span>{ETIQUETA_ALCANCE[scope]}</span>
              <span className="font-mono text-xs text-tenue">{scope}</span>
            </label>
          ))}
          {campos.scopes ? <p id="alcances-error" role="alert" className="font-medium text-error">{campos.scopes.join(" ")}</p> : null}
        </fieldset>

        <FormField id="caducidad" label="Caducidad (opcional)" hint="Déjala sin fecha para que no caduque. Caduca a las 23:59 (hora de Madrid) del día elegido." errors={campos.expiresOn}>
          {(a) => <DatePicker {...a} value={borrador.valor.expiresOn} onChange={(expiresOn) => borrador.cambiar({ expiresOn })} />}
        </FormField>

        <div className="flex gap-3">
          <Button type="submit" disabled={crear.isPending}>
            {crear.isPending ? "Creando…" : "Crear clave"}
          </Button>
          <Link to="/claves-de-api" className={buttonVariants({ variant: "secondary" })}>Cancelar</Link>
        </div>
      </form>
    </div>
  );
}

function ClaveCreada({ clave }: { clave: ClaveEmitidaUi }) {
  const [copiada, setCopiada] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(clave.key);
      setCopiada(true);
      toast.success("Clave copiada al portapapeles.");
    } catch {
      toast.error("No se ha podido copiar. Selecciona la clave y cópiala a mano.");
    }
  };
  return (
    <div className="max-w-xl">
      <h1 className="text-2xl leading-tight font-semibold">Clave creada</h1>
      <InlineNotice nivel="aviso" title="Cópiala ahora" className="mt-4">
        Esta es la única vez que se muestra la clave completa. Al salir de esta pantalla no podrás volver a verla; si la pierdes, tendrás que crear otra.
      </InlineNotice>
      <p className="mt-6 font-medium">{clave.name}</p>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <code data-testid="clave-emitida" className="min-w-0 flex-1 rounded-sm border border-linea-fuerte bg-fondo px-3 py-2.5 font-mono text-sm break-all select-all">
          {clave.key}
        </code>
        <Button variant="secondary" onClick={() => void copiar()}>
          {copiada ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copiada ? "Copiada" : "Copiar"}
        </Button>
      </div>
      <Link to="/claves-de-api" className={buttonVariants({ variant: "primary", className: "mt-6" })}>
        Ya la he copiado
      </Link>
    </div>
  );
}
