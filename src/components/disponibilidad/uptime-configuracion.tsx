import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { SIN_ERROR } from "@/components/alertas/use-escritura";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { unwrap } from "@/lib/app-error";
import { guardarIntervaloUptime, type UptimeUi } from "@/server/ui/disponibilidad-functions";
import { UPTIME_INTERVALO_MAX, UPTIME_INTERVALO_MIN } from "@/shared/disponibilidad";

/** Intervalo entre comprobaciones de disponibilidad (5 a 60 minutos); el servidor repite la validación. */
export function UptimeConfiguracion({ siteId, datos }: { siteId: string; datos: UptimeUi }) {
  const cliente = useQueryClient();
  const [valor, setValor] = useState(String(datos.intervaloMinutos));
  const [error, setError] = useState(SIN_ERROR);
  const mutacion = useMutation({
    mutationFn: async (minutos: number) => unwrap(await guardarIntervaloUptime({ data: { siteId, minutos } })),
    onMutate: () => setError(SIN_ERROR),
    onSuccess: async (r) => {
      toast.success(`Intervalo guardado: cada ${r.minutos} minutos.`);
      await cliente.invalidateQueries({ queryKey: ["disponibilidad", siteId] });
    },
    onError: (e) => setError(aErrorDeFormulario(e, "No se ha podido guardar el intervalo. Inténtalo de nuevo.") ?? SIN_ERROR),
  });
  const mensaje = error.campos.minutos?.[0];
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    mutacion.mutate(Number(valor));
  };
  return (
    <form onSubmit={enviar} className="tarjeta flex max-w-xl flex-col gap-3 p-4" noValidate>
      <h2 className="tarjeta-titulo">Disponibilidad (Uptime)</h2>
      <p className="text-tenue">
        Cada cuántos minutos se comprueba la web. Entre {UPTIME_INTERVALO_MIN} y {UPTIME_INTERVALO_MAX}; por defecto 10.
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="intervalo-uptime" className="text-sm font-medium">Intervalo en minutos</label>
        <Input id="intervalo-uptime" type="number" inputMode="numeric" min={UPTIME_INTERVALO_MIN} max={UPTIME_INTERVALO_MAX} step={1} value={valor} onChange={(e) => setValor(e.target.value)} aria-invalid={mensaje ? true : undefined} aria-describedby={mensaje ? "error-intervalo-uptime" : undefined} className="max-w-40" />
        {mensaje ? <p id="error-intervalo-uptime" role="alert" className="text-sm text-error">{mensaje}</p> : null}
      </div>
      <Button type="submit" className="self-start" disabled={mutacion.isPending}>{mutacion.isPending ? "Guardando" : "Guardar intervalo"}</Button>
    </form>
  );
}
