import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Confirmar } from "@/components/alertas/confirmar";
import { ErrorPanel } from "@/components/error-panel";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { useCoste } from "@/lib/use-coste";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { seoCuentaQuery } from "@/lib/queries";
import { formatearFechaHora } from "@/lib/format";
import { guardarCuentaDataforseo, guardarPresupuestoSeo, quitarCuentaDataforseo, type CuentaSeoUi } from "@/server/ui/seo-functions";
import { Dato } from "./dato";
import { useEscrituraSeo } from "./use-escritura-seo";
import { CampoContrasena } from "@/components/ui/campo-contrasena";

function FormularioCredenciales({ cuenta }: { cuenta: CuentaSeoUi }) {
  const [login, setLogin] = useState(cuenta.login ?? "");
  const [clave, setClave] = useState("");
  const { mutacion, error } = useEscrituraSeo<{ login: string; password: string }, unknown>(null, (v) => guardarCuentaDataforseo({ data: v }), "Cuenta de Datos SEO avanzados comprobada y guardada.", "No hemos podido guardar la cuenta. Inténtalo de nuevo.", () => setClave(""));
  return (
    <form noValidate aria-label="Cuenta de Datos SEO avanzados" className="flex max-w-xl flex-col gap-4" onSubmit={(e) => { e.preventDefault(); mutacion.mutate({ login, password: clave }); }}>
      {error.general ? <InlineNotice nivel="error" title="No se ha guardado la cuenta">{error.general}</InlineNotice> : null}
      <FormField id="dfs-login" label="API login de DataForSEO" hint="El que aparece en «API credentials» de tu panel de DataForSEO (app.dataforseo.com/api-access). No es tu correo." errors={error.campos.login}>
        {(a) => <Input {...a} name="login" type="text" autoComplete="off" autoCapitalize="off" autoCorrect="off" value={login} onChange={(e) => setLogin(e.target.value)} />}
      </FormField>
      <FormField id="dfs-password" label="Contraseña de la API" hint="La «API password» de esa misma página, en texto plano (pulsa el ojo para verla): no la cadena base 64 ni la contraseña de la web. Se cifra y no se vuelve a mostrar." errors={error.campos.password}>
        {(a) => <CampoContrasena {...a} name="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} />}
      </FormField>
      <div>
        <Button type="submit" disabled={mutacion.isPending || login.trim() === "" || clave === ""}>{mutacion.isPending ? "Comprobando…" : cuenta.configurada ? "Cambiar credenciales" : "Conectar cuenta"}</Button>
      </div>
    </form>
  );
}

function FormularioPresupuesto({ cuenta }: { cuenta: CuentaSeoUi }) {
  const [valor, setValor] = useState(String(cuenta.presupuestoUsd));
  const { mutacion, error } = useEscrituraSeo<{ presupuesto: number }, unknown>(null, (v) => guardarPresupuestoSeo({ data: v }), "Presupuesto mensual guardado.", "No hemos podido guardar el presupuesto. Inténtalo de nuevo.");
  return (
    <form noValidate aria-label="Presupuesto mensual" className="flex max-w-xl flex-col gap-4" onSubmit={(e) => { e.preventDefault(); mutacion.mutate({ presupuesto: valor.trim() === "" ? Number.NaN : Number(valor.replace(",", ".")) }); }}>
      {error.general ? <InlineNotice nivel="error" title="No se ha guardado el presupuesto">{error.general}</InlineNotice> : null}
      <FormField id="dfs-presupuesto" label="Presupuesto mensual (USD)" hint="Tope de gasto de Datos SEO avanzados por mes natural en hora de Madrid. Con 0 no se gasta nada: ni posiciones ni auditorías." errors={error.campos.presupuesto}>
        {(a) => <Input {...a} name="presupuesto" type="text" inputMode="decimal" autoComplete="off" value={valor} onChange={(e) => setValor(e.target.value)} />}
      </FormField>
      <div>
        <Button type="submit" disabled={mutacion.isPending}>{mutacion.isPending ? "Guardando…" : "Guardar presupuesto"}</Button>
      </div>
    </form>
  );
}

/** Cuenta de DataForSEO del espacio, su saldo y el presupuesto mensual de SEO. */
export function CuentaDatosSeo() {
  const coste = useCoste();
  const formatearUsd = (v: number) => coste(v).texto;
  const consulta = useQuery(seoCuentaQuery());
  const quitar = useEscrituraSeo<void, unknown>(null, () => quitarCuentaDataforseo(), "Cuenta de Datos SEO avanzados quitada.", "No hemos podido quitar la cuenta. Inténtalo de nuevo.");
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando la cuenta de Datos SEO avanzados</span>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar la cuenta de Datos SEO avanzados" />;
  const c = consulta.data;
  const restante = Math.max(0, c.presupuestoUsd - c.gastadoUsd);
  return (
    <section aria-labelledby="titulo-dfs" className="flex flex-col gap-6">
      <div>
        <h2 id="titulo-dfs" className="text-lg font-semibold">Datos SEO avanzados</h2>
        <p className="mt-1 text-tenue">Posiciones de palabras clave y auditorías técnicas. Se paga por uso y cada gasto cuenta contra el presupuesto mensual.</p>
      </div>
      {c.puedeGestionar ? null : <InlineNotice nivel="info">Tu rol permite ver esta pantalla, pero solo el propietario y los administradores pueden cambiarla.</InlineNotice>}
      <dl className="grid gap-3 sm:grid-cols-3">
        <Dato titulo="Cuenta" nota={c.configurada ? (c.login ?? undefined) : "Sin conectar"}>{!c.configurada ? "Sin cuenta" : c.estado === "activa" && c.enabled ? "Activa" : c.estado === "error" ? "Con error" : c.estado === "revocada" ? "Quitada" : "Apagada"}</Dato>
        <Dato titulo="Saldo en Datos SEO avanzados" nota={c.saldoLeidoEn ? `Leído el ${formatearFechaHora(c.saldoLeidoEn)}` : "Sin lectura"}>{c.saldoUsd === null ? "Sin dato" : formatearUsd(c.saldoUsd)}</Dato>
        <Dato titulo="Gastado este mes" nota={`Presupuesto ${formatearUsd(c.presupuestoUsd)} · quedan ${formatearUsd(restante)}`}>{formatearUsd(c.gastadoUsd)}</Dato>
      </dl>
      {c.puedeGestionar ? (
        <>
          <FormularioCredenciales key={c.login ?? "sin-cuenta"} cuenta={c} />
          {c.configurada && c.estado !== "revocada" ? (
            <div>
              <Confirmar etiqueta="Quitar la cuenta" titulo="Quitar la cuenta de Datos SEO avanzados" descripcion="Se descartan las credenciales guardadas y dejan de leerse posiciones y de lanzarse auditorías. El historial se conserva." accion="Quitar cuenta" pendiente={quitar.mutacion.isPending} onConfirmar={() => quitar.mutacion.mutate()} />
            </div>
          ) : null}
          <FormularioPresupuesto key={c.presupuestoUsd} cuenta={c} />
        </>
      ) : null}
    </section>
  );
}
