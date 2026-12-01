import { RotateCw } from "lucide-react";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { mensajeDeError } from "@/lib/app-error";

/** Error de carga con reintento. */
export function ErrorPanel({ error, onRetry, titulo }: { error: unknown; onRetry: () => void; titulo: string }) {
  return (
    <InlineNotice nivel="error" title={titulo}>
      <p>{mensajeDeError(error)}</p>
      <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
        <RotateCw aria-hidden="true" />
        Reintentar
      </Button>
    </InlineNotice>
  );
}
