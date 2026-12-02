import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorInformePublico, pedirCodigo, verificarCodigo } from "@/lib/informe-publico-api";
import { REPORT_CODE_LENGTH, REPORT_CODE_MINUTES } from "@/shared/report-schema";

/** Pantalla de acceso: se pide un código al correo del cliente y se escribe aquí. Sin marca de Atalaya. */
export function PantallaCodigo({ token, onEntrar }: { token: string; onEntrar: () => void }) {
  const [codigo, setCodigo] = useState("");
  const [errorCodigo, setErrorCodigo] = useState<string | undefined>();
  const pedir = useMutation({ mutationFn: () => pedirCodigo(token) });
  const verificar = useMutation({
    mutationFn: () => verificarCodigo(token, codigo.replace(/\s+/g, "")),
    onMutate: () => setErrorCodigo(undefined),
    onSuccess: onEntrar,
    onError: (e) => setErrorCodigo(e instanceof ErrorInformePublico ? e.message : "No hemos podido comprobar el código. Inténtalo de nuevo."),
  });
  const errorPedir = pedir.error instanceof ErrorInformePublico ? pedir.error.message : pedir.error ? "No hemos podido pedir el código. Inténtalo de nuevo." : undefined;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-4 py-8">
      <div>
        <h1 className="text-xl font-semibold">Acceso al informe</h1>
        <p className="mt-2 text-tenue">Para abrir el informe te enviamos un código de {REPORT_CODE_LENGTH} cifras al correo del cliente. Caduca a los {REPORT_CODE_MINUTES} minutos.</p>
      </div>

      <div className="flex flex-col gap-3">
        <Button type="button" variant="secondary" disabled={pedir.isPending} onClick={() => pedir.mutate()}>
          {pedir.isPending ? "Enviando…" : "Enviarme un código"}
        </Button>
        {pedir.data ? <InlineNotice nivel="info">{pedir.data}</InlineNotice> : null}
        {errorPedir ? <InlineNotice nivel="error">{errorPedir}</InlineNotice> : null}
      </div>

      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (codigo.trim() === "") {
            setErrorCodigo("Escribe el código que has recibido por correo.");
            return;
          }
          verificar.mutate();
        }}
      >
        <FormField id="codigo-informe" label="Código" hint={`Son ${REPORT_CODE_LENGTH} cifras.`} errors={errorCodigo ? [errorCodigo] : undefined}>
          {(a) => (
            <Input
              {...a}
              name="codigo"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={REPORT_CODE_LENGTH + 4}
              value={codigo}
              disabled={verificar.isPending}
              onChange={(ev) => setCodigo(ev.target.value)}
            />
          )}
        </FormField>
        <Button type="submit" disabled={verificar.isPending}>
          {verificar.isPending ? "Comprobando…" : "Abrir el informe"}
        </Button>
      </form>
    </main>
  );
}
