import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { LogoAtalaya } from "@/components/logo-atalaya";
import { Button } from "@/components/ui/button";
import { CampoContrasena } from "@/components/ui/campo-contrasena";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { reiniciarAvisoDeSesion } from "@/lib/session-expiry";
import { getEspacio } from "@/server/ui/ui-functions";
import { destinoDeVolver, normalizarVolver } from "@/shared/volver";

const busqueda = z.object({ volver: z.unknown().optional(), error: z.unknown().optional() });

export const Route = createFileRoute("/acceder")({
  validateSearch: (entrada: Record<string, unknown>): { volver?: string; error?: "google" } => {
    const { volver, error } = busqueda.parse(entrada);
    return { volver: normalizarVolver(volver), error: error === "google" ? ("google" as const) : undefined };
  },
  beforeLoad: async ({ search }) => {
    // Sin pasar por la caché de consultas: no tener sesión aquí es lo normal y no debe avisar de caducidad.
    const resultado = await getEspacio();
    if (resultado.ok) throw redirect({ href: destinoDeVolver(search.volver) });
  },
  head: () => ({ meta: [{ title: "Acceder · Atalaya" }] }),
  component: Acceder,
});

interface FalloDeAcceso {
  mensaje: string;
  campo?: "email" | "password";
}

/** Traduce la respuesta de Better Auth a un mensaje que dice qué ha pasado y qué hacer. */
export function mensajeDeAcceso(estado: number | undefined, codigo: string | undefined): FalloDeAcceso {
  if (estado === 429) {
    return {
      mensaje:
        "Has hecho demasiados intentos de acceso desde esta conexión (el límite es de 5 por minuto y 20 por hora). Espera un minuto y vuelve a intentarlo.",
    };
  }
  if (estado === 401 || estado === 400 || codigo === "INVALID_EMAIL_OR_PASSWORD") {
    return { mensaje: "El correo o la contraseña no son correctos. Revísalos e inténtalo de nuevo.", campo: "password" };
  }
  return { mensaje: "No hemos podido iniciar la sesión. Comprueba tu conexión e inténtalo de nuevo en unos segundos." };
}

function Acceder() {
  const { volver, error: errorExterno } = Route.useSearch();
  const navigate = useNavigate();
  const cliente = useQueryClient();
  const [fallo, setFallo] = useState<FalloDeAcceso | undefined>();

  const entrar = useMutation({
    mutationFn: async (datos: { email: string; password: string }) => {
      const respuesta = await authClient.signIn.email({ email: datos.email, password: datos.password });
      if (respuesta.error) throw respuesta.error;
    },
    onSuccess: () => {
      reiniciarAvisoDeSesion();
      cliente.clear();
      void navigate({ href: destinoDeVolver(volver) });
    },
    onError: (error: { status?: number; code?: string }) => setFallo(mensajeDeAcceso(error.status, error.code)),
  });

  const entrarConGoogle = useMutation({
    mutationFn: async () => {
      const respuesta = await authClient.signIn.social({
        provider: "google",
        callbackURL: destinoDeVolver(volver),
        errorCallbackURL: "/acceder?error=google",
      });
      if (respuesta.error) throw respuesta.error;
    },
    onError: () =>
      setFallo({ mensaje: "No hemos podido abrir el acceso con Google. Prueba con tu correo y contraseña o inténtalo más tarde." }),
  });

  const ocupado = entrar.isPending || entrarConGoogle.isPending;

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-md border border-linea bg-panel p-6">
        <p className="text-lg font-semibold"><LogoAtalaya /></p>
        <h1 className="mt-1 text-2xl leading-tight font-semibold">Acceder</h1>

        <form
          className="mt-6 flex flex-col gap-4"
          noValidate
          onSubmit={(evento) => {
            evento.preventDefault();
            setFallo(undefined);
            const datos = new FormData(evento.currentTarget);
            const email = String(datos.get("email") ?? "").trim();
            const password = String(datos.get("password") ?? "");
            if (email === "" || password === "") {
              setFallo({
                mensaje: "Escribe tu correo y tu contraseña para entrar.",
                campo: email === "" ? "email" : "password",
              });
              return;
            }
            entrar.mutate({ email, password });
          }}
        >
          {errorExterno === "google" && !fallo ? (
            <InlineNotice nivel="error" title="No se ha podido entrar con Google">
              Solo puede entrar con Google la cuenta del administrador, con el correo verificado por Google. Usa tu correo y contraseña.
            </InlineNotice>
          ) : null}
          {fallo ? (
            <InlineNotice nivel="error" title="No se ha podido acceder">
              {fallo.mensaje}
            </InlineNotice>
          ) : null}

          <FormField id="email" label="Correo electrónico" errors={fallo?.campo === "email" ? [fallo.mensaje] : undefined}>
            {(a) => (
              <Input
                {...a}
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                required
                aria-invalid={fallo?.campo === "email"}
              />
            )}
          </FormField>
          <FormField id="password" label="Contraseña">
            {(a) => (
              <CampoContrasena
                {...a}
                name="password"
                autoComplete="current-password"
                required
                aria-invalid={fallo?.campo === "password"}
              />
            )}
          </FormField>

          <Button type="submit" disabled={ocupado}>
            {entrar.isPending ? "Entrando…" : "Entrar"}
          </Button>
        </form>

        <div className="my-6 flex items-center gap-3 text-tenue" aria-hidden="true">
          <span className="h-px flex-1 bg-linea" />
          <span>o</span>
          <span className="h-px flex-1 bg-linea" />
        </div>

        <Button variant="secondary" className="w-full" disabled={ocupado} onClick={() => entrarConGoogle.mutate()}>
          {entrarConGoogle.isPending ? "Abriendo Google…" : "Entrar con Google"}
        </Button>
      </div>
    </main>
  );
}
