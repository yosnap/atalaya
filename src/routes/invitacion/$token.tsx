import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { LogoAtalaya } from "@/components/logo-atalaya";
import { Button, buttonVariants } from "@/components/ui/button";
import { CampoContrasena } from "@/components/ui/campo-contrasena";
import { Input } from "@/components/ui/input";
import { AppError } from "@/lib/app-error";
import { authClient } from "@/lib/auth-client";
import { camposDeZod } from "@/lib/zod-fields";
import { aceptarInvitacion, getInvitacion } from "@/server/ui/colaboradores-functions";
import { COLLABORATOR_PERMISSION_LABELS } from "@/shared/collaborators";
import { acceptanceInputSchema } from "@/shared/invitation-schema";

export const Route = createFileRoute("/invitacion/$token")({
  head: () => ({ meta: [{ title: "Invitación · Atalaya" }] }),
  component: AceptarInvitacion,
});

function AceptarInvitacion() {
  const { token } = Route.useParams();
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [general, setGeneral] = useState<string | undefined>();

  const invitacion = useQuery({
    queryKey: ["invitacion", token],
    queryFn: async () => {
      const resultado = await getInvitacion({ data: { token } });
      if (!resultado.ok) throw new AppError(resultado.error);
      return resultado.data;
    },
    retry: false,
    staleTime: 60_000,
  });

  const aceptar = useMutation({
    mutationFn: async (datos: { nombre: string; password: string; email: string }) => {
      const resultado = await aceptarInvitacion({ data: { token, ...datos } });
      if (!resultado.ok) throw new AppError(resultado.error);
      // Con la cuenta lista, la sesión normal la abre Better Auth con las mismas credenciales.
      const sesion = await authClient.signIn.email({ email: datos.email, password: datos.password });
      if (sesion.error) throw new AppError({ code: "credenciales_invalidas", message: "Tu cuenta ya está lista, pero no se ha podido abrir la sesión. Entra desde la pantalla de acceso con tu correo y contraseña." });
    },
    onError: (error) => {
      if (error instanceof AppError && Object.keys(error.fields).length > 0) setCampos(error.fields);
      else setGeneral(error instanceof AppError ? error.message : "No se ha podido aceptar la invitación. Comprueba tu conexión e inténtalo de nuevo.");
    },
  });

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-md border border-linea bg-panel p-6">
        <p className="text-lg font-semibold"><LogoAtalaya /></p>

        {invitacion.isPending ? (
          <p className="mt-6 text-tenue" role="status">Comprobando la invitación…</p>
        ) : invitacion.isError || !invitacion.data ? (
          <>
            <h1 className="mt-1 text-2xl leading-tight font-semibold">Invitación no válida</h1>
            <div className="mt-4">
              <InlineNotice nivel="error" title="No se ha podido abrir la invitación">
                {invitacion.error instanceof AppError ? invitacion.error.message : "El enlace de invitación no es válido. Pide una invitación nueva."}
              </InlineNotice>
            </div>
            <Link to="/acceder" search={{ volver: undefined, error: undefined }} className={`${buttonVariants({ variant: "secondary" })} mt-6 w-full`}>
              Ir a acceder
            </Link>
          </>
        ) : (
          <>
            <h1 className="mt-1 text-2xl leading-tight font-semibold">Aceptar la invitación</h1>
            <p className="mt-2 text-tenue">
              Te han invitado a colaborar en la web <strong className="text-texto">{invitacion.data.web}</strong> con el correo{" "}
              <span className="font-mono">{invitacion.data.email}</span>.
            </p>
            <p className="mt-2 text-sm text-tenue">Podrás: {invitacion.data.permisos.map((p) => COLLABORATOR_PERMISSION_LABELS[p].titulo).join(", ").toLowerCase()}.</p>

            <form
              className="mt-6 flex flex-col gap-4"
              noValidate
              onSubmit={(evento) => {
                evento.preventDefault();
                setGeneral(undefined);
                const dados = new FormData(evento.currentTarget);
                const entrada = acceptanceInputSchema.safeParse({
                  token,
                  nombre: String(dados.get("nombre") ?? ""),
                  password: String(dados.get("password") ?? ""),
                });
                if (!entrada.success) {
                  setCampos(camposDeZod(entrada.error));
                  return;
                }
                setCampos({});
                aceptar.mutate({ nombre: entrada.data.nombre, password: entrada.data.password, email: invitacion.data.email });
              }}
            >
              {general ? <InlineNotice nivel="error" title="No se ha podido aceptar">{general}</InlineNotice> : null}
              <FormField id="invitacion-nombre" label="Tu nombre" errors={campos.nombre}>
                {(a) => <Input {...a} name="nombre" autoComplete="name" autoCapitalize="words" required />}
              </FormField>
              <FormField id="invitacion-password" label="Contraseña" hint="Mínimo 12 caracteres. Es la contraseña con la que entrarás a partir de ahora." errors={campos.password}>
                {(a) => <CampoContrasena {...a} name="password" autoComplete="new-password" required />}
              </FormField>
              <Button type="submit" disabled={aceptar.isPending} className="w-full">
                {aceptar.isPending ? "Creando tu cuenta…" : "Aceptar e entrar"}
              </Button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}