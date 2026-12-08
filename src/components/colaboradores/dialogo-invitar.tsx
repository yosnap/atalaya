import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AppError, esSesionCaducada, unwrap } from "@/lib/app-error";
import { camposDeZod } from "@/lib/zod-fields";
import { invitarColaborador } from "@/server/ui/colaboradores-functions";
import { COLLABORATOR_PERMISSIONS, COLLABORATOR_PERMISSION_LABELS, type CollaboratorPermission } from "@/shared/collaborators";
import { invitationInputSchema } from "@/shared/invitation-schema";

function TodosLosPermisos(): CollaboratorPermission[] {
  return [...COLLABORATOR_PERMISSIONS];
}

function FormularioInvitacion({ siteId, onListo }: { siteId: string; onListo: () => void }) {
  const cliente = useQueryClient();
  const [email, setEmail] = useState("");
  const [permisos, setPermisos] = useState<Set<CollaboratorPermission>>(new Set(TodosLosPermisos()));
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [general, setGeneral] = useState<string | undefined>();

  const invitar = useMutation({
    mutationFn: async (datos: { email: string; permisos: CollaboratorPermission[] }) =>
      unwrap(await invitarColaborador({ data: { siteId, ...datos } })),
    onSuccess: async (_resultado, datos) => {
      await cliente.invalidateQueries({ queryKey: ["colaboradores", siteId] });
      toast.success(`Invitación enviada a ${datos.email}. Caduca en 7 días.`);
      onListo();
    },
    onError: (error) => {
      if (esSesionCaducada(error)) return;
      if (error instanceof AppError && Object.keys(error.fields).length > 0) setCampos(error.fields);
      else setGeneral(error instanceof AppError ? error.message : "No se ha podido enviar la invitación. Inténtalo de nuevo.");
    },
  });

  const alternar = (permiso: CollaboratorPermission) => {
    setPermisos((previos) => {
      const nuevos = new Set(previos);
      if (nuevos.has(permiso)) nuevos.delete(permiso);
      else nuevos.add(permiso);
      return nuevos;
    });
  };

  return (
    <form
      noValidate
      className="mt-4 flex flex-col gap-4"
      onSubmit={(evento) => {
        evento.preventDefault();
        setGeneral(undefined);
        const resultado = invitationInputSchema.safeParse({ email, permisos: [...permisos] });
        if (!resultado.success) {
          setCampos(camposDeZod(resultado.error));
          return;
        }
        setCampos({});
        invitar.mutate(resultado.data);
      }}
    >
      {general ? <InlineNotice nivel="error" title="No se ha podido invitar">{general}</InlineNotice> : null}
      <FormField id="invitar-correo" label="Correo electrónico" hint="La persona recibirá un enlace con caducidad de 7 días y de un solo uso." errors={campos.email}>
        {(a) => (
          <Input
            {...a}
            name="email"
            type="email"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="nombre@empresa.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
      </FormField>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="font-medium">Permisos</legend>
        <p className="text-tenue">Marca solo lo que esta persona puede usar en esta web. No puede ver ni tocar nada más.</p>
        {campos.permisos ? (
          <p role="alert" className="font-medium text-error">
            {campos.permisos.join(" ")}
          </p>
        ) : null}
        <div className="mt-1 flex flex-col gap-3">
          {COLLABORATOR_PERMISSIONS.map((permiso) => (
            <div key={permiso} className="flex items-start gap-3">
              <Checkbox
                id={`invitar-permiso-${permiso}`}
                checked={permisos.has(permiso)}
                onCheckedChange={() => alternar(permiso)}
                className="mt-0.5"
              />
              <label htmlFor={`invitar-permiso-${permiso}`} className="cursor-pointer">
                <span className="font-medium">{COLLABORATOR_PERMISSION_LABELS[permiso].titulo}</span>
                <span className="block text-sm text-tenue">{COLLABORATOR_PERMISSION_LABELS[permiso].detalle}</span>
              </label>
            </div>
          ))}
        </div>
      </fieldset>

      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onListo}>Cancelar</Button>
        <Button type="submit" disabled={invitar.isPending}>{invitar.isPending ? "Enviando…" : "Enviar invitación"}</Button>
      </DialogFooter>
    </form>
  );
}

/** Botón «Invitar»: abre el diálogo con el correo y los permisos que se pueden dar. */
export function DialogoInvitar({ siteId }: { siteId: string }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger render={<Button size="sm" />}>
        <UserPlus aria-hidden="true" />
        Invitar
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Invitar a colaborar</DialogTitle>
        <DialogDescription>
          Se enviará un correo con un enlace personal. Quien lo acepte pondrá su contraseña y entra con acceso solo a lo que marques aquí.
        </DialogDescription>
        <FormularioInvitacion siteId={siteId} onListo={() => setAbierto(false)} />
      </DialogContent>
    </Dialog>
  );
}