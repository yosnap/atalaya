import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { SIN_ERROR } from "@/components/alertas/use-escritura";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { unwrap } from "@/lib/app-error";
import { conectarMeta } from "@/server/ui/anuncios-functions";

/** El token de usuario del sistema se pega, se valida y se cifra en el servidor; el navegador no lo guarda ni lo vuelve a mostrar. */
export function MetaTokenForm({ alConectar }: { alConectar: () => Promise<unknown> }) {
  const [token, setToken] = useState("");
  const [etiqueta, setEtiqueta] = useState("");
  const [error, setError] = useState(SIN_ERROR);
  const conectar = useMutation({
    mutationFn: async () => unwrap(await conectarMeta({ data: { token, ...(etiqueta.trim() ? { label: etiqueta.trim() } : {}) } })),
    onMutate: () => setError(SIN_ERROR),
    onSuccess: async (r) => {
      setToken("");
      if (r.result !== "conectada") {
        setError({ campos: { token: [r.message] }, general: undefined });
        return;
      }
      toast.success(r.message);
      if (r.alcanceExcesivo) toast.warning("El token tiene permiso ads_management. Atalaya solo lee: para mínimo privilegio, genera un token solo con ads_read.");
      setEtiqueta("");
      await alConectar();
    },
    onError: (e) => setError(aErrorDeFormulario(e, "No hemos podido conectar Meta. Inténtalo de nuevo.") ?? SIN_ERROR),
  });
  return (
    <form noValidate aria-label="Conectar Meta Ads" className="flex max-w-xl flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); conectar.mutate(); }}>
      {error.general ? <InlineNotice nivel="error" title="No se ha conectado Meta">{error.general}</InlineNotice> : null}
      <FormField id="meta-token" label="Token del usuario del sistema" hint="Del Business Manager, con el permiso ads_read. Se cifra en el servidor y no se vuelve a mostrar." errors={error.campos.token}>
        {(a) => <Input {...a} name="meta-token" type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="font-mono" value={token} onChange={(e) => setToken(e.target.value)} />}
      </FormField>
      <FormField id="meta-etiqueta" label="Nombre para reconocerla (opcional)" errors={error.campos.label}>
        {(a) => <Input {...a} name="meta-etiqueta" autoComplete="off" value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} />}
      </FormField>
      <div><Button type="submit" disabled={token.trim() === "" || conectar.isPending}>{conectar.isPending ? "Verificando…" : "Conectar Meta Ads"}</Button></div>
    </form>
  );
}
