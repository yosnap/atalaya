import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Confirmar } from "@/components/alertas/confirmar";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { ErrorPanel } from "@/components/error-panel";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { CampoContrasena } from "@/components/ui/campo-contrasena";
import { Skeleton } from "@/components/ui/skeleton";
import { formatearFechaHora } from "@/lib/format";
import { googleCuentaQuery } from "@/lib/queries";
import { unwrap } from "@/lib/app-error";
import { guardarCuentaGoogle, quitarCuentaGoogle } from "@/server/ui/seo-functions";
import { PasosClaveGoogle } from "./pasos-clave-google";

/**
 * Cuenta de las APIs públicas de Google (CrUX y PageSpeed) del espacio. La clave se verifica contra CrUX al
 * guardar y se guarda cifrada; nunca vuelve a la interfaz. Si el rol no puede gestionar, la pantalla se ve pero
 * no se cambia.
 */
export function CuentaGoogle() {
  const cliente = useQueryClient();
  const consulta = useQuery(googleCuentaQuery());
  const [clave, setClave] = useState("");
  const [errorCampo, setErrorCampo] = useState<string[] | undefined>(undefined);

  const refrescar = () => void cliente.invalidateQueries({ queryKey: ["integraciones", "google"] });

  const guardar = useMutation({
    mutationFn: async () => unwrap(await guardarCuentaGoogle({ data: { apiKey: clave } })),
    onSuccess: () => {
      toast.success("Clave de Google verificada y guardada.");
      setClave("");
      setErrorCampo(undefined);
      refrescar();
    },
    onError: (e) => setErrorCampo(aErrorDeFormulario(e, "No hemos podido guardar la clave. Inténtalo de nuevo.")?.campos.apiKey),
  });

  const quitar = useMutation({
    mutationFn: async () => unwrap(await quitarCuentaGoogle()),
    onSuccess: () => {
      toast.success("Clave de Google quitada.");
      refrescar();
    },
    onError: (e) => toast.error(aErrorDeFormulario(e, "No hemos podido quitar la clave.")?.general ?? "No hemos podido quitar la clave."),
  });

  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando la cuenta de Google</span>
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar la cuenta de Google" />;

  const c = consulta.data;
  return (
    <section aria-labelledby="titulo-google" className="flex flex-col gap-6">
      <div>
        <h2 id="titulo-google" className="text-lg font-semibold">Google Cloud (APIs públicas)</h2>
        <p className="mt-1 text-tenue">
          Clave que alimenta Core Web Vitals (CrUX) y las medidas de laboratorio (PageSpeed). Se verifica contra CrUX al guardar y se
          guarda cifrada por espacio; nunca se vuelve a mostrar.
        </p>
      </div>
      {!c.puedeGestionar ? <InlineNotice nivel="info">Tu rol permite ver esta pantalla, pero solo el propietario y los administradores pueden cambiarla.</InlineNotice> : null}
      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-tenue">Estado</dt>
          <dd className="text-2xl font-semibold">{c.configurada ? (c.enabled ? "Activa" : "Apagada") : "Sin clave"}</dd>
        </div>
        <div>
          <dt className="text-tenue">Verificada por última vez</dt>
          <dd className="text-2xl font-semibold">{c.verificadaEl ? formatearFechaHora(c.verificadaEl) : "—"}</dd>
        </div>
      </dl>
      {c.puedeGestionar ? (
        <>
          {/* Sin estos pasos, «pega la clave» no es accionable: van justo antes del formulario al que invocan. */}
          <PasosClaveGoogle />
          <form
            noValidate
            aria-label="Clave de las APIs públicas de Google"
            className="flex max-w-xl flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setErrorCampo(undefined);
              guardar.mutate();
            }}
          >
            <FormField id="google-api-key" label="Clave de API de Google" hint="Se pega una vez: al guardarla se cifra y no se vuelve a mostrar. Sin ella, CrUX y PageSpeed no se leen." errors={errorCampo}>
              {(a) => <CampoContrasena {...a} name="apiKey" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} />}
            </FormField>
            <div>
              <Button type="submit" disabled={guardar.isPending || clave.trim() === ""}>
                {guardar.isPending ? "Verificando…" : c.configurada ? "Cambiar clave" : "Conectar Google Cloud"}
              </Button>
            </div>
          </form>
          {c.configurada ? (
            <div>
              <Confirmar
                etiqueta="Quitar la clave"
                titulo="Quitar la clave de Google"
                descripcion="Dejan de leerse Core Web Vitals (CrUX) y las medidas de laboratorio (PageSpeed). El historial ya leído se conserva."
                accion="Quitar clave"
                peligro
                pendiente={quitar.isPending}
                onConfirmar={() => quitar.mutate()}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}